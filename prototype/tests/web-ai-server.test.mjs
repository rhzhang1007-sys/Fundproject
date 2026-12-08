import test from 'node:test';import assert from 'node:assert/strict';import http from 'node:http';import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';import os from 'node:os';import path from 'node:path';
import {createHandler,readServerConfig} from '../web-ai-server.mjs';
async function fixture(run,{upstream,budget=5,...extra}={}){const tmp=await mkdtemp(path.join(os.tmpdir(),'fund-ai-test-'));const key='test-key-not-real';const config={url:'https://example.test/v1/chat/completions',key,model:'glm-5.3-flash',input:.8,output:2.8,budget,ledger:path.join(tmp,'usage.json'),...extra};let received;const server=http.createServer(createHandler({config,root:new URL('../dist',import.meta.url).pathname,upstream:upstream||(async(url,options)=>{received=options;return {ok:true,text:async()=>JSON.stringify({choices:[{message:{content:JSON.stringify({title:'摘要',points:[{text:'报告增长5%',sourceIds:['s1']}]})}}],usage:{prompt_tokens:20,completion_tokens:20}})};} )}));await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;try{await run({base,config,received:()=>received,key});}finally{await new Promise(resolve=>server.close(resolve));await rm(tmp,{recursive:true,force:true});}}
async function request(url,options={}){return new Promise((resolve,reject)=>{const req=http.request(url,{method:options.method||'GET',headers:options.headers||{}},res=>{const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>{const raw=Buffer.concat(chunks).toString();resolve({status:res.statusCode,text:async()=>raw,json:async()=>JSON.parse(raw)});});});req.on('error',reject);req.end(options.body);});}
const body={task:'summary',materials:[{id:'s1',text:'报告增长5%',url:'https://example.com'}],question:''};
const post=(base,value=body,headers={})=>request(base+'/api/ai',{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(value)});
test('共享AI保留服务端Key及固定提示，网页只收到已校验结果',async()=>fixture(async({base,received,key,config})=>{const status=await(await request(base+'/api/ai/status')).text();assert.ok(!status.includes(key));const response=await post(base);assert.equal(response.status,200);assert.equal((await response.json()).result.points[0].text,'报告增长5%');const sent=JSON.parse(received().body);assert.match(sent.messages[0].content,/仅处理输入材料/);assert.equal(sent.max_tokens,8192);assert.equal(received().headers.Authorization,'Bearer '+key);assert.ok(JSON.parse(await readFile(config.ledger)).costCNY>0);}));
test('客户端不能指定系统提示、模型或跨站使用共享接口',async()=>fixture(async({base})=>{assert.equal((await post(base,{...body,messages:[]})).status,400);assert.equal((await post(base,{...body,task:'__proto__'})).status,400);assert.equal((await post(base,body,{Origin:'https://evil.test'})).status,403);assert.equal((await post(base,body,{Host:'evil.test'})).status,403);assert.equal((await request(base+'/.env.local')).status,404);}));
test('失败保留预留，预算不足不再次请求，不输出上游错误原文',async()=>{let calls=0;await fixture(async({base,config,key})=>{let r=await post(base);assert.equal(r.status,502);assert.ok(!(await r.text()).includes(key));const ledger=JSON.parse(await readFile(config.ledger));assert.ok(ledger.reservedCNY>0);r=await post(base);assert.equal(r.status,502);assert.match(await r.text(),/额度/);assert.equal(calls,1);},{budget:.04,upstream:async()=>{calls++;return {ok:false,status:500};}});});
test('模型增加未提供数字时保留解读并标记对应数值，不追加付费调用',async()=>{let calls=0;await fixture(async({base})=>{const r=await post(base);assert.equal(r.status,200);const d=await r.json();assert.match(d.result.points[0].text,/数值待对照/);assert.match(d.result.points[0].text,/继续推进/);assert.ok(!JSON.stringify(d.result).includes('999'));assert.equal(calls,1);},{upstream:async()=>{calls++;return {ok:true,text:async()=>JSON.stringify({choices:[{message:{content:JSON.stringify({title:'摘要',points:[{text:'增长999%，项目继续推进',sourceIds:['s1']}]})}}]})};}});});

