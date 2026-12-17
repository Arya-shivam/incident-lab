package store

import (
	"database/sql"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	_ "modernc.org/sqlite"
)

type ExerciseProgress struct {
	ExerciseID   string `json:"exerciseId"`
	Title        string `json:"title"`
	Kind         string `json:"kind"`
	Status       string `json:"status"`
	Notes        string `json:"notes"`
	OpenedCount  int    `json:"openedCount"`
	LastOpenedAt string `json:"lastOpenedAt"`
	CompletedAt  string `json:"completedAt"`
	UpdatedAt    string `json:"updatedAt"`
}

type ActivityItem struct {
	ID            int64  `json:"id"`
	ExerciseID    string `json:"exerciseId"`
	ExerciseTitle string `json:"exerciseTitle"`
	Action        string `json:"action"`
	Detail        string `json:"detail"`
	CreatedAt     string `json:"createdAt"`
}

type DashboardSummary struct {
	CompletedCount  int                `json:"completedCount"`
	InProgressCount int                `json:"inProgressCount"`
	TotalOpened     int                `json:"totalOpened"`
	QuestionsAsked  int                `json:"questionsAsked"`
	ActiveDays      int                `json:"activeDays"`
	LastExercise    *ExerciseProgress  `json:"lastExercise"`
	Progress        []ExerciseProgress `json:"progress"`
	RecentActivity  []ActivityItem     `json:"recentActivity"`
}

type ChatMessage struct {
	ID         int64  `json:"id"`
	ExerciseID string `json:"exerciseId"`
	Role       string `json:"role"`
	Provider   string `json:"provider"`
	Model      string `json:"model"`
	Content    string `json:"content"`
	CreatedAt  string `json:"createdAt"`
}

type StorageInfo struct {
	Path             string `json:"path"`
	SizeBytes        int64  `json:"sizeBytes"`
	ExercisesTracked int    `json:"exercisesTracked"`
	ActivityCount    int    `json:"activityCount"`
	MessageCount     int    `json:"messageCount"`
}

type Service struct {
	mu   sync.Mutex
	db   *sql.DB
	path string
}

func Open(dbPath string) (*Service, error) {
	if err := os.MkdirAll(filepath.Dir(dbPath), 0700); err != nil {
		return nil, fmt.Errorf("create data directory: %w", err)
	}
	db, err := sql.Open("sqlite", dbPath)
	if err != nil {
		return nil, fmt.Errorf("open sqlite database: %w", err)
	}
	db.SetMaxOpenConns(1)
	svc := &Service{db: db, path: dbPath}
	if err := svc.migrate(); err != nil {
		_ = db.Close()
		return nil, err
	}
	return svc, nil
}

func (s *Service) Close() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.db == nil {
		return nil
	}
	return s.db.Close()
}

func (s *Service) migrate() error {
	statements := []string{
		`PRAGMA journal_mode = WAL;`,
		`PRAGMA busy_timeout = 5000;`,
		`PRAGMA foreign_keys = ON;`,
		`CREATE TABLE IF NOT EXISTS settings (
			key TEXT PRIMARY KEY,
			value TEXT NOT NULL,
			updated_at TEXT NOT NULL
		);`,
		`CREATE TABLE IF NOT EXISTS exercise_progress (
			exercise_id TEXT PRIMARY KEY,
			title TEXT NOT NULL,
			kind TEXT NOT NULL DEFAULT 'domain',
			status TEXT NOT NULL DEFAULT 'in_progress',
			notes TEXT NOT NULL DEFAULT '',
			opened_count INTEGER NOT NULL DEFAULT 1,
			last_opened_at TEXT NOT NULL,
			completed_at TEXT NOT NULL DEFAULT '',
			updated_at TEXT NOT NULL
		);`,
		`CREATE TABLE IF NOT EXISTS activity_log (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			exercise_id TEXT NOT NULL DEFAULT '',
			exercise_title TEXT NOT NULL DEFAULT '',
			action TEXT NOT NULL,
			detail TEXT NOT NULL DEFAULT '',
			created_at TEXT NOT NULL
		);`,
		`CREATE INDEX IF NOT EXISTS idx_activity_created ON activity_log(created_at DESC);`,
		`CREATE TABLE IF NOT EXISTS ai_messages (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			exercise_id TEXT NOT NULL,
			role TEXT NOT NULL,
			provider TEXT NOT NULL DEFAULT '',
			model TEXT NOT NULL DEFAULT '',
			content TEXT NOT NULL,
			created_at TEXT NOT NULL
		);`,
		`CREATE INDEX IF NOT EXISTS idx_ai_messages_exercise ON ai_messages(exercise_id, id ASC);`,
		`CREATE TABLE IF NOT EXISTS scratchpad_drafts (
			name TEXT PRIMARY KEY,
			content TEXT NOT NULL,
			updated_at TEXT NOT NULL
		);`,
		`CREATE TABLE IF NOT EXISTS workspace_files (
			exercise_id TEXT NOT NULL,
			language TEXT NOT NULL,
			file_path TEXT NOT NULL,
			content TEXT NOT NULL,
			updated_at TEXT NOT NULL,
			PRIMARY KEY (exercise_id, language, file_path)
		);`,
		`CREATE TABLE IF NOT EXISTS test_runs (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			exercise_id TEXT NOT NULL,
			language TEXT NOT NULL,
			passed INTEGER NOT NULL,
			passed_count INTEGER NOT NULL DEFAULT 0,
			total_count INTEGER NOT NULL DEFAULT 0,
			output TEXT NOT NULL,
			duration_ms INTEGER NOT NULL DEFAULT 0,
			created_at TEXT NOT NULL
		);`,
	}
	for _, stmt := range statements {
		if _, err := s.db.Exec(stmt); err != nil {
			return fmt.Errorf("migrate sqlite schema: %w", err)
		}
	}
	return nil
}

