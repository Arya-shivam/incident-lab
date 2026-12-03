import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {clusterName} from './kubernetes.js';

test('cluster ownership rejects names and paths that could target unrelated infrastructure',()=>{
 for(const value of ['production','kind-production','../cluster','a'.repeat(36),'--name=production',''])assert.throws(()=>clusterName(value));
});
test('different attempt identities cannot resolve to the same owned cluster',()=>{
 const first=clusterName(randomUUID()),second=clusterName(randomUUID());
 assert.match(first,/^il-[a-f0-9-]+$/);assert.match(second,/^il-[a-f0-9-]+$/);
 assert.notEqual(first,second);
});
