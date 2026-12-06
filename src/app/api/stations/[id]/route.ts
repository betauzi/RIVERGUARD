import {NextResponse} from 'next/server';
import {getDataset} from '@/lib/zenodo';
export const runtime='nodejs';export const dynamic='force-dynamic';export const maxDuration=60;
export async function GET(_req:Request,{params}:{params:Promise<{id:string}>}){
 const {id}=await params;
 if(id.startsWith('thaiwater:'))return NextResponse.json({error:'รายละเอียดสถานี ThaiWater ย้ายไปแผนที่ต้นทาง',sourceUrl:'https://www.thaiwater.net/en/map/basic/water-quality'},{status:410});
 try{const d=await getDataset();const s=d.stations.find(x=>Object.values(x).some(v=>String(v).toLowerCase()===id.toLowerCase()));if(!s)return NextResponse.json({error:'ไม่พบสถานี'},{status:404});const code=String(s.station_code||s.station_id||s.code||id);return NextResponse.json({station:s,measurements:d.measurements.filter(m=>m.station===code),source:d.recordUrl})}
 catch{return NextResponse.json({error:'ไม่สามารถโหลดข้อมูลต้นทางได้'},{status:502})}
}
