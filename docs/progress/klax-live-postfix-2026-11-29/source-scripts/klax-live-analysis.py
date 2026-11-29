import os
"""Analyze the actual synchronized in-game KLAX capture; no synthetic reference data."""
import json, pathlib, collections, math, statistics, csv
p=pathlib.Path(os.environ.get('KLAX_AUDIT_ROOT','docs/progress/klax-live-10min'))
def geo(v):
 x,y,z=v; lon=math.atan2(y,x);r=math.hypot(x,y);lat=math.atan2(z,r*(1-0.0066943799901413165))
 for _ in range(6):
  n=6378137/math.sqrt(1-0.0066943799901413165*math.sin(lat)**2);lat=math.atan2(z+0.0066943799901413165*n*math.sin(lat),r)
 return math.degrees(lat),math.degrees(lon)
trackFile=open(p/'tracks.csv','w');track=csv.writer(trackFile);track.writerow(['wall_ms','id','callsign','lat_deg','lon_deg','msl_m','ellipsoid_m','speed_mps','ground','phase','provenance','runway','along_m','cross_m','gear','track_deg','vertical_mps','pitch_deg','bank_deg'])
stageFile=open(p/'stages.csv','w');stage=csv.writer(stageFile);stage.writerow(['wall_ms','drawn_time','id','fit_lat','fit_lon','fit_ellipsoid_m','fit_speed_mps','fit_vertical_mps','fit_ground','before_lat','before_lon','before_ellipsoid_m','before_ground','final_ellipsoid_m','final_msl_m','final_ground','final_phase'])
by={}; events={}; changes=[]; last={}; states=collections.Counter(); conflicts=[];captionConflicts=[];captionSubjectMismatches=[]; radio=[]; directors=[]; prev=None; timeline=[]; audits=collections.Counter(); discrepancies=[]; errors=[]; gaps=[]; previous=None; sourceages=[]; coverage=collections.Counter(); stageDistance=[]; tileRows=[]; count=0; first=None; end=None; delays=collections.Counter(); poses=0;effectiveDelays=[]
for text in open(p/'samples.jsonl'):
 if not text.strip():continue
 row=json.loads(text);count+=1;w=row['wall'];first=first or w;end=w
 if previous:gaps.append((w-previous)/1000)
 previous=w
 if row.get('error'):errors.append(row);continue
 effectiveDelays.append(w/1000-(row.get('trafficClock') or w/1000)+row.get('delay',120));delays[str(row.get('delay'))]+=1;poses+=bool(row.get('camera',{}).get('pose'));tileRows.append(row.get('tiles',{}))
 crafts={c['id']:c for c in row.get('craft',[])}
 timeline.append({'wall':w,'aircraft':len(crafts),'reconstructed':sum(c.get('provenance')=='reconstructed' for c in crafts.values()),'synthetic':sum(c.get('provenance')=='synthetic' for c in crafts.values()),'ground':sum(c.get('gnd',False) for c in crafts.values()),'tiles':row.get('tiles')})
 for c in crafts.values():
  lat,lon=geo(c['p']);la=math.radians(lat);lo=math.radians(lon);v=c['v'];east=-math.sin(lo)*v[0]+math.cos(lo)*v[1];north=-math.sin(la)*math.cos(lo)*v[0]-math.sin(la)*math.sin(lo)*v[1]+math.cos(la)*v[2];vertical=math.cos(la)*math.cos(lo)*v[0]+math.cos(la)*math.sin(lo)*v[1]+math.sin(la)*v[2];rw=c.get('runway') or {};track.writerow([w,c['id'],c.get('cs'),lat,lon,c.get('msl'),c.get('alt'),math.hypot(*c['v']),c.get('gnd'),c.get('phase'),c.get('provenance'),rw.get('key'),rw.get('a'),rw.get('c'),c.get('gear'),math.degrees(math.atan2(east,north))%360,vertical,math.degrees(c.get('pitch',0)),math.degrees(c.get('bank',0))]);ident=c['id'];states[c.get('phase','unknown')]+=1
  f=by.setdefault(ident,{'id':ident,'cs':c.get('cs'),'type':c.get('type'),'samples':0,'start':w,'end':w,'phases':collections.Counter(),'provenances':collections.Counter(),'minMSL':1e20,'maxMSL':-1e20,'ground':0,'maxSpeed':0,'transitions':[]})
  f['samples']+=1;f['end']=w;f['phases'][c.get('phase')]+=1;f['provenances'][c.get('provenance')]+=1;f['minMSL']=min(f['minMSL'],c.get('msl',0));f['maxMSL']=max(f['maxMSL'],c.get('msl',0));f['ground']+=c.get('gnd',False);f['maxSpeed']=max(f['maxSpeed'],math.hypot(*c.get('v',[0,0,0])))
  old=last.get(ident)
  if old and tuple(old.get(k) for k in ['phase','gnd','provenance'])!=tuple(c.get(k) for k in ['phase','gnd','provenance']):
   change={'wall':w,'id':ident,'cs':c.get('cs'),'from':{k:old.get(k) for k in ['phase','gnd','provenance']},'to':{k:c.get(k) for k in ['phase','gnd','provenance']}};changes.append(change);f['transitions'].append(change)
  last[ident]=c
 a=row.get('airport') or {};caption=row.get('caption') or {};current=crafts.get(a.get('current'))
 captionMatches=bool(current and (caption.get('title')or'').startswith(current.get('cs')or current['id']))
 if current and caption and not captionMatches:captionSubjectMismatches.append({'wall':w,'current':current['id'],'cs':current.get('cs'),'caption':caption})
 if captionMatches and ((caption.get('dep') and current.get('phase') in ['approach','landing','descent']) or (not caption.get('dep') and current.get('phase') in ['takeoff'])):captionConflicts.append({'wall':w,'id':current['id'],'cs':current.get('cs'),'phase':current.get('phase'),'provenance':current.get('provenance'),'caption':caption})
 key=(a.get('current'),a.get('shot'),a.get('mode'))
 if key!=prev:directors.append({'wall':w,'subject':key[0],'shot':key[1],'mode':key[2],'craft':crafts.get(key[0])});prev=key
 for q in a.get('queue',[]):
  c=crafts.get(q['id'])
  if c and ((q.get('dep') and c.get('phase') in ['approach','landing','descent']) or (not q.get('dep') and c.get('phase') in ['climb','takeoff'])):conflicts.append({'wall':w,'queue':q,'craft':{k:c.get(k) for k in ['phase','gnd','over','sinceTd','provenance']}})
 for c in (a.get('experience') or {}).get('aircraft',[]):
  for e in (c.get('presentation') or {}).get('events',[]):events[(c['id'],e.get('key'),e.get('at'))]={'id':c['id'],**e}
 for r in row.get('voiceEvents',[]):radio.append(r)
 audit=row.get('audit') or {};audits['droppedMax']=max(audits['droppedMax'],audit.get('dropped',0))
 for r in audit.get('frames',[]):
  audits['frames']+=1;fit=r.get('fitted',{});final=r.get('final',{});received=r.get('received',{});cov=r.get('coverage',{});td=r.get('drawnTime',0)
  pre=r.get('beforeRunway') or {};stage.writerow([w,td,r.get('id'),fit.get('lat'),fit.get('lon'),fit.get('altEllipsoid'),math.hypot(fit.get('ve',0),fit.get('vn',0)),fit.get('vu'),fit.get('gnd'),pre.get('lat'),pre.get('lon'),pre.get('altEllipsoid'),pre.get('gnd'),final.get('alt'),final.get('msl'),final.get('gnd'),final.get('phase')])
  if cov.get('first') is not None and cov.get('last') is not None:coverage['before' if td<cov['first'] else 'after' if td>cov['last'] else 'bracketed']+=1
  if received.get('t') is not None:sourceages.append(r['time']-received['t'])
  if fit.get('gnd')!=final.get('gnd'):audits['groundFlagChanged']+=1
  if fit.get('lat') is not None and final.get('p') is not None:
   finalLat,finalLon=geo(final['p'])
   d=math.hypot((fit['lat']-finalLat)*111195,(fit['lon']-finalLon)*111195*math.cos(math.radians(fit['lat'])));stageDistance.append(d)
  if fit.get('gnd')!=final.get('gnd') and len(discrepancies)<500:discrepancies.append({'wall':w,**r})
