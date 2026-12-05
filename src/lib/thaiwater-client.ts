import 'server-only';
import {acquireThaiwaterBudget,ThaiwaterBudgetError} from './thaiwater-api-budget';
import {normalizeThaiwater,type ThaiwaterCategory,type ThaiwaterVersion} from './thaiwater-normalize';
import type {WaterSnapshot} from './thaiwater-types';
export const THAIWATER_LEGACY_QUALITY='https://api-v3.thaiwater.net/api/v1/thaiwater30/provinces/waterquality?data_limit=200';
export const THAIWATER_CURRENT_BASE='https://twa-api-public.thaiwater.net';
export function integrationPolicy(){const number=(s:string|undefined,d:number,min:number,max:number)=>s&&Number.isFinite(Number(s))?Math.max(min,Math.min(max,Number(s))):d;return {freshnessMinutes:number(process.env.THAIWATER_FRESHNESS_MINUTES,180,15,10080),pollingMinutes:number(process.env.THAIWATER_CACHE_MINUTES,30,15,1440),providerFrequencyVerified:false};}
export class ThaiwaterRequestError extends Error{constructor(public status:number){super(`ThaiWater HTTP ${status}`);}}
export async function fetchThaiwaterJson(url:string,headers:Record<string,string>={},fetcher:typeof fetch=fetch,sleep:(ms:number)=>Promise<void>=ms=>new Promise(resolve=>setTimeout(resolve,ms))):Promise<unknown>{
 const credentialed=Object.keys(headers).some(key=>key.toLowerCase()==='x-api-key');
 if(credentialed&&new URL(url).origin!==THAIWATER_CURRENT_BASE)throw Error('ThaiWater credentialed origin not allowed');
 for(let attempt=0;attempt<3;attempt++){
  try{if(credentialed)await acquireThaiwaterBudget();const r=await fetcher(url,{headers:{Accept:'application/json','Accept-Language':'th',...headers},cache:'no-store',signal:AbortSignal.timeout(12000)});
   if(!r.ok){if((r.status===429||r.status>=500)&&attempt<2){const retryAfter=r.headers.get('retry-after');const wait=retryAfter&&/^\d+$/.test(retryAfter)?Number(retryAfter)*1000:750*2**attempt;if(wait>5000)throw new ThaiwaterRequestError(r.status);await sleep(wait);continue;}throw new ThaiwaterRequestError(r.status);}
   try{return await r.json();}catch{throw Error('ThaiWater invalid JSON');}
  }catch(e){if(e instanceof ThaiwaterBudgetError||e instanceof ThaiwaterRequestError||e instanceof Error&&e.message==='ThaiWater invalid JSON')throw e;if(attempt===2)throw Error('ThaiWater network timeout or unavailable');await sleep(750*2**attempt);}
 }
 throw Error('ThaiWater unavailable');
}
export function safeThaiwaterError(error:unknown){return error instanceof ThaiwaterRequestError?error.message:error instanceof Error&&/^(Unexpected ThaiWater|ThaiWater |Unverified legacy|THAIWATER_API_KEY)/.test(error.message)?error.message:'ThaiWater unavailable';}
export function configuredVersion():ThaiwaterVersion{return process.env.THAIWATER_API_VERSION==='v2'?'v2':'v3';}
export function createThaiwaterClient(load:()=>Promise<unknown>,now:()=>number=Date.now,version:ThaiwaterVersion='v3',category:ThaiwaterCategory='quality'){
 let snapshot:WaterSnapshot|undefined;let expires=0;let pending:Promise<WaterSnapshot>|undefined;
 return {async latest():Promise<WaterSnapshot>{
  if(snapshot&&now()<expires)return {...snapshot,fromCache:true};if(pending)return pending;
  pending=(async()=>{const checkedAt=new Date(now()).toISOString();try{const raw=await load();const normalized=normalizeThaiwater(raw,version,category,checkedAt);snapshot={...normalized,checkedAt,lastSuccessAt:checkedAt,upstreamStatus:'ok',error:null,fromCache:false};expires=now()+integrationPolicy().pollingMinutes*60000;}catch(e){snapshot={stations:snapshot?.stations||[],observations:snapshot?.observations||[],lastSuccessAt:snapshot?.lastSuccessAt||null,checkedAt,upstreamStatus:'failed',error:safeThaiwaterError(e),fromCache:false};expires=now()+5*60000;console.warn('[ThaiWater]',category,snapshot.error);}return snapshot;})().finally(()=>{pending=undefined});return pending;
 }};
}
const clients=new Map<string,ReturnType<typeof createThaiwaterClient>>();
export function getThaiwaterSnapshot(category:ThaiwaterCategory='quality'){
 const version=configuredVersion();const key=`${version}:${category}`;
 if(version==='v2'&&!process.env.THAIWATER_API_KEY)return Promise.resolve({stations:[],observations:[],checkedAt:new Date().toISOString(),lastSuccessAt:null,upstreamStatus:'failed' as const,error:'THAIWATER_API_KEY required for current ThaiWater API',fromCache:false});
 if(!clients.has(key))clients.set(key,createThaiwaterClient(async()=>{
  if(version==='v3'){if(category!=='quality')throw Error('Unverified legacy category; configure current API access');return fetchThaiwaterJson(THAIWATER_LEGACY_QUALITY);}
  const apiKey=process.env.THAIWATER_API_KEY;if(!apiKey)throw Error('THAIWATER_API_KEY required for current ThaiWater API');
  const endpoint={quality:'/v2/waterquality',level:'/v2/waterlevel',discharge:'/v2/waterlevel-discharge'}[category];
  return fetchThaiwaterJson(THAIWATER_CURRENT_BASE+endpoint,{'x-api-key':apiKey});
 },Date.now,version,category));
 return clients.get(key)!.latest();
}
