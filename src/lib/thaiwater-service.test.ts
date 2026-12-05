import {it,expect,vi,beforeEach} from 'vitest';vi.mock('server-only',()=>({}));
const f=vi.hoisted(()=>({configured:false,version:'v3',get:vi.fn(),save:vi.fn(),read:vi.fn(),logs:vi.fn(),write:vi.fn()}));
vi.mock('./thaiwater-client',()=>({getThaiwaterSnapshot:f.get,configuredVersion:()=> f.version,integrationPolicy:()=>({freshnessMinutes:180,pollingMinutes:30,providerFrequencyVerified:false})}));
vi.mock('./thaiwater-db',()=>({databaseConfigured:()=>f.configured,saveWaterSnapshot:f.save,readWaterDatabaseSnapshot:f.read,readWaterSyncLogs:f.logs,writeWaterSyncLog:f.write,readWaterHistory:vi.fn(async()=>[])}));
import {getWaterDashboard} from './thaiwater-service';
const snapshot={stations:[{id:'thaiwater:v3:quality:1',sourceStationId:'v3:quality:1',name:'fixture',province:'เชียงใหม่',district:'',river:'',source:'ThaiWater',sourceUrl:'https://www.thaiwater.net/',kind:'quality',latitude:18,longitude:99,availableParameters:['do'],lastObservedAt:'2026-12-05T13:00:00Z'}],observations:[{stationId:'thaiwater:v3:quality:1',parameter:'do',value:0,unit:'mg/L',observedAt:'2026-12-05T13:00:00Z',receivedAt:'2026-12-05T14:00:00Z',source:'ThaiWater',qualityFlag:null}],checkedAt:'2026-12-05T14:00:00Z',lastSuccessAt:'2026-12-05T14:00:00Z',upstreamStatus:'ok',error:null,fromCache:false};
beforeEach(()=>{vi.clearAllMocks();f.configured=false;f.version='v3';f.save.mockReset();f.read.mockReset();f.get.mockResolvedValue(snapshot)});
it('serves actual observed zero without inventing persistence, normal status or LIVE',async()=>{const d=await getWaterDashboard('quality',{limit:500});expect(d.observations[0].value).toBe(0);expect(d.storage.configured).toBe(false);expect(d.analysis[0].level).toBe('Insufficient Data');expect(d.metrics.online).toBe(0);expect(f.save).not.toHaveBeenCalled()});
it('remains usable on database failure, without exposing connection secrets',async()=>{f.configured=true;f.save.mockRejectedValue(Error('postgresql://user:secret@example'));const d=await getWaterDashboard('quality',{limit:500});expect(d.stations).toHaveLength(1);expect(d.storage.status).toBe('unavailable');expect(JSON.stringify(d)).not.toContain('secret');});
it('does not relabel stored v3 quality data as configured v2 during upstream failure',async()=>{
 f.configured=true;f.version='v2';
 f.get.mockResolvedValue({...snapshot,stations:[],observations:[],upstreamStatus:'failed',error:'upstream unavailable'});
 f.read.mockResolvedValue(snapshot);
 const d=await getWaterDashboard('quality');
 expect(f.read).toHaveBeenCalled();
 expect(d.stations).toEqual([]);expect(d.observations).toEqual([]);
 expect(d.upstreamStatus).toBe('failed');
});
it.each(['quality','level','discharge'] as const)('retains matching v2 %s fallback and original source URL only',async category=>{
 f.configured=true;f.version='v2';
 f.get.mockResolvedValue({...snapshot,stations:[],observations:[],upstreamStatus:'failed',error:'upstream unavailable'});
 const kind=category==='quality'?'quality':'hydrology';
 const id=`thaiwater:v2:${kind}:2`;
 const sourceUrl='https://www.thaiwater.net/en/map/basic/water-level-discharge';
 const station={...snapshot.stations[0],id,sourceStationId:`v2:${kind}:2`,kind,sourceUrl,availableParameters:category==='quality'?['do']:['water_level','discharge']};
 const observation={...snapshot.observations[0],stationId:id,parameter:category==='quality'?'do':'discharge'};
 // Include legacy data and a mismatched canonical-kind record in the same database snapshot.
 const wrongKind={...station,id:'thaiwater:v2:quality:wrong',kind:'hydrology'};
 f.read.mockResolvedValue({...snapshot,stations:[...snapshot.stations,station,wrongKind],observations:[...snapshot.observations,observation]});
 const d=await getWaterDashboard(category);
 expect(d.stations).toEqual([station]);expect(d.observations).toEqual([observation]);
 expect(d.stations[0].sourceUrl).toBe(sourceUrl);expect(d.source.name).toContain('current v2');
 expect(d.fromCache).toBe(true);expect(d.upstreamStatus).toBe('failed');
});
it('filters actual station coverage without inventing empty-province stations',async()=>{const d=await getWaterDashboard('quality',{province:'เชียงราย',limit:500});expect(d.stations).toEqual([]);expect(d.observations).toEqual([]);});
