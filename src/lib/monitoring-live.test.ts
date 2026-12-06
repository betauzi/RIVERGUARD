import {beforeEach,expect,it,vi} from 'vitest';
vi.mock('server-only',()=>({}));
vi.mock('./zenodo',()=>({getDataset:vi.fn(async()=>({measurements:[]}))}));
vi.mock('./research-lab',()=>({RESEARCH_URL:'https://fixture.invalid/research',parseResearchLab:()=>({rows:[]})}));
beforeEach(()=>{vi.resetModules();vi.unstubAllGlobals();vi.useRealTimers()});
it('Vercel works without storage credentials, caches briefly and fetches updated upstream after expiry',async()=>{
 vi.stubEnv('VERCEL','1');vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL','');vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY','');
 let value=1;
 const fetcher=vi.fn(async(url:string)=>{let data:any={};
 if(url.endsWith('/api/data/stations'))data={stations:[]};
 else if(url.endsWith('/api/master-gis'))data={stations:[],layers:[]};
 else if(url.includes('mst-station-with-summary'))data={result:{data:[{station_code:'TEST_ONLY',station_name:'Fixture',measure_date:'02/12/2569',measure_time:'12:00:00',water_quality_summary:[{SUMMARY_JSON:{data:[{parameter:'TEST',value}]}}]}]}};
 else if(url.includes('package_show'))data={result:{resources:[{format:'API',url:'https://bigdata.mwa.co.th/fixture'}]}};
 return {ok:true,json:async()=>data};
 });vi.stubGlobal('fetch',fetcher);
 const {getMonitoring}=await import('./monitoring');
 const first=await getMonitoring();expect(first.storage).toBe('memory-cache');expect(first.stations[0].values[0].value).toBe(1);
 const calls=fetcher.mock.calls.length;expect((await getMonitoring()).checkedAt).toBe(first.checkedAt);expect(fetcher.mock.calls.length).toBe(calls);
 vi.useFakeTimers();vi.setSystemTime(Date.now()+61_000);value=2;
 const updated=await getMonitoring();expect(updated.stations[0].values[0].value).toBe(2);expect(fetcher.mock.calls.length).toBeGreaterThan(calls);
 vi.useRealTimers();vi.unstubAllEnvs();
});
it('does not fetch or substitute the retired ThaiWater map feed when IWIS is blocked',async()=>{
 vi.stubEnv('VERCEL','1');
 const fetcher=vi.fn(async(url:string)=>{
  if(url.includes('mst-station-with-summary')||url.includes('notifications/search'))return {ok:false,status:403};
  let data:any={};
  if(url.endsWith('/api/data/stations'))data={stations:[]};
  else if(url.endsWith('/api/master-gis'))data={stations:[],layers:[]};
  else if(url.includes('package_show'))data={result:{resources:[{format:'API',url:'https://bigdata.mwa.co.th/fixture'}]}};

  return {ok:true,json:async()=>data};
 });vi.stubGlobal('fetch',fetcher);
 const {getMonitoring}=await import('./monitoring');const report=await getMonitoring();
 expect(report.sources.find(s=>s.id==='iwis')?.status).toBe('failed');
 expect(report.sources.find(s=>s.id==='thaiwater')).toBeUndefined();
 expect(report.stations).toEqual([]);
 expect(fetcher.mock.calls.some(([url])=>String(url).includes('/provinces/waterquality?'))).toBe(false);
 vi.unstubAllEnvs();
});
