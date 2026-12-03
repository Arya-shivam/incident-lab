package shipping

import "errors"

var ErrInvalidWeight = errors.New("weight must be between 1 and 100000 grams")
var ErrUnsupportedRegion = errors.New("unsupported region")

// Quote returns a price in cents. See README.md for the public contract.
func Quote(grams int, region string) (int, error) {
    if grams < 0 { return 0, ErrInvalidWeight }
    kilograms := grams / 1000
    if region == "international" { return 1200 + kilograms*400, nil }
    return 500 + kilograms*125, nil
}
