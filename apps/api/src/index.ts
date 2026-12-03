import Fastify,{type FastifyRequest} from 'fastify';
import websocket from '@fastify/websocket';
import staticFiles from '@fastify/static';
import {randomUUID} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {z} from 'zod';
import {languages,type Attempt,type FileEntry,type WorkspaceFile,type CheckResult} from '@incident-lab/shared';
import {config} from './config.js';
import {db,migrate,getOwnedAttempt,attemptRow,resultRow,messageRow} from './db.js';
import {loadLabs,catalog,getLab,publicLab,starterFiles} from './labs.js';
import {runtimeHealth,requireRuntime,bridge,logs,terminal} from './runner.js';
import {queue,enqueue,dispatchOutbox,startWorkflows,closeWorkflows} from './jobs.js';
import {permittedHost,permittedOrigin,safeWorkspacePath} from './security.js';
import {authenticate,createSession,emailSchema,readSession,revokeSession,sessionCookie,type LearnerSession} from './auth.js';
import {issuePreview,startPreviewGateway} from './preview.js';
import {chat} from './ai.js';

import {TerminalInbox} from './terminal-inbox.js';
import {clusterInfo} from './kubernetes.js';
declare module 'fastify' {
 interface FastifyRequest { learner:LearnerSession|null; ownedAttempt:Attempt|null; }
}
const app=Fastify({logger:{level:'info',redact:['req.headers.cookie','req.headers.authorization','res.headers.set-cookie']},bodyLimit:800000});
app.decorateRequest('learner',null);
app.decorateRequest('ownedAttempt',null);
const chats=new Set<string>();
const idSchema=z.object({id:z.string().uuid()});
const loginRateCommand='incidentLabLoginCount';
const terminalSessions=new Map<string,Set<()=>void>>();
function learner(request:FastifyRequest){
 if(!request.learner)throw Object.assign(new Error('Sign in to continue.'),{statusCode:401});
 return request.learner;
}
function owned(request:FastifyRequest){
 if(!request.ownedAttempt)throw Object.assign(new Error('Attempt not found'),{statusCode:404});
 return request.ownedAttempt;
}
function requireRunning(request:FastifyRequest){
 const attempt=owned(request);
 if(attempt.status!=='running')throw Object.assign(new Error('Start or resume this lab before accessing its workspace.'),{statusCode:409});
 return attempt;
}
async function endSession(request:FastifyRequest){
 const hash=await revokeSession(request);
 if(hash)for(const close of terminalSessions.get(hash) ?? [])close();
}
function publicSession(email:string){return {email,aiConfigured:Boolean(config.aiKey),aiModel:config.aiModel};}

