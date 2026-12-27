import {apiURL} from './service-api.mjs';
import {fetchData} from './data-source.mjs';
import {safeUrl} from './core.mjs';
import {sourceCadence,sourceHighlights,sortSources} from './research.mjs';
import {normalizeAmounts,holdingsModel,eventSelection,selectionModel} from './v08-model.mjs';
import {currentCatalog} from './v08-catalog.mjs';
import {EMPTY_ANALYTICS} from './diagnostics.mjs';
import {createGraph} from './v08-graph.mjs';
import {createLibrary} from './v08-library.mjs';
import {requestAI,postMaterials,uniquePosts} from './v08-ai.mjs';
import {loadPublicData,mergePosts} from './v09-public-data.mjs';
import {validateRelations,createObjectStore,profileMarkup,profileSources,objectIdentity,objectShard} from './v10-objects.mjs';
import {validateTargets} from './v13-analysis.mjs';
import {renderAnalysisV16} from './v16-analysis.mjs';
import {researchMaterials,selectResearchMaterials,moduleById} from './v16-analysis-model.mjs';
import {initializeHoldings} from './initial-holdings.mjs';
import {discussionIds,discussionRows,readableDiscussionDay} from './portfolio-discussion.mjs';
import {renderGuide} from './v15-guide.mjs';
import {icon,strongText} from './v15-ui.mjs';
import {createAIJobs} from './v15-ai-jobs.mjs';
import {aiResultBody,recentAIResult,recentAIKey} from './ai-result-view.mjs';
import {fitTextMaterials} from './material-budget.mjs';
import {analyzeEvents,eventBody} from './v15-news.mjs';
import {createV7Store} from './v14-store.mjs';
import {createComparisonStore} from './v24-comparison.mjs';
import {portfolioAlerts,classifyEventAlert,isPrimaryEntityForEvent,directionLabel} from './v25-alerts.mjs';
const startNode=document.getElementById('public-start');
const start=startNode?JSON.parse(startNode.textContent):null;
startNode?.remove();
const quickCache=new Map();
async function quick(kind,code){
 const part=code.slice(-3);
 if(!start?.quick?.[kind]?.includes(part)||!globalThis.DecompressionStream||location.protocol==='file:')return;
 const path='./data/quick/'+kind+'/'+part+'.bin';
 if(!quickCache.has(path))quickCache.set(path,(async()=>{
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),10000);
  try{
   const response=await fetch(path,{signal:ctl.signal,credentials:'omit',referrerPolicy:'no-referrer'});
   if(!response.ok||!response.body)throw Error('Missing compact data');
   const file=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json();
   if(file.revision!==start.revision)throw Error('Stale compact data');
   return file.rows;
  }finally{clearTimeout(timer);}
 })().catch(()=>{quickCache.delete(path);return {};}));
 return (await quickCache.get(path))[code];
}
const objectStore=createObjectStore(),v7Store=createV7Store(fetch,start?.analysis,code=>quick('analysis',code)),comparisonStore=createComparisonStore();
const objectCards=new Map();
const objectResources=new Map(),objectJobs=new Map();
const objectActivities=new Map();
const activityFiles=new Map(),activityRemote=new Set(),localForumJobs=new Map(),localForumStatus=new Map();
const $=s=>document.querySelector(s),h=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pct=v=>Number.isFinite(v)?v.toFixed(2)+'%':'—',cash=v=>Number.isFinite(v)?'¥'+v.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2}):'—';
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Shanghai'});
const read=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d;}catch{return d;}};
const put=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true;}catch{toast('保存失败，请导出备份');return false;}};
const btn=(act,label,id='',cls='v7-btn')=>`<button type="button" class="${cls}" data-act="${act}" data-id="${h(id)}">${label}</button>`;
const ext=(url,label)=>safeUrl(url)?`<a class="v7-link" href="${h(safeUrl(url))}" target="_blank" rel="noopener noreferrer">${h(label)}</a>`:'';
const opts=(list,value)=>list.map(([id,name])=>`<option value="${h(id)}" ${id===value?'selected':''}>${h(name)}</option>`).join('');
const NAV=[['holdings','我的持仓','layers'],['analysis','持仓分析','chart'],['news','事件时间轴','calendar'],['sources','公共资料库','file'],['discussion','帖子与评论','message'],['library','我的资料库','folder'],['settings','设置','gear']];
function startingAccount(){try{return initializeHoldings(localStorage);}catch{return read('zhijian-holdings-v08',initializeHoldings({getItem:()=>null,setItem:()=>{}}));}}
const S={view:'holdings',account:startingAccount(),cfg:read('zhijian-v07-cfg',{url:'',key:'',model:''}),focus:'portfolio',detail:'portfolio',analysis:'portfolio',analysisFund:'',timelineScope:'related',timelineAlertsOnly:false,alertFilter:'all',readAlerts:new Set(Array.isArray(read('zhijian-read-alerts-v25',[]))?read('zhijian-read-alerts-v25',[]):[]),goal:read('zhijian-targets-v13',null),sourcePage:0,newsPage:0,forumDay:new Date(Date.now()-86400000).toLocaleDateString('sv-SE',{timeZone:'Asia/Shanghai'}),timelineMode:'fund',timelineId:'',timelineSearch:'',older:false,sourceId:'',sourceQuery:'',discussionId:'',discussionSearch:'',bounds:read('zhijian-boundaries-v08',{fund:null,company:null,loss:null}),selected:new Set(),forumSelected:new Set(),ai:null,aiQuestions:{},analysisModule:'overlap',overlapMode:'portfolio',overlapA:'',overlapB:'',historyScope:'portfolio',analysisAIOpen:false,analysisPeer:''};
function currentTheme(){return document.documentElement.dataset.theme==='dark'?'dark':'light';}
function setTheme(next){const mode=next==='dark'?'dark':'light';document.documentElement.dataset.theme=mode;try{localStorage.setItem('zhijian-theme-v25',mode);}catch{}const btnEl=$('#v25-theme-toggle');if(btnEl)btnEl.title=mode==='dark'?'切换浅色主题':'切换深色主题';}
function currentAlerts(){return portfolioAlerts(D.events,model(),today(),{readIds:S.readAlerts});}
function persistReadAlerts(){const arr=[...S.readAlerts].slice(-400);S.readAlerts=new Set(arr);try{localStorage.setItem('zhijian-read-alerts-v25',JSON.stringify(arr));}catch{}}
function markAlertsRead(ids){let changed=false;for(const id of ids||[]){if(id&&!S.readAlerts.has(id)){S.readAlerts.add(id);changed=true;}}if(changed)persistReadAlerts();return changed;}
function markObjectAlertRead(oid){const a=currentAlerts().byObject.get(oid);if(!a)return false;return markAlertsRead(a.relatedIds||[a.id]);}
function markEventAlertRead(eventId){const found=currentAlerts().items.find(x=>x.id===eventId||(x.relatedIds||[]).includes(eventId));return markAlertsRead(found?.relatedIds||[eventId]);}
const D={funds:[],reference:{funds:[],nodes:[],edges:[],sources:[]},events:[],analytics:EMPTY_ANALYTICS,forum:{records:[],metrics:[]},stocks:[],industry:[],archivedEvents:[],timelineOptions:{fund:[],company:[]},worldStocks:null,market:{boards:[],valuations:[]}};
S.accountLoading=Boolean(S.account.items?.length);
S.cfg.mode??=(S.cfg.url&&S.cfg.key&&S.cfg.model?'custom':'shared');
let readingBatch=read('zhijian-forum-reading-v20',null),readerPoll=0;
let L1,graph,library,aiJobs,editingRows=[],addingFund=null,loadingSearch=0;
D.sourceOptions=[];D.discussionOptions={fund:[],company:[]};
async function ensureObject(id){if(!id)return null;if(objectCards.has(id))return objectCards.get(id);if(!objectJobs.has(id))objectJobs.set(id,(async()=>{const {kind,code}=objectIdentity(id);if(kind==='fund'){const seed=start?.objects[id]||await quick('home',code);
 const [card,relation,resources,observations,dailyFactors,extra]=seed?
  [seed.card,validateRelations(seed.relation,code),seed.resources,seed.observations,seed.dailyFactors,{funds:{[code]:seed.extra}}]:
  await Promise.all([objectStore.card(id).catch(()=>null),objectStore.relations(code).catch(()=>({loadFailed:true})),objectStore.resources(id).catch(()=>[]),objectStore.observations(code).catch(()=>null),objectStore.factors(code).catch(()=>null),get('data/v13/funds/'+objectShard(code)+'.json',{funds:{}}).catch(()=>({funds:{}}))]);if(!card&&(!relation||relation.loadFailed))throw Error('资料暂时无法读取');const profile=card||{id,kind:'fund',code,name:S.account.items?.find(x=>x.code===code)?.name||code,type:''};if((profile.name+' '+(profile.type||'')).includes('联接'))profile.referencedTarget=await objectStore.target(code).catch(()=>null);profile.holdingExtra=extra?.funds?.[code];profile.dailyFactors=dailyFactors;for(const r of resources)if(r.navObservation&&observations){r.navObservation=observations;r.period=observations?.snapshot?.date||r.period;}let f=D.funds.find(f=>f.code===code);if(!f){f={id,code,name:profile.name,type:profile.type||'',holdings:[],disclosure:null};D.funds.push(f);}Object.assign(f,{profile,loadFailed:false,observations,manager:profile.managerCompany||f.manager,indexName:profile.trackingIndex?.name||f.indexName},relation||{});if(card&&!relation?.loadFailed)objectCards.set(id,profile);objectResources.set(id,resources);return profile;}const [card,resources]=start?.objects[id]?[start.objects[id].card,start.objects[id].resources||[]]:await Promise.all([objectStore.card(id),objectStore.resources(id).catch(()=>[])]);const i=D.stocks.findIndex(x=>x.code===card.code);if(i<0)D.stocks.push(card);else D.stocks[i]={...D.stocks[i],...card};objectCards.set(id,card);objectResources.set(id,resources);return card;})().finally(()=>objectJobs.delete(id)));return objectJobs.get(id);}
