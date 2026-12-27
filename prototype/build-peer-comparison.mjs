// Derive comparable periods from accepted NAV series, never the calendar alone.
import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {checkedNav} from './dist/v14-compute.mjs';
import {comparisonEntry,comparisonWindows,COMPARISON_METHOD} from './dist/v24-comparison.mjs';
const ROOT=path.dirname(path.dirname(fileURLToPath(import.meta.url)));

// Each validated range is continuous. At least two funds of one type must
// cover the entire trailing year, including its starting NAV and endpoint.
export function commonEnd(calendar,asOf,ranges){
 const dates=calendar.filter(d=>d<=asOf),index=new Map(dates.map((d,i)=>[d,i]));
 const groups=new Map();
 for(const {type,from,to:lastDate} of ranges){
  const to=lastDate>dates.at(-1)?dates.at(-1):lastDate;
  if(!type||!index.has(from)||!index.has(to))continue;
  const start=index.get(from)+252,end=index.get(to);
  if(start>end)continue;
  if(!groups.has(type))groups.set(type,new Int32Array(dates.length+1));
  const changes=groups.get(type);
  changes[start]++;changes[end+1]--;
 }
 let last=-1;
 for(const changes of groups.values()){
  let count=0;
  for(let i=0;i<dates.length;i++)if((count+=changes[i])>=2)last=Math.max(last,i);
 }
 if(last<0)throw Error('No complete shared 252-return window; refusing to publish empty comparisons');
 return dates[last];
}

export async function buildPeerComparison({root=ROOT}={}){
 const started=Date.now(),base=path.join(root,'prototype/dist/data');
 const read=async p=>JSON.parse(await readFile(path.join(base,p),'utf8'));
 const manifest=await read('v14/manifest.json'),funds={},ranges=[];
 async function scan(visit){
  for(let i=0;i<100;i++){
   const shard=String(i).padStart(2,'0'),[profiles,nav]=await Promise.all([read('v10/foundation/funds/'+shard+'.json'),read('v14/nav/'+shard+'.json')]);
   if(nav.version!==manifest.version)throw Error('Comparison requires a single accepted NAV version');
   for(const p of profiles.cards)visit(p,nav.funds[p.code]);
  }
 }
 await scan((p,nav)=>{
  const c=checkedNav(nav,p,manifest.calendar,manifest.asOf);
  if(c.ready)ranges.push({type:p.type,from:c.from,to:c.to});
 });
 const asOf=commonEnd(manifest.calendar,manifest.asOf,ranges);
 const periods=comparisonWindows(manifest.calendar,asOf);
 await scan((p,nav)=>{funds[p.code]=comparisonEntry(p,nav,manifest,periods);});
 const windows=Object.fromEntries(Object.entries(periods).map(([k,w])=>[k,{label:w.label,from:w.dates[0],to:w.dates.at(-1),observations:w.dates.length-1}]));
 const yearReady=Object.values(funds).filter(x=>x.windows.year).length,longReady=Object.values(funds).filter(x=>x.windows.long).length;
 if(yearReady<2||(!longReady&&periods.long.dates.length>=201))throw Error('Empty comparison window; retaining the last release');
 const version=createHash('sha256').update(COMPARISON_METHOD+manifest.version+asOf+JSON.stringify(funds)).digest('hex').slice(0,16);
 const data={schemaVersion:1,method:COMPARISON_METHOD,version,sourceVersion:manifest.version,sourceAsOf:manifest.asOf,asOf,windows,funds,builtAt:new Date().toISOString()};
 const out=path.join(base,'v24');await mkdir(out,{recursive:true});
 const file=path.join(out,'peer-comparisons.json');
 await writeFile(file+'.tmp',JSON.stringify(data)+'\n');await rename(file+'.tmp',file);
 return {version,sourceVersion:manifest.version,asOf,funds:Object.keys(funds).length,yearReady,longReady,seconds:(Date.now()-started)/1000};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))console.log(JSON.stringify(await buildPeerComparison()));
