import os
"""Independent source bracketing and kinematic consistency; interpolation is a comparator, not ground truth."""
import json,math,pathlib,collections,statistics,csv
p=pathlib.Path(os.environ.get('KLAX_AUDIT_ROOT','docs/progress/klax-live-10min')); prev={}; mismatches=[]; residuals=[]; jumps=[]; covered=collections.Counter(); events={}; radios=[]; sourceStates={}; subjects={}; sampleCount=0
A=6378137;E2=0.0066943799901413165

def xyz(lat,lon,h):
 la=math.radians(lat);lo=math.radians(lon);n=A/math.sqrt(1-E2*math.sin(la)**2)
 return [(n+h)*math.cos(la)*math.cos(lo),(n+h)*math.cos(la)*math.sin(lo),(n*(1-E2)+h)*math.sin(la)]

def summary(x):return {'p50':statistics.median(x),'p95':sorted(x)[min(len(x)-1,int(.95*len(x)))],'max':max(x),'count':len(x)} if x else None
for line in open(p/'samples.jsonl'):
 if not line.strip():continue
 row=json.loads(line);sampleCount+=1;wall=row['wall'];craft={c['id']:c for c in row.get('craft',[])};airport=row.get('airport') or {};subject=airport.get('current');drawn=[x.get('drawnTime') for x in (row.get('audit') or {}).get('frames',[])];td=(row.get('trafficClock') or wall/1000)-row.get('delay',120)
 for t in (row.get('feed') or {}).get('planes',[]):
  h=t.get('hist',[]);ident=t.get('p',{}).get('id');c=craft.get(ident)
  for point in h:sourceStates[(ident,point['t'])]=point
  if not c or t.get('origin')=='synthetic' or td is None:continue
  before=next((q for q in reversed(h) if q['t']<=td),None);after=next((q for q in h if q['t']>=td),None)
  if not before or not after:covered['unbracketed']+=1;continue
  covered['bracketed']+=1
  if before.get('gnd')==after.get('gnd') and before.get('gnd')!=c.get('gnd'):
   mismatches.append({'wall':wall,'id':ident,'cs':c.get('cs'),'drawnTime':td,'before':before,'after':after,'final':{k:c.get(k) for k in ['gnd','phase','over','msl','provenance','runway']}})
  if after['t']-before['t']<=120:
   u=(td-before['t'])/max(after['t']-before['t'],.001);q=[a+(b-a)*u for a,b in zip(xyz(before['lat'],before['lon'],before['alt']),xyz(after['lat'],after['lon'],after['alt']))];residuals.append(math.dist(q,c['p']))
 for ident,c in craft.items():
  old=prev.get(ident)
  if old:
   dt=td-old[0]
   if .3<dt<3:
    speed=math.dist(c['p'],old[1]['p'])/dt;reported=(math.hypot(*c['v'])+math.hypot(*old[1]['v']))/2;delta=speed-reported
    if abs(delta)>30:jumps.append({'wall':wall,'id':ident,'cs':c.get('cs'),'dt':dt,'displacementSpeed':speed,'stateSpeed':reported,'delta':delta,'phase':c.get('phase'),'provenance':c.get('provenance')})
  prev[ident]=(td,c)
 for c in (airport.get('experience') or {}).get('aircraft',[]):
  for e in (c.get('presentation') or {}).get('events',[]):
   key=(c['id'],e.get('key'),e.get('at'))
   if key not in events:events[key]={'wallFirstSeen':wall,'id':c['id'],**e,'filmed':subject==c['id'],'subject':subject,'shot':airport.get('shot')}
 for r in row.get('voiceEvents',[]):
  name=r.get('line',{}).get('id','');ident=name.split(':')[1] if name.startswith('atc:') else None;c=craft.get(ident,{});radios.append({**r,'craft':{k:c.get(k) for k in ['id','cs','phase','gnd','provenance']},'subject':subject})
with open(p/'source-states.csv','w') as f:
 fields=sorted(set(k for state in sourceStates.values() for k in state));w=csv.DictWriter(f,fieldnames=fields);w.writeheader();w.writerows(sourceStates.values())
base=xyz(33.9425,-118.408,30);lo=math.radians(-118.408);injected=[base[0]-25*math.sin(lo),base[1]+25*math.cos(lo),base[2]]
calibration={'AA_m':math.dist(base,base),'injected25m':math.dist(base,injected)}
assert calibration['AA_m']==0 and abs(calibration['injected25m']-25)<1e-6
out={'calibration':calibration,'sourceStates':len(sourceStates),'coverage':covered,'stableGroundDisagreements':mismatches,'linearSourceToFinal3DM':summary(residuals),'kinematicOutliers':jumps,'events':list(events.values()),'radio':radios}
json.dump(out,open(p/'comparison.json','w'),indent=2)
print(json.dumps({'sourceStates':len(sourceStates),'coverage':covered,'stableGroundDisagreements':len(mismatches),'kinematicOutliers':len(jumps),'events':len(events),'radio':len(radios),'linearSourceToFinal3DM':summary(residuals)},indent=2))
