package readings_test

import (
    "errors"
    "math"
    "reflect"
    "testing"
    readings "lab"
)

func TestPrivateSummaryEdges(t *testing.T) {
    cases:=[]struct{values []float64; want readings.Summary}{
        {[]float64{-9,-3,-6},readings.Summary{3,-9,-3,-6}},
        {[]float64{7.25},readings.Summary{1,7.25,7.25,7.25}},
        {[]float64{0,0},readings.Summary{2,0,0,0}},
        {[]float64{4,-2,1.75},readings.Summary{3,-2,4,1.25}},
    }
    for _,tc:=range cases {
        before:=append([]float64(nil),tc.values...)
        got,err:=readings.Summarize(tc.values)
        if err!=nil || got!=tc.want {t.Errorf("%v: got %+v,%v, want %+v",tc.values,got,err,tc.want)}
        if !reflect.DeepEqual(before,tc.values) {t.Error("Summarize mutated its input")}
    }
}
func TestPrivateSummaryErrors(t *testing.T) {
    for _,values:=range [][]float64{nil,{}} {
        got,err:=readings.Summarize(values)
        if got!=(readings.Summary{})||!errors.Is(err,readings.ErrNoReadings) {t.Errorf("empty: got %+v,%v",got,err)}
    }
    for _,v:=range []float64{math.NaN(),math.Inf(1),math.Inf(-1)} {
        got,err:=readings.Summarize([]float64{1,v,2})
        if got!=(readings.Summary{})||!errors.Is(err,readings.ErrNonFinite) {t.Errorf("non-finite %v: got %+v,%v",v,got,err)}
    }
}
