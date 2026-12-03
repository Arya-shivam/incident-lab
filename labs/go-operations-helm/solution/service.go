package service

import (
    "context"
    "encoding/json"
    "errors"
    "fmt"
    "net"
    "net/http"
    "strconv"
    "time"
)

type Config struct { Host string; Port int; Message string; ShutdownTimeout time.Duration }
func Load(getenv func(string)string)(Config,error){
    cfg:=Config{Host:getenv("HOST"),Port:3000,Message:getenv("MESSAGE"),ShutdownTimeout:5*time.Second}
    if cfg.Host==""{cfg.Host="0.0.0.0"};if cfg.Message==""{cfg.Message="Go service"}
    if raw:=getenv("PORT");raw!=""{port,err:=strconv.Atoi(raw);if err!=nil||port<1||port>65535{return Config{},fmt.Errorf("PORT must be an integer from 1 through 65535")};cfg.Port=port}
    if raw:=getenv("SHUTDOWN_TIMEOUT");raw!=""{duration,err:=time.ParseDuration(raw);if err!=nil||duration<=0||duration>30*time.Second{return Config{},fmt.Errorf("SHUTDOWN_TIMEOUT must be a positive duration at most 30s")};cfg.ShutdownTimeout=duration}
    return cfg,nil
}

func Handler(cfg Config)http.Handler{
    mux:=http.NewServeMux()
    write:=func(w http.ResponseWriter,v any){w.Header().Set("Content-Type","application/json");_=json.NewEncoder(w).Encode(v)}
    mux.HandleFunc("GET /health",func(w http.ResponseWriter,r *http.Request){write(w,map[string]bool{"ok":true})})
    mux.HandleFunc("GET /",func(w http.ResponseWriter,r *http.Request){if r.URL.Path!="/"{http.NotFound(w,r);return};write(w,map[string]string{"message":cfg.Message})})
    return mux
}

// Serve owns listener. A nil handler selects the normal production routes.
func Serve(ctx context.Context,listener net.Listener,cfg Config,handler http.Handler)error{
    if handler==nil{handler=Handler(cfg)}
    server:=&http.Server{Handler:handler,ReadHeaderTimeout:5*time.Second}
    done:=make(chan error,1)
    go func(){err:=server.Serve(listener);if errors.Is(err,http.ErrServerClosed){err=nil};done<-err}()
    select{
    case err:=<-done:return err
    case <-ctx.Done():
        shutdownCtx,cancel:=context.WithTimeout(context.Background(),cfg.ShutdownTimeout);defer cancel()
        err:=server.Shutdown(shutdownCtx)
        if err!=nil{_=server.Close()}
        serveErr:=<-done
        if err!=nil{return err}
        return serveErr
    }
}
