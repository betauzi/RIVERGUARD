import {z} from 'zod';import {WATER_PARAMETERS} from './thaiwater-types';
const iso=z.string().datetime({offset:true}).transform(s=>new Date(s).toISOString());
const shape=z.object({station_id:z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9:_\-.]+$/).optional(),province:z.string().trim().min(1).max(80).optional(),parameter:z.enum(WATER_PARAMETERS).optional(),start_date:iso.optional(),end_date:iso.optional(),limit:z.coerce.number().int().min(1).max(2000).default(500)}).strict();
export type WaterQuery={stationId?:string;province?:string;parameter?:typeof WATER_PARAMETERS[number];startDate?:string;endDate?:string;limit:number};
export function parseWaterQuery(search:URLSearchParams,history=false):WaterQuery{
 if(new Set(search.keys()).size!==[...search.keys()].length)throw Error('Duplicate query parameter');
 const q=shape.parse(Object.fromEntries(search));
 if(history&&q.limit>500)throw Error('History limit exceeds 500');
 if(!history&&!search.has('limit'))q.limit=2000;
 if(history&&!q.station_id)throw Error('station_id is required for history');
 if(!history&&(q.start_date||q.end_date))throw Error('Use history endpoint for date filters');
 if(q.start_date&&q.end_date&&(Date.parse(q.start_date)>Date.parse(q.end_date)||Date.parse(q.end_date)-Date.parse(q.start_date)>90*86400000))throw Error('History range must be ordered and at most 90 days');
 return {stationId:q.station_id,province:q.province,parameter:q.parameter,startDate:q.start_date,endDate:q.end_date,limit:q.limit};
}
