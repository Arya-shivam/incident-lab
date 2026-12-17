package runner

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"incidentlab/desktop/internal/catalog"
	"incidentlab/desktop/internal/store"
)

type WorkspaceFile struct {
	Path    string `json:"path"`
	Content string `json:"content"`
}

type WorkspaceData struct {
	ExerciseID     string          `json:"exerciseId"`
	Title          string          `json:"title"`
	Kind           string          `json:"kind"` // "lld" | "domain" | "incident"
	Difficulty     string          `json:"difficulty"`
	Duration       string          `json:"duration"`
	Scenario       string          `json:"scenario"`
	Brief          string          `json:"brief"`
	Objectives     []string        `json:"objectives"`
	Requirements   []string        `json:"requirements"`
	Hints          []string        `json:"hints"`
	Languages      []string        `json:"languages"`
	ActiveLanguage string          `json:"activeLanguage"`
	EntryFile      string          `json:"entryFile"`
	Files          []WorkspaceFile `json:"files"`
	RunsLocally    bool            `json:"runsLocally"`
	RequiresDocker bool            `json:"requiresDocker"`
	RuntimeReady   bool            `json:"runtimeReady"`
	RuntimeNote    string          `json:"runtimeNote"`
}

type TestCase struct {
	Name   string `json:"name"`
	Passed bool   `json:"passed"`
	Detail string `json:"detail"`
}

type RunResult struct {
	Passed      bool       `json:"passed"`
	PassedCount int        `json:"passedCount"`
	TotalCount  int        `json:"totalCount"`
	DurationMs  int64      `json:"durationMs"`
	Engine      string     `json:"engine"` // "local" | "docker" | "missing"
	NeedsDocker bool       `json:"needsDocker"`
	Output      string     `json:"output"`
	Cases       []TestCase `json:"cases"`
	Error       string     `json:"error"`
}

type Service struct {
	store   *store.Service
	catalog *catalog.CatalogService
}

func New(st *store.Service, cat *catalog.CatalogService) *Service {
	return &Service{store: st, catalog: cat}
}

func (s *Service) ListLLD() []LLDCard {
	cards := make([]LLDCard, 0, len(lldCatalog))
	for _, p := range lldCatalog {
		cards = append(cards, p.Card)
	}
	return cards
}

func findLLD(id string) (*lldProblem, bool) {
	for i := range lldCatalog {
		if lldCatalog[i].Card.ID == id {
			return &lldCatalog[i], true
		}
	}
	return nil, false
}

func (s *Service) checkLangReady(lang string) (bool, string) {
	switch strings.ToLower(lang) {
	case "java":
		javac, java := findJava()
		if javac != "" && java != "" {
			return true, "Runs locally with JDK (no Docker needed)"
		}
		return false, "Java JDK (javac) is not installed locally. Switch to Python/JavaScript or start Docker."
	case "python":
		if findPython() != "" {
			return true, "Runs locally with Python (no Docker needed)"
		}
		return false, "Python is not installed locally. Switch to Java/JavaScript or start Docker."
	case "javascript", "node":
		if findNode() != "" {
			return true, "Runs locally with Node.js (no Docker needed)"
		}
		return false, "Node.js is not installed locally. Switch to Java/Python or start Docker."
	case "go":
		if findGo() != "" {
			return true, "Runs locally with Go (no Docker needed)"
		}
		return false, "Go is not installed locally. Switch to Java/Python/JavaScript or start Docker."
	default:
		return false, "Requires Docker runtime."
	}
}

func (s *Service) pickDefaultLanguage(languages []string) string {
	for _, lang := range languages {
		if ok, _ := s.checkLangReady(lang); ok {
			return lang
		}
	}
	if len(languages) > 0 {
		return languages[0]
	}
	return "Java"
}

