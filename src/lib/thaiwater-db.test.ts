import {afterEach, describe, expect, it, vi} from 'vitest';

vi.mock('server-only', () => ({}));
const lockState = vi.hoisted(() => ({held:false, queries:[] as string[], releases:0}));
vi.mock('pg', () => ({Pool: class {
  on() {}
  async end() {}
  async connect() { return {
    query: async (sql:string) => {
      lockState.queries.push(sql);
      if (sql.includes('pg_try_advisory_lock')) {
        const acquired = !lockState.held;
        lockState.held = true;
        return {rows:[{acquired}]};
      }
      if (sql.includes('pg_advisory_unlock')) {
        lockState.held = false;
        return {rows:[{unlocked:true}]};
      }
      throw new Error('unexpected query');
    },
    release: () => { lockState.releases++; },
  }; }
}}));
afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

describe('ThaiWater database configuration', () => {
  it('reports absent configuration and explicitly rejects persistence', async () => {
    vi.stubEnv('DATABASE_URL', '');
    const db = await import('./thaiwater-db');
    expect(db.databaseConfigured()).toBe(false);
    await expect(db.readWaterDatabaseSnapshot()).rejects.toThrow('DATABASE_URL');
  });
});
describe('ThaiWater sync advisory lock', () => {
  it('skips the callback on contention and releases the dedicated client', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://embedded-lock-test');
    lockState.held = false; lockState.queries = []; lockState.releases = 0;
    const {withWaterSyncLock} = await import('./thaiwater-db');
    const callback = vi.fn(async () => 'synced');
    await expect(withWaterSyncLock(async () => {
      expect(await withWaterSyncLock(callback)).toEqual({acquired:false});
      return 'outer';
    })).resolves.toEqual({acquired:true,value:'outer'});
    expect(callback).not.toHaveBeenCalled();
    expect(lockState.queries.filter(q => q.includes('pg_try_advisory_lock'))).toHaveLength(2);
    expect(lockState.queries.filter(q => q.includes('pg_advisory_unlock'))).toHaveLength(1);
    expect(lockState.releases).toBe(2);
  });
  it('unlocks and releases the client even when the callback rejects', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://embedded-lock-test');
    lockState.held = false; lockState.queries = []; lockState.releases = 0;
    const {withWaterSyncLock} = await import('./thaiwater-db');
    await expect(withWaterSyncLock(async () => { throw new Error('upstream failure'); })).rejects.toThrow('upstream failure');
    expect(lockState.held).toBe(false);
    expect(lockState.queries.filter(q => q.includes('pg_advisory_unlock'))).toHaveLength(1);
    expect(lockState.releases).toBe(1);
  });
});
