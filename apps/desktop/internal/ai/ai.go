package ai

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"

	"incidentlab/desktop/internal/catalog"
	"incidentlab/desktop/internal/store"
)

const (
	ProviderNone   = "none"
	ProviderClaude = "claude-cli"
	ProviderCodex  = "codex-cli"
	ProviderGemini = "gemini-cli"
	ProviderAPIKey = "api-key"

	configKey = "ai.config.v1"
)

type CLIDetection struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Installed bool   `json:"installed"`
	LoggedIn  bool   `json:"loggedIn"`
	Path      string `json:"path"`
	Version   string `json:"version"`
	Account   string `json:"account"`
	Detail    string `json:"detail"`
}

type Config struct {
	Provider   string `json:"provider"`
	Model      string `json:"model"`
	CustomPath string `json:"customPath"`
	APIBaseURL string `json:"apiBaseUrl"`
	APIKey     string `json:"apiKey"`
	APIKeySet  bool   `json:"apiKeySet"`
}

type storedConfig struct {
	Provider   string `json:"provider"`
	Model      string `json:"model"`
	CustomPath string `json:"customPath"`
	APIBaseURL string `json:"apiBaseUrl"`
	APIKey     string `json:"apiKey"`
}

type TestResult struct {
	OK        bool   `json:"ok"`
	Provider  string `json:"provider"`
	Reply     string `json:"reply"`
	LatencyMs int64  `json:"latencyMs"`
	Error     string `json:"error"`
}

type AskResponse struct {
	UserMessage      store.ChatMessage `json:"userMessage"`
	AssistantMessage store.ChatMessage `json:"assistantMessage"`
}

type Service struct {
	store   *store.Service
	catalog *catalog.CatalogService

	mu    sync.Mutex
	proxy *localProxy
}

func New(st *store.Service, cat *catalog.CatalogService) *Service {
	svc := &Service{store: st, catalog: cat}
	svc.autoSelectDefault()
	return svc
}

func (s *Service) autoSelectDefault() {
	raw, err := s.store.GetSetting(configKey)
	if err != nil || strings.TrimSpace(raw) != "" {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 6*time.Second)
	defer cancel()
	detected := s.DetectCLIs(ctx)
	for _, cli := range detected {
		if cli.Installed && cli.LoggedIn {
			_ = s.saveStored(storedConfig{
				Provider:   cli.ID,
				APIBaseURL: "https://api.openai.com/v1",
			})
			return
		}
	}
}

func (s *Service) loadStored() (storedConfig, error) {
	cfg := storedConfig{
		Provider:   ProviderNone,
		APIBaseURL: "https://api.openai.com/v1",
	}
	raw, err := s.store.GetSetting(configKey)
	if err != nil || strings.TrimSpace(raw) == "" {
		return cfg, err
	}
	if err := json.Unmarshal([]byte(raw), &cfg); err != nil {
		return storedConfig{Provider: ProviderNone, APIBaseURL: "https://api.openai.com/v1"}, nil
	}
	if cfg.Provider == "" {
		cfg.Provider = ProviderNone
	}
	if cfg.APIBaseURL == "" {
		cfg.APIBaseURL = "https://api.openai.com/v1"
	}
	return cfg, nil
}

func (s *Service) saveStored(cfg storedConfig) error {
	data, err := json.Marshal(cfg)
	if err != nil {
		return err
	}
	return s.store.SetSetting(configKey, string(data))
}

func (s *Service) GetConfig() (Config, error) {
	stored, err := s.loadStored()
	if err != nil {
		return Config{}, err
	}
	return Config{
		Provider:   stored.Provider,
		Model:      stored.Model,
		CustomPath: stored.CustomPath,
		APIBaseURL: stored.APIBaseURL,
		APIKey:     "",
		APIKeySet:  strings.TrimSpace(stored.APIKey) != "",
	}, nil
}

