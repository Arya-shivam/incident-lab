import type Docker from 'dockerode';
import {randomUUID} from 'node:crypto';
import {PassThrough} from 'node:stream';
import type {ClusterInfo} from '@incident-lab/shared';
import type {LabDefinition} from '../../../packages/shared/src/lab-definition.js';
import {config} from './config.js';
import {docker,name,labels,isMissing,putFiles,capture} from './docker.js';

const network='kind';
const provisioning=new Map<string,Promise<void>>();
const controllerRole='cluster-controller';
const nodeMemory=1536*1024*1024;

export function clusterName(id:string):string {
 if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id))throw new Error('Invalid cluster identifier');
 return `il-${id.replaceAll('-','').toLowerCase()}`;
}
async function ensureNetwork(){
 try{await docker.getNetwork(network).inspect();}
 catch(error){
  if(!isMissing(error))throw error;
  try{await docker.createNetwork({Name:network,Driver:'bridge',CheckDuplicate:true});}
  catch(createError){try{await docker.getNetwork(network).inspect();}catch{throw createError;}}
 }
}
async function nodes(id:string){
 const cluster=clusterName(id);
 return (await docker.listContainers({all:true,filters:JSON.stringify({label:[`io.x-k8s.kind.cluster=${cluster}`]})}))
  .filter(item=>item.Labels['io.x-k8s.kind.cluster']===cluster);
}
async function removeContainer(container:Docker.Container){
 try{await container.remove({force:true,v:true});}catch(error){if(!isMissing(error))throw error;}
}

// Only these root-owned, short-lived controllers receive the Docker socket.
// Workspace/checker containers receive only the read-only credential volume.
async function controller(id:string,script:string,options:{files?:Record<string,string>;env?:string[];socket?:boolean;readOnly?:boolean;timeout:number}):Promise<void>{
 const container=await docker.createContainer({
  name:name(id,`controller-${randomUUID().slice(0,8)}`),Image:config.controllerImage,
  Labels:labels(id,controllerRole),User:'0:0',WorkingDir:'/workspace',
  Cmd:['sh','-ceu',script],Env:[`CLUSTER=${clusterName(id)}`,'KUBECONFIG=/run/cluster/config',...(options.env || [])],
  HostConfig:{NetworkMode:network,Memory:256*1024*1024,PidsLimit:192,
   Binds:[`${name(id,'kubeconfig')}:/run/cluster${options.readOnly?':ro':''}`,...(options.socket?['/var/run/docker.sock:/var/run/docker.sock']:[])],
   LogConfig:{Type:'json-file',Config:{'max-size':'512k','max-file':'1'}}},
 });
 let timer:NodeJS.Timeout|undefined;
 try{
  const operation=async()=>{
   if(options.files)await putFiles(container,options.files);
   await container.start();
   return (await container.wait()).StatusCode as number;
  };
  const {promise:deadline,reject}=Promise.withResolvers<never>();
  timer=setTimeout(()=>reject(new Error('Cluster operation timed out')),options.timeout);
  const status=await Promise.race([operation(),deadline]);
  if(status!==0){
   const raw=await container.logs({stdout:true,stderr:true,follow:false,tail:60});
   const input=new PassThrough(),decoded=capture(input,true,12000);input.end(raw);
   const output=await decoded;
   const detail=(output.stderr || output.stdout).replace(/((?:client-key|client-certificate|certificate-authority)-data:)\s*\S+/g,'$1 [REDACTED]').replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?-----END [^-]*PRIVATE KEY-----/g,'[REDACTED PRIVATE KEY]').trim();
   throw new Error(`Cluster controller exited ${status}${detail?': '+detail:''}`);
  }
 }finally{
  clearTimeout(timer);
  await removeContainer(container);
 }
}

