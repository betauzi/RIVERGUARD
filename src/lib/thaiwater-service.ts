import 'server-only';
import {getThaiwaterSnapshot,configuredVersion,integrationPolicy} from './thaiwater-client';
import {analyzeObservation,waterMetrics} from './thaiwater-analysis';
import type {WaterDashboard,WaterSnapshot} from './thaiwater-types';
import type {ThaiwaterCategory} from './thaiwater-normalize';
import type {WaterQuery} from './thaiwater-query';
export const WATER_LIMITATIONS=[
 'ข้อมูลโทรมาตรไม่ใช่ผลแล็บโลหะหนัก และไม่ใช่ใบรับรองน้ำดื่ม/การใช้น้ำ',
 'ยังไม่ยืนยัน quota และความถี่เผยแพร่จริงของ API เว็บไซต์ จึงไม่ติดป้าย LIVE; ช่วงแคชและเกณฑ์ล่าช้าเป็นนโยบายของแอป',
 'มาตรฐานการแลกเปลี่ยนข้อมูลไม่ใช่ข้อตกลง API production; ต้องยืนยันสิทธิ์ใช้งานกับผู้ให้บริการ',
 'ไม่มีพารามิเตอร์หรือสถานีในบางพื้นที่ ไม่เท่ากับน้ำปลอดภัย; ไม่วางพิกัดหรือเติมค่าที่ต้นทางไม่ได้ให้มา',
 'ไม่มีฐานข้อมูล: แคชและงบเรียก API อยู่ในหน่วยความจำของแต่ละ process เท่านั้น ไม่แชร์ข้าม instance และไม่ใช่ประวัติถาวร'
];
function categoryFilter(snapshot:WaterSnapshot,category:ThaiwaterCategory,query:WaterQuery){
 const prefix=`thaiwater:${configuredVersion()}:${category==='quality'?'quality':'hydrology'}:`;
 const stations=snapshot.stations.filter(s=>s.id.startsWith(prefix)&&(category==='quality'?s.kind==='quality':s.kind==='hydrology')&&(!query.stationId||s.id===query.stationId)&&(!query.province||s.province===query.province)&&(!query.parameter||s.availableParameters.includes(query.parameter))&&(category!=='discharge'||s.availableParameters.includes('discharge'))).slice(0,query.limit);
 const ids=new Set(stations.map(s=>s.id));const observations=snapshot.observations.filter(o=>ids.has(o.stationId)&&(!query.parameter||o.parameter===query.parameter));return {...snapshot,stations,observations};
}
export async function getWaterDashboard(category:ThaiwaterCategory='quality',query:WaterQuery={limit:2000}):Promise<WaterDashboard>{
 const snapshot=await getThaiwaterSnapshot(category);
 const filtered=categoryFilter(snapshot,category,query);const analysis=filtered.observations.map(analyzeObservation);const policy=integrationPolicy();
 return {...filtered,storage:{configured:false,status:'not_configured'},analysis,metrics:waterMetrics(filtered,analysis,policy.freshnessMinutes),policy,source:{name:`ThaiWater · ${configuredVersion()==='v2'?'current v2':'legacy v3'} · ${category}`,url:`https://www.thaiwater.net/en/map/basic/${category==='quality'?'water-quality':category==='level'?'water-level':'water-level-discharge'}`},limitations:[...WATER_LIMITATIONS,...(category!=='quality'&&configuredVersion()==='v3'?['ระดับน้ำ/อัตราการไหลต้องใช้ current API v2 และ THAIWATER_API_KEY ฝั่ง server']:[])]};
}
export async function getWaterDataStatus(){
 return {source:'ThaiWater',apiVersion:configuredVersion(),database:{configured:false,status:'not_configured'},syncLogs:[],policy:integrationPolicy(),scheduler:{enabled:false,note:'No database or scheduler; API cache and budget are per-process only; provider limits unverified'},limitations:WATER_LIMITATIONS};
}
