import { createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { createLineWebhookHandler, extractCoordinates } from './line-bot';

const secret = 'test-secret';
const sign = (body: string) => createHmac('sha256', secret).update(body, 'utf8').digest('base64');
const event = (message: unknown = { type: 'text', id: 'm1', text: '20.4,99.8 กินได้ไหม' }, extra = {}) => ({ type: 'message', webhookEventId: 'evt-1', replyToken: 'reply-1', message, ...extra });
function setup(options: { token?: string; gemini?: (text: string) => Promise<{ latitude?: number | null; longitude?: number | null; purpose: 'drinking' | 'contact' | 'irrigation' | 'aquaculture' | 'general' } | null> } = {}) {
  const assess = vi.fn(async () => ({ status: 'test' }));
  const format = vi.fn(() => 'ผลประเมินจากข้อมูลจริง');
  const fetcher = vi.fn(async () => new Response('', { status: 200 }));
  const handler = createLineWebhookHandler({ secret, accessToken: options.token ?? 'test-token', assess, format, fetcher, interpret: options.gemini });
  const request = (body: string, signature = sign(body)) => new Request('https://example.test/api/line/webhook', { method: 'POST', headers: { 'x-line-signature': signature }, body });
  return { handler, request, assess, format, fetcher };
}

describe('LINE webhook', () => {
  it('rejects tampered payload before parsing or any network', async () => {
    const t = setup(); const body = JSON.stringify({ events: [event()] });
    const response = await t.handler(t.request(body + ' ', sign(body)));
    expect(response.status).toBe(401); expect(t.assess).not.toHaveBeenCalled(); expect(t.fetcher).not.toHaveBeenCalled();
  });
  it('rejects missing secret and missing token for events, but accepts empty verify events without token', async () => {
    const t = setup(); const body = JSON.stringify({ events: [event()] });
    expect((await createLineWebhookHandler({ secret: '', accessToken: 'x', assess: t.assess, format: t.format, fetcher: t.fetcher })(t.request(body))).status).toBe(503);
    expect((await createLineWebhookHandler({ secret, accessToken: '', assess: t.assess, format: t.format, fetcher: t.fetcher })(t.request(body))).status).toBe(503);
    const empty = JSON.stringify({ events: [] });
    expect((await createLineWebhookHandler({ secret, accessToken: '', assess: t.assess, format: t.format, fetcher: t.fetcher })(t.request(empty))).status).toBe(200);
  });
  it('rejects malformed, oversized and invalid location events', async () => {
    const t = setup();
    expect((await t.handler(t.request('{'))).status).toBe(400);
    expect((await t.handler(t.request(' '.repeat(65537)))).status).toBe(413);
    const response = await t.handler(t.request(JSON.stringify({ events: [event({ type: 'location', id: 'm2', latitude: 200, longitude: 99 })] })));
    expect(response.status).toBe(200); expect(t.assess).not.toHaveBeenCalled();
  });
  it('assesses explicit text coordinates and sends deterministic LINE reply', async () => {
    const t = setup(); const response = await t.handler(t.request(JSON.stringify({ events: [event()] })));
    expect(response.status).toBe(200);
    expect(t.assess).toHaveBeenCalledWith({ latitude: 20.4, longitude: 99.8, purpose: 'drinking' });
    const [, init] = t.fetcher.mock.calls[0] as unknown as [string, RequestInit];
    const payload = JSON.parse(init.body as string);
    expect(payload.messages[0].text).toBe('ผลประเมินจากข้อมูลจริง');
    expect(payload.replyToken).toBe('reply-1');
  });
  it('uses general purpose for location and asks to resend location with purpose together', async () => {
    const t = setup();
    await t.handler(t.request(JSON.stringify({ events: [event({ type: 'location', id: 'm3', latitude: 20.4, longitude: 99.8 })] })));
    expect(t.assess).toHaveBeenCalledWith({ latitude: 20.4, longitude: 99.8, purpose: 'general' });
    const [, init] = t.fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string).messages[0].text).toContain('ส่งพิกัดพร้อมวัตถุประสงค์');
  });
  it('requests location for text with no coordinates; ignores Gemini invented coordinates', async () => {
    const t = setup({ gemini: async () => ({ latitude: 20.4, longitude: 99.8, purpose: 'drinking' }) });
    await t.handler(t.request(JSON.stringify({ events: [event({ type: 'text', id: 'm4', text: 'น้ำกินได้ไหม' })] })));
    expect(t.assess).not.toHaveBeenCalled();
    const [, init] = t.fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string).messages[0].quickReply.items[0].action.type).toBe('location');
  });
  it('uses Gemini only for explicitly written non-comma coordinate pair and purpose', async () => {
    const t = setup({ gemini: async () => ({ latitude: 20.4, longitude: 99.8, purpose: 'contact' }) });
    const body = JSON.stringify({ events: [event({ type: 'text', id: 'm5', text: 'latitude 20.4 longitude 99.8 เล่นน้ำได้ไหม' })] });
    expect((await t.handler(t.request(body))).status).toBe(200);
    expect(t.assess).toHaveBeenCalledWith({ latitude: 20.4, longitude: 99.8, purpose: 'contact' });
  });
  it('keeps explicit coordinates usable when Gemini fails and never uses generated prose', async () => {
    const t = setup({ gemini: async () => { throw new Error('offline'); } });
    const body = JSON.stringify({ events: [event({ type: 'text', id: 'm6', text: '20.4,99.8 สภาพน้ำเป็นไง' })] });
    expect((await t.handler(t.request(body))).status).toBe(200);
    expect(t.assess).toHaveBeenCalledWith({ latitude: 20.4, longitude: 99.8, purpose: 'general' });
  });
  it('ignores malformed reply tokens and message ids', async () => {
    const t = setup();
    const body = JSON.stringify({ events: [event({ type: 'text', id: 'bad id', text: '20.4,99.8' }), event({ type: 'text', id: 'good', text: '20.4,99.8' }, { replyToken: 'invalid token' })] });
    expect((await t.handler(t.request(body))).status).toBe(400);
    expect(t.assess).not.toHaveBeenCalled(); expect(t.fetcher).not.toHaveBeenCalled();
  });
  it('ignores redeliveries and non-message events', async () => {
    const t = setup(); const body = JSON.stringify({ events: [event()] });
    expect((await t.handler(t.request(body))).status).toBe(200);
    expect((await t.handler(t.request(body))).status).toBe(200);
    expect(t.assess).toHaveBeenCalledTimes(1); expect(t.fetcher).toHaveBeenCalledTimes(1);
    await t.handler(t.request(JSON.stringify({ events: [{ type: 'follow', replyToken: 'reply2', webhookEventId: 'evt2' }] })));
    expect(t.fetcher).toHaveBeenCalledTimes(1);
  });
  it('does not acknowledge failed reply as successful processing', async () => {
    const t = setup(); t.fetcher.mockResolvedValueOnce(new Response('', { status: 429 }));
    expect((await t.handler(t.request(JSON.stringify({ events: [event({ type: 'text', id: 'fail1', text: '20.4,99.8' }, { webhookEventId: 'fail-event' })] })))).status).toBe(502);
  });
});

describe('coordinate parser', () => {
  it('rejects invalid ranges and accepts explicitly typed pair', () => {
    expect(extractCoordinates('20.4,99.8 กินได้ไหม')).toEqual({ latitude: 20.4, longitude: 99.8 });
    expect(extractCoordinates('200,99.8')).toBeNull();
    expect(extractCoordinates('https://example.com/20.4,99.8')).toBeNull();
  });
});
