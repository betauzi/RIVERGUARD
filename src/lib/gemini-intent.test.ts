import { describe, expect, it, vi } from 'vitest';
import { interpretGemini } from './gemini-intent';

const reply = (value: unknown) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(value) }] } }] }), { status: 200 });
describe('Gemini intent extraction', () => {
  it('sends bounded schema-based request with key in header, never URL, and parses purpose', async () => {
    const fetcher = vi.fn(async () => reply({ latitude: 20.4, longitude: 99.8, purpose: 'drinking' }));
    const intent = await interpretGemini('20.4,99.8 ดื่มไหม', { apiKey: 'secret-key', fetcher });
    expect(intent).toEqual({ latitude: 20.4, longitude: 99.8, purpose: 'drinking' });
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).not.toContain('secret-key'); expect(init.headers).toMatchObject({ 'x-goog-api-key': 'secret-key' });
    expect(JSON.parse(init.body as string).generationConfig.responseMimeType).toBe('application/json');
  });
  it('rejects hallucinated coordinates and invalid enum or extra text', async () => {
    const fetcher = vi.fn(async () => reply({ latitude: 20.4, longitude: 99.8, purpose: 'drinking' }));
    expect(await interpretGemini('น้ำกินได้ไหม', { apiKey: 'key', fetcher })).toBeNull();
    fetcher.mockResolvedValueOnce(reply({ latitude: null, longitude: null, purpose: 'safe' }));
    expect(await interpretGemini('น้ำกินได้ไหม', { apiKey: 'key', fetcher })).toBeNull();
  });
  it('accepts labeled latitude longitude only when present verbatim', async () => {
    const fetcher = vi.fn(async () => reply({ latitude: 20.4, longitude: 99.8, purpose: 'contact' }));
    expect(await interpretGemini('latitude 20.4 longitude 99.8 เล่นน้ำ', { apiKey: 'key', fetcher })).toEqual({ latitude: 20.4, longitude: 99.8, purpose: 'contact' });
  });
  it('returns null on absent key, network failure or non-OK response', async () => {
    const fetcher = vi.fn(async (): Promise<Response> => { throw new Error('offline'); });
    expect(await interpretGemini('hello', { fetcher })).toBeNull(); expect(fetcher).not.toHaveBeenCalled();
    expect(await interpretGemini('hello', { apiKey: 'key', fetcher })).toBeNull();
    fetcher.mockImplementationOnce(async () => new Response('', { status: 429 }));
    expect(await interpretGemini('hello', { apiKey: 'key', fetcher })).toBeNull();
  });
});
