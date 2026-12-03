package shipping_test

import (
    "errors"
    "testing"
    shipping "lab"
)

func TestPrivateQuotes(t *testing.T) {
    for _, tc := range []struct{ grams int; region string; cents int }{
        {1,"domestic",625},{999,"domestic",625},{1000,"domestic",625},
        {1001,"domestic",750},{100000,"domestic",13000},
        {1,"international",1600},{2001,"international",2400},{100000,"international",41200},
    } {
        got,err:=shipping.Quote(tc.grams,tc.region)
        if err!=nil || got!=tc.cents { t.Errorf("Quote(%d,%q)=(%d,%v), want %d,nil",tc.grams,tc.region,got,err,tc.cents) }
    }
}
func TestPrivateQuoteErrors(t *testing.T) {
    for _, grams:=range []int{-1,0,100001,int(^uint(0)>>1)} {
        got,err:=shipping.Quote(grams,"domestic")
        if got!=0 || !errors.Is(err,shipping.ErrInvalidWeight) {t.Errorf("invalid weight %d: got %d,%v",grams,got,err)}
    }
    for _,region:=range []string{"","Domestic","moon"} {
        got,err:=shipping.Quote(1000,region)
        if got!=0 || !errors.Is(err,shipping.ErrUnsupportedRegion) {t.Errorf("region %q: got %d,%v",region,got,err)}
    }
    _,err:=shipping.Quote(0,"moon")
    if !errors.Is(err,shipping.ErrInvalidWeight) {t.Fatal("weight validation must happen first")}
}
