import os,json,pathlib,datetime,math
p=pathlib.Path(os.environ.get('KLAX_AUDIT_ROOT','docs/progress/klax-live-postfix-2026-11-29'));run=json.load(open(p/'run.json'));captures=json.load(open(p/'captures.json'));start=datetime.datetime.fromisoformat(run['start'].replace('Z','+00:00')).timestamp()*1000;targets={i:start+captures[i]['completionSeconds']*1000 for i in [0,17,26,34,46,48,51,54]};found={}
for line in open(p/'samples.jsonl'):
 r=json.loads(line)
 for i,w in targets.items():
  if i in found and abs(found[i]['wall']-w)<=abs(r['wall']-w):continue
  state=r.get('airport')or{};c=next((c for c in r.get('craft',[])if c['id']==state.get('current')),None)
  if c:found[i]={'wall':r['wall'],'frame':i,'nominalSeconds':i*10,'differenceFromCaptureSeconds':(r['wall']-w)/1000,'craft':c,'camera':r.get('camera'),'caption':r.get('caption'),'presentation':next((c for c in (state.get('experience')or{}).get('aircraft',[])if c['id']==state.get('current')),None),'feed':next((x for x in (r.get('feed')or{}).get('planes',[])if x['p']['id']==c['id']),None),'audit':[x for x in (r.get('audit')or{}).get('frames',[])if x['id']==c['id']]}
json.dump(list(found.values()),open(p/'visual-cases.json','w'),indent=2)
for i,r in found.items():
 c=r['craft'];print(i,c['cs'],c['phase'],c['gnd'],c['over'],round(c['pitch']*180/math.pi,2),round(c['bank']*180/math.pi,2),round(math.hypot(*c['v']),2),round(r['differenceFromCaptureSeconds'],2))
