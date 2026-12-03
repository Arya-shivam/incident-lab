package shipping

import "errors"

var ErrInvalidWeight = errors.New("weight must be between 1 and 100000 grams")
var ErrUnsupportedRegion = errors.New("unsupported region")

func Quote(grams int, region string) (int, error) {
    if grams < 1 || grams > 100000 { return 0, ErrInvalidWeight }
    kilograms := (grams + 999) / 1000
    switch region {
    case "domestic": return 500 + kilograms*125, nil
    case "international": return 1200 + kilograms*400, nil
    default: return 0, ErrUnsupportedRegion
    }
}
