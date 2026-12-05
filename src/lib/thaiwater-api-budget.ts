import 'server-only';
/** Application safeguard per Node process, NOT a shared/provider-guaranteed quota. Multiple instances each have their own allowance. */
export class ThaiwaterBudgetError extends Error {
 constructor(public readonly status:429|503) {
  super(status===429?'ThaiWater upstream request budget exhausted; try again next hour':'ThaiWater request budget unavailable');
  this.name='ThaiwaterBudgetError';
 }
}
let localWindow=-1,localCount=0;
function limit(){const value=Number(process.env.THAIWATER_UPSTREAM_HOURLY_BUDGET);return Number.isSafeInteger(value)&&value>=1&&value<=300?value:30;}
export async function acquireThaiwaterBudget(now=Date.now()):Promise<void>{
 const hour=Math.floor(now/3600000);
 if(hour!==localWindow){localWindow=hour;localCount=0;}
 if(localCount>=limit())throw new ThaiwaterBudgetError(429);
 localCount++;
}
