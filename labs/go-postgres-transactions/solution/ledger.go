package ledger

import (
    "context"
    "errors"
    "github.com/jackc/pgx/v5"
)

var ErrInvalidTransfer=errors.New("amount must be positive and accounts distinct")
var ErrInsufficientFunds=errors.New("insufficient funds")
var ErrAccountNotFound=errors.New("account not found")

// Store owns no connection lifetime. Its pgx connection must not be used concurrently.
type Store struct { DB *pgx.Conn }
func (s Store) Init(ctx context.Context) error {
    _,err:=s.DB.Exec(ctx,`CREATE TABLE IF NOT EXISTS accounts (
        id BIGINT PRIMARY KEY,
        balance BIGINT NOT NULL CHECK (balance >= 0)
    )`)
    return err
}

func (s Store) Transfer(ctx context.Context,from,to,amount int64) error {
    if amount<=0||from==to{return ErrInvalidTransfer}
    tx,err:=s.DB.Begin(ctx);if err!=nil{return err}
    defer tx.Rollback(context.Background())
    var balance int64
    err=tx.QueryRow(ctx,"SELECT balance FROM accounts WHERE id=$1 FOR UPDATE",from).Scan(&balance)
    if errors.Is(err,pgx.ErrNoRows){return ErrAccountNotFound};if err!=nil{return err}
    if balance<amount{return ErrInsufficientFunds}
    if _,err=tx.Exec(ctx,"UPDATE accounts SET balance=balance-$1 WHERE id=$2",amount,from);err!=nil{return err}
    result,err:=tx.Exec(ctx,"UPDATE accounts SET balance=balance+$1 WHERE id=$2",amount,to)
    if err!=nil{return err};if result.RowsAffected()!=1{return ErrAccountNotFound}
    return tx.Commit(ctx)
}