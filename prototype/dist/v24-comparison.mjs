import {checkedNav,feeParts} from './v14-compute.mjs';
import {pathExperience,rollingExperience,percentile} from './v16-compute.mjs';
export const COMPARISON_METHOD='same-type-common-nav-end-v24-2026-12-27';
export const productFamily=p=>/联接/.test(p.name||'')?'联接':/ETF/.test(p.name||'')?'ETF':'其他';
export function comparisonWindows(calendar,asOf=calendar.at(-1)){
 const valid=calendar.filter(d=>d<=asOf);
 const end=new Date((valid.at(-1)||asOf)+'T00:00:00Z');end.setUTCFullYear(end.getUTCFullYear()-3);const from=end.toISOString().slice(0,10);
 return {year:{label:'近252交易日',dates:valid.slice(-253)},long:{label:'近三年',dates:valid.filter(d=>d>=from)}};
}
export function comparisonEntry(profile,adjusted,manifest,periods=comparisonWindows(manifest.calendar,manifest.asOf)){
 const c=checkedNav(adjusted,profile,manifest.calendar,manifest.asOf),map=new Map(c.ready?c.points:[]),windows={};
 for(const [key,w] of Object.entries(periods)){
  const dates=w.dates;if(!c.ready||dates.length<201||(key==='year'&&dates.length!==253)||dates.some(d=>!map.has(d))){windows[key]=null;continue;}
  const points=dates.map(d=>[d,map.get(d)]),s=pathExperience(points),rolling=rollingExperience(points,[63])[0];
  windows[key]={totalReturn:s.totalReturn,annualVol:s.annualVol,maxDrawdown:s.maxDrawdown,ulcer:s.ulcer,underwaterShare:s.underwaterShare,win63:rolling.ready?rolling.winShare:null};
 }
 return {code:profile.code,name:profile.name,navThrough:c.ready?c.to:null,unavailable:c.ready?null:c.reason,type:profile.type||'',family:productFamily(profile),indexCode:profile.trackingIndex?.code||'',indexName:profile.trackingIndex?.name||'',fee:feeParts(profile).two,windows};
}
export function comparisonGroup(catalogue,code,ui={},similar=[]){
 const target=catalogue?.funds?.[code];if(!target)return null;
 const scope=ui.peerScope||'type',family=ui.peerFamily||'all',period=ui.peerHorizon==='long'?'long':'year',candidates=new Set([code,...similar.map(x=>x.code)]);
 const members=Object.values(catalogue.funds).filter(x=>x.code===code||(scope==='index'?target.indexCode&&x.indexCode===target.indexCode:scope==='similar'?candidates.has(x.code):target.type&&x.type===target.type)).filter(x=>x.code===code||family==='all'||x.family===family);
 const rows=members.map(x=>({...x,...(x.windows?.[period]||{}),ready:Boolean(x.windows?.[period])})),current=rows.find(x=>x.code===code),statistics={};
 for(const [key,direction] of [['totalReturn','desc'],['annualVol','asc'],['maxDrawdown','asc'],['ulcer','asc'],['win63','desc'],['fee','asc']]){
  const others=rows.filter(x=>x.code!==code&&Number.isFinite(x[key])).map(x=>x[key]),all=rows.filter(x=>Number.isFinite(x[key])),value=current?.[key];
  const median=percentile(others,.5);statistics[key]={value:Number.isFinite(value)?value:null,difference:Number.isFinite(value)&&Number.isFinite(median)?value-median:null,median,p25:percentile(others,.25),p75:percentile(others,.75),others:others.length,n:all.length,rank:Number.isFinite(value)?1+all.filter(x=>direction==='desc'?x[key]>value+1e-12:x[key]<value-1e-12).length:null};
 }
 const sort=['totalReturn','annualVol','maxDrawdown','ulcer','fee'].includes(ui.peerSort)?ui.peerSort:'totalReturn',direction=sort==='totalReturn'?-1:1,q=String(ui.peerSearch||'').trim().toLowerCase();
 const filtered=rows.filter(x=>x.code!==code&&(!q||(x.name+x.code).toLowerCase().includes(q))).sort((a,b)=>{const af=Number.isFinite(a[sort]),bf=Number.isFinite(b[sort]);return Number(bf)-Number(af)||(af&&bf?(a[sort]-b[sort])*direction:0)||a.code.localeCompare(b.code);});
 const pages=Math.max(1,Math.ceil(filtered.length/25)),page=Math.max(0,Math.min(pages-1,Number.isInteger(ui.peerPage)?ui.peerPage:0));
 return {target:current,rows,statistics,scope,period,window:catalogue.windows[period],asOf:catalogue.asOf,comparisonCount:rows.length-1,complete:rows.filter(x=>x.ready).length,page,pages,filteredCount:filtered.length,visible:[current,...filtered.slice(page*25,(page+1)*25)],method:catalogue.method};
}
export function createComparisonStore(fetcher=fetch){
 const cache=new Map();
 async function read(path,version,source){
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),30000);
  try{
   const r=await fetcher(path,{credentials:'omit',referrerPolicy:'no-referrer',signal:ctl.signal,cache:version?'default':'no-cache'});
   if(!r.ok)throw Error('同类对比资料暂未读到，请重新读取');
   const d=await r.json();
   if(d?.schemaVersion!==1||d.method!==COMPARISON_METHOD||!d.funds||!d.windows?.year?.from||!d.windows?.long?.from||
      typeof d.version!=='string'||(version&&d.version!==version)||(source&&d.sourceVersion!==source)||
      !Object.entries(d.funds).every(([code,f])=>f?.code===code))throw Error('对比数据版本已变化，请刷新页面。');
   if(!Object.values(d.funds).some(x=>Number.isFinite(x.windows?.year?.totalReturn)))throw Error('缺少完整的共同净值区间，暂时无法排名。');
   return d;
  }catch(e){
   if(e.name==='AbortError'||e instanceof TypeError)throw Error('同类数据读取超时或连接中断，请重新读取。');
   throw e;
  }finally{clearTimeout(timer);}
 }
 function load(version=null,source=null){
  const key=(version||'all')+':'+(source||'');
  if(!cache.has(key)){
   const path=version?'./data/v24/initial-'+version+'.json':'./data/v24/peer-comparisons.json';
   const task=read(path,version,source).catch(e=>{
    if(cache.get(key)===task)cache.delete(key);
    if(version)return load(null,source);
    throw e;
   });
   cache.set(key,task);
  }
  return cache.get(key);
 }
 return {load,reset(){cache.clear();}};
}