func (s *Service) SaveConfig(input Config) (Config, error) {
	switch input.Provider {
	case ProviderNone, ProviderClaude, ProviderCodex, ProviderGemini, ProviderAPIKey:
	default:
		return Config{}, fmt.Errorf("unsupported AI provider %q", input.Provider)
	}
	existing, _ := s.loadStored()
	next := storedConfig{
		Provider:   input.Provider,
		Model:      strings.TrimSpace(input.Model),
		CustomPath: strings.TrimSpace(input.CustomPath),
		APIBaseURL: strings.TrimSpace(input.APIBaseURL),
		APIKey:     strings.TrimSpace(input.APIKey),
	}
	if next.APIBaseURL == "" {
		next.APIBaseURL = "https://api.openai.com/v1"
	}
	if next.APIKey == "" && input.APIKeySet {
		next.APIKey = existing.APIKey
	}
	if err := s.saveStored(next); err != nil {
		return Config{}, err
	}
	label := providerDisplayName(next.Provider)
	_ = s.store.LogActivity("", "", "connected_cli", "AI provider set to "+label)
	return s.GetConfig()
}

func providerDisplayName(id string) string {
	switch id {
	case ProviderClaude:
		return "Claude Code CLI"
	case ProviderCodex:
		return "Codex CLI"
	case ProviderGemini:
		return "Gemini CLI"
	case ProviderAPIKey:
		return "API Key"
	default:
		return "Disabled"
	}
}

func (s *Service) DetectCLIs(ctx context.Context) []CLIDetection {
	results := make([]CLIDetection, 3)
	var wg sync.WaitGroup
	wg.Add(3)
	go func() {
		defer wg.Done()
		results[0] = detectClaude(ctx)
	}()
	go func() {
		defer wg.Done()
		results[1] = detectCodex(ctx)
	}()
	go func() {
		defer wg.Done()
		results[2] = detectGemini(ctx)
	}()
	wg.Wait()
	return results
}

func findExecutable(customPath string, names ...string) string {
	if customPath = strings.TrimSpace(customPath); customPath != "" {
		if info, err := os.Stat(customPath); err == nil && !info.IsDir() {
			return customPath
		}
		if p, err := exec.LookPath(customPath); err == nil {
			return p
		}
	}
	for _, name := range names {
		if p, err := exec.LookPath(name); err == nil {
			return p
		}
	}
	home, _ := os.UserHomeDir()
	appData := os.Getenv("APPDATA")
	localAppData := os.Getenv("LOCALAPPDATA")
	dirs := []string{}
	if home != "" {
		dirs = append(dirs,
			filepath.Join(home, ".local", "bin"),
			filepath.Join(home, ".npm-global", "bin"),
			filepath.Join(home, ".bun", "bin"),
		)
	}
	if appData != "" {
		dirs = append(dirs, filepath.Join(appData, "npm"))
	}
	if localAppData != "" {
		dirs = append(dirs, filepath.Join(localAppData, "Programs"))
	}
	for _, dir := range dirs {
		for _, name := range names {
			candidate := filepath.Join(dir, name)
			if info, err := os.Stat(candidate); err == nil && !info.IsDir() {
				return candidate
			}
		}
	}
	return ""
}

func runHidden(ctx context.Context, bin string, args []string, stdin string, env []string) (string, string, error) {
	cmd := exec.CommandContext(ctx, bin, args...)
	cmd.Dir = os.TempDir()
	if len(env) > 0 {
		cmd.Env = env
	}
	hideWindow(cmd)
	if stdin != "" {
		cmd.Stdin = strings.NewReader(stdin)
	}
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	err := cmd.Run()
	return stdout.String(), stderr.String(), err
}

func filterEnv(stripKeys ...string) []string {
	stripped := make(map[string]struct{}, len(stripKeys))
	for _, k := range stripKeys {
		stripped[strings.ToUpper(k)] = struct{}{}
	}
	out := make([]string, 0, len(os.Environ()))
	for _, entry := range os.Environ() {
		name, _, ok := strings.Cut(entry, "=")
		if !ok {
			continue
		}
		if _, drop := stripped[strings.ToUpper(name)]; drop {
			continue
		}
		out = append(out, entry)
	}
	return out
}

