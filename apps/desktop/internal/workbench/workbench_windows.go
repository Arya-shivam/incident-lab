package workbench

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"syscall"
	"time"
)

const URL = "http://127.0.0.1:4310"

type Service struct {
	mu          sync.Mutex
	cache       string
	bundle      []byte
	open        func()
	envProvider func() []string
	onStarted   func()
}

type Credentials struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

func New(cache string, bundle []byte, open func(), envProvider func() []string, onStarted func()) *Service {
	return &Service{cache: cache, bundle: bundle, open: open, envProvider: envProvider, onStarted: onStarted}
}

func (s *Service) Status(ctx context.Context) bool {
	return ready(ctx)
}

func (s *Service) Stop(ctx context.Context) error {
	if !s.mu.TryLock() {
		return errors.New("The workbench is busy. Try again in a moment.")
	}
	defer s.mu.Unlock()
	digest := fmt.Sprintf("%x", sha256.Sum256(s.bundle))
	root := filepath.Join(s.cache, digest)
	if _, err := os.Stat(filepath.Join(root, ".extracted")); err != nil {
		return nil
	}
	node, err := exec.LookPath("node")
	if err != nil {
		return errors.New("Node.js was not found on PATH.")
	}
	cmd := exec.CommandContext(ctx, node, "scripts/lab.mjs", "stop")
	cmd.Dir = root
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		message := lastError(stderr.String())
		if message == "" {
			message = "Could not stop the workbench services."
		}
		return errors.New(message)
	}
	return nil
}

func (s *Service) Start(ctx context.Context) (Credentials, error) {
	if !s.mu.TryLock() {
		return Credentials{}, errors.New("The workbench is already starting.")
	}
	defer s.mu.Unlock()
	ctx, cancel := context.WithTimeout(ctx, 30*time.Minute)
	defer cancel()
	digest := fmt.Sprintf("%x", sha256.Sum256(s.bundle))
	root := filepath.Join(s.cache, digest)
	stamp := filepath.Join(root, ".started")
	if _, err := os.Stat(stamp); err == nil && ready(ctx) {
		return Credentials{}, nil
	}
	if err := unpack(s.bundle, root); err != nil {
		return Credentials{}, fmt.Errorf("Prepare the workbench: %w", err)
	}
	node, err := exec.LookPath("node")
	if err != nil {
		return Credentials{}, errors.New("Install Node.js 22 or newer to start the workbench.")
	}
	cmd := exec.CommandContext(ctx, node, "scripts/lab.mjs", "--desktop")
	cmd.Dir = root
	if s.envProvider != nil {
		if extra := s.envProvider(); len(extra) > 0 {
			cmd.Env = append(os.Environ(), extra...)
		}
	}
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		message := lastError(stderr.String())
		if message == "" {
			message = "Start Docker Desktop in Linux-container mode and try again."
		}
		return Credentials{}, errors.New(message)
	}
	_ = os.WriteFile(stamp, []byte("ready\n"), 0600)
	if s.onStarted != nil {
		s.onStarted()
	}
	var credentials Credentials
	for _, line := range strings.Split(stdout.String(), "\n") {
		line = strings.TrimSpace(line)
		if value, ok := strings.CutPrefix(line, "Email: "); ok {
			credentials.Email = value
		}
		if value, ok := strings.CutPrefix(line, "Password: "); ok {
			credentials.Password = value
		}
	}
	return credentials, nil
}

func (s *Service) Open(ctx context.Context) error {
	if !ready(ctx) {
		return errors.New("The workbench is unavailable. Start it from the dashboard.")
	}
	s.open()
	return nil
}

func ready(ctx context.Context) bool {
	client := &http.Client{
		Timeout:       2 * time.Second,
		Transport:     &http.Transport{},
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
	defer client.CloseIdleConnections()
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, URL+"/api/session", nil)
	if err != nil {
		return false
	}
	response, err := client.Do(request)
	if err != nil {
		return false
	}
	defer response.Body.Close()
	var data struct{ Error string }
	return response.StatusCode == http.StatusUnauthorized &&
		json.NewDecoder(io.LimitReader(response.Body, 4096)).Decode(&data) == nil && data.Error == "Sign in to continue."
}

func lastError(output string) string {
	lines := strings.Split(strings.TrimSpace(output), "\n")
	for i := len(lines) - 1; i >= 0; i-- {
		if message, ok := strings.CutPrefix(strings.TrimSpace(lines[i]), "Incident Lab: "); ok {
			return message
		}
	}
	return ""
}

func unpack(bundle []byte, root string) error {
	if _, err := os.Stat(filepath.Join(root, ".extracted")); err == nil {
		return nil
	}
	if err := os.MkdirAll(filepath.Dir(root), 0700); err != nil {
		return err
	}
	stage, err := os.MkdirTemp(filepath.Dir(root), ".unpack-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(stage)
	gzipReader, err := gzip.NewReader(bytes.NewReader(bundle))
	if err != nil {
		return err
	}
	defer gzipReader.Close()
	archive := tar.NewReader(gzipReader)
	for {
		entry, err := archive.Next()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return err
		}
		if entry.Typeflag != tar.TypeReg || !filepath.IsLocal(entry.Name) {
			return fmt.Errorf("unexpected workbench entry %q", entry.Name)
		}
		path := filepath.Join(stage, entry.Name)
		if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
			return err
		}
		file, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
		if err != nil {
			return err
		}
		_, copyError := io.Copy(file, archive)
		if err := errors.Join(copyError, file.Close()); err != nil {
			return err
		}
	}
	if err := os.WriteFile(filepath.Join(stage, ".extracted"), nil, 0600); err != nil {
		return err
	}
	if err := os.Rename(stage, root); err != nil {
		if _, statError := os.Stat(filepath.Join(root, ".extracted")); statError != nil {
			return err
		}
	}
	return nil
}
