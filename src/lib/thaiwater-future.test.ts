import {it,expect} from 'vitest';
import {normalizeThaiwater} from './thaiwater-normalize';
import {waterMetrics} from './thaiwater-analysis';
it('retains the future timestamp flag even when the value is anomalous',()=>{
 const s=normalizeThaiwater({data:{57:{type:'FeatureCollection',features:[{properties:{measureAt:'2077-06-30 00:00:00',measurePh:99,station:{id:1,station:'actual station'}}}]}}},'v2','quality','2026-12-05T14:00:00Z');
 expect(s.observations[0].qualityFlag).toBe('unverified_future_timestamp');
 expect(s.stations[0].lastObservedAt).toBeNull();
});
const receivedAt='2026-12-05T14:00:00Z';
function payload(times:string[],value=5){return {data:{57:{type:'FeatureCollection',features:times.map(waterlevelDatetime=>({type:'Feature',geometry:{type:'Point',coordinates:[100,20]},properties:{waterlevelDatetime,waterlevelMsl:value,station:{id:1,station:'actual station'}}}))}}};}
it('preserves but flags upstream future observations without using them for station recency',()=>{
 const s=normalizeThaiwater(payload(['2077-06-30 00:00:00']),'v2','level',receivedAt);
 expect(s.observations[0].observedAt).toBe('2077-06-29T17:00:00.000Z');
 expect(s.observations[0].qualityFlag).toBe('unverified_future_timestamp');
 expect(s.stations[0].lastObservedAt).toBeNull();
 expect(waterMetrics({...s,checkedAt:receivedAt,lastSuccessAt:null,upstreamStatus:'ok',error:null,fromCache:false},[],180).latestObservedAt).toBeNull();
});
it.each([['2077-06-30 00:00:00','2026-12-05T13:00:00Z'],['2026-12-05T13:00:00Z','2077-06-30 00:00:00']])('recovers station recency independently of future row order %j %j',(first,second)=>{
 const s=normalizeThaiwater(payload([first,second]),'v2','level',receivedAt);
 expect(s.stations[0].lastObservedAt).toBe('2026-12-05T13:00:00.000Z');
 expect(s.observations).toHaveLength(2);
 expect(s.observations.find(o=>o.observedAt.startsWith('2077'))?.qualityFlag).toBe('unverified_future_timestamp');
});