function applyActivity(id,data,latest){if(latest?.lastCheckedAt)D.eventUpdatedAt=[D.eventUpdatedAt,latest.lastCheckedAt].filter(Boolean).sort().at(-1);const prev=objectActivities.get(id)||{news:[],forum:{}},base=data?.objects?.[id]||prev,value={...base,news:[...new Map([...(prev.news||[]),...(data?.objects?.[id]?.news||[]),...(latest?.objects?.[id]?.news||[])].map(x=>[x.id,x])).values()],forum:data?.objects?.[id]?.forum||prev.forum||{}};objectActivities.set(id,value);D.events=[...new Map([...D.events,...(value.news||[])].map(x=>[x.id,x])).values()];const forum=value.forum||{};for(const key of ['records','metrics','claims']){D.forum[key]=[...(D.forum[key]||[]).filter(x=>x.objectId!==id),...(key==='records'?mergePosts((D.forum.records||[]).filter(x=>x.objectId===id),forum.records||[]):forum[key]||[])];}}
const activityWatchers=new Map();
function refreshActivityShard(path,local,id){const set=activityWatchers.get(path)||new Set();set.add(id);activityWatchers.set(path,set);if(activityRemote.has(path))return;activityRemote.add(path);loadPublicData(path,local,{timeout:2500}).then(merged=>{if(!merged||merged===local)return;activityFiles.set(path,Promise.resolve(merged));const isNews=path.startsWith('v12/news/');for(const oid of activityWatchers.get(path)||[])applyActivity(oid,isNews?null:merged,isNews?merged:null);if(['holdings','news','sources','discussion'].includes(S.view)&&!$('#v7-dialog').open&&!/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName||''))render();}).catch(()=>{});}
async function loadActivity(id){if(!id)return;const {kind,code}=objectIdentity(id),shard=objectShard(code),path=`v10/activity/${kind}s/${shard}.json`,newsPath=`v12/news/${kind}s/${shard}.json`;if(!activityFiles.has(path))activityFiles.set(path,get('data/'+path,{objects:{}}));if(!activityFiles.has(newsPath))activityFiles.set(newsPath,get('data/'+newsPath,{objects:{}}));const [data,latest]=await Promise.all([activityFiles.get(path),activityFiles.get(newsPath)]);applyActivity(id,data,latest);refreshActivityShard(path,data,id);refreshActivityShard(newsPath,latest,id);}
async function loadObjectStreams(id){if(!id)return;await ensureObject(id).catch(()=>{});const fund=D.funds.find(x=>x.id===id);await Promise.allSettled([id,...(fund?.holdings||[]).map(x=>'stock'+x.code)].map(loadActivity));}
let accountGeneration=0,streamsGeneration=-1;
async function loadStreams(){
 if(S.accountLoading||streamsGeneration===accountGeneration||location.protocol==='file:')return;
 const generation=streamsGeneration=accountGeneration;
 refreshPublicStreams().catch(()=>{});
 if(start){
  const news=await get('data/start-news.json',[]);
  D.events=[...new Map([...D.events,...news].map(x=>[x.id,x])).values()];
  if(['news','sources'].includes(S.view))render();
 }
 const m=model(),ids=[...new Set([...m.funds,...m.companies].map(x=>x.id))];
 // Avoid flooding the connection with unrelated news and discussion shards.
 async function worker(){
  while(ids.length&&generation===accountGeneration){
   const id=ids.shift();
   await Promise.allSettled([loadActivity(id),ensureObject(id)]);
  }
 }
 await Promise.all(Array.from({length:4},worker));
 if(generation===accountGeneration&&['holdings','news','sources','discussion'].includes(S.view))render();
}
async function loadAccountObjects(){
 const generation=++accountGeneration;
 S.accountLoading=true;
 const items=[...(S.account.items||[])],failed=[];
 async function worker(){
  while(items.length&&generation===accountGeneration){
   const {code}=items.shift();
   try{await ensureObject('fund'+code);if(D.funds.find(f=>f.code===code)?.loadFailed)failed.push(code);}
   catch{failed.push(code);}
  }
 }
 await Promise.all(Array.from({length:4},worker));
 if(generation!==accountGeneration)return;
 S.accountLoading=false;D.missingFunds=failed;
 const m=model(),covered=start&&m.funds.every(f=>start.objects[f.id]);
 if(covered)for(const c of m.companies)if(start.objects[c.id])await ensureObject(c.id);
 if(generation!==accountGeneration)return;
 D.alertStatus=covered||!start?'ready':'pending';
 if(['holdings','analysis','news','sources','discussion'].includes(S.view))render();
 if(['news','sources','discussion'].includes(S.view)||(!start&&S.view==='holdings'))loadStreams();
 if(start&&!covered&&!failed.length){
  const rows=await get('data/holdings-alerts.json',null);
  if(generation!==accountGeneration)return;
  D.alertStatus=Array.isArray(rows)?'ready':'failed';
  if(Array.isArray(rows)){
   const codes=new Set([...m.funds,...m.companies].map(x=>x.code));
   const related=rows.filter(e=>(e.entities?.length?e.entities.map(x=>x.code):e.entityCodes||[e.entityCode]).some(c=>codes.has(c)));
   D.events=[...new Map([...D.events,...related].map(e=>[e.id,e])).values()];
  }
  if(S.view==='holdings')render();
 }
}
function allSourceRows(){const notices=D.events.filter(e=>e.kind==='公告').map(e=>({id:'document-'+e.id,title:e.title,entities:(e.entities||[]).map(t=>t.kind+t.code),publisher:e.source,kind:'disclosure',cadence:'news',publishedAt:e.date,url:e.url,contentCoverage:'link-only',summary:''}));return [...new Map([...D.reference.sources,...notices,...[...objectCards.values()].flatMap(profileSources),...[...objectResources.values()].flat()].map(x=>[x.id,x])).values()];}
async function searchObjects(input,prefix,mode){const q=input.value;const kind=mode==='company'?'stock':mode==='fund'?'fund':null;const found=await objectStore.search(q,kind);if(!input.isConnected||input.value!==q)return;if(prefix==='source')D.sourceOptions=found;else if(prefix==='timeline')D.timelineOptions[mode]=found;else D.discussionOptions[mode]=found;const select=document.querySelector(prefix==='source'?'#source-object':`[data-${prefix}-object]`);const selected=prefix==='source'?S.sourceId:prefix==='timeline'?S.timelineId:S.discussionId;select.innerHTML='<option value=>选择对象</option>'+opts([...new Map([...(prefix==='source'?model().funds:objectList(mode)),...found].map(x=>[x.id,x])).values()].map(x=>[x.id,x.name+' · '+x.code]),selected);return found;}
const model=()=>holdingsModel(S.account,D.funds);
const analysisModel=model;
function catalog(){const m=model();return currentCatalog({funds:m.funds,builtAt:D.builtAt},[],D.reference);}
function toast(t){$('#v7-toast').textContent=t;$('#v7-toast').classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#v7-toast').classList.remove('show'),2800);}
function dialog(title,html){$('#v7-dlg-title').textContent=title;$('#v7-dlg-body').innerHTML=html;if(!$('#v7-dialog').open)$('#v7-dialog').showModal();}
function close(){$('#v7-dialog').close();}
async function boot(){
 const [p,e,c,a,f,anchors,reference,industry,market,marketEvidence,feeData]=await Promise.all([get('data/v07/portfolio.json'),Promise.resolve({events:[]}),get('data/catalog.json'),get('data/analytics.json',EMPTY_ANALYTICS),get('data/v08/forum.json',{records:[],metrics:[]}),get('data/v08/evidence.json',{sources:[]}),get('data/v08/reference.json',{stocks:[]}),get('data/v09/industry.json',{records:[]}),start?Promise.resolve(null):get('data/v09/market-daily.json',{boards:[],valuations:[]}),get('data/v11/market.json',{calendar:{dates:[]},indices:{series:{}}}),start?Promise.resolve({indexes:{}}):get('data/v13/fee-comparison.json',{indexes:{}})]);
 const review=await get('data/v13/source-review.json',{excluded:[]});D.excludedEvents=review.excluded;
 D.funds=p.funds;D.builtAt=p.builtAt;D.events=start?.events||e.events||[];D.eventUpdatedAt=start?.checked;D.reference={...c,sources:[...c.sources,...anchors.sources]};D.analytics={...a,feeGroups:feeData.indexes,feesBuiltAt:feeData.builtAt,asOf:new Date(Date.now()-86400000).toLocaleDateString('sv-SE',{timeZone:'Asia/Shanghai'}),calendar:marketEvidence.calendar.dates,indices:[...(a.indices||[]),...Object.values(marketEvidence.indices.series||{}).filter(x=>!(a.indices||[]).some(i=>i.id===x.id)).map(x=>({...x,verified:false,basis:'price-index-observation'}))]};D.forum=f;const readyPosts=await get('data/v17/initial-streams.json',{records:[]});D.forum.records=mergePosts(D.forum.records,readyPosts.records);D.stocks=reference.stocks||[];D.industry=industry.records||[];D.market=market;D.reference.sources.push({id:'market-calendar',title:'沪深交易日观察日历',entities:[],cadence:'profile',publisher:'上证指数行情日期',url:marketEvidence.calendar.sourceUrl,summary:`${marketEvidence.calendar.from||''} 至 ${marketEvidence.calendar.to||''}，${marketEvidence.calendar.dates.length} 个有行情日期；来源为上证指数日K线。`,contentCoverage:'source-values'});for(const x of Object.values(marketEvidence.indices.series||{}))D.reference.sources.push({id:'market-index-'+x.id,title:x.name+'价格指数序列',entities:[],cadence:'profile',publisher:'东方财富指数行情',url:'https://quote.eastmoney.com/zs'+x.code+'.html',period:x.to,summary:`${x.from} 至 ${x.to}，${x.count} 个观测点；价格指数，不含分红再投资。`,contentCoverage:'source-values',indexObservation:x});
 try{S.account={...normalizeAmounts(S.account.items||[]),savedAt:S.account.savedAt};}catch{S.account={items:[]};toast('持仓读取失败，原数据已保留');}
 library=createLibrary({dialog,close,toast,render,showNotebook:()=>{location.hash='library';render();},isNotebook:()=>S.view==='library',showAI:value=>{S.ai=value;showAIResult();}});
 aiJobs=createAIJobs({save:(value,job)=>library.saveAI(value,job),onChange:paintAIStatus,onComplete:job=>{S.ai=job.value;notifyAIComplete(job);if(S.view==='library')render();}});
 if(readingBatch?.id&&['queued','running'].includes(readingBatch.status))pollReadingBatch(readingBatch.id);
 document.addEventListener('click',e=>onClick(e).catch(err=>toast(err.message)));document.addEventListener('submit',onSubmit);document.addEventListener('change',onChange);document.addEventListener('input',onInput);
 document.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();const q=$('#v7-q');q?.focus();q?.select();}});
 setTheme(currentTheme());
 window.addEventListener('hashchange',route);window.addEventListener('resize',()=>graph?.fit());route();loadAccountObjects();
}
async function checkSharedAI(retry=true){const status=await get('api/ai/status',{sharedAvailable:false,offline:true});if(status.offline&&retry){setTimeout(()=>checkSharedAI(false),4000);return;}S.sharedAvailable=Boolean(status.sharedAvailable);if(S.view==='settings')render();
}
async function refreshPublicStreams(){const [coverage,market]=await Promise.all([loadPublicData('v10/coverage.json',await get('data/v10/coverage.json',null)),loadPublicData('v09/market-daily.json',null)]);if(coverage)D.eventUpdatedAt=[D.eventUpdatedAt,coverage.news?.lastCheckedAt].filter(Boolean).sort().at(-1)||null;if(market)D.market=market;if(['news','analysis'].includes(S.view)&&!$('#v7-dialog').open&&!/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName||''))render();}
async function get(path,fallback){if(start&&Object.hasOwn(start.files,path))return start.files[path];try{const r=await (path.startsWith('api/')?fetch(apiURL('/'+path)):fetchData('./'+path));if(!r.ok)throw Error(path);return await r.json();}catch(e){if(fallback!==undefined)return fallback;throw e;}}
function route(){const aliases={records:'holdings',timeline:'news',notebook:'library'};let v=location.hash.slice(1)||'holdings';if(v==='analysis-demo')v='analysis';S.view=aliases[v]||v;if(S.view!=='guide'&&!NAV.some(n=>n[0]===S.view))S.view='holdings';S.selected.clear();render();
 if(['news','sources','discussion'].includes(S.view))loadStreams();
 if(S.view==='settings')checkSharedAI();
 window.scrollTo({top:0,behavior:'instant'});}
