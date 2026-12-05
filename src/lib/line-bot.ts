import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { interpretGemini, hasExplicitCoordinateEvidence, type Intent } from './gemini-intent';

// Keep this module server-only: channel credentials and assessment data must never reach the browser.
type Purpose = Intent['purpose'];
type Coordinates = { latitude: number; longitude: number };
const MAX_BODY_BYTES = 65536;
const MAX_MESSAGE_CHARS = 1000;
const MAX_REPLY_CHARS = 4900;
const DEDUPE_MS = 10 * 60 * 1000;
const coordinate = z.number().finite();
const id = z.string().min(1).max(256).regex(/^[A-Za-z0-9_-]+$/);
const messageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('location'), id, latitude: coordinate, longitude: coordinate }),
  z.object({ type: z.literal('text'), id, text: z.string().max(5000) }),
]);
const eventSchema = z.object({ type: z.string(), webhookEventId: id.optional(), replyToken: id.optional(), message: z.unknown().optional() });
const webhookSchema = z.object({ events: z.array(eventSchema).max(100) });

function validCoordinates(value: Coordinates): boolean {
  return Number.isFinite(value.latitude) && Number.isFinite(value.longitude) && Math.abs(value.latitude) <= 90 && Math.abs(value.longitude) <= 180;
}

/** Only paired, explicitly written numeric coordinates; never infer coordinates from a place name or URL. */
export function extractCoordinates(text: string): Coordinates | null {
  if (/https?:\/\/|www\./i.test(text)) return null;
  const match = /(?:^|[^\d.])(-?\d{1,2}(?:\.\d{1,8})?)\s*[,，]\s*(-?\d{1,3}(?:\.\d{1,8})?)(?=$|[^\d.])/u.exec(text);
  if (!match) return null;
  const result = { latitude: Number(match[1]), longitude: Number(match[2]) };
  return validCoordinates(result) ? result : null;
}

function explicitPurpose(text: string): Purpose | null {
  if (/ดื่ม|กิน|บริโภค|drink|potab/i.test(text)) return 'drinking';
  if (/สัมผัส|อาบ|ว่าย|เล่นน้ำ|contact|swim|bath/i.test(text)) return 'contact';
  if (/เกษตร|รดน้ำ|เพาะปลูก|ชลประทาน|irrigat|crop/i.test(text)) return 'irrigation';
  if (/เลี้ยงปลา|ประมง|เพาะเลี้ยงสัตว์น้ำ|aquaculture|fish/i.test(text)) return 'aquaculture';
  return null;
}

export type LineBotDependencies = {
  secret: string | undefined;
  accessToken: string | undefined;
  assess: (input: Coordinates & { purpose: Purpose }) => Promise<unknown>;
  format: (report: any) => string;
  fetcher?: typeof fetch;
  interpret?: (text: string) => Promise<Intent | null>;
};

const response = (status: number) => new Response(null, { status });
async function readBounded(request: Request): Promise<Uint8Array | null> {
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_BODY_BYTES) { await reader.cancel(); return null; }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const buffer = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { buffer.set(chunk, offset); offset += chunk.byteLength; }
  return buffer;
}

function signatureValid(bytes: Uint8Array, supplied: string | null, secret: string): boolean {
  if (!supplied || !/^[A-Za-z0-9+/]{43}=$/.test(supplied)) return false;
  const expected = createHmac('sha256', secret).update(bytes).digest();
  const received = Buffer.from(supplied, 'base64');
  return received.length === expected.length && timingSafeEqual(expected, received);
}

function quickReplyMessage() {
  return { type: 'text', text: 'กรุณาส่งตำแหน่งผ่านปุ่มด้านล่าง หรือพิมพ์พิกัดคู่ เช่น 20.4,99.8 กินได้ไหม (หากส่งตำแหน่งอย่างเดียวจะประเมินแบบทั่วไป)', quickReply: { items: [{ type: 'action', action: { type: 'location', label: 'ส่งตำแหน่ง' } }] } };
}

