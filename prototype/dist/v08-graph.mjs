import {graphSubset} from './v08-model.mjs';
const h=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const weight=v=>Number.isFinite(v)?v.toFixed(2)+'%':'占比待核';
const WORLD_W=1120,WORLD_H=660,NODE_W=240;
export function createGraph(root,api){
 let m,focus='portfolio',selected='portfolio',hovered=null,alerts=new Map(),z=1,x=0,y=0,pan=null,pts=new Map(),pinch=null,gestureScale=1,anim;
 let currentEdges=[],currentById=new Map();
 root.innerHTML=`<div class="g-viewport" tabindex="0" aria-label="关联图谱"><div class="g-world"><svg class="g-lines" width="${WORLD_W}" height="${WORLD_H}" aria-hidden="true"></svg><div class="g-nodes"></div></div></div>`;
 const view=root.querySelector('.g-viewport'),world=root.querySelector('.g-world'),nodes=root.querySelector('.g-nodes'),svg=root.querySelector('svg');
 function transform(smooth=true){world.style.transition=smooth?'transform 420ms cubic-bezier(.22,1,.36,1)':'none';world.style.transform=`translate(${x}px,${y}px) scale(${z})`;}
 function fit(){
  const vw=view.clientWidth||1020,vh=view.clientHeight||590;
  z=Math.max(.45,Math.min(1.18,(vw-20)/WORLD_W,(vh-14)/WORLD_H));
  x=(vw-WORLD_W*z)/2;y=(vh-WORLD_H*z)/2;
  transform();
 }
 function zoom(next,cx=view.clientWidth/2,cy=view.clientHeight/2){const old=z;z=Math.max(.35,Math.min(2.5,next));x=cx-(cx-x)*z/old;y=cy-(cy-y)*z/old;transform(false);}

 function connectedSet(targetId){
  if(!targetId||targetId==='portfolio')return null;
  const set=new Set([targetId]);
  const node=currentById.get(targetId);
  if(!node)return null;
  if(node.kind==='fund'){
   set.add('portfolio');
   for(const [a,b] of currentEdges)if(a===targetId)set.add(b);
  }else if(node.kind==='company'){
   set.add('portfolio');
   for(const [a,b] of currentEdges)if(b===targetId)set.add(a);
  }
  return set;
 }

 function applyHighlight(){
  const activeId=hovered||(selected&&selected!=='portfolio'?selected:focus!=='portfolio'?focus:null);
  const set=connectedSet(activeId);
  for(const el of nodes.children){
   const id=el.dataset.graphId;
   el.classList.toggle('is-active',Boolean(activeId&&id===activeId));
   el.classList.toggle('is-connected',Boolean(set&&set.has(id)));
   el.classList.toggle('is-dimmed',Boolean(set&&!set.has(id)));
  }
  for(const path of svg.querySelectorAll('path')){
   const a=path.dataset.from,b=path.dataset.to;
   const lit=Boolean(set&&set.has(a)&&set.has(b));
   path.classList.toggle('is-lit',lit);
   path.classList.toggle('is-dimmed',Boolean(set&&!lit));
  }
 }

 function layoutColumn(count,minStep,maxSpan,nodeH=60){
  if(count<=1)return {start:(WORLD_H-nodeH)/2,step:0};
  const step=Math.min(minStep,maxSpan/(count-1));
  const total=(count-1)*step+nodeH;
  return {start:Math.max(8,(WORLD_H-total)/2),step};
 }

 function update(model,next=focus,opts={}){
  m=model;focus=next;
  if(opts.alerts instanceof Map)alerts=opts.alerts;
  if(opts.selected!==undefined)selected=opts.selected;
  const group=graphSubset(m,focus),arr=[],edges=[];
  const maxFund=Math.max(1,...group.funds.map(f=>Number.isFinite(f.share)?f.share:0));
  const maxComp=Math.max(1,...group.companies.map(c=>Number.isFinite(c.share)?c.share:0));
  if(group.kind==='portfolio'){
   arr.push({id:'portfolio',name:'我的组合',sub:m.total?'¥'+m.total.toLocaleString('zh-CN'):'',meta:`${m.funds.length} 只基金`,kind:'portfolio',x:16,y:(WORLD_H-68)/2,pctBar:null});
   const fCol=layoutColumn(group.funds.length,70,564,60);
   group.funds.forEach((f,i)=>{
    arr.push({id:f.id,name:f.name,sub:f.share.toFixed(2)+'%',kind:'fund',x:424,y:fCol.start+i*fCol.step,pctBar:Math.max(6,Math.min(100,(f.share/maxFund)*100))});
    edges.push(['portfolio',f.id]);
   });
   const cCol=layoutColumn(group.companies.length,64,580,60);
   group.companies.forEach((c,i)=>{
    arr.push({id:c.id,name:c.name,sub:weight(c.share),kind:'company',x:864,y:cCol.start+i*cCol.step,pctBar:Number.isFinite(c.share)?Math.max(6,Math.min(100,(c.share/maxComp)*100)):0});
    for(const f of group.funds)if(c.paths.some(p=>p.fundId===f.id))edges.push([f.id,c.id]);
   });
  }else if(group.kind==='fund'&&group.root){
   const f=group.root;
   arr.push({id:f.id,name:f.name,sub:weight(f.share),kind:'fund',x:120,y:(WORLD_H-68)/2,pctBar:100});
   const cCol=layoutColumn(group.companies.length,64,580,60);
   const weights=group.companies.map(c=>f.holdings.find(r=>r.code===c.code)?.weight??0);
   const maxW=Math.max(1,...weights);
   group.companies.forEach((c,i)=>{
    const w=f.holdings.find(r=>r.code===c.code)?.weight;
    arr.push({id:c.id,name:c.name,sub:weight(w),kind:'company',x:720,y:cCol.start+i*cCol.step,pctBar:Number.isFinite(w)?Math.max(6,Math.min(100,(w/maxW)*100)):0});
    edges.push([f.id,c.id]);
   });
  }else if(group.root){
   const c=group.root;
   arr.push({id:c.id,name:c.name,sub:weight(c.share),kind:'company',x:720,y:(WORLD_H-68)/2,pctBar:100});
   const funds=group.funds.slice(0,8);
   const fCol=layoutColumn(funds.length,74,564,60);
   funds.forEach((f,i)=>{
    arr.push({id:f.id,name:f.name,sub:weight(f.share),kind:'fund',x:120,y:fCol.start+i*fCol.step,pctBar:Math.max(6,Math.min(100,(f.share/maxFund)*100))});
    edges.push([f.id,c.id]);
   });
  }
  const byId=new Map(arr.map(n=>[n.id,n]));
  currentEdges=edges;
  currentById=byId;
  for(const el of nodes.children)if(!byId.has(el.dataset.graphId)){el.classList.add('leaving');setTimeout(()=>{if(el.classList.contains('leaving'))el.remove();},300);}
  for(const n of arr){
   let el=[...nodes.children].find(el=>el.dataset.graphId===n.id);
   if(!el){el=document.createElement('article');el.dataset.graphId=n.id;el.className='g-node '+n.kind;el.style.opacity='0';nodes.append(el);requestAnimationFrame(()=>el.style.opacity='1');}
   el.classList.remove('leaving');
   el.style.left=n.x+'px';el.style.top=n.y+'px';
   const alert=alerts.get(n.id);
   const badge=alert&&!alert.indirect&&!alert.read?`<span class="g-badge is-${h(alert.level)}">${h(alert.label)}</span>`:'';
   const bar=n.pctBar!==null?`<span class="g-bar" aria-hidden="true"><i style="width:${n.pctBar.toFixed(1)}%"></i></span>`:'';
   const meta=n.meta?`<span class="g-meta">${h(n.meta)}</span>`:'';
   el.innerHTML=`<button class="g-focus" data-g-focus="${h(n.id)}"><span class="g-head"><strong>${h(n.name)}</strong>${badge}</span><span class="g-sub"><small>${h(n.sub)}</small>${meta}</span>${bar}</button><button class="g-detail" data-g-detail="${h(n.id)}" aria-label="查看${h(n.name)}详情">↗</button>`;
  }
  clearTimeout(anim);
  anim=setTimeout(()=>{
   svg.innerHTML=edges.map(([aId,bId])=>{
    const a=byId.get(aId),b=byId.get(bId);
    if(!a||!b)return '';
    const cy=31,mx=(a.x+NODE_W+b.x)/2;
    return `<path data-from="${h(aId)}" data-to="${h(bId)}" d="M${a.x+NODE_W},${a.y+cy} C${mx},${a.y+cy} ${mx},${b.y+cy} ${b.x},${b.y+cy}"/>`;
   }).join('');
   applyHighlight();
  },20);
  fit();
 }

 function setSelected(id){selected=id||'portfolio';applyHighlight();}
 function setAlerts(nextAlerts){if(nextAlerts instanceof Map){alerts=nextAlerts;if(m)update(m,focus,{alerts,selected});}}

 root.addEventListener('click',e=>{const f=e.target.closest('[data-g-focus]'),d=e.target.closest('[data-g-detail]');if(d){selected=d.dataset.gDetail;applyHighlight();api.details(d.dataset.gDetail);}else if(f){selected=f.dataset.gFocus;api.focus(f.dataset.gFocus);update(m,f.dataset.gFocus,{alerts,selected});}});
 nodes.addEventListener('pointerover',e=>{const card=e.target.closest('.g-node');if(card&&card.dataset.graphId!==hovered){hovered=card.dataset.graphId;applyHighlight();}});
 nodes.addEventListener('pointerleave',()=>{if(hovered){hovered=null;applyHighlight();}});
 view.addEventListener('wheel',e=>{if(e.ctrlKey||e.metaKey){e.preventDefault();const r=view.getBoundingClientRect();zoom(z*Math.exp(-e.deltaY*.008),e.clientX-r.left,e.clientY-r.top);}else{e.preventDefault();x-=e.deltaX;y-=e.deltaY;transform(false);}},{passive:false});
 view.addEventListener('gesturestart',e=>{e.preventDefault();gestureScale=z;},{passive:false});view.addEventListener('gesturechange',e=>{e.preventDefault();zoom(gestureScale*e.scale);},{passive:false});
 view.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;view.setPointerCapture(e.pointerId);pts.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pts.size===2){const [a,b]=[...pts.values()];pinch={distance:Math.hypot(a.x-b.x,a.y-b.y),z};}else pan={x:e.clientX,y:e.clientY,baseX:x,baseY:y};});
 view.addEventListener('pointermove',e=>{if(!pts.has(e.pointerId))return;pts.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pts.size===2&&pinch){const[a,b]=[...pts.values()],r=view.getBoundingClientRect();zoom(pinch.z*Math.hypot(a.x-b.x,a.y-b.y)/pinch.distance,(a.x+b.x)/2-r.left,(a.y+b.y)/2-r.top);}else if(pan){x=pan.baseX+e.clientX-pan.x;y=pan.baseY+e.clientY-pan.y;transform(false);}});
 const stop=e=>{pts.delete(e.pointerId);pan=null;pinch=null;};view.addEventListener('pointerup',stop);view.addEventListener('pointercancel',stop);
 view.addEventListener('keydown',e=>{if(e.key==='+'||e.key==='='){e.preventDefault();zoom(z*1.15);}if(e.key==='-'){e.preventDefault();zoom(z/1.15);}if(e.key==='0')fit();});
 return {update,fit,zoom:factor=>zoom(z*factor),setSelected,setAlerts};
}
