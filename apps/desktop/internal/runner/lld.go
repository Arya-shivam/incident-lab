package runner

type LLDCard struct {
	ID         string   `json:"id"`
	Title      string   `json:"title"`
	Category   string   `json:"category"`
	Difficulty string   `json:"difficulty"`
	Duration   string   `json:"duration"`
	Companies  string   `json:"companies"`
	Summary    string   `json:"summary"`
	Languages  []string `json:"languages"`
}

type lldLanguageBundle struct {
	Files      map[string]string // starter editable files
	EntryFile  string
	TestFiles  map[string]string // hidden/test runner files written at run time
	RunCommand string            // java | python | javascript | go
	JavaMain   string            // main test class name for java
	TestEntry  string            // entry file for python/javascript
}

type lldProblem struct {
	Card         LLDCard
	Scenario     string
	Brief        string
	Objectives   []string
	Hints        []string
	Requirements []string
	Bundles      map[string]lldLanguageBundle
}

var lldCatalog = []lldProblem{
	{
		Card: LLDCard{
			ID:         "lld-url-shortener",
			Title:      "URL Shortener Service",
			Category:   "LLD · Machine Coding",
			Difficulty: "Guided",
			Duration:   "25–35 min",
			Companies:  "Google, Amazon, Microsoft",
			Summary:    "Design an in-memory URL shortener with validation, idempotent code reuse, and collision-safe lookups.",
			Languages:  []string{"Java", "Python", "JavaScript", "Go"},
		},
		Scenario: "Build the core domain service for a TinyURL-like link shortener that converts long HTTP/HTTPS URLs into compact codes and resolves them back safely.",
		Brief:    "Implement shorten(url) and resolve(code). Only valid http:// or https:// URLs with a non-empty host are accepted. Shortening the exact same URL twice must return the same code (idempotent), distinct URLs must never overwrite each other, and resolving an unknown code must return null / None / empty.",
		Objectives: []string{
			"Validate URLs strictly (http/https scheme with a host; reject blank or malformed input).",
			"Return the exact same short code when the same URL is shortened repeatedly.",
			"Guarantee collision-free bidirectional lookup and preserve query strings & fragments.",
		},
		Requirements: []string{
			"Reject null, empty, whitespace-only, or non-HTTP(S) URLs (e.g. ftp://, javascript:).",
			"Idempotent shorten(): calling shorten(u) twice returns the identical short code.",
			"Distinct URLs produce distinct short codes (no overwrites).",
			"resolve(code) returns the original URL verbatim, including query parameters and #fragments.",
		},
		Hints: []string{
			"Keep two maps: urlToCode for idempotency and codeToUrl for O(1) resolution.",
			"Use a monotonically increasing counter encoded in Base62 (0-9, a-z, A-Z) to guarantee zero collisions.",
			"Validate using the standard URL/URI parser in your language and check scheme + host.",
		},
		Bundles: map[string]lldLanguageBundle{
			"Java": {
				EntryFile: "UrlShortener.java",
				Files: map[string]string{
					"UrlShortener.java": `import java.net.URI;
import java.util.*;

public class UrlShortener {
    // TODO: Store bidirectional mappings between short codes and long URLs.

    /**
     * Shortens an HTTP/HTTPS URL and returns a compact short code.
     * - Throw IllegalArgumentException for null, blank, or non-http(s) URLs.
     * - Calling shorten() with the same URL must return the same code.
     */
    public String shorten(String longUrl) {
        // TODO: validate and implement
        throw new UnsupportedOperationException("Not implemented yet");
    }

    /**
     * Resolves a short code back to the original URL, or returns null if unknown.
     */
    public String resolve(String code) {
        // TODO: implement lookup
        return null;
    }
}
`,
				},
				TestFiles: map[string]string{
					"UrlShortenerTest.java": `public class UrlShortenerTest {
    static int passed = 0, failed = 0;

    static void check(String name, boolean cond, String detail) {
        if (cond) {
            System.out.println("PASS: " + name);
            passed++;
        } else {
            System.out.println("FAIL: " + name + " -> " + detail);
            failed++;
        }
    }

    public static void main(String[] args) {
        UrlShortener s = new UrlShortener();

        try {
            String url1 = "https://incident-lab.dev/labs/bookings?lang=java#section-2";
            String c1 = s.shorten(url1);
            check("Shortens valid HTTPS URL", c1 != null && !c1.isBlank(), "returned empty code");
            check("Resolves back verbatim with query and fragment", url1.equals(s.resolve(c1)), "got " + s.resolve(c1));

            String c1Again = s.shorten(url1);
            check("Idempotent shorten returns same code", c1 != null && c1.equals(c1Again), "got " + c1 + " then " + c1Again);

            String url2 = "http://example.com/docs";
            String c2 = s.shorten(url2);
            check("Distinct URLs get distinct codes", c2 != null && !c2.equals(c1) && url2.equals(s.resolve(c2)) && url1.equals(s.resolve(c1)), "collision or overwrite");

            check("Unknown code resolves to null", s.resolve("unknown-999") == null, "expected null");

            boolean rejectedBad = false;
            try { s.shorten("ftp://files.example.com/a.zip"); } catch (IllegalArgumentException e) { rejectedBad = true; }
            check("Rejects non-HTTP(S) scheme", rejectedBad, "expected IllegalArgumentException for ftp://");

            boolean rejectedEmpty = false;
            try { s.shorten("   "); } catch (IllegalArgumentException e) { rejectedEmpty = true; }
            check("Rejects blank URL", rejectedEmpty, "expected IllegalArgumentException for blank input");
        } catch (Throwable t) {
            System.out.println("FAIL: Unhandled exception -> " + t.getClass().getSimpleName() + ": " + t.getMessage());
            failed++;
        }

        System.out.println("SUMMARY: " + passed + " passed, " + failed + " failed");
        if (failed > 0) System.exit(1);
    }
}
`,
				},
				RunCommand: "java",
				JavaMain:   "UrlShortenerTest",
			},
			"Python": {
				EntryFile: "shortener.py",
				Files: map[string]string{
					"shortener.py": `from urllib.parse import urlparse


class UrlShortener:
    def __init__(self) -> None:
        # TODO: initialize bidirectional maps and counter
        pass

    def shorten(self, long_url: str) -> str:
        """
        Shorten a valid http:// or https:// URL into a compact code.
        Raise ValueError for empty or invalid URLs.
        Calling shorten() with the same URL must return the same code.
        """
        raise NotImplementedError("Implement shorten()")

    def resolve(self, code: str) -> str | None:
        """Return the original URL for code, or None if unknown."""
        return None
`,
				},
				TestFiles: map[string]string{
					"_test_runner.py": `import sys
from shortener import UrlShortener

passed = 0
failed = 0

def check(name, cond, detail=""):
    global passed, failed
    if cond:
        print(f"PASS: {name}")
        passed += 1
    else:
        print(f"FAIL: {name} -> {detail}")
        failed += 1

try:
    s = UrlShortener()
    u1 = "https://incident-lab.dev/labs/bookings?lang=py#top"
    c1 = s.shorten(u1)
    check("Shortens valid HTTPS URL", isinstance(c1, str) and len(c1.strip()) > 0, f"got {c1!r}")
    check("Resolves verbatim with query and fragment", s.resolve(c1) == u1, f"got {s.resolve(c1)!r}")

    c1_again = s.shorten(u1)
    check("Idempotent shorten returns same code", c1 == c1_again, f"{c1!r} != {c1_again!r}")

    u2 = "http://example.com/path"
    c2 = s.shorten(u2)
    check("Distinct URLs get distinct codes", c2 != c1 and s.resolve(c2) == u2 and s.resolve(c1) == u1, "collision or overwrite")
    check("Unknown code resolves to None", s.resolve("missing-code") is None, f"got {s.resolve('missing-code')!r}")

    rejected_ftp = False
    try:
        s.shorten("ftp://example.com/file")
    except ValueError:
        rejected_ftp = True
    check("Rejects non-HTTP(S) scheme", rejected_ftp, "expected ValueError for ftp://")

    rejected_blank = False
    try:
        s.shorten("   ")
    except ValueError:
        rejected_blank = True
    check("Rejects blank URL", rejected_blank, "expected ValueError for blank string")
except Exception as exc:
    print(f"FAIL: Unhandled {type(exc).__name__}: {exc}")
    failed += 1

print(f"SUMMARY: {passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
`,
				},
				RunCommand: "python",
				TestEntry:  "_test_runner.py",
			},
			"JavaScript": {
				EntryFile: "shortener.mjs",
				Files: map[string]string{
					"shortener.mjs": `export class UrlShortener {
  constructor() {
    // TODO: initialize urlToCode, codeToUrl, and counter
  }

  /**
   * Shorten a valid http:// or https:// URL into a compact code.
   * Throw an Error for empty or non-HTTP(S) URLs.
   * Calling shorten() with the same URL must return the same code.
   */
  shorten(longUrl) {
    throw new Error('Not implemented yet');
  }

  /**
   * Resolve a short code back to the original URL, or return null if unknown.
   */
  resolve(code) {
    return null;
  }
}
`,
				},
				TestFiles: map[string]string{
					"_test_runner.mjs": `import { UrlShortener } from './shortener.mjs';

let passed = 0, failed = 0;
function check(name, cond, detail = '') {
  if (cond) { console.log('PASS: ' + name); passed++; }
  else { console.log('FAIL: ' + name + ' -> ' + detail); failed++; }
}

try {
  const s = new UrlShortener();
  const u1 = 'https://incident-lab.dev/labs/bookings?lang=js#frag';
  const c1 = s.shorten(u1);
  check('Shortens valid HTTPS URL', typeof c1 === 'string' && c1.trim().length > 0, 'got ' + JSON.stringify(c1));
  check('Resolves verbatim with query and fragment', s.resolve(c1) === u1, 'got ' + JSON.stringify(s.resolve(c1)));
  check('Idempotent shorten returns same code', s.shorten(u1) === c1, 'codes differed');

  const u2 = 'http://example.com/docs';
  const c2 = s.shorten(u2);
  check('Distinct URLs get distinct codes', c2 !== c1 && s.resolve(c2) === u2 && s.resolve(c1) === u1, 'collision or overwrite');
  check('Unknown code resolves to null', s.resolve('no-such-code') === null, 'expected null');

  let badScheme = false;
  try { s.shorten('javascript:alert(1)'); } catch { badScheme = true; }
  check('Rejects non-HTTP(S) scheme', badScheme, 'expected Error for javascript:');

  let blankErr = false;
  try { s.shorten('   '); } catch { blankErr = true; }
  check('Rejects blank URL', blankErr, 'expected Error for blank input');
} catch (err) {
  console.log('FAIL: Unhandled ' + err.name + ': ' + err.message);
  failed++;
}

console.log('SUMMARY: ' + passed + ' passed, ' + failed + ' failed');
if (failed > 0) process.exit(1);
`,
				},
				RunCommand: "javascript",
				TestEntry:  "_test_runner.mjs",
			},
			"Go": {
				EntryFile: "shortener.go",
				Files: map[string]string{
					"go.mod": `module urlshortener

go 1.22
`,
					"shortener.go": `package urlshortener

import (
	"errors"
	"net/url"
)

type Shortener struct {
	// TODO: add fields for bidirectional lookup and ID generation
}

func New() *Shortener {
	return &Shortener{}
}

// Shorten validates an HTTP/HTTPS URL and returns a deterministic short code.
func (s *Shortener) Shorten(raw string) (string, error) {
	_, _ = url.Parse(raw)
	return "", errors.New("not implemented yet")
}

// Resolve returns the original URL and true, or ("", false) if unknown.
func (s *Shortener) Resolve(code string) (string, bool) {
	return "", false
}
`,
				},
				TestFiles: map[string]string{
					"shortener_test.go": `package urlshortener

import (
	"fmt"
	"testing"
)

func TestShortener(t *testing.T) {
	s := New()
	u1 := "https://incident-lab.dev/labs/bookings?lang=go#top"
	c1, err := s.Shorten(u1)
	if err != nil || c1 == "" {
		t.Fatalf("FAIL: Shortens valid HTTPS URL -> err=%v code=%q", err, c1)
	}
	fmt.Println("PASS: Shortens valid HTTPS URL")

	got, ok := s.Resolve(c1)
	if !ok || got != u1 {
		t.Fatalf("FAIL: Resolves verbatim -> got=%q ok=%v", got, ok)
	}
	fmt.Println("PASS: Resolves verbatim with query and fragment")

	c1Again, err := s.Shorten(u1)
	if err != nil || c1Again != c1 {
		t.Fatalf("FAIL: Idempotent shorten -> %q != %q", c1Again, c1)
	}
	fmt.Println("PASS: Idempotent shorten returns same code")

	u2 := "http://example.com/docs"
	c2, err := s.Shorten(u2)
	if err != nil || c2 == c1 {
		t.Fatalf("FAIL: Distinct URLs get distinct codes -> c2=%q err=%v", c2, err)
	}
	fmt.Println("PASS: Distinct URLs get distinct codes")

	if _, ok := s.Resolve("unknown"); ok {
		t.Fatalf("FAIL: Unknown code should return false")
	}
	fmt.Println("PASS: Unknown code resolves to false")

	if _, err := s.Shorten("ftp://example.com/x"); err == nil {
		t.Fatalf("FAIL: Expected error for ftp:// URL")
	}
	fmt.Println("PASS: Rejects non-HTTP(S) scheme")
}
`,
				},
				RunCommand: "go",
			},
		},
	},
	{
		Card: LLDCard{
			ID:         "lld-rate-limiter",
			Title:      "API Rate Limiter",
			Category:   "LLD · Machine Coding",
			Difficulty: "Intermediate",
			Duration:   "35–45 min",
			Companies:  "Amazon, Atlassian, Uber",
			Summary:    "Implement a per-client sliding-window rate limiter with injectable time so tests are deterministic.",
			Languages:  []string{"Java", "Python", "JavaScript"},
		},
		Scenario: "Protect an API gateway from traffic spikes by limiting each client to N requests per rolling time window.",
		Brief:    "Implement RateLimiter(maxRequests, windowMs) with allow(clientId, nowMs). Each client has an independent quota. Requests older than or equal to (nowMs - windowMs) expire out of the sliding window and no longer count against the limit.",
		Objectives: []string{
			"Enforce maxRequests per client inside the rolling window (nowMs - windowMs, nowMs].",
			"Isolate limits per clientId so one noisy client never blocks others.",
			"Evict expired timestamps cleanly so memory doesn't grow unbounded.",
		},
		Requirements: []string{
			"Constructor takes maxRequests (> 0) and windowMs (> 0).",
			"allow(clientId, nowMs) returns true if allowed (and records the request), false if rejected.",
			"Rejected requests must NOT consume quota.",
			"Once a timestamp t satisfies nowMs - t >= windowMs, it expires.",
		},
		Hints: []string{
			"Store a queue / deque of accepted timestamps per clientId.",
			"Before checking queue size, pop all timestamps from the front where nowMs - ts >= windowMs.",
			"Only append nowMs when returning true — never record rejected calls.",
		},
		Bundles: map[string]lldLanguageBundle{
			"Java": {
				EntryFile: "RateLimiter.java",
				Files: map[string]string{
					"RateLimiter.java": `import java.util.*;

public class RateLimiter {
    private final int maxRequests;
    private final long windowMs;

    public RateLimiter(int maxRequests, long windowMs) {
        if (maxRequests <= 0 || windowMs <= 0) {
            throw new IllegalArgumentException("maxRequests and windowMs must be positive");
        }
        this.maxRequests = maxRequests;
        this.windowMs = windowMs;
    }

    /**
     * Returns true if clientId is allowed to make a request at nowMs, false if rate-limited.
     * Rejected requests must NOT count toward the window.
     */
    public boolean allow(String clientId, long nowMs) {
        // TODO: implement sliding-window log per clientId
        throw new UnsupportedOperationException("Not implemented yet");
    }
}
`,
				},
				TestFiles: map[string]string{
					"RateLimiterTest.java": `public class RateLimiterTest {
    static int passed = 0, failed = 0;
    static void check(String name, boolean cond, String detail) {
        if (cond) { System.out.println("PASS: " + name); passed++; }
        else { System.out.println("FAIL: " + name + " -> " + detail); failed++; }
    }
    public static void main(String[] args) {
        try {
            RateLimiter rl = new RateLimiter(3, 1000);
            check("Allows first 3 requests within window", rl.allow("alice", 100) && rl.allow("alice", 200) && rl.allow("alice", 300), "rejected early");
            check("Blocks 4th request inside window", !rl.allow("alice", 400), "4th request should be blocked");
            check("Isolates quota per client", rl.allow("bob", 400) && rl.allow("bob", 500), "bob was affected by alice");
            check("Sliding window expires oldest entry at t=1100", rl.allow("alice", 1100), "expected slot freed at 100+1000");
            check("Still blocks immediately after reusing freed slot", !rl.allow("alice", 1150), "window still has 200, 300, 1100");
            check("Rejected calls did not consume quota", rl.allow("alice", 1200), "slot from t=200 should be free at t=1200");
        } catch (Throwable t) {
            System.out.println("FAIL: Unhandled " + t.getClass().getSimpleName() + ": " + t.getMessage());
            failed++;
        }
        System.out.println("SUMMARY: " + passed + " passed, " + failed + " failed");
        if (failed > 0) System.exit(1);
    }
}
`,
				},
				RunCommand: "java",
				JavaMain:   "RateLimiterTest",
			},
			"Python": {
				EntryFile: "rate_limiter.py",
				Files: map[string]string{
					"rate_limiter.py": `from collections import deque


class RateLimiter:
    def __init__(self, max_requests: int, window_ms: int) -> None:
        if max_requests <= 0 or window_ms <= 0:
            raise ValueError("max_requests and window_ms must be positive")
        self.max_requests = max_requests
        self.window_ms = window_ms

    def allow(self, client_id: str, now_ms: int) -> bool:
        """
        Return True if client_id is within its rolling window limit at now_ms.
        Rejected requests must NOT be recorded.
        """
        raise NotImplementedError("Implement allow()")
`,
				},
				TestFiles: map[string]string{
					"_test_runner.py": `import sys
from rate_limiter import RateLimiter

passed = failed = 0
def check(name, cond, detail=""):
    global passed, failed
    if cond:
        print(f"PASS: {name}")
        passed += 1
    else:
        print(f"FAIL: {name} -> {detail}")
        failed += 1

try:
    rl = RateLimiter(3, 1000)
    check("Allows first 3 requests within window", rl.allow("alice", 100) and rl.allow("alice", 200) and rl.allow("alice", 300), "rejected early")
    check("Blocks 4th request inside window", not rl.allow("alice", 400), "4th should be blocked")
    check("Isolates quota per client", rl.allow("bob", 400) and rl.allow("bob", 500), "bob was blocked")
    check("Expires oldest timestamp at 1100", rl.allow("alice", 1100), "slot at 100 should expire at 1100")
    check("Blocks immediately after freed slot used", not rl.allow("alice", 1150), "window still full")
    check("Rejected calls do not consume quota", rl.allow("alice", 1200), "slot at 200 should expire at 1200")
except Exception as exc:
    print(f"FAIL: Unhandled {type(exc).__name__}: {exc}")
    failed += 1

print(f"SUMMARY: {passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
`,
				},
				RunCommand: "python",
				TestEntry:  "_test_runner.py",
			},
			"JavaScript": {
				EntryFile: "rateLimiter.mjs",
				Files: map[string]string{
					"rateLimiter.mjs": `export class RateLimiter {
  constructor(maxRequests, windowMs) {
    if (maxRequests <= 0 || windowMs <= 0) {
      throw new Error('maxRequests and windowMs must be positive');
    }
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
  }

  /**
   * Return true if clientId is allowed at nowMs, false if rate-limited.
   * Rejected requests must NOT count toward the window.
   */
  allow(clientId, nowMs) {
    throw new Error('Not implemented yet');
  }
}
`,
				},
				TestFiles: map[string]string{
					"_test_runner.mjs": `import { RateLimiter } from './rateLimiter.mjs';

let passed = 0, failed = 0;
function check(name, cond, detail = '') {
  if (cond) { console.log('PASS: ' + name); passed++; }
  else { console.log('FAIL: ' + name + ' -> ' + detail); failed++; }
}

try {
  const rl = new RateLimiter(3, 1000);
  check('Allows first 3 requests within window', rl.allow('alice', 100) && rl.allow('alice', 200) && rl.allow('alice', 300), 'rejected early');
  check('Blocks 4th request inside window', !rl.allow('alice', 400), '4th should be blocked');
  check('Isolates quota per client', rl.allow('bob', 400) && rl.allow('bob', 500), 'bob was blocked');
  check('Expires oldest timestamp at 1100', rl.allow('alice', 1100), 'slot at 100 should expire');
  check('Blocks immediately after freed slot used', !rl.allow('alice', 1150), 'window still full');
  check('Rejected calls do not consume quota', rl.allow('alice', 1200), 'slot at 200 should expire');
} catch (err) {
  console.log('FAIL: Unhandled ' + err.name + ': ' + err.message);
  failed++;
}

console.log('SUMMARY: ' + passed + ' passed, ' + failed + ' failed');
if (failed > 0) process.exit(1);
`,
				},
				RunCommand: "javascript",
				TestEntry:  "_test_runner.mjs",
			},
		},
	},
	{
		Card: LLDCard{
			ID:         "lld-hotel-booking",
			Title:      "Hotel Booking System",
			Category:   "LLD · Machine Coding",
			Difficulty: "Intermediate",
			Duration:   "35–45 min",
			Companies:  "Amazon, Square, Booking.com",
			Summary:    "Model rooms, half-open stay intervals [checkIn, checkOut), conflict prevention, and cancellations.",
			Languages:  []string{"Java", "Python", "JavaScript"},
		},
		Scenario: "A hotel reservation engine must prevent double-booking while allowing same-day checkout and next-guest check-in.",
		Brief:    "Implement addRoom(roomId), book(roomId, guest, checkInDay, checkOutDay), cancel(bookingId), and isAvailable(roomId, checkInDay, checkOutDay). Stay ranges are half-open [checkIn, checkOut): a guest checking out on day 5 does NOT conflict with a guest checking in on day 5.",
		Objectives: []string{
			"Prevent overlapping reservations on the same room.",
			"Allow back-to-back bookings where checkout == next check-in.",
			"Free availability immediately when a reservation is cancelled.",
		},
		Requirements: []string{
			"Reject invalid date ranges (checkInDay >= checkOutDay) and unknown rooms.",
			"Two bookings [a, b) and [c, d) overlap iff a < d && c < b.",
			"book() returns a unique bookingId string on success, or null/None if unavailable.",
			"cancel(bookingId) returns true once and frees the room dates; cancelling twice returns false.",
		},
		Hints: []string{
			"Represent each room's active bookings as a list or map keyed by bookingId.",
			"Overlap check for half-open intervals [s1, e1) and [s2, e2) is simply s1 < e2 && s2 < e1.",
			"Keep a secondary bookingId -> roomId map so cancel(bookingId) is O(1) lookup.",
		},
		Bundles: map[string]lldLanguageBundle{
			"Java": {
				EntryFile: "HotelBookingSystem.java",
				Files: map[string]string{
					"HotelBookingSystem.java": `import java.util.*;

public class HotelBookingSystem {
    // TODO: track rooms and active bookings

    public void addRoom(String roomId) {
        // TODO: register a room
    }

    public boolean isAvailable(String roomId, int checkInDay, int checkOutDay) {
        // TODO: return true if room exists, range is valid, and no active booking overlaps [checkInDay, checkOutDay)
        return false;
    }

    /**
     * Books roomId for guest over [checkInDay, checkOutDay).
     * Returns a unique bookingId, or null if the room is unavailable or input is invalid.
     */
    public String book(String roomId, String guest, int checkInDay, int checkOutDay) {
        throw new UnsupportedOperationException("Not implemented yet");
    }

    /**
     * Cancels an active booking. Returns true if cancelled, false if unknown or already cancelled.
     */
    public boolean cancel(String bookingId) {
        return false;
    }
}
`,
				},
				TestFiles: map[string]string{
					"HotelBookingTest.java": `public class HotelBookingTest {
    static int passed = 0, failed = 0;
    static void check(String name, boolean cond, String detail) {
        if (cond) { System.out.println("PASS: " + name); passed++; }
        else { System.out.println("FAIL: " + name + " -> " + detail); failed++; }
    }
    public static void main(String[] args) {
        try {
            HotelBookingSystem h = new HotelBookingSystem();
            h.addRoom("101");
            h.addRoom("102");
            String b1 = h.book("101", "Asha", 1, 5);
            check("Books available room", b1 != null && !b1.isBlank(), "got null");
            check("Blocks overlapping dates on same room", h.book("101", "Vikram", 3, 6) == null, "double booked");
            check("Allows back-to-back check-in on checkout day", h.book("101", "Meera", 5, 8) != null, "day 5 checkout should allow day 5 check-in");
            check("Allows same dates on different room", h.book("102", "Vikram", 1, 5) != null, "room 102 should be free");
            check("Cancels booking and restores availability", h.cancel(b1) && h.isAvailable("101", 1, 5), "room still blocked after cancel");
            check("Second cancel returns false", !h.cancel(b1), "cancel should not succeed twice");
            check("Rejects invalid date range", h.book("101", "Bad", 5, 5) == null && h.book("101", "Bad", 6, 4) == null, "accepted invalid range");
        } catch (Throwable t) {
            System.out.println("FAIL: Unhandled " + t.getClass().getSimpleName() + ": " + t.getMessage());
            failed++;
        }
        System.out.println("SUMMARY: " + passed + " passed, " + failed + " failed");
        if (failed > 0) System.exit(1);
    }
}
`,
				},
				RunCommand: "java",
				JavaMain:   "HotelBookingTest",
			},
			"Python": {
				EntryFile: "hotel.py",
				Files: map[string]string{
					"hotel.py": `class HotelBookingSystem:
    def __init__(self) -> None:
        # TODO: track rooms and active bookings
        pass

    def add_room(self, room_id: str) -> None:
        pass

    def is_available(self, room_id: str, check_in: int, check_out: int) -> bool:
        return False

    def book(self, room_id: str, guest: str, check_in: int, check_out: int) -> str | None:
        raise NotImplementedError("Implement book()")

    def cancel(self, booking_id: str) -> bool:
        return False
`,
				},
				TestFiles: map[string]string{
					"_test_runner.py": `import sys
from hotel import HotelBookingSystem

passed = failed = 0
def check(name, cond, detail=""):
    global passed, failed
    if cond:
        print(f"PASS: {name}")
        passed += 1
    else:
        print(f"FAIL: {name} -> {detail}")
        failed += 1

try:
    h = HotelBookingSystem()
    h.add_room("101")
    h.add_room("102")
    b1 = h.book("101", "Asha", 1, 5)
    check("Books available room", isinstance(b1, str) and len(b1) > 0, f"got {b1!r}")
    check("Blocks overlapping dates on same room", h.book("101", "Vikram", 3, 6) is None, "double booked")
    check("Allows back-to-back check-in on checkout day", h.book("101", "Meera", 5, 8) is not None, "touching checkout rejected")
    check("Allows same dates on different room", h.book("102", "Vikram", 1, 5) is not None, "room 102 should be free")
    check("Cancels booking and restores availability", h.cancel(b1) and h.is_available("101", 1, 5), "room still blocked")
    check("Second cancel returns False", not h.cancel(b1), "cancel succeeded twice")
    check("Rejects invalid date range", h.book("101", "Bad", 5, 5) is None and h.book("101", "Bad", 6, 4) is None, "accepted invalid range")
except Exception as exc:
    print(f"FAIL: Unhandled {type(exc).__name__}: {exc}")
    failed += 1

print(f"SUMMARY: {passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
`,
				},
				RunCommand: "python",
				TestEntry:  "_test_runner.py",
			},
			"JavaScript": {
				EntryFile: "hotel.mjs",
				Files: map[string]string{
					"hotel.mjs": `export class HotelBookingSystem {
  constructor() {
    // TODO: track rooms and active bookings
  }

  addRoom(roomId) {}

  isAvailable(roomId, checkIn, checkOut) {
    return false;
  }

  book(roomId, guest, checkIn, checkOut) {
    throw new Error('Not implemented yet');
  }

  cancel(bookingId) {
    return false;
  }
}
`,
				},
				TestFiles: map[string]string{
					"_test_runner.mjs": `import { HotelBookingSystem } from './hotel.mjs';

let passed = 0, failed = 0;
function check(name, cond, detail = '') {
  if (cond) { console.log('PASS: ' + name); passed++; }
  else { console.log('FAIL: ' + name + ' -> ' + detail); failed++; }
}

try {
  const h = new HotelBookingSystem();
  h.addRoom('101');
  h.addRoom('102');
  const b1 = h.book('101', 'Asha', 1, 5);
  check('Books available room', typeof b1 === 'string' && b1.length > 0, 'got ' + b1);
  check('Blocks overlapping dates on same room', h.book('101', 'Vikram', 3, 6) === null, 'double booked');
  check('Allows back-to-back check-in on checkout day', h.book('101', 'Meera', 5, 8) !== null, 'touching checkout rejected');
  check('Allows same dates on different room', h.book('102', 'Vikram', 1, 5) !== null, 'room 102 blocked');
  check('Cancels booking and restores availability', h.cancel(b1) && h.isAvailable('101', 1, 5), 'room still blocked');
  check('Second cancel returns false', !h.cancel(b1), 'cancel succeeded twice');
  check('Rejects invalid date range', h.book('101', 'Bad', 5, 5) === null && h.book('101', 'Bad', 6, 4) === null, 'accepted invalid range');
} catch (err) {
  console.log('FAIL: Unhandled ' + err.name + ': ' + err.message);
  failed++;
}

console.log('SUMMARY: ' + passed + ' passed, ' + failed + ' failed');
if (failed > 0) process.exit(1);
`,
				},
				RunCommand: "javascript",
				TestEntry:  "_test_runner.mjs",
			},
		},
	},
	{
		Card: LLDCard{
			ID:         "lld-kv-store",
			Title:      "In-Memory Key-Value Store (TTL)",
			Category:   "LLD · Machine Coding",
			Difficulty: "Guided",
			Duration:   "25–35 min",
			Companies:  "Apple, Google, Canva",
			Summary:    "Build a Redis-style key-value store supporting per-key TTL expiration, overwrite semantics, and deletion.",
			Languages:  []string{"Java", "Python", "JavaScript"},
		},
		Scenario: "Implement a lightweight in-memory cache that supports optional per-key TTL expiration with deterministic timestamps.",
		Brief:    "Implement set(key, value, ttlMs, nowMs), get(key, nowMs), and delete(key). If ttlMs <= 0, the key does not expire. Otherwise it expires when nowMs >= setTime + ttlMs. Overwriting an existing key replaces both its value and expiration.",
		Objectives: []string{
			"Store and retrieve keys with optional TTL expiration.",
			"Expire keys strictly at nowMs >= expiresAt (lazy eviction on get).",
			"Handle overwrites (clearing or updating TTL) and explicit deletes cleanly.",
		},
		Requirements: []string{
			"set(key, value, ttlMs, nowMs): ttlMs <= 0 means no expiry; ttlMs > 0 expires at nowMs + ttlMs.",
			"get(key, nowMs) returns value if present and unexpired, else null/None.",
			"Overwriting a key with ttlMs <= 0 clears any previous TTL.",
		},
		Hints: []string{
			"Store an Entry object { value, expiresAt } where expiresAt is null/None when ttlMs <= 0.",
			"On get(), check if expiresAt != null && nowMs >= expiresAt — delete the key and return null/None.",
		},
		Bundles: map[string]lldLanguageBundle{
			"Java": {
				EntryFile: "KVStore.java",
				Files: map[string]string{
					"KVStore.java": `import java.util.*;

public class KVStore {
    public void set(String key, String value, long ttlMs, long nowMs) {
        throw new UnsupportedOperationException("Not implemented yet");
    }

    public String get(String key, long nowMs) {
        return null;
    }

    public boolean delete(String key) {
        return false;
    }
}
`,
				},
				TestFiles: map[string]string{
					"KVStoreTest.java": `public class KVStoreTest {
    static int passed = 0, failed = 0;
    static void check(String name, boolean cond, String detail) {
        if (cond) { System.out.println("PASS: " + name); passed++; }
        else { System.out.println("FAIL: " + name + " -> " + detail); failed++; }
    }
    public static void main(String[] args) {
        try {
            KVStore kv = new KVStore();
            kv.set("k1", "v1", 0, 100);
            check("Stores permanent key", "v1".equals(kv.get("k1", 99999)), "expected v1");
            kv.set("session", "abc", 500, 1000);
            check("Returns key before TTL expires", "abc".equals(kv.get("session", 1499)), "expired early");
            check("Expires key at exact TTL boundary", kv.get("session", 1500) == null, "should expire at 1500");
            kv.set("temp", "a", 100, 1000);
            kv.set("temp", "b", 0, 1050);
            check("Overwrite with ttl=0 clears previous TTL", "b".equals(kv.get("temp", 5000)), "old TTL still applied");
            check("Delete removes key and returns true once", kv.delete("k1") && kv.get("k1", 100000) == null && !kv.delete("k1"), "delete failed");
        } catch (Throwable t) {
            System.out.println("FAIL: Unhandled " + t.getClass().getSimpleName() + ": " + t.getMessage());
            failed++;
        }
        System.out.println("SUMMARY: " + passed + " passed, " + failed + " failed");
        if (failed > 0) System.exit(1);
    }
}
`,
				},
				RunCommand: "java",
				JavaMain:   "KVStoreTest",
			},
			"Python": {
				EntryFile: "kv_store.py",
				Files: map[string]string{
					"kv_store.py": `class KVStore:
    def __init__(self) -> None:
        pass

    def set(self, key: str, value: str, ttl_ms: int, now_ms: int) -> None:
        raise NotImplementedError("Implement set()")

    def get(self, key: str, now_ms: int) -> str | None:
        return None

    def delete(self, key: str) -> bool:
        return False
`,
				},
				TestFiles: map[string]string{
					"_test_runner.py": `import sys
from kv_store import KVStore

passed = failed = 0
def check(name, cond, detail=""):
    global passed, failed
    if cond:
        print(f"PASS: {name}")
        passed += 1
    else:
        print(f"FAIL: {name} -> {detail}")
        failed += 1

try:
    kv = KVStore()
    kv.set("k1", "v1", 0, 100)
    check("Stores permanent key", kv.get("k1", 99999) == "v1", "expected v1")
    kv.set("session", "abc", 500, 1000)
    check("Returns key before TTL expires", kv.get("session", 1499) == "abc", "expired early")
    check("Expires key at exact TTL boundary", kv.get("session", 1500) is None, "should expire at 1500")
    kv.set("temp", "a", 100, 1000)
    kv.set("temp", "b", 0, 1050)
    check("Overwrite with ttl=0 clears previous TTL", kv.get("temp", 5000) == "b", "old TTL applied")
    check("Delete removes key and returns True once", kv.delete("k1") and kv.get("k1", 100000) is None and not kv.delete("k1"), "delete failed")
except Exception as exc:
    print(f"FAIL: Unhandled {type(exc).__name__}: {exc}")
    failed += 1

print(f"SUMMARY: {passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
`,
				},
				RunCommand: "python",
				TestEntry:  "_test_runner.py",
			},
			"JavaScript": {
				EntryFile: "kvStore.mjs",
				Files: map[string]string{
					"kvStore.mjs": `export class KVStore {
  constructor() {}

  set(key, value, ttlMs, nowMs) {
    throw new Error('Not implemented yet');
  }

  get(key, nowMs) {
    return null;
  }

  delete(key) {
    return false;
  }
}
`,
				},
				TestFiles: map[string]string{
					"_test_runner.mjs": `import { KVStore } from './kvStore.mjs';

let passed = 0, failed = 0;
function check(name, cond, detail = '') {
  if (cond) { console.log('PASS: ' + name); passed++; }
  else { console.log('FAIL: ' + name + ' -> ' + detail); failed++; }
}

try {
  const kv = new KVStore();
  kv.set('k1', 'v1', 0, 100);
  check('Stores permanent key', kv.get('k1', 99999) === 'v1', 'expected v1');
  kv.set('session', 'abc', 500, 1000);
  check('Returns key before TTL expires', kv.get('session', 1499) === 'abc', 'expired early');
  check('Expires key at exact TTL boundary', kv.get('session', 1500) === null, 'should expire at 1500');
  kv.set('temp', 'a', 100, 1000);
  kv.set('temp', 'b', 0, 1050);
  check('Overwrite with ttl=0 clears previous TTL', kv.get('temp', 5000) === 'b', 'old TTL applied');
  check('Delete removes key and returns true once', kv.delete('k1') && kv.get('k1', 100000) === null && !kv.delete('k1'), 'delete failed');
} catch (err) {
  console.log('FAIL: Unhandled ' + err.name + ': ' + err.message);
  failed++;
}

console.log('SUMMARY: ' + passed + ' passed, ' + failed + ' failed');
if (failed > 0) process.exit(1);
`,
				},
				RunCommand: "javascript",
				TestEntry:  "_test_runner.mjs",
			},
		},
	},
	{
		Card: LLDCard{
			ID:         "lld-oncall-escalation",
			Title:      "On-Call Escalation Engine",
			Category:   "LLD · Machine Coding",
			Difficulty: "Intermediate",
			Duration:   "30–40 min",
			Companies:  "Uber, PagerDuty, Datadog",
			Summary:    "Route alerts through escalation levels, stop escalating on acknowledgement, and escalate automatically on timeout.",
			Languages:  []string{"Java", "Python", "JavaScript"},
		},
		Scenario: "When a production alert fires at 3 AM, page primary on-call first; if unacknowledged after timeout, escalate to secondary and then manager.",
		Brief:    "Implement triggerAlert(alertId, policy, nowSec), acknowledge(alertId), and currentResponder(alertId, nowSec). A policy is an ordered list of responder names and an escalationTimeoutSec. Before acknowledgement, the active responder advances every escalationTimeoutSec until reaching the final responder. After acknowledgement, escalation freezes on the responder who acknowledged.",
		Objectives: []string{
			"Advance escalation levels based on elapsed time since alert creation.",
			"Clamp at the final responder in the policy without throwing index errors.",
			"Freeze escalation permanently once acknowledged.",
		},
		Requirements: []string{
			"Level index = floor((nowSec - triggeredAt) / timeoutSec), clamped to policy.length - 1.",
			"acknowledge(alertId, nowSec) locks the responder at that moment.",
			"Unknown alertId returns null/None.",
		},
		Hints: []string{
			"Store { triggeredAt, policy, timeoutSec, ackedResponder } per alertId.",
			"Compute level with Math.min(policy.size() - 1, (int)((nowSec - triggeredAt) / timeoutSec)).",
		},
		Bundles: map[string]lldLanguageBundle{
			"Java": {
				EntryFile: "EscalationEngine.java",
				Files: map[string]string{
					"EscalationEngine.java": `import java.util.*;

public class EscalationEngine {
    public void triggerAlert(String alertId, List<String> responders, long timeoutSec, long nowSec) {
        throw new UnsupportedOperationException("Not implemented yet");
    }

    public boolean acknowledge(String alertId, long nowSec) {
        return false;
    }

    public String currentResponder(String alertId, long nowSec) {
        return null;
    }
}
`,
				},
				TestFiles: map[string]string{
					"EscalationEngineTest.java": `import java.util.List;

public class EscalationEngineTest {
    static int passed = 0, failed = 0;
    static void check(String name, boolean cond, String detail) {
        if (cond) { System.out.println("PASS: " + name); passed++; }
        else { System.out.println("FAIL: " + name + " -> " + detail); failed++; }
    }
    public static void main(String[] args) {
        try {
            EscalationEngine e = new EscalationEngine();
            e.triggerAlert("inc-1", List.of("primary", "secondary", "manager"), 300, 1000);
            check("Pages primary immediately", "primary".equals(e.currentResponder("inc-1", 1000)), "got " + e.currentResponder("inc-1", 1000));
            check("Escalates to secondary after timeout", "secondary".equals(e.currentResponder("inc-1", 1300)), "got " + e.currentResponder("inc-1", 1300));
            check("Clamps at final responder", "manager".equals(e.currentResponder("inc-1", 5000)), "got " + e.currentResponder("inc-1", 5000));

            e.triggerAlert("inc-2", List.of("primary", "secondary", "manager"), 300, 2000);
            check("Ack locks responder at ack time", e.acknowledge("inc-2", 2350) && "secondary".equals(e.currentResponder("inc-2", 9000)), "escalated after ack");
            check("Unknown alert returns null", e.currentResponder("missing", 3000) == null, "expected null");
        } catch (Throwable t) {
            System.out.println("FAIL: Unhandled " + t.getClass().getSimpleName() + ": " + t.getMessage());
            failed++;
        }
        System.out.println("SUMMARY: " + passed + " passed, " + failed + " failed");
        if (failed > 0) System.exit(1);
    }
}
`,
				},
				RunCommand: "java",
				JavaMain:   "EscalationEngineTest",
			},
			"Python": {
				EntryFile: "escalation.py",
				Files: map[string]string{
					"escalation.py": `class EscalationEngine:
    def __init__(self) -> None:
        pass

    def trigger_alert(self, alert_id: str, responders: list[str], timeout_sec: int, now_sec: int) -> None:
        raise NotImplementedError("Implement trigger_alert()")

    def acknowledge(self, alert_id: str, now_sec: int) -> bool:
        return False

    def current_responder(self, alert_id: str, now_sec: int) -> str | None:
        return None
`,
				},
				TestFiles: map[string]string{
					"_test_runner.py": `import sys
from escalation import EscalationEngine

passed = failed = 0
def check(name, cond, detail=""):
    global passed, failed
    if cond:
        print(f"PASS: {name}")
        passed += 1
    else:
        print(f"FAIL: {name} -> {detail}")
        failed += 1

try:
    e = EscalationEngine()
    e.trigger_alert("inc-1", ["primary", "secondary", "manager"], 300, 1000)
    check("Pages primary immediately", e.current_responder("inc-1", 1000) == "primary", str(e.current_responder("inc-1", 1000)))
    check("Escalates to secondary after timeout", e.current_responder("inc-1", 1300) == "secondary", str(e.current_responder("inc-1", 1300)))
    check("Clamps at final responder", e.current_responder("inc-1", 5000) == "manager", str(e.current_responder("inc-1", 5000)))
    e.trigger_alert("inc-2", ["primary", "secondary", "manager"], 300, 2000)
    check("Ack locks responder at ack time", e.acknowledge("inc-2", 2350) and e.current_responder("inc-2", 9000) == "secondary", "escalated after ack")
    check("Unknown alert returns None", e.current_responder("missing", 3000) is None, "expected None")
except Exception as exc:
    print(f"FAIL: Unhandled {type(exc).__name__}: {exc}")
    failed += 1

print(f"SUMMARY: {passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
`,
				},
				RunCommand: "python",
				TestEntry:  "_test_runner.py",
			},
			"JavaScript": {
				EntryFile: "escalation.mjs",
				Files: map[string]string{
					"escalation.mjs": `export class EscalationEngine {
  constructor() {}

  triggerAlert(alertId, responders, timeoutSec, nowSec) {
    throw new Error('Not implemented yet');
  }

  acknowledge(alertId, nowSec) {
    return false;
  }

  currentResponder(alertId, nowSec) {
    return null;
  }
}
`,
				},
				TestFiles: map[string]string{
					"_test_runner.mjs": `import { EscalationEngine } from './escalation.mjs';

let passed = 0, failed = 0;
function check(name, cond, detail = '') {
  if (cond) { console.log('PASS: ' + name); passed++; }
  else { console.log('FAIL: ' + name + ' -> ' + detail); failed++; }
}

try {
  const e = new EscalationEngine();
  e.triggerAlert('inc-1', ['primary', 'secondary', 'manager'], 300, 1000);
  check('Pages primary immediately', e.currentResponder('inc-1', 1000) === 'primary', String(e.currentResponder('inc-1', 1000)));
  check('Escalates to secondary after timeout', e.currentResponder('inc-1', 1300) === 'secondary', String(e.currentResponder('inc-1', 1300)));
  check('Clamps at final responder', e.currentResponder('inc-1', 5000) === 'manager', String(e.currentResponder('inc-1', 5000)));
  e.triggerAlert('inc-2', ['primary', 'secondary', 'manager'], 300, 2000);
  check('Ack locks responder at ack time', e.acknowledge('inc-2', 2350) && e.currentResponder('inc-2', 9000) === 'secondary', 'escalated after ack');
  check('Unknown alert returns null', e.currentResponder('missing', 3000) === null, 'expected null');
} catch (err) {
  console.log('FAIL: Unhandled ' + err.name + ': ' + err.message);
  failed++;
}

console.log('SUMMARY: ' + passed + ' passed, ' + failed + ' failed');
if (failed > 0) process.exit(1);
`,
				},
				RunCommand: "javascript",
				TestEntry:  "_test_runner.mjs",
			},
		},
	},
}