func detectClaude(ctx context.Context) CLIDetection {
	d := CLIDetection{
		ID:     ProviderClaude,
		Name:   "Claude Code CLI",
		Detail: `Install Claude Code CLI and run "claude login" to use your Claude subscription.`,
	}
	names := []string{"claude"}
	if runtime.GOOS == "windows" {
		names = []string{"claude.exe", "claude.cmd", "claude"}
	}
	bin := findExecutable("", names...)
	if bin == "" {
		return d
	}
	d.Installed = true
	d.Path = bin

	vCtx, cancelV := context.WithTimeout(ctx, 4*time.Second)
	if out, _, err := runHidden(vCtx, bin, []string{"--version"}, "", nil); err == nil {
		d.Version = strings.TrimSpace(firstLine(out))
	}
	cancelV()

	aCtx, cancelA := context.WithTimeout(ctx, 6*time.Second)
	defer cancelA()
	out, _, err := runHidden(aCtx, bin, []string{"auth", "status"}, "", filterEnv("ANTHROPIC_API_KEY"))
	if err != nil {
		d.Detail = `Installed, but not logged in. Run "claude login" in a terminal, then refresh.`
		return d
	}
	var parsed struct {
		LoggedIn         bool   `json:"loggedIn"`
		Email            string `json:"email"`
		SubscriptionType string `json:"subscriptionType"`
		PlanTier         string `json:"planTier"`
		AuthMethod       string `json:"authMethod"`
	}
	if json.Unmarshal([]byte(out), &parsed) == nil && parsed.LoggedIn {
		d.LoggedIn = true
		plan := parsed.PlanTier
		if plan == "" {
			plan = parsed.SubscriptionType
		}
		if parsed.Email != "" && plan != "" {
			d.Account = fmt.Sprintf("%s (%s)", parsed.Email, capitalize(plan))
		} else if parsed.Email != "" {
			d.Account = parsed.Email
		} else if parsed.AuthMethod != "" {
			d.Account = parsed.AuthMethod
		} else {
			d.Account = "Claude subscription"
		}
		d.Detail = "Ready to use with your Claude subscription (no API key required)."
	} else {
		d.Detail = `Installed, but not logged in. Run "claude login" in a terminal, then refresh.`
	}
	return d
}

func detectCodex(ctx context.Context) CLIDetection {
	d := CLIDetection{
		ID:     ProviderCodex,
		Name:   "Codex CLI",
		Detail: `Install Codex CLI (npm i -g @openai/codex) and run "codex login" to use your ChatGPT subscription.`,
	}
	names := []string{"codex"}
	if runtime.GOOS == "windows" {
		names = []string{"codex.cmd", "codex.exe", "codex"}
	}
	bin := findExecutable("", names...)
	if bin == "" {
		return d
	}
	d.Installed = true
	d.Path = bin

	vCtx, cancelV := context.WithTimeout(ctx, 4*time.Second)
	if out, _, err := runHidden(vCtx, bin, []string{"--version"}, "", nil); err == nil {
		d.Version = strings.TrimSpace(firstLine(out))
	}
	cancelV()

	aCtx, cancelA := context.WithTimeout(ctx, 6*time.Second)
	defer cancelA()
	out, errOut, err := runHidden(aCtx, bin, []string{"login", "status"}, "", filterEnv("OPENAI_API_KEY"))
	combined := strings.TrimSpace(out + "\n" + errOut)
	if err == nil && strings.Contains(strings.ToLower(combined), "logged in") {
		d.LoggedIn = true
		d.Account = firstLine(combined)
		d.Detail = "Ready to use with your Codex / ChatGPT subscription (no API key required)."
	} else {
		d.Detail = `Installed, but not logged in. Run "codex login" in a terminal, then refresh.`
	}
	return d
}

func detectGemini(ctx context.Context) CLIDetection {
	d := CLIDetection{
		ID:     ProviderGemini,
		Name:   "Gemini CLI",
		Detail: `Install Gemini CLI (npm i -g @google/gemini-cli) and sign in with your Google account.`,
	}
	names := []string{"gemini"}
	if runtime.GOOS == "windows" {
		names = []string{"gemini.cmd", "gemini.exe", "gemini"}
	}
	bin := findExecutable("", names...)
	if bin == "" {
		return d
	}
	d.Installed = true
	d.Path = bin

	vCtx, cancelV := context.WithTimeout(ctx, 4*time.Second)
	if out, _, err := runHidden(vCtx, bin, []string{"--version"}, "", nil); err == nil {
		d.Version = strings.TrimSpace(firstLine(out))
	}
	cancelV()

	home, _ := os.UserHomeDir()
	if home != "" {
		if _, err := os.Stat(filepath.Join(home, ".gemini", "oauth_creds.json")); err == nil {
			d.LoggedIn = true
			d.Account = "Google OAuth login"
			d.Detail = "Ready to use with your Gemini CLI subscription."
			return d
		}
	}
	d.Detail = `Installed. Sign in by running "gemini" once in a terminal, then test connection.`
	return d
}

