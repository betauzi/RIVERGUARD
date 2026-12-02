import {it,expect} from 'vitest';import {parseMatrix} from './zenodo';
it('uses sediment round 3 dates from README, not surface-water round 3 dates',()=>{const m=parseMatrix('station,r3\nKK01,4','Arsenic','sediment','mg/kg','PCD',[{round:'3',sampling_dates:'2025-05-12/16'}])[0];expect(m.samplingPeriod).toBe('2025-05-26/30');expect(m.date).toBe('2025-05-26')});
