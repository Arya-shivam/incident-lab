# PostgreSQL transactions with pgx

Go passes context.Context into blocking operations so callers can cancel work. pgx/v5 sends real SQL to PostgreSQL. A transaction is one unit of commit: every statement must use the tx, not the original connection. A deferred Rollback safely handles early returns and is harmless after Commit.

## Contract

Store{DB:*pgx.Conn}.Init(ctx) creates accounts(id BIGINT PRIMARY KEY, balance BIGINT NOT NULL CHECK(balance >= 0)) idempotently in the current schema. Transfer(ctx, from, to, amount) moves integer cents between existing accounts.

- Reject amount <= 0 or equal account IDs first with ErrInvalidTransfer.
- Missing source or destination: ErrAccountNotFound. Source balance below amount: ErrInsufficientFunds. Errors must work with errors.Is.
- Successful transfer debits and credits exactly once and commits. Every error, including SQL failure on credit or cancellation, leaves both balances unchanged.
- Propagate database errors. Use the supplied context. Do not create missing accounts or suppress failed statements.
- A Store uses one pgx.Conn and is not concurrently callable. The HTTP example serializes requests. Concurrent transaction deadlock/retry policy is outside this lesson.

## Tasks

1. The server initializes schema and seeds account 1 with 10000 cents and account 2 with 2500 only if missing. GET /accounts shows balances; POST /transfers accepts {"from":1,"to":2,"amount":100}. GET /health checks the real database.
2. Run curl -s http://localhost:3000/accounts. POST to a missing destination (to:999), then query again: does money disappear even though the request failed?
3. Use Begin, deferred Rollback, SELECT ... FOR UPDATE, tx.Exec, RowsAffected, and Commit. Explain why mixing conn.Exec and tx.Exec breaks atomicity.
4. Add integration tests for successful transfer, insufficient funds, missing destination, and rollback after an actual SQL exception.
5. Run GOTOOLCHAIN=local GOFLAGS=-mod=mod go test ./..., then Check and Submit. DATABASE_URL points at your disposable real PostgreSQL. The pinned dependency github.com/jackc/pgx/v5 v5.7.5 is cached; GOFLAGS=-mod=mod can generate go.sum.

Private checks create/drop unique schemas and use a real PostgreSQL trigger to reject credit after debit. They never substitute a fake driver or overwrite the live schema. Your visible starter initially has no tests: add tests in *_test.go. Avoid logging database credentials.
