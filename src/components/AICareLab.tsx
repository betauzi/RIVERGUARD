'use client';
import {useEffect,useMemo,useState} from 'react';
import {filterAICareRows,type AICareLabRow} from './ai-care-lab-helpers';
const SOURCE='https://ai-care.quickinclass.com/map/data/mike/pcd-kok-points.json';
type Row=AICareLabRow&{matrix:string;sourceValue:number;detectionLimit:number|null;isCensored:boolean};
type Dataset={rows:Row[];stations:{id:string;riverKm:number|null;observationCount:number}[];source:string;note:string;provenance:string;sourceUrl:string;retrievedAt:string};
const names:Record<string,string>={Arsenic:'สารหนู',Lead:'ตะกั่ว',Manganese:'แมงกานีส',Turbidity:'ความขุ่น'};
export default function AICareLab(){
 const [data,setData]=useState<Dataset|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(false),[station,setStation]=useState(''),[parameter,setParameter]=useState('');
 async function load(signal?:AbortSignal){setLoading(true);setError('');try{const r=await fetch('/api/research-lab',{cache:'no-store',signal});const payload=await r.json();if(!r.ok||!Array.isArray(payload.rows))throw Error(payload.error||`HTTP ${r.status}`);if(!signal?.aborted)setData(payload);}catch(e){if(!signal?.aborted)setError(e instanceof Error?e.message:'อ่านข้อมูลไม่ได้');}finally{if(!signal?.aborted)setLoading(false)}}
 useEffect(()=>{const controller=new AbortController();void load(controller.signal);return()=>controller.abort()},[]);
 const filtered=useMemo(()=>filterAICareRows(data?.rows||[],{station,parameter}),[data,station,parameter]);
 return <section aria-label="ผลตรวจที่ AI-CARE เรียบเรียงจาก คพ." className="ai-care-lab">
 <div className="section-title"><h2>ผลตรวจแม่น้ำกก · AI-CARE / คพ.</h2><button className="link-button" type="button" disabled={loading} onClick={()=>void load()}>{loading?'กำลังตรวจ…':'ตรวจข้อมูลใหม่'}</button></div>
 <div className="notice" role="note"><p>นี่คือ <b>ข้อมูลผลตรวจที่ AI-CARE เรียบเรียงและระบุที่มาว่าเป็น คพ.</b> ไม่ใช่ค่าโลหะหนักเรียลไทม์จากแบบจำลอง MIKE+ หรือผลตรวจที่ RIVERGUARD ยืนยันเทียบรายงานต้นฉบับครบทุกแถว; มีเฉพาะสถานี KK ที่เผยแพร่ ระยะตามลำน้ำไม่ใช่พิกัดบ้าน/ตำบล และห้ามใช้ตัดสินว่าน้ำปลอดภัย</p></div>
 {error&&<p role="alert" className="error-box">ดึง AI-CARE ไม่สำเร็จ: {error}{data?' · แสดงข้อมูลเดิมในหน้านี้เท่านั้น ไม่ใช่ค่าล่าสุด':''}</p>}
 {loading&&!data&&<p role="status">กำลังอ่านข้อมูลจาก AI-CARE…</p>}
 {data&&<><div className="filters"><label>สถานี<select value={station} onChange={e=>setStation(e.target.value)}><option value="">ทุกสถานีที่เผยแพร่</option>{data.stations.map(s=><option value={s.id} key={s.id}>{s.id} · กม. {s.riverKm??'ไม่ระบุ'}</option>)}</select></label><label>รายการตรวจ<select value={parameter} onChange={e=>setParameter(e.target.value)}><option value="">ทุกรายการ</option>{Object.entries(names).map(([key,value])=><option key={key} value={key}>{value}</option>)}</select></label></div>
 <p className="footnote">{filtered.length.toLocaleString('th-TH')} รายการในตัวกรอง · {data.stations.length} สถานีตาม JSON · วันเก็บตัวอย่างแต่ละรายการ ไม่ใช่วันเปิดเว็บ · เซิร์ฟเวอร์ตอบคำขอ {new Date(data.retrievedAt).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'})} (ต้นทางอาจถูกแคชสูงสุด 5 นาที)</p>
 <div className="daily-table-wrap"><table><caption>ผลตรวจ AI-CARE ที่อ้าง คพ. (แยกจากชุด Zenodo และค่าประมาณแบบจำลอง)</caption><thead><tr><th scope="col">สถานี</th><th scope="col">วันเก็บ / รอบ</th><th scope="col">พารามิเตอร์</th><th scope="col">ค่าที่รายงาน</th></tr></thead><tbody>{filtered.slice(0,150).map((r,i)=><tr key={`${r.station}-${r.date}-${r.round}-${r.parameter}-${i}`}><td>{r.station}</td><td>{r.date} · {r.round}</td><td>{names[r.parameter]||r.parameter}</td><td>{r.rawValue} {r.unit}{r.isCensored?' · ต่ำกว่าขีดรายงาน ไม่ใช่ศูนย์':''}</td></tr>)}</tbody></table></div>
 {filtered.length>150&&<p className="footnote">แสดง 150 รายการแรก โปรดกรองสถานีหรือพารามิเตอร์เพื่อดูรายการอื่น</p>}
 <p className="footnote">{data.note} · ค่าที่ต่ำกว่าขีดรายงานเก็บ numericValue=null ไม่ใช้เป็นค่าตรวจพบ</p><p className="footnote"><a href={SOURCE} target="_blank" rel="noopener noreferrer">เปิด JSON ต้นทาง AI-CARE</a> · <a href="https://ai-care.quickinclass.com/open-data.php" target="_blank" rel="noopener noreferrer">ขอใช้ข้อมูลต้นฉบับ/ชุดเต็มจาก AI-CARE</a></p></>}
 </section>;
}