function render(){
 D.events=D.events.filter(e=>!(D.excludedEvents||[]).some(x=>x.sourceRecordId===e.sourceRecordId||x.url===e.url));
 const alerts=currentAlerts();
 $('#v7-nav').innerHTML=NAV.slice(0,6).map(([id,name,symbol])=>`<a href="#${id}" title="${h(name)}" class="${S.view===id?'on':''}" ${S.view===id?'aria-current="page"':''}>${icon(symbol)}<span>${h(name)}</span></a>`).join('');
 const topNav=$('#v25-top-nav');if(topNav)topNav.innerHTML=NAV.slice(0,6).map(([id,name])=>`<a href="#${id}" class="${S.view===id?'on':''}" ${S.view===id?'aria-current="page"':''}>${h(name)}</a>`).join('');
 $('.v7-side-foot').innerHTML=`<a href="#guide" title="使用手册" class="${S.view==='guide'?'on':''}">${icon('book')}<span>使用手册</span></a><a href="#settings" title="设置" class="${S.view==='settings'?'on':''}">${icon('gear')}<span>设置</span></a>`;
 const bellDot=$('#v25-bell-dot');if(bellDot)bellDot.hidden=!alerts.summary.unreadCount;
 $('#v7-crumb').innerHTML=`<strong>${h(NAV.find(n=>n[0]===S.view)?.[1]||'使用手册')}</strong>`;
 const views={holdings:()=>viewHoldings(alerts),analysis:viewAnalysis,news:viewTimeline,sources:viewSources,discussion:viewDiscussion,library:()=>'<h1 class="v7-h1">我的资料库</h1>'+library.notebookView(),settings:viewSettings,guide:renderGuide};
 $('#v7-view').innerHTML=S.accountLoading&&['holdings','analysis','news','sources','discussion'].includes(S.view)?'<section class="v7-card">正在读取持仓资料…</section>':views[S.view]();$('#v7-foot').innerHTML='';$('#v7-pickbar').innerHTML='';graph=null;
 if(S.view==='holdings'&&model().funds.length&&$('#relationship-map')){graph=createGraph($('#relationship-map'),{details:showDetail,focus:id=>{S.focus=id;showDetail(id);const b=$('#graph-focus-label');if(b)b.textContent=id==='portfolio'?'':model().funds.find(f=>f.id===id)?.name||model().companies.find(c=>c.id===id)?.name||'';}});graph.update(model(),S.focus,{alerts:alerts.byObject,selected:S.detail});paintInspector(false,alerts);}
 if(['news','sources','discussion','library'].includes(S.view)&&!S.accountLoading){const title=$('#v7-view h1'),anchor=title?.parentElement.classList.contains('v8-sectionhead')?title.parentElement:title;anchor?.insertAdjacentHTML('afterend',aiPanel());}
 library.afterRender();paintAIStatus();
}
function alertSummaryPill(alerts){
 const s=alerts.summary;
 if(!s.totalCount)return `<button type="button" class="v25-alert-pill is-calm" data-act="open-alerts"><span class="v25-alert-dot"></span><span>近 ${s.windowDays} 日暂无重大转折提醒</span></button>`;
 const cls=s.highCount?'':' is-medium';
 const exp=s.totalExposurePct>0?` · 覆盖 ${s.totalExposurePct.toFixed(1)}% 持仓`:'';
 return `<button type="button" class="v25-alert-pill${cls}" data-act="open-alerts"><span class="v25-alert-dot"></span><span>${s.totalCount} 条重大转折提醒${exp}</span><span>→</span></button>`;
}
function alertSubjectBadge(item){
 if(!item?.primaryObjectName)return '';
 const kindLabel=item.subjectKind==='stock'?'股票':'基金';
 return `<span class="v25-subject-pill">${h(kindLabel)} · <strong>${h(item.primaryObjectName)}</strong>${item.primaryObjectCode?' '+h(item.primaryObjectCode):''}</span>`;
}
function alertDirBadge(direction,label){
 const dir=direction||'neutral';
 return `<span class="v25-dir-pill is-${h(dir)}">${h(label||directionLabel(dir))}</span>`;
}
function alertSourceBadge(aiTagged,sourceTag){
 if(!sourceTag)return '';
 return `<span class="v25-source-pill ${aiTagged?'is-ai':''}">${h(sourceTag)}</span>`;
}
function inspectorAlertCard(alert){
 if(!alert)return '';
 const ev=alert.event;
 const expText=Number.isFinite(alert.exposurePct)?` · 暴露 ${alert.exposurePct.toFixed(2)}%`:'';
 const extra=alert.relatedCount>1?` · 同对象共 ${alert.relatedCount} 条`:'';
 return `<section class="v25-alert-card ${alert.read?'is-read':''}"><div class="v25-alert-card-head"><strong>${alert.read?'重大转折（已读）':'重大转折提醒'}</strong><span class="v25-radar-tags">${alertDirBadge(alert.direction,alert.directionLabel)}<span class="g-badge is-${h(alert.level)}">${h(alert.label)}${h(expText)}</span></span></div><div class="v25-alert-subject-row">${alertSubjectBadge(alert)}${alertSourceBadge(alert.aiTagged,alert.sourceTag)}</div><p><strong>${h(ev.title)}</strong></p>${alert.reason?`<p class="v25-alert-explain">${h(alert.reason)}${alert.impact?' · '+h(alert.impact):''}</p>`:''}<small>${h(ev.date)} · ${h(ev.source)}${h(extra)}</small><div class="v7-actions">${btn('alert-ai','AI 转折解读',ev.id,'v7-btn primary')}${btn('read-event','正文',ev.id,'v7-btn')}${ext(ev.url,'原文')}${alert.read?'':btn('mark-alert-read','标为已读',ev.id,'v15-text-link')}</div></section>`;
}
function renderRadarItem(item){
 const ev=item.event;
 const fundsText=item.matchedFunds.slice(0,3).map(f=>f.name+(Number.isFinite(f.weight)?`（持仓${f.weight.toFixed(2)}%）`:'')).join('、')+(item.matchedFunds.length>3?` 等${item.matchedFunds.length}只基金`:'');
 const extra=item.relatedCount>1?` · 同对象另有 ${item.relatedCount-1} 条相关提醒`:'';
 return `<article class="v25-radar-item ${item.read?'is-read':''}"><div class="v25-radar-top"><div class="v25-radar-tags">${alertSubjectBadge(item)}${alertDirBadge(item.direction,item.directionLabel)}<span class="g-badge is-${h(item.level)}">${h(item.label)}</span>${alertSourceBadge(item.aiTagged,item.sourceTag)}${item.read?'<span class="v25-read-tag">已读</span>':''}</div><span class="v8-muted">${h(ev.date)} · ${h(ev.source)}${Number.isFinite(item.exposurePct)?' · 占组合 '+item.exposurePct.toFixed(2)+'%':''}</span></div><h4>${h(ev.title)}</h4><p>${h(item.reason)}${item.impact?'<br><strong>关注点：</strong>'+h(item.impact):''}</p>${fundsText||extra?`<p class="v8-muted" style="margin-top:-4px">${fundsText?'关联基金：'+h(fundsText):''}${h(extra)}</p>`:''}<div class="v7-actions">${item.primaryObjectId?btn('focus-alert','图谱定位',item.primaryObjectId,'v7-btn'):''}${btn('alert-ai','AI 转折解读',ev.id,'v7-btn primary')}${btn('read-event','正文',ev.id,'v7-link')}${ext(ev.url,'原文')}${item.read?'':btn('mark-alert-read','标为已读',ev.id,'v15-text-link')}</div></article>`;
}
function openAlertsDialog(){
 const alerts=currentAlerts(),s=alerts.summary;
 const filterMatch=x=>S.alertFilter==='all'||(S.alertFilter==='high'?x.level==='high':x.direction===S.alertFilter);
 const filtered=alerts.items.filter(filterMatch);
 const unread=filtered.filter(x=>!x.read),readItems=filtered.filter(x=>x.read);
 const criteria=`<p class="v8-muted" style="font-size:13px;margin-top:6px">统一口径：近 ${s.windowDays} 日直接持仓基金动态，或底层穿透暴露 ≥ 0.20% 高关注 / ≥ 0.35% 重要转折（前排重仓优先），优先采用每日大模型语义打标并过滤顺带提及，按公司合并去重。</p>`;
 const filters=s.totalCount?`<div class="v25-radar-filters">${[
  ['all',`全部 (${s.totalCount})`],
  ['negative',`偏利空 (${s.negativeCount})`],
  ['positive',`偏利好 (${s.positiveCount})`],
  ['high',`仅高关注 (${s.highCount})`]
 ].map(([k,lbl])=>btn('filter-alerts',lbl,k,S.alertFilter===k?'v7-btn primary':'v7-btn')).join('')}</div>`:'';
 const aiNote=s.aiTaggedCount?` · 含 AI 语义识别 ${s.aiTaggedCount} 条`:'';
 const head=s.totalCount?`<div class="v25-radar-header"><p class="v8-muted" style="margin:0">当前未读 <strong>${s.unreadCount}</strong> 条（共 ${s.totalCount} 条：偏利空 ${s.negativeCount} / 偏利好 ${s.positiveCount} / 中性 ${s.neutralCount}${aiNote}；未读暴露 ${s.unreadExposurePct.toFixed(2)}%）。</p>${s.unreadCount?btn('mark-all-alerts-read','全部标为已读','','v7-btn'):''}</div>${filters}${criteria}`:`<p class="v8-muted">近 ${s.windowDays} 日内，当前持仓基金与核心重仓公司暂未触发重大变故或转折规则。</p>${criteria}`;
 const unreadHtml=unread.length?`<div class="v25-radar-list">${unread.map(renderRadarItem).join('')}</div>`:(filtered.length?'<div class="v7-empty"><strong>当前筛选下提醒已全部阅读</strong>下方可展开查看已读记录。</div>':(s.totalCount?'<div class="v7-empty"><strong>当前筛选条件下暂无记录</strong>可切换上方方向筛选查看全部。</div>':'<div class="v7-empty"><strong>当前持仓整体平稳</strong>常规公告与资讯仍可在「事件时间轴」按基金或公司查阅。</div>'));
 const readHtml=readItems.length?`<details class="v15-more" style="margin-top:14px"><summary>已读提醒（${readItems.length} 条）</summary><div class="v25-radar-list" style="margin-bottom:12px">${readItems.map(renderRadarItem).join('')}</div></details>`:'';
 dialog('重大事件与转折提醒',head+unreadHtml+readHtml+`<div class="v7-actions">${btn('go-alerts-timeline','去事件时间轴查看同口径全部','','v7-btn')}</div>`);
}
function donutMarkup(funds){
 const sorted=[...funds].sort((a,b)=>b.share-a.share);
 const slices=sorted.slice(0,5).map((f,i)=>({id:f.id,name:f.name,share:f.share,color:`var(--t-donut-${i+1})`}));
 if(sorted.length>5){
  const restShare=sorted.slice(5).reduce((s,f)=>s+f.share,0);
  slices.push({id:'portfolio',name:`其余 ${sorted.length-5} 只基金`,share:restShare,color:'var(--t-donut-6)'});
 }
 const r=44,circ=2*Math.PI*r;let offset=0;
 const svgSegs=slices.map(sl=>{
  const len=Math.max(0,(sl.share/100)*circ);
  const seg=`<circle cx="60" cy="60" r="${r}" fill="none" stroke="${sl.color}" stroke-width="14" stroke-dasharray="${Math.max(1.5,len-2).toFixed(2)} ${circ.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}"/>`;
  offset+=len;return seg;
 }).join('');
 const legend=slices.map(sl=>`<button type="button" data-act="inspect" data-id="${h(sl.id)}"><span class="lbl"><i class="dot" style="background:${sl.color}"></i><span>${h(sl.name)}</span></span><span class="val">${pct(sl.share)}</span></button>`).join('');
 return `<div class="v25-donut-wrap"><div class="v25-donut-box"><svg viewBox="0 0 120 120" aria-hidden="true">${svgSegs}</svg><div class="v25-donut-center"><strong>${funds.length} 只</strong><span>在持基金</span></div></div><div class="v25-donut-legend">${legend}</div></div>`;
}
function viewHoldings(alerts=currentAlerts()){
 const m=model();
 if(!m.funds.length)return `<div class="v8-start"><span class="v8-start-icon">＋</span><h2>添加基金持仓</h2>${btn('edit-holdings','搜索基金并填写金额','','v7-btn primary')}</div>`;
 if(D.missingFunds?.length)return '<section class="v7-card"><h2>部分持仓资料未能读取</h2><p>基金 '+D.missingFunds.map(h).join('、')+' 的资料尚未读到。为避免低估持仓，暂不显示汇总图表。已保存的持仓没有改变。</p>'+btn('retry-holdings','重新读取')+btn('edit-holdings','管理持仓')+'</section>';
 const knownCompanies=m.companies.filter(c=>Number.isFinite(c.share));
 const top10=knownCompanies.slice(0,10);
 const top10Share=top10.reduce((s,c)=>s+c.share,0);
 const overlapCount=m.companies.filter(c=>c.paths.length>1).length;
 const sortedFunds=[...m.funds].sort((a,b)=>b.share-a.share);
 const top3FundShare=sortedFunds.slice(0,3).reduce((s,f)=>s+f.share,0);
 const topFund=sortedFunds[0];
 const s=alerts.summary,lead=alerts.items.find(x=>!x.read)||alerts.items[0];
 const dirBrief=[s.negativeCount?`利空${s.negativeCount}`:'',s.positiveCount?`利好${s.positiveCount}`:''].filter(Boolean).join(' / ');
 const alertBadge=D.alertStatus==='pending'||D.alertStatus==='failed'?'':s.unreadCount?`<span class="g-badge is-${s.unreadHighCount?'high':'medium'}">${s.unreadCount} 条未读${dirBrief?' · '+dirBrief:''}</span>`:(s.totalCount?`<span class="v25-read-tag">已全部阅读 (${s.totalCount})</span>`:`<span class="v8-muted">近 ${s.windowDays} 日平稳</span>`);
 const alertPreview=D.alertStatus==='pending'?'正在读取相关事件…':D.alertStatus==='failed'?'相关事件暂未读到，请稍后刷新。':lead?`<button type="button" class="v25-alert-headline" data-act="focus-alert" data-id="${h(lead.primaryObjectId||'portfolio')}"><strong><span class="v25-dir-inline is-${h(lead.direction)}">[${h(lead.directionLabel)}]</span> ${h(lead.primaryObjectName?`${lead.primaryObjectName}：`:'')}${h(lead.aiTagged&&lead.reason?lead.reason:lead.event.title)}</strong><small>${h(lead.event.date)} · ${h(lead.label)}${lead.aiTagged?' · AI识别':''}${Number.isFinite(lead.exposurePct)?' · 占组合 '+lead.exposurePct.toFixed(2)+'%':''} · 点击查看</small></button>`:`<div class="v8-muted" style="font-size:14px">近 ${s.windowDays} 日内持仓基金与核心重仓公司暂未触发重大转折，点右上角查看筛选口径。</div>`;
 const maxStockShare=Math.max(1,...top10.map(c=>c.share));
 const topStocksList=top10.slice(0,6).map(c=>`<button type="button" class="v25-stock-row" data-act="inspect" data-id="${h(c.id)}"><span><span class="name">${h(c.name)}</span><span class="code">${h(c.code)}</span></span><span class="bar"><i style="width:${Math.min(100,(c.share/maxStockShare)*100).toFixed(1)}%"></i></span><span class="cnt">${c.paths.length} 只基金</span><strong>${pct(c.share)}</strong></button>`).join('');
 return `<section class="v25-bento-top">
   <div class="v25-bento-card">
    <div class="v25-bento-head"><span class="v25-bento-label">组合资产总览</span><div class="v25-bento-actions">${btn('edit-holdings','管理持仓','','v7-btn primary')}<a class="v7-btn" href="#guide">手册</a>${btn('clear-holdings','清空持仓','','v15-text-link')}</div></div>
    <div class="v25-bento-val-row"><strong class="v25-bento-big">${cash(m.total)}</strong><span class="v25-bento-sub"><strong>${m.funds.length}</strong> 基金 · <strong>${m.companies.length}</strong> 公司</span></div>
   </div>
   <div class="v25-bento-card">
    <div class="v25-bento-head"><span class="v25-bento-label">穿透前十重仓占比</span><a class="v25-corner-btn" href="#analysis" title="进入持仓分析">↗</a></div>
    <div><div class="v25-bento-val-row"><strong class="v25-bento-big">${top10.length?pct(top10Share):'—'}</strong><span class="v25-bento-sub">跨基金共同持股 <strong>${overlapCount}</strong> 只</span></div><div class="v25-meter"><i style="width:${Math.min(100,top10Share).toFixed(1)}%"></i></div></div>
   </div>
   <div class="v25-bento-card">
    <div class="v25-bento-head"><div style="display:flex;align-items:center;gap:8px;min-width:0"><span class="v25-bento-label">重大转折雷达</span>${alertBadge}</div><button type="button" class="v25-corner-btn" data-act="open-alerts" title="查看全部重大转折提醒">↗</button></div>
    ${alertPreview}
   </div>
  </section>
  <section class="v8-map-layout"><div class="v7-card v8-map-card"><div class="v8-sectionhead"><h2>关联图谱</h2><div class="v7-actions">${btn('graph-home','组合')}<span id="graph-focus-label">${h(m.funds.find(f=>f.id===S.focus)?.name||m.companies.find(c=>c.id===S.focus)?.name||'')}</span>${btn('graph-minus','−')}${btn('graph-plus','＋')}${btn('graph-fit','适应')}</div></div><div id="relationship-map"></div></div><aside class="v7-card v8-inspector" id="v8-inspector" aria-label="对象详情"></aside></section>
  <section class="v25-bento-bottom">
   <div class="v7-card"><div class="v25-bento-head"><div><h3 style="margin:0">穿透前排重仓股</h3><small>合并 ${m.funds.length} 只基金已披露持仓 · 点击定位图谱</small></div><a class="v25-corner-btn" href="#analysis" title="查看完整持仓分布">↗</a></div><div class="v25-stock-list">${topStocksList||'<p class="v8-muted">当前所持基金暂未披露直接股票明细。</p>'}</div></div>
   <div class="v7-card"><div class="v25-bento-head"><div><h3 style="margin:0">基金仓位结构</h3><small>按当前输入金额折算权重</small></div><button type="button" class="v25-corner-btn" data-act="edit-holdings" title="调整持仓金额">↗</button></div>${donutMarkup(m.funds)}<div class="v25-mini-stats"><div class="v25-mini-tile"><span>前三大基金合计</span><strong>${pct(top3FundShare)}</strong><small>最大单只 ${h(topFund?.name||'—')} ${pct(topFund?.share)}</small></div><div class="v25-mini-tile"><span>已披露股票展开</span><strong>${Number.isFinite(m.covered)?pct(m.covered):'—'}</strong><small>跨基金重叠 ${overlapCount} 只股票</small></div></div><div class="v25-quick-links"><span>快捷体检</span><div>${btn('guide-analysis','持仓重叠','overlap','')}${btn('guide-analysis','回撤与风险','drawdown','')}${btn('guide-analysis','同类比较','peers','')}</div></div></div>
  </section>`;
}
async function showDetail(id){S.detail=id;graph?.setSelected(id);paintInspector();if(innerWidth<820)$('#v8-inspector')?.scrollIntoView({behavior:'smooth',block:'start'});if(id!=='portfolio')try{await ensureObject(id);if(S.detail===id)paintInspector();}catch{}}
function paintInspector(all=false,alerts=currentAlerts()){const m=model(),f=m.funds.find(f=>f.id===S.detail),c=m.companies.find(c=>c.id===S.detail);let html;
 const objAlert=alerts.byObject.get(S.detail);
 if(f){const old=D.reference.funds.find(x=>x.code===f.code),profile=f.profile;html=`<span class="v8-eyebrow">基金 · ${h(f.code)}</span><h2>${h(f.name)}</h2><form id="inline-holding-form" class="v8-inline-form" data-code="${h(f.code)}"><label>持有金额（元）<input name="amount" type="number" min="0.01" step="0.01" value="${f.amount}" required></label><button class="v7-btn primary">保存</button>${btn('delete-direct','删除',f.code)}</form><small>${pct(f.share)} · 占组合</small>${objAlert?inspectorAlertCard(objAlert):''}<dl class="v8-properties"><dt>基金类型</dt><dd>${h(f.type)}</dd><dt>管理人</dt><dd>${h(f.manager||'—')}</dd><dt>经理资料</dt><dd>${h(profile?.managerTenures?.map(x=>x.name+' · '+x.startDate).join(' / ')||(Array.isArray(profile?.managers)?profile.managers.map(x=>x.name||x).join('、'):profile?.managers)||old?.managerName||'—')}</dd><dt>跟踪指数</dt><dd>${h(f.indexName||'—')}</dd><dt>托管人</dt><dd>${h(profile?.custodian||'—')}</dd><dt>成立日期</dt><dd>${h(profile?.establishedAt||'—')}</dd><dt>管理费／托管费（来源值）</dt><dd>${feeLabel(profile?.fees?.management)} ／ ${feeLabel(profile?.fees?.custody)}</dd><dt>持仓报告日</dt><dd>${h(f.disclosure?.asOf||'—')} · ${f.disclosure?.complete?'完整披露':'已披露 '+f.holdings.length+' 只'}</dd></dl><div class="v7-actions">${ext('https://fund.eastmoney.com/'+f.code+'.html','基金档案')}${ext('https://fundf10.eastmoney.com/jjjz_'+f.code+'.html','净值')}${ext('https://guba.eastmoney.com/list,of'+f.code+'.html','基金吧')}</div>${reportPicker(f)}${navPreview(f)}${heldFundsMarkup(f)}${f.profile?.referencedTarget?.targetCode?`<div class="v7-actions">${btn('target-reference','目标ETF参考（规则推断）',f.profile.referencedTarget.targetCode,'v7-link')}</div>`:''}<div class="v7-actions">${btn('go-source','相关资料',f.id,'v7-link')}${btn('go-timeline','事件时间轴',f.id,'v7-link')}</div><h3>关联股票 <small>${f.holdings.length}</small></h3>${btn('all-related',all?'收起':'查看全部',f.id)}<div class="v8-related-list">${[...f.holdings].sort((a,b)=>b.weight-a.weight).slice(0,all?500:10).map(r=>`<button data-act="inspect" data-id="stock${h(r.code)}"><span>${h(r.name)}</span><small>${pct(r.weight)}</small><span>↗</span></button>`).join('')||`<p class="v8-muted">${h(holdingStatusText(f))}</p>`}</div>`;
 }else if(c){const stock=D.stocks.find(x=>x.code===c.code);html=`<span class="v8-eyebrow">股票 · ${h(c.code)}</span><h2>${h(c.name)}</h2><div class="v8-detail-value">${pct(c.share)}<small>占组合</small></div>${objAlert?inspectorAlertCard(objAlert):''}<dl class="v8-properties"><dt>公司全称</dt><dd>${h(stock?.fullName||'—')}</dd><dt>交易所</dt><dd>${h(({SSE:'上交所',SZSE:'深交所',BSE:'北交所',BJSE:'北交所'})[stock?.exchange]||'—')}</dd><dt>行业</dt><dd>${h(stock?.industry||'—')}</dd><dt>上市日期</dt><dd>${h(stock?.listingDate||stock?.listingMonth||'—')}</dd></dl><h3>持有路径</h3><div class="v8-related-list">${c.paths.map(p=>`<button data-act="inspect" data-id="${h(p.fundId)}"><span>${h(p.name)}</span><small>${pct(p.weight)}</small><span>↗</span></button>`).join('')}</div><div class="v7-actions">${ext('https://guba.eastmoney.com/list,'+c.code+'.html','股吧')}${btn('go-timeline','事件时间轴',c.id,'v7-link')}${btn('go-source','相关依据',c.id,'v7-link')}</div><small class="v8-muted">${h([...new Set(c.paths.map(p=>p.asOf).filter(Boolean))].join(' / '))}</small>`;
 }else html=`<span class="v8-eyebrow">组合</span><h2>持仓概览</h2><div class="v8-detail-value">${cash(m.total)}</div><dl class="v8-properties"><dt>基金</dt><dd>${m.funds.length} 只</dd><dt>穿透公司</dt><dd>${m.companies.length} 家</dd><dt>持仓日期</dt><dd>${h(S.account.savedAt?new Date(S.account.savedAt).toLocaleDateString('sv-SE',{timeZone:'Asia/Shanghai'}):today())}</dd></dl>${alerts.items[0]?inspectorAlertCard(alerts.items[0]):''}<div class="v8-related-list">${m.funds.map(f=>`<button data-act="inspect" data-id="${h(f.id)}"><span>${h(f.name)}</span><small>${pct(f.share)}</small><span>↗</span></button>`).join('')}</div>`;
 const box=$('#v8-inspector');if(!box)return;box.innerHTML=html+(S.detail.startsWith('fund')&&objectCards.has(S.detail)?'<details><summary>基金基础信息</summary>'+profileMarkup(objectCards.get(S.detail))+'</details>':'');if(all)box.dataset.all='1';else delete box.dataset.all;}
