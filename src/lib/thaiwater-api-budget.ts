import 'server-only';
import {Pool} from 'pg';

/** This is an application safeguard, not a provider-guaranteed quota. */
export class ThaiwaterBudgetError extends Error {
  constructor(public readonly status:429|503) {
    super(status===429?'ThaiWater upstream request budget exhausted; try again next hour':'ThaiWater shared request budget storage unavailable');
    this.name='ThaiwaterBudgetError';
  }
}
const budgetSql=`INSERT INTO public.thaiwater_api_budget (id,window_start,request_count)
 VALUES (1,date_trunc('hour',now()),1)
 ON CONFLICT (id) DO UPDATE SET
 window_start=EXCLUDED.window_start,
 request_count=CASE WHEN thaiwater_api_budget.window_start=EXCLUDED.window_start THEN thaiwater_api_budget.request_count+1 ELSE 1 END
 WHERE thaiwater_api_budget.window_start<>EXCLUDED.window_start OR thaiwater_api_budget.request_count<$1
 RETURNING request_count`;
let pool:Pool|undefined;
let poolConnection:string|undefined;
let localWindow=-1,localCount=0;
function limit(){const value=Number(process.env.THAIWATER_UPSTREAM_HOURLY_BUDGET);return Number.isSafeInteger(value)&&value>=1&&value<=300?value:30;}
export async function acquireThaiwaterBudget(now=Date.now()):Promise<void>{
 const connection=process.env.DATABASE_URL;
 if(connection){
  try{
   if(!pool||poolConnection!==connection){if(pool)await pool.end();pool=new Pool({connectionString:connection,max:1,connectionTimeoutMillis:3000,statement_timeout:3000,query_timeout:4000,idleTimeoutMillis:10000});poolConnection=connection;pool.on('error',()=>{});}
   const result=await pool.query(budgetSql,[limit()]);
   if(!result.rows.length)throw new ThaiwaterBudgetError(429);
   return;
  }catch(e){if(e instanceof ThaiwaterBudgetError)throw e;throw new ThaiwaterBudgetError(503);}
 }
 if(process.env.THAIWATER_SINGLE_INSTANCE!=='true'||process.env.VERCEL!==undefined)throw new ThaiwaterBudgetError(503);
 const hour=Math.floor(now/3600000);
 if(localWindow!==hour){localWindow=hour;localCount=0;}
 if(localCount>=limit())throw new ThaiwaterBudgetError(429);
 localCount++;
}
