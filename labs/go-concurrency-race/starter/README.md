# Concurrency and the race detector

A goroutine can finish in any order. sync.WaitGroup joins goroutines but does NOT protect shared slices, maps, or error variables. A channel can dispatch work; a mutex or sync.Once protects shared ownership. Distinct elements in a preallocated slice can be written by separate workers without changing the shared slice header.

## Contract

Run(ctx, jobs, workers, work) returns one output per input in INPUT order, with at most workers callbacks active at once. Each job is processed exactly once on success. Inputs are not mutated. The callback is non-nil and must honor its context; Run cannot forcibly stop an uncooperative callback.

- workers <= 0: nil results and ErrInvalidWorkers, before other checks.
- A pre-cancelled context must call no callbacks and return nil, ctx.Err(). Empty input succeeds with an empty result if the context is live.
- First callback error: cancel sibling callbacks, join all started workers, and return nil results with that original error (errors.Is must work). Partial results are not successful output.
- Parent cancellation must reach callbacks and return a context error with nil results after all workers exit.
- Do not launch one goroutine per job and hide concurrency behind a semaphore. Create a bounded worker pool; jobs may be much larger than the pool.
- No data races, including concurrent calls to Run on separate inputs.

## Tasks

1. Run GOTOOLCHAIN=local go run ./cmd/demo several times. Does completion order match the input contract?
2. Add tests before fixing: force the first job to wait for the second using a channel, not a sleep.
3. Use a job channel carrying input indices, a fixed number of workers, and a preallocated output slice.
4. Add a derived context, cancel on first error, and wait for every worker. Consider who closes the dispatch channel and who owns the first error.
5. Run GOTOOLCHAIN=local GOFLAGS=-mod=mod go test -race -count=1 ./..., then Check and Submit. The grader always enables -race. Safety deadlines only detect hangs; assertions use channels, results, and active-worker counters, not elapsed-time speed guesses.

Terminal-only exercise; there is no preview. The runtime includes the C toolchain required by -race. Resource limits are intentionally modest: bound concurrency rather than spawning unbounded goroutines.
