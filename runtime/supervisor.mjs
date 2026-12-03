import fs from 'node:fs';
import {spawn} from 'node:child_process';
const args=JSON.parse(process.env.LAB_ENTRYPOINT || '["node","server.mjs"]');
let child, timer, stopping=false, restarting=false;
try { fs.symlinkSync('/opt/lab/node_modules','/workspace/node_modules','dir'); } catch(error) { if(error.code!=='EEXIST') throw error; }
function signalGroup(target,signal) {
  if(!target?.pid) return;
  try { process.kill(-target.pid,signal); }
  catch(error) { if(error.code!=='ESRCH') console.error('[runtime] '+error.message); }
}
function launch() {
  if(stopping) return;
  if(!args.length) { console.log('[runtime] Terminal-only workspace ready. Run the lesson commands in your terminal.'); return; }
  console.log('[runtime] Starting '+args.join(' '));
  child=spawn(args[0],args.slice(1),{cwd:'/workspace',stdio:'inherit',env:process.env,detached:true});
  child.on('error',error=>console.error('[runtime] '+error.message));
  child.on('exit',(code,signal)=>{console.log(`[runtime] App exited (${signal || code}). Edit a file to restart.`); if(restarting){restarting=false;launch();}});
}
function restart() {
  if(child && child.exitCode===null && child.signalCode===null){
    restarting=true;const target=child;signalGroup(target,'SIGTERM');
    setTimeout(()=>signalGroup(target,'SIGKILL'),1500).unref();
  } else launch();
}
fs.watch('/workspace',{recursive:true},(_event,name)=>{
  if(!args.length || !name || name.startsWith('node_modules') || name.startsWith('.git')) return;
  clearTimeout(timer); timer=setTimeout(restart,350);
});
process.on('SIGTERM',()=>{stopping=true;clearTimeout(timer);signalGroup(child,'SIGTERM');setTimeout(()=>process.exit(0),1600).unref();});
launch();
