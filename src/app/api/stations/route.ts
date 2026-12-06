import {NextResponse} from 'next/server';
import {getDataset} from '@/lib/zenodo';
export const runtime='nodejs';export const dynamic='force-dynamic';export const maxDuration=60;
export async function GET(){
 try{const d=await getDataset();const rivers=[...new Set(d.stations.map(s=>String(s.river||s.river_name||'')).filter(Boolean))];return NextResponse.json({rivers,stations:d.stations,source:d.recordUrl,syncedAt:d.syncedAt},{headers:{'Cache-Control':'no-store'}})}
 catch{return NextResponse.json({error:'ไม่สามารถโหลดข้อมูลสถานีได้'},{status:502})}
}
