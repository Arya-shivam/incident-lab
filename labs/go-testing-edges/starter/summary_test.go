package readings_test

import (
    "testing"
    readings "lab"
)

func TestSummarize(t *testing.T) {
    cases:=[]struct{name string; values []float64; want readings.Summary}{
        {"positive",[]float64{2,4,6},readings.Summary{Count:3,Min:2,Max:6,Mean:4}},
        {"fraction",[]float64{1,2},readings.Summary{Count:2,Min:1,Max:2,Mean:1.5}},
    }
    for _,tc:=range cases { t.Run(tc.name,func(t *testing.T){
        got,err:=readings.Summarize(tc.values)
        if err!=nil || got!=tc.want {t.Fatalf("got %+v,%v; want %+v,nil",got,err,tc.want)}
    }) }
}