function editHoldings(){editingRows=structuredClone(S.account.items||[]);showHoldingEditor();}
function showHoldingEditor(){dialog('管理持仓',`<form id="holding-form"><div class="v8-fund-search"><input id="holding-search" aria-label="搜索要添加的基金" type="search" placeholder="基金代码或名称" autocomplete="off"><div id="holding-results"></div></div><div class="v8-holding-edit"><div class="v8-edit-header"><span>基金</span><span>当前持有金额（元）</span><span></span></div>${editingRows.map((r,i)=>`<div class="v8-edit-row"><div><strong>${h(r.name)}</strong><small>${h(r.code)}</small></div><input type="number" min="0.01" step="0.01" aria-label="${h(r.name)}持有金额" data-amount-index="${i}" value="${h(r.amount??'')}" required>${btn('remove-holding','×',String(i),'v7-x')}</div>`).join('')}</div><div class="v8-editor-footer"><span>合计 <strong id="editor-total">${cash(editingRows.reduce((s,r)=>s+(Number(r.amount)||0),0))}</strong></span><button class="v7-btn primary" type="submit">保存持仓</button></div></form>`);}
async function ensureL1(){return L1||(L1=await get('data/v07/funds-l1.json'));}
async function search(q,target){const token=++loadingSearch;if(!q.trim()){target.innerHTML='';return;}const list=await ensureL1();if(token!==loadingSearch||!target.isConnected)return;const hits=list.filter(r=>r[0].includes(q)||r[1].toLowerCase().includes(q.toLowerCase())).slice(0,12);target.innerHTML=hits.map(r=>btn('add-fund',`${h(r[1])}<small>${h(r[0])} · ${h(r[2])}</small>`,r[0],'v8-search-result')).join('')||'<span class="v8-muted">未找到基金</span>';}
const metric=(name,value)=>`<div class="v8-metric"><span>${name}</span><strong>${value??'—'}</strong></div>`;
const formula=text=>`<details class="v8-formula"><summary>公式</summary><p>${h(text)}</p></details>`;
let analysisRequest=0;
async function ensureAnalysisData(force=false){
 const codes=analysisModel().funds.map(f=>f.code),wanted=S.analysisFund.replace(/^fund/,''),compare=S.analysisModule==='fees'||(S.analysisModule==='peers'&&S.peerView==='pair'),key=[codes.join('|'),wanted,S.analysisPeer,compare].join(':');if(!codes.length)return;
 if(force){if(!D.v7Retryable)v7Store.reset();D.v7Key=null;}if(D.v7Key===key)return;const request=++analysisRequest;D.v7Key=key;D.v7=null;D.v7Error=null;
 D.v7Retryable=false;S.peerReadError='';
 if(force&&S.view==='analysis')render();
 try{
  const data=await v7Store.load([...new Set(codes)]);
  if(request!==analysisRequest)return;
  D.v7=data;
  if(S.view==='analysis')render();
  const current=codes.includes(wanted)?wanted:codes[0];
  const peer=S.analysisPeer||data.research?.funds?.[current]?.peers?.[0]?.code;
  if(!compare||!peer||codes.includes(peer))return;
  // A slow comparison fund must not block or replace the portfolio.
  const extended=await v7Store.load([...new Set([...codes,peer])]);
  if(request!==analysisRequest)return;
  D.v7=extended;
  if(S.view==='analysis')render();
 }catch(e){
  if(request!==analysisRequest)return;
  if(D.v7){S.peerReadError='对照基金资料未读到，请重新读取。';if(S.view==='analysis')render();return;}
  D.v7Retryable=e.name==='AbortError'||e instanceof TypeError;
  D.v7Error=e.name==='AbortError'?'净值或持仓资料读取超时，请重新读取。':e instanceof TypeError?'网络连接中断，请重新读取。':e.message;
  if(S.view==='analysis')render();
 }
}
let comparisonLoading=false,comparisonSearchTimer;
async function ensureComparisonData(){
 const codes=analysisModel().funds.map(f=>f.code);
 if(!codes.length||comparisonLoading||D.comparisonError)return;
 if(D.comparisons&&(!D.comparisons.targetCodes||codes.every(c=>D.comparisons.targetCodes.includes(c))))return;
 comparisonLoading=true;D.comparisons=null;
 try{
  const version=codes.every(c=>start?.objects['fund'+c])?start?.comparisonVersion:null;
  D.comparisons=await comparisonStore.load(version,start?.analysis?.manifest?.version);
 }catch(e){D.comparisonError=e.message;}
 finally{comparisonLoading=false;if(S.view==='analysis'&&S.analysisModule==='peers')render();}
}
function viewAnalysis(){const m=analysisModel();if(S.analysisModule==='peers'&&S.peerView!=='pair')ensureComparisonData();if(m.funds.length)ensureAnalysisData();return renderAnalysisV16(m,S.bounds,D.v7,{...S,comparisonCatalogue:D.comparisons,comparisonError:D.comparisonError,analysisError:D.v7Error,analysisQuestion:S.aiQuestions.analysis||''});}
function objectList(mode){const m=model(),held=mode==='fund'?m.funds:m.companies;const extra=S.view==='discussion'?D.discussionOptions[mode]:D.timelineOptions[mode];return [...new Map([...held,...extra].map(x=>[x.id,x])).values()];}
function objectModel(id){return selectionModel(model(),D.funds,id);}
function timelineModel(){return objectModel(S.timelineId);}
async function searchTimeline(input){const q=input.value,found=await searchObjects(input,'timeline',S.timelineMode);if(!input.isConnected||q!==input.value)return;const norm=x=>String(x).replace(/\s/g,'').toLowerCase(),exact=(found||[]).filter(x=>norm(x.code)===norm(q)||norm(x.name)===norm(q));if(exact.length===1&&S.timelineId!==exact[0].id)return selectTimeline(exact[0].id);}
async function selectTimeline(id){S.timelineId=id;S.newsPage=0;S.selected.clear();S.activityLoading=id;render();try{if(id)await loadObjectStreams(id);}finally{if(S.timelineId===id){S.activityLoading='';if(S.view==='news')render();}}}
function selector(mode,id,searchText,prefix){const list=objectList(mode).filter(x=>[x.name,x.code].join(' ').toLowerCase().includes(searchText.toLowerCase()));return `<div class="v8-object-picker"><input aria-label="搜索${prefix==='timeline'?'时间轴':'讨论'}对象" data-${prefix}-search value="${h(searchText)}" placeholder="搜索基金或股票"><select aria-label="选择${prefix==='timeline'?'时间轴':'讨论'}对象" data-${prefix}-object><option value="">选择${mode==='fund'?'基金':'公司'}</option>${opts(list.map(x=>[x.id,x.name+' · '+x.code]),id)}</select></div>`;}
function viewTimeline(){const m=timelineModel(),id=S.timelineId;const allEvents=id?eventSelection(D.events,m,S.timelineMode,id,today(),S.older):portfolioEvents(D.events,model(),S.timelineMode,today(),S.older);const baseScoped=allEvents.filter(e=>!id||S.timelineScope==='related'||S.timelineMode!=='fund'||(S.timelineScope==='direct')===(e.entities||[]).some(t=>t.kind==='fund'&&'fund'+t.code===id));const portfolioAlertSet=!id?portfolioAlerts(D.events,model(),today(),{days:S.older?3650:30,fallbackDays:S.older?3650:30,minDesiredCount:0,readIds:S.readAlerts}).eventIds:null;const targetObj=id?(m.funds.find(f=>f.id===id)||m.companies.find(c=>c.id===id)||objectCards.get(id)):null;const isTimelineAlert=e=>{const cls=classifyEventAlert(e);if(!cls.level)return false;if(portfolioAlertSet)return portfolioAlertSet.has(e.id);if(!targetObj)return true;const matchedEnts=(e.entities||[]).filter(t=>targetObj.kind==='fund'||id.startsWith('fund')?(t.kind==='fund'?t.code===targetObj.code:m.funds.find(f=>f.id===id)?.holdings?.some(r=>r.code===t.code)):t.code===targetObj.code&&t.kind!=='fund');return matchedEnts.some(ent=>isPrimaryEntityForEvent(e,ent,cls,ent.code===targetObj.code?targetObj:m.companies.find(c=>c.code===ent.code)));};const alertCount=baseScoped.filter(isTimelineAlert).length;const scoped=S.timelineAlertsOnly?baseScoped.filter(isTimelineAlert):baseScoped;S.newsPage=Math.min(S.newsPage,Math.max(0,Math.ceil(scoped.length/50)-1));const events=scoped.slice(S.newsPage*50,(S.newsPage+1)*50);return `<div class="v8-sectionhead"><h1 class="v7-h1">事件时间轴</h1>${D.eventUpdatedAt?`<small class="v8-muted">资料更新 ${h(String(D.eventUpdatedAt).slice(0,10))}</small>`:''}</div><div class="v8-tabs">${btn('timeline-mode','按基金','fund',S.timelineMode==='fund'?'on':'')}${btn('timeline-mode','按公司','company',S.timelineMode==='company'?'on':'')}${btn('timeline-alerts',S.timelineAlertsOnly?`重大转折 (${alertCount}) · 仅看中`:`重大转折 (${alertCount})`,'toggle',S.timelineAlertsOnly?'on':'')}</div>${selector(S.timelineMode,id,S.timelineSearch,'timeline')}${id?`<div class="v7-actions">${btn('object-profile','基础信息',id)}${S.timelineMode==='fund'?['related','direct','holdings'].map((v,i)=>btn('timeline-scope',['全部相关','基金自身','持仓公司'][i],v,S.timelineScope===v?'v7-btn primary':'v7-btn')).join(''):''}</div>`:''}
 ${(id||model().funds.length)?`<div class="v8-sectionhead"><span class="v8-muted">${id?(objectCards.get(id)?.name||'所选对象'):'我的持仓'} · ${S.older?'已收录事件':'近30天'}${S.timelineAlertsOnly?' · 与主页重大转折同口径':''} · ${scoped.length} 条</span></div><ol class="v7-timeline">${events.map(e=>{const cls=classifyEventAlert(e),hit=isTimelineAlert(e);return `<li><time>${h(e.date)} · ${h(e.source)}${e.topics?.length?' · '+h(e.topics.map(t=>t.label).join(' / ')):''}${hit?` ${alertDirBadge(cls.direction,cls.directionLabel)} <span class="g-badge is-${h(cls.level)}">${h(cls.label)}</span> ${alertSourceBadge(cls.aiTagged,cls.sourceTag)}`:''}</time><p class="v13-entities">${id&&S.timelineMode==='fund'?`<span>${(e.entities||[]).some(t=>t.kind==='fund'&&'fund'+t.code===id)?'基金自身公告／动态':'持仓公司相关 · '+h(m.funds.find(f=>f.id===id)?.disclosure?.asOf||'报告日未接入')}</span>`:''}${eventLabels(e)}</p><h4>${h(e.title)}</h4>${hit&&cls.aiTagged&&cls.reason?`<div class="v25-tl-ai-note"><strong>${h(cls.directionLabel)} · ${h(cls.label)}：</strong>${h(cls.reason)}${cls.impact?` <span>（关注点：${h(cls.impact)}）</span>`:''}</div>`:''}${e.summary?`<p>${h(e.summary)}</p>`:''}${e.analysis?.points?.length?`<details><summary>AI 整理</summary>${e.analysis.points.map(p=>`<p>${h(p.text)}</p>`).join('')}</details>`:''}<div class="v7-actions">${hit?btn('alert-ai','AI 转折解读',e.id,'v7-link'):''}${btn('read-event','正文',e.id,'v7-link')}${ext(e.url,'原文')}${btn('collect-event','收藏',e.id,'v7-link')}<label><input type="checkbox" data-event-pick="${h(e.id)}" ${S.selected.has(e.id)?'checked':''}>选择</label></div></li>`;}).join('')||`<li class="v8-muted">${S.activityLoading===id?'正在读取…':S.timelineAlertsOnly?'当前范围内暂无重大转折信号':'暂未收录'}</li>`}</ol>${scoped.length>50?`<div class="v7-actions">${S.newsPage?btn('news-page','上一页','-1'):''}<span>${S.newsPage+1} / ${Math.ceil(scoped.length/50)}</span>${(S.newsPage+1)*50<scoped.length?btn('news-page','下一页','1'):''}</div>`:''}${events.length?`<button class="v7-btn" data-act="ai-summary" ${S.selected.size?'':'disabled'}>摘要所选事件</button>`:''}`:''}`;}
