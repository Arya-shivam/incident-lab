package batch

import (
    "context"
    "errors"
    "sync"
)

var ErrInvalidWorkers=errors.New("workers must be positive")

// Run maps work over jobs; see README.md for ordering and cancellation semantics.
func Run(ctx context.Context,jobs []int,workers int,work func(context.Context,int)(int,error))([]int,error){
    if workers<1{return nil,ErrInvalidWorkers}
    if err:=ctx.Err();err!=nil{return nil,err}
    result:=make([]int,len(jobs))
    if len(jobs)==0{return result,nil}
    if workers>len(jobs){workers=len(jobs)}
    child,cancel:=context.WithCancel(ctx);defer cancel()
    type task struct{index,value int}
    queue:=make(chan task)
    var wg sync.WaitGroup
    var once sync.Once
    var first error
    for n:=0;n<workers;n++{
        wg.Add(1)
        go func(){
            defer wg.Done()
            for item:=range queue{
                if child.Err()!=nil{return}
                answer,err:=work(child,item.value)
                if err!=nil{once.Do(func(){first=err;cancel()});return}
                result[item.index]=answer
            }
        }()
    }
 dispatch:
    for index,value:=range jobs{
        select{case <-child.Done():break dispatch;case queue<-task{index,value}:}
    }
    close(queue);wg.Wait()
    if first!=nil{return nil,first}
    if err:=ctx.Err();err!=nil{return nil,err}
    return result,nil
}
