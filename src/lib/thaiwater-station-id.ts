export function parseWaterStationId(value:string):string|null {try{const id=decodeURIComponent(value);return /^thaiwater:v[23]:(quality|hydrology):[0-9]+$/.test(id)?id:null;}catch{return null;}}
