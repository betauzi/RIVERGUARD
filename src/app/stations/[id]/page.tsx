import Link from 'next/link';
import {notFound} from 'next/navigation';
import {parseWaterStationId} from '@/lib/thaiwater-station-id';

const SOURCE='https://www.thaiwater.net/en/map/basic/water-quality';
export default async function StationPage({params}:{params:Promise<{id:string}>}){
 const id=parseWaterStationId((await params).id);
 if(!id)notFound();
 return <main><section className="page"><Link href="/">← RIVERGUARD · กลับหน้าหลัก</Link><h1>สถานี ThaiWater</h1><p>RIVERGUARD ไม่ดึงรายละเอียดสถานีผ่าน API เดิมแล้ว โปรดเปิดแผนที่ต้นทางและค้นหาสถานีด้วยรหัสที่แสดงด้านล่าง เพื่อดูค่าล่าสุด สี เกณฑ์ และเวลาโดยตรง</p><p><b>รหัสเดิมใน RIVERGUARD:</b> {id}</p><p><a href={SOURCE} target="_blank" rel="noopener noreferrer">เปิดแผนที่คุณภาพน้ำ ThaiWater ↗</a></p><p>รหัสภายในนี้อาจไม่ตรงกับรหัสสถานีบนหน้า ThaiWater; อย่าสรุปว่าเป็นจุดเดียวกันโดยไม่เทียบรายละเอียดต้นทาง</p></section></main>;
}
