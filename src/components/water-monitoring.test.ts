import {describe,expect,it} from 'vitest';
import {freshnessStatus,chartPoints,disconnectedChartData} from './water-monitoring-helpers';

describe('ThaiWater presentation rules',()=>{
  it('never labels unverified cadence as live and marks aged readings delayed',()=>{
    expect(freshnessStatus('2026-01-01T11:00:00Z', 'ok', 180, Date.parse('2026-01-01T12:00:00Z'))).toBe('UNKNOWN');
    expect(freshnessStatus('2026-01-01T08:59:00Z', 'ok', 180, Date.parse('2026-01-01T12:00:00Z'))).toBe('DELAYED');
    expect(freshnessStatus('2026-01-01T11:00:00Z', 'failed', 180, Date.parse('2026-01-01T12:00:00Z'))).toBe('OFFLINE');
    expect(freshnessStatus(null, 'ok', 180, Date.parse('2026-01-01T12:00:00Z'))).toBe('UNKNOWN');
  });
  it('inserts explicit null breaks for gaps longer than three hours',()=>{
    const points=[{observedAt:'2026-01-01T00:00:00Z',value:6},{observedAt:'2026-01-01T00:30:00Z',value:7},{observedAt:'2026-01-01T05:00:00Z',value:8}];
    expect(disconnectedChartData(points).map(x=>x.value)).toEqual([6,7,null,8]);
  });
  it('breaks charts at explicit provider-null timestamps even within normal cadence',()=>{expect(disconnectedChartData([{observedAt:'2026-01-01T00:00:00Z',value:1},{observedAt:'2026-01-01T01:00:00Z',value:2}],180,['2026-01-01T00:30:00Z']).map(x=>x.value)).toEqual([1,null,2]);});
  it('sorts matching numeric history without inventing readings',()=>{
    const rows=[{stationId:'a',parameter:'ph',value:7,observedAt:'2026-01-02T00:00:00Z'},{stationId:'b',parameter:'ph',value:5,observedAt:'2026-01-01T00:00:00Z'},{stationId:'a',parameter:'ph',value:6,observedAt:'2026-01-01T00:00:00Z'},{stationId:'a',parameter:'ph',value:NaN,observedAt:'2026-01-03T00:00:00Z'}];
    expect(chartPoints(rows,'a','ph').map(x=>x.value)).toEqual([6,7]);
  });
});
