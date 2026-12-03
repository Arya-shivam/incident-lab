package main

import (
	"encoding/json"
	"io"
	"log"
	"math"
	"net"
	"net/http"
	"os"
)

func minute(value any) (int, bool) {
	number, ok := value.(json.Number)
	if !ok {
		return 0, false
	}
	endpoint, err := number.Float64()
	if err != nil || endpoint < 0 || endpoint > 1440 || endpoint != math.Trunc(endpoint) {
		return 0, false
	}
	return int(endpoint), true
}

func readIntervals(body io.Reader) ([][2]int, bool) {
	decoder := json.NewDecoder(body)
	decoder.UseNumber()
	var payload map[string]any
	if err := decoder.Decode(&payload); err != nil || len(payload) != 1 {
		return nil, false
	}
	if _, err := decoder.Token(); err != io.EOF {
		return nil, false
	}
	raw, ok := payload["intervals"].([]any)
	if !ok {
		return nil, false
	}
	intervals := make([][2]int, len(raw))
	for i, value := range raw {
		pair, ok := value.([]any)
		if !ok || len(pair) != 2 {
			return nil, false
		}
		start, startOK := minute(pair[0])
		end, endOK := minute(pair[1])
		if !startOK || !endOK || start >= end {
			return nil, false
		}
		intervals[i] = [2]int{start, end}
	}
	return intervals, true
}

func handleRequest(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	switch {
	case r.Method == http.MethodGet && r.URL.EscapedPath() == "/health":
		io.WriteString(w, `{"ok":true}`)
	case r.Method == http.MethodPost && r.URL.EscapedPath() == "/bookings/normalize":
		intervals, ok := readIntervals(r.Body)
		if !ok {
			w.WriteHeader(http.StatusBadRequest)
			io.WriteString(w, `{"error":"invalid intervals"}`)
			return
		}
		json.NewEncoder(w).Encode(struct {
			Intervals [][2]int `json:"intervals"`
		}{Intervals: normalize(intervals)})
	default:
		w.WriteHeader(http.StatusNotFound)
		io.WriteString(w, `{"error":"not found"}`)
	}
}

func main() {
	host, port := os.Getenv("HOST"), os.Getenv("PORT")
	if host == "" {
		host = "0.0.0.0"
	}
	if port == "" {
		port = "3000"
	}
	log.Fatal(http.ListenAndServe(net.JoinHostPort(host, port), http.HandlerFunc(handleRequest)))
}