trackFile.close();stageFile.close()
net=collections.Counter();urls=collections.Counter();n=0
for line in open(p/'network.jsonl'):
 if line.strip():
  r=json.loads(line);n+=1;net[str(r.get('status','error'))]+=1;urls[r.get('url','').split('?')[0]]+=1
quant=lambda v: {'min':min(v),'p50':statistics.median(v),'p95':sorted(v)[min(len(v)-1,int(len(v)*.95))],'max':max(v)} if v else None
flights=sorted(by.values(),key=lambda f:-f['samples'])
out={'sampleCount':count,'networkCount':n,'networkStatus':net,'urls':urls,'start':first,'end':end,'sampleGapsSeconds':quant(gaps),'delays':delays,'effectiveDelaySeconds':quant(effectiveDelays),'cameraPoseSamples':poses,'aircraft':len(by),'phases':states,'events':list(events.values()),'queueConflicts':conflicts,'captionConflicts':captionConflicts,'captionSubjectMismatches':captionSubjectMismatches,'director':directors,'radio':radio,'changes':changes,'flights':flights,'timeline':timeline,'audit':audits,'coverage':coverage,'sourceAgeSeconds':quant(sourceages),'fitToFinalHorizontalM':quant(stageDistance),'stageDiscrepancies':discrepancies,'sampleErrors':errors,'tileSummary':{'fineSatelliteAbsentSamples':sum(t.get('orthoFinest',0)==0 for t in tileRows),'samples':len(tileRows),'terrainFinest':quant([t.get('finest',0) for t in tileRows]),'orthoFinest':quant([t.get('orthoFinest',0) for t in tileRows]),'standIns':quant([t.get('standIns',0) for t in tileRows]),'pending':quant([t.get('pending',0) for t in tileRows]),'orthoPending':quant([t.get('orthoPending',0) for t in tileRows])}}
json.dump(out,open(p/'analysis.json','w'),indent=2)
with open(p/'flights.csv','w') as file:
 writer=csv.DictWriter(file,fieldnames=['id','cs','type','samples','start','end','minMSL','maxMSL','ground','maxSpeed','phases','provenances']);writer.writeheader()
 for f in flights:writer.writerow({k:json.dumps(f[k]) if isinstance(f[k],dict) else f[k] for k in writer.fieldnames})
print(json.dumps({k:out[k] for k in ['sampleCount','networkCount','aircraft','audit','coverage','sourceAgeSeconds','tileSummary']},indent=2))
