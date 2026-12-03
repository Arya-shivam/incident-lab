import test from 'node:test';
import assert from 'node:assert/strict';
import {safeWorkspacePath,permittedOrigin} from './security.js';

test('workspace paths cannot escape into host files or installed dependencies',()=>{
 for(const file of ['../.env','/etc/passwd','C:\\Users\\secret','src/../../.env','node_modules/pg/package.json','src/.git/config','src//server.mjs','src/./server.mjs','file\0.txt'])assert.throws(()=>safeWorkspacePath(file));
 assert.equal(safeWorkspacePath('src/orders/service.mjs'),'src/orders/service.mjs');
});
test('mutations and terminal handshakes reject every origin but the workbench itself',()=>{
 const host='127.0.0.1:5173';
 for(const origin of ['https://attacker.test','http://127.0.0.1.attacker.test:5173','http://localhost:5173','http://127.0.0.1:9999',`https://${host}`,'null','file:///tmp/index.html',undefined])assert.equal(permittedOrigin(origin,host,'http'),false);
 const preview='cdae3218-583c-400a-b2a5-8bfc558a21b4.localhost:4311';
 assert.equal(permittedOrigin(`http://${preview}`,preview,'http'),false);
 assert.equal(permittedOrigin(`http://${host}`,host,'http'),true);
});