export function createLineWebhookHandler(deps: LineBotDependencies) {
  const fetcher = deps.fetcher ?? fetch;
  const seen = new Map<string, number>();
  const pending = new Set<string>();
  return async (request: Request): Promise<Response> => {
    if (!deps.secret) return response(503);
    let bytes: Uint8Array | null;
    try { bytes = await readBounded(request); } catch { return response(400); }
    if (!bytes) return response(413);
    if (!signatureValid(bytes, request.headers.get('x-line-signature'), deps.secret)) return response(401);
    let payload: z.infer<typeof webhookSchema>;
    try {
      const parsed = webhookSchema.safeParse(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)));
      if (!parsed.success) return response(400);
      payload = parsed.data;
    } catch { return response(400); }
    if (payload.events.length === 0) return response(200); // LINE console webhook verification
    if (!deps.accessToken) return response(503);

    for (const event of payload.events) {
      if (event.type !== 'message' || !event.replyToken || !event.message) continue;
      const parsed = messageSchema.safeParse(event.message);
      if (!parsed.success) continue;
      const message = parsed.data;
      const key = event.webhookEventId ?? message.id;
      const now = Date.now();
      for (const [k, until] of seen) if (until <= now) seen.delete(k);
      if (seen.has(key) || pending.has(key)) continue;
      pending.add(key);
      try {
        let reply: { type: string; text: string; quickReply?: ReturnType<typeof quickReplyMessage>['quickReply'] };
        let coords: Coordinates | null = null;
        let purpose: Purpose = 'general';
        if (message.type === 'location') {
          coords = { latitude: message.latitude, longitude: message.longitude };
          if (!validCoordinates(coords)) continue;
        } else {
          const text = message.text.slice(0, MAX_MESSAGE_CHARS);
          coords = extractCoordinates(text);
          purpose = explicitPurpose(text) ?? 'general';
          if (deps.interpret && (coords === null || purpose === 'general')) {
            try {
              const intent = await deps.interpret(text);
              if (coords === null && intent?.latitude != null && intent.longitude != null &&
                  validCoordinates({ latitude: intent.latitude, longitude: intent.longitude }) &&
                  hasExplicitCoordinateEvidence(text, intent.latitude, intent.longitude)) {
                coords = { latitude: intent.latitude, longitude: intent.longitude };
              }
              if (purpose === 'general' && intent?.purpose && ['drinking', 'contact', 'irrigation', 'aquaculture', 'general'].includes(intent.purpose)) purpose = intent.purpose;
            } catch { /* deterministic fallback */ }
          }
        }
        if (coords) {
          try {
            const report = await deps.assess({ ...coords, purpose });
            const formatted = deps.format(report);
            reply = { type: 'text', text: (message.type === 'location' ? 'ส่งพิกัดพร้อมวัตถุประสงค์ในข้อความเดียวกันหากต้องการประเมินเฉพาะการใช้ (เช่น 20.4,99.8 กินได้ไหม)\n\n' : '') + (typeof formatted === 'string' ? formatted.slice(0, MAX_REPLY_CHARS - 180) : 'ไม่สามารถแสดงผลประเมินได้') };
          } catch {
            reply = { type: 'text', text: 'ขณะนี้ไม่สามารถดึงข้อมูลเพื่อประเมินได้ กรุณาลองอีกครั้งภายหลัง (ยังไม่สามารถยืนยันว่าน้ำปลอดภัย)' };
          }
        } else reply = quickReplyMessage();
        if (reply.text.length > MAX_REPLY_CHARS) reply.text = reply.text.slice(0, MAX_REPLY_CHARS);
        const result = await fetcher('https://api.line.me/v2/bot/message/reply', {
          method: 'POST', headers: { Authorization: `Bearer ${deps.accessToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ replyToken: event.replyToken, messages: [reply] }), signal: AbortSignal.timeout(4500),
        });
        if (!result.ok) return response(502);
        seen.set(key, Date.now() + DEDUPE_MS);
      } catch { return response(502); } finally { pending.delete(key); }
    }
    return response(200);
  };
}

/** Production wiring: credentials are read at request time, never embedded in client bundles. */
export function productionIntent(text: string): Promise<Intent | null> {
  return interpretGemini(text, { apiKey: process.env.GEMINI_API_KEY, model: process.env.GEMINI_MODEL });
}