app.setErrorHandler((error,_request,reply)=>{
 if(error instanceof z.ZodError){void reply.code(400).send({error:error.issues.map(item=>item.message).join('; ')});return;}
 if(typeof error==='object' && error!==null && 'code' in error && error.code==='23505'){void reply.code(409).send({error:'Another attempt or check is already active. Stop it or wait for it to finish.'});return;}
 const status=typeof error==='object' && error!==null && 'statusCode' in error && typeof error.statusCode==='number'?error.statusCode:500;
 if(status>=500)app.log.error(error);
 void reply.code(status).send({error:error instanceof Error?error.message:'Unexpected server error'});
});
app.addHook('onRequest',async(request,reply)=>{
 const route=request.routeOptions.url;
 if(!route?.startsWith('/api/'))return;
 reply.header('Cache-Control','no-store');
 const {host,origin}=request.headers,terminal=route.endsWith('/terminal');
 if(!permittedHost(host))return reply.code(403).send({error:'This application only accepts local browser hosts.'});
 if((origin!==undefined || terminal || !['GET','HEAD','OPTIONS'].includes(request.method)) && !permittedOrigin(origin,host,request.protocol))return reply.code(403).send({error:'Browser origin is not permitted.'});
 if(route==='/api/login' || route==='/api/logout')return;
 request.learner=await readSession(request);
 if(!request.learner)return reply.code(401).send({error:'Sign in to continue.'});
});
app.addHook('preValidation',async request=>{
 const route=request.routeOptions.url;
 if(route==='/api/attempts/:id' || route?.startsWith('/api/attempts/:id/')){
  request.ownedAttempt=await getOwnedAttempt(idSchema.parse(request.params).id,learner(request).userId);
  if(route.endsWith('/terminal'))requireRunning(request);
 }
});
await app.register(websocket,{options:{maxPayload:65536}});
app.post('/api/login',async(request,reply)=>{
 const {email,password}=z.object({email:emailSchema,password:z.string().min(1).max(256)}).strict().parse(request.body);
 const redis=await queue.client;
 const attempts=await redis.runCommand(loginRateCommand,[`incident-lab:login:${request.ip}`]);
 if(Number(attempts)>20)return reply.header('Retry-After','60').code(429).send({error:'Too many sign-in attempts. Wait a minute and try again.'});
 const userId=await authenticate(email,password);
 if(!userId)return reply.code(401).send({error:'Email or password is incorrect.'});
 await endSession(request);
 const token=await createSession(userId);
 return reply.header('Set-Cookie',sessionCookie(token,request.protocol==='https')).send(publicSession(email));
});
app.post('/api/logout',async(request,reply)=>{
 await endSession(request);
 return reply.header('Set-Cookie',sessionCookie('',request.protocol==='https')).send({ok:true});
});
app.get('/api/session',async request=>publicSession(learner(request).email));
app.get('/api/health',async()=>{
 const [database,redis,runtime]=await Promise.all([db.query('SELECT 1').then(()=>true,()=>false),queue.getWaitingCount().then(()=>true,()=>false),runtimeHealth()]);
 return {database,redis,...runtime};
});
app.get('/api/labs',async()=>catalog());
app.get('/api/attempts',async request=>{const results=await db.query('SELECT * FROM attempts WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100',[learner(request).userId]);return results.rows.map(attemptRow);});
app.post('/api/attempts',async(request,reply)=>{
 const {labId,language}=z.object({labId:z.string().max(100),language:z.enum(languages).optional()}).strict().parse(request.body);
 const lab=getLab(labId,language);
 await requireRuntime(lab);
 const id=randomUUID(),{userId}=learner(request),client=await db.connect();
 try{await client.query('BEGIN');await client.query("INSERT INTO attempts(id,user_id,lab_id,lab_version,language,status) VALUES($1,$2,$3,$4,$5,'provisioning')",[id,userId,lab.id,lab.version,lab.language]);await enqueue(client,{op:'start',attemptId:id});await client.query('COMMIT');}catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
 void dispatchOutbox().catch(error=>app.log.error(error));return reply.code(202).send(await getOwnedAttempt(id,userId));
});
app.get('/api/attempts/:id',async request=>owned(request));
app.get('/api/attempts/:id/lab',async request=>{
 const attempt=owned(request);
 return publicLab(getLab(attempt.labId,attempt.language));
});
app.patch('/api/attempts/:id',async request=>{
 const {id}=owned(request),{notes}=z.object({notes:z.string().max(40000)}).strict().parse(request.body);
 const record=await db.query('UPDATE attempts SET notes=$2,updated_at=now() WHERE id=$1 RETURNING *',[id,notes]);
 return attemptRow(record.rows[0]);
});
for(const action of ['stop','resume','reset'] as const){
 app.post(`/api/attempts/:id/${action}`,async(request,reply)=>{
  const {id}=owned(request),{userId}=learner(request);
  if(action==='reset')z.object({confirm:z.literal(true)}).strict().parse(request.body);
  const client=await db.connect();
  try{
   await client.query('BEGIN');const locked=await client.query('SELECT * FROM attempts WHERE id=$1 AND user_id=$2 FOR UPDATE',[id,userId]);if(!locked.rows[0])throw Object.assign(new Error('Attempt not found'),{statusCode:404});const attempt=attemptRow(locked.rows[0]);
   if(['provisioning','stopping'].includes(attempt.status))throw Object.assign(new Error('Wait for the current environment operation to finish.'),{statusCode:409});
   if(action==='resume' && attempt.status==='running'){await client.query('COMMIT');return reply.send(attempt);}
   if(action==='stop' && attempt.status==='stopped'){await client.query('COMMIT');return reply.send(attempt);}
   await client.query('UPDATE attempts SET status=$2,error=NULL,updated_at=now() WHERE id=$1',[id,action==='stop'?'stopping':'provisioning']);
   await enqueue(client,{op:action,attemptId:id});await client.query('COMMIT');
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
  void dispatchOutbox().catch(error=>app.log.error(error));return reply.code(202).send(await getOwnedAttempt(id,userId));
 });
}
app.get('/api/attempts/:id/files',async request=>{const {id}=requireRunning(request);return bridge<FileEntry[]>(id,{op:'list'});});
app.get('/api/attempts/:id/file',async request=>{const {id}=requireRunning(request);const {path:file}=z.object({path:z.string().max(250)}).parse(request.query);return bridge<WorkspaceFile>(id,{op:'read',path:safeWorkspacePath(file)});});
app.put('/api/attempts/:id/file',async request=>{const {id}=requireRunning(request);const input=z.object({path:z.string().max(250),content:z.string().max(512*1024)}).strict().parse(request.body);return bridge<WorkspaceFile>(id,{op:'write',path:safeWorkspacePath(input.path),content:input.content});});
app.get('/api/attempts/:id/logs',async request=>{const attempt=owned(request);return {output:await logs(attempt.id,getLab(attempt.labId,attempt.language))};});
app.get('/api/attempts/:id/preview',{exposeHeadRoute:false},async(request,reply)=>{
 const attempt=requireRunning(request);
 if(!attempt.previewUrl)return reply.code(404).send({error:'This workspace has no browser preview.'});
 const destination=await issuePreview(learner(request).tokenHash,attempt.id,config.previewPort);
 return reply.header('Referrer-Policy','no-referrer').redirect(destination,303);
});
app.get('/api/attempts/:id/cluster',async request=>{
 const attempt=owned(request),lab=getLab(attempt.labId,attempt.language);
 if(lab.runtime!=='kubernetes')throw Object.assign(new Error('This attempt does not have a Kubernetes cluster.'),{statusCode:400});
 const info=await clusterInfo(attempt.id);
 return {...info,status:attempt.status==='provisioning'?'provisioning':attempt.status==='stopped'?'stopped':info.status};
});
app.get('/api/attempts/:id/checks',async request=>{const {id}=owned(request);return (await db.query('SELECT * FROM results WHERE attempt_id=$1 ORDER BY created_at DESC',[id])).rows.map(resultRow);});
function snapshotDiff(original:Record<string,string>,current:Record<string,string>):string{
 const patches:string[]=[];
 for(const file of [...new Set([...Object.keys(original),...Object.keys(current)])].sort()){
  if(original[file]===current[file])continue;
  const before=original[file]?Buffer.from(original[file],'base64').toString('utf8').split('\n'):[];
  const after=current[file]?Buffer.from(current[file],'base64').toString('utf8').split('\n'):[];
  patches.push(`--- ${original[file]?'a/'+file:'/dev/null'}\n+++ ${current[file]?'b/'+file:'/dev/null'}\n@@ -1,${before.length} +1,${after.length} @@\n`+before.map(line=>'-'+line).join('\n')+'\n'+after.map(line=>'+'+line).join('\n'));
 }
 return patches.join('\n\n') || 'No changes from the starter repository.';
}
for(const [route,kind]of [['checks','check'],['submissions','submission']] as const){
 app.post(`/api/attempts/:id/${route}`,async(request,reply)=>{
  const attempt=requireRunning(request),{id}=attempt;
  const files=await bridge<Record<string,string>>(id,{op:'snapshot'}),snapshotId=randomUUID(),resultId=randomUUID();
  const diff=kind==='submission'?snapshotDiff(await starterFiles(getLab(attempt.labId,attempt.language)),files):null;
  const client=await db.connect();let result:CheckResult;
  try{await client.query('BEGIN');await client.query('INSERT INTO snapshots(id,attempt_id,files) VALUES($1,$2,$3)',[snapshotId,id,JSON.stringify(files)]);const record=await client.query("INSERT INTO results(id,attempt_id,kind,status,snapshot_id,diff) VALUES($1,$2,$3,'queued',$4,$5) RETURNING *",[resultId,id,kind,snapshotId,diff]);result=resultRow(record.rows[0]);await enqueue(client,{op:'grade',attemptId:id,resultId});await client.query('COMMIT');}catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
  void dispatchOutbox().catch(error=>app.log.error(error));return reply.code(202).send(result);
 });
}
app.post('/api/attempts/:id/results/:resultId/retry',async(request,reply)=>{
 const {resultId}=idSchema.extend({resultId:z.string().uuid()}).parse(request.params);
 const attempt=owned(request),{id}=attempt,lab=getLab(attempt.labId,attempt.language),client=await db.connect();
 let result:CheckResult;
 try{
  await client.query('BEGIN');
  const record=await client.query("UPDATE results SET status='queued',output='',completed_at=NULL WHERE attempt_id=$1 AND id=$2 AND status='unavailable' RETURNING *",[id,resultId]);
  if(!record.rowCount)throw Object.assign(new Error('Only an unavailable grading run can be retried.'),{statusCode:409});
  result=resultRow(record.rows[0]);
  if(lab.runtime==='kubernetes' && result.kind==='check' && attempt.status!=='running')throw Object.assign(new Error('Resume the cluster before retrying its live check.'),{statusCode:409});
  await enqueue(client,{op:'grade',attemptId:id,resultId});
  await client.query('COMMIT');
 }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
 void dispatchOutbox().catch(error=>app.log.error(error));return reply.code(202).send(result);
});
app.get('/api/attempts/:id/submissions/:resultId/debrief',async request=>{
 const {resultId}=idSchema.extend({resultId:z.string().uuid()}).parse(request.params);
 const attempt=owned(request),{id}=attempt,lab=getLab(attempt.labId,attempt.language);
 const result=await db.query("SELECT 1 FROM results WHERE attempt_id=$1 AND id=$2 AND kind='submission' AND completed_at IS NOT NULL AND status IN ('passed','failed')",[id,resultId]);
 if(!result.rowCount)throw Object.assign(new Error('Debrief is available after this submission is graded.'),{statusCode:404});
 return {explanation:lab.explanation,resources:lab.resources ?? lab.lesson?.resources ?? []};
});
app.get('/api/attempts/:id/chat',async request=>{const {id}=owned(request);return (await db.query('SELECT * FROM messages WHERE attempt_id=$1 ORDER BY created_at',[id])).rows.map(messageRow);});
app.post('/api/attempts/:id/chat',async(request,reply)=>{
 const attempt=requireRunning(request),{id}=attempt,{message}=z.object({message:z.string().trim().min(1).max(12000)}).strict().parse(request.body);
 if(!config.aiKey)return reply.code(503).send({error:'Set OPENAI_API_KEY in .env and restart the API to enable AI chat.'});
 if(chats.has(id))return reply.code(409).send({error:'Wait for the current AI response.'});
 chats.add(id);reply.hijack();reply.raw.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store','Connection':'keep-alive','X-Accel-Buffering':'no'});
 const controller=new AbortController();reply.raw.on('close',()=>controller.abort());
 try{await chat(id,publicLab(getLab(attempt.labId,attempt.language)),message,event=>{if(!reply.raw.destroyed)reply.raw.write(`data: ${JSON.stringify(event)}\n\n`);},controller.signal);}
 catch(error){if(!reply.raw.destroyed)reply.raw.write(`data: ${JSON.stringify({type:'error',error:error instanceof Error?error.message:String(error)})}\n\n`);}
 finally{chats.delete(id);reply.raw.end();}
});
app.get('/api/attempts/:id/terminal',{websocket:true},(socket,request)=>{
 const {id}=owned(request),{tokenHash,expiresAt}=learner(request);
 const disconnect=()=>socket.close(1008,'Sign in again');
 const expiry=setTimeout(disconnect,Math.max(0,expiresAt.getTime()-Date.now()));expiry.unref();
 let connections=terminalSessions.get(tokenHash);
 if(!connections)terminalSessions.set(tokenHash,connections=new Set());
 connections.add(disconnect);
 socket.once('close',()=>{
  clearTimeout(expiry);connections.delete(disconnect);
  if(!connections.size)terminalSessions.delete(tokenHash);
 });
 const inbox=new TerminalInbox();
 socket.on('message',data=>{try{inbox.push(data.toString());}catch{inbox.close();socket.close(1008,'Terminal startup input limit exceeded');}});
 socket.on('close',()=>inbox.close());
 void(async()=>{
  if(!await readSession(request)){disconnect();return;}
  if(socket.readyState!==1)return;
  const shell=await terminal(id);let closed=false;
  const detach=()=>{if(closed)return;closed=true;shell.stream.write('exit\n');shell.stream.end();shell.stream.destroy();};
  socket.on('close',detach);socket.on('error',detach);
  if(socket.readyState!==1){detach();return;}
  shell.stream.on('data',(chunk:Buffer)=>{if(socket.readyState!==1)return;if(socket.bufferedAmount>1024*1024){socket.close(1013,'Terminal output exceeded buffer limit');return;}socket.send(chunk,{binary:true});});
  shell.stream.on('error',()=>socket.close(1011,'Terminal process disconnected'));shell.stream.on('end',()=>socket.close(1000,'Shell exited'));
  inbox.attach(data=>{
   try{const msg=z.discriminatedUnion('type',[z.object({type:z.literal('input'),data:z.string().max(32000)}),z.object({type:z.literal('resize'),cols:z.number().int().min(10).max(500),rows:z.number().int().min(2).max(200)})]).parse(JSON.parse(data));
    if(msg.type==='input')shell.stream.write(msg.data);else void shell.exec.resize({w:msg.cols,h:msg.rows}).catch(error=>{app.log.warn(error);socket.close(1011,'Terminal resize failed');});
   }catch{socket.close(1008,'Invalid terminal message');}
  });
 })().catch(error=>{if(socket.readyState!==1)return;socket.send(JSON.stringify({error:error instanceof Error?error.message:String(error)}));socket.close(1011,'Terminal unavailable');});
});
const webRoot=path.join(config.root,'apps/web/dist');
try{await fs.access(path.join(webRoot,'index.html'));await app.register(staticFiles,{root:webRoot});app.setNotFoundHandler((request,reply)=>{if(request.method==='GET' && !request.url.startsWith('/api/'))return reply.sendFile('index.html');return reply.code(404).send({error:'Route not found'});});}catch{app.get('/',async()=>({message:'Development API is running. Open http://127.0.0.1:5173 for the workbench.'}));}
await migrate();await loadLabs();
(await queue.client).defineCommand(loginRateCommand,{numberOfKeys:1,lua:"local count=redis.call('INCR',KEYS[1]); if count==1 then redis.call('EXPIRE',KEYS[1],60) end; return count"});
const previewGateway=await startPreviewGateway(config.previewPort);
await startWorkflows();await app.listen({port:config.port,host:config.host});
async function shutdown(){
 for(const connections of terminalSessions.values())for(const close of connections)close();
 await Promise.all([app.close(),new Promise<void>(resolve=>previewGateway.close(()=>resolve()))]);
 await closeWorkflows();await db.end();
}
process.once('SIGINT',()=>{void shutdown();});process.once('SIGTERM',()=>{void shutdown();});
