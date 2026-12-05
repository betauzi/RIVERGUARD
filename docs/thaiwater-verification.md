# ThaiWater — สถานะการตรวจสอบรุ่นไม่ใช้ฐานข้อมูล

ผลทดสอบเก่าของรุ่น PostgreSQL/PGlite และจำนวนสถานี ณ วันที่ 5 ธ.ค. 2026 เป็น **หลักฐานย้อนหลังของโค้ดคนละรุ่น** ไม่ใช่ผลยืนยันรุ่น no-DB นี้ และไม่ยืนยันว่า Vercel deploy โค้ดใหม่แล้ว

## เกณฑ์ตรวจรุ่นปัจจุบัน

1. `npm test`, `npx tsc --noEmit`, `npm run build` และ `git diff --check`
2. รัน Next production local โดยไม่ตั้ง `DATABASE_URL` และตั้ง `VERCEL=1` จำลอง environment flag แล้วตรวจ `/api/water-quality/latest`, `/api/water-level`, `/api/water-discharge`, `/api/data-status`, `/api/water-quality/history` — ห้ามตีความเป็นการทดสอบ Vercel จริง
3. Legacy quality ต้องได้ station/value/time จาก API จริงเมื่อเข้าถึงได้; current API ที่ไม่มี authorized key ต้องรายงาน unavailable ไม่สร้างข้อมูลระดับน้ำ/อัตราไหล/ประวัติ
4. ทดสอบหน้าเว็บบน mobile/desktop ว่ากดหมวด/สถานีได้ แสดงแหล่งอ้างอิงและลิงก์ผลแล็บ โดยไม่แสดงคำว่า “ปลอดภัย” จากโทรมาตร
5. ต้องตรวจ URL Vercel **หลังผู้ใช้ push/deploy** อีกครั้ง: build local หรือ status ของ deployment เก่าไม่ใช่การยืนยัน deployed release

## ผลที่ตรวจได้ในเครื่อง (6 ธ.ค. 2026)

- `npm test`: 115 ผ่านใน 30 ไฟล์; `npx tsc --noEmit`, `npm run build`, `git diff --check`: ผ่าน (Git แจ้งเตือน LF/CRLF แต่ไม่มี whitespace error)
- Next production local ไม่มี DB: `/api/water-quality` HTTP 200 แสดง ThaiWater legacy 82 สถานี ณ รอบทดสอบ; `/api/data-status` HTTP 200 ระบุ `database.configured=false`. เมื่อไม่มี authorized v2 key ระดับน้ำ/อัตราไหลไม่ถูกเติมข้อมูลปลอม
- `/api/research-lab` HTTP 200 จาก [AI-CARE JSON](https://ai-care.quickinclass.com/map/data/mike/pcd-kok-points.json): 15 สถานี KK, 1,094 รายการพารามิเตอร์, `lod` Mn 22 รายการ (ค่าตรวจพบเป็น null ไม่เดาขีดรายงาน); รายละเอียด [ai-care-source.md](ai-care-source.md)
- Browser local เปิดหน้าแรกและแท็บผลตรวจได้; ตัวกรอง AI-CARE KK02 แสดง 95 รายการจาก 1,094; ตารางแยกจาก Zenodo และแสดงลิงก์ต้นทาง
- ไม่ได้ตั้ง `VERCEL=1` ในรอบนี้, ไม่ได้ทดสอบ current v2 ด้วย key ที่ได้รับอนุญาต, และไม่ได้ push/deploy Vercel

## ข้อจำกัดของหลักฐาน

API legacy ให้เฉพาะคุณภาพน้ำและไม่รับรองว่าครอบคลุมทุกแห่ง; current v2 ต้องได้สิทธิ์คีย์ฝั่ง server และยืนยันข้อตกลงใช้งาน ไม่มีหลักฐาน API ผลตรวจสารพิษครบทุกพื้นที่ Zenodo เป็นผลตรวจทางแล็บเฉพาะสถานี/รอบ/ชนิดตัวอย่าง และไม่มีพิกัดยืนยันสำหรับผูกกับบ้านของผู้ใช้ คำว่าไม่มีข้อมูลหรือค่าปกติของ DO/pH ไม่ได้แปลว่าปลอดภัย
