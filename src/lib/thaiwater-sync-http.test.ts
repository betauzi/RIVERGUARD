import {it,expect,vi,afterEach} from 'vitest';vi.mock('server-only',()=>({}));vi.mock('./thaiwater-sync',()=>({runScheduledWaterSync:vi.fn(async()=>({status:'ok'}))}));
import {waterSyncResponse} from './thaiwater-sync-http';
afterEach(()=>vi.unstubAllEnvs());
it('refuses missing and invalid credentials before sync',async()=>{vi.stubEnv('CRON_SECRET','');expect((await waterSyncResponse(new Request('http://local'))).status).toBe(503);vi.stubEnv('CRON_SECRET','test-only-32-character-cron-token');expect((await waterSyncResponse(new Request('http://local'))).status).toBe(401)});
it('accepts exact server-side bearer credentials',async()=>{vi.stubEnv('CRON_SECRET','test-only-32-character-cron-token');expect((await waterSyncResponse(new Request('http://local',{headers:{authorization:'Bearer test-only-32-character-cron-token'}}))).status).toBe(200)});
