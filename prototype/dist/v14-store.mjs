import {objectShard} from './v10-objects.mjs';
import {createDataFetcher} from './data-source.mjs';
import {PUBLIC_DATA_BASE,isRemoteBlocked,markRemoteFailed,markRemoteOk} from './v09-public-data.mjs';
export function createV7Store(fetcher=fetch,initial=null,quick=null){
 const fetchJSON=createDataFetcher({fetcher}),useCircuit=fetcher===fetch;
 const cache=new Map(),local='./data/v14/',remote=PUBLIC_DATA_BASE+'v14/';let chosen;
 // Count time only after the request gets a slot, not while it waits in line.
 const pending=[];
 let active=0;
 async function limited(fn){
  if(active<4)active++;
  else await new Promise(resolve=>pending.push(resolve));
  try{return await fn();}
  finally{if(pending.length)pending.shift()();else active--;}
 }
 async function request(base,path){
  const isRemote=base===remote,manifest=path==='manifest.json';
  const timeout=manifest?(isRemote?2500:15000):25000;
  for(let attempt=0;;attempt++){
   const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),attempt?45000:timeout);
   try{
    const r=await fetchJSON(base+path,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:ctl.signal});
    if(!r.ok)throw Error('本次分析数据尚未接入');
    const data=await r.json();
    if(useCircuit&&isRemote)markRemoteOk();
    return data;
   }catch(e){
    const transient=e?.name==='AbortError'||e instanceof TypeError;
    if(useCircuit&&isRemote&&transient)markRemoteFailed(Date.now(),e?.name==='AbortError');
    if(!transient||isRemote||manifest||attempt)throw e;
   }finally{clearTimeout(timer);}
  }
 }
 function read(base,path){
  const key=base+path;
  if(!cache.has(key)){
   const entry=limited(()=>request(base,path)).catch(e=>{
    if(cache.get(key)===entry)cache.delete(key);
    throw e;
   });
   cache.set(key,entry);
  }
  return cache.get(key);
 }
 const valid=m=>m?.schemaVersion===1&&typeof m.version==='string'&&Array.isArray(m.calendar)&&m.method;
 async function choose(){if(!chosen)chosen=(async()=>{if(useCircuit&&isRemoteBlocked()){const l=await read(local,'manifest.json').catch(()=>null);if(valid(l))return {base:local,manifest:l};}
  const [a,b]=await Promise.allSettled([read(local,'manifest.json'),useCircuit&&isRemoteBlocked()?Promise.reject(Error('remote-blocked')):read(remote,'manifest.json')]),l=a.status==='fulfilled'&&valid(a.value)?a.value:null,r=b.status==='fulfilled'&&valid(b.value)?b.value:null;
  if(r&&(!l||(r.withAdjustedHistory??0)>=(l.withAdjustedHistory??0)&&r.method===l.method&&(r.asOf>l.asOf||r.asOf===l.asOf&&r.builtAt>l.builtAt)))return {base:remote,manifest:r};if(l)return {base:local,manifest:l};if(r)return {base:remote,manifest:r};throw Error('本次分析数据尚未接入');})();return chosen;}
 async function loadAt(codes,{base,manifest}){const funds={};await Promise.all(codes.map(async code=>{const k=objectShard(code),[a,b,c]=await Promise.all([read(base,'funds/'+k+'.json'),read(base,'nav/'+k+'.json'),read(base,'holdings/'+k+'.json')]);if([a,b,c].some(x=>x.version!==manifest.version||!x.funds))throw Error('分析数据正在更新，请重新读取');funds[code]={...a.funds[code],adjusted:b.funds[code],detailPeriods:c.funds[code]?.periods||[]};}));
  let research={funds:{}};try{const m=await read(base,'../v16/manifest.json');if(m.sourceVersion===manifest.version){const entries=await Promise.all([...new Set(codes.map(objectShard))].map(k=>read(base,'../v16/'+k+'.json')));if(entries.every(x=>x.version===m.version&&x.sourceVersion===manifest.version))research={manifest:m,funds:Object.assign({},...entries.map(x=>x.funds))};}}catch{}if(base===remote&&!research.manifest)throw Error('分析与研究数据版本尚未匹配');return {manifest,funds,research};}
 let useInitial=!!(valid(initial?.manifest)&&initial.research?.manifest?.sourceVersion===initial.manifest.version);
 async function load(codes){
  if(useInitial){
   const absent=codes.filter(code=>!initial.funds[code]||!initial.research.funds[code]);
   if(quick)await Promise.all(absent.map(code=>limited(async()=>{
    const row=await quick(code);
    if(row?.[0]&&row[1]){initial.funds[code]=row[0];initial.research.funds[code]=row[1];}
   })));
   const missing=absent.filter(code=>!initial.funds[code]||!initial.research.funds[code]);
   if(!missing.length)return initial;
   const other=await loadAt(missing,{base:local,manifest:initial.manifest});
   if(other.research.manifest&&other.research.manifest.version!==initial.research.manifest.version)throw Error('研究数据已更新，请刷新页面。');
   return {manifest:initial.manifest,funds:{...initial.funds,...other.funds},
    research:{manifest:initial.research.manifest,funds:{...initial.research.funds,...other.research.funds}}};
  }
  const selection=await choose();try{return await loadAt(codes,selection);}catch(e){if(selection.base===local)throw e;const manifest=await read(local,'manifest.json');if(!valid(manifest))throw e;chosen=Promise.resolve({base:local,manifest});return loadAt(codes,{base:local,manifest});}}
 return {load,reset(){cache.clear();chosen=null;useInitial=false;}};
}
