import {parseObservedAt} from './thaiwater-normalize';
import {PARAMETER_INFO,type WaterObservation,type WaterParameter} from './thaiwater-types';
export function normalizeThaiwaterHistory(payload:unknown,stationId:string,parameter:WaterParameter,receivedAt:string):{observations:WaterObservation[];gaps:string[]}{
 const root=payload as {data?:any[]};if(!Array.isArray(root?.data))throw Error('Unexpected ThaiWater history schema');
 const rows:Record<string,unknown>[]=parameter==='water_level'||parameter==='discharge'?root.data.flatMap(s=>{if(!Array.isArray(s?.data))throw Error('Unexpected ThaiWater hydrology graph schema');return s.data;}):root.data;
 const observations=new Map<string,WaterObservation>();const gaps=new Set<string>();
 for(const row of rows){const observedAt=parseObservedAt(row?.datetime);if(!observedAt)continue;const value=parameter==='discharge'?row.discharge:row.value;if(typeof value!=='number'||!Number.isFinite(value)){gaps.add(observedAt);continue;}
 const qualityFlag=(parameter==='ph'&&(value<0||value>14))||(['do','ec','turbidity','salinity','tds','discharge'].includes(parameter)&&value<0)?'possible_sensor_anomaly':null;
 observations.set(observedAt,{stationId,parameter,value,unit:PARAMETER_INFO[parameter].unit,observedAt,receivedAt,source:'ThaiWater',qualityFlag});}
 return {observations:[...observations.values()].sort((a,b)=>a.observedAt.localeCompare(b.observedAt)),gaps:[...gaps].filter(t=>!observations.has(t)).sort()};
}
