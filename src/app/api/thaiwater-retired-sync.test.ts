import {describe, expect, it} from 'vitest';
import {GET as retiredCronSync} from './cron/thaiwater/route';
import {POST as retiredAdminSync} from './admin/sync/thaiwater/route';

describe('retired ThaiWater database sync routes', () => {
  it.each([
    ['scheduled GET', retiredCronSync],
    ['manual POST', retiredAdminSync],
  ])('%s returns 410 and does not cache the response', async (_name, handler) => {
    const response = await handler();
    expect(response.status).toBe(410);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect((await response.json()).error).toMatch(/database sync has been retired/i);
  });
});
