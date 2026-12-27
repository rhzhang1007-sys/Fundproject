import test from 'node:test';
import assert from 'node:assert/strict';
import {createV7Store} from '../dist/v14-store.mjs';

const codes=['510500','512480','512010','159928','512660','516160','512800','515220','512980'];
function simulate(failures){
 const counts=new Map();
 let active=0,peak=0;
 const store=createV7Store(async url=>{
  active++;peak=Math.max(peak,active);
  const n=(counts.get(url)||0)+1;
  counts.set(url,n);
  await new Promise(resolve=>setTimeout(resolve,1));
  active--;
  if(url.endsWith('/nav/80.json')&&n<=failures)throw new DOMException('Fetch is aborted','AbortError');
  const value=url.endsWith('manifest.json')?
   {schemaVersion:1,method:'test',version:'one',calendar:[],sourceVersion:'one'}:
   {version:'one',sourceVersion:'one',funds:Object.fromEntries(codes.map(code=>[code,{code}]))};
  return {ok:true,json:async()=>value};
 });
 return {store,counts,peak:()=>peak};
}
test('limit parallel requests, share shards and retry only a timed-out shard',async()=>{
 const {store,counts,peak}=simulate(1);
 const result=await store.load(codes);
 assert.equal(Object.keys(result.funds).length,9);
 assert.equal(peak(),4);
 assert.equal(counts.get('./data/v14/nav/80.json'),2);
 assert.equal([...counts.values()].filter(n=>n>1).length,1);
});
test('manual retry after a second timeout reuses successful shards',async()=>{
 const {store,counts}=simulate(2);
 await assert.rejects(store.load(codes),{name:'AbortError'});
 const result=await store.load(codes);
 assert.equal(Object.keys(result.funds).length,9);
 assert.equal(counts.get('./data/v14/nav/80.json'),3);
 assert.equal(counts.get('./data/v14/nav/00.json'),1);
 store.reset();
 await store.load(codes);
 assert.equal(counts.get('./data/v14/nav/00.json'),2);
});
