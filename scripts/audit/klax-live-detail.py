"""Exhaustive per-aircraft screening of the captured states; thresholds are diagnostics, not certified performance."""
import os,json,pathlib,collections,math,statistics,csv
p=pathlib.Path(os.environ.get('KLAX_AUDIT_ROOT','docs/progress/klax-live-10min'));flights={};last={};counts=collections.Counter();sampleCount=0;cameraFrames=0;cameraFirst=None;cameraLast=None;cameraPrevious=None;cameraRates=[];queueSamples=collections.Counter();queueIds=collections.defaultdict(set);rows=[];tileMissing=0;head=None;eventSeen=set();eventCounts=collections.Counter();activeEventCounts=collections.Counter();eventTimes=collections.defaultdict(list)
calibration={'constantVelocityAA':abs(math.dist([0,0,0],[100,0,0])-100),'injected100mJump':math.dist([0,0,0],[200,0,0])-100}
assert calibration['constantVelocityAA']==0 and calibration['injected100mJump']==100
la,lo=map(math.radians,[33.9425,-118.408]);n=6378137/math.sqrt(1-0.0066943799901413165*math.sin(la)**2);origin=[n*math.cos(la)*math.cos(lo),n*math.cos(la)*math.sin(lo),n*(1-0.0066943799901413165)*math.sin(la)];east=[-math.sin(lo),math.cos(lo),0];north=[-math.sin(la)*math.cos(lo),-math.sin(la)*math.sin(lo),math.cos(la)]
alerts=open(p/'alerts.jsonl','w')
def alert(kind,c,t,**details):
 counts[kind]+=1;f=flights[c['id']];f['alerts'][kind]+=1
 alerts.write(json.dumps({'wall':r['wall'],'kind':kind,'time':t,'id':c['id'],'cs':c.get('cs'),'type':c.get('type'),'phase':c.get('phase'),'ground':c.get('gnd'),'provenance':c.get('provenance'),'msl':c.get('msl'),'over':c.get('over'),**details})+'\n')
