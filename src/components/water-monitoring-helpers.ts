export type FreshnessStatus = 'OFFLINE' | 'DELAYED' | 'UNKNOWN';
export function freshnessStatus(observedAt: string | null, upstreamStatus: 'ok' | 'failed', thresholdMinutes = 180, now = Date.now()): FreshnessStatus {
  if (upstreamStatus === 'failed') return 'OFFLINE';
  if (!observedAt) return 'UNKNOWN';
  const age = now - Date.parse(observedAt);
  return Number.isFinite(age) && age >= 0 && age > thresholdMinutes * 60_000 ? 'DELAYED' : 'UNKNOWN';
}
export function disconnectedChartData(points: {observedAt: string; value: number}[], gapMinutes = 180, missingTimestamps: string[] = []): {timestamp: number; value: number | null}[] {
  const data: {timestamp: number; value: number | null}[] = [];
  for (const [index, point] of points.entries()) {
    const timestamp = Date.parse(point.observedAt), previous = points[index - 1];
    if (previous && timestamp - Date.parse(previous.observedAt) > gapMinutes * 60_000) {
      data.push({timestamp: (timestamp + Date.parse(previous.observedAt)) / 2, value: null});
    }
    data.push({timestamp, value: point.value});
  }
  for (const t of missingTimestamps) {const timestamp=Date.parse(t);if(Number.isFinite(timestamp)&&!data.some(x=>x.timestamp===timestamp))data.push({timestamp,value:null});}
  return data.sort((a,b)=>a.timestamp-b.timestamp);
}
export function chartPoints<T extends {stationId: string; parameter: string; value: number; observedAt: string}>(rows: T[], stationId: string, parameter: string): T[] {
  return rows.filter(row => row.stationId === stationId && row.parameter === parameter && Number.isFinite(row.value) && Number.isFinite(Date.parse(row.observedAt)))
    .sort((a, b) => Date.parse(a.observedAt) - Date.parse(b.observedAt));
}