func (s *Service) OpenWorkspace(exerciseID, language string) (WorkspaceData, error) {
	if prob, ok := findLLD(exerciseID); ok {
		lang := language
		if _, exists := prob.Bundles[lang]; !exists {
			lang = s.pickDefaultLanguage(prob.Card.Languages)
		}
		bundle := prob.Bundles[lang]
		saved, _ := s.store.LoadWorkspaceFiles(exerciseID, lang)
		files := make([]WorkspaceFile, 0, len(bundle.Files))
		keys := make([]string, 0, len(bundle.Files))
		for k := range bundle.Files {
			keys = append(keys, k)
		}
		sort.Strings(keys)
		for _, k := range keys {
			content := bundle.Files[k]
			if override, ok := saved[k]; ok {
				content = override
			}
			files = append(files, WorkspaceFile{Path: k, Content: content})
		}
		ready, note := s.checkLangReady(lang)
		_, _ = s.store.RecordOpen(prob.Card.ID, prob.Card.Title, "lld")
		return WorkspaceData{
			ExerciseID:     prob.Card.ID,
			Title:          prob.Card.Title,
			Kind:           "lld",
			Difficulty:     prob.Card.Difficulty,
			Duration:       prob.Card.Duration,
			Scenario:       prob.Scenario,
			Brief:          prob.Brief,
			Objectives:     prob.Objectives,
			Requirements:   prob.Requirements,
			Hints:          prob.Hints,
			Languages:      prob.Card.Languages,
			ActiveLanguage: lang,
			EntryFile:      bundle.EntryFile,
			Files:          files,
			RunsLocally:    true,
			RequiresDocker: false,
			RuntimeReady:   ready,
			RuntimeNote:    note,
		}, nil
	}

	// Fallback to catalog domain / incident exercises
	brief, err := s.catalog.GetBrief(exerciseID)
	if err != nil {
		return WorkspaceData{}, err
	}
	cat := s.catalog.List()
	kind := "domain"
	difficulty := ""
	duration := ""
	langs := []string{}
	requiresDocker := true
	for _, d := range cat.Domains {
		if d.ID == exerciseID {
			difficulty = d.Difficulty
			duration = d.Duration
			requiresDocker = d.RequiresDocker
			for _, v := range d.Variants {
				langs = append(langs, v.Language)
			}
			if len(langs) == 0 && d.Language != "" {
				langs = []string{d.Language}
			}
			break
		}
	}
	for _, inc := range cat.Incidents {
		if inc.ID == exerciseID {
			kind = "incident"
			difficulty = inc.Severity
			duration = inc.Duration
			requiresDocker = true
			break
		}
	}
	lang := language
	if lang == "" {
		lang = s.pickDefaultLanguage(langs)
	}
	files := []WorkspaceFile{}
	entryFile := ""
	if starter := brief.Starter[lang]; len(starter) > 0 {
		saved, _ := s.store.LoadWorkspaceFiles(exerciseID, lang)
		keys := make([]string, 0, len(starter))
		for k := range starter {
			keys = append(keys, k)
		}
		sort.Strings(keys)
		for _, k := range keys {
			content := starter[k]
			if override, ok := saved[k]; ok {
				content = override
			}
			files = append(files, WorkspaceFile{Path: k, Content: content})
			if entryFile == "" && !strings.EqualFold(k, "README.md") && k != "go.mod" {
				entryFile = k
			}
		}
		if entryFile == "" && len(files) > 0 {
			entryFile = files[0].Path
		}
	}
	ready, note := false, "This exercise uses Postgres, Redis, or Kubernetes containers. Start Docker Desktop to run live checks."
	if !requiresDocker {
		ready, note = s.checkLangReady(lang)
	}
	_, _ = s.store.RecordOpen(brief.ID, brief.Title, kind)
	return WorkspaceData{
		ExerciseID:     brief.ID,
		Title:          brief.Title,
		Kind:           kind,
		Difficulty:     difficulty,
		Duration:       duration,
		Scenario:       brief.Scenario,
		Brief:          brief.Brief,
		Objectives:     brief.Objectives,
		Requirements:   brief.Reproduction,
		Hints:          brief.Hints,
		Languages:      langs,
		ActiveLanguage: lang,
		EntryFile:      entryFile,
		Files:          files,
		RunsLocally:    !requiresDocker && len(files) > 0,
		RequiresDocker: requiresDocker,
		RuntimeReady:   ready,
		RuntimeNote:    note,
	}, nil
}

func (s *Service) SaveFile(exerciseID, language, filePath, content string) error {
	return s.store.SaveWorkspaceFile(exerciseID, language, filePath, content)
}

func (s *Service) ResetWorkspace(exerciseID, language string) (WorkspaceData, error) {
	if err := s.store.ResetWorkspaceFiles(exerciseID, language); err != nil {
		return WorkspaceData{}, err
	}
	return s.OpenWorkspace(exerciseID, language)
}

