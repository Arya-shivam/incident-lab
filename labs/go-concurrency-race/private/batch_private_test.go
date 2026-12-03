package batch_test

import (
    "context"
    "errors"
    "reflect"
    "sync/atomic"
    "testing"
    "time"
    batch "lab"
)
type outcome struct{values []int;err error}
func receive(t *testing.T,ch <-chan outcome)outcome{
    t.Helper();select{case out:=<-ch:return out;case <-time.After(5*time.Second):t.Fatal("Run did not join its workers before the safety deadline");return outcome{}}
}
func TestPrivatePreservesInputOrder(t *testing.T){
    ctx,cancel:=context.WithTimeout(context.Background(),5*time.Second);defer cancel()
    secondDone:=make(chan struct{});done:=make(chan outcome,1)
    go func(){values,err:=batch.Run(ctx,[]int{0,1,2,3},2,func(ctx context.Context,n int)(int,error){
        if n==0{select{case <-secondDone:case <-ctx.Done():return 0,ctx.Err()}}
        if n==1{close(secondDone)}
        return n*10,nil
    });done<-outcome{values,err}}()
    got:=receive(t,done)
    if got.err!=nil||!reflect.DeepEqual(got.values,[]int{0,10,20,30}){t.Fatalf("got %v,%v; output must follow input, not completion order",got.values,got.err)}
}
func TestPrivateBoundsWorkersAndReturnsEveryResult(t *testing.T){
    ctx,cancel:=context.WithTimeout(context.Background(),5*time.Second);defer cancel()
    gate:=make(chan struct{});entered:=make(chan struct{},128)
    var active,maxActive,calls atomic.Int32
    jobs:=make([]int,128);for i:=range jobs{jobs[i]=i}
    done:=make(chan outcome,1)
    go func(){values,err:=batch.Run(ctx,jobs,2,func(ctx context.Context,n int)(int,error){
        current:=active.Add(1);defer active.Add(-1);calls.Add(1)
        for old:=maxActive.Load();current>old;old=maxActive.Load(){if maxActive.CompareAndSwap(old,current){break}}
        entered<-struct{}{}
        select{case <-gate:return n+7,nil;case <-ctx.Done():return 0,ctx.Err()}
    });done<-outcome{values,err}}()
    for i:=0;i<2;i++{select{case <-entered:case <-ctx.Done():close(gate);t.Fatal("two workers never entered")}}
    close(gate);got:=receive(t,done)
    if got.err!=nil{t.Fatal(got.err)}
    if maxActive.Load()>2||active.Load()!=0||calls.Load()!=128{t.Fatalf("max=%d active=%d calls=%d",maxActive.Load(),active.Load(),calls.Load())}
    if len(got.values)!=len(jobs){t.Fatalf("lost results: %d",len(got.values))}
    for i,v:=range got.values{if v!=i+7{t.Fatalf("result[%d]=%d",i,v)}}
}
func TestPrivateErrorCancelsAndJoins(t *testing.T){
    ctx,cancel:=context.WithTimeout(context.Background(),5*time.Second);defer cancel()
    expected:=errors.New("work failed")
    firstEntered:=make(chan struct{});firstExited:=make(chan struct{});done:=make(chan outcome,1)
    go func(){values,err:=batch.Run(ctx,[]int{0,1},2,func(ctx context.Context,n int)(int,error){
        if n==0{close(firstEntered);defer close(firstExited);<-ctx.Done();return 0,ctx.Err()}
        <-firstEntered;return 0,expected
    });done<-outcome{values,err}}()
    got:=receive(t,done)
    if !errors.Is(got.err,expected)||got.values!=nil{t.Fatalf("got %v,%v; want nil, original work error",got.values,got.err)}
    select{case <-firstExited:default:t.Fatal("Run returned before the other worker exited")}
}
func TestPrivateParentCancellation(t *testing.T){
    ctx,cancel:=context.WithCancel(context.Background());defer cancel()
    entered:=make(chan struct{},2);var active atomic.Int32;done:=make(chan outcome,1)
    go func(){values,err:=batch.Run(ctx,[]int{1,2,3,4},2,func(ctx context.Context,n int)(int,error){
        active.Add(1);defer active.Add(-1);entered<-struct{}{};<-ctx.Done();return 0,ctx.Err()
    });done<-outcome{values,err}}()
    for i:=0;i<2;i++{select{case <-entered:case <-time.After(5*time.Second):t.Fatal("workers never started")}}
    cancel();got:=receive(t,done)
    if !errors.Is(got.err,context.Canceled)||got.values!=nil||active.Load()!=0{t.Fatalf("cancellation: %v,%v active=%d",got.values,got.err,active.Load())}
}
func TestPrivateBoundaryInputs(t *testing.T){
    work:=func(context.Context,int)(int,error){t.Fatal("work must not be called");return 0,nil}
    for _,workers:=range []int{0,-3}{v,err:=batch.Run(context.Background(),[]int{1},workers,work);if v!=nil||!errors.Is(err,batch.ErrInvalidWorkers){t.Errorf("invalid workers: %v,%v",v,err)}}
    values,err:=batch.Run(context.Background(),nil,2,work);if err!=nil||len(values)!=0{t.Fatalf("empty: %v,%v",values,err)}
    ctx,cancel:=context.WithCancel(context.Background());cancel()
    v,err:=batch.Run(ctx,[]int{1},2,work);if v!=nil||!errors.Is(err,context.Canceled){t.Fatalf("pre-cancelled: %v,%v",v,err)}
}
