import 'server-only';
import type {MonitoringSnapshot} from './monitoring-types';
// Best-effort cache per server instance. Cold starts simply fetch upstream again.
// No database, filesystem writes or credentials are required on Vercel.
export const MONITORING_CACHE_MS=60_000;
let snapshot:MonitoringSnapshot|null=null;
export function storageMode(){return 'memory-cache'}
export async function readSnapshot():Promise<MonitoringSnapshot|null>{return snapshot}
export async function saveSnapshot(value:MonitoringSnapshot){snapshot=value}