func capitalize(s string) string {
	s = strings.TrimSpace(s)
	if s == "" {
		return ""
	}
	return strings.ToUpper(s[:1]) + s[1:]
}

func firstLine(text string) string {
	for _, line := range strings.Split(text, "\n") {
		line = strings.TrimSpace(line)
		if line != "" {
			return line
		}
	}
	return ""
}

func (s *Service) TestConnection(ctx context.Context, input Config) TestResult {
	start := time.Now()
	cfg := storedConfig{
		Provider:   input.Provider,
		Model:      strings.TrimSpace(input.Model),
		CustomPath: strings.TrimSpace(input.CustomPath),
		APIBaseURL: strings.TrimSpace(input.APIBaseURL),
		APIKey:     strings.TrimSpace(input.APIKey),
	}
	if cfg.APIKey == "" && input.APIKeySet {
		existing, _ := s.loadStored()
		cfg.APIKey = existing.APIKey
	}
	if cfg.APIBaseURL == "" {
		cfg.APIBaseURL = "https://api.openai.com/v1"
	}
	tCtx, cancel := context.WithTimeout(ctx, 90*time.Second)
	defer cancel()
	reply, err := runCompletion(tCtx, cfg, "Reply with exactly: Incident Lab connected.")
	ms := time.Since(start).Milliseconds()
	if err != nil {
		return TestResult{
			OK:        false,
			Provider:  cfg.Provider,
			LatencyMs: ms,
			Error:     err.Error(),
		}
	}
	return TestResult{
		OK:        true,
		Provider:  cfg.Provider,
		Reply:     strings.TrimSpace(reply),
		LatencyMs: ms,
	}
}

func (s *Service) Ask(ctx context.Context, exerciseID, question string) (AskResponse, error) {
	return s.AskWithContext(ctx, exerciseID, "", "", "", question)
}

