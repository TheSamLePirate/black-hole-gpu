import os
import json,pathlib,re,statistics,hashlib,subprocess
p=pathlib.Path(os.environ.get('KLAX_AUDIT_ROOT','docs/progress/klax-live-10min'));r=json.load(open(p/'run.json'));rows=[]
for i,elapsed,samples,network in re.findall(r'KLAX_CAPTURE (\d+) (\d+) (\d+) (\d+)',open(p/'capture.log').read()):
 file=p/f'frame-{int(i):03}.png';rows.append({'index':int(i),'nominalSeconds':int(i)*10,'completionSeconds':int(elapsed)/1000,'lagSeconds':int(elapsed)/1000-int(i)*10,'samplesDrained':int(samples),'networkDrained':int(network),'bytes':file.stat().st_size,'sha256':hashlib.sha256(file.read_bytes()).hexdigest()})
assert len(rows)==61 and [x['index'] for x in rows]==list(range(61)), 'incomplete screenshot sequence'
intervals=[b['completionSeconds']-a['completionSeconds'] for a,b in zip(rows,rows[1:])]
r.update({'machine':'MacBook-Pro-de-olivier','head':subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip(),'localChanges':'Capture test and analysis only; committed flight implementation identified by head','captureIntervalsSeconds':{'min':min(intervals),'p50':statistics.median(intervals),'max':max(intervals)},'captureLagSeconds':{'p50':statistics.median(x['lagSeconds'] for x in rows),'max':max(x['lagSeconds'] for x in rows)}})
json.dump(r,open(p/'run.json','w'),indent=2);json.dump(rows,open(p/'captures.json','w'),indent=2)
print(json.dumps(r,indent=2))
