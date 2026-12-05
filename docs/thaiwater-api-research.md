# ThaiWater API — ผลตรวจสอบภาคสนาม

ตรวจสอบเว็บไซต์และ frontend asset ของ ThaiWater วันที่ 5 ธ.ค. 2026; ตัวเลขเป็น snapshot ไม่ใช่สัญญาความพร้อมใช้งาน. หลักฐาน request/response ตัวอย่างอยู่ใน [`artifacts/thaiwater-research.json`](../artifacts/thaiwater-research.json).

## API เว็บไซต์ปัจจุบัน

Base: `https://twa-api-public.thaiwater.net` เว็บใช้ header `x-api-key: [REDACTED]` สำหรับ guest และ Bearer สำหรับ session ที่ลงชื่อเข้าใช้; พบจาก [frontend JS](https://www.thaiwater.net/_next/static/chunks/6858f72c1b4c8feb.js). อย่านำ guest key ไปฝังใน client หรือเผยแพร่; ขอข้อตกลงสิทธิ์ใช้ข้อมูลจากเจ้าของก่อน production.

| ประเภท | Map (GET) | List (GET) | History graph (GET) | totalItems ใน snapshot |
|---|---|---|---|---:|
| ระดับน้ำ | `/v2/waterlevel` | `/v2/waterlevel/list` | `/data/platform/v1/public/tele_waterlevel/graph` | 860 |
| ระดับน้ำ/อัตราไหล | `/v2/waterlevel-discharge` | `/v2/waterlevel-discharge/list` | `/data/platform/v1/public/tele_waterlevel/graph` | 363 |
| คุณภาพน้ำ | `/v2/waterquality` | `/v2/waterquality/list` | `/data/platform/v1/public/waterquality/graph` | 84 |

ทุก endpoint ในตารางคืน HTTP 200 ในตัวอย่าง. List ใช้ `pagination[page]=1&pagination[pageSize]=2`; `meta.pagination` คืน page, pageSize, totalPages, totalItems (ตามลำดับ 430, 182, 42 หน้า). แผนที่เป็น `data` keyed ตามรหัสจังหวัด → `FeatureCollection.features`; list เป็น `data[]`. `id` ของแถวข้อมูลไม่เท่ากับ `station.id` เสมอ: ตัวอย่างระดับน้ำ record `3184` แต่ station `5894`; ประวัติต้องใช้ station ID. ฟิลด์ list รวม `waterlevelDatetime`, `waterlevelMsl`, `waterlevelDischarge`, `measureAt`, `measureDo`, `measurePh`, `measureTemp`, `measureSalinity`, ตำแหน่ง/จังหวัด/หน่วยงาน โดยอาจเป็น null.

### กราฟประวัติที่ได้ข้อมูลจริง

- ระดับน้ำ: [GET `stationId=5894&startDate=2026-12-03 00:00&endDate=2026-12-05 23:59&limit=-1`](https://twa-api-public.thaiwater.net/data/platform/v1/public/tele_waterlevel/graph?stationId=5894&startDate=2026-12-03+00%3A00&endDate=2026-12-05+23%3A59&limit=-1) → 200, `data[0].data[0] = {"datetime":"2026-12-03T01:00:00+07:00","value":2.3000001907348633,"valueOut":null,"discharge":null}`.
- อัตราไหล: [GET endpoint เดียวกัน โดยเพิ่ม `timezone=7&interval=hourly&sort=datetime`](https://twa-api-public.thaiwater.net/data/platform/v1/public/tele_waterlevel/graph?stationId=5894&startDate=2026-12-03+00%3A00&endDate=2026-12-05+23%3A59&limit=-1&timezone=7&interval=hourly&sort=datetime) → 200, ตัวอย่าง `value=2.3000001907348633`, `discharge=null`. จึงห้ามตีความว่าทุกสถานีมีอัตราไหล.
- คุณภาพน้ำ: [GET `stationId=10163&measurementName=salinity` พร้อมช่วงเวลาและ `limit=-1`](https://twa-api-public.thaiwater.net/data/platform/v1/public/waterquality/graph?stationId=10163&startDate=2026-12-03+00%3A00&endDate=2026-12-05+23%3A59&limit=-1&measurementName=salinity) → 200, `data[0]={"datetime":"2026-12-03T00:00:00+07:00","value":3.59}`. Frontend รองรับชื่อพารามิเตอร์ pH/DO ด้วย แต่ยังไม่ทดสอบ response แยก.

ทดลองใช้ `stationId=3184` แทน `5894` ในกราฟระดับน้ำ และ `88` แทน `10163` ในกราฟคุณภาพน้ำ ได้ 200 แต่ข้อมูลว่าง. `/v2/{type}/{id}/detail` กับ ID ตัวอย่างคืน 200 แต่ `data:null`; อย่าถือเป็นแหล่ง detail ที่พิสูจน์ว่าใช้ได้ทุกสถานี.

## มาตรฐานและขอบเขต

[มาตรฐาน API น้ำท่า `/Runoff`](https://standard.thaiwater.net/docs/การจัดทำมาตรฐานน้ำ-ระยะ/การเชื่อมโยงข้อมูล-การแ/การแลกเปลี่ยนข้อมูล-online-ผ่/api-สำหรับอ่านข้อมูลน้ำท่/) เป็นสเปกการแลกเปลี่ยนของผู้ให้บริการ **ไม่ใช่ endpoint เว็บไซต์ปัจจุบัน**: GET ใช้ `interval`, `latest`; ถ้า `latest=false` ต้อง `startDatetime`, `endDatetime` แบบ inclusive; filter เช่น `provinceCode`, `stationCode`. Base `api.my.go.th` ในเอกสารเป็นตัวอย่าง มิใช่ host จริง.

[มาตรฐานหน่วยระดับน้ำ](https://standard.thaiwater.net/docs/การจัดทำมาตรฐานน้ำ-ระยะ/ข้อมูลอ้างอิง-ข้อมูลอ้า/การวัดระดับน้ำ/) ใช้เมตรเทียบระดับทะเลปานกลาง (ม.รทก./M(MSL)); ตัวอย่าง `/Runoff` ระบุ Discharge เป็น CMS (ม³/วินาที), pH ไม่มีหน่วย. API frontend ไม่แนบ unit metadata ในกราฟตัวอย่าง; ยืนยันความหมายแต่ละ field กับผู้ให้บริการก่อนแปลงหน่วย. [มาตรฐาน interval](https://standard.thaiwater.net/docs/การจัดทำมาตรฐานน้ำ-ระยะ/การเชื่อมโยงข้อมูล-การแ/การแลกเปลี่ยนข้อมูล-online-ผ่/การใช้ค่า-interval-ในการระบุควา/) ระบุระดับน้ำและอัตราไหลรายชั่วโมง `C-60`, รายวัน `P-Daily`; timestamp กราฟตัวอย่างมีช่องว่างได้และแต่ละสถานีอาจส่งไม่เท่ากัน. `updatedDate` ของรายการเป็นเวลาสร้าง snapshot มิใช่ SLA refresh.

CORS ของ GET ที่ตรวจเป็น `Access-Control-Allow-Origin: *`; response ไม่พบ header `X-RateLimit-*`/`Retry-After` ในตัวอย่าง **ไม่อาจสรุปว่าไม่มี quota**. ไม่ยืนยันเพดานย้อนหลังของ `limit=-1`, coverage ครบจังหวัด/สถานีย้อนหลัง, สิทธิ์ reuse หรือ access ระดับ production. จำนวนในตารางเป็นจำนวนรายการ snapshot มิใช่จำนวนสถานีไม่ซ้ำ. Legacy endpoint `https://api-v3.thaiwater.net/api/v1/thaiwater30/provinces/waterquality?data_limit=200` เป็นคนละ schema และไม่ควรแทนสัญญา `/v2`.