test('过期价格参考不会继续开放共享AI付费接口',async()=>fixture(async({base})=>{assert.equal((await(await request(base+'/api/ai/status')).json()).sharedAvailable,false);assert.equal((await post(base)).status,503);},{priceReviewAfter:'2000-01-01'}));

test('origin使用网页来源，本机留空，路径或认证信息不被接受',async()=>{const env={WEB_LLM_API_KEY:'',WEB_LLM_API_URL:'',WEB_LLM_MODEL:'',WEB_LLM_ORIGIN:''};assert.equal((await readServerConfig(env)).origin,'');assert.equal((await readServerConfig({...env,WEB_LLM_ORIGIN:'https://fund.example.com/'})).origin,'https://fund.example.com');await assert.rejects(()=>readServerConfig({...env,WEB_LLM_ORIGIN:'https://fund.example.com/api/ai'}),/不能包含路径/);await assert.rejects(()=>readServerConfig({...env,WEB_LLM_ORIGIN:'https://user:password@fund.example.com'}),/认证信息/);});

test('站方只填写API站点或v1根地址时自动补全接口路径',async()=>{for(const url of ['https://api.example.com','https://api.example.com/v1/','https://api.example.com/v1/chat/completions']){const c=await readServerConfig({WEB_LLM_API_KEY:'',WEB_LLM_API_URL:url,WEB_LLM_MODEL:'test',WEB_LLM_ORIGIN:''});assert.equal(c.url,'https://api.example.com/v1/chat/completions');}});
test('v7预设在共享接口使用统一提示，访客问题不能替换系统规则',async()=>fixture(async({base,received})=>{const response=await post(base,{...body,task:'analysis_limits',question:'说明这些材料的限制'});assert.equal(response.status,200);const sent=JSON.parse(received().body);assert.match(sent.messages[0].content,/crossCheck=agree/);assert.match(sent.messages[0].content,/累计净值比值不等于分红再投资收益/);assert.match(sent.messages[1].content,/说明这些材料的限制/);}));
test('引用编号缺失保留文字但不编造来源',async()=>fixture(async({base})=>{const r=await post(base);assert.equal(r.status,200);const d=await r.json();assert.deepEqual(d.result.points[0].sourceIds,[]);assert.ok(d.result.quality.unmappedBlocks);},{upstream:async()=>({ok:true,text:async()=>JSON.stringify({choices:[{message:{content:JSON.stringify({title:'摘要',points:[{text:'项目继续推进',sourceIds:['fake']}]})}}],usage:{prompt_tokens:10,completion_tokens:10}})})}));
test('模型返回普通文字也保留结果，不因JSON格式丢弃',async()=>fixture(async({base})=>{const r=await post(base);assert.equal(r.status,200);const d=await r.json();assert.equal(d.result.points[0].text,'项目继续推进');},{upstream:async()=>({ok:true,text:async()=>JSON.stringify({choices:[{message:{content:'项目继续推进'}}],usage:{prompt_tokens:10,completion_tokens:10}})})}));
test('Pages frontend and backend have different hosts; preflight and analysis use one exact allowed origin',async()=>fixture(async({base,key})=>{
 const headers={Host:'fund-api.example.com',Origin:'https://rhzhang1007-sys.github.io'};
 const pre=await request(base+'/api/ai',{method:'OPTIONS',headers:{...headers,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'content-type'}});
 assert.equal(pre.status,204);
 const r=await post(base,body,headers);assert.equal(r.status,200);assert.ok(!(await r.text()).includes(key));
 const bad=await request(base+'/api/ai',{method:'OPTIONS',headers:{...headers,Origin:'https://evil.test','Access-Control-Request-Method':'POST'}});assert.equal(bad.status,403);
 assert.equal((await request(base+'/api/health',{headers:{Host:'fund-api.example.com'}})).status,200);
 assert.equal((await request(base+'/api/health',{headers:{Host:'evil.test'}})).status,403);
},{origin:'https://rhzhang1007-sys.github.io',serviceOrigin:'https://fund-api.example.com'}));
test('CORS applies to AI status, news and both forum job endpoints, without granting credential or wildcard access',async()=>fixture(async({base})=>{
 for(const route of ['/api/ai/status','/api/news/body','/api/forum','/api/forum/batch']){
  const response=await new Promise((resolve,reject)=>{const req=http.request(base+route,{method:'OPTIONS',headers:{Host:'fund-api.example.com',Origin:'https://rhzhang1007-sys.github.io','Access-Control-Request-Method':route.includes('status')||route.includes('news')?'GET':'POST','Access-Control-Request-Headers':'content-type'}},res=>{res.resume();res.on('end',()=>resolve(res));});req.on('error',reject);req.end();});
  assert.equal(response.statusCode,204);assert.equal(response.headers['access-control-allow-origin'],'https://rhzhang1007-sys.github.io');assert.equal(response.headers['access-control-allow-credentials'],undefined);
 }
 const bad=await request(base+'/api/ai',{method:'OPTIONS',headers:{Host:'fund-api.example.com',Origin:'https://rhzhang1007-sys.github.io','Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'authorization'}});assert.equal(bad.status,403);
},{origin:'https://rhzhang1007-sys.github.io',serviceOrigin:'https://fund-api.example.com'}));
test('local remains loopback by default; separate service origin validates path and explicit cloud listen host',async()=>{
 const env={WEB_LLM_API_KEY:'',WEB_LLM_API_URL:'',WEB_LLM_MODEL:'',WEB_LLM_ORIGIN:'',WEB_LLM_SERVICE_ORIGIN:'',WEB_LLM_LISTEN_HOST:''};
 assert.equal((await readServerConfig(env)).listenHost,'127.0.0.1');
 const c=await readServerConfig({...env,WEB_LLM_ORIGIN:'https://rhzhang1007-sys.github.io',WEB_LLM_SERVICE_ORIGIN:'https://api.example.com/',WEB_LLM_LISTEN_HOST:'0.0.0.0'});assert.equal(c.serviceOrigin,'https://api.example.com');assert.equal(c.listenHost,'0.0.0.0');
 await assert.rejects(()=>readServerConfig({...env,WEB_LLM_SERVICE_ORIGIN:'https://api.example.com/api'}));
});
test('a restarted free backend still uses the cloud reservation before paying for another model call',async()=>{
 let ledger=null,calls=0;const stateStore={read:async()=>ledger?{value:structuredClone(ledger)}:null,reserveBudget:async(day,amount,budget)=>{ledger??={date:day,calls:0,costCNY:0,reservedCNY:0};if(ledger.costCNY+ledger.reservedCNY+amount>budget)throw Error('今日默认AI额度已用完，可使用自己的接口');ledger.calls++;ledger.reservedCNY+=amount;return{id:'r',ledger:structuredClone(ledger)};}};
 const options={stateStore,budget:.04,upstream:async()=>{calls++;return{ok:false,status:500};}};
 await fixture(async({base})=>assert.equal((await post(base)).status,502),options);
 await fixture(async({base})=>{const r=await post(base);assert.equal(r.status,502);assert.match(await r.text(),/额度/);},options);assert.equal(calls,1);
});
test('successful model text is retained when usage settlement is temporarily unavailable; reservation remains',async()=>{
 let saved;const stateStore={read:async()=>null,reserveBudget:async(day,amount)=>({id:'r',ledger:saved={date:day,calls:1,costCNY:0,reservedCNY:amount}}),settleBudget:async()=>{throw Error('unavailable');}};
 await fixture(async({base})=>{const r=await post(base);assert.equal(r.status,200);assert.equal((await r.json()).result.points[0].text,'报告增长5%');assert.ok(saved.reservedCNY>0);},{stateStore});
});
test('multiple users can invoke default AI concurrently within the concurrency cap without serial blocking',async()=>{
 let active=0,maxActive=0;
 await fixture(async({base})=>{
  const results=await Promise.all([post(base),post(base),post(base)]);
  assert.ok(results.every(r=>r.status===200));
  assert.ok(maxActive>=2,'expected concurrent upstream model calls');
 },{upstream:async()=>{active++;maxActive=Math.max(maxActive,active);await new Promise(r=>setTimeout(r,60));active--;return {ok:true,text:async()=>JSON.stringify({choices:[{message:{content:JSON.stringify({title:'摘要',points:[{text:'报告增长5%',sourceIds:['s1']}]})}}],usage:{prompt_tokens:20,completion_tokens:20}})};}});
});
