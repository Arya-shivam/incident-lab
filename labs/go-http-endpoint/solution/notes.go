package notes

import (
    "encoding/json"
    "io"
    "net/http"
    "sort"
    "strconv"
    "strings"
    "sync"
    "unicode/utf8"
)

type Note struct { ID int `json:"id"`; Title string `json:"title"` }
type store struct { mu sync.Mutex; next int; notes map[int]Note }

func jsonResponse(w http.ResponseWriter,status int,value any) {
    w.Header().Set("Content-Type","application/json")
    w.WriteHeader(status)
    _=json.NewEncoder(w).Encode(value)
}
func fail(w http.ResponseWriter,status int,message string) {jsonResponse(w,status,map[string]string{"error":message})}
func allow(w http.ResponseWriter,methods string) {w.Header().Set("Allow",methods);fail(w,405,"method not allowed")}

// Handler creates an independent in-memory store shared by its requests.
func Handler() http.Handler {
    s:=&store{next:1,notes:make(map[int]Note)}
    return http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){
        if r.URL.Path=="/health" {
            if r.Method!="GET" {allow(w,"GET");return}
            jsonResponse(w,200,map[string]bool{"ok":true});return
        }
        if r.URL.Path=="/notes" {
            switch r.Method {
            case "GET":
                s.mu.Lock()
                list:=make([]Note,0,len(s.notes))
                for _,n:=range s.notes {list=append(list,n)}
                s.mu.Unlock()
                sort.Slice(list,func(i,j int)bool{return list[i].ID<list[j].ID})
                jsonResponse(w,200,list)
            case "POST":
                var input struct {Title string `json:"title"`}
                decoder:=json.NewDecoder(http.MaxBytesReader(w,r.Body,4096))
                decoder.DisallowUnknownFields()
                if err:=decoder.Decode(&input);err!=nil {fail(w,400,"invalid JSON");return}
                if err:=decoder.Decode(new(any));err!=io.EOF {fail(w,400,"expected exactly one JSON object");return}
                input.Title=strings.TrimSpace(input.Title)
                if n:=utf8.RuneCountInString(input.Title);n<1||n>80 {fail(w,400,"title must contain 1 to 80 characters");return}
                s.mu.Lock()
                note:=Note{ID:s.next,Title:input.Title};s.next++;s.notes[note.ID]=note
                s.mu.Unlock()
                w.Header().Set("Location","/notes/"+strconv.Itoa(note.ID))
                jsonResponse(w,201,note)
            default:allow(w,"GET, POST")
            }
            return
        }
        if strings.HasPrefix(r.URL.Path,"/notes/") {
            if r.Method!="GET" {allow(w,"GET");return}
            id,err:=strconv.Atoi(strings.TrimPrefix(r.URL.Path,"/notes/"))
            if err!=nil || id<1 {fail(w,404,"note not found");return}
            s.mu.Lock();note,ok:=s.notes[id];s.mu.Unlock()
            if !ok {fail(w,404,"note not found");return}
            jsonResponse(w,200,note);return
        }
        fail(w,404,"route not found")
    })
}