func nowUTC() string {
	return time.Now().UTC().Format(time.RFC3339)
}

func (s *Service) GetSetting(key string) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var value string
	err := s.db.QueryRow(`SELECT value FROM settings WHERE key = ?`, key).Scan(&value)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	return value, err
}

func (s *Service) SetSetting(key, value string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	_, err := s.db.Exec(
		`INSERT INTO settings(key, value, updated_at) VALUES(?, ?, ?)
		 ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
		key, value, nowUTC(),
	)
	return err
}

func (s *Service) RecordOpen(exerciseID, title, kind string) (ExerciseProgress, error) {
	exerciseID = strings.TrimSpace(exerciseID)
	if exerciseID == "" {
		return ExerciseProgress{}, errors.New("exercise id is required")
	}
	if kind == "" {
		kind = "domain"
	}
	now := nowUTC()
	s.mu.Lock()
	defer s.mu.Unlock()

	_, err := s.db.Exec(
		`INSERT INTO exercise_progress(exercise_id, title, kind, status, notes, opened_count, last_opened_at, completed_at, updated_at)
		 VALUES(?, ?, ?, 'in_progress', '', 1, ?, '', ?)
		 ON CONFLICT(exercise_id) DO UPDATE SET
		   title = excluded.title,
		   kind = excluded.kind,
		   status = CASE WHEN exercise_progress.status = 'not_started' THEN 'in_progress' ELSE exercise_progress.status END,
		   opened_count = exercise_progress.opened_count + 1,
		   last_opened_at = excluded.last_opened_at,
		   updated_at = excluded.updated_at`,
		exerciseID, title, kind, now, now,
	)
	if err != nil {
		return ExerciseProgress{}, err
	}
	if err := s.logActivityLocked(exerciseID, title, "opened_exercise", "Opened "+title, now); err != nil {
		return ExerciseProgress{}, err
	}
	return s.getProgressLocked(exerciseID)
}

func (s *Service) SetStatus(exerciseID, title, kind, status string) (ExerciseProgress, error) {
	exerciseID = strings.TrimSpace(exerciseID)
	if exerciseID == "" {
		return ExerciseProgress{}, errors.New("exercise id is required")
	}
	switch status {
	case "not_started", "in_progress", "completed":
	default:
		return ExerciseProgress{}, fmt.Errorf("invalid status %q", status)
	}
	if kind == "" {
		kind = "domain"
	}
	now := nowUTC()
	completedAt := ""
	if status == "completed" {
		completedAt = now
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	_, err := s.db.Exec(
		`INSERT INTO exercise_progress(exercise_id, title, kind, status, notes, opened_count, last_opened_at, completed_at, updated_at)
		 VALUES(?, ?, ?, ?, '', 1, ?, ?, ?)
		 ON CONFLICT(exercise_id) DO UPDATE SET
		   title = CASE WHEN excluded.title <> '' THEN excluded.title ELSE exercise_progress.title END,
		   kind = CASE WHEN excluded.kind <> '' THEN excluded.kind ELSE exercise_progress.kind END,
		   status = excluded.status,
		   completed_at = CASE WHEN excluded.status = 'completed' THEN excluded.completed_at ELSE '' END,
		   updated_at = excluded.updated_at`,
		exerciseID, title, kind, status, now, completedAt, now,
	)
	if err != nil {
		return ExerciseProgress{}, err
	}

	action := "marked_in_progress"
	detail := "Marked " + title + " in progress"
	if status == "completed" {
		action = "completed_exercise"
		detail = "Completed " + title
	} else if status == "not_started" {
		action = "reset_progress"
		detail = "Reset progress on " + title
	}
	if err := s.logActivityLocked(exerciseID, title, action, detail, now); err != nil {
		return ExerciseProgress{}, err
	}
	return s.getProgressLocked(exerciseID)
}

func (s *Service) SaveNotes(exerciseID, title, kind, notes string) (ExerciseProgress, error) {
	exerciseID = strings.TrimSpace(exerciseID)
	if exerciseID == "" {
		return ExerciseProgress{}, errors.New("exercise id is required")
	}
	if kind == "" {
		kind = "domain"
	}
	now := nowUTC()
	s.mu.Lock()
	defer s.mu.Unlock()

	_, err := s.db.Exec(
		`INSERT INTO exercise_progress(exercise_id, title, kind, status, notes, opened_count, last_opened_at, completed_at, updated_at)
		 VALUES(?, ?, ?, 'in_progress', ?, 1, ?, '', ?)
		 ON CONFLICT(exercise_id) DO UPDATE SET
		   title = CASE WHEN excluded.title <> '' THEN excluded.title ELSE exercise_progress.title END,
		   notes = excluded.notes,
		   updated_at = excluded.updated_at`,
		exerciseID, title, kind, notes, now, now,
	)
	if err != nil {
		return ExerciseProgress{}, err
	}
	return s.getProgressLocked(exerciseID)
}

func (s *Service) GetProgress(exerciseID string) (ExerciseProgress, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	p, err := s.getProgressLocked(exerciseID)
	if errors.Is(err, sql.ErrNoRows) {
		return ExerciseProgress{ExerciseID: exerciseID, Status: "not_started"}, nil
	}
	return p, err
}

func (s *Service) getProgressLocked(exerciseID string) (ExerciseProgress, error) {
	var p ExerciseProgress
	err := s.db.QueryRow(
		`SELECT exercise_id, title, kind, status, notes, opened_count, last_opened_at, completed_at, updated_at
		 FROM exercise_progress WHERE exercise_id = ?`,
		exerciseID,
	).Scan(&p.ExerciseID, &p.Title, &p.Kind, &p.Status, &p.Notes, &p.OpenedCount, &p.LastOpenedAt, &p.CompletedAt, &p.UpdatedAt)
	return p, err
}

func (s *Service) LogActivity(exerciseID, exerciseTitle, action, detail string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.logActivityLocked(exerciseID, exerciseTitle, action, detail, nowUTC())
}

func (s *Service) logActivityLocked(exerciseID, exerciseTitle, action, detail, createdAt string) error {
	_, err := s.db.Exec(
		`INSERT INTO activity_log(exercise_id, exercise_title, action, detail, created_at) VALUES(?, ?, ?, ?, ?)`,
		exerciseID, exerciseTitle, action, detail, createdAt,
	)
	return err
}

func (s *Service) GetDashboard() (DashboardSummary, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	summary := DashboardSummary{
		Progress:       []ExerciseProgress{},
		RecentActivity: []ActivityItem{},
	}

	rows, err := s.db.Query(
		`SELECT exercise_id, title, kind, status, notes, opened_count, last_opened_at, completed_at, updated_at
		 FROM exercise_progress
		 ORDER BY last_opened_at DESC`,
	)
	if err != nil {
		return summary, err
	}
	defer rows.Close()
	for rows.Next() {
		var p ExerciseProgress
		if err := rows.Scan(&p.ExerciseID, &p.Title, &p.Kind, &p.Status, &p.Notes, &p.OpenedCount, &p.LastOpenedAt, &p.CompletedAt, &p.UpdatedAt); err != nil {
			return summary, err
		}
		summary.Progress = append(summary.Progress, p)
		summary.TotalOpened += p.OpenedCount
		if p.Status == "completed" {
			summary.CompletedCount++
		} else if p.Status == "in_progress" {
			summary.InProgressCount++
		}
		if summary.LastExercise == nil && p.Status != "not_started" {
			copyP := p
			summary.LastExercise = &copyP
		}
	}
	if err := rows.Err(); err != nil {
		return summary, err
	}

	_ = s.db.QueryRow(`SELECT COUNT(*) FROM ai_messages WHERE role = 'user'`).Scan(&summary.QuestionsAsked)
	_ = s.db.QueryRow(`SELECT COUNT(DISTINCT substr(created_at, 1, 10)) FROM activity_log`).Scan(&summary.ActiveDays)

	actRows, err := s.db.Query(
		`SELECT id, exercise_id, exercise_title, action, detail, created_at
		 FROM activity_log
		 ORDER BY id DESC
		 LIMIT 25`,
	)
	if err != nil {
		return summary, err
	}
	defer actRows.Close()
	for actRows.Next() {
		var a ActivityItem
		if err := actRows.Scan(&a.ID, &a.ExerciseID, &a.ExerciseTitle, &a.Action, &a.Detail, &a.CreatedAt); err != nil {
			return summary, err
		}
		summary.RecentActivity = append(summary.RecentActivity, a)
	}
	return summary, actRows.Err()
}

func (s *Service) AddMessage(exerciseID, role, provider, model, content string) (ChatMessage, error) {
	now := nowUTC()
	s.mu.Lock()
	defer s.mu.Unlock()
	res, err := s.db.Exec(
		`INSERT INTO ai_messages(exercise_id, role, provider, model, content, created_at) VALUES(?, ?, ?, ?, ?, ?)`,
		exerciseID, role, provider, model, content, now,
	)
	if err != nil {
		return ChatMessage{}, err
	}
	id, _ := res.LastInsertId()
	return ChatMessage{
		ID:         id,
		ExerciseID: exerciseID,
		Role:       role,
		Provider:   provider,
		Model:      model,
		Content:    content,
		CreatedAt:  now,
	}, nil
}

func (s *Service) ListMessages(exerciseID string) ([]ChatMessage, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	rows, err := s.db.Query(
		`SELECT id, exercise_id, role, provider, model, content, created_at
		 FROM ai_messages
		 WHERE exercise_id = ?
		 ORDER BY id ASC
		 LIMIT 100`,
		exerciseID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	messages := []ChatMessage{}
	for rows.Next() {
		var m ChatMessage
		if err := rows.Scan(&m.ID, &m.ExerciseID, &m.Role, &m.Provider, &m.Model, &m.Content, &m.CreatedAt); err != nil {
			return nil, err
		}
		messages = append(messages, m)
	}
	return messages, rows.Err()
}

func (s *Service) ClearMessages(exerciseID string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	_, err := s.db.Exec(`DELETE FROM ai_messages WHERE exercise_id = ?`, exerciseID)
	return err
}

func (s *Service) SaveDraft(name, content string) error {
	name = strings.TrimSpace(name)
	if name == "" {
		name = "scratchpad.go"
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	_, err := s.db.Exec(
		`INSERT INTO scratchpad_drafts(name, content, updated_at) VALUES(?, ?, ?)
		 ON CONFLICT(name) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at`,
		name, content, nowUTC(),
	)
	return err
}

func (s *Service) GetDraft(name string) (string, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		name = "scratchpad.go"
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	var content string
	err := s.db.QueryRow(`SELECT content FROM scratchpad_drafts WHERE name = ?`, name).Scan(&content)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	return content, err
}

func (s *Service) SaveWorkspaceFile(exerciseID, language, filePath, content string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	_, err := s.db.Exec(
		`INSERT INTO workspace_files(exercise_id, language, file_path, content, updated_at) VALUES(?, ?, ?, ?, ?)
		 ON CONFLICT(exercise_id, language, file_path) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at`,
		exerciseID, language, filePath, content, nowUTC(),
	)
	return err
}

func (s *Service) LoadWorkspaceFiles(exerciseID, language string) (map[string]string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	rows, err := s.db.Query(
		`SELECT file_path, content FROM workspace_files WHERE exercise_id = ? AND language = ?`,
		exerciseID, language,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]string{}
	for rows.Next() {
		var p, c string
		if err := rows.Scan(&p, &c); err != nil {
			return nil, err
		}
		out[p] = c
	}
	return out, rows.Err()
}

func (s *Service) ResetWorkspaceFiles(exerciseID, language string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	_, err := s.db.Exec(`DELETE FROM workspace_files WHERE exercise_id = ? AND language = ?`, exerciseID, language)
	return err
}

func (s *Service) RecordTestRun(exerciseID, language string, passed bool, passedCount, totalCount int, output string, durationMs int64) error {
	p := 0
	if passed {
		p = 1
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	_, err := s.db.Exec(
		`INSERT INTO test_runs(exercise_id, language, passed, passed_count, total_count, output, duration_ms, created_at)
		 VALUES(?, ?, ?, ?, ?, ?, ?, ?)`,
		exerciseID, language, p, passedCount, totalCount, output, durationMs, nowUTC(),
	)
	return err
}

func (s *Service) ClearActivity() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	_, err := s.db.Exec(`DELETE FROM activity_log`)
	return err
}

func (s *Service) GetStorageInfo() (StorageInfo, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	info := StorageInfo{Path: s.path}
	if stat, err := os.Stat(s.path); err == nil {
		info.SizeBytes = stat.Size()
	}
	_ = s.db.QueryRow(`SELECT COUNT(*) FROM exercise_progress`).Scan(&info.ExercisesTracked)
	_ = s.db.QueryRow(`SELECT COUNT(*) FROM activity_log`).Scan(&info.ActivityCount)
	_ = s.db.QueryRow(`SELECT COUNT(*) FROM ai_messages`).Scan(&info.MessageCount)
	return info, nil
}
