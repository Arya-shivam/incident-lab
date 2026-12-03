# Merge overlapping bookings

The room-booking API echoes whatever it receives, leaving the availability screen with overlapping or out-of-order busy blocks. Repair `normalize` in `bookings.py`. The server already parses and validates the requests; keep that behavior.

## HTTP contract

- `GET /health` → `200` and `{"ok":true}`.
- `POST /bookings/normalize` accepts a JSON object with one field, `intervals`: an array of `[start,end]` pairs. Endpoints must be whole JSON numbers from `0` to `1440` inclusive, with `start < end`. Booleans and strings are not numbers.
- On success, return `200` and `{"intervals":[...]}` with the resulting intervals sorted by start. An empty batch returns `{"intervals":[]}`.
- Intervals include their start but exclude their end: `[start,end)`. Merge any overlapping bookings into a single interval covering them both. Bookings that only touch stay separate: `[[0,4],[4,6]]` does not change, but adding `[3,5]` yields `[[0,6]]`. Duplicate and contained bookings do not add extra blocks.
- Invalid JSON or an invalid request shape or value gets `400` and `{"error":"invalid intervals"}`. Requests are independent: previous bookings never affect the current response.

## Reproduce

In the lab the server runs on port `3000`. Outside the lab, start it with `python3 server.py` (Python 3.11).

```sh
curl -si http://localhost:3000/health
curl -si http://localhost:3000/bookings/normalize \
  -H 'Content-Type: application/json' \
  -d '{"intervals":[[16,20],[3,8],[5,11],[11,13],[6,7]]}'
```

The starter echoes the submitted list. Expect `200` with `{"intervals":[[3,11],[11,13],[16,20]]}` after the repair. Try an empty list and an invalid booking such as `[4,4]`, then repeat the first request and run **Check**.
