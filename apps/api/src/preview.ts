import {createHash,randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {createServer,type IncomingMessage,type ServerResponse} from 'node:http';
import {addAbortSignal,Writable} from 'node:stream';
import {finished} from 'node:stream/promises';
import type {Language} from '@incident-lab/shared';
import {config} from './config.js';
import {db} from './db.js';
import {docker,name} from './docker.js';
import {getLab} from './labs.js';

const attemptIdPattern='[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const attemptIdOnly=new RegExp(`^${attemptIdPattern}$`);
const previewHostPattern=new RegExp(`^(${attemptIdPattern})\\.localhost:(\\d+)$`);
const launchPath='/__incident_lab_preview_launch';
const ticketFromQuery=/^\?ticket=([A-Za-z0-9_-]{43})$/;
const previewCookie='incident_lab_preview';
const cookieFromHeader=/(?:^|;\s*)incident_lab_preview=([A-Za-z0-9_-]{43})(?:;|$)/;
const requestLimit=1024*1024;
const responseLimit=4*1024*1024;
const responseHeadLimit=32*1024;
const requestHeaders=['accept','content-type','content-encoding','idempotency-key','x-request-id','range','if-modified-since','if-none-match','if-range'];
const responseHeaders=['accept-ranges','allow','content-type','content-encoding','content-disposition','content-language','content-range','etag','last-modified','x-request-id','x-cache'];
const methods={GET:true,HEAD:true,POST:true,PUT:true,PATCH:true,DELETE:true,OPTIONS:true};
function digest(value:string){return createHash('sha256').update(value).digest('hex');}

export async function issuePreview(sessionHash:string,attemptId:string,port:number):Promise<string>{
 if(!attemptIdOnly.test(attemptId))throw Object.assign(new Error('Preview not found'),{statusCode:404});
 const ticket=randomBytes(32).toString('base64url');
 const result=await db.query(`WITH expired AS (
   DELETE FROM preview_access WHERE session_hash=$1 AND redeemed_at IS NULL AND ticket_expires_at<=now()
  ) INSERT INTO preview_access(token_hash,session_hash,attempt_id,ticket_expires_at)
  SELECT $3,s.token_hash,a.id,now()+interval '40 seconds'
  FROM auth_sessions s JOIN attempts a ON a.user_id=s.user_id
  WHERE s.token_hash=$1 AND s.expires_at>now() AND a.id=$2 AND a.status='running'
  AND a.preview_url IS NOT NULL`,[sessionHash,attemptId,digest(ticket)]);
 if(!result.rowCount)throw Object.assign(new Error('Preview not found'),{statusCode:404});
 return `http://${attemptId}.localhost:${port}${launchPath}?ticket=${ticket}`;
}

// Run as the unprivileged workspace user, without a shell or a published port.
// Use the container interface so requests do not impersonate terminal localhost.
// The first stdout line frames the remaining binary bytes, which are size-bound.
const relay=`
const {request}=require('node:http');
const {once}=require('node:events');
const {networkInterfaces}=require('node:os');
const {createInterface}=require('node:readline');
const stdin=createInterface({input:process.stdin,crlfDelay:Infinity});
let upstream;
stdin.once('close',()=>upstream?.destroy());
stdin.once('line',async line=>{
 try {
  const {port,method,path,headers,body}=JSON.parse(line);
  const address=Object.values(networkInterfaces()).flat().find(iface=>iface?.family==='IPv4'&&!iface.internal)?.address;
  if(!address)throw new Error('No application network');
  const data=Buffer.from(body,'base64');
  upstream=request({hostname:address,port,method,path,headers,agent:false});
  const waiting=once(upstream,'response');
  upstream.end(data);
  const [response]=await waiting;
  let length=0;
  const chunks=[];
  for await(const chunk of response){
   length+=chunk.length;
   if(length>${responseLimit})throw new Error('Response too large');
   chunks.push(chunk);
  }
  process.stdout.write(JSON.stringify({status:response.statusCode,headers:response.headers,address,length})+'\\n');
  for(const chunk of chunks)if(!process.stdout.write(chunk))await once(process.stdout,'drain');
 }catch{process.exitCode=1;}
 finally{stdin.close();process.stdin.destroy();}
});`;

type RelayHead={status:number;headers:Record<string,string|string[]|undefined>;address:string;length:number};
async function readWorkspace(id:string,port:number,method:string,path:string,headers:Record<string,string>,body:Buffer,signal:AbortSignal){
 const exec=await docker.getContainer(name(id,'app')).exec({Cmd:['timeout','12s','node','-e',relay],User:'node',AttachStdin:true,AttachStdout:true,abortSignal:signal});
 const stream=addAbortSignal(signal,await exec.start({hijack:true,stdin:true,abortSignal:signal}));
 const completed=finished(stream,{writable:false,cleanup:true});
 let received=0;
 const chunks:Buffer[]=[];
 const stdout=new Writable({write(chunk:Buffer,_encoding,callback){
  received+=chunk.length;
  if(received>responseLimit+responseHeadLimit)stream.destroy(new Error('Preview response too large'));
  else chunks.push(chunk);
  callback();
 }});
 docker.modem.demuxStream(stream,stdout,new Writable({write(_chunk,_encoding,callback){callback();}}));
 try{
  // Keep stdin open until completion; closing the browser connection also closes
  // this stream instead of leaving an abandoned request running in the app.
  stream.write(JSON.stringify({port,method,path,headers,body:body.toString('base64')})+'\n');
  await completed;
 }finally{stream.destroy();}
 const output=Buffer.concat(chunks,received);
 const split=output.indexOf(10);
 if(split<0 || split>responseHeadLimit)throw new Error('Invalid workspace response');
 const head=JSON.parse(output.subarray(0,split).toString('utf8')) as RelayHead;
 const payload=output.subarray(split+1);
 if(!Number.isInteger(head.status) || head.status<200 || head.status>599 || head.length!==payload.length || payload.length>responseLimit)throw new Error('Incomplete workspace response');
 return {head,payload};
}

function fail(response:ServerResponse,status:number,message:string){
 response.writeHead(status,{'Content-Type':'text/plain; charset=utf-8'}).end(message+'\n');
}
function localRedirect(location:string,target:string,origin:string,head:RelayHead,labPort:number){
 const url=new URL(location,origin+target);
 if(url.username || url.password || (url.origin!==origin && (url.protocol!=='http:' || Number(url.port || 80)!==labPort || ![head.address,'app','localhost','127.0.0.1','0.0.0.0'].includes(url.hostname))))throw new Error('Nonlocal workspace redirect');
 return origin+url.pathname+url.search+url.hash;
}
async function redeem(response:ServerResponse,attemptId:string,ticket:string){
 // Consume the URL secret and replace it with an unrelated cookie secret in the
 // same statement: no replay or reuse of the URL as a cookie is possible.
 const cookie=randomBytes(32).toString('base64url');
 const result=await db.query(`UPDATE preview_access p
  SET token_hash=$3,redeemed_at=now()
  FROM auth_sessions s,attempts a
  WHERE p.token_hash=$1 AND p.attempt_id=$2 AND p.redeemed_at IS NULL AND p.ticket_expires_at>now()
  AND s.token_hash=p.session_hash AND s.expires_at>now() AND a.id=p.attempt_id AND a.user_id=s.user_id AND a.status='running'`,[
  digest(ticket),attemptId,digest(cookie),
 ]);
 if(!result.rowCount)return fail(response,401,'Preview launch expired or already used. Open Preview again from the workbench.');
 // Lax permits the clean GET after a cross-site workbench navigation; unsafe
 // methods separately enforce the preview origin, with no CORS opt-in.
 response.writeHead(303,{'Set-Cookie':`${previewCookie}=${cookie}; Path=/; HttpOnly; SameSite=Lax`,'Location':'/'}).end();
}
async function handle(request:IncomingMessage,response:ServerResponse){
 response.setHeader('Cache-Control','no-store');
 response.setHeader('Referrer-Policy','no-referrer');
 response.setHeader('Cross-Origin-Opener-Policy','same-origin');
 response.setHeader('Cross-Origin-Resource-Policy','same-origin');
 response.setHeader('Content-Security-Policy',"frame-ancestors 'none'; worker-src 'none'");
 response.setHeader('X-Content-Type-Options','nosniff');
 const host=request.headers.host?.toLowerCase() || '';
 const hostMatch=previewHostPattern.exec(host);
 if(!hostMatch || hostMatch[2]!==String(request.socket.localPort))return fail(response,421,'Invalid preview host');
 const attemptId=hostMatch[1];
 const origin=`http://${host}`;
 const target=request.url || '';
 if(!target.startsWith('/') || target.startsWith('//') || target.includes('\\') || target.includes('#'))return fail(response,400,'Invalid request target');
 const method=request.method || '';
 if(!Object.hasOwn(methods,method))return fail(response,405,'Method not supported');
 const pathname=target.split('?',1)[0];
 if(pathname===launchPath){
  const ticket=ticketFromQuery.exec(target.slice(launchPath.length))?.[1];
  if(method!=='GET' || !ticket)return fail(response,404,'Invalid preview launch');
  return redeem(response,attemptId,ticket);
 }
 const cookie=cookieFromHeader.exec(request.headers.cookie || '')?.[1];
 if(!cookie)return fail(response,401,'Open Preview from the workbench.');
 const access=await db.query<{lab_id:string;language:Language|null}>(`SELECT a.lab_id,a.language
  FROM preview_access p JOIN auth_sessions s ON s.token_hash=p.session_hash
  JOIN attempts a ON a.id=p.attempt_id AND a.user_id=s.user_id
  WHERE p.token_hash=$1 AND p.attempt_id=$2 AND p.redeemed_at IS NOT NULL AND s.expires_at>now() AND a.status='running'`,[
  digest(cookie),attemptId,
 ]);
 const attempt=access.rows[0];
 if(!attempt)return fail(response,401,'Preview access expired or workspace stopped. Open Preview again from the workbench.');
 const sentOrigin=request.headers.origin,site=request.headers['sec-fetch-site'];
 const sameOrigin=sentOrigin===origin || (site==='same-origin' && (sentOrigin===undefined || sentOrigin==='null'));
 if(!sameOrigin && (sentOrigin!==undefined || (site!==undefined && method!=='GET' && method!=='HEAD')))return fail(response,403,'Invalid preview origin');
 const labPort=getLab(attempt.lab_id,attempt.language).port;
 if(!labPort)return fail(response,404,'This workspace has no browser preview.');
 if(Number(request.headers['content-length'])>requestLimit){
  response.setHeader('Connection','close');
  return fail(response,413,'Preview request too large');
 }
 const chunks:Buffer[]=[];
 let length=0;
 for await(const chunk of request.iterator({destroyOnReturn:false})){
  length+=chunk.length;
  if(length>requestLimit){response.setHeader('Connection','close');return fail(response,413,'Preview request too large');}
  chunks.push(chunk);
 }
 if(response.destroyed)return;
 const headers:Record<string,string>={host};
 for(const key of requestHeaders){const value=request.headers[key];if(typeof value==='string')headers[key]=value;}
 if(length || (method!=='GET' && method!=='HEAD'))headers['content-length']=String(length);
 const disconnected=new AbortController();
 response.once('close',()=>disconnected.abort());
 try{
  const {head,payload}=await readWorkspace(attemptId,labPort,method,target,headers,Buffer.concat(chunks,length),AbortSignal.any([disconnected.signal,AbortSignal.timeout(13_000)]));
  const outgoing:Record<string,string>={};
  for(const key of responseHeaders){const value=head.headers[key];if(typeof value==='string')outgoing[key]=value;}
  if(typeof head.headers.location==='string')outgoing.location=localRedirect(head.headers.location,target,origin,head,labPort);
  if(method==='HEAD'){
   if(typeof head.headers['content-length']==='string' && /^\d+$/.test(head.headers['content-length']))outgoing['content-length']=head.headers['content-length'];
  }else if(head.status!==204 && head.status!==304)outgoing['content-length']=String(payload.length);
  response.writeHead(head.status,outgoing).end(payload);
 }catch{
  if(response.destroyed)return;
  if(response.headersSent)response.destroy();else fail(response,502,'Workspace service unavailable');
 }
}

export async function startPreviewGateway(port:number){
 const server=createServer({maxHeaderSize:16*1024,headersTimeout:5_000,requestTimeout:10_000},(request,response)=>{
  void handle(request,response).catch(()=>{
   if(response.destroyed)return;
   if(response.headersSent)response.destroy();else fail(response,500,'Preview unavailable');
  });
 });
 const listening=once(server,'listening');
 server.listen(port,config.host);
 await listening;
 return server;
}
