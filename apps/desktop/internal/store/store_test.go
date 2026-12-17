package store

import (
	"path/filepath"
	"testing"
)

func TestStoreLifecycle(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "incident-lab.db")
	svc, err := Open(dbPath)
	if err != nil {
		t.Fatalf("open store: %v", err)
	}
	defer svc.Close()

	if err := svc.SetSetting("ai.provider", "claude-cli"); err != nil {
		t.Fatalf("set setting: %v", err)
	}
	got, err := svc.GetSetting("ai.provider")
	if err != nil || got != "claude-cli" {
		t.Fatalf("get setting: got %q, err %v", got, err)
	}

	p, err := svc.RecordOpen("cache-stale-price", "Stale Price Cache", "domain")
	if err != nil {
		t.Fatalf("record open: %v", err)
	}
	if p.Status != "in_progress" || p.OpenedCount != 1 {
		t.Fatalf("unexpected progress: %+v", p)
	}

	p, err = svc.SaveNotes("cache-stale-price", "Stale Price Cache", "domain", "Checked Redis TTL")
	if err != nil || p.Notes != "Checked Redis TTL" {
		t.Fatalf("save notes: %+v, err %v", p, err)
	}

	p, err = svc.SetStatus("cache-stale-price", "Stale Price Cache", "domain", "completed")
	if err != nil || p.Status != "completed" || p.CompletedAt == "" {
		t.Fatalf("set completed: %+v, err %v", p, err)
	}

	if _, err := svc.AddMessage("cache-stale-price", "user", "claude-cli", "sonnet", "Why is price stale?"); err != nil {
		t.Fatalf("add user message: %v", err)
	}
	if _, err := svc.AddMessage("cache-stale-price", "assistant", "claude-cli", "sonnet", "Check cache invalidation."); err != nil {
		t.Fatalf("add assistant message: %v", err)
	}
	msgs, err := svc.ListMessages("cache-stale-price")
	if err != nil || len(msgs) != 2 {
		t.Fatalf("list messages: len=%d err=%v", len(msgs), err)
	}

	if err := svc.SaveDraft("scratchpad.go", "package main\n// test\n"); err != nil {
		t.Fatalf("save draft: %v", err)
	}
	draft, err := svc.GetDraft("scratchpad.go")
	if err != nil || draft != "package main\n// test\n" {
		t.Fatalf("get draft: %q err=%v", draft, err)
	}

	dash, err := svc.GetDashboard()
	if err != nil {
		t.Fatalf("get dashboard: %v", err)
	}
	if dash.CompletedCount != 1 || dash.QuestionsAsked != 1 || dash.LastExercise == nil || dash.LastExercise.ExerciseID != "cache-stale-price" {
		t.Fatalf("unexpected dashboard: %+v", dash)
	}
	if len(dash.RecentActivity) < 2 {
		t.Fatalf("expected activity entries, got %d", len(dash.RecentActivity))
	}

	info, err := svc.GetStorageInfo()
	if err != nil || info.ExercisesTracked != 1 || info.MessageCount != 2 {
		t.Fatalf("unexpected storage info: %+v err=%v", info, err)
	}
}
