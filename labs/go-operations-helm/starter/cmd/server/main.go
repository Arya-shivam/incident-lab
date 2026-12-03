package main

import (
    "context"
    "log"
    "net"
    "os"
    "os/signal"
    "strconv"
    "syscall"
    service "lab"
)
func main(){
    cfg,err:=service.Load(os.Getenv);if err!=nil{log.Fatal(err)}
    listener,err:=net.Listen("tcp",net.JoinHostPort(cfg.Host,strconv.Itoa(cfg.Port)));if err!=nil{log.Fatal(err)}
    ctx,stop:=signal.NotifyContext(context.Background(),os.Interrupt,syscall.SIGTERM);defer stop()
    log.Printf("Go service listening on %s",listener.Addr())
    if err=service.Serve(ctx,listener,cfg,nil);err!=nil{log.Fatal(err)}
}
