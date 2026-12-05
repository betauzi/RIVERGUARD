export const WATER_PARAMETERS = ['do','ph','ec','temperature','turbidity','salinity','tds','water_level','discharge'] as const;
export type WaterParameter = typeof WATER_PARAMETERS[number];
export const PARAMETER_INFO: Record<WaterParameter,{label:string;unit:string}> = {
 do:{label:'ออกซิเจนละลาย (DO)',unit:'mg/L'},ph:{label:'pH',unit:''},ec:{label:'การนำไฟฟ้า (EC)',unit:'µS/cm'},temperature:{label:'อุณหภูมิน้ำ',unit:'°C'},turbidity:{label:'ความขุ่น',unit:'NTU'},salinity:{label:'ความเค็ม',unit:'g/L'},tds:{label:'ของแข็งละลายน้ำรวม',unit:'mg/L'},water_level:{label:'ระดับน้ำ',unit:'m MSL'},discharge:{label:'อัตราการไหล',unit:'m³/s'}
};
export type WaterStation={id:string;sourceStationId:string;name:string;latitude:number|null;longitude:number|null;river:string;province:string;district:string;source:string;sourceUrl:string;kind:'quality'|'hydrology';availableParameters:WaterParameter[];lastObservedAt:string|null};
export type WaterObservation={stationId:string;parameter:WaterParameter;value:number;unit:string;observedAt:string;receivedAt:string;source:string;qualityFlag:string|null};
export type WaterSyncLog={id:string;source:string;status:'ok'|'failed'|'running';recordsFetched:number;startedAt:string;completedAt:string|null;errorMessage:string|null};
export type WaterSnapshot={stations:WaterStation[];observations:WaterObservation[];checkedAt:string;lastSuccessAt:string|null;upstreamStatus:'ok'|'failed';error:string|null;fromCache:boolean};
export type WaterAnalysis={stationId:string;parameter:WaterParameter;value:number;unit:string;observedAt:string;level:'Normal'|'Monitoring'|'Warning'|'Critical'|'Insufficient Data';reason:string;reference:string|null;threshold:string|null;sourceUrl:string|null};
export type WaterFreshness='LIVE'|'DELAYED'|'OFFLINE'|'HISTORICAL'|'UNKNOWN';
export type WaterDashboard=WaterSnapshot & {storage:{configured:boolean;status:string;error?:string};metrics:{total:number;online:number;delayed:number;offline:number;unknown:number;abnormal:number;latestObservedAt:string|null};analysis:WaterAnalysis[];policy:{freshnessMinutes:number;pollingMinutes:number;providerFrequencyVerified:boolean};source:{name:string;url:string};limitations:string[]};
