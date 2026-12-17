package runner

import (
	"bytes"
	"context"
	"os/exec"
	"runtime"
	"strings"
	"sync"
	"time"
)

type RuntimeStatus struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Installed bool   `json:"installed"`
	Ready     bool   `json:"ready"`
	Version   string `json:"version"`
	Path      string `json:"path"`
	Detail    string `json:"detail"`
}

func runQuick(ctx context.Context, bin string, args ...string) (string, error) {
	tCtx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()
	cmd := exec.CommandContext(tCtx, bin, args...)
	hideWindow(cmd)
	var out, errOut bytes.Buffer
	cmd.Stdout = &out
	cmd.Stderr = &errOut
	err := cmd.Run()
	combined := strings.TrimSpace(out.String())
	if combined == "" {
		combined = strings.TrimSpace(errOut.String())
	}
	return firstNonEmptyLine(combined), err
}

func firstNonEmptyLine(s string) string {
	for _, line := range strings.Split(s, "\n") {
		line = strings.TrimSpace(line)
		if line != "" {
			return line
		}
	}
	return ""
}

func findJava() (string, string) {
	javac, _ := exec.LookPath("javac")
	java, _ := exec.LookPath("java")
	return javac, java
}

func findPython() string {
	candidates := []string{"python3", "python"}
	if runtime.GOOS == "windows" {
		candidates = []string{"python", "python3", "py"}
	}
	for _, c := range candidates {
		if p, err := exec.LookPath(c); err == nil {
			// Skip Windows Store stub if it fails --version
			if _, vErr := runQuick(context.Background(), p, "--version"); vErr == nil {
				return p
			}
		}
	}
	return ""
}

func findNode() string {
	p, _ := exec.LookPath("node")
	return p
}

func findGo() string {
	p, _ := exec.LookPath("go")
	return p
}

func findDocker() string {
	p, _ := exec.LookPath("docker")
	return p
}

func (s *Service) DetectRuntimes(ctx context.Context) []RuntimeStatus {
	statuses := make([]RuntimeStatus, 5)
	var wg sync.WaitGroup
	wg.Add(5)

	// Java
	go func() {
		defer wg.Done()
		st := RuntimeStatus{ID: "java", Name: "Java", Detail: "Install JDK 17+ to run Java exercises locally without Docker."}
		javac, java := findJava()
		if javac != "" && java != "" {
			st.Installed = true
			st.Ready = true
			st.Path = java
			if v, err := runQuick(ctx, java, "-version"); err == nil {
				st.Version = v
			}
			st.Detail = "Runs Java LLD and coding exercises locally — no Docker needed."
		} else if java != "" {
			st.Installed = true
			st.Path = java
			st.Detail = "JRE found, but javac (JDK) is missing. Install a JDK to compile Java locally."
		}
		statuses[0] = st
	}()

	// Python
	go func() {
		defer wg.Done()
		st := RuntimeStatus{ID: "python", Name: "Python", Detail: "Install Python 3.10+ to run Python exercises locally without Docker."}
		if py := findPython(); py != "" {
			st.Installed = true
			st.Ready = true
			st.Path = py
			if v, err := runQuick(ctx, py, "--version"); err == nil {
				st.Version = v
			}
			st.Detail = "Runs Python LLD and backend exercises locally — no Docker needed."
		}
		statuses[1] = st
	}()

	// JavaScript (Node)
	go func() {
		defer wg.Done()
		st := RuntimeStatus{ID: "javascript", Name: "JavaScript (Node.js)", Detail: "Install Node.js 20+ to run JS exercises locally without Docker."}
		if node := findNode(); node != "" {
			st.Installed = true
			st.Ready = true
			st.Path = node
			if v, err := runQuick(ctx, node, "--version"); err == nil {
				st.Version = "Node " + v
			}
			st.Detail = "Runs JavaScript/Node exercises locally — no Docker needed."
		}
		statuses[2] = st
	}()

	// Go
	go func() {
		defer wg.Done()
		st := RuntimeStatus{ID: "go", Name: "Go", Detail: "Install Go 1.22+ to run Go labs locally without Docker."}
		if goBin := findGo(); goBin != "" {
			st.Installed = true
			st.Ready = true
			st.Path = goBin
			if v, err := runQuick(ctx, goBin, "version"); err == nil {
				st.Version = v
			}
			st.Detail = "Runs standalone Go labs locally — no Docker needed."
		}
		statuses[3] = st
	}()

	// Docker
	go func() {
		defer wg.Done()
		st := RuntimeStatus{ID: "docker", Name: "Docker", Detail: "Only needed for Postgres, Redis, and Kubernetes labs (or missing local languages)."}
		if docker := findDocker(); docker != "" {
			st.Installed = true
			st.Path = docker
			if v, err := runQuick(ctx, docker, "info", "--format", "Docker {{.ServerVersion}} ({{.OSType}})"); err == nil {
				st.Ready = true
				st.Version = v
				st.Detail = "Docker daemon is running — database and Kubernetes labs are ready."
			} else {
				st.Detail = "Installed, but Docker Desktop is stopped. Start it only when you open a Postgres, Redis, or Kubernetes lab."
			}
		}
		statuses[4] = st
	}()

	wg.Wait()
	return statuses
}
