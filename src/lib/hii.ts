export type HiiSeries={title:string;unit:string;type:string;data:{timestamp:string;value:number|null}[]};
/** Only explicitly named station observations; forecasts and satellite rain stay excluded. */
export function observedSeries(series:HiiSeries[]){return series.filter(c=>c.title==='ระดับน้ำ'||c.title==='ฝนสถานี'||c.title==='ฝนสถานี (เฉลี่ยลุ่มน้ำ)')}
