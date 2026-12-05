import 'server-only';
import {getQualityMonitoring} from './quality-reader';import {getDataset} from './zenodo';
import {buildLocationAssessment,buildStationAssessment,PURPOSE_LABELS,type Purpose} from './water-assessment';
import {locationInput} from './water-assessment-input';
export async function assessLocation(input:{latitude:number;longitude:number;purpose:Purpose}){
 const valid=locationInput.parse(input);const snapshot=await getQualityMonitoring();const report=buildLocationAssessment(valid,snapshot.stations);
 const source=snapshot.sources.find(s=>s.id==='iwis');
 if(!source||source.status!=='ok')report.limitations.unshift('ดึง IWIS รอบล่าสุดไม่สำเร็จ รายการเดิมถ้ามีเป็นแคชชั่วคราว ไม่ใช่ข้อมูลใหม่');
 for(const s of snapshot.sources)if(s.id!=='iwis'&&s.status!=='ok')report.limitations.unshift(`ดึง ${s.name} รอบล่าสุดไม่สำเร็จ รายการเดิมถ้ามีไม่ใช่ข้อมูลใหม่`);
 return {...report,sourceChecks:snapshot.sources.map(s=>({name:s.name||s.id,status:s.status,checkedAt:s.checkedAt}))};
}
export async function assessStation(station:string,purpose:Purpose){const data=await getDataset();if(!data.measurements.some(m=>m.station===station))throw Error('ไม่พบสถานีผลแล็บในชุดข้อมูลจริง');return buildStationAssessment(station,data.measurements,purpose)}
export type AssessmentReport=ReturnType<typeof buildLocationAssessment>|ReturnType<typeof buildStationAssessment>;
export function formatAssessmentText(report:AssessmentReport){
 const lines=['RIVERGUARD · ผลประเมินจากข้อมูลที่มี',`คำถาม: ${PURPOSE_LABELS[report.purpose]}`,report.summary,'ยังไม่ยืนยันว่าดื่มหรือใช้ทำกิจกรรมใดได้จากข้อมูลนี้'];
 for(const s of report.stations.slice(0,3)){
  const distance='distanceKm' in s?` · ห่างเส้นตรง ${s.distanceKm.toFixed(1)} กม.`:'';
  lines.push(`${s.name}${distance}`,`เวลาหรือช่วงเก็บข้อมูล: ${'samplingPeriod' in s?s.samplingPeriod:(s.observedAt||'ไม่ระบุ')}`);
  if('values' in s)for(const v of s.values.slice(0,4))lines.push(`${v.parameter}: ${v.raw} ${v.unit}${v.level?` (${v.level})`:''}${v.observedAt?` · ${v.observedAt}`:''}`);
 }
 for(const c of report.comparisons.slice(0,4))lines.push(`${c.parameter}: ${c.raw} ${c.unit} · ${c.status==='exceeds'?'เกินอ้างอิง':c.status==='within'?'อยู่ในอ้างอิงเฉพาะรายการ':'ยังประเมินไม่ได้'} · ช่วงเก็บ ${c.samplingPeriod}`);
 lines.push(...report.limitations.slice(0,5));for(const s of report.sources.slice(0,3))if(s.url.startsWith('https://'))lines.push(`${s.name}: ${s.url}`);
 lines.push('ผลนี้ไม่ใช่การรับรองน้ำดื่มหรือคำสั่งอพยพ กรุณาตรวจตัวอย่างน้ำจากจุดใช้งานจริงและปรึกษาหน่วยงานที่เกี่ยวข้อง');
 return lines.join('\n').slice(0,4500);
}
