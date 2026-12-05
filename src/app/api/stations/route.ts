import {NextResponse} from 'next/server';import {getDataset} from '@/lib/zenodo';import {waterLatestResponse} from '@/lib/thaiwater-http';
export const runtime='nodejs';export const dynamic='force-dynamic';export const maxDuration=60;
export async function GET(request:Request){
 if(request){const u=new URL(request.url);if(u.searchParams.get('source')==='thaiwater'){u.searchParams.delete('source');return waterLatestResponse(new Request(u,request),'quality');}}
 try{const d=await getDataset();const riverNames=[...new Set(d.stations.map(s=>String(s.river||s.river_name||'')).filter(Boolean))];return NextResponse.json({rivers:riverNames,stations:d.stations,source:d.recordUrl,syncedAt:d.syncedAt},{headers:{'Cache-Control':'no-store'}});}catch{return NextResponse.json({error:'ไม่สามารถโหลดข้อมูลสถานีได้'},{status:502});}
}
