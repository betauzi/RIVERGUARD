'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import './water-assessment.css';

type Purpose = 'general' | 'drinking' | 'contact' | 'irrigation' | 'aquaculture';
type Scope = 'location' | 'station';
type Comparison = { station: string; parameter: string; raw: string; unit: string; samplingPeriod: string; status: 'exceeds' | 'within' | 'indeterminate' | 'not_applicable'; threshold?: number; referenceName?: string; referenceUrl?: string; reason: string };
type Report = {
  version: 1; scope: Scope; purpose: string;
  status: 'insufficient_data' | 'exceedance' | 'within_screened_parameters';
  summary: string; generatedAt: string; limitations?: string[];
  sources?: { name: string; url: string }[];
  stations?: { id: string; name: string; source: string; distanceKm?: number; observedAt: string; samplingPeriod?: string; values?: { parameter: string; raw: string; unit: string; level?: string; observedAt?: string }[] }[];
  comparisons?: Comparison[];
  uses?: { purpose: string; label: string; status: 'insufficient_data'; reason: string }[];
  policy?: Record<string, unknown>;
};

const purposes: { value: Purpose; label: string }[] = [
  { value: 'general', label: 'ดูภาพรวมข้อมูล' }, { value: 'drinking', label: 'ดื่ม / ประกอบอาหาร' },
  { value: 'contact', label: 'สัมผัสน้ำ / เล่นน้ำ' }, { value: 'irrigation', label: 'เกษตร / ชลประทาน' },
  { value: 'aquaculture', label: 'เพาะเลี้ยงสัตว์น้ำ' },
];
const statusText: Record<Report['status'], string> = {
  insufficient_data: 'ข้อมูลไม่เพียงพอสำหรับการตัดสินใจ',
  exceedance: 'พบค่าที่เกินเกณฑ์อ้างอิงในตัวอย่างที่ตรวจ',
  within_screened_parameters: 'ค่าที่คัดกรองบางรายการไม่เกินเกณฑ์ในตัวอย่างย้อนหลัง',
};
const comparisonText: Record<Comparison['status'], string> = {
  exceeds: 'เกินเกณฑ์อ้างอิง', within: 'ไม่เกินเกณฑ์ที่เทียบ',
  indeterminate: 'ยังสรุปไม่ได้', not_applicable: 'ไม่สามารถเทียบเกณฑ์นี้',
};
function dateLabel(input: unknown): string {
  if (typeof input !== 'string' || !input.trim()) return 'ไม่ระบุวันเวลา';
  if (/^\d{4}-\d{2}-\d{2}$/.test(input)) return input; // Date-only: do not invent a time zone.
  const date = new Date(input);
  return Number.isNaN(date.getTime()) ? input : new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok' }).format(date);
}
function safeHttps(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  try {
    const url = new URL(input);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
function sourceLink(name: string, url: string, key: string) {
  const href = safeHttps(url);
  return href ? <a key={key} href={href} target="_blank" rel="noopener noreferrer">{name}</a> : <span key={key}>{name}</span>;
}
function policyNotes(policy: Record<string, unknown> | undefined): string[] {
  if (!policy || typeof policy !== 'object') return [];
  const notes: string[] = [];
  function visit(value: unknown, key: string, depth: number) {
    if (depth > 3 || value == null) return;
    if (typeof value === 'object') {
      for (const [child, nested] of Object.entries(value)) visit(nested, child, depth + 1);
    } else if (/provisional|incomplete|coverage|threshold|limitation|partial|applicability/i.test(key)) {
      if (typeof value === 'string' && value.trim()) notes.push(`${key}: ${value}`);
      else if (value === true) notes.push(`${key}: ใช่`);
    }
  }
  visit(policy, 'policy', 0);
  if (policy.referenceVerification === 'secondary_compilation') notes.unshift('เกณฑ์อ้างอิงมาจากชุดรวบรวมแหล่งรอง ยังไม่ได้ยืนยันกับเอกสารมาตรฐานต้นฉบับ และครอบคลุมเฉพาะบางพารามิเตอร์');
  if (policy.legalCurrentness === 'not_certified') notes.push('ตรวจเอกสารอ้างอิงแล้ว แต่ยังไม่รับรองความครบของกฎหมายแก้ไขล่าสุดหรือประเภทของแหล่งน้ำนี้ จึงเป็นเพียงการคัดกรอง');
  if (policy.useCertification === false) notes.push('ไม่มีการรับรองความปลอดภัยของน้ำสำหรับการใช้งาน');
  return notes;
}

export default function WaterAssessment() {
  const [scope, setScope] = useState<Scope>('location');
  const [purpose, setPurpose] = useState<Purpose>('general');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [station, setStation] = useState('');
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [geoBusy, setGeoBusy] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const requestId = useRef(0);
  const geoId = useRef(0);
  useEffect(() => () => { requestId.current++; geoId.current++; controller.current?.abort(); }, []);

  function invalidate() {
    requestId.current++;
    geoId.current++;
    controller.current?.abort();
    controller.current = null;
    setReport(null);
    setError('');
    setBusy(false);
    setGeoBusy(false);
  }
  function locate() {
    invalidate();
    if (!navigator.geolocation) { setError('เบราว์เซอร์นี้ไม่รองรับการระบุตำแหน่ง กรุณากรอกพิกัดเอง'); return; }
    const id = ++geoId.current;
    setGeoBusy(true);
    navigator.geolocation.getCurrentPosition(
      position => {
        if (id !== geoId.current) return;
        setLatitude(String(position.coords.latitude));
        setLongitude(String(position.coords.longitude));
        setGeoBusy(false);
      },
      () => { if (id === geoId.current) { setGeoBusy(false); setError('ไม่สามารถรับพิกัดได้ กรุณากรอกเองหรืออนุญาตตำแหน่งในเบราว์เซอร์'); } },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 0 },
    );
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    invalidate();
    const params = new URLSearchParams({ purpose });
    if (scope === 'location') {
      const lat = Number(latitude.trim()), lon = Number(longitude.trim());
      if (!latitude.trim() || !longitude.trim() || !Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
        setError('กรุณากรอกละติจูด −90 ถึง 90 และลองจิจูด −180 ถึง 180 ให้ครบ'); return;
      }
      params.set('latitude', String(lat)); params.set('longitude', String(lon));
    } else {
      const id = station.trim().toUpperCase();
      if (!/^[A-Z0-9_-]{2,30}$/.test(id)) { setError('กรุณากรอกรหัสสถานีที่ตรวจสอบได้ เช่น KK01 (ตัวอักษรอังกฤษหรือตัวเลข)'); return; }
      params.set('station', id);
    }
    const id = ++requestId.current;
    const aborter = new AbortController();
    controller.current = aborter;
    const timer = window.setTimeout(() => aborter.abort(), 45000);
    setBusy(true);
    try {
      const response = await fetch('/api/assessment', { method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.fromEntries(params)), signal: aborter.signal, cache: 'no-store' });
      const data: unknown = await response.json();
      if (id !== requestId.current) return;
      if (!response.ok) {
        const problem = data && typeof data === 'object' ? data as { error?: unknown; detail?: unknown } : {};
        throw new Error(typeof problem.detail === 'string' ? problem.detail : typeof problem.error === 'string' ? problem.error : `HTTP ${response.status}`);
      }
      if (!data || typeof data !== 'object' || (data as Report).version !== 1 || !['insufficient_data', 'exceedance', 'within_screened_parameters'].includes((data as Report).status) || typeof (data as Report).summary !== 'string') throw new Error('รูปแบบรายงานไม่ถูกต้อง');
      setReport(data as Report);
    } catch (cause) {
      if (id !== requestId.current) return;
      setError(aborter.signal.aborted ? 'คำขอหมดเวลา กรุณาลองใหม่' : cause instanceof Error ? cause.message : 'ดึงข้อมูลไม่สำเร็จ');
    } finally {
      window.clearTimeout(timer);
      if (id === requestId.current) { setBusy(false); controller.current = null; }
    }
  }
  const notes = policyNotes(report?.policy);
  const comparisons = Array.isArray(report?.comparisons) ? report.comparisons : [];
  const stations = Array.isArray(report?.stations) ? report.stations : [];
  const sources = Array.isArray(report?.sources) ? report.sources : [];
  const uses = Array.isArray(report?.uses) ? report.uses : [];
  const limitations = Array.isArray(report?.limitations) ? report.limitations : [];
  return <section className="wa" aria-labelledby="wa-title">
    <div className="wa-heading"><span className="wa-kicker">WATER ASSESSMENT · SOURCE-BASED</span><h2 id="wa-title">ประเมินข้อมูลคุณภาพน้ำ</h2><p>ค้นผลตรวจและเทียบเกณฑ์ที่มีอ้างอิง ไม่ใช่ผลตรวจน้ำ ณ จุดที่คุณอยู่หรือคำรับรองการใช้น้ำ</p></div>
    <div className="wa-warning" role="note"><strong>ไม่ใช่ใบรับรองว่าน้ำดื่มได้หรือปลอดภัย</strong><span>ข้อมูลตัวอย่างย้อนหลังและเกณฑ์บางรายการไม่ครอบคลุมสารทั้งหมดหรือการใช้น้ำจริง โปรดตรวจน้ำที่จุดใช้งานก่อนตัดสินใจ</span></div>
    <form className="wa-form" onSubmit={submit}>
      <label className="wa-field">ต้องการใช้ข้อมูลเพื่ออะไร<select value={purpose} onChange={e => { invalidate(); setPurpose(e.target.value as Purpose); }}>{purposes.map(item => <option value={item.value} key={item.value}>{item.label}</option>)}</select></label>
      <fieldset className="wa-modes"><legend>วิธีค้นหา</legend><label><input type="radio" name="assessment-scope" checked={scope === 'location'} onChange={() => { invalidate(); setScope('location'); }} /> พิกัดที่ระบุ</label><label><input type="radio" name="assessment-scope" checked={scope === 'station'} onChange={() => { invalidate(); setScope('station'); }} /> รหัสสถานีแล็บ</label></fieldset>
      {scope === 'location' ? <div className="wa-coordinates"><div className="wa-coordinate-fields"><label className="wa-field">ละติจูด<input type="text" inputMode="decimal" autoComplete="off" placeholder="เช่น 20.274" value={latitude} onChange={e => { invalidate(); setLatitude(e.target.value); }} /></label><label className="wa-field">ลองจิจูด<input type="text" inputMode="decimal" autoComplete="off" placeholder="เช่น 99.870" value={longitude} onChange={e => { invalidate(); setLongitude(e.target.value); }} /></label></div><button type="button" className="wa-secondary" onClick={locate} disabled={geoBusy}>{geoBusy ? 'กำลังขอพิกัด…' : 'ใช้ตำแหน่งจากเบราว์เซอร์'}</button><p className="wa-help">ขอสิทธิ์ตำแหน่งเมื่อกดปุ่มนี้เท่านั้น พิกัดจะส่งไปยัง API เพื่อค้นข้อมูลหลังคุณกด “ค้นและประเมิน” · สถานีใกล้เคียงวัดระยะเส้นตรง ไม่ยืนยันว่าเป็นแหล่งน้ำเดียวกัน</p></div> : <div><label className="wa-field">รหัสสถานีแล็บที่ตรวจสอบได้<input type="text" autoComplete="off" placeholder="เช่น KK01" value={station} onChange={e => { invalidate(); setStation(e.target.value); }} /></label><p className="wa-help">ค้นด้วยรหัสสถานีผลแล็บที่ยืนยันได้ ไม่ใช่การระบุตำแหน่งของคุณ · ไม่มีการเดาพิกัดสถานีแล็บจาก Zenodo</p></div>}
      <button className="wa-primary" type="submit" disabled={busy || geoBusy}>{busy ? 'กำลังดึงรายงาน…' : 'ค้นและประเมิน'}</button>
      {error && <p className="wa-error" role="alert">{error}</p>}
    </form>
    {busy && <p className="wa-loading" role="status">กำลังตรวจสอบผลตรวจและข้อจำกัดของข้อมูล…</p>}
    {report && !busy && <article className="wa-report" aria-label="รายงานประเมินข้อมูลน้ำ">
      <div className="wa-report-head"><span className="wa-kicker">รายงานจากข้อมูลที่มี · {report.scope === 'station' ? 'รหัสสถานี' : 'พิกัด'}</span><h3>{statusText[report.status] || 'ข้อมูลยังไม่พอสำหรับสรุป'}</h3><p>{report.summary}</p><small>สร้างรายงาน {dateLabel(report.generatedAt)}</small></div>
      <div className="wa-warning" role="note"><strong>ไม่ใช่การรับรองน้ำดื่มหรือความปลอดภัยในการใช้</strong><span>{report.status === 'within_screened_parameters' ? 'เฉพาะค่าที่คัดกรองในตัวอย่างย้อนหลังเท่านั้นที่ไม่เกินเกณฑ์ที่เทียบ การใช้น้ำโดยรวมยังไม่ทราบ' : 'ห้ามอนุมานความปลอดภัยของการใช้น้ำจากข้อมูลที่ยังไม่ครบ'} {report.scope === 'location' ? 'สถานีใกล้เคียงเป็นระยะเส้นตรง อาจไม่ใช่แหล่งน้ำเดียวกัน' : 'รหัสสถานีไม่ได้ยืนยันตำแหน่งของผู้ค้นหา'}</span></div>
      {(notes.length > 0 || limitations.length > 0) && <section className="wa-report-section" aria-label="ข้อจำกัดและความไม่สมบูรณ์"><h4>ข้อจำกัด / เกณฑ์ที่ยังไม่ครบ</h4><ul>{notes.map((note, i) => <li key={`policy-${i}`}>{note}</li>)}{limitations.map((note, i) => <li key={`limit-${i}`}>{note}</li>)}</ul></section>}
      <section className="wa-report-section"><h4>ผลเปรียบเทียบจากตัวอย่างที่มี</h4>{comparisons.length ? <div className="wa-table-scroll" tabIndex={0} role="region" aria-label="ตารางผลเปรียบเทียบ เลื่อนแนวนอนได้"><table><thead><tr><th scope="col">สถานี / ช่วงเก็บ</th><th scope="col">พารามิเตอร์</th><th scope="col">ผลตรวจ</th><th scope="col">ผลเทียบ</th><th scope="col">เกณฑ์ / เหตุผล</th></tr></thead><tbody>{comparisons.map((row, i) => <tr key={`${row.station}-${row.parameter}-${i}`}><td>{row.station}<small>{row.samplingPeriod || 'ไม่ระบุช่วงเก็บ'}</small></td><td>{row.parameter}</td><td>{row.raw} {row.unit}</td><td><span className={`wa-result wa-result-${row.status}`}>{comparisonText[row.status] || 'ยังสรุปไม่ได้'}</span></td><td>{typeof row.threshold === 'number' ? `เกณฑ์ ${row.threshold} ${row.unit} · ` : ''}{row.reason}{row.referenceName && <small>อ้างอิง: {row.referenceUrl ? sourceLink(row.referenceName, row.referenceUrl, `reference-${i}`) : row.referenceName}</small>}</td></tr>)}</tbody></table></div> : <p className="wa-empty">ไม่มีผลที่เทียบเกณฑ์ได้ในรายงานนี้ ไม่ได้หมายความว่าน้ำปลอดภัย</p>}</section>
      {!!stations.length && <section className="wa-report-section"><h4>{report.scope === 'station' ? 'ข้อมูลสถานีแล็บ' : 'สถานีที่พบใกล้พิกัด (ระยะเส้นตรง)'}</h4><div className="wa-station-grid">{stations.map((item, i) => <div className="wa-station" key={`${item.id}-${i}`}><strong>{item.name || item.id} · {item.id}</strong><span>{item.source}{typeof item.distanceKm === 'number' && Number.isFinite(item.distanceKm) ? ` · ${item.distanceKm.toLocaleString('th-TH')} กม. เส้นตรง` : ''}</span><small>{report.scope==='station'?'ช่วงเก็บตัวอย่าง':'เวลาข้อมูลสถานี'} {item.samplingPeriod||dateLabel(item.observedAt)}</small>{Array.isArray(item.values) && item.values.length > 0 && <ul>{item.values.map((value, j) => <li key={j}>{value.parameter}: {value.raw} {value.unit}{value.level ? ` · ${value.level}` : ''}{value.observedAt ? ` · ${dateLabel(value.observedAt)}` : ''}</li>)}</ul>}</div>)}</div></section>}
      {!!uses.length && <section className="wa-report-section"><h4>ข้อสรุปตามการใช้งาน</h4><ul>{uses.map((item, i) => <li key={`${item.purpose}-${i}`}><strong>{item.label || item.purpose}: ข้อมูลไม่เพียงพอ</strong> — {item.reason}</li>)}</ul></section>}
      {!!sources.length && <section className="wa-report-section"><h4>แหล่งข้อมูล</h4><ul>{sources.map((item, i) => <li key={`${item.name}-${i}`}>{sourceLink(item.name, item.url, `source-${i}`)}</li>)}</ul></section>}
    </article>}
    <aside className="wa-line" aria-label="การใช้งานผ่าน LINE"><strong>LINE bot · รอผู้ดูแลเชื่อมช่องทาง</strong><p>ส่งตำแหน่งหรือพิมพ์ พิกัด + คำถาม ใน LINE เมื่อผู้ดูแลเชื่อมช่องทางแล้ว</p><small>ขณะนี้ยังไม่มีลิงก์เพิ่มเพื่อนหรือช่องทางที่ยืนยันแล้ว</small></aside>
  </section>;
}
