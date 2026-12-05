import {NextResponse} from 'next/server';import {getWaterDataStatus} from '@/lib/thaiwater-service';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(){return NextResponse.json(await getWaterDataStatus(),{headers:{'Cache-Control':'no-store'}});}
