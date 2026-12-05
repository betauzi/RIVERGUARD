import {NextResponse} from 'next/server';import {getDataset} from '@/lib/zenodo';import {getWaterDashboard} from '@/lib/thaiwater-service';import {WATER_HEADERS} from '@/lib/thaiwater-http';
export const runtime='nodejs';export const dynamic='force-dynamic';export const maxDuration=60;
export async function GET(_req:Request,{params}:{params:Promise<{id:string}>}){const {id}=await params;
 if(id.startsWith('thaiwater:')){if(!/^thaiwater:v[23]:(quality|hydrology):\d+$/.test(id))return NextResponse.json({error:'Invalid station ID'},{status:400,headers:WATER_HEADERS});
  const data=await getWaterDashboard(id.includes(':quality:')?'quality':'level',{stationId:id,limit:1});const station=data.stations[0];return NextResponse.json(station?{station,observations:data.observations,source:data.source,checkedAt:data.checkedAt,lastSuccessAt:data.lastSuccessAt,analysis:data.analysis,policy:data.policy,limitations:data.limitations}:{error:data.error||'ไม่พบสถานีในชุดข้อมูลจริง'},{status:station?200:data.upstreamStatus==='failed'?503:404,headers:WATER_HEADERS});
 }
 try{const d=await getDataset();const s=d.stations.find(x=>Object.values(x).some(v=>String(v).toLowerCase()===id.toLowerCase()));if(!s)return NextResponse.json({error:'ไม่พบสถานี'},{status:404});const code=String(s.station_code||s.station_id||s.code||id);return NextResponse.json({station:s,measurements:d.measurements.filter(m=>m.station===code),source:d.recordUrl});}catch{return NextResponse.json({error:'ไม่สามารถโหลดข้อมูลต้นทางได้'},{status:502});}
}
