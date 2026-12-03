package service_test

import (
    "bytes"
    "context"
    "encoding/json"
    "errors"
    "fmt"
    "io"
    "net"
    "net/http"
    "os"
    "os/exec"
    "path/filepath"
    "strconv"
    "strings"
    "sync"
    "syscall"
    "testing"
    "time"
    service "lab"
)
func config(t *testing.T,values map[string]string)service.Config{
    t.Helper();cfg,err:=service.Load(func(key string)string{return values[key]});if err!=nil{t.Fatal(err)};return cfg
}
func TestPrivateConfiguration(t *testing.T){
    got:=config(t,nil)
    if got.Host!="0.0.0.0"||got.Port!=3000||got.Message!="Go service"||got.ShutdownTimeout!=5*time.Second{t.Fatalf("defaults: %+v",got)}
    got=config(t,map[string]string{"HOST":"127.0.0.1","PORT":"3210","MESSAGE":"custom greeting","SHUTDOWN_TIMEOUT":"250ms"})
    if got.Host!="127.0.0.1"||got.Port!=3210||got.Message!="custom greeting"||got.ShutdownTimeout!=250*time.Millisecond{t.Fatalf("overrides: %+v",got)}
    for _,port:=range []string{"1","65535"}{_ = config(t,map[string]string{"PORT":port})}
    for _,tc:=range []struct{key,value string}{
        {"PORT","0"},{"PORT","-1"},{"PORT","65536"},{"PORT","abc"},{"PORT","3000.0"},
        {"SHUTDOWN_TIMEOUT","0s"},{"SHUTDOWN_TIMEOUT","-1s"},{"SHUTDOWN_TIMEOUT","31s"},{"SHUTDOWN_TIMEOUT","invalid"},
    }{_,err:=service.Load(func(key string)string{if key==tc.key{return tc.value};return ""});if err==nil{t.Errorf("accepted %s=%q",tc.key,tc.value)}}
}
func listener(t *testing.T)net.Listener{t.Helper();ln,err:=net.Listen("tcp","127.0.0.1:0");if err!=nil{t.Fatal(err)};return ln}
func waitError(t *testing.T,done <-chan error)error{t.Helper();select{case err:=<-done:return err;case <-time.After(5*time.Second):t.Fatal("service failed to finish before safety deadline");return nil}}
func TestPrivateGracefulDrain(t *testing.T){
    ln:=listener(t);ctx,cancel:=context.WithCancel(context.Background());defer cancel()
    entered,release:=make(chan struct{}),make(chan struct{});var once sync.Once
    defer once.Do(func(){close(release)})
    done:=make(chan error,1)
    cfg:=config(t,map[string]string{"SHUTDOWN_TIMEOUT":"3s"})
    go func(){done<-service.Serve(ctx,ln,cfg,http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){close(entered);<-release;_,_=io.WriteString(w,"completed in flight")}))}()
    type response struct{body string;err error};clientDone:=make(chan response,1)
    go func(){client:=&http.Client{Timeout:5*time.Second};resp,err:=client.Get("http://"+ln.Addr().String()+"/");if err!=nil{clientDone<-response{err:err};return};defer resp.Body.Close();body,err:=io.ReadAll(resp.Body);clientDone<-response{string(body),err}}()
    select{case <-entered:case <-time.After(5*time.Second):t.Fatal("request never entered the real server")}
    cancel()
    // Observe listener closure before releasing the in-flight request. This is not a timing-based speed assertion.
    deadline:=time.Now().Add(2*time.Second)
    for{
        conn,err:=net.DialTimeout("tcp",ln.Addr().String(),100*time.Millisecond)
        if err!=nil{break};_=conn.Close()
        if time.Now().After(deadline){t.Fatal("server kept accepting after cancellation")}
        time.Sleep(5*time.Millisecond)
    }
    select{case err:=<-done:t.Fatalf("Serve returned before draining the active handler: %v",err);default:}
    once.Do(func(){close(release)})
    select{case result:=<-clientDone:if result.err!=nil||result.body!="completed in flight"{t.Fatalf("in-flight response lost: %q %v",result.body,result.err)};case <-time.After(5*time.Second):t.Fatal("client did not finish")}
    if err:=waitError(t,done);err!=nil{t.Fatal(err)}
}
func TestPrivateShutdownTimeoutClosesConnections(t *testing.T){
    ln:=listener(t);ctx,cancel:=context.WithCancel(context.Background());defer cancel()
    entered,release,exited:=make(chan struct{}),make(chan struct{}),make(chan struct{});var once sync.Once
    defer once.Do(func(){close(release)})
    cfg:=config(t,map[string]string{"SHUTDOWN_TIMEOUT":"50ms"});done:=make(chan error,1)
    go func(){done<-service.Serve(ctx,ln,cfg,http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){close(entered);defer close(exited);<-release;_,_=io.WriteString(w,"too late")}))}()
    clientDone:=make(chan error,1)
    go func(){client:=&http.Client{Timeout:5*time.Second};resp,err:=client.Get("http://"+ln.Addr().String()+"/");if err==nil{defer resp.Body.Close();_,err=io.ReadAll(resp.Body)};clientDone<-err}()
    select{case <-entered:case <-time.After(5*time.Second):t.Fatal("handler never started")}
    cancel()
    if err:=waitError(t,done);!errors.Is(err,context.DeadlineExceeded){t.Errorf("timeout error: got %v",err)}
    select{case err:=<-clientDone:if err==nil{t.Error("timed-out active connection was not aborted")};case <-time.After(5*time.Second):t.Fatal("active connection remained open")}
    once.Do(func(){close(release)})
    select{case <-exited:case <-time.After(5*time.Second):t.Fatal("test handler did not finish")}
}
func TestPrivateExecutableConfigurationAndSIGTERM(t *testing.T){
    buildCtx,stop:=context.WithTimeout(context.Background(),45*time.Second);defer stop()
    binary:=filepath.Join(t.TempDir(),"go-server")
    build:=exec.CommandContext(buildCtx,"go","build","-o",binary,"./cmd/server")
    if out,err:=build.CombinedOutput();err!=nil{t.Fatalf("build actual executable: %v\n%s",err,out)}
    reserved:=listener(t);port:=reserved.Addr().(*net.TCPAddr).Port;_=reserved.Close()
    cmd:=exec.Command(binary);cmd.Env=append(os.Environ(),"HOST=127.0.0.1","PORT="+strconv.Itoa(port),"MESSAGE=configured executable","SHUTDOWN_TIMEOUT=1s")
    var logs bytes.Buffer;cmd.Stdout=&logs;cmd.Stderr=&logs
    if err:=cmd.Start();err!=nil{t.Fatal(err)}
    done:=make(chan error,1);go func(){done<-cmd.Wait()}();waited:=false
    defer func(){if !waited{_=cmd.Process.Kill();<-done}}()
    client:=&http.Client{Timeout:300*time.Millisecond};base:=fmt.Sprintf("http://127.0.0.1:%d",port)
    deadline:=time.Now().Add(10*time.Second)
    for{
        resp,err:=client.Get(base+"/health")
        if err==nil{body,_:=io.ReadAll(resp.Body);_=resp.Body.Close();var health map[string]bool;_=json.Unmarshal(body,&health);if resp.StatusCode==200&&health["ok"]{break}}
        select{case err:=<-done:waited=true;t.Fatalf("executable exited early: %v %s",err,logs.String());default:}
        if time.Now().After(deadline){t.Fatal("actual executable did not start on configured HOST/PORT")};time.Sleep(20*time.Millisecond)
    }
    resp,err:=client.Get(base+"/");if err!=nil{t.Fatal(err)};body,err:=io.ReadAll(resp.Body);_=resp.Body.Close();if err!=nil{t.Fatal(err)}
    var greeting map[string]string;if err=json.Unmarshal(body,&greeting);err!=nil{t.Fatal(err)}
    if resp.StatusCode!=200||greeting["message"]!="configured executable"{t.Errorf("actual executable ignored MESSAGE: %d %s",resp.StatusCode,body)}
    resp,err=client.Get(base+"/missing");if err!=nil{t.Fatal(err)};_=resp.Body.Close();if resp.StatusCode!=404{t.Errorf("unknown path: %d",resp.StatusCode)}
    if err=cmd.Process.Signal(syscall.SIGTERM);err!=nil{t.Fatal(err)}
    select{case err=<-done:waited=true;if err!=nil{t.Fatalf("SIGTERM must exit cleanly: %v %s",err,logs.String())};case <-time.After(5*time.Second):t.Fatal("executable ignored SIGTERM")}
    // Keep strings imported for the error-case executable assertion below.
    bad:=exec.Command(binary);bad.Env=append(os.Environ(),"PORT=invalid")
    if out,err:=bad.CombinedOutput();err==nil||!strings.Contains(string(out),"PORT"){t.Fatalf("bad config must fail before listening: %v %s",err,out)}
}
