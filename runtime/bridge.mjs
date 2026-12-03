import fs from 'node:fs/promises';
import path from 'node:path';
const root = '/workspace';
const maxBytes = 512 * 1024;
function relative(value) {
  if (typeof value !== 'string' || !value || value.includes('\\') || value.includes('\0') || path.posix.isAbsolute(value)) throw new Error('Invalid workspace path');
  const segments = value.split('/');
  if (segments.some(p => !p || p === '.' || p === '..' || p === 'node_modules' || p === '.git')) throw new Error('Path is outside editable workspace');
  return value;
}
async function safe(value) {
  const file = path.join(root, relative(value));
  const resolved = await fs.realpath(file);
  if (!resolved.startsWith(root + '/')) throw new Error('Symlink leaves workspace');
  if (!(await fs.stat(resolved)).isFile()) throw new Error('Not a regular file');
  if ((await fs.stat(resolved)).size > maxBytes) throw new Error('File exceeds 512 KiB');
  return resolved;
}
async function walk(dir = root, result = []) {
  for (const item of await fs.readdir(dir, {withFileTypes:true})) {
    if (['node_modules','.git'].includes(item.name) || item.isSymbolicLink()) continue;
    const full = path.join(dir,item.name);
    if (item.isDirectory()) await walk(full,result);
    else if(item.isFile()) result.push({path:path.relative(root,full).split(path.sep).join('/'),size:(await fs.stat(full)).size});
    if(result.length > 500) throw new Error('Workspace exceeds 500 files');
  }
  return result.sort((a,b)=>a.path.localeCompare(b.path));
}
async function main() {
  const input = JSON.parse(Buffer.from(process.argv[2] || '', 'base64').toString('utf8'));
  if(input.op === 'list') return await walk();
  if(input.op === 'read') return {path:input.path,content:await fs.readFile(await safe(input.path),'utf8')};
  if(input.op === 'write') {
    if(typeof input.content !== 'string' || Buffer.byteLength(input.content) > maxBytes) throw new Error('Content exceeds 512 KiB');
    const file = await safe(input.path);
    await fs.writeFile(file,input.content,'utf8');
    return {path:input.path,content:input.content};
  }
  if(input.op === 'snapshot') {
    const result = {};
    for(const item of await walk()) {
      const file = await safe(item.path);
      if(item.size > maxBytes) throw new Error('Snapshot file exceeds 512 KiB');
      result[item.path] = (await fs.readFile(file)).toString('base64');
    }
    if(Buffer.byteLength(JSON.stringify(result)) > 8*1024*1024) throw new Error('Snapshot exceeds 8 MiB');
    return result;
  }
  if(input.op === 'search') {
    if(typeof input.query !== 'string' || input.query.length < 2 || input.query.length > 200) throw new Error('Search needs 2–200 characters');
    const matches = [];
    for(const item of await walk()) {
      if(item.size > maxBytes) continue;
      const content = await fs.readFile(await safe(item.path),'utf8');
      content.split('\n').forEach((line,index)=>{if(matches.length<80 && line.toLowerCase().includes(input.query.toLowerCase())) matches.push({path:item.path,line:index+1,text:line.slice(0,400)});});
    }
    return matches;
  }
  throw new Error('Unsupported file operation');
}
try { console.log(JSON.stringify(await main())); } catch(error) { console.error(JSON.stringify({error:error.message})); process.exitCode=1; }
