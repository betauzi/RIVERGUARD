import 'server-only';
import {databaseConfigured,readWaterSyncLogs,withWaterSyncLock} from './thaiwater-db';import {getWaterDashboard} from './thaiwater-service';
export async function runScheduledWaterSync(){
 const minutes=Number(process.env.THAIWATER_PROVIDER_MIN_INTERVAL_MINUTES);
 if(process.env.THAIWATER_SYNC_ENABLED!=='true'||!databaseConfigured()||!Number.isFinite(minutes)||minutes<15)return {status:'disabled',reason:'ต้องตั้ง DATABASE_URL, THAIWATER_SYNC_ENABLED=true และช่วงเรียกที่ผู้ให้บริการอนุญาต (อย่างน้อย 15 นาทีตามนโยบายแอป) ก่อนเปิด cron'};
 const locked=await withWaterSyncLock(async()=>{
  const logs=await readWaterSyncLogs(10);const last=logs.find(l=>l.status==='ok'||l.status==='failed');
  if(last&&Date.now()-Date.parse(last.startedAt)<minutes*60000)return {status:'skipped',reason:'ยังไม่ถึงช่วงเรียกต้นทางที่กำหนด'};
  const categories=process.env.THAIWATER_API_VERSION==='v2'?(['quality','level','discharge'] as const):(['quality'] as const);
  const results=await Promise.all(categories.map(async category=>{const data=await getWaterDashboard(category,{limit:2000});return {category,status:data.upstreamStatus,stations:data.metrics?.total??data.stations.length,observations:data.observations.length,storage:data.storage.status};}));
  return {status:results.every(r=>r.status==='ok'&&r.storage==='connected')?'ok':'partial',results};
 });
 return locked.acquired?locked.value!:{status:'skipped',reason:'มีงานซิงก์จาก instance อื่นทำงานอยู่'};
}
