package notes_test

import (
    "encoding/json"
    "fmt"
    "io"
    "net/http"
    "net/http/httptest"
    "strings"
    "testing"
    "time"
    notes "lab"
)
func request(t *testing.T,client *http.Client,base,method,path,body string)(int,http.Header,[]byte){
    t.Helper();req,err:=http.NewRequest(method,base+path,strings.NewReader(body));if err!=nil{t.Fatal(err)}
    req.Header.Set("Content-Type","application/json")
    resp,err:=client.Do(req);if err!=nil{t.Fatal(err)};defer resp.Body.Close()
    data,err:=io.ReadAll(resp.Body);if err!=nil{t.Fatal(err)}
    if !strings.HasPrefix(resp.Header.Get("Content-Type"),"application/json"){t.Errorf("response is not JSON: %s",resp.Header.Get("Content-Type"))}
    if !json.Valid(data){t.Errorf("invalid response JSON: %s",data)}
    return resp.StatusCode,resp.Header,data
}
func TestPrivateHTTPLifecycle(t *testing.T){
    server:=httptest.NewServer(notes.Handler());defer server.Close()
    client:=&http.Client{Timeout:3*time.Second}
    status,_,data:=request(t,client,server.URL,"GET","/notes","")
    if status!=200||strings.TrimSpace(string(data))!="[]"{t.Fatalf("empty notes: %d %s",status,data)}
    status,header,data:=request(t,client,server.URL,"POST","/notes",`{"title":"  first note  "}`)
    var first notes.Note;if err:=json.Unmarshal(data,&first);err!=nil{t.Fatal(err)}
    if status!=201||first.Title!="first note"||first.ID<1||header.Get("Location")!=fmt.Sprintf("/notes/%d",first.ID){t.Fatalf("create: %d %s %v",status,data,header)}
    status,_,data=request(t,client,server.URL,"GET",header.Get("Location"),"")
    var fetched notes.Note;_=json.Unmarshal(data,&fetched)
    if status!=200||fetched!=first{t.Fatalf("read: %d %s",status,data)}
    for i:=0;i<10;i++{status,_,_=request(t,client,server.URL,"POST","/notes",fmt.Sprintf(`{"title":"note %d"}`,i));if status!=201{t.Fatal(status)}}
    status,_,data=request(t,client,server.URL,"GET","/notes","");var all []notes.Note;_=json.Unmarshal(data,&all)
    if status!=200||len(all)!=11{t.Fatalf("list: %d %s",status,data)}
    for i:=1;i<len(all);i++{if all[i-1].ID>=all[i].ID{t.Fatal("IDs must be distinct and list sorted ascending")}}
    status,_,_=request(t,client,server.URL,"GET","/health","");if status!=200{t.Fatal(status)}
}
func TestPrivateHTTPValidation(t *testing.T){
    server:=httptest.NewServer(notes.Handler());defer server.Close();client:=&http.Client{Timeout:3*time.Second}
    for _,body:=range []string{"", "{", "null", "[]", `{}`,`{"title":"  "}`,`{"title":1}`,`{"title":"ok","admin":true}`,`{"title":"ok"} {}`,`{"title":"`+strings.Repeat("a",81)+`"}`,`{"title":"`+strings.Repeat("x",5000)+`"}`} {
        status,_,data:=request(t,client,server.URL,"POST","/notes",body)
        if status!=400{t.Errorf("invalid body %.90q: %d %s",body,status,data)}
        var problem map[string]any;_=json.Unmarshal(data,&problem);if problem["error"]==nil{t.Errorf("missing JSON error: %s",data)}
    }
    status,_,data:=request(t,client,server.URL,"GET","/notes","");if status!=200||strings.TrimSpace(string(data))!="[]"{t.Fatalf("invalid requests changed state: %s",data)}
    body,_:=json.Marshal(map[string]string{"title":strings.Repeat("界",80)})
    status,_,_=request(t,client,server.URL,"POST","/notes",string(body));if status!=201{t.Fatal("title length is measured in Unicode characters")}
    for _,path:=range []string{"/missing","/notes/999","/notes/nope"}{status,_,_=request(t,client,server.URL,"GET",path,"");if status!=404{t.Errorf("%s: got %d",path,status)}}
    for _,tc:=range []struct{path,allow string}{{"/notes","GET, POST"},{"/health","GET"},{"/notes/1","GET"}}{status,h,_:=request(t,client,server.URL,"DELETE",tc.path,"");if status!=405||h.Get("Allow")!=tc.allow{t.Errorf("method contract: %d %v",status,h)}}
}