function portfolioIds(m=model()){return new Set([...m.funds,...m.companies].map(x=>x.id));}
function portfolioEvents(events,m,mode,day,older=false){return [...new Map((mode==='fund'?m.funds:m.companies).flatMap(x=>eventSelection(events,m,mode,x.id,day,older)).map(x=>[x.id,x])).values()].sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));}
function sourceRows(objectId=S.sourceId){const obj=objectId;return sortSources(allSourceRows().filter(s=>s.visibility!=='internal'&&(sourceCadence(s)!=='news'||s.kind==='disclosure')&&(obj?s.entities.some(id=>id===obj||'stock'+D.reference.nodes.find(n=>n.id===id)?.code===obj):!model().funds.length||s.entities.some(id=>portfolioIds().has(id)||portfolioIds().has('stock'+D.reference.nodes.find(n=>n.id===id)?.code)))&&[s.title,s.publisher,s.summary,s.period].join(' ').toLowerCase().includes(S.sourceQuery.toLowerCase())));}
async function selectSource(id){S.sourceId=id;S.sourcePage=0;S.sourceLoading=id;render();try{if(id){await ensureObject(id);if(S.sourceId===id&&S.view==='sources')render();await loadActivity(id);}}catch{toast('资料读取失败，请重试');}finally{if(S.sourceId===id){S.sourceLoading='';if(S.view==='sources')render();}}}
function viewSources(){const m=model(),list=sourceRows();S.sourcePage=Math.min(S.sourcePage,Math.max(0,Math.ceil(list.length/50)-1));const rows=list.slice(S.sourcePage*50,(S.sourcePage+1)*50);return `<h1 class="v7-h1">公共资料库</h1><div class="v8-object-picker"><input aria-label="搜索基金或股票资料" id="source-object-query" placeholder="基金、股票名称或代码"><input aria-label="搜索依据" id="source-query" placeholder="搜索持仓、净值、报告或公告" value="${h(S.sourceQuery)}"><select aria-label="资料关联对象" id="source-object"><option value="">${m.funds.length?'我的持仓':'全部对象'}</option>${opts([...new Map([...m.funds,...m.companies,...D.sourceOptions,...(objectCards.has(S.sourceId)?[objectCards.get(S.sourceId)]:[])].map(x=>[x.id,x])).values()].map(x=>[x.id,x.name+' · '+x.code]),S.sourceId)}</select></div><div class="v8-evidence-tabs"><span>基础信息 · 持仓 · 净值 · 报告与公告</span>${btn('source-qa','问答')}</div>${profileMarkup(objectCards.get(S.sourceId))}<section class="v7-card"><small class="v8-muted">${list.length} 份资料</small><table class="v7-table"><thead><tr><th>资料</th><th>日期</th><th>来源</th><th></th></tr></thead><tbody>${rows.map(s=>`<tr><td>${btn('source-detail',h(s.title),s.id,'v7-link')}</td><td>${h(s.publishedAt||s.period||'日期未提供')}</td><td>${h(s.publisher)}</td><td><label><input type="checkbox" data-source-pick="${h(s.id)}" ${S.selected.has(s.id)?'checked':''}>选择</label>${btn('collect-source','收藏',s.id,'v7-link')}</td></tr>`).join('')}</tbody></table>${list.length?'':`<p class="v8-muted">${S.sourceLoading?'正在读取…':'暂未收录'}</p>`}${list.length>50?`<div class="v7-actions">${S.sourcePage?btn('source-page','上一页','-1'):''}<span>${S.sourcePage+1} / ${Math.ceil(list.length/50)}</span>${(S.sourcePage+1)*50<list.length?btn('source-page','下一页','1'):''}</div>`:''}</section>`;}
function showSource(id){const s=allSourceRows().find(s=>s.id===id);if(!s)return;const table=s.holdings?`<small class="v8-muted">占基金净资产 · ${s.complete?'完整披露':'已收录部分'}</small><table class="v7-table"><thead><tr><th>股票</th><th>代码</th><th>占比</th></tr></thead><tbody>${[...s.holdings].sort((a,b)=>(b.weightPercent??-1)-(a.weightPercent??-1)).map(r=>`<tr><td>${h(r.name)}</td><td>${h(r.code)}</td><td>${Number.isFinite(r.weightPercent)?pct(r.weightPercent):'来源占比待核'}</td></tr>`).join('')}</tbody></table>`:'';const observation=s.navObservation;dialog(s.title,`<p class="v8-muted">${h(s.publisher)} · ${h(s.publishedAt||s.period||'')}</p>${s.summary?`<p>${h(s.summary)}</p>`:''}${table}${observation?navTable(observation):''}${s.indexObservation?`<details><summary>最近60条行情</summary><table class="v7-table"><thead><tr><th>日期</th><th>指数点位</th></tr></thead><tbody>${s.indexObservation.points.slice(-60).reverse().map(p=>`<tr><td>${h(p[0])}</td><td>${h(p[1])}</td></tr>`).join('')}</tbody></table></details>`:''}${s.contentCoverage==='link-only'?'<small class="v8-muted">已收录公告索引，正文见原文。</small>':''}${s.dataPoints?.length?`<table class="v7-table"><tbody>${s.dataPoints.map(p=>`<tr><td>${h(p.label)}</td><td>${h(p.value)}</td><td>${h(p.period)}</td></tr>`).join('')}</tbody></table>`:''}<p class="v8-muted">${h((s.locator||'').replace(/[（(]零基页号[^）)]*[）)]/g,''))}</p><div class="v7-actions">${ext(s.url,s.contentCoverage==='inferred-reference'?'目标ETF档案':'原文')}${btn('collect-source','收藏',s.id)}${sourceHighlights(s).length&&s.contentCoverage!=='link-only'?btn('source-summary','摘要',s.id):''}</div>`);}
function reportPicker(f){return f.periods?.length?`<label class="v7-field"><span>持仓报告日</span><select aria-label="持仓报告日" data-report-fund="${h(f.code)}">${f.periods.map(p=>`<option value="${h(p.asOf)}" ${p.asOf===f.disclosure?.asOf?'selected':''}>${h(p.asOf)} · ${p.holdings.length} 只${p.complete?' · 完整披露':''}</option>`).join('')}</select></label>`:'';}
function feeLabel(x){return h(typeof x==='string'?x:Number.isFinite(x?.annualDecimal)?(x.annualDecimal*100).toFixed(2)+'%':Number.isFinite(x?.rawPercentValue)?x.rawPercentValue+'%':'—');}
function navPreview(f){const n=f?.observations?.snapshot;return n&&!/货币/.test(f.type||'')&&Number.isFinite(n.nav)?`<dl class="v8-properties"><dt>单位净值（币种见资料）</dt><dd>${n.nav} · ${h(n.date)}</dd></dl>`:'';}
function navTable(observation){const points=observation.history?.points||[],n=observation.snapshot;return `${n?`<p>来源净值日期 ${h(n.date)} · 原始值 ${h(n.nav)} · 累计值 ${h(n.accNav)}</p>`:''}${points.length?`<p class="v8-muted">${h(points[0][0])} 至 ${h(points.at(-1)[0])} · ${points.length} 条 · 来源观察值</p><details><summary>最近60条记录</summary><table class="v7-table"><thead><tr><th>日期</th><th>来源值</th><th>累计值</th><th>日增长率（%）</th></tr></thead><tbody>${points.slice(-60).reverse().map(p=>`<tr>${p.map(v=>`<td>${h(v??'未提供')}</td>`).join('')}</tr>`).join('')}</tbody></table></details>`:''}<small class="v8-muted">分红、折算及货币基金字段未统一核验；未作为总回报使用。</small>`;}
const forumJobs=new Map();
function ensureForum(id){if(!id||id==='stock')return;if(!forumJobs.has(id))forumJobs.set(id,(async()=>{const {kind,code}=objectIdentity(id),path=`v12/posts/${kind}s/${code}.json`,local=await get('data/'+path,{schemaVersion:1,objectId:id,records:[]});if(local.records?.length){D.forum.records=mergePosts(D.forum.records,local.records);if(S.view==='discussion')render();}loadPublicData(path,local,{timeout:2500}).then(data=>{if(data&&data!==local&&data.records?.length){D.forum.records=mergePosts(D.forum.records,data.records);if(S.view==='discussion')render();}}).catch(()=>{});})());return forumJobs.get(id);}
const forumMaterials=rows=>postMaterials(rows.map(r=>({...r,objectName:objectCards.get(r.objectId)?.name||D.stocks.find(s=>'stock'+s.code===r.objectId)?.name||D.funds.find(f=>f.id===r.objectId)?.name||r.objectId})));
function viewDiscussion(){const mode=S.discussionId.startsWith('stock')?'company':'fund',id=S.discussionId,m=objectModel(id),obj=[...m.funds,...m.companies,...objectCards.values()].find(x=>x.id===id),owned=discussionIds(m,id);if(!S.forumDateTouched)S.forumDay=readableDiscussionDay(D.forum.records||[],owned,S.forumDay,today());for(const objectId of owned){ensureForum(objectId);loadCachedForum(objectId,S.forumDay);}const rows=discussionRows(D.forum.records||[],owned,S.forumDay);return `<h1 class="v7-h1">帖子与评论</h1><div class="v8-tabs">${btn('discussion-mode','基金','fund',mode==='fund'?'on':'')}${btn('discussion-mode','公司','company',mode==='company'?'on':'')}</div>${selector(mode,id,S.discussionSearch,'discussion')}${obj?`<div class="v7-actions">${ext('https://guba.eastmoney.com/list,'+(mode==='fund'?'of':'')+obj.code+'.html','原始讨论区')}${btn('object-profile','基础信息',id)}</div>`:''}<div class="v7-actions"><label>日期 <input type="date" id="forum-date" value="${h(S.forumDay)}" max="${today()}"></label>${btn('forum-read-all','补读全部遗漏')}${btn('forum-read-page','补读本页遗漏')}${btn('forum-analyze','分析所选帖子')}${btn('forum-select-all','选择本页')}</div>${readingBatchMarkup()}${forumStatusMarkup(id)}${rows.map(r=>`<article class="v7-card"><small class="v8-muted">${h(r.date)} · ${h(r.source)} · ${h(objectCards.get(r.objectId)?.name||m.companies.find(x=>x.id===r.objectId)?.name||D.funds.find(f=>f.id===r.objectId)?.name||r.objectId)}${r.boardVerified?'':' · 关联待核'}${r.coverage?.body==='complete'?'':' · 正文待取得'}</small><h3>${h(r.title)}</h3>${r.content?`<details><summary>帖子正文</summary><p class="v11-post-text">${h(r.content)}</p></details>`:''}<details><summary>评论 · ${r.comments?.length?'已取得 '+r.comments.length+(r.coverage?.comments==='complete'?'':' · 继续读取'):r.coverage?.comments==='complete'?'暂无评论':'待取得'}</summary>${(r.comments||[]).map(c=>`<p><small>${h(c.at||'')}${c.replyTo?' · 回复':''}</small><br>${h(c.text)}</p>`).join('')}</details><div class="v7-actions">${ext(r.url,'原帖')}${r.coverage?.body!=='complete'||r.coverage?.comments!=='complete'?btn('forum-fetch','补读本帖遗漏',r.id,'v7-link'):''}${btn('collect-forum','收藏帖子与评论',r.id,'v7-link')}<label><input type="checkbox" data-forum-pick="${h(r.id)}" ${S.forumSelected.has(r.id)?'checked':''}>选择</label></div></article>`).join('')||`<p class="v8-muted">${S.activityLoading?'正在读取…':'暂未取得帖子'}</p>`}<section class="v7-card"><h2>说法核对</h2><form id="verify-form"><label class="v7-field"><textarea name="claim" rows="3" placeholder="输入需要核对的具体说法" required maxlength="2000"></textarea></label><button class="v7-btn primary">核对</button></form></section>`;}

function viewSettings(){return `<h1 class="v7-h1">设置</h1><section class="v7-card"><h2>外观主题</h2><div class="v7-actions">${btn('set-theme','浅色 · 素白暖黄','light',currentTheme()==='light'?'v7-btn primary':'v7-btn')}${btn('set-theme','深色 · 暮色毛玻璃','dark',currentTheme()==='dark'?'v7-btn primary':'v7-btn')}</div></section><section class="v7-card"><h2>AI 服务</h2><form id="settings-form"><label class="v7-field"><span>使用方式</span><select name="mode">${opts([['shared','默认 AI'],['custom','自选 AI']],S.cfg.mode)}</select></label><p class="v8-muted">${S.sharedAvailable?'默认 AI 可用':'默认 AI 尚未配置'}</p><details ${S.cfg.mode==='custom'?'open':''}><summary>自选 AI 配置</summary><label class="v7-field"><span>接口地址</span><input name="url" type="url" value="${h(S.cfg.url)}" placeholder="API 站点或完整接口地址"></label><label class="v7-field"><span>API Key</span><input name="key" type="password" autocomplete="off" value="${h(S.cfg.key)}"></label><label class="v7-field"><span>模型名称</span><input name="model" value="${h(S.cfg.model)}"></label></details><button class="v7-btn primary">保存</button></form></section><section class="v7-card"><h2>持仓备份</h2><div class="v7-actions">${btn('export-account','导出持仓')}${btn('import-account','导入持仓')}<input id="account-file" type="file" accept="application/json" hidden></div></section>`;}

