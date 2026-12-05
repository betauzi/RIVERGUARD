import 'server-only';import {timingSafeEqual} from 'node:crypto';import {NextResponse} from 'next/server';import {runScheduledWaterSync} from './thaiwater-sync';
export async function waterSyncResponse(request:Request){
 const secret=process.env.CRON_SECRET;if(!secret||secret.length<24)return NextResponse.json({error:'CRON_SECRET must be configured server-side (at least 24 characters)'},{status:503});
 const actual=Buffer.from(request.headers.get('authorization')||'');const expected=Buffer.from('Bearer '+secret);if(actual.length!==expected.length||!timingSafeEqual(actual,expected))return NextResponse.json({error:'Unauthorized'},{status:401});
 try{const result=await runScheduledWaterSync();return NextResponse.json(result,{status:result.status==='disabled'?503:result.status==='partial'?207:200,headers:{'Cache-Control':'no-store'}});}catch{return NextResponse.json({error:'ThaiWater synchronization failed; inspect server-side configuration and sanitized logs'},{status:503});}
}
