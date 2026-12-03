package ledger_test

import (
    "context"
    "crypto/rand"
    "encoding/hex"
    "errors"
    "os"
    "testing"
    "time"
    ledger "lab"
    "github.com/jackc/pgx/v5"
)
func database(t *testing.T)(context.Context,ledger.Store){
    t.Helper()
    ctx,cancel:=context.WithTimeout(context.Background(),35*time.Second);t.Cleanup(cancel)
    url:=os.Getenv("DATABASE_URL");if url==""{t.Fatal("DATABASE_URL is required: these are real PostgreSQL integration tests")}
    admin,err:=pgx.Connect(ctx,url);if err!=nil{t.Fatal(err)}
    suffix:=make([]byte,8);if _,err=rand.Read(suffix);err!=nil{t.Fatal(err)}
    schema:="lesson_"+hex.EncodeToString(suffix);quoted:=pgx.Identifier{schema}.Sanitize()
    if _,err=admin.Exec(ctx,"CREATE SCHEMA "+quoted);err!=nil{t.Fatal(err)}
    t.Cleanup(func(){cleanup,stop:=context.WithTimeout(context.Background(),5*time.Second);defer stop();_,_=admin.Exec(cleanup,"DROP SCHEMA "+quoted+" CASCADE");_=admin.Close(cleanup)})
    conn,err:=pgx.Connect(ctx,url);if err!=nil{t.Fatal(err)}
    t.Cleanup(func(){_=conn.Close(context.Background())})
    if _,err=conn.Exec(ctx,"SET search_path TO "+quoted);err!=nil{t.Fatal(err)}
    store:=ledger.Store{DB:conn};if err=store.Init(ctx);err!=nil{t.Fatal(err)}
    if err=store.Init(ctx);err!=nil{t.Fatalf("schema initialization must be idempotent: %v",err)}
    _,err=conn.Exec(ctx,"INSERT INTO accounts(id,balance) VALUES(1,1000),(2,100)");if err!=nil{t.Fatal(err)}
    return ctx,store
}
func balances(t *testing.T,ctx context.Context,s ledger.Store,a,b int64){
    t.Helper();var first,second int64
    if err:=s.DB.QueryRow(ctx,"SELECT balance FROM accounts WHERE id=1").Scan(&first);err!=nil{t.Fatal(err)}
    if err:=s.DB.QueryRow(ctx,"SELECT balance FROM accounts WHERE id=2").Scan(&second);err!=nil{t.Fatal(err)}
    if first!=a||second!=b{t.Fatalf("balances=(%d,%d), want (%d,%d)",first,second,a,b)}
}
func TestPrivateTransferCommit(t *testing.T){
    ctx,s:=database(t)
    if err:=s.Transfer(ctx,1,2,250);err!=nil{t.Fatal(err)};balances(t,ctx,s,750,350)
    if err:=s.Transfer(ctx,1,2,750);err!=nil{t.Fatal(err)};balances(t,ctx,s,0,1100)
}
func TestPrivateTransferRejectedInputs(t *testing.T){
    ctx,s:=database(t)
    for _,tc:=range []struct{from,to,amount int64;want error}{
        {1,2,0,ledger.ErrInvalidTransfer},{1,2,-1,ledger.ErrInvalidTransfer},{1,1,10,ledger.ErrInvalidTransfer},
        {1,2,1001,ledger.ErrInsufficientFunds},{99,2,10,ledger.ErrAccountNotFound},{1,99,10,ledger.ErrAccountNotFound},
    }{err:=s.Transfer(ctx,tc.from,tc.to,tc.amount);if !errors.Is(err,tc.want){t.Errorf("transfer(%d,%d,%d): got %v, want %v",tc.from,tc.to,tc.amount,err,tc.want)};balances(t,ctx,s,1000,100)}
}
func TestPrivateTransferRollsBackDatabaseFailure(t *testing.T){
    ctx,s:=database(t)
    _,err:=s.DB.Exec(ctx,`CREATE FUNCTION reject_credit() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.id=2 AND NEW.balance>OLD.balance THEN RAISE EXCEPTION 'credit rejected'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER reject_credit BEFORE UPDATE ON accounts FOR EACH ROW EXECUTE FUNCTION reject_credit();`)
    if err!=nil{t.Fatal(err)}
    if err=s.Transfer(ctx,1,2,400);err==nil{t.Fatal("database rejected credit, Transfer must return an error")}
    balances(t,ctx,s,1000,100)
    if _,err=s.DB.Exec(ctx,"DROP TRIGGER reject_credit ON accounts");err!=nil{t.Fatal(err)}
    if err=s.Transfer(ctx,1,2,100);err!=nil{t.Fatalf("connection must remain usable after rollback: %v",err)}
    balances(t,ctx,s,900,200)
}
func TestPrivateTransferCancelledContext(t *testing.T){
    ctx,s:=database(t)
    var path string;if err:=s.DB.QueryRow(ctx,"SHOW search_path").Scan(&path);err!=nil{t.Fatal(err)}
    cancelled,cancel:=context.WithCancel(ctx);cancel()
    if err:=s.Transfer(cancelled,1,2,50);err==nil{t.Fatal("cancelled transfer succeeded")}
    // pgx may close a connection after cancellation. Inspect durable state through a fresh connection.
    config:=s.DB.Config();fresh,err:=pgx.ConnectConfig(ctx,config);if err!=nil{t.Fatal(err)};defer fresh.Close(context.Background())
    if _,err=fresh.Exec(ctx,"SET search_path TO "+path);err!=nil{t.Fatal(err)}
    balances(t,ctx,ledger.Store{DB:fresh},1000,100)
}
