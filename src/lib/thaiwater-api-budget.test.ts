import {afterEach,expect,it,vi} from 'vitest';
vi.mock('server-only',()=>({}));
import {acquireThaiwaterBudget,ThaiwaterBudgetError} from './thaiwater-api-budget';
afterEach(()=>vi.unstubAllEnvs());
it('bounds concurrent credentialed requests per process without database configuration',async()=>{
 vi.stubEnv('DATABASE_URL','');vi.stubEnv('THAIWATER_SINGLE_INSTANCE','');vi.stubEnv('THAIWATER_UPSTREAM_HOURLY_BUDGET','2');
 const hour=Date.parse('2031-01-01T10:00:00Z');
 const results=await Promise.allSettled(Array.from({length:5},()=>acquireThaiwaterBudget(hour)));
 expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(2);
 expect(results.filter(r=>r.status==='rejected'&&(r.reason as ThaiwaterBudgetError).status===429)).toHaveLength(3);
 await acquireThaiwaterBudget(hour+3600000);
});
it('does not permit invalid configuration to raise the conservative default cap',async()=>{
 vi.stubEnv('THAIWATER_UPSTREAM_HOURLY_BUDGET','Infinity');const hour=Date.parse('2032-01-01T10:00:00Z');
 for(let i=0;i<30;i++)await acquireThaiwaterBudget(hour);
 await expect(acquireThaiwaterBudget(hour)).rejects.toMatchObject({status:429});
});
