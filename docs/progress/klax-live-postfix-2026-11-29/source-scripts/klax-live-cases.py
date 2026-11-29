import os
import json,pathlib,collections
p=pathlib.Path(os.environ.get('KLAX_AUDIT_ROOT','docs/progress/klax-live-10min'));b=json.load(open(p/'comparison.json'));largest={}
for e in b['kinematicOutliers']:
 if abs(e['delta'])>1000 and (e['id'] not in largest or abs(e['delta'])>abs(largest[e['id']]['delta'])):largest[e['id']]=e
if (p/'alerts.jsonl').exists():
 for line in open(p/'alerts.jsonl'):
  e=json.loads(line);kind=e['kind']
  if kind not in ['landing-roll-becomes-takeoff','departure-becomes-landing','major-position-jump','departure-caption-arrival-phase','transport-airborne-below45mps','runway-roll-outside-width','transport-vector-acceleration-above8']:continue
  if not e.get('type'):continue
  score={'landing-roll-becomes-takeoff':99000,'departure-becomes-landing':98000,'major-position-jump':100000,'departure-caption-arrival-phase':90000,'transport-airborne-below45mps':80000,'runway-roll-outside-width':70000,'transport-vector-acceleration-above8':1000}[kind]+e.get('acceleration',0)+e.get('distance',0)
  if e['id'] not in largest or score>largest[e['id']].get('caseScore',abs(largest[e['id']].get('delta',0))):largest[e['id']]={**e,'wall':e.get('wall',round((e['time']+120)*1000)),'caseScore':score,'delta':e.get('delta',0)}
chosen=sorted(largest.values(),key=lambda e:-e.get('caseScore',abs(e['delta'])))[:8]
if 'a58c29' in largest and not any(e['id']=='a58c29' for e in chosen):chosen.append(largest['a58c29'])
cases={e['id']:{'outlier':e,'snapshots':[]} for e in chosen}
for line in open(p/'samples.jsonl'):
 if not line.strip():continue
 r=json.loads(line)
 for ident,case in cases.items():
  if abs(r['wall']-case['outlier']['wall'])>1600:continue
  case['snapshots'].append({'wall':r['wall'],'trafficClock':r.get('trafficClock'),'tiles':r.get('tiles'),'feed':next((x for x in (r.get('feed') or {}).get('planes',[]) if x.get('p',{}).get('id')==ident),None),'audit':[x for x in (r.get('audit') or {}).get('frames',[]) if x['id']==ident],'craft':next((x for x in r.get('craft',[]) if x['id']==ident),None),'caption':r.get('caption'),'airportCurrent':(r.get('airport') or {}).get('current')})
json.dump(list(cases.values()),open(p/'cases.json','w'),indent=2)
print([(e['outlier']['cs'],round(e['outlier']['delta']),len(e['snapshots'])) for e in cases.values()])
