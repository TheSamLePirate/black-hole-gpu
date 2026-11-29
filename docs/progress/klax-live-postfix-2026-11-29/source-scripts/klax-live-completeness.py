"""Compare every received identity with every presented identity, without sampling flights."""
import os,json,csv,pathlib
p=pathlib.Path(os.environ.get('KLAX_AUDIT_ROOT','docs/progress/klax-live-10min'))
d=json.load(open(p/'detail.json'));raw={r['id']for r in csv.DictReader(open(p/'raw-source-states.csv'))};render={r['id']for r in d['flights']};vehicles={r['id']for r in json.load(open(p/'sequences.json'))['surfaceCategories']}
result={'rawIdentities':len(raw),'presentedIdentities':len(render),'surfaceVehicleIdentities':sorted(vehicles),'rawNotPresented':sorted(raw-render),'presentedWithoutRaw':sorted(render-raw),'allNonVehicleReceivedIdentitiesPresented':raw-render==vehicles,'unexplainedMissing':sorted(raw-render-vehicles),'unexpectedVehiclePresented':sorted(vehicles&render)}
json.dump(result,open(p/'completeness.json','w'),indent=2)
print(json.dumps(result,indent=2))
