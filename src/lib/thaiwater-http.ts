import 'server-only';import {NextResponse} from 'next/server';
import {parseWaterQuery} from './thaiwater-query';import {getWaterDashboard} from './thaiwater-service';import {getWaterHistory} from './thaiwater-history';import type {ThaiwaterCategory} from './thaiwater-normalize';
export const WATER_HEADERS={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const invalid=()=>NextResponse.json({error:'พารามิเตอร์ไม่ถูกต้อง: station_id, province, parameter, limit 1–2000 (ประวัติไม่เกิน 500); ประวัติใช้วันที่ ISO พร้อม timezone และช่วงไม่เกิน 90 วัน'},{status:400,headers:WATER_HEADERS});
export async function waterLatestResponse(request:Request,category:ThaiwaterCategory='quality'){
 let query;try{query=parseWaterQuery(new URL(request.url).searchParams);}catch{return invalid();}
 try{const data=await getWaterDashboard(category,query);return NextResponse.json(data,{status:data.upstreamStatus==='failed'&&!data.stations.length?503:200,headers:WATER_HEADERS});}catch{return NextResponse.json({error:'ดึงข้อมูลน้ำไม่สำเร็จ ไม่มีข้อมูลจำลองทดแทน'},{status:503,headers:WATER_HEADERS});}
}
export async function waterHistoryResponse(request:Request){
 let query;try{query=parseWaterQuery(new URL(request.url).searchParams,true);}catch{return invalid();}
 try{const data=await getWaterHistory(query);return NextResponse.json(data,{status:data.status==='ok'?200:data.httpStatus===429?429:503,headers:WATER_HEADERS});}catch{return NextResponse.json({error:'อ่านประวัติจากต้นทางไม่สำเร็จ'},{status:503,headers:WATER_HEADERS});}
}
