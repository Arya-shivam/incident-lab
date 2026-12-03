import {randomBytes,randomUUID} from 'node:crypto';
import {db,migrate} from './db.js';
import {emailSchema,passwordHash} from './auth.js';

async function main(){
 const args=process.argv.slice(2);
 const firstBoot=args.length===1 && args[0]==='--first-boot';
 const [emailArg,claim,...extra]=args;
 if(!firstBoot && (!emailArg || (claim!==undefined && claim!=='--claim-legacy') || extra.length))throw new Error('Usage: npm run account:create -- learner@example.com [--claim-legacy]');
 const email=emailSchema.parse(firstBoot?'learner@example.com':emailArg);
 // The launcher waits for the app to run its migrations before bootstrapping.
 if(!firstBoot)await migrate();
 const client=await db.connect();
 let claimed:number|undefined,password:string;
 try{
  await client.query('BEGIN');
  if(firstBoot){
   // Serialize first-boot checks with each other and with other user inserts.
   await client.query('LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE');
   if((await client.query('SELECT 1 FROM users LIMIT 1')).rowCount){
    await client.query('COMMIT');
    console.log('Learner accounts already exist; sign in with your existing credentials.');
    return;
   }
  }
  const id=randomUUID();
  password=randomBytes(24).toString('base64url');
  const hash=await passwordHash(password);
  const account=await client.query('INSERT INTO users(id,email,password_hash) VALUES($1,$2,$3) ON CONFLICT (email) DO NOTHING',[id,email,hash]);
  if(!account.rowCount)throw new Error('This account already exists.');
  if(claim==='--claim-legacy'){
   claimed=(await client.query('UPDATE attempts SET user_id=$1 WHERE user_id IS NULL',[id])).rowCount ?? 0;
  }
  await client.query('COMMIT');
 }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
 if(claimed!==undefined)console.log(`Claimed ${claimed} legacy attempt(s).`);
 if(firstBoot)console.log('Created the local learner account. Save the password; it will not be shown again.');
 console.log(`Email: ${email}\nPassword: ${password}`);
}

try{await main();}catch(error){console.error(error instanceof Error?error.message:String(error));process.exitCode=1;}finally{await db.end();}