func (s *Service) AskWithContext(ctx context.Context, exerciseID, language, codeContext, testOutput, question string) (AskResponse, error) {
	question = strings.TrimSpace(question)
	if question == "" {
		return AskResponse{}, errors.New("enter a question first")
	}
	cfg, err := s.loadStored()
	if err != nil {
		return AskResponse{}, err
	}
	if cfg.Provider == ProviderNone {
		return AskResponse{}, errors.New("No AI provider connected. Open Settings to connect Claude CLI, Codex CLI, Gemini CLI, or an API key.")
	}

	var briefContext strings.Builder
	title := exerciseID
	if title == "" || title == "scratchpad" {
		title = "Scratchpad"
	}
	if exerciseID != "" && exerciseID != "scratchpad" {
		if brief, err := s.catalog.GetBrief(exerciseID); err == nil {
			title = brief.Title
			briefContext.WriteString("Exercise: " + brief.Title + "\n")
			if brief.Scenario != "" {
				briefContext.WriteString("Scenario: " + brief.Scenario + "\n")
			}
			if brief.Brief != "" {
				briefContext.WriteString("Brief:\n" + brief.Brief + "\n")
			}
			if len(brief.Objectives) > 0 {
				briefContext.WriteString("Objectives:\n- " + strings.Join(brief.Objectives, "\n- ") + "\n")
			}
		} else {
			briefContext.WriteString("Exercise ID: " + exerciseID + "\n")
		}
		if progress, err := s.store.GetProgress(exerciseID); err == nil {
			if progress.Title != "" {
				title = progress.Title
			}
			if strings.TrimSpace(progress.Notes) != "" {
				briefContext.WriteString("\nLearner's saved notes:\n" + progress.Notes + "\n")
			}
		}
	}
	if strings.TrimSpace(language) != "" {
		briefContext.WriteString("\nLanguage: " + language + "\n")
	}
	if strings.TrimSpace(codeContext) != "" {
		briefContext.WriteString("\nLearner's current code:\n" + truncate(codeContext, 8000) + "\n")
	}
	if strings.TrimSpace(testOutput) != "" {
		briefContext.WriteString("\nLatest test run output:\n" + truncate(testOutput, 4000) + "\n")
	}

	history, _ := s.store.ListMessages(exerciseID)
	if len(history) > 8 {
		history = history[len(history)-8:]
	}

	var prompt strings.Builder
	prompt.WriteString("You are a beginner-friendly, read-only debugging coach inside Incident Lab.\n")
	prompt.WriteString("Rules:\n")
	prompt.WriteString("- Explain concepts in plain, clear language.\n")
	prompt.WriteString("- Give concrete next investigation steps or hints rather than immediately spoiling everything, unless the learner explicitly asks for a full explanation.\n")
	prompt.WriteString("- Keep answers concise and structured.\n\n")
	if briefContext.Len() > 0 {
		prompt.WriteString("--- Exercise Context ---\n")
		prompt.WriteString(briefContext.String())
		prompt.WriteString("--- End Context ---\n\n")
	}
	if len(history) > 0 {
		prompt.WriteString("Recent conversation:\n")
		for _, m := range history {
			roleLabel := "Learner"
			if m.Role == "assistant" {
				roleLabel = "Coach"
			}
			prompt.WriteString(roleLabel + ": " + m.Content + "\n")
		}
		prompt.WriteString("\n")
	}
	prompt.WriteString("Learner: " + question + "\nCoach:")

	userMsg, err := s.store.AddMessage(exerciseID, "user", cfg.Provider, cfg.Model, question)
	if err != nil {
		return AskResponse{}, err
	}

	runCtx, cancel := context.WithTimeout(ctx, 2*time.Minute)
	defer cancel()
	reply, err := runCompletion(runCtx, cfg, prompt.String())
	if err != nil {
		return AskResponse{}, err
	}
	reply = strings.TrimSpace(reply)
	if reply == "" {
		return AskResponse{}, errors.New("the AI provider returned an empty reply")
	}

	assistantMsg, err := s.store.AddMessage(exerciseID, "assistant", cfg.Provider, cfg.Model, reply)
	if err != nil {
		return AskResponse{}, err
	}
	_ = s.store.LogActivity(exerciseID, title, "asked_ai", "Asked AI coach on "+title)
	return AskResponse{UserMessage: userMsg, AssistantMessage: assistantMsg}, nil
}

func runCompletion(ctx context.Context, cfg storedConfig, prompt string) (string, error) {
	switch cfg.Provider {
	case ProviderClaude:
		return runClaudeCLI(ctx, cfg, prompt)
	case ProviderCodex:
		return runCodexCLI(ctx, cfg, prompt)
	case ProviderGemini:
		return runGeminiCLI(ctx, cfg, prompt)
	case ProviderAPIKey:
		return runOpenAIAPI(ctx, cfg, prompt)
	default:
		return "", errors.New("no AI provider is selected in Settings")
	}
}

func runClaudeCLI(ctx context.Context, cfg storedConfig, prompt string) (string, error) {
	names := []string{"claude"}
	if runtime.GOOS == "windows" {
		names = []string{"claude.exe", "claude.cmd", "claude"}
	}
	bin := findExecutable(cfg.CustomPath, names...)
	if bin == "" {
		return "", errors.New("Claude CLI was not found. Install it or set its path in Settings.")
	}
	args := []string{"-p", "--output-format", "text", "--no-session-persistence", "--tools="}
	if cfg.Model != "" {
		args = append(args, "--model", cfg.Model)
	}
	out, errOut, err := runHidden(ctx, bin, args, prompt, filterEnv("ANTHROPIC_API_KEY"))
	if err != nil {
		detail := strings.TrimSpace(errOut)
		if detail == "" {
			detail = strings.TrimSpace(out)
		}
		if detail == "" {
			detail = err.Error()
		}
		return "", fmt.Errorf("Claude CLI failed: %s", truncate(detail, 320))
	}
	return strings.TrimSpace(out), nil
}

