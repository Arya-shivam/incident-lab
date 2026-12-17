package runner

import (
	"context"
	"path/filepath"
	"testing"

	"incidentlab/desktop/internal/catalog"
	"incidentlab/desktop/internal/store"
)

func newTestRunner(t *testing.T) *Service {
	t.Helper()
	st, err := store.Open(filepath.Join(t.TempDir(), "runner.db"))
	if err != nil {
		t.Fatalf("open store: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() })
	cat, err := catalog.Load([]byte(`{"catalog":{"domains":[],"incidents":[]},"briefs":[]}`))
	if err != nil {
		t.Fatalf("load catalog: %v", err)
	}
	return New(st, cat)
}

func TestLLDWorkspaceAndLocalExecution(t *testing.T) {
	svc := newTestRunner(t)
	cards := svc.ListLLD()
	if len(cards) < 5 {
		t.Fatalf("expected at least 5 LLD exercises, got %d", len(cards))
	}

	// Open URL Shortener in Python (starter fails)
	ws, err := svc.OpenWorkspace("lld-url-shortener", "Python")
	if err != nil {
		t.Fatalf("open python workspace: %v", err)
	}
	if !ws.RunsLocally || ws.ActiveLanguage != "Python" || len(ws.Files) == 0 {
		t.Fatalf("unexpected workspace: %+v", ws)
	}

	if findPython() != "" {
		res, err := svc.RunTests(context.Background(), "lld-url-shortener", "Python", false)
		if err != nil {
			t.Fatalf("run python starter: %v", err)
		}
		if res.Passed {
			t.Fatalf("starter should fail tests, got passed: %+v", res)
		}

		solution := `from urllib.parse import urlparse

class UrlShortener:
    def __init__(self) -> None:
        self.url_to_code = {}
        self.code_to_url = {}
        self.seq = 0

    def shorten(self, long_url: str) -> str:
        if not isinstance(long_url, str) or not long_url.strip():
            raise ValueError("empty url")
        parsed = urlparse(long_url)
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            raise ValueError("invalid url")
        if long_url in self.url_to_code:
            return self.url_to_code[long_url]
        self.seq += 1
        code = f"c{self.seq}"
        self.url_to_code[long_url] = code
        self.code_to_url[code] = long_url
        return code

    def resolve(self, code: str) -> str | None:
        return self.code_to_url.get(code)
`
		if err := svc.SaveFile("lld-url-shortener", "Python", "shortener.py", solution); err != nil {
			t.Fatalf("save solution: %v", err)
		}
		res, err = svc.RunTests(context.Background(), "lld-url-shortener", "Python", true)
		if err != nil {
			t.Fatalf("run python solution: %v", err)
		}
		if !res.Passed || res.PassedCount < 6 {
			t.Fatalf("expected passing python tests, got %+v", res)
		}
	}

	if javac, java := findJava(); javac != "" && java != "" {
		javaSolution := `import java.net.URI;
import java.util.*;

public class UrlShortener {
    private final Map<String, String> urlToCode = new HashMap<>();
    private final Map<String, String> codeToUrl = new HashMap<>();
    private int seq = 0;

    public String shorten(String longUrl) {
        if (longUrl == null || longUrl.isBlank()) throw new IllegalArgumentException("blank");
        URI uri;
        try { uri = URI.create(longUrl); } catch (Exception e) { throw new IllegalArgumentException("bad uri"); }
        String scheme = uri.getScheme();
        if (scheme == null || (!scheme.equals("http") && !scheme.equals("https")) || uri.getHost() == null) {
            throw new IllegalArgumentException("bad scheme");
        }
        String existing = urlToCode.get(longUrl);
        if (existing != null) return existing;
        String code = "c" + (++seq);
        urlToCode.put(longUrl, code);
        codeToUrl.put(code, longUrl);
        return code;
    }

    public String resolve(String code) {
        return codeToUrl.get(code);
    }
}
`
		if err := svc.SaveFile("lld-url-shortener", "Java", "UrlShortener.java", javaSolution); err != nil {
			t.Fatalf("save java solution: %v", err)
		}
		res, err := svc.RunTests(context.Background(), "lld-url-shortener", "Java", true)
		if err != nil {
			t.Fatalf("run java solution: %v", err)
		}
		if !res.Passed || res.PassedCount < 6 {
			t.Fatalf("expected passing java tests, got %+v", res)
		}
	}
}
