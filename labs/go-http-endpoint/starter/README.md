# A real HTTP endpoint

net/http calls a Handler for each request, often concurrently. Request bodies are streams; decoding once does not prove the stream contains exactly one JSON value. A mutex protects mutable state, while status codes and headers are part of the API just like the JSON body.

## Contract

- GET /health: 200 JSON with ok:true.
- GET /notes: 200 JSON array, initially [], sorted by ascending ID.
- POST /notes: decode exactly one JSON object containing only title. Trim surrounding whitespace; accept 1–80 Unicode characters. Limit the body to 4096 bytes. Malformed, oversized, unknown-field, empty-title, wrong-type, or trailing JSON input returns 400 and a JSON object containing error; do not create a note.
- Successful POST returns 201, JSON {id,title}, and Location: /notes/<id>. IDs are positive, unique, and monotonically increasing within one Handler instance.
- GET /notes/<id>: return the saved note or 404 JSON error.
- Unknown routes return 404. Unsupported methods on known routes return 405 with Allow: GET or Allow: GET, POST as appropriate. All responses use application/json.
- State is in memory, protected against concurrent requests, and isolated between Handler() instances. Restarting clears it.

## Tasks

1. The app starts automatically on port 3000. Try curl -i http://localhost:3000/notes and curl -i -X POST http://localhost:3000/notes -H 'Content-Type: application/json' -d '{"title":"  learn Go  "}'.
2. Compare the response status, saved title, and Location header against the contract.
3. Use json.Decoder, DisallowUnknownFields, http.MaxBytesReader, a second Decode checking io.EOF, strings.TrimSpace, and utf8.RuneCountInString to make validation explicit.
4. Add tests with httptest.NewServer so a real HTTP client sees your status/header/body behavior. Cover invalid input without state mutation.
5. Run GOTOOLCHAIN=local GOFLAGS=-mod=mod go test ./..., then Check. Private tests use actual TCP HTTP requests, not source-text inspection.

The entrypoint is go run ./cmd/server; HOST and PORT are provided by the workspace. For a separate manual process use PORT=3002 go run ./cmd/server, not a second listener on 3000.
