import type {WaterAnalysis,WaterFreshness,WaterObservation,WaterSnapshot} from './thaiwater-types';
export function waterFreshness(observedAt:string|null,options:{now?:number;upstreamOk:boolean;fromCache?:boolean;freshnessMinutes?:number;providerFrequencyVerified?:boolean;historical?:boolean}):WaterFreshness{
 if(options.historical)return 'HISTORICAL';if(!options.upstreamOk)return 'OFFLINE';
 const age=(options.now??Date.now())-Date.parse(observedAt||'');
 if(!Number.isFinite(age)||age < -5*60000)return 'UNKNOWN';
 if(age>(options.freshnessMinutes??180)*60000)return 'DELAYED';
 return options.providerFrequencyVerified&&!options.fromCache?'LIVE':'UNKNOWN';
}
export function analyzeObservation(o:WaterObservation):WaterAnalysis{
 const base:WaterAnalysis={stationId:o.stationId,parameter:o.parameter,value:o.value,unit:o.unit,observedAt:o.observedAt,level:'Insufficient Data',reason:'Insufficient standard data · ยังไม่ยืนยันประเภทแหล่งน้ำและเกณฑ์ที่ใช้กับสถานีนี้ ไม่ใช่ข้อสรุปว่าผ่านหรือดื่มได้',reference:null,threshold:null,sourceUrl:null};
 if(o.qualityFlag==='unverified_future_timestamp')return {...base,level:'Monitoring',reason:'เวลาที่ต้นทางระบุอยู่ในอนาคตเกิน 5 นาที ต้องตรวจนาฬิกา/timezone ของแหล่งข้อมูล ไม่ถือเป็นข้อมูลล่าสุดที่ยืนยันเวลาได้',reference:'RIVERGUARD timestamp validation (not an environmental threshold)',threshold:'เวลาวัดไม่ควรเกินเวลาดึง + 5 นาที'};
 if(o.qualityFlag==='possible_sensor_anomaly')return {...base,level:'Monitoring',reason:'ค่าผิดช่วงทางกายภาพที่คาดได้ อาจเป็นความผิดปกติของเซนเซอร์/หน่วย/การส่งข้อมูล ต้องตรวจซ้ำ ไม่ยืนยันการปนเปื้อน',reference:'การตรวจความสมเหตุสมผลของข้อมูล ไม่ใช่มาตรฐานสิ่งแวดล้อม',threshold:o.parameter==='ph'?'pH 0–14 (screening only)':'ค่าต้องไม่ติดลบ (ตรวจหน่วยและเซนเซอร์)'};
 return base;
}
function median(a:number[]){const b=[...a].sort((x,y)=>x-y);const m=Math.floor(b.length/2);return b.length%2?b[m]:(b[m-1]+b[m])/2;}
export function detectHistoricalChange(current:WaterObservation,history:WaterObservation[]):WaterAnalysis|null{
 const earlier=[...new Map(history.filter(o=>o.stationId===current.stationId&&o.parameter===current.parameter&&o.unit===current.unit&&o.qualityFlag===null&&Date.parse(o.observedAt)<Date.parse(current.observedAt)&&Number.isFinite(o.value)).map(o=>[o.observedAt,o])).values()].sort((a,b)=>a.observedAt.localeCompare(b.observedAt)).slice(-100);
 if(earlier.length<8||current.qualityFlag!==null||Date.parse(earlier.at(-1)!.observedAt)-Date.parse(earlier[0].observedAt)<3600000)return null;
 const mid=median(earlier.map(o=>o.value));const mad=median(earlier.map(o=>Math.abs(o.value-mid)));
 // Zero MAD cannot establish a reliable scale. No arbitrary substitute threshold.
 if(mad===0||Math.abs(current.value-mid)<=6*1.4826*mad)return null;
 return {...analyzeObservation(current),level:'Monitoring',reason:`พบการเปลี่ยนแปลงเชิงสถิติจาก ${earlier.length} ค่าก่อนหน้า ต้องตรวจเซนเซอร์และสภาพแวดล้อมซ้ำ ไม่ยืนยันการปนเปื้อน`,reference:'RIVERGUARD robust historical-change heuristic (not a PCD standard)',threshold:`|x − median| > 6 × 1.4826 × MAD; median=${mid}; MAD=${mad}`};
}
export function waterMetrics(snapshot:WaterSnapshot,analysis:WaterAnalysis[],freshnessMinutes:number){
 const counts={online:0,delayed:0,offline:0,unknown:0};
 for(const s of snapshot.stations){const f=waterFreshness(s.lastObservedAt,{upstreamOk:snapshot.upstreamStatus==='ok',fromCache:snapshot.fromCache,freshnessMinutes,providerFrequencyVerified:false});if(f==='LIVE')counts.online++;else if(f==='DELAYED')counts.delayed++;else if(f==='OFFLINE')counts.offline++;else counts.unknown++;}
 return {total:snapshot.stations.length,...counts,abnormal:new Set(analysis.filter(a=>['Monitoring','Warning','Critical'].includes(a.level)).map(a=>a.stationId)).size,latestObservedAt:snapshot.observations.filter(o=>Date.parse(o.observedAt)<=Date.now()+5*60000).map(o=>o.observedAt).sort().at(-1)||null};
}
