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
    result:=Summary{Count:len(values),Min:values[0],Max:values[0]}
    sum:=0.0
    for _,v:=range values {
        if math.IsNaN(v)||math.IsInf(v,0) {return Summary{},ErrNonFinite}
        if v<result.Min {result.Min=v}
        if v>result.Max {result.Max=v}
        sum+=v
    }
    result.Mean=sum/float64(len(values))
    return result,nil
}