function evidenceMaterials(objectId=S.sourceId,question=''){
 const words=[...new Set((question.match(/[a-zA-Z0-9]{2,}|[\u4e00-\u9fff]{2,}/g)||[]).flatMap(w=>w.length>4?[w,...Array.from({length:w.length-1},(_,i)=>w.slice(i,i+2))]:[w]))];
 const sourceList=sourceRows(objectId).map(s=>({s,score:words.reduce((n,w)=>n+(s.title.includes(w)?1:0),0)+(s.holdings||s.navObservation?0.2:0)})).sort((a,b)=>b.score-a.score).slice(0,24).map(({s})=>({id:s.id,text:[s.title,s.publishedAt,s.period,s.locator,s.contentCoverage==='link-only'?'仅标题及原文入口，正文未读取':'',...sourceHighlights(s).map(i=>i.text),...(s.holdings||[]).map(r=>`${r.code} ${r.name}：${r.weightPercent===null?'占比待核':r.weightPercent+'%'}（占基金净资产）`),s.navObservation?'净值来源观察，尚未核为总回报；'+JSON.stringify(s.navObservation.snapshot||{}):''].filter(Boolean).join('\n'),url:safeUrl(s.url),date:s.publishedAt||s.period||null,locator:s.locator||''}));
 const recent=objectId?eventSelection(D.events,objectModel(objectId),objectId.startsWith('fund')?'fund':'company',objectId,today()).slice(0,6):[];
 return [...sourceList,...recent.map(e=>({id:e.id,text:[e.date,e.title,e.summary,e.contentCoverage==='title-only'?'仅标题，正文未读取':''].filter(Boolean).join(' '),url:safeUrl(e.url),date:e.date,locator:''}))];
}
const storedDismissedAI=read('zhijian-dismissed-ai-v24',{}),dismissedAI=storedDismissedAI&&typeof storedDismissedAI==='object'&&!Array.isArray(storedDismissedAI)?storedDismissedAI:{};
function currentRecentAI(scope=S.view){const job=aiJobs?.latestComplete(scope);if(job)return {value:job.value,entry:job.saved?library.aiEntry(job.value.libraryEntryId):null};const entry=library?.latestAI(scope);return entry?{value:{...entry.aiResult,saved:true},entry}:null;}
function paintAIStatus(){
 if(!aiJobs)return;
 for(const el of document.querySelectorAll('[data-ai-scope]')){const scope=el.dataset.aiScope,job=aiJobs.latest(scope);el.classList.toggle('is-running',Boolean(job&&['running','queued'].includes(job.status)));el.innerHTML=job?h(job.message)+(job.status==='complete'?btn('show-ai-job','查看结果',job.id,'v15-text-link'):''):'';
  let host=el.parentElement.querySelector('[data-ai-recent]');if(!host){host=document.createElement('div');host.dataset.aiRecent=scope;el.insertAdjacentElement('afterend',host);}
  const found=currentRecentAI(scope),latest=found&&dismissedAI[scope]!==recentAIKey(found.value)?found:null,key=latest?JSON.stringify([latest.value.libraryEntryId,latest.value.createdAt,latest.entry?.updatedAt]):'';
  if(host.dataset.resultKey!==key){host.innerHTML=latest?recentAIResult(latest.value,latest.entry):'';host.dataset.resultKey=key;
   if(latest?.entry){const area=host.querySelector('textarea');if(area&&S.aiNoteDrafts?.[latest.entry.id]!==undefined)area.value=S.aiNoteDrafts[latest.entry.id];}}
 }
}
function notifyAIComplete(job){
 let region=$('#ai-completion-notices');if(!region){region=document.createElement('aside');region.id='ai-completion-notices';region.setAttribute('aria-label','任务完成提醒');region.setAttribute('aria-live','polite');document.body.append(region);}
 const notice=document.createElement('section');notice.className='v18-ai-notice';notice.dataset.aiNotice=job.id;notice.innerHTML=`<div><strong>AI分析已完成</strong><p>${h(job.value.result.title)}</p><small>${job.saved?'已自动保存到我的资料库 · AI解读':'结果可查看，请复制或收藏保存'}</small></div><div class="v7-actions">${btn('show-ai-job','查看分析',job.id,'v7-btn primary')}${btn('dismiss-ai-notice','关闭提醒',job.id,'v15-text-link')}</div>`;region.append(notice);while(region.children.length>3)region.firstElementChild.remove();
}
function showAIResult(){if(!S.ai)return;const entry=library.aiEntry(S.ai.libraryEntryId);dialog(S.ai.result.title,aiResultBody(S.ai)+`${entry?`<form class="v18-ai-note" data-ai-note-form="${h(entry.id)}"><label class="v7-field"><span>我的笔记</span><textarea name="note" rows="3" maxlength="20000">${h(S.aiNoteDrafts?.[entry.id]??entry.note)}</textarea></label><button class="v7-btn primary">保存笔记</button></form>`:''}<div class="v7-actions"><span class="v15-progress-note">${h(S.ai.saved===false?'请复制保存结果':'已自动保存到我的资料库 · AI解读')}</span>${btn('organize-ai','收藏与分类')}${btn('ai-library','在资料库查看')}${btn('copy-ai','复制结果')}</div>`);}
function organizeAI(value){const entry=library.aiEntry(value.libraryEntryId);return library.collect(entry||{title:value.result.title,excerpt:[value.result.overview?.text,...value.result.points.map(p=>p.text)].filter(Boolean).join('\n\n'),aiResult:value,referenceId:'ai:'+value.libraryEntryId});}
function aiTitle(task,scope=S.view){const names={news_summary:'事件摘要',news_impact:'事件与持仓关联',news_differences:'事件要点与分歧',news_ask:'事件问答',analysis_module:moduleById(S.analysisModule)[1]+'解读',analysis_overview:'组合整体解读',analysis_cost:'相似基金比较解读',analysis_history:'持有体验解读',analysis_ask:'持仓分析问答'};const selected=scope==='analysis'?((task==='analysis_cost'||task!=='analysis_overview'&&(['peers','fees','changes'].includes(S.analysisModule)||['experience','drawdown'].includes(S.analysisModule)&&S.historyScope==='fund'))?(analysisModel().funds.find(f=>f.id===S.analysisFund)||analysisModel().funds[0]):null):objectCards.get(scope==='news'?S.timelineId:scope==='sources'?S.sourceId:S.discussionId);return (names[task]||({sources:'资料解读',discussion:'帖子与评论解读',library:'收藏资料解读'}[scope])||'AI解读')+' · '+(selected?.name||(scope==='analysis'?'当前组合':scope==='library'?'所选收藏':'我的持仓'));}
function startAI({task,materials=[],question='',scope=S.view,work}){if(S.cfg.mode==='custom'&&(!S.cfg.url||!S.cfg.key||!S.cfg.model))return toast('请在设置中填写模型接口');const cfg=structuredClone(S.cfg),title=aiTitle(task,scope),key=JSON.stringify([scope,task,materials.map(x=>[x.id,x.text||'']),question]);if($('#v7-dialog').open)close();const job=aiJobs.start({scope,title,key,work:async progress=>{const value=work?await work(cfg,progress):{result:await requestAI(cfg,task,materials,question),materials};const generated=value.result.title;value.result.title=value.result.quality?.kind==='source-excerpts'?title+' · 原文要点':generated&&!['摘要','问题','模型结果','AI解读','解读'].includes(generated)&&!title.includes(generated)?(title+' · '+generated).slice(0,180):title;value.task=task;return value;}});paintAIStatus();return job.promise;}
function runAI(task,materials,question=''){if(task.startsWith('analysis_'))materials=selectResearchMaterials(materials,task,S);if(!materials.length&&task!=='verify')return toast('请选择资料');return startAI({task,materials,question});}
function currentAnalysisMaterials(){return researchMaterials(analysisModel(),D.v7,{...S,comparisonCatalogue:D.comparisons});}
async function readEvent(id){const e=D.events.find(x=>x.id===id);if(!e)return;if(markEventAlertRead(id))render();toast('正在读取正文…');try{const x=await eventBody(e);dialog(e.title,`<p class="v8-muted">${h(e.date)} · ${h(e.source)}</p><div class="v15-article-body">${h(x.body)}</div><div class="v7-actions">${ext(e.url,'原文')}${btn('collect-event','收藏',id)}</div>`);}catch(err){toast(err.message);}}

