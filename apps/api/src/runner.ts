import type Docker from 'dockerode';
import {PassThrough} from 'node:stream';
import tar from 'tar-stream';
import {setTimeout as pause} from 'node:timers/promises';
import type {LabDefinition} from '../../../packages/shared/src/lab-definition.js';
import type {Health,LabBrief} from '@incident-lab/shared';
import {config} from './config.js';
import {docker,name,labels,isMissing,capture,putFiles} from './docker.js';
import {gradingFiles} from './labs.js';
import {provisionCluster,connectClusterWorkspace,destroyCluster,clusterInfo,clusterLogs} from './kubernetes.js';

type RuntimeHealth=Pick<Health,'docker'|'runtimeImage'|'goRuntimeImage'|'pythonRuntimeImage'|'clusterControllerImage'>;
const serviceEnv=['DATABASE_URL=postgres://lab:lab@postgres:5432/lab','REDIS_URL=redis://redis:6379','PORT=3000','HOST=0.0.0.0'];
const goCache=(id:string)=>({Type:'volume' as const,Source:name(id,'go-cache'),Target:'/home/node/.cache'});
const credentials=(id:string)=>({Type:'volume' as const,Source:name(id,'kubeconfig'),Target:'/run/cluster',ReadOnly:true});
export interface GradeResult {passed:boolean;output:string;}

