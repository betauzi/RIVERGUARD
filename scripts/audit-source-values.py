import json
from pathlib import Path
root=Path(__file__).resolve().parents[1]/'artifacts/source-audit'
def read(k):return json.loads((root/(k+'.json')).read_text(encoding='utf-8'))
web=read('deployed-monitoring');src=read('iwis')['result']['data'];comp=[];mismatch=[];missing=[]
for s in src:
 w=next((w for w in web['stations'] if w['id']=='iwis:'+str(s['station_code'])),None)
 if not w:missing.append(s['station_code']);continue
 for v in ((s.get('water_quality_summary') or [{}])[0].get('SUMMARY_JSON') or {}).get('data',[]):
  a=next((a for a in w['values'] if a['parameter']==v['parameter']),None)
  c={'station':s['station_code'],'parameter':v['parameter'],'source':v.get('value'),'web':a.get('value') if a else 'missing','sourceLevel':v.get('level'),'webLevel':a.get('level') if a else None};comp.append(c)
  if not a or c['source']!=c['web'] or c['sourceLevel']!=c['webLevel']:mismatch.append(c)
report={'checkedAt':web['checkedAt'],'stationsCompared':len(src),'parametersCompared':len(comp),'equal':len(comp)-len(mismatch),'missingStations':missing,'mismatches':mismatch,'webSources':[{k:s.get(k) for k in ['id','status','error']} for s in web['sources']]}
(root/'comparison-iwis.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps(report,ensure_ascii=False,indent=2)[:15000])
for name,key in [('deployed-lab','data'),('deployed-research','rows'),('hii','stations')]:print(name,json.dumps(read(name)[key][:1],ensure_ascii=False)[:2500])
