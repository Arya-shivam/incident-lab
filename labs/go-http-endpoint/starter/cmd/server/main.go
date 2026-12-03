package main

import (
    "log"
    "net"
    "net/http"
    "os"
    "time"
    notes "lab"
)
func main() {
    host,port:=os.Getenv("HOST"),os.Getenv("PORT")
    if host=="" {host="0.0.0.0"};if port=="" {port="3000"}
    server:=&http.Server{Addr:net.JoinHostPort(host,port),Handler:notes.Handler(),ReadHeaderTimeout:5*time.Second}
    log.Printf("notes listening on %s",server.Addr)
    log.Fatal(server.ListenAndServe())
}