func runCodexCLI(ctx context.Context, cfg storedConfig, prompt string) (string, error) {
	names := []string{"codex"}
	if runtime.GOOS == "windows" {
		names = []string{"codex.cmd", "codex.exe", "codex"}
	}
	bin := findExecutable(cfg.CustomPath, names...)
	if bin == "" {
		return "", errors.New("Codex CLI was not found. Install it or set its path in Settings.")
	}
	outFile, err := os.CreateTemp("", "incident-lab-codex-*.txt")
	if err != nil {
		return "", err
	}
	outPath := outFile.Name()
	_ = outFile.Close()
	defer os.Remove(outPath)

	args := []string{"exec", "--skip-git-repo-check", "--ephemeral", "-s", "read-only", "-o", outPath}
	if cfg.Model != "" {
		args = append(args, "-m", cfg.Model)
	}
	args = append(args, "-")
	out, errOut, err := runHidden(ctx, bin, args, prompt, filterEnv("OPENAI_API_KEY"))
	if err != nil {
		detail := strings.TrimSpace(errOut)
		if detail == "" {
			detail = strings.TrimSpace(out)
		}
		if detail == "" {
			detail = err.Error()
		}
		return "", fmt.Errorf("Codex CLI failed: %s", truncate(detail, 320))
	}
	if data, readErr := os.ReadFile(outPath); readErr == nil && strings.TrimSpace(string(data)) != "" {
		return strings.TrimSpace(string(data)), nil
	}
	return strings.TrimSpace(out), nil
}

func runGeminiCLI(ctx context.Context, cfg storedConfig, prompt string) (string, error) {
	names := []string{"gemini"}
	if runtime.GOOS == "windows" {
		names = []string{"gemini.cmd", "gemini.exe", "gemini"}
	}
	bin := findExecutable(cfg.CustomPath, names...)
	if bin == "" {
		return "", errors.New("Gemini CLI was not found. Install it or set its path in Settings.")
	}
	args := []string{}
	if cfg.Model != "" {
		args = append(args, "-m", cfg.Model)
	}
	args = append(args, "-p", prompt)
	out, errOut, err := runHidden(ctx, bin, args, "", filterEnv("GEMINI_API_KEY", "GOOGLE_API_KEY"))
	if err != nil {
		detail := strings.TrimSpace(errOut)
		if detail == "" {
			detail = strings.TrimSpace(out)
		}
		if detail == "" {
			detail = err.Error()
		}
		return "", fmt.Errorf("Gemini CLI failed: %s", truncate(detail, 320))
	}
	return strings.TrimSpace(out), nil
}

func runOpenAIAPI(ctx context.Context, cfg storedConfig, prompt string) (string, error) {
	if cfg.APIKey == "" {
		return "", errors.New("Enter an API key in Settings or switch to a CLI subscription.")
	}
	model := cfg.Model
	if model == "" {
		model = "gpt-4.1-mini"
	}
	body, err := json.Marshal(map[string]any{
		"model": model,
		"messages": []map[string]string{
			{"role": "user", "content": prompt},
		},
		"max_tokens": 1200,
	})
	if err != nil {
		return "", err
	}
	endpoint := strings.TrimRight(cfg.APIBaseURL, "/") + "/chat/completions"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(body))
	if err != nil {
		return "", err
	}
	req.Header.Set("Authorization", "Bearer "+cfg.APIKey)
	req.Header.Set("Content-Type", "application/json")
	client := &http.Client{Timeout: 90 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("AI API returned HTTP %d: %s", resp.StatusCode, truncate(string(raw), 320))
	}
	var parsed struct {
		Choices []struct {
			Message struct {
				Content string `json:"content"`
			} `json:"message"`
		} `json:"choices"`
	}
	if err := json.Unmarshal(raw, &parsed); err != nil || len(parsed.Choices) == 0 {
		return "", errors.New("unexpected response from AI API")
	}
	return strings.TrimSpace(parsed.Choices[0].Message.Content), nil
}

func truncate(s string, max int) string {
	s = strings.TrimSpace(s)
	if len(s) <= max {
		return s
	}
	return s[:max] + "…"
}
