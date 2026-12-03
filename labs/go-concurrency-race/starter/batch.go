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
    result:=make([]int,0,len(jobs))
    var first error
    var wg sync.WaitGroup
    for _,value:=range jobs{
        wg.Add(1)
        go func(value int){
            defer wg.Done()
            answer,err:=work(ctx,value)
            if err!=nil{first=err;return}
            result=append(result,answer)
        }(value)
    }
    wg.Wait()
    return result,first
}
