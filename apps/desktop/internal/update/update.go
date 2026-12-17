package update

import (
	"context"
	"crypto/ed25519"
	"crypto/sha256"
	_ "embed"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"
)

//go:embed release.pub
var publicKey string

var Build = "0"

const repository = "https://github.com/Arya-shivam/incident-lab/releases/"
const manifestName = "desktop-update.json"
const assetName = "IncidentLab-windows-x64.exe"
const maxBinary = 100 << 20

type manifest struct {
	Version  int64
	Platform string
	Size     int64
	SHA256   string
}

type Status struct {
	Current   string `json:"current"`
	Available bool   `json:"available"`
	Version   string `json:"version"`
}

type Service struct {
	quit    func()
	mu      sync.Mutex
	started bool
}

func New(quit func()) *Service { return &Service{quit: quit} }

func (s *Service) Check(ctx context.Context) (Status, error) {
	current := Status{Current: Build}
	payload, err := fetchManifest(ctx)
	if errors.Is(err, os.ErrNotExist) {
		return current, nil
	}
	if err != nil {
		return current, err
	}
	release, err := parse(payload)
	if err != nil {
		return current, err
	}
	current.Available = newer(release.Version)
	current.Version = strconv.FormatInt(release.Version, 10)
	return current, nil
}

func (s *Service) Install(ctx context.Context) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.started {
		return errors.New("an update is already restarting the app")
	}
	payload, err := fetchManifest(ctx)
	if err != nil {
		return err
	}
	release, err := parse(payload)
	if err != nil {
		return err
	}
	if !newer(release.Version) {
		return errors.New("this build is already up to date")
	}
	target, err := os.Executable()
	if err != nil {
		return err
	}
	dir, err := os.MkdirTemp(filepath.Dir(target), ".incident-update-")
	if err != nil {
		return fmt.Errorf("cannot write to the app folder: %w", err)
	}
	started := false
	defer func() {
		if !started {
			_ = os.RemoveAll(dir)
		}
	}()
	download := repository + "download/desktop-" + strconv.FormatInt(release.Version, 10) + "/" + assetName
	if err := downloadBinary(ctx, download, filepath.Join(dir, assetName), release); err != nil {
		return err
	}
	if err := os.WriteFile(filepath.Join(dir, manifestName), payload, 0600); err != nil {
		return err
	}
	helper := filepath.Join(dir, "updater.exe")
	if err := copyFile(target, helper); err != nil {
		return err
	}
	cmd := exec.Command(helper, "--apply-update", target, strconv.Itoa(os.Getpid()))
	cmd.Dir = dir
	if err := cmd.Start(); err != nil {
		return err
	}
	_ = cmd.Process.Release()
	started = true
	s.started = true
	s.quit()
	return nil
}

func newer(version int64) bool {
	current, err := strconv.ParseInt(Build, 10, 64)
	return err == nil && version > current
}

var client = &http.Client{
	Timeout: 2 * time.Minute,
	CheckRedirect: func(req *http.Request, via []*http.Request) error {
		host := req.URL.Hostname()
		if req.URL.Scheme != "https" ||
			(host != "github.com" && host != "release-assets.githubusercontent.com" && host != "objects.githubusercontent.com") ||
			len(via) >= 8 {
			return errors.New("unexpected release download redirect")
		}
		return nil
	},
}

func open(ctx context.Context, url string) (io.ReadCloser, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	response, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	if response.StatusCode == http.StatusOK {
		return response.Body, nil
	}
	response.Body.Close()
	if response.StatusCode == http.StatusNotFound {
		return nil, os.ErrNotExist
	}
	return nil, fmt.Errorf("GitHub release request failed (%d)", response.StatusCode)
}

func fetchManifest(ctx context.Context) ([]byte, error) {
	body, err := open(ctx, repository+"latest/download/"+manifestName)
	if err != nil {
		return nil, err
	}
	defer body.Close()
	data, err := io.ReadAll(io.LimitReader(body, 8193))
	if len(data) > 8192 {
		return nil, errors.New("update manifest exceeds the size limit")
	}
	return data, err
}

func parse(data []byte) (manifest, error) {
	key, err := base64.StdEncoding.DecodeString(strings.TrimSpace(publicKey))
	if err != nil || len(key) != ed25519.PublicKeySize {
		return manifest{}, errors.New("invalid update verification key")
	}
	var envelope struct {
		Manifest  []byte
		Signature []byte
	}
	if err := json.Unmarshal(data, &envelope); err != nil {
		return manifest{}, err
	}
	if !ed25519.Verify(key, envelope.Manifest, envelope.Signature) {
		return manifest{}, errors.New("release signature could not be verified")
	}
	var release manifest
	if err := json.Unmarshal(envelope.Manifest, &release); err != nil {
		return manifest{}, err
	}
	digest, err := hex.DecodeString(release.SHA256)
	if err != nil || len(digest) != sha256.Size || release.Version <= 0 || release.Platform != runtime.GOOS+"-"+runtime.GOARCH ||
		release.Size <= 0 || release.Size > maxBinary {
		return manifest{}, errors.New("invalid release metadata for this platform")
	}
	return release, nil
}

func verifyBinary(dst io.Writer, src io.Reader, release manifest) error {
	hash := sha256.New()
	size, err := io.Copy(io.MultiWriter(dst, hash), io.LimitReader(src, release.Size+1))
	if err != nil {
		return err
	}
	if size != release.Size || !strings.EqualFold(hex.EncodeToString(hash.Sum(nil)), release.SHA256) {
		return errors.New("download does not match the signed release")
	}
	return nil
}

func downloadBinary(ctx context.Context, url, target string, release manifest) error {
	body, err := open(ctx, url)
	if err != nil {
		return err
	}
	defer body.Close()
	file, err := os.OpenFile(target, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if err != nil {
		return err
	}
	defer file.Close()
	if err := verifyBinary(file, body, release); err != nil {
		return err
	}
	return file.Close()
}

func copyFile(source, target string) error {
	in, err := os.Open(source)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.OpenFile(target, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0700)
	if err != nil {
		return err
	}
	defer out.Close()
	if _, err := io.Copy(out, in); err != nil {
		return err
	}
	return out.Close()
}