func (s *Service) RunTests(ctx context.Context, exerciseID, language string, submit bool) (RunResult, error) {
	start := time.Now()
	prob, isLLD := findLLD(exerciseID)
	if !isLLD {
		return s.runDomainLab(ctx, exerciseID, language, submit, start)
	}
	bundle, ok := prob.Bundles[language]
	if !ok {
		return RunResult{}, fmt.Errorf("language %q is not configured for %s", language, exerciseID)
	}

	ready, note := s.checkLangReady(language)
	if !ready {
		return RunResult{
			Passed:      false,
			Engine:      "missing",
			NeedsDocker: true,
			Error:       note,
			Output:      note,
		}, nil
	}

	tmpDir, err := os.MkdirTemp("", "incident-lab-run-*")
	if err != nil {
		return RunResult{}, err
	}
	defer os.RemoveAll(tmpDir)

	saved, _ := s.store.LoadWorkspaceFiles(exerciseID, language)
	for rel, defContent := range bundle.Files {
		content := defContent
		if override, exists := saved[rel]; exists {
			content = override
		}
		if err := writeRelFile(tmpDir, rel, content); err != nil {
			return RunResult{}, err
		}
	}
	for rel, testContent := range bundle.TestFiles {
		if err := writeRelFile(tmpDir, rel, testContent); err != nil {
			return RunResult{}, err
		}
	}

	runCtx, cancel := context.WithTimeout(ctx, 45*time.Second)
	defer cancel()

	var output string
	var runErr error
	switch bundle.RunCommand {
	case "java":
		output, runErr = runJavaTests(runCtx, tmpDir, bundle.JavaMain)
	case "python":
		output, runErr = runProcess(runCtx, tmpDir, findPython(), bundle.TestEntry)
	case "javascript":
		output, runErr = runProcess(runCtx, tmpDir, findNode(), bundle.TestEntry)
	case "go":
		output, runErr = runProcess(runCtx, tmpDir, findGo(), "test", "-v", "-count=1", "./...")
	default:
		return RunResult{}, errors.New("unsupported local runner")
	}

	cases, passedCount, totalCount := parseTestOutput(output)
	passed := runErr == nil && (totalCount == 0 || passedCount == totalCount)
	durationMs := time.Since(start).Milliseconds()

	_ = s.store.RecordTestRun(exerciseID, language, passed, passedCount, totalCount, output, durationMs)
	action := "ran_tests"
	detail := fmt.Sprintf("Ran %s tests on %s (%d/%d passed)", language, prob.Card.Title, passedCount, totalCount)
	if submit && passed {
		_, _ = s.store.SetStatus(prob.Card.ID, prob.Card.Title, "lld", "completed")
		action = "submitted_solution"
		detail = fmt.Sprintf("Passed and submitted %s in %s", prob.Card.Title, language)
	}
	_ = s.store.LogActivity(prob.Card.ID, prob.Card.Title, action, detail)

	errMsg := ""
	if runErr != nil && strings.TrimSpace(output) == "" {
		errMsg = runErr.Error()
	}
	return RunResult{
		Passed:      passed,
		PassedCount: passedCount,
		TotalCount:  totalCount,
		DurationMs:  durationMs,
		Engine:      "local",
		Output:      strings.TrimSpace(output),
		Cases:       cases,
		Error:       errMsg,
	}, nil
}

