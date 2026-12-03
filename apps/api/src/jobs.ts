import {Queue,Worker} from 'bullmq';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {config} from './config.js';
import {db,getAttempt,updateAttempt} from './db.js';
import {getLab,starterFiles} from './labs.js';
import {provision,retireLegacyWorkspaces,stopEnvironment,removeEnvironment,runGrader,environmentState} from './runner.js';

const redis=new URL(config.redisUrl);
export const connection={host:redis.hostname,port:Number(redis.port || 6379),username:redis.username || undefined,password:redis.password || undefined,db:Number(redis.pathname.slice(1)||0),maxRetriesPerRequest:null};
export const queue=new Queue('incident-lab-workflows',{connection});
export const jobSchema=z.object({op:z.enum(['start','resume','stop','reset','grade']),attemptId:z.string().uuid(),resultId:z.string().uuid().optional()});
export type Workflow=z.infer<typeof jobSchema>;
const snapshots=z.record(z.string());
let worker:Worker|undefined;
let interval:NodeJS.Timeout|undefined;
let dispatching=false;
export async function dispatchOutbox(){
 if(dispatching)return;dispatching=true;
 const client=await db.connect();
 try{
  await client.query('BEGIN');
  const pending=await client.query('SELECT id,payload FROM outbox WHERE dispatched_at IS NULL ORDER BY created_at LIMIT 20 FOR UPDATE SKIP LOCKED');
  for(const row of pending.rows){const payload=jobSchema.parse(row.payload);await queue.add(payload.op,payload,{jobId:row.id,attempts:3,backoff:{type:'exponential',delay:1000},removeOnComplete:{count:1000},removeOnFail:{count:1000}});await client.query('UPDATE outbox SET dispatched_at=now() WHERE id=$1',[row.id]);}
  await client.query('COMMIT');
 }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();dispatching=false;}
}
export async function startWorkflows(){
 // Include stopped and legacy ownerless attempts, but never touch workspaces
 // belonging to a different platform database on the same Docker daemon.
 const legacy=await db.query<{id:string}>("SELECT id FROM attempts WHERE preview_url IS DISTINCT FROM '/api/attempts/' || id || '/preview'");
 const retired=await retireLegacyWorkspaces(new Set(legacy.rows.map(row=>row.id)));
 if(retired.length)await db.query("UPDATE attempts SET status='stopped',preview_url=NULL,updated_at=now() WHERE id=ANY($1::uuid[]) AND status='running'",[retired]);
 // Reconcile before starting the worker so a pending resume cannot race it.
 const running=await db.query("SELECT id,lab_id,language FROM attempts WHERE status='running'");
 for(const row of running.rows){const state=await environmentState(row.id,getLab(row.lab_id,row.language));if(state!=='running')await updateAttempt(row.id,state==='missing'?'failed':'stopped',state==='missing'?'The runtime or disposable cluster is missing. Resume to recover saved work, or Reset to restore the starter.':null);}
 await queue.setGlobalConcurrency(1);
 worker=new Worker('incident-lab-workflows',async job=>{
  const payload=jobSchema.parse(job.data);
  const attempt=await getAttempt(payload.attemptId),lab=getLab(attempt.labId,attempt.language);
  try{
   if(payload.op==='grade'){
    if(!payload.resultId)throw new Error('Grading result is missing');
    const record=await db.query('SELECT r.status,r.kind,s.files FROM results r JOIN snapshots s ON r.snapshot_id=s.id WHERE r.id=$1',[payload.resultId]);
    if(!record.rows[0])throw new Error('Submission snapshot is missing');
    if(['passed','failed','unavailable'].includes(record.rows[0].status))return;
    await db.query("UPDATE results SET status='running',output=$2 WHERE id=$1",[payload.resultId,lab.runtime==='kubernetes'&&record.rows[0].kind==='check'?'Checking the current live Kubernetes cluster…':'Starting an isolated snapshot grading environment…']);
    const files=snapshots.parse(record.rows[0].files);
    if(lab.runtime==='kubernetes'&&record.rows[0].kind==='check'){
     if(attempt.status!=='running')throw new Error('Resume the Kubernetes lab before checking its live cluster.');
     const result=await runGrader(attempt.id,lab,files);
     await db.query('UPDATE results SET status=$2,output=$3,completed_at=now() WHERE id=$1',[payload.resultId,result.passed?'passed':'failed','Live cluster check (not a snapshot submission):\n'+result.output]);
     return;
    }
    try{
     await removeEnvironment(payload.resultId,lab);
     await provision(payload.resultId,lab,files,true);
     const result=await runGrader(payload.resultId,lab,files);
     await db.query('UPDATE results SET status=$2,output=$3,completed_at=now() WHERE id=$1',[payload.resultId,result.passed?'passed':'failed',result.output]);
    }finally{await removeEnvironment(payload.resultId,lab);}
    return;
   }
   if(payload.op==='stop'){await stopEnvironment(attempt.id,lab);await updateAttempt(attempt.id,'stopped');return;}
   if(payload.op==='reset')await removeEnvironment(attempt.id,lab);
   const preview=await provision(attempt.id,lab,await starterFiles(lab));
   await updateAttempt(attempt.id,'running',null,preview);
  }catch(error){
   const detail=error instanceof Error?error.message:String(error);
   if(job.attemptsMade+1 >= (job.opts.attempts || 1)){
    if(payload.op==='grade')await db.query("UPDATE results SET status='unavailable',output=$2,completed_at=now() WHERE id=$1",[payload.resultId,'Infrastructure error: '+detail]);
    else{
     let cleanup='';
     if(lab.runtime==='kubernetes'){
      try{await stopEnvironment(attempt.id,lab);}
      catch(cleanupError){cleanup=' Cleanup also failed: '+(cleanupError instanceof Error?cleanupError.message:String(cleanupError));}
     }
     await updateAttempt(attempt.id,'failed',detail+cleanup);
    }
   }
   throw error;
  }
 },{connection,concurrency:1,lockDuration:120000});
 worker.on('error',error=>console.error('[worker]',error.message));
 worker.on('failed',(job,error)=>console.error(`[worker] ${job?.name}: ${error.message}`));
 await dispatchOutbox();
 interval=setInterval(()=>{void dispatchOutbox().catch(error=>console.error('[outbox]',error));},1500);interval.unref();
}
export async function enqueue(client:{query:typeof db.query},payload:Workflow){await client.query('INSERT INTO outbox(id,payload) VALUES($1,$2)',[randomUUID(),JSON.stringify(payload)]);}
export async function closeWorkflows(){clearInterval(interval);await worker?.close();await queue.close();}
