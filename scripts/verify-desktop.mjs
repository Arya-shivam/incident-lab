import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {copyFile, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';

const {catalog} = JSON.parse(await readFile('apps/desktop/assets/catalog.json','utf8'));
const dir = await mkdtemp(path.join(tmpdir(), 'incident-verify-'));
const exe = path.join(dir, 'Incident Lab.exe');
await copyFile('apps/desktop/build/Incident Lab.exe', exe);
async function wait(check, label) {
  for (let i=0; i<150; i++) {
    const value = await check();
    if (value) return value;
    await delay(150);
  }
  throw Error('Timeout waiting for ' + label);
}
async function verify(reopen) {
  const server = createServer().listen(0,'127.0.0.1');
  await once(server,'listening');
  const {port} = server.address();
  server.close();
  const child = spawn(exe, [], {cwd:dir, stdio:'inherit', env:{
    ...process.env, LOCALAPPDATA:dir, WEBVIEW2_USER_DATA_FOLDER:path.join(dir,'profile'),
    INCIDENT_LAB_VERIFY_PORT:String(port),
    DOCKER_HOST:'tcp://127.0.0.1:1', OPENAI_API_KEY:''
  }});
  let socket, js;
  try {
    const page = await wait(async () => {
      if(child.exitCode !== null) throw Error('Desktop exited early');
      try {
        const response = await fetch('http://127.0.0.1:'+port+'/json/list');
        const targets=await response.json(); return targets.find(t=>['page','webview'].includes(t.type));
      } catch (e) { if(e.cause?.code!=="ECONNREFUSED") console.log(e.message); return false}
    }, 'WebView2');
    socket = new WebSocket(page.webSocketDebuggerUrl);
    await once(socket,'open');
    let id=0;
    function call(method,params={}) {
      return new Promise((resolve,reject)=>{
        const key=++id;
        const timer=setTimeout(()=>reject(Error(method+' timed out')),8000);
        function receive(event) {
          const data=JSON.parse(event.data);
          if(data.id!==key) return;
          clearTimeout(timer);
          socket.removeEventListener('message',receive);
          if(data.error) reject(Error(data.error.message));
          else resolve(data.result);
        }
        socket.addEventListener('message',receive);
        socket.send(JSON.stringify({id:key,method,params}));
      });
    }
    js=async expression=>{
      const data=await call('Runtime.evaluate',{expression,returnByValue:true});
      if(data.exceptionDetails) throw Error(data.exceptionDetails.exception?.description || expression);
      return data.result.value;
    };
    const until=expr=>wait(()=>js(expr),expr);
    await until("document.querySelectorAll('article').length==="+catalog.domains.length);
    await until("!!document.querySelector('.update-control')");
    await js("document.querySelector('.update-control').click()");
    await until("document.querySelector('.update-panel')?.textContent.includes('Desktop updates')");
    await js("document.querySelector('.update-control').click()");
    await until("!!document.querySelector('.feature button')");
    await call('Input.dispatchKeyEvent',{type:'keyDown',key:'k',code:'KeyK',modifiers:2});
    await until("document.activeElement.type==='search'");
    await js("document.querySelector('.alert').click()");
    await until("!!document.querySelector('.desktop-brief h1')");
    await js("document.querySelector('.desktop-brief button').click()");
    await until("document.activeElement.classList.contains('alert')");
    await js("document.querySelector('.breakdown button').click()");
    await until("document.querySelectorAll('article').length==="+catalog.domains.filter(lab=>lab.difficulty==='Guided').length);
    await js("document.querySelector('.breakdown button').click()");
    await until("document.querySelectorAll('article').length==="+catalog.domains.length);
    for (const width of [720,800,1200]) {
      await call('Emulation.setDeviceMetricsOverride',{width,height:740,deviceScaleFactor:1,mobile:false});
      await delay(350);
      if(process.env.INCIDENT_LAB_CAPTURE && !reopen) {
        const {data}=await call('Page.captureScreenshot',{format:'png'});
        await writeFile(path.join(process.env.INCIDENT_LAB_CAPTURE,'dashboard-'+width+'.png'),Buffer.from(data,'base64'));
      }
      assert.ok(await js("document.documentElement.scrollWidth<=innerWidth && document.querySelector('.sidebar').getBoundingClientRect().right<=document.querySelector('.feature').getBoundingClientRect().left"),'Layout at '+width);
    }
    await call('Emulation.clearDeviceMetricsOverride');
    await js("document.querySelector('input').focus()");
    await call('Input.insertText',{text:catalog.domains[0].title});
    await until("document.querySelectorAll('article').length===1");
    for(const [i,card] of [catalog.domains[0],catalog.incidents[0]].entries()){
      if(i) { await js("document.querySelector('[data-view=incidents]').click()"); await until("!!document.querySelector('article #brief-"+card.id+"')"); }
      await until("document.getElementById('brief-"+card.id+"')!==null");
      await js("document.getElementById('brief-"+card.id+"').click()");
      await until("document.querySelector('.desktop-brief h1')?.textContent==="+JSON.stringify(card.title));
      await js("document.querySelector('.desktop-brief button').click()");
      await until("document.activeElement.id==='brief-"+card.id+"'");
    }
    await js("document.querySelector('[data-view=dashboard]').click()");
    await until("!!document.querySelector('.feature button')");
    assert.equal(await js("document.querySelector('.feature button').innerText.trim().split('·').pop().trim()"),reopen?'Resume coding':'Start coding');
    await js("document.querySelector('.feature button').click()");
    await until("!!document.querySelector('.monaco-editor textarea')");
    if(!reopen){
      await js("document.querySelector('.monaco-editor textarea').focus()");
      await call('Input.insertText',{text:'// persistedDraft\n'});
      await until("document.querySelector('[role=status]').textContent==='Saved locally'");
    }
    await until("document.querySelector('.view-lines')?.textContent.includes('persistedDraft')");
    await call('Page.setDownloadBehavior',{behavior:'allow',downloadPath:dir});
    if(reopen){
      await js("document.querySelector('.desktop-toolbar button').click()");
      const file=await wait(()=>readFile(path.join(dir,'main.go'),'utf8').catch(()=>false),'export');
      assert.equal(file,await js("localStorage.getItem('incident-lab.go-draft.v1')"));
    }
    console.log(reopen?'Reopen and export passed':'Search, briefs, focus and Monaco editing passed');
  } catch(error) {
    if(js) console.error(await js('document.body.innerText.slice(0,400)').catch(()=>null));
    throw error;
  } finally {
    socket?.close();
    if(child.exitCode===null) {
      const exit=once(child,'exit');
      child.kill();
      await exit;
    }
    await delay(1200);
  }
}
try {
  await verify(false);
  await verify(true);
} finally {
  await rm(dir,{recursive:true,force:true,maxRetries:6,retryDelay:300});
}
