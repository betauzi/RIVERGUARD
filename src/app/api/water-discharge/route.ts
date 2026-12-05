import {waterLatestResponse} from '@/lib/thaiwater-http';
export const runtime='nodejs';export const dynamic='force-dynamic';export const maxDuration=60;
export async function GET(request:Request){return waterLatestResponse(request,'discharge');}
