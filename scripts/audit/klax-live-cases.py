import json,pathlib,collections
p=pathlib.Path('docs/progress/klax-live-10min');b=json.load(open(p/'comparison.json'));largest={}
for e in b['kinematicOutliers']:
 if abs(e['delta'])>1000 and (e['id'] not in largest or abs(e['delta'])>abs(largest[e['id']]['delta'])):largest[e['id']]=e
chosen=sorted(largest.values(),key=lambda e:-abs(e['delta']))[:8]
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
