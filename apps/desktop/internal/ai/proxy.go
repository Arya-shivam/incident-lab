package ai

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"strings"
	"time"
)

type localProxy struct {
	server *http.Server
	port   int
	token  string
}

// WorkbenchEnv ensures the authenticated local OpenAI-compatible bridge is running
// and returns environment variables so the Docker workbench AI assistant can reuse
// the user's connected CLI subscription (no API key needed).
func (s *Service) WorkbenchEnv() []string {
	cfg, err := s.loadStored()
	if err != nil || cfg.Provider == ProviderNone {
		return nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.proxy == nil {
		p, err := s.startProxy()
		if err != nil {
			return nil
		}
		s.proxy = p
	}
	model := cfg.Model
	if model == "" {
		model = cfg.Provider
	}
	return []string{
		"OPENAI_API_KEY=" + s.proxy.token,
		fmt.Sprintf("OPENAI_BASE_URL=http://host.docker.internal:%d/v1", s.proxy.port),
		"OPENAI_MODEL=" + model,
	}
}

func (s *Service) Close() {
	s.mu.Lock()
	p := s.proxy
	s.proxy = nil
	s.mu.Unlock()
	if p != nil && p.server != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		_ = p.server.Shutdown(ctx)
	}
}

func (s *Service) startProxy() (*localProxy, error) {
	rawToken := make([]byte, 24)
	if _, err := rand.Read(rawToken); err != nil {
		return nil, err
	}
	token := hex.EncodeToString(rawToken)
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return nil, err
	}
	addr := ln.Addr().(*net.TCPAddr)
	mux := http.NewServeMux()
	mux.HandleFunc("/v1/chat/completions", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		auth := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
		if subtle.ConstantTimeCompare([]byte(auth), []byte(token)) != 1 {
			http.Error(w, "unauthorized", http.StatusUnauthorized)
			return
		}
		var req struct {
			Model    string `json:"model"`
			Messages []struct {
				Role    string `json:"role"`
				Content any    `json:"content"`
			} `json:"messages"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&req); err != nil {
			http.Error(w, "invalid request body", http.StatusBadRequest)
			return
		}
		cfg, err := s.loadStored()
		if err != nil || cfg.Provider == ProviderNone {
			http.Error(w, "no AI provider configured in Incident Lab desktop Settings", http.StatusServiceUnavailable)
			return
		}
		var prompt strings.Builder
		for _, m := range req.Messages {
			text, _ := m.Content.(string)
			if strings.TrimSpace(text) == "" {
				continue
			}
			prompt.WriteString(strings.ToUpper(m.Role) + ":\n" + text + "\n\n")
		}
		reply, err := runCompletion(r.Context(), cfg, prompt.String())
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadGateway)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"id":     "incident-lab-cli",
			"object": "chat.completion",
			"choices": []map[string]any{
				{
					"index": 0,
					"message": map[string]any{
						"role":    "assistant",
						"content": reply,
					},
					"finish_reason": "stop",
				},
			},
		})
	})
	srv := &http.Server{Handler: mux, ReadHeaderTimeout: 10 * time.Second}
	go func() { _ = srv.Serve(ln) }()
	return &localProxy{server: srv, port: addr.Port, token: token}, nil
}