async function onClick(e){if(e.target.closest('#v7-nav a[href="#holdings"],#v25-top-nav a[href="#holdings"],.v7-brand,.v25-top-brand')){S.focus='portfolio';S.detail='portfolio';if(S.view==='holdings')render();}
 const el=e.target.closest('[data-act]');if(!el)return;const act=el.dataset.act,id=el.dataset.id;try{
 if(act==='toggle-theme'){setTheme(currentTheme()==='dark'?'light':'dark');if(S.view==='settings')render();return;}
 if(act==='set-theme'){setTheme(id);if(S.view==='settings')render();return;}
 if(act==='open-alerts'){S.alertFilter='all';return openAlertsDialog();}
 if(act==='filter-alerts'){S.alertFilter=id||'all';return openAlertsDialog();}
 if(act==='mark-alert-read'){markEventAlertRead(id);const wasOpen=$('#v7-dialog').open;render();if(wasOpen)openAlertsDialog();return;}
 if(act==='mark-all-alerts-read'){const allIds=currentAlerts().items.flatMap(x=>x.relatedIds||[x.id]);markAlertsRead(allIds);render();if($('#v7-dialog').open)openAlertsDialog();return toast('已将当前重大转折提醒标为已读');}
 if(act==='go-alerts-timeline'){close();S.timelineAlertsOnly=true;S.timelineId='';S.newsPage=0;location.hash='news';return render();}
 if(act==='focus-alert'){markObjectAlertRead(id);close();S.focus='portfolio';S.detail=id;if(S.view!=='holdings'){location.hash='holdings';return;}render();return;}
 if(act==='alert-ai'){const ev=D.events.find(x=>x.id===id);if(!ev)return toast('未找到该事件');markEventAlertRead(id);close();render();return startAI({task:'news_impact',scope:'news',materials:[{id:ev.id}],question:'请重点说明这条重大事件/转折信号的核心变化、涉及的具体股票/基金、通过哪些基金连接到当前持仓及接下来最值得核对的公告或进展。',work:(cfg,progress)=>analyzeEvents({events:[ev],cfg,task:'news_impact',question:'请重点说明这条重大事件/转折信号的核心变化、涉及的具体股票/基金、通过哪些基金连接到当前持仓及接下来最值得核对的公告或进展。',context:portfolioNewsContext([ev]),progress})});}
 if(act==='timeline-alerts'){S.timelineAlertsOnly=!S.timelineAlertsOnly;S.newsPage=0;return render();}
 if(act==='guide-section'){e.preventDefault();return document.getElementById('guide-'+id)?.scrollIntoView({behavior:'smooth'});}
 if(act==='guide-analysis'){S.analysisModule=id;return location.hash='analysis';}
 if(act==='analysis-peer'){S.peerView='pair';S.analysisPeer=id;return render();}
 if(act==='retry-peer'){D.v7Key=null;return render();}
 if(act==='peer-view'){S.peerView=id;return render();}
 if(act==='peer-scope'){S.peerScope=id;S.peerPage=0;return render();}
 if(act==='peer-page'){S.peerPage=Number(id);return render();}
 if(act==='reload-comparison'){comparisonStore.reset();D.comparisons=null;D.comparisonError=null;return render();}
 if(act==='analysis-module'){S.analysisModule=id;render();document.querySelector('#analysis-detail')?.scrollIntoView({behavior:'smooth',block:'start'});return;}
 if(act==='analysis-directory')return document.querySelector('.v15-directory')?.scrollIntoView({behavior:'smooth',block:'start'});
 if(act==='toggle-analysis-ai'){S.analysisAIOpen=!S.analysisAIOpen;return render();}
 if(act==='overlap-mode'){S.overlapMode=id;return render();}
 if(act==='history-scope'){S.historyScope=id;return render();}
 if(act==='analysis-preset'){if(!D.v7)return toast('正在读取分析数据');return runAI(id,fitMaterials(currentAnalysisMaterials()),'当前模块：'+moduleById(S.analysisModule)[1]);}
 if(act==='dismiss-ai-notice'){document.querySelector(`[data-ai-notice="${CSS.escape(id)}"]`)?.remove();return;}
 if(act==='ai-library'){close();library.showAIEntries();return;}
 if(['open-recent-ai','organize-recent-ai','copy-recent-ai'].includes(act)){const recent=currentRecentAI();if(!recent)return;S.ai=recent.value;if(act==='open-recent-ai')return showAIResult();if(act==='organize-recent-ai')return organizeAI(S.ai);return navigator.clipboard.writeText([S.ai.result.overview?.text,...S.ai.result.points.map(p=>p.text)].filter(Boolean).join('\n\n')).then(()=>toast('已复制'));}
 if(act==='dismiss-recent-ai'){const recent=currentRecentAI();if(recent){dismissedAI[S.view]=recentAIKey(recent.value);put('zhijian-dismissed-ai-v24',dismissedAI);paintAIStatus();}return;}
 if(act==='organize-ai')return organizeAI(S.ai);
 if(act==='show-ai-job'){const job=aiJobs.get(id);if(job?.value){S.ai={...job.value,saved:job.saved};return showAIResult();}return;}
 if(act==='read-event')return readEvent(id);
 if(act==='clear-target'){if(put('zhijian-targets-v13',null)){S.goal=null;render();}return;}
 if(act==='clear-holdings')return saveAccount([]);
 if(act==='delete-direct')return saveAccount(S.account.items.filter(r=>r.code!==id));
 if(act==='forum-read-all'||act==='forum-read-page')return startReadingBatch(act==='forum-read-page');
 if(act==='go-reader'){S.discussionId=readingBatch?.scopeId||'';S.forumDay=readingBatch?.date||S.forumDay;S.forumDateTouched=true;location.hash='discussion';return render();}
 if(act==='dismiss-reader-notice'){document.querySelector('[data-reader-notice]')?.remove();return;}
 if(act==='forum-fetch')return fetchForumNow(id);
 if(act==='close')return close();if(act==='edit-holdings')return editHoldings();
 if(act==='remove-holding'){syncEditor();editingRows.splice(Number(id),1);return showHoldingEditor();}
 if(act==='add-fund'){const row=(L1||[]).find(x=>x[0]===id);if(!row)return;$('#v7-q').value='';$('#v7-results').innerHTML='';if($('#holding-form')){syncEditor();if(!editingRows.some(r=>r.code===id))editingRows.push({code:id,name:row[1],type:row[2],amount:''});return showHoldingEditor();}addingFund=row;return dialog(row[1],`<form id="quick-add-form"><label class="v7-field"><span>当前持有金额（元）</span><input name="amount" type="number" min="0.01" step="0.01" value="${h(S.account.items.find(x=>x.code===id)?.amount??'')}" required autofocus></label><button class="v7-btn primary">保存持仓</button></form>`);}
 if(act==='target-reference'){const card=await ensureObject('fund'+id),target=D.funds.find(f=>f.code===id);return dialog('目标ETF参考',`<p class="v8-muted">${h(card.name)} · ${h(target?.disclosure?.asOf||'')} · 占目标ETF净资产；未计入联接基金的股票占比。</p><div class="v8-related-list">${(target?.holdings||[]).slice(0,10).map(r=>`<div><span>${h(r.name)}</span><strong>${pct(r.weight)}</strong></div>`).join('')}</div>${btn('go-source','查看目标ETF资料','fund'+id)}`);}if(act==='object-profile'){const card=await ensureObject(id);return dialog(card.name,profileMarkup(card)+(card.kind==='fund'?navPreview(D.funds.find(f=>f.id===id)):''));}if(act==='inspect')return showDetail(id);if(act==='all-related')return paintInspector(!$('#v8-inspector').dataset.all);
 if(act==='graph-home'){S.focus='portfolio';showDetail('portfolio');graph.update(model(),S.focus,{alerts:currentAlerts().byObject,selected:'portfolio'});$('#graph-focus-label').textContent='';return;}if(act==='graph-minus')return graph?.zoom(1/1.15);if(act==='graph-plus')return graph?.zoom(1.15);if(act==='graph-fit')return graph?.fit();
 if(act==='retry-holdings'){const task=loadAccountObjects();render();return task;}
 if(act==='v7-reload'){if(start&&D.v7&&!D.v7Error&&location.protocol!=='file:'){location.reload();return;}return ensureAnalysisData(true);}
 if(act==='v7-ai'||act==='analysis-ai'){if(!D.v7)return toast('请先读取分析数据');return runAI(act==='analysis-ai'?'analysis_overview':id,fitMaterials(currentAnalysisMaterials()));}
 if(act==='ai-result')return showAIResult();
 if(act==='ai-evidence'){if(el.closest('[data-ai-recent]'))S.ai=currentRecentAI()?.value||S.ai;const material=S.ai?.materials.find(x=>x.id===id);if(material)return dialog('分析依据',`<pre class="v14-evidence">${h(material.text)}</pre>${btn('ai-result','返回解读')}`);return;}
 if(act==='timeline-scope'){S.timelineScope=id;S.newsPage=0;return render();}
 if(act==='analysis-tab'){S.analysis=id;return render();}
 if(act==='timeline-mode'){S.timelineMode=id;S.timelineId='';S.newsPage=0;S.timelineSearch='';S.selected.clear();return render();}if(act==='older'){S.older=!S.older;if(S.older&&!D.archivesLoaded){const index=await loadPublicData('archive/index.json',await get('data/archive/index.json',{months:[]}));const groups=await Promise.all(index.months.filter(x=>/^\d{4}-\d{2}$/.test(x)).map(async month=>loadPublicData('archive/'+month+'.json',await get('data/archive/'+month+'.json',{events:[]}))));D.archivedEvents=groups.flatMap(x=>x.events);D.events=[...new Map([...D.events,...D.archivedEvents].map(e=>[e.id,e])).values()];D.archivesLoaded=true;}return render();}
 if(act==='go-timeline'){S.timelineMode=id.startsWith('fund')?'fund':'company';S.timelineId=id;await loadObjectStreams(id);return location.hash='news';}
 if(act==='go-source'){if($('#v7-dialog').open)close();location.hash='sources';S.view='sources';return selectSource(id);}if(act==='source-detail')return showSource(id);
 if(act==='discussion-mode'){S.forumSelected.clear();S.discussionId=id==='fund'?'':'stock';return render();}
 if(act==='collect-event'){const ev=D.events.find(x=>x.id===id);return library.collect({title:ev.title,url:ev.url,excerpt:ev.summary||'',referenceId:'event:'+id});}
 if(act==='collect-source'){const s=allSourceRows().find(x=>x.id===id);return library.collect({title:s.title,url:s.url,excerpt:sourceHighlights(s).map(x=>x.text).join('\n\n'),referenceId:s.id});}
 if(act==='news-page'){S.newsPage=Math.max(0,S.newsPage+Number(id));return render();}if(act==='source-page'){S.sourcePage=Math.max(0,S.sourcePage+Number(id));return render();}if(act==='source-summary'){const s=allSourceRows().find(x=>x.id===id);if(s.contentCoverage==='link-only')return toast('请先打开原文');return runAI('summary',[{id:s.id,text:sourceHighlights(s).map(x=>x.text).join('\n'),url:s.url,date:s.publishedAt,locator:(s.locator||'').replace(/[（(]零基页号[^）)]*[）)]/g,'')}]);}
 if(act==='source-qa')return $('#ai-workbench input[name=question]')?.focus();
 if(act==='ai-summary')return pageAI({preset:'summary'});
 if(act==='forum-select-all'){for(const el of document.querySelectorAll('[data-forum-pick]')){el.checked=true;S.forumSelected.add(el.dataset.forumPick);}return;}
 if(act==='forum-analyze'){let selected=(D.forum.records||[]).filter(r=>S.forumSelected.has(r.id)).slice(0,30);await Promise.all(selected.map(r=>ensureForum(r.objectId)));selected=uniquePosts((D.forum.records||[]).filter(r=>S.forumSelected.has(r.id))).slice(0,30);selected=selected.filter(r=>r.content||r.comments?.length);if(!selected.length)return toast('请先读取所选帖子的正文与评论');return runAI('discussion_summary',forumMaterials(selected),'整理所选帖子及已取得评论中的主要说法；保留分歧，逐条引用原帖，不把网友判断当作已核实事实。');}
 if(act==='collect-forum'){const initial=D.forum.records.find(x=>x.id===id);await ensureForum(initial.objectId);const r=D.forum.records.find(x=>x.id===id&&x.objectId===initial.objectId),text=[r.title,r.content||'',...(r.comments||[]).map(c=>(c.at||'')+' '+c.text)].join('\n\n');return library.collect({title:r.title,url:r.url,excerpt:text.slice(0,20000),note:[r.date,r.coverage?.comments==='complete'?'':'评论为已取得部分',text.length>20000?'已保存前20000字，完整内容见原帖':''].filter(Boolean).join(' · '),referenceId:'forum:'+r.id});}
 if(act==='verify-claim'){const [oid,date,index]=id.split('|'),block=D.forum.claims.find(x=>x.objectId===oid&&x.date===date),claim=block?.claims?.[Number(index)];if(claim)return runAI('verify',evidenceMaterials(oid),claim.text);return;}
 if(act==='forum-verify'){const r=D.forum.records.find(x=>x.id===id);return runAI('verify',evidenceMaterials(S.discussionId),r.claim||r.title);}
 if(act==='collect-ai'){const ids=new Set(S.ai.result.points.flatMap(p=>p.sourceIds));const refs=S.ai.materials.filter(s=>ids.has(s.id));return library.collect({title:S.ai.result.title,excerpt:S.ai.result.points.map(p=>p.text).join('\n'),url:refs[0]?.url||'',note:'模型生成'+refs.map(s=>'\n'+(s.date||'')+' '+s.url).join(''),referenceId:'ai:'+crypto.randomUUID()});}
 if(act==='copy-ai')return navigator.clipboard.writeText([S.ai.result.overview?.text,...S.ai.result.points.map(p=>(p.heading?p.heading+'：':'')+p.text)].filter(Boolean).join('\n\n')).then(()=>toast('已复制'));
 if(act==='go-settings'){close();return location.hash='settings';}
 if(act==='export-account'){const blob=new Blob([JSON.stringify({format:'zhijian-holdings',...S.account},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='持仓.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return;}
 if(act==='import-account')return $('#account-file').click();
 }catch(err){toast(err.message);}}
function syncEditor(){for(const el of document.querySelectorAll('[data-amount-index]'))editingRows[Number(el.dataset.amountIndex)].amount=el.value;}
function saveAccount(rows){S.analysisFund='';S.analysisPeer='';D.v7Key=null;analysisRequest++;const value={...normalizeAmounts(rows),savedAt:new Date().toISOString()};if(put('zhijian-holdings-v08',value)){S.account=value;S.accountLoading=Boolean(value.items.length);S.focus='portfolio';S.detail='portfolio';S.timelineId='';close();render();loadAccountObjects();toast('持仓已保存');}}
async function onSubmit(e){if(e.target.matches('[data-ai-note-form]')){e.preventDefault();const id=e.target.dataset.aiNoteForm,note=new FormData(e.target).get('note');if(library.saveAINote(id,note)){delete S.aiNoteDrafts?.[id];paintAIStatus();toast('笔记已保存到这份分析');}else toast('笔记保存失败，请复制后重试');return;}const form=e.target,id=form.id;if(!['v15-analysis-ai-form','v7-ai-form','holding-form','quick-add-form','inline-holding-form','target-form','ai-workbench','scenario-form','bounds-form','settings-form','verify-form','qa-form'].includes(id))return;e.preventDefault();const data=Object.fromEntries(new FormData(form));if(e.submitter?.name)data[e.submitter.name]=e.submitter.value;try{
 if(id==='holding-form'){syncEditor();return saveAccount(editingRows);}
 if(id==='v15-analysis-ai-form'){if(!D.v7)return toast('正在读取分析数据');return runAI('analysis_ask',fitMaterials(currentAnalysisMaterials()),data.question);}
 if(id==='v7-ai-form'){if(!D.v7)return toast('请先读取分析数据');return runAI('analysis_ask',fitMaterials(currentAnalysisMaterials()),data.question);}
 if(id==='inline-holding-form')return saveAccount(S.account.items.map(r=>r.code===form.dataset.code?{...r,amount:data.amount}:r));
 if(id==='target-form'){const m=model(),weights=Object.fromEntries(Object.entries(data).map(([id,x])=>[id,Number(x)]));validateTargets(m,weights);const baseline={};for(const f of m.funds){const n=f.observations?.snapshot;if(n&&Number.isFinite(n.nav)&&n.nav>0)baseline[f.id]={amount:f.amount,nav:n.nav,date:n.date};}const goal={weights,baseline,savedAt:new Date().toISOString()};if(put('zhijian-targets-v13',goal)){S.goal=goal;render();toast('已保存目标与参考值');}return;}
 if(id==='ai-workbench')return pageAI(data);
 if(id==='quick-add-form'){const items=structuredClone(S.account.items),existing=items.find(x=>x.code===addingFund[0]);if(existing)existing.amount=data.amount;else items.push({code:addingFund[0],name:addingFund[1],type:addingFund[2],amount:data.amount});return saveAccount(items);}
 if(id==='settings-form'){if(put('zhijian-v07-cfg',data)){S.cfg=data;toast('已保存');}return;}
 if(id==='bounds-form'){const value={};for(const [k,v]of Object.entries(data)){value[k]=v===''?null:Number(v);if(value[k]!==null&&(!Number.isFinite(value[k])||value[k]<0||k==='loss'&&value[k]===0||['fund','company'].includes(k)&&value[k]>100||k==='horizon'&&(value[k]<1||value[k]>600)))throw Error('上限数值无效');}if(put('zhijian-boundaries-v08',value)){S.bounds=value;render();toast('已保存');}return;}
 if(id==='scenario-form'){const m=model(),shock=Number(data.shock);if(!Number.isFinite(shock)||shock< -100||shock>100)throw Error('涨跌幅须为−100%至100%');const share=data.scope==='all'?100:m.funds.find(f=>f.id===data.scope)?.share??m.companies.find(c=>c.id===data.scope)?.share;if(!Number.isFinite(share))throw Error('请选择对象');const amount=m.total*share/100*shock/100;$('#scenario-result').innerHTML=`<div class="v8-metrics">${metric('组合变化',pct(share*shock/100))}${metric('金额变化',cash(amount))}</div>${S.bounds.loss!==null?`<small>${Math.max(0,-amount)>S.bounds.loss?'超过损失关注金额':'未超过损失关注金额'}</small>`:''}`;return;}
 if(id==='verify-form')return runAI('verify',evidenceMaterials(S.discussionId,data.claim),String(data.claim).replace(/@\S+/g,'').trim());
 if(id==='qa-form'){await loadObjectStreams(S.sourceId);return runAI('qa',evidenceMaterials(S.sourceId,data.question),data.question);}
 }catch(err){toast(err.message);}}
async function onChange(e){const el=e.target;if(el.id==='overlap-fund-a'||el.id==='overlap-fund-b'){S[el.id==='overlap-fund-a'?'overlapA':'overlapB']=el.value;S.overlapMode='pair';return render();}if(['v24-peer-horizon','v24-peer-family','v24-peer-sort'].includes(el.id)){S[{'v24-peer-horizon':'peerHorizon','v24-peer-family':'peerFamily','v24-peer-sort':'peerSort'}[el.id]]=el.value;S.peerPage=0;return render();}if(el.id==='v16-peer-select'){S.analysisPeer=el.value;return ensureAnalysisData();}if(el.id==='v7-analysis-fund'){S.analysisFund=el.value;S.analysisPeer='';S.peerPage=0;S.peerSearch='';return render();}if(el.dataset.sourcePick){el.checked?S.selected.add(el.dataset.sourcePick):S.selected.delete(el.dataset.sourcePick);return;}if(el.id==='forum-date'){S.forumDay=el.value;S.forumDateTouched=true;S.forumSelected.clear();return render();}if(el.dataset.forumPick){el.checked?S.forumSelected.add(el.dataset.forumPick):S.forumSelected.delete(el.dataset.forumPick);return;}if(el.dataset.reportFund){const f=D.funds.find(f=>f.code===el.dataset.reportFund);Object.assign(f,f.periods?validateRelations({fundCode:f.code,periods:f.periods},f.code,{asOf:el.value}):await objectStore.relations(f.code,{asOf:el.value}));S.focus=f.id;S.detail=f.id;return render();}if(el.name==='mode'&&el.closest('#settings-form')){el.form.querySelector('details').open=el.value==='custom';return;}if(el.dataset.eventPick){el.checked?S.selected.add(el.dataset.eventPick):S.selected.delete(el.dataset.eventPick);const b=document.querySelector('[data-act="ai-summary"]');if(b)b.disabled=!S.selected.size;return;}
 if(el.matches('[data-timeline-object]'))return selectTimeline(el.value);if(el.matches('[data-discussion-object]')){const id=el.value;S.discussionId=id;S.forumSelected.clear();S.activityLoading=id;render();if(id)await loadObjectStreams(id);if(S.discussionId===id){S.activityLoading='';if(S.view==='discussion')render();}return;}
 if(el.id==='source-object')return selectSource(el.value);
 if(el.id==='account-file'&&el.files[0])try{const data=JSON.parse(await el.files[0].text());if(data.format!=='zhijian-holdings')throw Error('持仓文件格式无效');saveAccount(data.items);}catch(err){toast(err.message);}}
function onInput(e){const el=e.target;if(el.id==='v24-peer-search'){S.peerSearch=el.value;S.peerPage=0;const pos=el.selectionStart;clearTimeout(comparisonSearchTimer);comparisonSearchTimer=setTimeout(()=>{if(S.view==='analysis'&&S.analysisModule==='peers'){render();const input=document.getElementById('v24-peer-search');input?.focus({preventScroll:true});input?.setSelectionRange(pos,pos);}},220);return;}if(el.name==='note'&&el.closest('[data-ai-note-form]')){S.aiNoteDrafts??={};S.aiNoteDrafts[el.closest('form').dataset.aiNoteForm]=el.value;}if(el.name==='question'&&el.closest('#ai-workbench, #v7-ai-form, #v15-analysis-ai-form'))S.aiQuestions[S.view]=el.value;if(el.id==='holding-search')search(el.value,$('#holding-results')).catch(err=>toast(err.message));if(el.id==='v7-q')search(el.value,$('#v7-results')).catch(err=>toast(err.message));
 if(el.dataset.amountIndex!==undefined){syncEditor();$('#editor-total').textContent=cash(editingRows.reduce((s,r)=>s+(Number(r.amount)||0),0));}
 if(el.matches('[data-timeline-search]')){S.timelineSearch=el.value;searchTimeline(el).catch(err=>toast(err.message));}
 if(el.matches('[data-discussion-search]')){S.discussionSearch=el.value;searchObjects(el,'discussion',S.discussionId.startsWith('stock')?'company':'fund').catch(err=>toast(err.message));}
 if(el.id==='source-object-query')searchObjects(el,'source',null).catch(err=>toast(err.message));
 if(el.id==='source-query'){S.sourceQuery=el.value;S.sourcePage=0;clearTimeout(onInput.t);onInput.t=setTimeout(()=>{const pos=el.selectionStart;render();$('#source-query').focus();$('#source-query').setSelectionRange(pos,pos);},250);}
 if(el.closest('#scenario-form')&&$('#scenario-result'))$('#scenario-result').innerHTML='';}


function holdingStatusText(f){return ({'via-target-etf':'本基金未披露直接股票，可查看目标ETF参考。','holds-funds':'来源列示持有基金，见上方明细。','source-missing':'公开来源暂缺股票明细。','no-stock-by-design':'当前分类与来源表未列示股票。','pending-retry':'当前尚未取得本基金或目标ETF的股票明细。'})[f.holdingStatus]||'来源未列示股票明细。';}
function heldFundsMarkup(f){const x=f.profile?.holdingExtra;if(!x?.heldFunds?.length)return '';return `<h3>持有基金</h3><small>来源表列值 · 报告日期未提供</small><div class="v8-related-list">${x.heldFunds.map(r=>`<button data-act="object-profile" data-id="fund${h(r.fundCode)}"><span>${h(r.fundName)}</span><small>${pct(r.weight)}</small><span>↗</span></button>`).join('')}</div>`;}
function eventLabels(e){return [...new Map((e.entities||[]).map(x=>[x.kind+'|'+x.code,x])).values()].map(x=>{const id=x.kind+x.code;const name=x.name||objectCards.get(id)?.name||D.funds.find(f=>f.id===id)?.name||D.stocks.find(s=>s.code===x.code)?.name||x.code;const label=({fund:'基金',stock:'股票',company:'企业',market:'市场',unassigned:'待归属'})[x.kind]||'关联对象';return `<span>${h(label)} · ${h(name)} ${h(x.code)}</span>`;}).join(' ');}

function aiPanel(){return `<section class="v15-ai-panel" aria-label="AI分析"><div class="v15-ai-panel-head">${icon('spark')}<h2>AI分析</h2>${S.view==='news'?'<span>勾选事件，或分析当前对象最近30条</span>':''}</div><form id="ai-workbench"><div class="v15-ai-presets"><button class="v15-button" name="preset" value="summary">${S.view==='news'?'整体与逐条摘要':'摘要'}</button><button class="v15-button" name="preset" value="impact">与持仓的关联</button><button class="v15-button" name="preset" value="differences">要点与分歧</button>${S.view==='sources'?'<button class="v15-button" name="preset" value="search">辅助查询</button>':''}</div><label class="v15-question"><input name="question" maxlength="2000" aria-label="AI提问" placeholder="也可以写下你想了解的问题" value="${h(S.aiQuestions[S.view]||'')}"><button class="v15-send" name="preset" value="custom" aria-label="发送分析问题">${icon('arrow')}</button></label></form><div class="v15-ai-status" data-ai-scope="${S.view}" aria-live="polite"></div></section>`;}

const fitMaterials=fitTextMaterials;
function portfolioNewsContext(events){const m=model(),codes=new Set(events.flatMap(e=>(e.entities||[]).filter(t=>['stock','company'].includes(t.kind)).map(t=>t.code)));return {id:'portfolio-context',text:'当前组合基金及资金比例：\n'+m.funds.map(f=>`${f.name} ${f.code}：${pct(f.share)}；持仓报告日${f.disclosure?.asOf||'待更新'}。\n`+f.holdings.filter(r=>codes.has(r.code)).map(r=>`${r.name} ${r.code}：占基金净资产${pct(r.weight)}，按当前金额折算占组合${pct(f.share*r.weight/100)}。`).join('\n')).join('\n'),date:today(),url:null};}
async function pageAI(data){
 const scope=S.view;if(scope==='news'){const preset=data.preset||'custom',events=S.selected.size?D.events.filter(x=>S.selected.has(x.id)):S.timelineId?eventSelection(D.events,timelineModel(),S.timelineMode,S.timelineId,today(),S.older):portfolioEvents(D.events,model(),S.timelineMode,today(),S.older);if(preset==='custom'&&!String(data.question||'').trim())return toast('请输入问题或选择上方选项');if(S.selected.size>29&&preset==='impact'||S.selected.size>30)return toast('每次最多分析30份材料；关联分析预留一份组合资料，请减少勾选。');const task=({summary:'news_summary',impact:'news_impact',differences:'news_differences'})[preset]||'news_ask',context=preset==='impact'?portfolioNewsContext(events.slice(0,29)):null;return startAI({task,scope,materials:events.slice(0,context?29:30).map(e=>({id:e.id})),question:data.question||'',work:(cfg,progress)=>analyzeEvents({events,cfg,task,question:data.question||'',context,progress})});}
 const preset=data.preset||'custom',questions={summary:'先写一段清楚的整体摘要，再按主题写简明要点。',impact:'说明材料与当前持仓的基金和公司有什么关联，按具体事件和持有路径讲清楚。',differences:'整理主要说法与分歧，区分原始事实、网友判断和待核事项。',search:'根据问题查找所给资料中的相关依据，列出已找到和未找到的信息。'};let materials=[];
 if(S.view==='library')materials=library.analysisMaterials();

 if(S.view==='sources'){
  const question=(data.question||'').trim();if(preset==='search'&&question){const hits=await objectStore.search(question,null,5);await Promise.allSettled(hits.map(x=>ensureObject(x.id)));if(!hits.length){const objects=await objectStore.objects();const explicit=objects.filter(x=>question.includes(x.code)||x.name.length>2&&question.includes(x.name)).slice(0,5);await Promise.allSettled(explicit.map(x=>ensureObject(x.id)));materials=explicit.flatMap(x=>evidenceMaterials(x.id,question));}else materials=hits.flatMap(x=>evidenceMaterials(x.id,question));}
  if(!materials.length)materials=evidenceMaterials(S.sourceId,data.question||'');if(S.selected.size)materials=materials.filter(x=>S.selected.has(x.id));
 }
 if(S.view==='discussion'){const ids=[...discussionIds(objectModel(S.discussionId),S.discussionId)];await Promise.all(ids.map(ensureForum));const posts=discussionRows(uniquePosts(D.forum.records.filter(r=>!S.forumSelected.size||S.forumSelected.has(r.id))),new Set(ids),S.forumDay,preset==='impact'?29:30).filter(r=>r.content||r.comments?.length);materials=forumMaterials(posts);}
 if(!materials.length)return toast(S.view==='library'?'请勾选要分析的收藏文字':'当前没有可分析材料，请选择对象或先读取资料');
 if(preset==='custom'&&!String(data.question||'').trim())return toast('请输入问题或选择上方选项');
 if(preset==='impact'){const m=model();materials=materials.slice(0,29);materials.push({id:'portfolio-context',text:'当前输入金额折算的资金占比（不含金额）：\n'+m.funds.map(f=>`${f.name} ${f.code}：${pct(f.share)}；报告日 ${f.disclosure?.asOf||'缺失'}；关联股票 ${f.holdings.slice(0,20).map(r=>`${r.name} ${r.code}（占基金净资产${pct(r.weight)}）`).join('、')}`).join('\n'),url:null,date:today()});}
 const task=S.view==='discussion'?({summary:'discussion_summary',impact:'discussion_impact',differences:'discussion_differences'}[preset]||'discussion_ask'):(preset==='summary'?'summary':'qa');
 return runAI(task,fitMaterials(materials),[questions[preset]||'',data.question||''].filter(Boolean).join('\n'));
}
function loadCachedForum(id,day){const k=id+'|'+day;if(localForumJobs.has(k))return;localForumJobs.set(k,(async()=>{try{const res=await fetch(apiURL('/api/forum?objectId='+encodeURIComponent(id)+'&date='+day));if(!res.ok)return;const data=await res.json();localForumStatus.set(k,data);if(data.records?.length)D.forum.records=mergePosts(D.forum.records,data.records);if(S.view==='discussion'&&S.forumDay===day)render();}catch{}})());}
function readingBatchMarkup(){if(!readingBatch?.status)return '';const b=readingBatch,label=['queued','running'].includes(b.status)?'正在补读':b.status==='complete'?'补读完成':'补读已结束';return `<p class="v8-muted" role="status">${h(label)} · ${h(b.date)} · ${b.finished||0}/${b.total||0} 个对象${b.status==='partial'?' · 部分来源尚未返回':''}</p>`;}
async function startReadingBatch(pageOnly=false){
 const owned=discussionIds(objectModel(S.discussionId),S.discussionId),rows=discussionRows(D.forum.records||[],owned,S.forumDay),ids=pageOnly?[...new Set(rows.filter(r=>r.coverage?.body!=='complete'||r.coverage?.comments!=='complete').map(r=>r.objectId))]:[...owned].filter(id=>/^(fund|stock)[0-9A-Z]{1,12}$/.test(id));
 if(!ids.length)return toast(pageOnly?'本页已有内容均已读取':'请先选择基金或股票');if(ids.length>256)return toast('请先选择一只基金或股票，再补读其关联内容');
 try{const r=await fetch(apiURL('/api/forum/batch'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({objectIds:ids,date:S.forumDay})}),d=await r.json();if(!r.ok)throw Error(d.error||'暂时无法启动补读');readingBatch={...d,scopeId:S.discussionId,loaded:[]};put('zhijian-forum-reading-v20',readingBatch);if(S.view==='discussion')render();pollReadingBatch(d.id);}catch(e){toast(e.message);}
}
async function pollReadingBatch(id){const token=++readerPoll;const poll=async()=>{if(token!==readerPoll)return;try{const r=await fetch(apiURL('/api/forum/batch?jobId='+encodeURIComponent(id))),d=await r.json();if(!r.ok)throw Error(d.error||'补读进度暂不可用');readingBatch={...readingBatch,...d};readingBatch.loaded??=[];
 for(const oid of d.completed||[])if(!readingBatch.loaded.includes(oid)){const res=await fetch(apiURL('/api/forum?objectId='+encodeURIComponent(oid)+'&date='+d.date));if(res.ok){const value=await res.json();D.forum.records=mergePosts(D.forum.records,value.records||[]);localForumStatus.set(oid+'|'+d.date,value);readingBatch.loaded.push(oid);}}
 put('zhijian-forum-reading-v20',readingBatch);if(S.view==='discussion')render();if(['queued','running'].includes(d.status))setTimeout(poll,3000);else{let region=$('#ai-completion-notices');if(!region){region=document.createElement('aside');region.id='ai-completion-notices';region.setAttribute('aria-live','polite');document.body.append(region);}region.querySelector('[data-reader-notice]')?.remove();const n=document.createElement('section');n.className='v18-ai-notice';n.dataset.readerNotice='true';n.innerHTML=`<strong>补读已结束</strong><p>${h(d.date)} · ${d.finished}/${d.total} 个对象${d.status==='partial'?' · 部分来源尚未返回':''}</p><div class="v7-actions">${btn('go-reader','查看帖子与评论')}${btn('dismiss-reader-notice','关闭提醒','','v15-text-link')}</div>`;region.append(n);}}
 catch(e){if(token!==readerPoll)return;if(S.view==='discussion')toast('补读仍在后台运行，正在重新连接进度');setTimeout(poll,15000);}};poll();}
function forumStatusMarkup(id){const owned=discussionIds(objectModel(id),id),values=[...localForumStatus].filter(([key])=>key.endsWith('|'+S.forumDay)&&owned.has(key.split('|')[0])).map(([,v])=>v);if(!values.length)return '';const running=values.some(v=>['queued','running'].includes(v.status)),partial=values.some(v=>v.status==='partial'),complete=values.some(v=>v.status==='complete');const label=running?'正在读取正文与评论，可继续浏览其他页面…':partial?'已保留读到的内容，剩余内容可继续读取。':complete?'本次读取已完成。':'';return `<p class="v8-muted" role="status">${h(label)}</p>`;}
async function fetchForumNow(postId=''){
 const day=S.forumDay,owned=discussionIds(objectModel(S.discussionId),S.discussionId),visible=discussionRows(D.forum.records||[],owned,day),row=postId?D.forum.records.find(r=>r.id===postId&&r.date===day):null,groups=new Map();
 for(const r of row?[row]:visible){if(!row&&r.coverage?.body==='complete'&&r.coverage?.comments==='complete')continue;const ids=groups.get(r.objectId)||[];if(/^(?:\d{1,24}|sina:\d{1,24}:\d{1,24})$/.test(r.id))ids.push(r.id);groups.set(r.objectId,ids);}
 if(!groups.size&&/^(fund|stock)[0-9A-Z]{1,12}$/.test(S.discussionId))groups.set(S.discussionId,[]);
 if(!groups.size)return toast('请选择基金、股票或需要读取的帖子');
 const entries=[...groups];if(!postId&&/^(fund|stock)[0-9A-Z]{1,12}$/.test(S.discussionId)&&!groups.has(S.discussionId))entries.unshift([S.discussionId,[]]);const tasks=entries.slice(0,8);let outstanding=tasks.length;S.activityLoading=S.discussionId||'portfolio';
 const done=()=>{if(--outstanding===0){S.activityLoading='';if(S.view==='discussion')render();toast('本次读取已结束，取得的正文与评论已保留');}};
 for(const [id,postIds] of tasks){
  const key=id+'|'+day;localForumStatus.set(key,{status:'queued'});
  try{const r=await fetch(apiURL('/api/forum'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({objectId:id,date:day,postIds:postIds.slice(0,30),allMissing:true})});const d=await r.json();if(!r.ok)throw Error(d.error||'当前服务不支持按需读取');
   const poll=async()=>{try{const res=await fetch(apiURL('/api/forum?objectId='+encodeURIComponent(id)+'&date='+day));if(!res.ok)throw Error('读取状态暂不可用');const x=await res.json();localForumStatus.set(key,x);if(x.records)D.forum.records=mergePosts(D.forum.records,x.records);if(S.view==='discussion'&&S.forumDay===day)render();if(['queued','running'].includes(x.status))setTimeout(poll,3000);else done();}catch(e){localForumStatus.set(key,{status:'partial',message:e.message});done();}};poll();
  }catch(e){localForumStatus.set(key,{status:'partial',message:e.message});done();toast(e.message);}
 }
 if(S.view==='discussion')render();
}

boot().catch(err=>{$('#v7-view').innerHTML='<div class="v7-empty">页面未能加载，请刷新重试。</div>';console.error(err);});
