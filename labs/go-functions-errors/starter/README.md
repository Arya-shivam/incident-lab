# Functions and errors

Go packages group related code. Exported names start with a capital letter. A function can return both a result and an error: callers must inspect the error before using the result. A sentinel created with errors.New identifies a category; errors.Is still works when you later wrap it with fmt.Errorf and %w.

## Contract

Implement Quote(grams int, region string) (int, error) in package shipping. Prices are integer cents, never floating-point currency.

- Accept 1 through 100000 grams, inclusive. Otherwise return 0 and ErrInvalidWeight.
- Validate weight before region. Only exact strings domestic and international are supported; others return 0 and ErrUnsupportedRegion.
- Domestic: 500 cents plus 125 per started kilogram. International: 1200 plus 400 per started kilogram.
- Round weight UP, including partial kilograms. Return nil error on success. Do not print from Quote.

## Work through it

1. Run GOTOOLCHAIN=local go run ./cmd/demo. Explain why 1 gram and 1001 grams expose integer division.
2. Find the difference between zero, negative, and oversized inputs. Make validation explicit.
3. Fix rounding and region handling. Write table-driven tests at 999, 1000, and 1001 grams.
4. Test error identity with errors.Is rather than matching error strings.
5. Run GOTOOLCHAIN=local GOFLAGS=-mod=mod go test ./..., then Check and Submit.

This is terminal-only: no HTTP server or preview is expected. Private tests are copied only into the isolated grading snapshot, never your live files.
