import {z} from 'zod';
export const purposeSchema=z.enum(['general','drinking','contact','irrigation','aquaculture']);
const coord=(min:number,max:number)=>z.union([z.number(),z.string().trim().min(1).transform(Number)]).pipe(z.number().finite().min(min).max(max));
export const locationInput=z.object({latitude:coord(-90,90),longitude:coord(-180,180),purpose:purposeSchema.default('general')}).strict();
const stationInput=z.object({station:z.string().regex(/^[A-Z]{2,4}\d{2,4}$/),purpose:purposeSchema.default('general')}).strict();
export function parseAssessmentQuery(input:unknown){return z.union([locationInput,stationInput]).parse(input)}
