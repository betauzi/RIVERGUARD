import 'server-only';
import {ThaiwaterBudgetError} from './thaiwater-api-budget';
import {configuredVersion,fetchThaiwaterJson,THAIWATER_CURRENT_BASE,integrationPolicy,getThaiwaterSnapshot} from './thaiwater-client';
import {normalizeThaiwaterHistory} from './thaiwater-history-normalize';import {databaseHistory,WATER_LIMITATIONS} from './thaiwater-service';
import {databaseConfigured,saveWaterSnapshot} from './thaiwater-db';import {detectHistoricalChange} from './thaiwater-analysis';
import type {WaterObservation,WaterParameter} from './thaiwater-types';import type {WaterQuery} from './thaiwater-query';
export type WaterHistory={observations:WaterObservation[];gaps:string[];source:string;limitations:string[];status:'ok'|'unavailable';httpStatus?:429|503;error?:string;analysis?:ReturnType<typeof detectHistoricalChange>;fromCache?:boolean;checkedAt?:string;truncated?:boolean};
const graphNames:Partial<Record<WaterParameter,string>>={do:'do',ph:'ph',ec:'conductivity',temperature:'temp',turbidity:'turbid',salinity:'salinity',tds:'tds'};
const cache=new Map<string,{expires:number;data:WaterHistory}>();const inflight=new Map<string,Promise<WaterHistory>>();
function localMinute(date:Date){return new Date(date.getTime()+7*3600000).toISOString().slice(0,16).replace('T',' ');}
export async function getWaterHistory(q:WaterQuery):Promise<WaterHistory>{
 const limitations=[...WATER_LIMITATIONS,'HISTORICAL: เฉพาะค่าที่มีจริง ไม่เติมจุด ไม่คาดการณ์ และไม่รับรองการใช้น้ำ'];
 const fail=(error:string):WaterHistory=>({observations:[],gaps:[],source:'ThaiWater',status:'unavailable',error,limitations});
 const identity=q.stationId?.match(/^thaiwater:(v[23]):(quality|hydrology):(\d+)$/);if(!identity)throw Error('Invalid ThaiWater station identity');
 const end=q.endDate||new Date().toISOString(),start=q.startDate||new Date(Date.parse(end)-7*86400000).toISOString();if(Date.parse(end)<Date.parse(start)||Date.parse(end)-Date.parse(start)>90*86400000)throw Error('Invalid historical range');
 if(identity[1]!=='v2'||configuredVersion()!=='v2'||!process.env.THAIWATER_API_KEY){
  try{const observations=await databaseHistory({...q,startDate:start,endDate:end});return {observations,gaps:[],source:'RIVERGUARD PostgreSQL · original ThaiWater observations',status:'ok',limitations:[...limitations,'ฐานข้อมูลสะสมเฉพาะรอบที่ซิงก์สำเร็จ ไม่ใช่คลังย้อนหลังทั้งหมดของต้นทาง'],analysis:observations.length?detectHistoricalChange(observations.at(-1)!,observations):null};}
  catch{return fail('ประวัติต้องใช้ API v2 พร้อมสิทธิ์ หรือ DATABASE_URL ที่มีข้อมูลสะสมจริง');}
 }
 const parameter=q.parameter;if(!parameter)return fail('ระบุ parameter สำหรับกราฟประวัติจากต้นทาง');
 if(identity[2]==='quality'?!graphNames[parameter]:!['water_level','discharge'].includes(parameter))throw Error('Parameter does not match station category');
 const lo=new Date(Math.floor(Date.parse(start)/3600000)*3600000),hi=new Date(Math.ceil(Date.parse(end)/3600000)*3600000);
 const key=`${q.stationId}:${parameter}:${lo.toISOString()}:${hi.toISOString()}`;let result:WaterHistory;const saved=cache.get(key);
 if(saved&&saved.expires>Date.now())result={...saved.data,fromCache:true};else{
  if(!inflight.has(key))inflight.set(key,(async()=>{
   const snapshot=await getThaiwaterSnapshot(identity[2]==='quality'?'quality':parameter==='discharge'?'discharge':'level');if(snapshot.upstreamStatus==='failed'&&snapshot.error){for(const status of [429,503] as const){const budgetError=new ThaiwaterBudgetError(status);if(snapshot.error===budgetError.message)throw budgetError;}}const station=snapshot.stations.find(s=>s.id===q.stationId);if(snapshot.upstreamStatus==='failed'||!station)throw Error('Station identity cannot be verified');
   const params=new URLSearchParams({stationId:identity[3],startDate:localMinute(lo),endDate:localMinute(hi),limit:'500'});
   if(graphNames[parameter])params.set('measurementName',graphNames[parameter]!);else{params.set('timezone','7');params.set('interval','hourly');params.set('sort','datetime');}
   const endpoint=identity[2]==='quality'?'/data/platform/v1/public/waterquality/graph':'/data/platform/v1/public/tele_waterlevel/graph';
   const raw=await fetchThaiwaterJson(THAIWATER_CURRENT_BASE+endpoint+'?'+params,{'x-api-key':process.env.THAIWATER_API_KEY!});const checkedAt=new Date().toISOString();const normalized=normalizeThaiwaterHistory(raw,q.stationId!,parameter,checkedAt);
   const data:WaterHistory={...normalized,source:'ThaiWater · official website history API',status:'ok',limitations,checkedAt,fromCache:false,truncated:normalized.observations.length>=500};
   if(databaseConfigured())try{await saveWaterSnapshot({...snapshot,stations:[station],observations:normalized.observations});}catch{data.limitations=[...limitations,'บันทึกประวัติไม่สำเร็จ กราฟนี้ยังเป็นค่าจริงจาก API ไม่ใช่ค่าที่บันทึกถาวรแล้ว'];}
   cache.set(key,{expires:Date.now()+integrationPolicy().pollingMinutes*60000,data});if(cache.size>40)cache.delete(cache.keys().next().value!);return data;
  })().finally(()=>inflight.delete(key)));
  try{result=await inflight.get(key)!;}catch(e){
   if(e instanceof ThaiwaterBudgetError)return {...fail(e.message),httpStatus:e.status};
   try{const observations=await databaseHistory({...q,startDate:start,endDate:end});return {observations,gaps:[],status:'ok',source:'RIVERGUARD PostgreSQL · historical ThaiWater',limitations:[...limitations,'อ่านประวัติรอบนี้จากต้นทางล้มเหลว แสดงเฉพาะค่าที่เคยบันทึกพร้อมเวลาเดิม']};}catch{return fail('อ่านประวัติจากต้นทางไม่สำเร็จ และไม่มีประวัติในฐานข้อมูลที่อ่านได้');}
  }
 }
 const matching=result.observations.filter(o=>Date.parse(o.observedAt)>=Date.parse(start)&&Date.parse(o.observedAt)<=Date.parse(end));const observations=matching.slice(-q.limit);return {...result,observations,gaps:result.gaps.filter(t=>Date.parse(t)>=Date.parse(start)&&Date.parse(t)<=Date.parse(end)),analysis:observations.length?detectHistoricalChange(observations.at(-1)!,observations):null,truncated:result.truncated||matching.length>q.limit};
}
