package readings

import (
    "errors"
    "math"
)

var ErrNoReadings = errors.New("no readings")
var ErrNonFinite = errors.New("readings must be finite")
type Summary struct { Count int; Min, Max, Mean float64 }

func Summarize(values []float64) (Summary,error) {
    if len(values)==0 { return Summary{},ErrNoReadings }
    result:=Summary{Count:len(values)}
    sum:=0.0
    for _,v:=range values {
        if math.IsNaN(v) { return Summary{},ErrNonFinite }
        if v<result.Min {result.Min=v}
        if v>result.Max {result.Max=v}
        sum+=v
    }
    result.Mean=math.Trunc(sum/float64(len(values)))
    return result,nil
}
