import {describe,it,expect} from 'vitest';
import {filterAICareRows} from './ai-care-lab-helpers';
const rows=[{station:'KK01',parameter:'Arsenic',date:'2025-03-24',round:1,rawValue:'<0.010',numericValue:null},{station:'KK02',parameter:'Lead',date:'2026-10-26',round:24,rawValue:'0.013',numericValue:0.013},{station:'KK01',parameter:'Arsenic',date:'2026-10-26',round:24,rawValue:'0.011',numericValue:0.011}];
it('filters AI-CARE lab rows by actual station and parameter without converting censored values to zero',()=>{expect(filterAICareRows(rows,{station:'KK01',parameter:'Arsenic'}).map(x=>x.rawValue)).toEqual(['0.011','<0.010']);expect(filterAICareRows(rows,{station:'KK02',parameter:''})[0].numericValue).toBe(0.013);});
