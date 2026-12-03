package main

import (
    "fmt"
    "lab"
)

func main() {
    for _, grams := range []int{1, 1000, 1001, 0} {
        cents, err := shipping.Quote(grams, "domestic")
        fmt.Printf("%d grams: cents=%d error=%v\n", grams, cents, err)
    }
}
