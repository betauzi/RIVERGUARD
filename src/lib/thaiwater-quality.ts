import type {MapStation,MapValue} from './monitoring-types';
import {currentEnough} from './monitoring-types';
export const THAIWATER_QUALITY_URL='https://api-v3.thaiwater.net/api/v1/thaiwater30/provinces/waterquality?data_limit=200';
export const THAIWATER_QUALITY_PAGE='https://www.thaiwater.net/en/map/basic/water-quality/overall/0';
const fields:[string,string,string][]=[['waterquality_do','ออกซิเจนละลาย (DO)','mg/L'],['waterquality_ph','pH',''],['waterquality_temp','อุณหภูมิ','°C'],['waterquality_salinity','ความเค็ม','g/L'],['waterquality_turbid','ความขุ่น','NTU'],['waterquality_conductivity','การนำไฟฟ้า','µS/cm'],['waterquality_tds','ของแข็งละลายน้ำรวม','mg/L']];
function number(v:unknown):number|null{return typeof v==='number'&&Number.isFinite(v)?v:null}
export function parseThaiwaterQuality(payload:unknown,checkedAt=new Date().toISOString()):MapStation[]{
 const root=payload as {data?:{result?:string;data?:unknown}}|null;
 if(root?.data?.result!=='OK'||!Array.isArray(root.data.data))throw Error('Unexpected ThaiWater quality response');
 const out:MapStation[]=[];
 for(const v of root.data.data as any[]){if(!v||typeof v!=='object')continue;
 const meta=v.waterquality_station;const lat=number(meta?.waterquality_station_lat),lon=number(meta?.waterquality_station_long);
 if(lat===null||lon===null||lat<5||lat>21||lon<97||lon>106||!Number.isInteger(v.waterquality_id))continue;
 const t=typeof v.waterquality_datetime==='string'?v.waterquality_datetime.match(/^(\d{4}-\d\d-\d\d) (\d\d:\d\d)(?::(\d\d))?$/):null;
 const observedAt=t?`${t[1]}T${t[2]}:${t[3]||'00'}+07:00`:'';
 const values:MapValue[]=fields.flatMap(([key,parameter,unit])=>{const n=number(v[key]);return n===null?[]:[{parameter,raw:String(n),value:n,unit,observedAt}]});
 const name=meta.waterquality_station_name?.th||meta.waterquality_station_name?.en;
 if(typeof name!=='string'||!name.trim())continue;
 out.push({id:`thaiwater:${v.waterquality_id}`,name,river:typeof meta.river_name==='string'?meta.river_name:'ไม่ระบุแม่น้ำ',province:meta.province_name?.th||'ไม่ระบุจังหวัด',latitude:lat,longitude:lon,source:'ThaiWater · คุณภาพน้ำโทรมาตร',sourceUrl:THAIWATER_QUALITY_PAGE,observedAt,values,kind:'quality',severity:currentEnough(observedAt,Date.parse(checkedAt))?'information':'unknown'});
 }
 return out;
}
