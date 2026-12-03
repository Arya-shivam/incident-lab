package main

import (
    "context"
    "encoding/json"
    "errors"
    "fmt"
    "io"
    "log"
    "net"
    "net/http"
    "os"
    "sync"
    "time"
    ledger "lab"
    "github.com/jackc/pgx/v5"
)
func respond(w http.ResponseWriter,status int,v any){w.Header().Set("Content-Type","application/json");w.WriteHeader(status);_=json.NewEncoder(w).Encode(v)}
func main(){
    ctx,cancel:=context.WithTimeout(context.Background(),20*time.Second)
    conn,err:=pgx.Connect(ctx,os.Getenv("DATABASE_URL"));if err!=nil{cancel();log.Fatal(err)}
    defer conn.Close(context.Background())
    store:=ledger.Store{DB:conn};if err=store.Init(ctx);err!=nil{cancel();log.Fatal(err)}
    _,err=conn.Exec(ctx,"INSERT INTO accounts(id,balance) VALUES(1,10000),(2,2500) ON CONFLICT(id) DO NOTHING")
    cancel();if err!=nil{log.Fatal(err)}
    // pgx.Conn handles one command at a time; serialize requests using this connection.
    var mu sync.Mutex
    mux:=http.NewServeMux()
    mux.HandleFunc("GET /health",func(w http.ResponseWriter,r *http.Request){
        mu.Lock();err:=conn.Ping(r.Context());mu.Unlock()
        if err!=nil{respond(w,503,map[string]string{"error":"database unavailable"});return}
        respond(w,200,map[string]bool{"ok":true})
    })
    mux.HandleFunc("GET /accounts",func(w http.ResponseWriter,r *http.Request){
        mu.Lock();defer mu.Unlock()
        rows,err:=conn.Query(r.Context(),"SELECT id,balance FROM accounts ORDER BY id");if err!=nil{respond(w,500,map[string]string{"error":"query failed"});return}
        defer rows.Close()
        list:=make([]map[string]int64,0)
        for rows.Next(){var id,balance int64;if err=rows.Scan(&id,&balance);err!=nil{respond(w,500,map[string]string{"error":"scan failed"});return};list=append(list,map[string]int64{"id":id,"balance":balance})}
        if rows.Err()!=nil{respond(w,500,map[string]string{"error":"query failed"});return};respond(w,200,list)
    })
    mux.HandleFunc("POST /transfers",func(w http.ResponseWriter,r *http.Request){
        var input struct{From int64 `json:"from"`;To int64 `json:"to"`;Amount int64 `json:"amount"`}
        dec:=json.NewDecoder(http.MaxBytesReader(w,r.Body,4096));dec.DisallowUnknownFields()
        if err:=dec.Decode(&input);err!=nil{respond(w,400,map[string]string{"error":"invalid JSON"});return}
        if err:=dec.Decode(new(any));err!=io.EOF{respond(w,400,map[string]string{"error":"trailing data"});return}
        mu.Lock();err:=store.Transfer(r.Context(),input.From,input.To,input.Amount);mu.Unlock()
        status:=200
        switch{case errors.Is(err,ledger.ErrInvalidTransfer):status=400;case errors.Is(err,ledger.ErrAccountNotFound):status=404;case errors.Is(err,ledger.ErrInsufficientFunds):status=409;case err!=nil:status=500}
        if err!=nil{respond(w,status,map[string]string{"error":err.Error()});return}
        respond(w,200,map[string]bool{"ok":true})
    })
    host,port:=os.Getenv("HOST"),os.Getenv("PORT");if host==""{host="0.0.0.0"};if port==""{port="3000"}
    server:=http.Server{Addr:net.JoinHostPort(host,port),Handler:mux,ReadHeaderTimeout:5*time.Second}
    fmt.Println("ledger listening on",server.Addr);log.Fatal(server.ListenAndServe())
}
