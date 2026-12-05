import 'server-only';
import {createHash} from 'node:crypto';
import {getThaiwaterSnapshot,configuredVersion,integrationPolicy} from './thaiwater-client';
import {databaseConfigured,readWaterDatabaseSnapshot,readWaterHistory,readWaterSyncLogs,saveWaterSnapshot,writeWaterSyncLog} from './thaiwater-db';
import {analyzeObservation,waterMetrics} from './thaiwater-analysis';
import type {WaterDashboard,WaterSnapshot,WaterSyncLog} from './thaiwater-types';
import type {ThaiwaterCategory} from './thaiwater-normalize';
import type {WaterQuery} from './thaiwater-query';
const persisted=new Set<string>();const memoryLogs:WaterSyncLog[]=[];const persisting=new Map<string,Promise<void>>();
export const WATER_LIMITATIONS=[
 'ข้อมูลโทรมาตรไม่ใช่ผลแล็บโลหะหนัก และไม่ใช่ใบรับรองน้ำดื่ม/การใช้น้ำ',
 'ยังไม่ยืนยัน quota และความถี่เผยแพร่จริงของ API เว็บไซต์ จึงไม่ติดป้าย LIVE; ช่วงแคชและเกณฑ์ล่าช้าเป็นนโยบายของแอป',
 'มาตรฐานการแลกเปลี่ยนข้อมูลไม่ใช่ข้อตกลง API production; ต้องยืนยันสิทธิ์ใช้งานกับผู้ให้บริการ',
 'ไม่มีพารามิเตอร์หรือสถานีในบางพื้นที่ ไม่เท่ากับน้ำปลอดภัย; ไม่วางพิกัดหรือเติมค่าที่ต้นทางไม่ได้ให้มา'
];
function categoryFilter(snapshot:WaterSnapshot,category:ThaiwaterCategory,query:WaterQuery){
 const prefix=`thaiwater:${configuredVersion()}:${category==='quality'?'quality':'hydrology'}:`;
 const stations=snapshot.stations.filter(s=>s.id.startsWith(prefix)&&(category==='quality'?s.kind==='quality':s.kind==='hydrology')&&(!query.stationId||s.id===query.stationId)&&(!query.province||s.province===query.province)&&(!query.parameter||s.availableParameters.includes(query.parameter))&&(category!=='discharge'||s.availableParameters.includes('discharge'))).slice(0,query.limit);
 const ids=new Set(stations.map(s=>s.id));const observations=snapshot.observations.filter(o=>ids.has(o.stationId)&&(!query.parameter||o.parameter===query.parameter));return {...snapshot,stations,observations};
}
async function persistOnce(snapshot:WaterSnapshot,category:ThaiwaterCategory){
 const id=createHash('sha256').update(`${databaseConfigured()}:${category}:${snapshot.checkedAt}`).digest('hex');if(persisted.has(id))return;if(persisting.has(id))return persisting.get(id);
 const task=(async()=>{const log:WaterSyncLog={id,source:`ThaiWater/${category}`,status:snapshot.upstreamStatus==='ok'?'ok':'failed',recordsFetched:snapshot.observations.length,startedAt:snapshot.checkedAt,completedAt:new Date().toISOString(),errorMessage:snapshot.error};
 memoryLogs.unshift(log);memoryLogs.splice(50);
 if(databaseConfigured()){try{if(snapshot.upstreamStatus==='ok')await saveWaterSnapshot(snapshot);await writeWaterSyncLog(log);}catch{log.status='failed';log.errorMessage='Database synchronization failed; verify connection and migration';await writeWaterSyncLog(log).catch(()=>{});throw Error('Database synchronization failed');}}
 persisted.add(id);if(persisted.size>100)persisted.delete(persisted.values().next().value!);
 })().finally(()=>persisting.delete(id));persisting.set(id,task);return task;
}
export async function getWaterDashboard(category:ThaiwaterCategory='quality',query:WaterQuery={limit:2000}):Promise<WaterDashboard>{
 let snapshot=await getThaiwaterSnapshot(category);const configured=databaseConfigured();let storage:WaterDashboard['storage']={configured,status:configured?'connected':'not_configured'};
 if(configured){try{await persistOnce(snapshot,category);}catch{storage={configured:true,status:'unavailable',error:'เชื่อมฐานข้อมูล/บันทึกไม่สำเร็จ ตรวจ DATABASE_URL และ migration (ยังแสดงผลต้นทางจริง)'};}
  if(snapshot.upstreamStatus==='failed'&&!snapshot.stations.length){try{const prior=await readWaterDatabaseSnapshot();if(prior)snapshot={...prior,upstreamStatus:'failed',checkedAt:snapshot.checkedAt,error:snapshot.error,fromCache:true};}catch{storage={configured:true,status:'unavailable',error:'อ่านฐานข้อมูลเดิมไม่สำเร็จ'};}}
 }else await persistOnce(snapshot,category);
 const filtered=categoryFilter(snapshot,category,query);const analysis=filtered.observations.map(analyzeObservation);const policy=integrationPolicy();
 return {...filtered,storage,analysis,metrics:waterMetrics(filtered,analysis,policy.freshnessMinutes),policy,source:{name:`ThaiWater · ${configuredVersion()==='v2'?'current v2':'legacy v3'} · ${category}`,url:`https://www.thaiwater.net/en/map/basic/${category==='quality'?'water-quality':category==='level'?'water-level':'water-level-discharge'}`},limitations:[...WATER_LIMITATIONS,...(!configured?['ยังไม่ตั้งฐานข้อมูล: เก็บเฉพาะแคชชั่วคราว ไม่ใช่ประวัติถาวร']:[]),...(category!=='quality'&&configuredVersion()==='v3'?['ระดับน้ำ/อัตราการไหลต้องใช้ current API v2 และ THAIWATER_API_KEY ฝั่ง server']:[])]};
}
export async function getWaterDataStatus(){
 const configured=databaseConfigured();let logs=memoryLogs;let databaseStatus=configured?'connected':'not_configured';
 if(configured)try{logs=await readWaterSyncLogs(20);}catch{databaseStatus='unavailable';}
 return {source:'ThaiWater',apiVersion:configuredVersion(),database:{configured,status:databaseStatus},syncLogs:logs,policy:integrationPolicy(),scheduler:{enabled:process.env.THAIWATER_SYNC_ENABLED==='true',note:'Requires authenticated cron, DATABASE_URL and confirmed provider limits; no schedule is enabled by default'},limitations:WATER_LIMITATIONS};
}
export async function databaseHistory(query:WaterQuery){
 if(!databaseConfigured())throw Error('ยังไม่ตั้ง DATABASE_URL และยังไม่มีประวัติถาวรในโครงการ');
 return (await readWaterHistory({stationId:query.stationId!,parameter:query.parameter,startDate:query.startDate,endDate:query.endDate,limit:query.limit})).sort((a,b)=>a.observedAt.localeCompare(b.observedAt));
}
