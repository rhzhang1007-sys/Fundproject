"""Build the public start page from the same sanitized files as the Pages release."""
import gzip
import json, re, base64, subprocess
from collections import defaultdict

def build_start(site, codes, revision, tool=None, budget=0):
    data=site/'data'
    def read(name):
        return json.loads((data/(name+'.json')).read_text())
    def optional(name):
        return read(name) if (data/(name+'.json')).exists() else {}
    def group(values):
        out=defaultdict(list)
        for code in sorted(values):
            out[code[-2:]].append(code)
        return out
    paths=['v07/portfolio','catalog','analytics','v08/forum','v08/evidence','v08/reference',
           'v09/industry','v11/market','v13/source-review','v17/initial-streams']
    files={'data/'+p+'.json':read(p) for p in paths if (data/(p+'.json')).exists()}
    manifest=read('v14/manifest')
    study=read('v16/manifest')
    if study.get('sourceVersion')!=manifest['version']:
        raise ValueError('Analysis and study releases must match')
    analysis=dict(manifest=manifest,funds={},research=dict(manifest=study,funds={}))
    objects={}
    stocks=set()
    for k,subset in group(codes).items():
        profiles={x['code']:x for x in read('v10/foundation/funds/'+k)['cards']}
        relations=read('v11/relationships/'+k)['funds']
        observations=read('v11/observations/'+k)['funds']
        resources=read('v11/resources/funds/'+k)['objects']
        factors=optional('v12/factors/'+k).get('funds',{})
        extra=optional('v13/funds/'+k).get('funds',{})
        for code in subset:
            relation=relations.get(code)
            if not relation or not profiles.get(code):
                continue
            periods=relation.get('periods') or []
            latest=max(periods,key=lambda x:x['asOf']) if periods else relation
            stocks.update(x['code'] for x in latest.get('holdings',[]) if re.fullmatch('[0-9]{6}',x.get('code','')))
            oid='fund'+code
            objects[oid]=dict(card=profiles[code],relation=relation,resources=resources.get(oid,[]),
                              observations=observations.get(code),dailyFactors=factors.get(code),extra=extra.get(code))
    for k,subset in group(stocks).items():
        rows=optional('v10/foundation/stocks/'+k).get('cards',[])
        for card in rows:
            if card['code'] in subset:
                objects['stock'+card['code']]={'card':card}
    # Reuse the existing alert engine on the complete set of related public news.
    events={}
    checked=[]
    for kind,values in [('fund',codes),('stock',stocks)]:
        for k,subset in group(values).items():
            news=optional('v12/news/'+kind+'s/'+k)
            if news.get('lastCheckedAt'):checked.append(news['lastCheckedAt'])
            for code in subset:
                for e in news.get('objects',{}).get(kind+code,{}).get('news',[]):
                    events[e['id']]=e
    for k,subset in group(codes).items():
        a,b,c,r=[read(p+'/'+k) for p in ('v14/funds','v14/nav','v14/holdings','v16')]
        if any(row['version']!=manifest['version'] for row in (a,b,c)) or r['version']!=study['version'] or r['sourceVersion']!=manifest['version']:
            raise ValueError('Mixed analysis shard versions: '+k)
        for code in subset:
            if code not in a['funds'] or code not in b['funds'] or code not in r['funds']:continue
            analysis['funds'][code]={**a['funds'][code],'adjusted':b['funds'][code],
                'detailPeriods':(c['funds'].get(code) or {}).get('periods') or []}
            analysis['research']['funds'][code]=r['funds'][code]
    # Classify the original news with the same rules as the browser. Keep all
    # candidates, then compute the investor-specific exposure on the device.
    select="""import {classifyEventAlert} from './v25-alerts.mjs';
import {readFileSync} from 'node:fs';
const rows=JSON.parse(readFileSync(0,'utf8'));
process.stdout.write(JSON.stringify(rows.filter(x=>classifyEventAlert(x).level)));"""
    candidates=json.loads(subprocess.check_output(['node','--input-type=module','-e',select],cwd=site,
        input=json.dumps(list(events.values()),ensure_ascii=False),text=True))
    # A single same-origin index avoids fetching stock news for every company
    # just to populate the holdings alert panel for a custom account.
    scan="""import {classifyEventAlert} from './v25-alerts.mjs';
import {readFileSync,readdirSync} from 'node:fs';
const alerts=new Map();
for(const folder of ['data/v12/news/funds','data/v12/news/stocks']){
 for(const name of readdirSync(folder).filter(x=>x.endsWith('.json'))){
  const data=JSON.parse(readFileSync(folder+'/'+name,'utf8'));
  for(const row of Object.values(data.objects||{}))for(const e of row.news||[]){
   if(!alerts.has(e.id)&&classifyEventAlert(e).level)alerts.set(e.id,e);
  }
 }
}
process.stdout.write(JSON.stringify([...alerts.values()]));"""
    index=subprocess.check_output(['node','--input-type=module','-e',scan],cwd=site)
    (data/'holdings-alerts.json').write_bytes(index)
    budget-=len(index)
    if events:
        (data/'start-news.json').write_text(json.dumps(list(events.values()),ensure_ascii=False,separators=(',',':')))
    # Keep the complete ranking universe for each starting fund. The small
    # catalogue is only used when every holding is one of these codes.
    peers={x['code'] for row in analysis['research']['funds'].values() for x in row.get('peers',[])}
    comparison=read('v24/peer-comparisons')
    if comparison['sourceVersion']!=manifest['version']:raise ValueError('Mismatched comparison release')
    rows=comparison['funds']
    targets=[rows[code] for code in codes if code in rows]
    types={x['type'] for x in targets if x.get('type')}
    indices={x['indexCode'] for x in targets if x.get('indexCode')}
    included={code:row for code,row in rows.items() if code in codes or code in peers or
              row.get('type') in types or row.get('indexCode') in indices}
    reduced={**comparison,'funds':included,'targetCodes':sorted(codes)}
    compact=data/'v24'/('initial-'+comparison['version']+'.json')
    compact.write_text(json.dumps(reduced,ensure_ascii=False,separators=(',',':'),allow_nan=False))
    budget-=compact.stat().st_size
    peer_shards={code[-2:] for code in peers}
    # Optional compact same-origin packs for other portfolios. Never evict public
    # data or exceed the release budget. Older browsers retain the original loader.
    available={'home':[],'analysis':[]}
    for kind in available:
        if budget<=0:break
        folder=data/'quick'/kind
        folder.mkdir(parents=True,exist_ok=True)
        for file in sorted((data/'v14/funds').glob('[0-9][0-9].json'),key=lambda f:(f.stem not in peer_shards,f.stem)):
            if budget<1000:break
            k=file.stem
            if kind=='home':
                profiles=read('v10/foundation/funds/'+k)['cards']
                relations=read('v11/relationships/'+k)['funds']
                extra=optional('v13/funds/'+k).get('funds',{})
                resources=optional('v11/resources/funds/'+k).get('objects',{})
                factors=optional('v12/factors/'+k).get('funds',{})
                rows={}
                for card in profiles:
                    code=card['code']
                    if code not in relations:continue
                    res=resources.get('fund'+code,[])
                    snap=next((r['navObservation']['snapshot'] for r in res if (r.get('navObservation') or {}).get('snapshot')),None)
                    rows[code]=dict(card=card,relation=relations[code],resources=res,
                        observations={'snapshot':snap} if snap else None,extra=extra.get(code),dailyFactors=factors.get(code))
            else:
                a,b,c,r=[read(p+'/'+k) for p in ('v14/funds','v14/nav','v14/holdings','v16')]
                if any(x['version']!=manifest['version'] for x in (a,b,c)) or r['version']!=study['version'] or r['sourceVersion']!=manifest['version']:continue
                rows={code:[{**f,'adjusted':b['funds'][code],'detailPeriods':(c['funds'].get(code) or {}).get('periods') or []},r['funds'][code]]
                    for code,f in a['funds'].items() if code in b['funds'] and code in r['funds']}
            parts=defaultdict(dict)
            for code,row in rows.items():
                if re.fullmatch('[0-9]{6}',code):parts[code[-3:]][code]=row
            for part,values in parts.items():
                raw=json.dumps(dict(revision=revision,rows=values),ensure_ascii=False,separators=(',',':'),allow_nan=False)
                packed=gzip.compress(raw.encode(),compresslevel=6,mtime=0)
                if len(packed)>budget:continue
                budget-=len(packed)
                (folder/(part+'.bin')).write_bytes(packed)
                available[kind].append(part)
    print('Compact packs', {k:len(v) for k,v in available.items()})
    seed=dict(revision=revision,comparisonVersion=comparison['version'],quick=available,objects=objects,files=files,analysis=analysis,events=candidates,
              checked=max(checked,default=None))
    # Keep data inert even if a public headline contains HTML or a closing script tag.
    encoded=json.dumps(seed,ensure_ascii=False,separators=(',',':'),allow_nan=False).replace('<',r'\u003c')
    html=(site/'index.html').read_text().replace('./vendor/book-open.svg','data:image/svg+xml;base64,'+base64.b64encode((site/'vendor/book-open.svg').read_bytes()).decode())
    html=re.sub(r'<link rel="stylesheet" href="./([\w.-]+)">',
        lambda m:'<style>'+(site/m[1]).read_text()+'</style>',html)
    command=[str(tool)] if tool else ['npx','--yes','esbuild@0.25.12']
    js=subprocess.check_output(command+[str(site/'v08.mjs'),'--bundle','--minify','--format=iife',
        '--target=es2020','--charset=utf8','--legal-comments=none'],text=True,timeout=150)
    if '</script' in js.lower():raise ValueError('Unexpected script terminator')
    start=html.index('<script type="module">')
    end=html.index('</script>',start)+len('</script>')
    html=html[:start]+'<script id="public-start" type="application/json">'+encoded+'</script>\n<script>'+js+'</script>'+html[end:]
    (site/'index.html').write_text(html)
    print('Public start:',len(analysis['funds']),'funds,',len(stocks),'stocks,',len(events),'news,',len(html.encode()),'bytes')