func (s *Service) runDomainLab(ctx context.Context, exerciseID, language string, submit bool, start time.Time) (RunResult, error) {
	brief, err := s.catalog.GetBrief(exerciseID)
	if err != nil {
		return RunResult{}, err
	}
	starter := brief.Starter[language]
	if len(starter) == 0 {
		return RunResult{
			Passed:      false,
			Engine:      "docker",
			NeedsDocker: true,
			Error:       "This lab requires Docker Desktop (Postgres, Redis, or Kubernetes). Start Docker Desktop and click Start workbench.",
		}, nil
	}
	ready, note := s.checkLangReady(language)
	if !ready {
		return RunResult{
			Passed:      false,
			Engine:      "missing",
			NeedsDocker: true,
			Error:       note,
			Output:      note,
		}, nil
	}

	tmpDir, err := os.MkdirTemp("", "incident-lab-domain-*")
	if err != nil {
		return RunResult{}, err
	}
	defer os.RemoveAll(tmpDir)

	saved, _ := s.store.LoadWorkspaceFiles(exerciseID, language)
	for rel, defContent := range starter {
		content := defContent
		if override, exists := saved[rel]; exists {
			content = override
		}
		if err := writeRelFile(tmpDir, rel, content); err != nil {
			return RunResult{}, err
		}
	}
	for rel, privContent := range brief.PrivateFiles {
		if err := writeRelFile(tmpDir, rel, privContent); err != nil {
			return RunResult{}, err
		}
	}

	runCtx, cancel := context.WithTimeout(ctx, 60*time.Second)
	defer cancel()

	var output string
	var runErr error
	switch strings.ToLower(language) {
	case "go":
		output, runErr = runProcess(runCtx, tmpDir, findGo(), "test", "-v", "-count=1", "./...")
	case "javascript":
		if _, ok := starter["bookings.mjs"]; ok {
			testCode := normalizeIntervalsJSTest
			_ = writeRelFile(tmpDir, "_local_check.mjs", testCode)
			output, runErr = runProcess(runCtx, tmpDir, findNode(), "_local_check.mjs")
		} else if _, ok := starter["search.mjs"]; ok {
			_ = writeRelFile(tmpDir, "_local_check.mjs", staleSearchJSTest)
			output, runErr = runProcess(runCtx, tmpDir, findNode(), "_local_check.mjs")
		} else {
			return RunResult{Passed: false, Engine: "docker", NeedsDocker: true, Error: "Use the Full Docker workbench to grade this service lab."}, nil
		}
	case "python":
		if _, ok := starter["bookings.py"]; ok {
			_ = writeRelFile(tmpDir, "_local_check.py", normalizeIntervalsPyTest)
			output, runErr = runProcess(runCtx, tmpDir, findPython(), "_local_check.py")
		} else {
			return RunResult{Passed: false, Engine: "docker", NeedsDocker: true, Error: "Use the Full Docker workbench to grade this service lab."}, nil
		}
	default:
		return RunResult{Passed: false, Engine: "docker", NeedsDocker: true, Error: "Use the Full Docker workbench to grade this lab."}, nil
	}

	cases, passedCount, totalCount := parseTestOutput(output)
	passed := runErr == nil && (totalCount == 0 || passedCount == totalCount)
	durationMs := time.Since(start).Milliseconds()

	_ = s.store.RecordTestRun(exerciseID, language, passed, passedCount, totalCount, output, durationMs)
	if submit && passed {
		_, _ = s.store.SetStatus(brief.ID, brief.Title, "domain", "completed")
		_ = s.store.LogActivity(brief.ID, brief.Title, "submitted_solution", fmt.Sprintf("Passed and submitted %s in %s", brief.Title, language))
	} else {
		_ = s.store.LogActivity(brief.ID, brief.Title, "ran_tests", fmt.Sprintf("Ran %s checks on %s", language, brief.Title))
	}
	return RunResult{
		Passed:      passed,
		PassedCount: passedCount,
		TotalCount:  totalCount,
		DurationMs:  durationMs,
		Engine:      "local",
		Output:      strings.TrimSpace(output),
		Cases:       cases,
	}, nil
}

func writeRelFile(root, rel, content string) error {
	clean := filepath.Clean(rel)
	if !filepath.IsLocal(clean) {
		return fmt.Errorf("invalid file path %q", rel)
	}
	full := filepath.Join(root, clean)
	if err := os.MkdirAll(filepath.Dir(full), 0700); err != nil {
		return err
	}
	return os.WriteFile(full, []byte(content), 0600)
}

func runJavaTests(ctx context.Context, dir, mainClass string) (string, error) {
	javac, java := findJava()
	entries, err := os.ReadDir(dir)
	if err != nil {
		return "", err
	}
	javaFiles := []string{}
	for _, e := range entries {
		if !e.IsDir() && strings.HasSuffix(e.Name(), ".java") {
			javaFiles = append(javaFiles, e.Name())
		}
	}
	compileOut, err := runProcess(ctx, dir, javac, javaFiles...)
	if err != nil {
		return "Compilation failed:\n" + compileOut, err
	}
	return runProcess(ctx, dir, java, "-cp", dir, mainClass)
}

func runProcess(ctx context.Context, dir, bin string, args ...string) (string, error) {
	cmd := exec.CommandContext(ctx, bin, args...)
	cmd.Dir = dir
	hideWindow(cmd)
	var buf bytes.Buffer
	cmd.Stdout = &buf
	cmd.Stderr = &buf
	err := cmd.Run()
	return buf.String(), err
}

func parseTestOutput(output string) ([]TestCase, int, int) {
	cases := []TestCase{}
	passed := 0
	for _, raw := range strings.Split(output, "\n") {
		line := strings.TrimSpace(raw)
		if name, ok := strings.CutPrefix(line, "PASS: "); ok {
			cases = append(cases, TestCase{Name: name, Passed: true})
			passed++
		} else if rest, ok := strings.CutPrefix(line, "FAIL: "); ok {
			name, detail, _ := strings.Cut(rest, " -> ")
			cases = append(cases, TestCase{Name: name, Passed: false, Detail: detail})
		} else if strings.HasPrefix(line, "--- PASS: ") {
			name := strings.TrimPrefix(line, "--- PASS: ")
			cases = append(cases, TestCase{Name: name, Passed: true})
			passed++
		} else if strings.HasPrefix(line, "--- FAIL: ") {
			name := strings.TrimPrefix(line, "--- FAIL: ")
			cases = append(cases, TestCase{Name: name, Passed: false})
		}
	}
	return cases, passed, len(cases)
}

