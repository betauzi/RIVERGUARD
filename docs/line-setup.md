# LINE Messaging API + Gemini (server-side)

## เปิดใช้งานจริง

1. สร้าง LINE Official Account และ Messaging API channel ใน [LINE Developers Console](https://developers.line.biz/console/); เปิด **Use webhook**, ตั้ง URL เป็น `https://YOUR-DOMAIN/api/line/webhook` (ต้องเป็น HTTPS สาธารณะ) และปิด auto-response ใน Official Account Manager หากไม่ต้องการตอบซ้ำ.
2. คัดลอก **Channel secret** และออก **Channel access token** จาก channel เดียวกัน แล้วตั้ง environment variables ฝั่งเซิร์ฟเวอร์/แพลตฟอร์ม deploy เท่านั้น:

   ```text
   LINE_CHANNEL_SECRET=<channel secret>
   LINE_CHANNEL_ACCESS_TOKEN=<channel access token>
   GEMINI_API_KEY=<Google AI Studio API key, optional>
   GEMINI_MODEL=gemini-3.5-flash-lite
   ```

   `GEMINI_MODEL` ไม่ตั้งก็ใช้ `gemini-3.5-flash-lite` ซึ่งมีรายชื่อใน [official models](https://ai.google.dev/gemini-api/docs/models); ตรวจสถานะรุ่น/สิทธิ์บัญชี/ราคาอีกครั้งก่อนใช้งานจริง. ไม่ใส่คีย์ใน `NEXT_PUBLIC_*`, URL, repository หรือ LINE chat. Gemini เป็นทางเลือก: ไม่ใส่คีย์แล้วพิกัดแบบ `20.4,99.8 กินได้ไหม` ยังทำงาน.
3. Deploy Next.js โดยให้ Node.js runtime เรียกแหล่งข้อมูลของระบบประเมินน้ำได้ และตั้งค่า env ใน production. ใช้ปุ่ม **Verify** ใน LINE Console (LINE ส่ง `events: []` โดยไม่จำเป็นต้องมี access token หากตั้ง secret). จากนั้นเพิ่มบัญชีเป็นเพื่อนและส่งตำแหน่งหรือข้อความพิกัดคู่เพื่อทดสอบกับข้อมูลจริง. อย่าเผยแพร่ผลว่า “น้ำปลอดภัย” หากแหล่งข้อมูลไม่มีหลักฐาน.
4. ตรวจสอบข้อจำกัด timeout ของ hosting: เส้นทางนี้กำหนด `maxDuration=60` วินาที, Gemini จำกัด 2.5 วินาที, LINE reply จำกัด 4.5 วินาที; ระบบประเมินภายนอกต้องเสร็จภายในงบที่เหลือ. Cold start, upstream ช้า หรือ timeout อาจทำให้ LINE ตอบไม่ทัน. LINE reply token ใช้ได้ช่วงเวลาจำกัด; ไม่มีการ push หรือ background task. หาก reply ล้มเหลว endpoint คืน 502 เพื่อให้ตรวจ operational metrics (ห้าม log body/token/พิกัดละเอียด).

## พฤติกรรมและความเป็นส่วนตัว

- ตรวจ HMAC-SHA256 บน **raw request bytes** ด้วย `x-line-signature` ก่อน JSON parsing, Gemini หรือ data fetch. Secret หายไปคืน 503; event ที่ต้องตอบแต่ token หายคืน 503; body เกิน 64 KiB คืน 413, malformed คืน 400. เฉพาะ message event ที่มี reply token/id ถูกตอบ. [LINE signature docs](https://developers.line.biz/en/docs/messaging-api/verify-webhook-signature/), [reply endpoint](https://developers.line.biz/en/reference/messaging-api/#send-reply-message).
- ข้อความคู่พิกัดในรูป `latitude,longitude` ถูกแยกด้วยโค้ดก่อน; ข้อความที่ไม่มีพิกัดจะขอให้ส่ง location ด้วย quick reply. location message เดี่ยวถูกประเมินแบบ **general**; ไม่มีการจำ location หรือโยงข้อความข้าม event — หากต้องการวัตถุประสงค์ให้ส่งพิกัดและคำถามพร้อมกันในข้อความเดียว.
- Gemini รับข้อความเฉพาะฝั่งเซิร์ฟเวอร์เพื่อแยกพิกัดที่ผู้ใช้ **พิมพ์ไว้อย่างชัดเจน** และจัดหมวดวัตถุประสงค์เท่านั้น; ไม่ geocode/เดาสถานที่, ไม่ fetch URL ผู้ใช้. พิกัดที่โมเดลส่งกลับถูกตรวจซ้ำเทียบเลขคู่ที่อยู่ในข้อความเดิม; ข้อความคำตอบที่ AI แต่งขึ้นไม่ถูกส่งให้ผู้ใช้หรือใช้ตัดสินความปลอดภัย. [Gemini generateContent API](https://ai.google.dev/api/generate-content), [structured output](https://ai.google.dev/gemini-api/docs/structured-output). คีย์อยู่ใน header `x-goog-api-key`, ไม่อยู่ใน query string.
- ข้อความผู้ใช้ถูกส่งไปยัง Google เมื่อกำหนด Gemini key; พิกัดถูกส่งไปยังบริการประเมินของแอป. แจ้ง privacy notice และตรวจนโยบาย retention ของผู้ให้บริการก่อนเปิดใช้งาน. โค้ดนี้ไม่บันทึกข้อความ/พิกัด/คีย์ลง log หรือฐานข้อมูล.
- กัน LINE redelivery ซ้ำแบบ best-effort ภายในหน่วยความจำ instance เดียว ~10 นาที **ไม่ใช่ durable dedupe**; cold start, scale-out, หรือรีสตาร์ตอาจประเมินและตอบซ้ำ. ระบบไม่เก็บ history และไม่สามารถแก้ปัญหาด้วยการอ่าน location ก่อนหน้า. ถ้าต้องการ exactly-once ใช้ external durable store ในอนาคต.

ทดสอบเฉพาะ integration นี้: `npx vitest run src/lib/line-bot.test.ts src/lib/gemini-intent.test.ts` (mock fetch ไม่ใช้คีย์จริง). ยังต้องทดสอบ LINE/Gemini และแหล่งข้อมูลประเมินแบบ end-to-end เมื่อได้รับ credentials จริง.
