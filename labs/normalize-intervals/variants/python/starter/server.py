import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from bookings import normalize


def reject_constant(value):
    raise ValueError(f"Invalid JSON constant: {value}")


def is_minute(value):
    return type(value) is float and 0 <= value <= 1440 and value.is_integer()


def read_intervals(body):
    payload = json.loads(body.decode("utf-8"), parse_int=float, parse_constant=reject_constant)
    if not isinstance(payload, dict) or set(payload) != {"intervals"}:
        return None
    intervals = payload["intervals"]
    if not isinstance(intervals, list):
        return None
    for pair in intervals:
        if (
            not isinstance(pair, list)
            or len(pair) != 2
            or not is_minute(pair[0])
            or not is_minute(pair[1])
            or pair[0] >= pair[1]
        ):
            return None
        pair[0], pair[1] = int(pair[0]), int(pair[1])
    return intervals


class BookingsHandler(BaseHTTPRequestHandler):
    def send_json(self, status, data):
        body = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.partition("?")[0] == "/health":
            self.send_json(200, {"ok": True})
        else:
            self.send_json(404, {"error": "not found"})

    def do_POST(self):
        if self.path.partition("?")[0] != "/bookings/normalize":
            self.send_json(404, {"error": "not found"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            intervals = read_intervals(self.rfile.read(max(0, length)))
        except ValueError:
            intervals = None
        if intervals is None:
            self.send_json(400, {"error": "invalid intervals"})
        else:
            self.send_json(200, {"intervals": normalize(intervals)})


if __name__ == "__main__":
    host = os.environ.get("HOST") or "0.0.0.0"
    port = int(os.environ.get("PORT") or "3000")
    ThreadingHTTPServer((host, port), BookingsHandler).serve_forever()