const normalizeIntervalsJSTest = `import { normalizeIntervals } from './bookings.mjs';
let passed = 0, failed = 0;
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function check(name, actual, expected) {
  if (eq(actual, expected)) { console.log('PASS: ' + name); passed++; }
  else { console.log('FAIL: ' + name + ' -> expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual)); failed++; }
}
try {
  check('Merges overlapping intervals and keeps touching separate', normalizeIntervals([[16, 20], [3, 8], [5, 11], [11, 13], [6, 7]]), [[3, 11], [11, 13], [16, 20]]);
  check('Sorts disjoint intervals', normalizeIntervals([[100, 110], [77, 80], [0, 1]]), [[0, 1], [77, 80], [100, 110]]);
  check('Merges touching only when bridged', normalizeIntervals([[4, 6], [0, 4], [3, 5]]), [[0, 6]]);
  check('Handles contained and duplicate intervals', normalizeIntervals([[4, 10], [4, 7], [5, 9], [4, 10], [2, 4]]), [[2, 4], [4, 10]]);
  check('Handles empty batch', normalizeIntervals([]), []);
} catch (e) { console.log('FAIL: Unhandled ' + e.message); failed++; }
if (failed > 0) process.exit(1);
`

const normalizeIntervalsPyTest = `import sys
from bookings import normalize_intervals
passed = failed = 0
def check(name, actual, expected):
    global passed, failed
    if actual == expected:
        print(f"PASS: {name}"); passed += 1
    else:
        print(f"FAIL: {name} -> expected {expected}, got {actual}"); failed += 1
try:
    check("Merges overlapping intervals and keeps touching separate", normalize_intervals([[16, 20], [3, 8], [5, 11], [11, 13], [6, 7]]), [[3, 11], [11, 13], [16, 20]])
    check("Sorts disjoint intervals", normalize_intervals([[100, 110], [77, 80], [0, 1]]), [[0, 1], [77, 80], [100, 110]])
    check("Merges touching only when bridged", normalize_intervals([[4, 6], [0, 4], [3, 5]]), [[0, 6]])
    check("Handles contained and duplicate intervals", normalize_intervals([[4, 10], [4, 7], [5, 9], [4, 10], [2, 4]]), [[2, 4], [4, 10]])
    check("Handles empty batch", normalize_intervals([]), [])
except Exception as e:
    print(f"FAIL: Unhandled {e}"); failed += 1
sys.exit(1 if failed else 0)
`

const staleSearchJSTest = `import { createSearchController } from './search.mjs';
let passed = 0, failed = 0;
function check(name, cond, detail = '') {
  if (cond) { console.log('PASS: ' + name); passed++; }
  else { console.log('FAIL: ' + name + ' -> ' + detail); failed++; }
}
const deferred = () => { let resolve, reject; const promise = new Promise((y, n) => { resolve = y; reject = n; }); return { promise, resolve, reject }; };
async function run() {
  const calls = [], views = [];
  const c = createSearchController({
    search(q) { const d = deferred(); calls.push({ q, ...d }); return d.promise; },
    render(s) { views.push(structuredClone(s)); },
  });
  const old = c.setQuery('n');
  const cur = c.setQuery('node');
  calls[1].resolve([{ id: 'new' }]); await cur;
  check('Renders latest query results', views.at(-1).items[0]?.id === 'new', JSON.stringify(views.at(-1)));
  const countBefore = views.length;
  calls[0].resolve([{ id: 'old' }]); await old;
  check('Ignores stale older response', views.length === countBefore && views.at(-1).items[0]?.id === 'new', 'stale response overwrote latest');
  const pending = c.setQuery('pending');
  await c.setQuery('   ');
  check('Clearing input immediately clears results', views.at(-1).items.length === 0 && !views.at(-1).loading, 'did not clear');
  calls[2].resolve([{ id: 'ghost' }]); await pending;
  check('Pending response cannot resurrect cleared search', views.at(-1).items.length === 0, 'resurrected results');
}
run().then(() => { if (failed > 0) process.exit(1); }).catch(e => { console.log('FAIL: ' + e.message); process.exit(1); });
`
