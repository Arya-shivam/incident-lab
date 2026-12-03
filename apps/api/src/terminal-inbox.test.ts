import test from 'node:test';
import assert from 'node:assert/strict';
import {TerminalInbox} from './terminal-inbox.js';
test('commands typed before the shell is ready are delivered once in order',()=>{
 const inbox=new TerminalInbox(),received:string[]=[];
 inbox.push('resize:120x30');inbox.push('printf first\\n');
 inbox.attach(message=>received.push(message));inbox.push('printf second\\n');
 assert.deepEqual(received,['resize:120x30','printf first\\n','printf second\\n']);
});
test('a disconnected terminal never replays commands into a late shell',()=>{
 const inbox=new TerminalInbox(),received:string[]=[];
 inbox.push('rm working-file');inbox.close();inbox.attach(message=>received.push(message));inbox.push('another command');
 assert.deepEqual(received,[]);
});
test('startup input is bounded before an unresponsive shell can consume it',()=>{
 const inbox=new TerminalInbox();
 assert.throws(()=>inbox.push('x'.repeat(65537)),/64 KiB/);
});
