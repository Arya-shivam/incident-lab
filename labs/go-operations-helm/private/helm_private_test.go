package service_test

import (
    "context"
    "encoding/json"
    "fmt"
    "os"
    "os/exec"
    "path/filepath"
    "strings"
    "testing"
    "time"
)
func command(t *testing.T,args ...string)string{
    t.Helper();ctx,cancel:=context.WithTimeout(context.Background(),20*time.Second);defer cancel()
    out,err:=exec.CommandContext(ctx,"helm",args...).CombinedOutput()
    if err!=nil{t.Fatalf("helm %v: %v\n%s",args,err,out)};return string(out)
}
func object(t *testing.T,value any)map[string]any{t.Helper();m,ok:=value.(map[string]any);if !ok{t.Fatalf("expected object, got %#v",value)};return m}
func array(t *testing.T,value any)[]any{t.Helper();a,ok:=value.([]any);if !ok||len(a)==0{t.Fatalf("expected nonempty array, got %#v",value)};return a}
func field(t *testing.T,value any,path ...string)any{t.Helper();for _,key:=range path{value=object(t,value)[key]};return value}
func equal(t *testing.T,got,want any,label string){t.Helper();if got!=want{t.Errorf("%s: got %#v, want %#v",label,got,want)}}
func documents(t *testing.T,rendered string)map[string]map[string]any{
    t.Helper();objects:=make(map[string]map[string]any)
    // Reuse Helm's real YAML parser instead of adding another Go dependency.
    directory:=t.TempDir()
    if err:=os.MkdirAll(filepath.Join(directory,"templates"),0700);err!=nil{t.Fatal(err)}
    converter:=`{{- $items := list -}}
{{- range $part := splitList "\n---" (.Files.Get "rendered.yaml") -}}
{{- $doc := trimPrefix "---" $part | trim -}}
{{- if $doc -}}
{{- $obj := fromYaml $doc -}}
{{- if hasKey $obj "Error" -}}{{ fail (index $obj "Error") }}{{- end -}}
{{- $items = append $items $obj -}}
{{- end -}}
{{- end -}}
{{ dict "apiVersion" "v1" "kind" "List" "items" $items | toJson }}
`
    for name,content:=range map[string]string{
        "Chart.yaml":"apiVersion: v2\nname: manifest-reader\nversion: 0.1.0\n",
        "rendered.yaml":rendered,
        "templates/list.yaml":converter,
    }{if err:=os.WriteFile(filepath.Join(directory,name),[]byte(content),0600);err!=nil{t.Fatal(err)}}
    converted:=command(t,"template","reader",directory)
    lines:=make([]string,0)
    for _,line:=range strings.Split(converted,"\n"){
        trimmed:=strings.TrimSpace(line)
        if trimmed!="---"&&!strings.HasPrefix(trimmed,"#"){lines=append(lines,line)}
    }
    var list struct{Items []map[string]any `json:"items"`}
    if err:=json.Unmarshal([]byte(strings.Join(lines,"\n")),&list);err!=nil{t.Fatalf("decode parsed Helm manifests: %v\n%s",err,converted)}
    for _,value:=range list.Items{
        kind,ok:=value["kind"].(string);if !ok{t.Fatal("resource has no kind")};objects[kind]=value
    }
    return objects
}
func TestPrivateHelmPackageAndOverrides(t *testing.T){
    destination:=t.TempDir();command(t,"package","./chart","--destination",destination)
    archives,err:=filepath.Glob(filepath.Join(destination,"*.tgz"));if err!=nil||len(archives)!=1{t.Fatalf("packaged chart archive missing: %v %v",archives,err)}
    for _,tc:=range []struct{name string;port,replicas int;message,timeout,repo,tag,policy string}{
        {"default",3000,1,"Go service","5s","incident-lab-go-service","local","Never"},
        {"override",3210,2,"packaged custom greeting","2s","local/go-lesson","v2","IfNotPresent"},
    }{t.Run(tc.name,func(t *testing.T){
        args:=[]string{"template","lesson",archives[0]}
        if tc.name=="override"{args=append(args,"--set","service.port=3210","--set","replicaCount=2","--set-string","config.message="+tc.message,"--set-string","config.shutdownTimeout=2s","--set-string","image.repository="+tc.repo,"--set-string","image.tag="+tc.tag,"--set-string","image.pullPolicy="+tc.policy)}
        docs:=documents(t,command(t,args...))
        config,deploy,svc:=docs["ConfigMap"],docs["Deployment"],docs["Service"]
        if config==nil||deploy==nil||svc==nil{t.Fatalf("package must include ConfigMap, Deployment, Service: %v",docs)}
        equal(t,field(t,config,"data","HOST"),"0.0.0.0","HOST")
        equal(t,field(t,config,"data","PORT"),fmt.Sprint(tc.port),"ConfigMap PORT")
        equal(t,field(t,config,"data","MESSAGE"),tc.message,"ConfigMap MESSAGE")
        equal(t,field(t,config,"data","SHUTDOWN_TIMEOUT"),tc.timeout,"drain timeout")
        equal(t,field(t,deploy,"spec","replicas"),float64(tc.replicas),"replica count")
        pod:=field(t,deploy,"spec","template");container:=array(t,field(t,pod,"spec","containers"))[0]
        equal(t,field(t,container,"image"),tc.repo+":"+tc.tag,"image")
        equal(t,field(t,container,"imagePullPolicy"),tc.policy,"pull policy")
        env:=array(t,field(t,container,"envFrom"))[0]
        equal(t,field(t,env,"configMapRef","name"),field(t,config,"metadata","name"),"ConfigMap reference")
        port:=array(t,field(t,container,"ports"))[0]
        equal(t,field(t,port,"name"),"http","named container port")
        equal(t,field(t,port,"containerPort"),float64(tc.port),"listener container port")
        servicePort:=array(t,field(t,svc,"spec","ports"))[0]
        equal(t,field(t,servicePort,"port"),float64(tc.port),"Service port")
        target:=field(t,servicePort,"targetPort");if target!="http"&&target!=float64(tc.port){t.Errorf("Service targetPort does not resolve to listener: %v",target)}
        for _,probe:=range []string{"readinessProbe","livenessProbe"}{equal(t,field(t,container,probe,"httpGet","path"),"/health",probe+" path");equal(t,field(t,container,probe,"httpGet","port"),"http",probe+" port")}
        labels:=object(t,field(t,pod,"metadata","labels"))
        for key,value:=range object(t,field(t,svc,"spec","selector")){equal(t,labels[key],value,"Service selector "+key)}
        for key,value:=range object(t,field(t,deploy,"spec","selector","matchLabels")){equal(t,labels[key],value,"Deployment selector "+key)}
        grace,ok:=field(t,pod,"spec","terminationGracePeriodSeconds").(float64);if !ok||grace<=30{t.Error("termination grace must exceed maximum drain timeout")}
        equal(t,field(t,pod,"spec","securityContext","runAsNonRoot"),true,"non-root pod")
        if field(t,container,"resources","requests","memory")==nil||field(t,container,"resources","limits","memory")==nil{t.Error("retain modest resource budgets")}
        checksum,ok:=field(t,pod,"metadata","annotations","checksum/config").(string);if !ok||len(checksum)!=64{t.Error("ConfigMap checksum rollout annotation missing")}
    })}
}