def dot(a,b):return sum(x*y for x,y in zip(a,b))
for line in open(p/'samples.jsonl'):
 if not line.strip():continue
 r=json.loads(line);sampleCount+=1;t=r.get('trafficClock',r['wall']/1000)-r.get('delay',120);head=head or t
 tileMissing+=(r.get('tiles')or{}).get('orthoFinest',0)==0
 render=(r.get('camera')or{}).get('renderFrame')
 if render:
  cameraFrames+=1;cameraFirst=cameraFirst or r['wall'];cameraLast=r['wall']
  stateNow=r.get('airport')or{}
  if cameraPrevious and stateNow.get('current')==cameraPrevious['subject'] and stateNow.get('shot')==cameraPrevious['shot'] and (r.get('transition')or{}).get('hidden'):
   dt=(r['wall']-cameraPrevious['wall'])/1000
   if .3<dt<3:
    a=render['fwd'];b=cameraPrevious['fwd'];cos=max(-1,min(1,sum(x*y for x,y in zip(a,b))/math.hypot(*a)/math.hypot(*b)));cameraRates.append(math.degrees(math.acos(cos))/dt)
  cameraPrevious={'wall':r['wall'],'subject':stateNow.get('current'),'shot':stateNow.get('shot'),'fwd':render['fwd']}
 state=r.get('airport')or{};caption=r.get('caption')or{};current=state.get('current');queue=state.get('queue',[]);dep={q['id'] for q in queue if q.get('dep')};arr={q['id'] for q in queue if not q.get('dep')}
 queueSamples['withDeparture']+=bool(dep);queueSamples['withArrival']+=bool(arr)
 for q in queue:queueIds['departure' if q.get('dep')else'arrival'].add(q['id'])
 feed={x['p']['id']:x for x in (r.get('feed')or{}).get('planes',[])}
 present={c['id']:c.get('presentation')or{} for c in (state.get('experience')or{}).get('aircraft',[])}
 for c in r.get('craft',[]):
  ident=c['id'];f=flights.setdefault(ident,{'id':ident,'cs':c.get('cs'),'type':c.get('type'),'mesh':c.get('mesh'),'samples':0,'phase':collections.Counter(),'source':collections.Counter(),'alerts':collections.Counter(),'departureQueue':0,'arrivalQueue':0,'filmed':0,'groundToAir':0,'airToGround':0,'maxSpeed':0,'minMSL':1e9,'maxMSL':-1e9,'minAirSpeed':1e9,'minRangeKLAXkm':1e9,'maxRangeKLAXkm':0,'sourceCategories':collections.Counter(),'maxSourceAge':0})
  f['samples']+=1;f['phase'][c.get('phase')]+=1;f['source'][c.get('provenance')]+=1;f['departureQueue']+=ident in dep;f['arrivalQueue']+=ident in arr;f['filmed']+=ident==current
  v=c.get('v',[]);pos=c.get('p',[])
  if len(v)!=3 or len(pos)!=3 or not all(isinstance(x,(int,float))and math.isfinite(x)for x in v+pos):alert('invalid-vector',c,t);continue
  q=[x-y for x,y in zip(pos,origin)];distance=math.hypot(dot(q,east),dot(q,north))/1000;f['minRangeKLAXkm']=min(f['minRangeKLAXkm'],distance);f['maxRangeKLAXkm']=max(f['maxRangeKLAXkm'],distance)
  report=(feed.get(ident)or{}).get('p')or{};f['sourceCategories'][report.get('cat','SIM/unknown')]+=1
  age=t+r.get('delay',120)-report.get('t',t+r.get('delay',120));f['maxSourceAge']=max(f['maxSourceAge'],age)
  if age>120:alert('latest-source-older-than-delay',c,t,ageSeconds=age)
  speed=math.hypot(*v);f['maxSpeed']=max(f['maxSpeed'],speed);f['minMSL']=min(f['minMSL'],c['msl']);f['maxMSL']=max(f['maxMSL'],c['msl'])
  if not c['gnd']:f['minAirSpeed']=min(f['minAirSpeed'],speed)
  jet=c.get('mesh')is not None and c.get('len',0)>30
  if jet and not c['gnd'] and c.get('over',0)>5 and speed<45:alert('transport-airborne-below45mps',c,t,speed=speed)
  if c['gnd'] and c.get('over',0)>.5:alert('ground-flag-above-contact',c,t,speed=speed)
  if c.get('over',0)<-.5:alert('below-contact-surface',c,t,speed=speed)
  if c.get('phase')=='parked' and speed>5:alert('parked-with-speed',c,t,speed=speed)
  if jet and c.get('phase')in ['landing','approach','takeoff'] and c.get('over',0)<25 and c.get('gear',1)<.9:alert('low-with-gear-not-locked',c,t,gear=c.get('gear'))
  if ident==current and caption.get('dep') and c.get('phase')in ['landing','approach','descent']:alert('departure-caption-arrival-phase',c,t,caption=caption)
  old=last.get(ident)
  if old:
   dt=t-old['time'];a=old['craft']
   if dt<0:alert('clock-reversed',c,t,dt=dt)
   if .3<dt<3:
    moved=math.dist(pos,a['p']);actual=moved/dt;expected=(speed+math.hypot(*a['v']))/2;difference=actual-expected
    if abs(difference)>30:alert('position-velocity-mismatch',c,t,dt=dt,distance=moved,positionSpeed=actual,stateSpeed=expected,delta=difference)
    if moved>1000 and abs(difference)>1000:alert('major-position-jump',c,t,dt=dt,distance=moved,delta=difference)
    acceleration=math.dist(v,a['v'])/dt
    if jet and acceleration>8:alert('transport-vector-acceleration-above8',c,t,acceleration=acceleration,dt=dt)
    roll=abs(c.get('bank',0)-a.get('bank',0))/dt*180/math.pi;pitch=abs(c.get('pitch',0)-a.get('pitch',0))/dt*180/math.pi
    if jet and roll>20:alert('transport-roll-rate-above20',c,t,rollDegPerSec=roll)
    if jet and pitch>12:alert('transport-pitch-rate-above12',c,t,pitchDegPerSec=pitch)
   if a['gnd'] and c['gnd'] and a.get('phase')=='landing' and c.get('phase')=='takeoff':alert('landing-roll-becomes-takeoff',c,t,speed=speed)
   if a.get('phase')in ['takeoff','climb'] and c.get('phase')in ['landing','approach'] and c.get('over',0)<30:alert('departure-becomes-landing',c,t,speed=speed)
   if a['gnd']!=c['gnd']:
    f['groundToAir'if a['gnd']else'airToGround']+=1
    rows.append({'time':t,'id':ident,'cs':c.get('cs'),'type':c.get('type'),'kind':'liftoff'if a['gnd']else'touchdown','speed':speed,'over':c.get('over'),'phase':c.get('phase'),'filmed':current==ident,'departureQueued':ident in dep,'arrivalQueued':ident in arr})
  last[ident]={'time':t,'craft':c}
  if jet and c.get('phase')=='parked' and present.get(ident,{}).get('n1',0)>75:alert('parked-high-estimated-n1',c,t,n1=present[ident]['n1'])
  for e in present.get(ident,{}).get('events',[]):
   key=(ident,e.get('key'),e.get('at'))
   if key not in eventSeen:
    eventSeen.add(key);eventCounts[e.get('key')]+=1;eventTimes[ident].append(e)
    if e.get('at',0)>=head:activeEventCounts[e.get('key')]+=1
 for frame in (r.get('audit')or{}).get('frames',[]):
  c=frame.get('final')or{};way=((frame.get('runwayPlacement')or{}).get('rwy')or{}).get('way');pre=frame.get('beforeRunway')or{};fit=frame.get('fitted')or{}
  if c.get('id')not in flights:continue
  # Distinguish received pre-constraint cross-track from the actual final world position.
  if way and c.get('gnd') and c.get('phase')in ['takeoff','landing']:
   cross=dot([x-y for x,y in zip(c['p'],way['o'])],way['r']);along=dot([x-y for x,y in zip(c['p'],way['o'])],way['d'])
   if 0<along<way['len'] and abs(cross)>way['halfWidth']+5:alert('runway-roll-outside-width',c,frame['drawnTime'],actualCross=cross,halfWidth=way['halfWidth'],runway=way['key'])
  if fit.get('key','').startswith('c'):
   try:epoch=float(fit['key'][1:])
   except:continue
   if epoch>frame['drawnTime']+1:alert('future-carry-anchor',c,frame['drawnTime'],anchorTime=epoch,secondsAhead=epoch-frame['drawnTime'])
