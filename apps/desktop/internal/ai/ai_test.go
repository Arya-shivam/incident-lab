package ai

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"incidentlab/desktop/internal/catalog"
	"incidentlab/desktop/internal/store"
)

func testServices(t *testing.T) (*Service, *store.Service) {
	t.Helper()
	st, err := store.Open(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatalf("open store: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() })
	catData := []byte(`{"catalog":{"domains":[],"incidents":[]},"briefs":[{"id":"lab-1","title":"Cache Bug","scenario":"Prices stay stale","brief":"Inspect Redis.","objectives":["Fix invalidation"],"reproduction":["Update price"]}]}`)
	cat, err := catalog.Load(catData)
	if err != nil {
		t.Fatalf("load catalog: %v", err)
	}
	svc := &Service{store: st, catalog: cat}
	t.Cleanup(svc.Close)
	return svc, st
}

func TestConfigPersistenceAndAPIKeyMasking(t *testing.T) {
	svc, _ := testServices(t)

	saved, err := svc.SaveConfig(Config{
		Provider:   ProviderAPIKey,
		Model:      "gpt-4.1-mini",
		APIBaseURL: "https://api.openai.com/v1",
		APIKey:     "sk-secret-123",
	})
	if err != nil {
		t.Fatalf("save config: %v", err)
	}
	if saved.APIKey != "" || !saved.APIKeySet {
		t.Fatalf("expected masked api key, got %+v", saved)
	}

	// Updating model while keeping APIKeySet=true preserves the stored secret.
	updated, err := svc.SaveConfig(Config{
		Provider:   ProviderAPIKey,
		Model:      "gpt-4.1",
		APIBaseURL: "https://api.openai.com/v1",
		APIKeySet:  true,
	})
	if err != nil || !updated.APIKeySet || updated.Model != "gpt-4.1" {
		t.Fatalf("expected preserved key, got %+v err=%v", updated, err)
	}
	stored, err := svc.loadStored()
	if err != nil || stored.APIKey != "sk-secret-123" {
		t.Fatalf("stored key lost: %q err=%v", stored.APIKey, err)
	}
}

func TestAskWithMockOpenAIAndLocalProxy(t *testing.T) {
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer test-key" {
			http.Error(w, "bad auth", http.StatusUnauthorized)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"choices": []map[string]any{
				{"message": map[string]any{"role": "assistant", "content": "Check the cache TTL and invalidation hook."}},
			},
		})
	}))
	defer mock.Close()

	svc, st := testServices(t)
	if _, err := svc.SaveConfig(Config{
		Provider:   ProviderAPIKey,
		Model:      "test-model",
		APIBaseURL: mock.URL,
		APIKey:     "test-key",
	}); err != nil {
		t.Fatalf("save config: %v", err)
	}

	resp, err := svc.Ask(context.Background(), "lab-1", "Where should I look first?")
	if err != nil {
		t.Fatalf("ask: %v", err)
	}
	if !strings.Contains(resp.AssistantMessage.Content, "cache TTL") {
		t.Fatalf("unexpected reply: %+v", resp.AssistantMessage)
	}

	msgs, err := st.ListMessages("lab-1")
	if err != nil || len(msgs) != 2 {
		t.Fatalf("expected 2 saved messages, got %d err=%v", len(msgs), err)
	}

	env := svc.WorkbenchEnv()
	if len(env) != 3 {
		t.Fatalf("expected 3 proxy env vars, got %v", env)
	}
}
