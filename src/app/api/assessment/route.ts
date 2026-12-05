import {NextResponse} from 'next/server';
import {parseAssessmentQuery} from '@/lib/water-assessment-input';
import {assessLocation,assessStation} from '@/lib/water-assessment-service';
export const runtime='nodejs';export const dynamic='force-dynamic';export const maxDuration=60;
const headers={'Cache-Control':'no-store','X-Robots-Tag':'noindex'};
async function respond(body:unknown){let input;try{input=parseAssessmentQuery(body)}catch{return NextResponse.json({error:'ระบุพิกัด latitude/longitude หรือรหัส station อย่างใดอย่างหนึ่ง พร้อม purpose ที่รองรับ'},{status:400,headers})}
 try{const report='station' in input?await assessStation(input.station,input.purpose):await assessLocation(input);return NextResponse.json(report,{headers})}catch(e){const missing=e instanceof Error&&e.message.startsWith('ไม่พบสถานี');return NextResponse.json({error:missing?'ไม่พบสถานีในข้อมูลจริง':'ดึงข้อมูลต้นทางเพื่อประเมินไม่สำเร็จ ไม่สร้างผลทดแทน'},{status:missing?404:503,headers})}
}
export async function GET(request:Request){const query=new URL(request.url).searchParams;if(new Set(query.keys()).size!==Array.from(query.keys()).length)return NextResponse.json({error:'พารามิเตอร์ซ้ำ'},{status:400,headers});return respond(Object.fromEntries(query))}
export async function POST(request:Request){if(!request.headers.get('content-type')?.includes('application/json'))return NextResponse.json({error:'ต้องส่ง JSON'},{status:415,headers});try{const text=await request.text();if(Buffer.byteLength(text)>2048)return NextResponse.json({error:'คำขอใหญ่เกินกำหนด'},{status:413,headers});return respond(JSON.parse(text))}catch{return NextResponse.json({error:'JSON ไม่ถูกต้อง'},{status:400,headers})}}
