import csv,io,json,urllib.request,concurrent.futures
from pathlib import Path
r=Path(__file__).resolve().parents[1]/'artifacts/source-audit'
def get(u):return json.load(urllib.request.urlopen(u,timeout=90))
def read(k):return json.loads((r/(k+'.json')).read_text(encoding='utf-8'))
web=read('deployed-monitoring');hii=read('hii');checks=[]
for s in hii['stations']:
 w=next(x for x in web['stations'] if x['id']=='hii:'+s['stationId'])
 for series in s.get('collection',[]):
  if series.get('title') not in ['ฝนสถานี','ระดับน้ำ']:continue
  v=series['data'][-1];a=next((a for a in w['values'] if a['parameter']==series['title']),None)
  checks.append({'station':s['stationId'],'parameter':series['title'],'source':v['value'],'web':a['value'] if a else None,'sourceTime':v['timestamp'],'webTime':w['observedAt'],'equal':a is not None and a['value']==v['value']})
record=get('https://zenodo.org/api/records/23330747');(r/'zenodo-record.json').write_text(json.dumps(record),encoding='utf-8')
files={f['key']:f['links']['self'] for f in record['files']}
specs=[('arsenic_water_mgL_r01-r22.csv','Arsenic','surface_water'),('lead_water_mgL_r01-r22.csv','Lead','surface_water'),('manganese_water_mgL_r01-r22.csv','Manganese','surface_water'),('turbidity_NTU_r01-r22.csv','Turbidity','surface_water'),('arsenic_sediment_mgkg_r01-r07.csv','Arsenic','sediment')]
def download(spec):
 name,param,matrix=spec;text=urllib.request.urlopen(files[name],timeout=90).read().decode('utf-8-sig');(r/name).write_text(text,encoding='utf-8');out={}
 for row in csv.DictReader(io.StringIO(text)):
  station=(row.get('station') or row.get('station_code') or row.get('station_id') or row.get('code') or '').strip()
  for k,v in row.items():
   if k.lower().startswith('r') and k[1:].isdigit() and v and v.strip() not in ['-','–']:out[(station,param,matrix,int(k[1:]))]=v.strip()
 return out
raw={}
for d in concurrent.futures.ThreadPoolExecutor(max_workers=5).map(download,specs):raw.update(d)
first=read('deployed-lab');pages=[first]
urls=[f'https://river-guard-woad.vercel.app/api/measurements?limit=500&page={i}' for i in range(2,(first['total']+499)//500+1)]
pages+=list(concurrent.futures.ThreadPoolExecutor(max_workers=4).map(get,urls));rows=[m for p in pages for m in p['data']];(r/'deployed-all-lab.json').write_text(json.dumps(rows),encoding='utf-8')
mismatches=[]
for m in rows:
 key=(m['station'],m['parameter'],m['matrix'],m['round']);expected=raw.get(key)
 if expected!=m['raw']:mismatches.append({'key':key,'web':m['raw'],'source':expected})
report={'hii':checks,'zenodo':{'sourceValues':len(raw),'deployedValues':len(rows),'matched':len(rows)-len(mismatches),'mismatches':mismatches}}
(r/'comparison-other.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8');print(json.dumps(report,ensure_ascii=False,indent=2))
