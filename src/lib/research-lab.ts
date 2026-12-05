import {z} from 'zod';
const observation=z.object({date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),round:z.number().int().positive(),as:z.number().finite().nonnegative().optional(),pb:z.number().finite().nonnegative().optional(),mn:z.number().finite().nonnegative().optional(),ntu:z.number().finite().nonnegative().optional(),lod:z.array(z.enum(['as','pb','mn'])).optional()}).passthrough();
const dataset=z.object({source:z.string().min(1),note:z.string(),stations:z.array(z.object({id:z.string().regex(/^KK\d+$/),km:z.number().finite().nonnegative().optional(),obs:z.array(observation)}))});
export const RESEARCH_URL='https://ai-care.quickinclass.com/map/data/mike/pcd-kok-points.json';
const fields={as:{parameter:'Arsenic',unit:'mg/L'},pb:{parameter:'Lead',unit:'mg/L'},mn:{parameter:'Manganese',unit:'mg/L'},ntu:{parameter:'Turbidity',unit:'NTU'}} as const;
export function parseResearchLab(input:unknown){
 const d=dataset.parse(input);if(!d.note.includes('0.010 mg/L')||!(/กรมควบคุมมลพิษ|\bPCD\b/i.test(d.source)))throw Error('Unverified reporting limit/attribution');
 const rows=d.stations.flatMap(s=>s.obs.flatMap(o=>(Object.keys(fields) as (keyof typeof fields)[]).flatMap(p=>{
  const n=o[p];if(n===undefined)return [];const censored=!!o.lod?.includes(p as 'as'|'pb'|'mn');if(censored&&p!=='mn'&&n!==0.01)throw Error('Censoring limit differs from source note');return [{station:s.id,date:o.date,round:o.round,parameter:fields[p].parameter,sourceValue:n,rawValue:censored?(p==='mn'?'ต่ำกว่าขีด (ไม่ทราบขีด)':'<0.010'):String(n),numericValue:censored?null:n,detectionLimit:censored&&p!=='mn'?0.01:null,isCensored:censored,unit:fields[p].unit,matrix:'surface_water' as const,rawObservation:o}];
 })));
 return {source:d.source,note:d.note,sourceUrl:RESEARCH_URL,provenance:'AI-CARE transcription attributed to PCD; original PCD report not independently cross-checked',stations:d.stations.map(s=>({id:s.id,riverKm:s.km??null,observationCount:s.obs.length})),rows};
}
