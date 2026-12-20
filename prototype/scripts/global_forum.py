"""Resumable forum queue for EVERY directory identity. No portfolio or fixed whitelist.

Coverage is evidence, not a promise: queued/listed/body/comment/model states are separate.
A refused source cools down globally; pagination and budget never turn unknown into zero.
"""
import argparse,json,time,hashlib
from itertools import zip_longest
from collections import defaultdict
from datetime import datetime,timedelta
from pathlib import Path
from zoneinfo import ZoneInfo
import refresh_public_data as u
from build_global_foundation import load,write,shard
from public_transport import CurlPublicFetcher
from publish_object_activity import publish
from public_comments import read_comments
from forum_schedule import collection_day,batch_allowed
from public_post_material import merge_material, hydrate, pending

ROOT=Path(__file__).resolve().parents[2]

def run(root=ROOT,config=None,fetch=None,as_of=None,deadline=None):
    root=Path(root);dist=root/'prototype/dist/data';config=config or load(root/'prototype/config/public-updates.json')
    if config.get('enabled') is not True or config.get('forumDaily',{}).get('enabled') is not True:return dict(status='disabled',networkRequests=0)
    day=as_of or collection_day(config.get('forumDaily',{}));target=(day-timedelta(days=1)).isoformat();window=(day-timedelta(days=29)).isoformat();now=datetime.now(ZoneInfo('Asia/Shanghai')).isoformat(timespec='seconds')
    identities=load(dist/'v10/objects.json')['objects']
    funds=[x for x in identities if x['kind']=='fund'];stocks=[x for x in identities if x['kind']=='stock']
    registry=[x for pair in zip_longest(funds,stocks) for x in pair if x is not None];settings=config.get('forumDaily',{})
    pointer=dist/'v10/corpus-pointer.json';marker=root/'prototype/.public-corpus/checkpoint.json'
    if pointer.exists() and (not marker.exists() or load(marker).get('sha256')!=load(pointer).get('sha256')):raise ValueError('Restore the private corpus checkpoint before resuming')
    state_path=dist/'v10/forum-state.json';state=load(state_path) if state_path.exists() else dict(schemaVersion=1,cursor=0,detailCursor=0,objects={})
    allowed,gate_reason=batch_allowed(state,settings,day,now)
    if not allowed:return dict(status=gate_reason,scope=len(registry),networkRequests=0)
    if state.get('batchDate')!=day.isoformat():state['batchDate']=day.isoformat();state['batchesStarted']=0
    state['batchesStarted']=state.get('batchesStarted',0)+1
    deadline=deadline or time.monotonic()+int(settings.get('batchSeconds',900))
    live_fetch=fetch is None
    fetch=fetch or CurlPublicFetcher(config.get('requestIntervalSeconds',1),deadline=deadline)
    u.LLM_DEADLINE=deadline;u.MODEL_CIRCUIT_ERROR=None;u.LLM_LIVE_BILLING=True
    # Billing follows the real call date, not an old observation/backfill date.
    billing=datetime.now(ZoneInfo('Asia/Shanghai')).date().isoformat();u.init_llm(dist/'v08/llm-usage'/f'{billing}.json',billing)
    shards={};dirty=set();errors=[];listed=0;pages=0;visited=0;scanned_objects=0;cold_skipped=0;enriched=0;body_attempts=0;started=time.monotonic()
    cold_interval=max(0,int(settings.get('coldFundIntervalDays',0)))
    cold_streak=max(1,int(settings.get('coldEmptyStreak',2)))
    def _load_shard(key):
        if key not in shards:
            path=root/'prototype/.public-corpus/activity'/key
            legacy_path=dist/'v10/activity'/key
            shards[key]=load(path) if path.exists() else load(legacy_path) if legacy_path.exists() else dict(schemaVersion=1,objects={})
        return shards[key]
    def has_recent_posts(obj):
        key=f"{obj['kind']}s/{shard(obj['code'])}.json"
        recs=_load_shard(key)['objects'].get(obj['id'],{}).get('forum',{}).get('records',[])
        return any(window<=r.get('date','')<=day.isoformat() for r in recs)
    def activity(obj):
        key=f"{obj['kind']}s/{shard(obj['code'])}.json"
        _load_shard(key)
        dirty.add(key);entry=shards[key]['objects'].setdefault(obj['id'],dict(news=[],forum={}))
        forum=entry.setdefault('forum',{})
        for field in ['records','metrics','claims']:forum[field]=[r for r in forum.get(field,[]) if window<=r.get('date','')<=day.isoformat()]
        return forum
    def checkpoint():
        for key in dirty:write(root/'prototype/.public-corpus/activity'/key,shards[key])
        dirty.clear();write(state_path,state)
    def refusal():
        state['cooldownUntil']=(datetime.now(ZoneInfo('Asia/Shanghai'))+timedelta(hours=24)).isoformat(timespec='seconds');state['lastError']='source-refused'
    remaining=max(1,deadline-time.monotonic());list_deadline=min(deadline-min(60,remaining/4),time.monotonic()+int(settings.get('listBatchSeconds',600)))
    try:
        from forum_repair import repair_queue
        repairs=repair_queue(root,state,registry,activity,checkpoint,min(deadline-60,time.monotonic()+int(settings.get('repairBatchSeconds',120))),limit=int(settings.get('repairObjectsPerBatch',4))) if live_fetch else {'attempted':0,'newReadableBodies':0}
        # Repairs have their own reserved budget; the list phase is timed afresh.
        list_deadline=min(deadline-60,time.monotonic()+int(settings.get('listBatchSeconds',180)))
        while visited<min(len(registry),int(settings.get('maxVisitsPerBatch',len(registry)))) and time.monotonic()<list_deadline:
            i=state['cursor']%len(registry);obj=registry[i];state['cursor']=(i+1)%len(registry);visited+=1
            oid=obj['id'];task=state['objects'].setdefault(oid,{})
            if task.get('throughDay','')>=target or task.get('retryAfter','')>now:continue
            if cold_interval>1 and obj['kind']=='fund':
                if task.get('nextListDay','')>day.isoformat():cold_skipped+=1;continue
                if not task.get('scan') and task.get('throughDay') and task.get('coveredFrom','')<task['throughDay'] and not has_recent_posts(obj):
                    due=(datetime.strptime(task['throughDay'],'%Y-%m-%d').date()+timedelta(days=cold_interval)).isoformat()
                    if due>day.isoformat():
                        task['tier']='cold';task['nextListDay']=due;cold_skipped+=1;continue
            scanned_objects+=1
            forum=activity(obj);code=('of' if obj['kind']=='fund' else '')+obj['code']
            if not task.get('scan') or task['scan']['from']<window:
                start=max(window,(day-timedelta(days=max(1,int(settings.get('collectionDays',1))))).isoformat(),(datetime.strptime(task['throughDay'],'%Y-%m-%d').date()+timedelta(days=1)).isoformat() if task.get('throughDay') else target)
                task['scan']=dict(page=1,**{'from':start,'to':target},lastDate=None,lastSignature=None)
            scan=task['scan']
            # Abandon an old backfill window when daily-only collection is requested.
            if scan['from']<target and int(settings.get('collectionDays',1))==1:
                task['scan']=scan=dict(page=1,**{'from':target,'to':target},lastDate=None,lastSignature=None)
            posts={r['id']:r for r in forum['records']}
            try:
                for _ in range(int(settings.get('pagesPerVisit',3))):
                    if time.monotonic()>=list_deadline:break
                    raw=u._forum_payload(fetch,code,scan['page']);pages+=1
                    signature=hashlib.sha256(','.join(str(x.get('post_id')) for x in raw).encode()).hexdigest()
                    if raw and signature==scan.get('lastSignature'):raise ValueError('Repeated forum source page')
                    dates=[];ordered=True;last=scan.get('lastDate')
                    for x in raw:
                        if not u.forum_native(x,code):continue
                        if x.get('post_top_status') in (None,0):
                            date=str(x.get('post_publish_time',''))[:10];datetime.strptime(date,'%Y-%m-%d')
                            if last and date>last:ordered=False
                            last=date;dates.append(date)
                        row=u._forum_row(x,code,day.isoformat())
                        if scan['from']<=row['date']<=scan['to']:
                            old=posts.get(row['id'],{});combined=merge_material(old,row)
                            if old.get('commentCount')!=row.get('commentCount') and combined.get('coverage'):
                                combined['coverage']={**combined['coverage'],'comments':'partial'}
                                combined.pop('commentCursor',None)
                            posts[row['id']]=combined
                    if not ordered:raise ValueError('Forum publication order changed; boundary unproven')
                    scan.update(lastDate=last,lastSignature=signature,page=scan['page']+1)
                    cap=max(1,int(config.get('maxPostsPerObject',30)))
                    grouped=defaultdict(list)
                    for row in posts.values():grouped[row['date']].append(row)
                    forum['records']=[r for rows in grouped.values() for r in sorted(rows,key=lambda r:(r.get('publishedAt') or r['date'],r['id']),reverse=True)[:cap]]
                    capped=sum(r['date']==scan['to'] for r in forum['records'])>=cap and (scan['from']==scan['to'] or scan['page']>6)
                    forum['listCoverage']=dict(status='pending-pages',start=scan['from'],end=scan['to'],nextPage=scan['page'],checkedAt=now)
                    if not raw or dates and dates[-1]<scan['from'] or capped:
                        task['throughDay']=scan['to'];task['coveredFrom']=min(task.get('coveredFrom',scan['from']),scan['from']);task.pop('retryAfter',None)
                        forum['listCoverage'].update(status='daily-cap-reached' if capped else 'source-window-complete',postLimit=cap);by_day=defaultdict(list)
                        for row in forum['records']:
                            if scan['from']<=row['date']<=scan['to']:by_day[row['date']].append(row)
                        metrics={x['date']:x for x in forum['metrics']}
                        metric_day=datetime.strptime(scan['from'],'%Y-%m-%d').date()
                        while metric_day.isoformat()<=scan['to']:
                            date=metric_day.isoformat();rows=by_day.get(date,[])
                            history=sorted([x for x in metrics.values() if x['date']<date and x.get('coverage')=='publication-boundary'],key=lambda x:x['date'])[-20:]
                            z=None
                            if len(history)==20:
                                mean=sum(x['sampledPosts'] for x in history)/20;sd=(sum((x['sampledPosts']-mean)**2 for x in history)/20)**.5
                                if sd:z=(len(rows)-mean)/sd
                            metrics[date]=dict(objectId=oid,date=date,sampledPosts=len(rows),readCount=sum(x['readCount'] for x in rows) if all(type(x.get('readCount')) is int for x in rows) else None,commentCount=sum(x['commentCount'] for x in rows) if all(type(x.get('commentCount')) is int for x in rows) else None,coverage='daily-cap' if capped else 'publication-boundary',zScore=None if capped else z,countBasis='publication-day-posts; observed cumulative engagement')
                            metric_day+=timedelta(days=1)
                        forum['metrics']=list(metrics.values());task.pop('scan');listed+=1
                        if obj['kind']=='fund':
                            if forum['records']:
                                task['emptyStreak']=0;task['tier']='hot';task.pop('nextListDay',None)
                            else:
                                task['emptyStreak']=int(task.get('emptyStreak') or 0)+1
                                if cold_interval>1 and (task['emptyStreak']>=cold_streak or task.get('coveredFrom',scan['from'])<scan['to']):
                                    task['tier']='cold';task['nextListDay']=(day+timedelta(days=cold_interval)).isoformat()
                        break
            except u.SourceRefused:refusal();raise
            except TimeoutError:raise
            except (ValueError,RuntimeError,OSError) as exc:
                task['lastError']=str(exc)[:160];task['retryAfter']=(datetime.now(ZoneInfo('Asia/Shanghai'))+timedelta(hours=2)).isoformat(timespec='seconds');errors.append(dict(objectId=oid,stage='list',reason=task['lastError']))
                # A changed ordering cannot continue from a false boundary on the next run.
                if 'order changed' in str(exc):task.pop('scan',None)
            if scanned_objects%10==0:checkpoint()
        checkpoint()
        # Bodies/comments are public-source work. They must never depend on a model,
        # a minimum post count, or completion of pagination for that object.
        # A separate public provider improves A-share coverage; per-source state
        # lives in the same private corpus checkpoint as the collected material.
        from forum_object import collect as collect_object
        extra_end=min(deadline-60,time.monotonic()+120)
        stock_queue=[x for x in stocks if x['code'].startswith(('0','3','6'))]
        for _ in range(2 if live_fetch else 0):
            if not stock_queue or time.monotonic()>extra_end-30:break
            cursor=state.get('sinaCursor',0)%len(stock_queue);obj=stock_queue[cursor];state['sinaCursor']=cursor+1
            forum=activity(obj);initial=forum.get('sinaSnapshot')
            try:
                result=collect_object(root,obj['id'],target,min(55,int(extra_end-time.monotonic())),providers=('sina',),initial=initial if initial and initial.get('date')==target else None)
                forum['sinaSnapshot']=result
                existing={r['id']:r for r in forum['records']};existing.update({r['id']:r for r in result['records']})
                forum['records']=list(existing.values());checkpoint()
            except (ValueError,RuntimeError,OSError) as exc:errors.append(dict(objectId=obj['id'],stage='sina',reason=str(exc)[:160]))
        oldest=max(window,(day-timedelta(days=3)).isoformat())
        candidates=[]
        for obj in registry:
            if obj['id'] not in state['objects']:continue
            forum=activity(obj)
            rows=[r for r in forum['records'] if oldest<=r['date']<=target and r.get('source')!='新浪股市汇' and pending(r,now)]
            if rows:candidates.append((obj,rows))
        candidates.sort(key=lambda pair:(not any(r['date']==target for r in pair[1]),state['objects'][pair[0]['id']].get('lastDetailAt',''),pair[0]['id']))
        news_model_status={'status':'separate-news-job'}
        material_fetch=CurlPublicFetcher(config.get('requestIntervalSeconds',1),timeout=12,deadline=deadline,max_attempts=1) if live_fetch else fetch
        detail_challenged=False
        for obj,rows in candidates[:int(settings.get('detailObjectsPerBatch',34595))]:
            if detail_challenged or time.monotonic()>deadline-35:break
            oid=obj['id'];forum=activity(obj)
            # Give each object a small turn; failed pages cannot starve all peers.
            rows.sort(key=lambda r:(r['date']!=target,-int(r['date'].replace('-','')),bool(r.get('content')),r.get('materialCheckedAt',''),r['id']))
            for row in rows[:int(settings.get('detailsPerVisit',3))]:
                if detail_challenged or time.monotonic()>deadline-35:break
                before=(row.get('coverage') or {}).get('body')=='complete'
                body_attempts+=int(not before)
                hydrate(material_fetch,row,int(settings.get('commentPagesPerVisit',3)))
                enriched+=int(not before and (row.get('coverage') or {}).get('body')=='complete')
                if row.get('materialErrors'):
                    errors.append(dict(objectId=oid,postId=row['id'],stage='material',reasons=row['materialErrors']))
                    if 'source-challenge' in row['materialErrors']:
                        detail_challenged=True
                state['objects'][oid]['lastDetailAt']=datetime.now(ZoneInfo('Asia/Shanghai')).isoformat(timespec='microseconds')
                activity(obj);checkpoint()
            selected=[r for r in forum['records'] if r['date']==target]
            state['objects'][oid]['bodyCoverage']=dict(day=target,selected=len(selected),complete=sum((x.get('coverage') or {}).get('body')=='complete' for x in selected),commentsComplete=sum((x.get('coverage') or {}).get('comments')=='complete' for x in selected))
            forum['claims']=[];activity(obj);checkpoint()
    except u.SourceRefused:
        refusal();errors.append(dict(stage='public-source',reason='source-refused; global 24-hour cooldown'))
    except TimeoutError:errors.append(dict(stage='batch',reason='time-budget; remaining work retained'))
    finally:
        state['updatedAt']=datetime.now(ZoneInfo('Asia/Shanghai')).isoformat(timespec='seconds');checkpoint();u.persist_usage();write(dist/'v08/llm-usage.json',u.LLM_STATE);u.LLM_LIVE_BILLING=False
    coverage=publish(root,as_of or datetime.now(ZoneInfo('Asia/Shanghai')).date(),forum_target=target)
    from forum_quality import audit
    health=audit(root,day)
    result=dict(schemaVersion=1,status='partial' if not coverage['forum']['allMaterialComplete'] or errors else 'success',scope=len(registry),seconds=round(time.monotonic()-started,3),visited=visited,scannedObjects=scanned_objects,coldSkipped=cold_skipped,sourcePages=pages,completedWindows=listed,enrichedPosts=enriched,bodyAttempts=body_attempts,postLimitPerObjectPerDay=max(1,int(config.get('maxPostsPerObject',30))),scheduledOpinionAggregation=False,coverage=coverage['forum'],errors=errors,newsModel=locals().get('news_model_status',{'status':'pending'}),modelCircuit=u.MODEL_CIRCUIT_ERROR,networkRequests=(getattr(fetch,'calls',0)+(getattr(locals().get('material_fetch'),'calls',0) if locals().get('material_fetch') is not fetch else 0)) if live_fetch else None,materialRequests=getattr(locals().get('material_fetch'),'calls',None) if live_fetch else None)
    result['health']={k:health[k] for k in ['status','sampleComplete','retryQueueSize','integrityErrorCount']};result['repairs']=locals().get('repairs',{'attempted':0});write(dist/'v10/forum-batch-status.json',result);return result

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--collect',action='store_true');p.add_argument('--root',type=Path,default=ROOT);a=p.parse_args()
    if a.collect:print(json.dumps(run(a.root),ensure_ascii=False))
    else:
        rows=load(a.root/'prototype/dist/data/v10/objects.json')['objects'];print(json.dumps(dict(mode='offline-preflight',scope=len(rows),fixedWhitelist=False,networkUsed=False),ensure_ascii=False))
