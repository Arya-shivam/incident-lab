package main

import (
    "context"
    "fmt"
    batch "lab"
)
func main(){
    result,err:=batch.Run(context.Background(),[]int{1,2,3,4},2,func(ctx context.Context,n int)(int,error){return n*n,nil})
    fmt.Println("squares:",result,"error:",err)
}
