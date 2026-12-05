import type {WaterObservation,WaterParameter,WaterSnapshot,WaterStation} from './thaiwater-types';
import {PARAMETER_INFO} from './thaiwater-types';
export type ThaiwaterCategory='quality'|'level'|'discharge';
export type ThaiwaterVersion='v2'|'v3';
type RecordData=Record<string,any>;
const finite=(v:unknown):number|null=>typeof v==='number'&&Number.isFinite(v)?v:null;
const text=(v:unknown):string=>typeof v==='string'?v.trim():'';
export function parseObservedAt(value:unknown):string|null{
 if(typeof value!=='string')return null;
 const m=value.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})?$/);
 if(!m)return null;
 const [,y,mo,day,h,mi,sec]=m;
 if(+mo<1||+mo>12||+day<1||+day>new Date(Date.UTC(+y,+mo,0)).getUTCDate()||+h>23||+mi>59||+(sec||0)>59)return null;
 // Legacy ThaiWater publishes Thai-local datetimes. Explicit offsets take precedence.
 const iso=value.replace(' ','T')+(m[7]?'':'+07:00');const n=Date.parse(iso);
 return Number.isFinite(n)?new Date(n).toISOString():null;
}
const legacyFields:[string,WaterParameter][]=[['waterquality_do','do'],['waterquality_ph','ph'],['waterquality_conductivity','ec'],['waterquality_temp','temperature'],['waterquality_turbid','turbidity'],['waterquality_salinity','salinity'],['waterquality_tds','tds']];
const currentFields:[string,WaterParameter][]=[['measureDo','do'],['measurePh','ph'],['measureTemp','temperature'],['measureSalinity','salinity']];
function point(lat:unknown,lon:unknown):[number|null,number|null]{const a=finite(lat),b=finite(lon);return a!==null&&b!==null&&a>=5&&a<=21&&b>=97&&b<=106?[a,b]:[null,null];}
export function normalizeThaiwater(payload:unknown,version:ThaiwaterVersion,category:ThaiwaterCategory,receivedAt:string):Pick<WaterSnapshot,'stations'|'observations'>{
 const p=payload as RecordData;let rows:RecordData[]=[];
 if(version==='v3'){
  if(category!=='quality')throw Error('Unverified legacy category');
  if(p?.data?.result!=='OK'||!Array.isArray(p.data.data))throw Error('Unexpected ThaiWater schema');
  rows=p.data.data;
 }else{
  if(!p||!p.data||typeof p.data!=='object'||Array.isArray(p.data))throw Error('Unexpected ThaiWater schema');
  for(const collection of Object.values(p.data) as RecordData[]){if(collection?.type!=='FeatureCollection'||!Array.isArray(collection.features))throw Error('Unexpected ThaiWater feature schema');rows.push(...collection.features);}
 }
 const stationMap=new Map<string,WaterStation>();const observationMap=new Map<string,WaterObservation>();
 for(const row of rows){
  if(!row||typeof row!=='object')continue;
  const legacy=version==='v3';const v=legacy?row:row.properties;
  if(!v||typeof v!=='object')continue;
  const meta=legacy?v.waterquality_station:v.station;
  const rawId=legacy?v.waterquality_id:meta?.id;
  if(!['string','number'].includes(typeof rawId)||!String(rawId).trim())continue;
  const sourceStationId=`${version}:${category==='quality'?'quality':'hydrology'}:${rawId}`;const id=`thaiwater:${sourceStationId}`;
  const name=legacy?text(meta?.waterquality_station_name?.th)||text(meta?.waterquality_station_name?.en):text(meta?.station);
  if(!name)continue;
  const coordinates=!legacy&&row.geometry?.type==='Point'?row.geometry.coordinates:null;
  const [latitude,longitude]=legacy?point(meta?.waterquality_station_lat,meta?.waterquality_station_long):point(coordinates?.[1],coordinates?.[0]);
  const observedAt=parseObservedAt(legacy?v.waterquality_datetime:category==='quality'?v.measureAt:v.waterlevelDatetime);
  const fields:[string,WaterParameter][]=legacy?legacyFields:category==='quality'?currentFields:category==='level'?[['waterlevelMsl','water_level']]:[['waterlevelMsl','water_level'],['waterlevelDischarge','discharge']];
  const futureTimestamp=!!observedAt&&Date.parse(observedAt)>Date.parse(receivedAt)+5*60000;
  const previousObservedAt=stationMap.get(id)?.lastObservedAt??null;
  const validObservedAt=observedAt&&!futureTimestamp?observedAt:null;
  const lastObservedAt=validObservedAt&&(!previousObservedAt||validObservedAt>previousObservedAt)?validObservedAt:previousObservedAt;
  const availableParameters:WaterParameter[]=[];
  for(const [field,parameter] of fields){
   const value=finite(v[field]);if(value===null)continue;
   availableParameters.push(parameter);
   if(!observedAt)continue;
   let qualityFlag:string|null=null;
   if((parameter==='ph'&&(value<0||value>14))||(['do','ec','turbidity','salinity','tds','discharge'].includes(parameter)&&value<0))qualityFlag='possible_sensor_anomaly';
   if(futureTimestamp)qualityFlag='unverified_future_timestamp';
   const observation:WaterObservation={stationId:id,parameter,value,unit:PARAMETER_INFO[parameter].unit,observedAt,receivedAt,source:'ThaiWater',qualityFlag};
   observationMap.set(`${id}:${parameter}:${observedAt}`,observation);
  }
  stationMap.set(id,{id,sourceStationId,name,latitude,longitude,river:legacy?text(meta?.river_name):text(v.riverName),province:legacy?text(meta?.province_name?.th):text(v.geoCode?.province),district:legacy?text(meta?.amphoe_name?.th):text(v.geoCode?.district),source:'ThaiWater',sourceUrl:`https://www.thaiwater.net/en/map/basic/${category==='quality'?'water-quality':category==='level'?'water-level':'water-level-discharge'}`,kind:category==='quality'?'quality':'hydrology',availableParameters,lastObservedAt});
 }
 return {stations:[...stationMap.values()],observations:[...observationMap.values()]};
}
