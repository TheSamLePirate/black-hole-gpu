import os
import json,pathlib,collections,math,statistics,csv
p=pathlib.Path(os.environ.get('KLAX_AUDIT_ROOT','docs/progress/klax-live-10min'));raw={};counts=collections.Counter();ages=[]
for line in open(p/'network.jsonl'):
 if not line.strip():continue
 r=json.loads(line)
 try:j=json.loads(r.get('body','{}'))
 except:continue
 if not isinstance(j,dict):continue
 for q in j.get('planes',j.get('points',[])):
  if not isinstance(q,dict) or 'lat' not in q or 't' not in q:continue
  raw[(q.get('id'),q['t'])]=q
  if r.get('receivedAt'):ages.append(r['receivedAt']/1000-q['t'])
for q in raw.values():
 counts['states']+=1;counts['source:'+q.get('src','?')]+=1
 for k in ['reg','type','cat','hdg','roll','rate','baro']:counts['present:'+k]+=q.get(k) is not None and q.get(k)!=''
 counts['category:'+q.get('cat','unknown')]+=1
 counts['within45km']+=math.hypot((q['lat']-33.9425)*111.195,(q['lon']+118.408)*111.195*math.cos(math.radians(33.9425)))<45
tracks=collections.defaultdict(list);direct=collections.defaultdict(list);gameChanges=[];prev={};times=[]
for line in open(p/'samples.jsonl'):
 if not line.strip():continue
 r=json.loads(line);audit=(r.get('audit') or {}).get('frames',[]);td=(r.get('trafficClock') or r['wall']/1000)-r.get('delay',120);times.append(td);subject=(r.get('airport') or {}).get('current')
 for c in r.get('craft',[]):
  ident=c['id'];small={'drawnTime':td,'wall':r['wall'],'phase':c['phase'],'gnd':c['gnd'],'provenance':c.get('provenance'),'filmed':subject==ident,'msl':c['msl'],'over':c['over'],'speed':math.hypot(*c['v'])};tracks[ident].append(small)
  old=prev.get(ident)
  if old and old['gnd']!=c['gnd']:gameChanges.append({'id':ident,'cs':c.get('cs'),'fromGround':old['gnd'],**small})
  prev[ident]=small
hist=collections.defaultdict(list)
for q in raw.values():hist[q.get('id')].append(q)
sourceChanges=[]
for ident,h in hist.items():
 h.sort(key=lambda q:q['t'])
 for before,after in zip(h,h[1:]):
  if before.get('gnd')==after.get('gnd'):continue
  if math.hypot((after['lat']-33.9425)*111.195,(after['lon']+118.408)*111.195*math.cos(math.radians(33.9425)))>45:continue
  if not times or after['t']<min(times) or before['t']>max(times):continue
  near=min(tracks.get(ident,[]),key=lambda c:abs(c['drawnTime']-after['t']),default=None)
  if near and abs(near['drawnTime']-after['t'])>2:near=None
  sourceChanges.append({'id':ident,'cs':after.get('cs'),'leftCensored':before['t']<min(times),'rightCensored':after['t']>max(times),'distanceKLAXkm':math.hypot((after['lat']-33.9425)*111.195,(after['lon']+118.408)*111.195*math.cos(math.radians(33.9425))),'kind':'ground-to-air' if before['gnd'] else 'air-to-ground','gapSeconds':after['t']-before['t'],'before':before,'after':after,'gameAtAfter':near,'matchingGameTransitions':[x for x in gameChanges if x['id']==ident and before['t']-5<=x['drawnTime']<=after['t']+5]})
with open(p/'raw-source-states.csv','w') as f:
 fields=sorted({k for q in raw.values() for k in q});w=csv.DictWriter(f,fieldnames=fields);w.writeheader();w.writerows(raw.values())
vehicles=[{'id':ident,'category':h[-1].get('cat'),'type':h[-1].get('type'),'cs':h[-1].get('cs'),'gameSamples':len(tracks.get(ident,[]))} for ident,h in hist.items() if h[-1].get('cat','').startswith('C')]
out={'rawAircraft':len(hist),'surfaceCategories':vehicles,'rawFieldCoverage':counts,'rawAgeSeconds':{'p50':statistics.median(ages),'p95':sorted(ages)[int(len(ages)*.95)],'max':max(ages)} if ages else None,'sourceGroundTransitions':sourceChanges,'gameGroundTransitions':gameChanges,'filmingByFlight':{k:{'samples':len(h),'filmed':sum(x['filmed'] for x in h),'criticalSamples':sum(x['phase'] in ['takeoff','landing','approach'] for x in h),'criticalFilmed':sum(x['phase'] in ['takeoff','landing','approach'] and x['filmed'] for x in h)} for k,h in tracks.items()}}
json.dump(out,open(p/'sequences.json','w'),indent=2)
print(json.dumps({'rawFieldCoverage':counts,'sourceTransitions':len(sourceChanges),'gameTransitions':len(gameChanges)},indent=2))