export async function runtimeHealth():Promise<RuntimeHealth>{
 try{
  await docker.ping();
  const [runtimeImage,goRuntimeImage,pythonRuntimeImage,clusterControllerImage]=await Promise.all([config.runtimeImage,config.goRuntimeImage,config.pythonRuntimeImage,config.controllerImage].map(image=>docker.getImage(image).inspect().then(()=>true,()=>false)));
  return {docker:true,runtimeImage,goRuntimeImage,pythonRuntimeImage,clusterControllerImage};
 }catch{return {docker:false,runtimeImage:false,goRuntimeImage:false,pythonRuntimeImage:false,clusterControllerImage:false};}
}
export async function requireRuntime(lab:LabDefinition){
 const health=await runtimeHealth();
 const unavailable=!health.docker?'Start Docker Desktop.':!health.runtimeImage?'Build the base runtime: docker build -t incident-lab-runtime:local runtime':lab.runtime==='go'&&!health.goRuntimeImage?'Build Go: docker build -f runtime/Go.Dockerfile -t incident-lab-go:local runtime':lab.runtime==='python'&&!health.pythonRuntimeImage?'Build Python: docker build -f runtime/Python.Dockerfile -t incident-lab-python:local runtime':lab.runtime==='kubernetes'&&!health.clusterControllerImage?'Build Kubernetes tooling: docker build -f runtime/controller.Dockerfile -t incident-lab-controller:local runtime':null;
 if(unavailable)throw Object.assign(new Error(unavailable),{statusCode:503});
}
function workspaceImage(runtime:LabBrief['runtime']){
 return runtime==='go'?config.goRuntimeImage:runtime==='python'?config.pythonRuntimeImage:config.runtimeImage;
}
export async function bridge<T>(id:string,input:Record<string,unknown>):Promise<T>{
 const exec=await docker.getContainer(name(id,'app')).exec({Cmd:['timeout','12s','node','/opt/bridge.mjs',Buffer.from(JSON.stringify(input)).toString('base64')],AttachStdout:true,AttachStderr:true,User:'node'});
 const result=await capture(await exec.start({hijack:true,stdin:false}),true,12*1024*1024);
 if((await exec.inspect()).ExitCode!==0){let detail=result.stderr.trim();try{detail=JSON.parse(detail).error;}catch{}throw Object.assign(new Error(detail || 'Workspace operation failed'),{statusCode:400});}
 return JSON.parse(result.stdout);
}
async function ensureNetwork(id:string){
 try{await docker.getNetwork(name(id,'network')).inspect();}catch(error){if(!isMissing(error))throw error;await docker.createNetwork({Name:name(id,'network'),Internal:false,Labels:labels(id,'network')});}
}
async function createService(id:string,service:'postgres'|'redis'){
 const serviceName=name(id,service),network=name(id,'network');
 try{const existing=docker.getContainer(serviceName);const info=await existing.inspect();if(!info.State.Running)await existing.start();return;}catch(error){if(!isMissing(error))throw error;}
 const volume=name(id,service+'-data');await docker.createVolume({Name:volume,Labels:labels(id,service+'-data')});
 const postgres=service==='postgres';
 const container=await docker.createContainer({name:serviceName,Image:postgres?'postgres:16-alpine':'redis:7-alpine',Labels:labels(id,service),
  Env:postgres?['POSTGRES_USER=lab','POSTGRES_PASSWORD=lab','POSTGRES_DB=lab']:[],
  Cmd:postgres?undefined:['redis-server','--appendonly','yes'],
  HostConfig:{NetworkMode:network,Memory:256*1024*1024,PidsLimit:128,RestartPolicy:{Name:'no'},Mounts:[{Type:'volume',Source:volume,Target:postgres?'/var/lib/postgresql/data':'/data'}],LogConfig:{Type:'json-file',Config:{'max-size':'5m','max-file':'1'}}},
  NetworkingConfig:{EndpointsConfig:{[network]:{Aliases:[service]}}},
  Healthcheck:{Test:postgres?['CMD-SHELL','pg_isready -U lab -d lab']:['CMD','redis-cli','ping'],Interval:1_000_000_000,Timeout:2_000_000_000,Retries:20},
 });await container.start();
}
async function waitServices(id:string,lab:LabDefinition){
 const deadline=Date.now()+30000;
 while(Date.now()<deadline){
  const statuses=await Promise.all(lab.services.map(async s=>(await docker.getContainer(name(id,s)).inspect()).State));
  if(statuses.every(state=>state.Running && state.Health?.Status==='healthy'))return;
  if(statuses.some(state=>!state.Running))throw new Error('A lab dependency exited during startup');
  await pause(350);
 }
 throw new Error('Lab dependencies did not become ready within 30 seconds');
}
function needsAppReplacement(info:Docker.ContainerInspectInfo){
 return info.HostConfig.PublishAllPorts
  || Object.values(info.HostConfig.PortBindings || {}).some(bindings=>Array.isArray(bindings) && bindings.length>0)
  || info.Mounts.some(mount=>mount.Name==='incident-lab-go-cache');
}
function isOwnedApp(id:string,appLabels:Docker.ContainerInfo['Labels']|null){
 return appLabels?.['incident-lab.managed']==='true' && appLabels['incident-lab.role']==='app' && appLabels['incident-lab.attempt']===id;
}
async function removeApp(container:Docker.Container){
 try{await container.remove({force:true,v:false});}catch(error){if(!isMissing(error))throw error;}
}
export async function retireLegacyWorkspaces(attemptIds:Set<string>){
 if(!attemptIds.size)return [];
 const retired:string[]=[];
 const apps=await docker.listContainers({all:true,filters:{label:['incident-lab.managed=true','incident-lab.role=app']}});
 for(const app of apps){
  const id=app.Labels['incident-lab.attempt'];
  if(!attemptIds.has(id) || !isOwnedApp(id,app.Labels))continue;
  const container=docker.getContainer(app.Id);
  const info=await container.inspect().catch(error=>{if(!isMissing(error))throw error;return undefined;});
  if(info && needsAppReplacement(info)){
   await removeApp(container);
   retired.push(id);
  }
 }
 return retired;
}
const seedLabel='incident-lab.seed-marker';
const seedMarker='.incident-lab-seeded';
async function workspaceVolume(id:string){
 const volume=name(id,'workspace');
 try{return (await docker.getVolume(volume).inspect()).Labels;}catch(error){if(!isMissing(error))throw error;}
 const volumeLabels={...labels(id,'workspace'),[seedLabel]:'true'};
 await docker.createVolume({Name:volume,Labels:volumeLabels});
 return volumeLabels;
}
async function seedWorkspace(container:Docker.Container,volumeLabels:Record<string,string>,files:Record<string,string>){
 // Unmarked legacy volumes may contain learner work even if empty.
 // For current volumes, retry an interrupted initial upload before starting.
 if(volumeLabels?.[seedLabel]!=='true')return;
 try{await container.infoArchive({path:`/workspace/${seedMarker}`});return;}catch(error){if(!isMissing(error))throw error;}
 await putFiles(container,files);
 const marker=tar.pack();
 marker.entry({name:seedMarker,type:'directory',uid:1000,gid:1000,mode:0o755});
 marker.finalize();await container.putArchive(marker.pipe(new PassThrough()),{path:'/workspace'});
}
export async function provision(id:string,lab:LabDefinition,files:Record<string,string>,grading=false):Promise<string|null>{
 const preview=!grading && lab.port ? `/api/attempts/${id}/preview` : null;
 await requireRuntime(lab);
 await ensureNetwork(id);
 await Promise.all(lab.services.map(service=>createService(id,service)));
 await waitServices(id,lab);
 const app=docker.getContainer(name(id,'app'));
 let info=await app.inspect().catch(error=>{if(!isMissing(error))throw error;return undefined;});
 if(info && needsAppReplacement(info)){
  if(!isOwnedApp(id,info.Config.Labels))throw new Error('A legacy workspace name is owned by another container');
  await removeApp(app);
  info=undefined;
 }
 if(info){
  if(!info.State.Running){
   if(info.State.Status==='created')await seedWorkspace(app,await workspaceVolume(id),files);
   await app.start();
  }
  if(lab.runtime==='kubernetes'){
   // Resume must rebuild from saved learner files, not replace them with the starter.
   await provisionCluster(id,lab,await bridge<Record<string,string>>(id,{op:'snapshot'}));
   await connectClusterWorkspace(id,app);
  }
  return preview;
 }
 const volume=name(id,'workspace');
 const volumeLabels=await workspaceVolume(id);
 const isGo=lab.runtime==='go',isKube=lab.runtime==='kubernetes';
 if(isGo)await docker.createVolume({Name:goCache(id).Source,Labels:labels(id,'go-cache')});
 if(isKube)await provisionCluster(id,lab,files);
 const network=name(id,'network');
 const container=await docker.createContainer({
  name:name(id,'app'),Image:workspaceImage(lab.runtime),Labels:labels(id,'app'),
  Env:[...serviceEnv,`LAB_ENTRYPOINT=${JSON.stringify(lab.entrypoint)}`,...(isKube?['KUBECONFIG=/run/cluster/config']:[])],
  HostConfig:{
   NetworkMode:network,Memory:(isGo?1024:384)*1024*1024,PidsLimit:isGo?256:128,
   CapDrop:['ALL'],SecurityOpt:['no-new-privileges:true'],ReadonlyRootfs:true,
   Tmpfs:{'/tmp':`rw,nosuid,${isGo?'exec,':''}size=${isGo?'512':'64'}m`},
   Mounts:[{Type:'volume',Source:volume,Target:'/workspace'},...(isGo?[goCache(id)]:[]),...(isKube?[credentials(id)]:[])],
   LogConfig:{Type:'json-file',Config:{'max-size':'5m','max-file':'1'}},
  },
  NetworkingConfig:{EndpointsConfig:{[network]:{Aliases:['app']}}},
 });
 await seedWorkspace(container,volumeLabels,files);
 if(isKube)await connectClusterWorkspace(id,container);
 await container.start();
 return preview;
}
export async function stopEnvironment(id:string,lab:LabDefinition){
 const containers=await docker.listContainers({all:true,filters:{label:[`incident-lab.attempt=${id}`,'incident-lab.managed=true']}});
 await Promise.all(containers.filter(c=>c.State==='running').map(c=>docker.getContainer(c.Id).stop({t:3})));
 if(lab.runtime==='kubernetes')await destroyCluster(id);
}
export async function removeEnvironment(id:string,lab:LabDefinition){
 const filter={label:[`incident-lab.attempt=${id}`,'incident-lab.managed=true']};
 for(const c of await docker.listContainers({all:true,filters:filter}))await docker.getContainer(c.Id).remove({force:true});
 if(lab.runtime==='kubernetes')await destroyCluster(id);
 for(const n of await docker.listNetworks({filters:filter}))await docker.getNetwork(n.Id).remove();
 const volumes=await docker.listVolumes({filters:filter});
 for(const v of volumes.Volumes || [])await docker.getVolume(v.Name).remove();
}
export async function environmentState(id:string,lab:LabDefinition){
 try{
  if(!(await docker.getContainer(name(id,'app')).inspect()).State.Running)return 'stopped';
  if(lab.runtime==='kubernetes'&&(await clusterInfo(id)).status!=='ready')return 'missing';
  return 'running';
 }catch(error){if(isMissing(error))return 'missing';throw error;}
}
export async function logs(id:string,lab:Pick<LabBrief,'runtime'>){
 if(lab.runtime==='kubernetes')return clusterLogs(id);
 try{const stream=await docker.getContainer(name(id,'app')).logs({stdout:true,stderr:true,follow:false,tail:150}) as unknown as Buffer;
  if(Buffer.isBuffer(stream)){
   const input=new PassThrough();const result=capture(input,true,64000);input.end(stream);const {stdout,stderr}=await result;return stdout+stderr;
  }
  const result=await capture(stream,true,64000);return result.stdout+result.stderr;
 }catch(error){if(isMissing(error))return 'Environment has not been created yet.';throw error;}
}
export async function runGrader(id:string,lab:LabDefinition,files:Record<string,string>):Promise<GradeResult>{
 const network=name(id,'network'),isGo=lab.runtime==='go',isKube=lab.runtime==='kubernetes';
 const limit=lab.gradeTimeoutSeconds || 35;
 const existing=docker.getContainer(name(id,'checker'));
 try{await existing.remove({force:true});}catch(error){if(!isMissing(error))throw error;}
 const container=await docker.createContainer({
  name:name(id,'checker'),Image:workspaceImage(lab.runtime),
  Labels:labels(id,'checker'),User:'node',WorkingDir:'/workspace',
  Cmd:['timeout',`${limit}s`,'node','/grader/grade.mjs'],
  Env:[...serviceEnv,'TARGET_URL=http://app:3000',...(isKube?['KUBECONFIG=/run/cluster/config']:[])],
  HostConfig:{
   NetworkMode:network,Memory:(isGo?1024:256)*1024*1024,PidsLimit:isGo?256:64,
   CapDrop:['ALL'],SecurityOpt:['no-new-privileges:true'],
   Tmpfs:{'/tmp':`rw,nosuid,${isGo?'exec,':''}size=${isGo?'512':'32'}m`},
   Mounts:[...(isGo?[goCache(id)]:[]),...(isKube?[credentials(id)]:[])],
   LogConfig:{Type:'json-file',Config:{'max-size':'2m','max-file':'1'}},
  },
 });
 try{
  const setup=tar.pack();
  setup.entry({name:'grader/',type:'directory',uid:1000,gid:1000,mode:0o755});
  for(const [file,value]of Object.entries(await gradingFiles(lab.id)))setup.entry({name:'grader/'+file,uid:1000,gid:1000,mode:0o444},Buffer.from(value,'base64'));
  setup.entry({name:'workspace/node_modules',type:'symlink',linkname:'/opt/lab/node_modules',uid:1000,gid:1000});
  for(const [file,value]of Object.entries(files))setup.entry({name:'workspace/'+file,uid:1000,gid:1000,mode:0o644},Buffer.from(value,'base64'));
  setup.finalize();await container.putArchive(setup.pipe(new PassThrough()),{path:'/'});
  if(isKube)await connectClusterWorkspace(id,container);
  await container.start();
  const deadline=Promise.withResolvers<never>();
  const timer=setTimeout(()=>deadline.reject(new Error('Grader exceeded its time limit')), (limit+10)*1000);
  let result:{StatusCode:number};
  try{result=await Promise.race([container.wait(),deadline.promise]);}finally{clearTimeout(timer);}
  const output=await container.logs({stdout:true,stderr:true,follow:false});
  const input=new PassThrough(),captured=capture(input,true,128000);
  input.end(output);const text=await captured;
  const detail=(text.stdout+text.stderr).trim() || `Grader exited with code ${result.StatusCode}`;
  if(result.StatusCode!==0 && result.StatusCode!==1)throw new Error(detail);
  return {passed:result.StatusCode===0,output:detail};
 }finally{await container.remove({force:true});}
}
export async function terminal(id:string){
 const exec=await docker.getContainer(name(id,'app')).exec({Cmd:['/bin/bash'],User:'node',WorkingDir:'/workspace',Env:['TERM=xterm-256color'],AttachStdin:true,AttachStdout:true,AttachStderr:true,Tty:true});
 const stream=await exec.start({hijack:true,stdin:true,Tty:true});
 return {exec,stream};
}
