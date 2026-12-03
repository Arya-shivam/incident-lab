import Docker from 'dockerode';
import {PassThrough} from 'node:stream';
import tar from 'tar-stream';

const endpoint=process.env.DOCKER_HOST;
export const docker=new Docker(endpoint?.startsWith('unix://')?{socketPath:endpoint.slice(7)}:endpoint?.startsWith('tcp://')?{host:new URL(endpoint).hostname,port:Number(new URL(endpoint).port || 2375)}:process.platform==='win32'?{socketPath:'//./pipe/docker_engine'}:{socketPath:'/var/run/docker.sock'});
export const labels=(id:string,role:string)=>({'incident-lab.managed':'true','incident-lab.attempt':id,'incident-lab.role':role});
export const name=(id:string,role:string)=>`il-${id.replaceAll('-','')}-${role}`;
export function isMissing(error:unknown):error is {statusCode:404} {return typeof error==='object' && error!==null && 'statusCode' in error && error.statusCode===404;}
export async function capture(stream:NodeJS.ReadableStream,multiplex=true,max=256*1024):Promise<{stdout:string;stderr:string}>{
 const out=new PassThrough(),err=new PassThrough();let stdout='',stderr='';
 out.on('data',chunk=>{stdout=(stdout+chunk.toString()).slice(-max);});
 err.on('data',chunk=>{stderr=(stderr+chunk.toString()).slice(-max);});
 const {promise,resolve,reject}=Promise.withResolvers<void>();
 stream.once('end',resolve);stream.once('error',reject);
 if(multiplex)docker.modem.demuxStream(stream,out,err);else stream.on('data',chunk=>out.write(chunk));
 await promise;return {stdout,stderr};
}
export async function putFiles(container:Docker.Container,files:Record<string,string>,destination='/workspace'){
 const pack=tar.pack();
 for(const [file,encoded]of Object.entries(files)){
  if(!file || file.startsWith('/') || file.includes('\\') || file.split('/').some(p=>!p || p==='.' || p==='..'||p==='node_modules'||p==='.git'))throw new Error('Invalid snapshot path');
  pack.entry({name:file,uid:1000,gid:1000,mode:0o644},Buffer.from(encoded,'base64'));
 }
 pack.finalize();await container.putArchive(pack.pipe(new PassThrough()),{path:destination});
}
