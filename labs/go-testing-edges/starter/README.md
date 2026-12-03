# Tests and edge cases

A Go test lives in a file ending _test.go and accepts *testing.T. A table of inputs and expected outputs avoids repeated setup; t.Run gives each row an identifiable subtest. Package readings_test tests only exported behavior, just as a consumer would.

A slice refers to a backing array: sorting or overwriting it can change the caller's data. float64 preserves fractions but includes NaN and infinities. NaN is not equal to itself; math.IsNaN and math.IsInf are explicit checks.

## Contract

Summarize returns Summary{Count, Min, Max, Mean} for finite inputs with magnitude at most 1e9 and at most 100000 readings. Mean is the arithmetic mean, without truncation. Negative readings and zero are ordinary values. Do not mutate the input slice.

Nil and empty slices return a zero Summary and ErrNoReadings. Any NaN or positive/negative infinity returns a zero Summary and ErrNonFinite. Use errors.Is to test errors. Floating-point sums outside this documented input range are not part of this exercise.

## Tasks

1. Run GOTOOLCHAIN=local GOFLAGS=-mod=mod go test -v ./... and read the public failure messages.
2. Add subtests for all-negative readings, one value, zero, empty input, and non-finite input before fixing each behavior.
3. Initialize extrema from data, preserve fractional means, and validate every element.
4. Assert the caller's slice is unchanged; do not merely test the returned number.
5. Run your tests, then Check. Private checks add behavioral cases; they do not inspect how you wrote tests.

This exercise is terminal-only. No HTTP preview is expected. Helpful: https://go.dev/doc/tutorial/add-a-test