alerts.close()
for ident,f in flights.items():
 f['sharedModelMismatch']=(f['mesh']=='crj900' and f['type'] not in ['CRJ9','CRJX','CRJ7','CRJ2']) or (f['mesh']=='a320t' and (f['type']or'').startswith(('A3','B7')) and f['type'] not in ['A318','A319','A320','A321','A19N','A20N','A21N'])
 es=eventTimes[ident];f['eventCounts']=dict(collections.Counter(e.get('key')for e in es));f['minAirSpeed']=None if f['minAirSpeed']==1e9 else f['minAirSpeed']
 # Repeated opposite contact events in <20 s are review candidates; source may itself bounce.
 contacts=sorted([e for e in es if e.get('key')in ['touchdown','liftoff']],key=lambda e:e['at']);f['contactOscillations']=sum(b['at']-a['at']<20 for a,b in zip(contacts,contacts[1:]))
json.dump({'renderCamera':{'samples':cameraFrames,'firstWall':cameraFirst,'lastWall':cameraLast,'withinShotAngularRateDegSec':{'p50':statistics.median(cameraRates),'p95':sorted(cameraRates)[int(len(cameraRates)*.95)],'max':max(cameraRates)} if cameraRates else None},'calibration':calibration,'sampleCount':sampleCount,'aircraft':len(flights),'counts':counts,'queueSamples':queueSamples,'queueAircraft':{k:sorted(v)for k,v in queueIds.items()},'satelliteFineAbsentSamples':tileMissing,'events':eventCounts,'eventsWithinWindow':activeEventCounts,'groundTransitions':rows,'flights':sorted(flights.values(),key=lambda f:-sum(f['alerts'].values()))},open(p/'detail.json','w'),indent=2)
print(json.dumps({'samples':sampleCount,'aircraft':len(flights),'counts':counts,'queueSamples':queueSamples,'queueAircraft':{k:len(v)for k,v in queueIds.items()}},indent=2))
