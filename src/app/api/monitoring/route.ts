import {NextResponse} from 'next/server';
import {getMonitoring} from '@/lib/monitoring';
export const dynamic='force-dynamic';
export const maxDuration=60;
export async function GET(){try{const d=await getMonitoring();return NextResponse.json({...d,sources:d.sources.map(({data,...s})=>({...s,latestSamplingDate:s.id==='zenodo'?data?.measurements?.filter((m:any)=>m.matrix==='surface_water').map((m:any)=>m.date).sort().at(-1):s.id==='research'?data?.rows?.map((m:any)=>m.date).sort().at(-1):undefined})),refresh:{mode:'on-demand',cacheSeconds:60,pollSeconds:60,databaseRequired:false}},{headers:{'Cache-Control':'no-store'}})}catch(e){return NextResponse.json({error:'โหลดข้อมูลแผนที่ไม่สำเร็จ',detail:e instanceof Error?e.message:'unknown'},{status:503,headers:{'Cache-Control':'no-store'}})}}