const provisionScript=`
# Never print credentials, shell tracing, or rendered learner chart output.
if docker ps -a --filter "label=io.x-k8s.kind.cluster=$CLUSTER" --format '{{.Names}}' | grep -q .; then
  kind get kubeconfig --name "$CLUSTER" --internal > /run/cluster/config.tmp 2>/dev/null || true
  if [ -s /run/cluster/config.tmp ]; then
    chmod 600 /run/cluster/config.tmp
    chown 1000:1000 /run/cluster/config.tmp
    mv /run/cluster/config.tmp /run/cluster/config
    if kubectl --request-timeout=5s get --raw=/readyz >/dev/null 2>&1 && kubectl wait --for=condition=Ready nodes --all --timeout=5s >/dev/null 2>&1; then
      kubectl config set-context --current --namespace="$NAMESPACE" >/dev/null
      chmod 600 /run/cluster/config
      chown 1000:1000 /run/cluster/config
      exit 0
    fi
  fi
  kind delete cluster --name "$CLUSTER" >/dev/null 2>&1
fi
rm -f /run/cluster/config /run/cluster/config.tmp
# Load the host-cached workload directly into kind; cluster egress is unnecessary.
echo "[cluster] Preparing workload image" >&2
docker image inspect node:22-bookworm-slim >/dev/null 2>&1 || docker pull node:22-bookworm-slim >/dev/null
echo "[cluster] Creating control plane" >&2
if ! kind create cluster --name "$CLUSTER" --image "$NODE_IMAGE" --wait 0s --retain --kubeconfig /tmp/host-config >/dev/null; then
  docker logs --tail 60 "$CLUSTER-control-plane" >&2 || true
  exit 1
fi
rm -f /tmp/host-config
docker update --memory "$NODE_MEMORY" --memory-swap "$NODE_MEMORY" "$CLUSTER-control-plane" >/dev/null
kind get kubeconfig --name "$CLUSTER" --internal > /run/cluster/config.tmp
chmod 600 /run/cluster/config.tmp
chown 1000:1000 /run/cluster/config.tmp
mv /run/cluster/config.tmp /run/cluster/config
# The internal server is the node hostname on kind's network, never loopback.
timeout 100s sh -c 'until kubectl --request-timeout=3s get --raw=/readyz >/dev/null 2>&1; do sleep 1; done'
kubectl wait --for=condition=Ready nodes --all --timeout=70s >/dev/null
echo "[cluster] Loading workload image" >&2
# Export only the daemon's platform; multi-platform indexes can reference
# manifests that Docker has not downloaded and containerd cannot import.
docker image save --platform "$(docker version --format '{{.Server.Os}}/{{.Server.Arch}}')" --output /tmp/workload-image.tar node:22-bookworm-slim
kind load image-archive /tmp/workload-image.tar --name "$CLUSTER" >/dev/null
rm /tmp/workload-image.tar
kubectl create namespace "$NAMESPACE" --dry-run=client -o yaml | kubectl apply -f - >/dev/null
kubectl config set-context --current --namespace="$NAMESPACE" >/dev/null
chmod 600 /run/cluster/config
chown 1000:1000 /run/cluster/config
# No --wait: an intentionally broken Service must remain available for diagnosis.
echo "[cluster] Installing saved Helm chart" >&2
helm upgrade --install "$RELEASE" "/workspace/$CHART" --namespace "$NAMESPACE" --timeout 30s >/dev/null
`;

export async function provisionCluster(id:string,lab:LabDefinition,files:Record<string,string>):Promise<void>{
 clusterName(id);
 const current=provisioning.get(id);if(current)return current;
 const settings=lab.cluster;
 if(!settings || ![settings.chart,settings.release,settings.namespace].every(value=>/^[a-z0-9][a-z0-9-]*$/.test(value)))throw new Error('Invalid cluster lab configuration');
 const work=(async()=>{
  try{
   await ensureNetwork();
   try{await docker.getVolume(name(id,'kubeconfig')).inspect();}
   catch(error){if(!isMissing(error))throw error;await docker.createVolume({Name:name(id,'kubeconfig'),Labels:{...labels(id,'kubeconfig'),'incident-lab.namespace':settings.namespace}});}
   await controller(id,provisionScript,{files,socket:true,timeout:180000,env:[
    `NODE_IMAGE=${config.kindNodeImage}`,`NODE_MEMORY=${nodeMemory}`,`CHART=${settings.chart}`,`RELEASE=${settings.release}`,`NAMESPACE=${settings.namespace}`,
   ]});
  }catch(error){
   const detail=error instanceof Error?error.message:String(error);
   try{await cleanupCluster(id);}
   catch(cleanupError){throw new Error(`${detail}. Cleanup also failed: ${cleanupError instanceof Error?cleanupError.message:String(cleanupError)}`);}
   throw new Error(`Cluster provisioning failed: ${detail}`);
  }
 })();
 provisioning.set(id,work);
 try{await work;}finally{provisioning.delete(id);}
}

export async function connectClusterWorkspace(id:string,container:Docker.Container):Promise<void>{
 clusterName(id);await ensureNetwork();
 const info=await container.inspect();
 if(!info.NetworkSettings.Networks[network])await docker.getNetwork(network).connect({Container:container.id});
}

async function cleanupCluster(id:string):Promise<void>{
 const failures:unknown[]=[];
 try{
  const controllers=await docker.listContainers({all:true,filters:JSON.stringify({label:[`incident-lab.attempt=${id}`,`incident-lab.role=${controllerRole}`]})});
  for(const item of controllers.filter(item=>item.Labels['incident-lab.attempt']===id && item.Labels['incident-lab.role']===controllerRole)){
   try{await removeContainer(docker.getContainer(item.Id));}catch(error){failures.push(error);}
  }
 }catch(error){failures.push(error);}
 try{
  for(const item of await nodes(id)){
   try{await removeContainer(docker.getContainer(item.Id));}catch(error){failures.push(error);}
  }
 }catch(error){failures.push(error);}
 let exists=true;
 try{await docker.getVolume(name(id,'kubeconfig')).inspect();}catch(error){if(isMissing(error))exists=false;else failures.push(error);}
 if(exists){
  try{await docker.getVolume(name(id,'kubeconfig')).remove();}
  catch(error){
   if(!isMissing(error)){
    // Stop retains the mounted workspace. Revoke credentials even while Docker
    // cannot remove its mounted volume; resume writes a fresh kubeconfig.
    try{
     await ensureNetwork();
     await controller(id,'rm -f /run/cluster/config /run/cluster/config.tmp',{timeout:10000});
    }catch(cleanError){failures.push(cleanError);}
   }
  }
 }
 if(failures.length)throw new Error('Cluster cleanup could not finish. Restore Docker availability and stop the attempt again.');
}
export async function destroyCluster(id:string):Promise<void>{clusterName(id);await cleanupCluster(id);}

export async function clusterInfo(id:string):Promise<ClusterInfo>{
 const cluster=clusterName(id);
 const info:ClusterInfo={name:cluster,context:`kind-${cluster}`,namespace:'practice',status:'missing',message:'No disposable cluster exists. Resume to recreate it from the saved chart.'};
 if(provisioning.has(id))return {...info,status:'provisioning',message:'Preparing the disposable cluster.'};
 const owned=await nodes(id);
 if(!owned.length)return info;
 if(owned.some(node=>node.State!=='running'))return {...info,status:'stopped',message:'The cluster node is stopped. Stop and resume the attempt to recreate it.'};
 try{
  const volume=await docker.getVolume(name(id,'kubeconfig')).inspect();
  info.namespace=volume.Labels?.['incident-lab.namespace'] || 'practice';
  await controller(id,'kubectl --request-timeout=3s get --raw=/readyz >/dev/null 2>&1 && kubectl wait --for=condition=Ready nodes --all --timeout=3s >/dev/null 2>&1',{readOnly:true,timeout:8000});
  return {...info,status:'ready',message:'Disposable cluster is ready. Checks inspect its live resources.'};
 }catch{return {...info,status:'provisioning',message:'Cluster readiness is currently unavailable. Check Docker Desktop.'};}
}

// UI/AI evidence runs in the ordinary runtime without a socket. Fixed read-only
// commands exclude credentials, Secrets, pod specifications and arbitrary exec.
export async function clusterLogs(id:string):Promise<string>{
 clusterName(id);
 if(!(await nodes(id)).length)return 'No disposable cluster exists. Resume the attempt to recreate it from the saved chart.';
 let namespace='practice';
 try{namespace=(await docker.getVolume(name(id,'kubeconfig')).inspect()).Labels?.['incident-lab.namespace'] || namespace;}
 catch{return 'Cluster evidence unavailable: its credential volume is missing or Docker is unavailable.';}
 if(!/^[a-z0-9][a-z0-9-]*$/.test(namespace))throw new Error('Invalid cluster namespace');
 const script=`
printf '%s\\n' '=== Live resources ==='
kubectl --request-timeout=3s -n "$NAMESPACE" get pods,deployments,services,endpointslices -o wide 2>/dev/null || printf '%s\\n' '[Live resources unavailable]'
printf '%s\\n' '=== Recent namespace events ==='
kubectl --request-timeout=3s -n "$NAMESPACE" get events --sort-by=.lastTimestamp -o custom-columns=TYPE:.type,REASON:.reason,MESSAGE:.message 2>/dev/null | tail -20
printf '%s\\n' '=== Application logs ==='
kubectl --request-timeout=3s -n "$NAMESPACE" logs deployment/practice --all-containers=true --tail=60 --limit-bytes=12000 --pod-running-timeout=3s 2>/dev/null || printf '%s\\n' '[Application logs unavailable]'
`;
 const container=await docker.createContainer({
  name:name(id,`evidence-${randomUUID().slice(0,8)}`),Image:config.runtimeImage,
  Labels:labels(id,controllerRole),User:'1000:1000',Cmd:['sh','-c',script],
  Env:['KUBECONFIG=/run/cluster/config',`NAMESPACE=${namespace}`],
  HostConfig:{NetworkMode:network,Memory:128*1024*1024,PidsLimit:64,
   Binds:[`${name(id,'kubeconfig')}:/run/cluster:ro`],LogConfig:{Type:'none',Config:{}}},
 });
 let timer:NodeJS.Timeout|undefined;
 try{
  const stream=await container.attach({stream:true,stdout:true,stderr:true});
  const output=capture(stream,true,24*1024);
  const {promise:deadline,reject}=Promise.withResolvers<never>();
  timer=setTimeout(()=>reject(new Error('Evidence timeout')),15000);
  const run=async()=>{
   await container.start();await container.wait();
   return (await output).stdout || 'Cluster evidence is currently unavailable.';
  };
  return await Promise.race([run(),deadline]);
 }catch{return 'Cluster evidence is currently unavailable. Verify Docker Desktop and cluster readiness.';}
 finally{clearTimeout(timer);await removeContainer(container);}
}