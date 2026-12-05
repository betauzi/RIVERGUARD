import 'server-only';
import {Pool, type PoolClient} from 'pg';
import type {WaterObservation, WaterParameter, WaterSnapshot, WaterStation, WaterSyncLog} from './thaiwater-types';

let pool: Pool | undefined;
let poolUrl: string | undefined;

export function databaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}
function getPool(): Pool {
  if (!databaseConfigured()) throw new Error('ThaiWater database is not configured: set DATABASE_URL and apply migrations/001_thaiwater.sql.');
  const url = process.env.DATABASE_URL!;
  if (!pool || poolUrl !== url) {
    if (pool) void pool.end().catch(() => {});
    pool = new Pool({connectionString:url, max:5, connectionTimeoutMillis:10_000, idleTimeoutMillis:30_000});
    pool.on('error', () => {});
    poolUrl = url;
  }
  return pool;
}
// Stable across serverless instances; session-scoped, so use a dedicated client.
const waterSyncLockKey = '7447388592696164384';
export async function withWaterSyncLock<T>(run:()=>Promise<T>): Promise<{acquired:boolean;value?:T}> {
  const client = await getPool().connect();
  let acquired = false;
  try {
    acquired = (await client.query<{acquired:boolean}>(
      'SELECT pg_try_advisory_lock($1::bigint) AS acquired', [waterSyncLockKey],
    )).rows[0]?.acquired === true;
    if (!acquired) return {acquired:false};
    return {acquired:true,value:await run()};
  } finally {
    try {
      if (acquired) await client.query('SELECT pg_advisory_unlock($1::bigint)', [waterSyncLockKey]);
    } finally { client.release(); }
  }
}
const iso = (value: Date | string): string => new Date(value).toISOString();
const observationColumns = `station_id AS "stationId", parameter, value, unit,
  observed_at AS "observedAt", received_at AS "receivedAt", source, quality_flag AS "qualityFlag"`;
function observation(row: WaterObservation): WaterObservation {
  return {...row, observedAt:iso(row.observedAt), receivedAt:iso(row.receivedAt)};
}
const stationColumns = `id, source_station_id AS "sourceStationId", name, latitude, longitude,
  river, province, district, source, source_url AS "sourceUrl", kind,
  available_parameters AS "availableParameters", last_observed_at AS "lastObservedAt"`;
function sanitizeError(message: string | null): string | null {
  if (!message) return null;
  return message.replace(/(?:postgres(?:ql)?:\/\/|password=|user=|host=|database=)[^\s,;]+/gi, '[redacted]').slice(0,1000);
}

export async function saveWaterSnapshot(snapshot: WaterSnapshot): Promise<{stations:number;observations:number}> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    // A single INSERT cannot update the same conflict target twice. Merge repeated
    // station IDs before batching; preserve the first observation for each key.
    const stationById = new Map<string, WaterStation>();
    const idBySource = new Map<string, string>();
    for (const s of snapshot.stations) {
      const sourceKey = JSON.stringify([s.source, s.sourceStationId]);
      const priorSourceId = idBySource.get(sourceKey);
      if (priorSourceId !== undefined && priorSourceId !== s.id) throw new Error('ThaiWater station identity conflict.');
      idBySource.set(sourceKey, s.id);
      const prior = stationById.get(s.id);
      if (prior && (prior.source !== s.source || prior.sourceStationId !== s.sourceStationId)) throw new Error('ThaiWater station identity conflict.');
      stationById.set(s.id, prior ? {
        ...s,
        availableParameters:[...new Set([...prior.availableParameters, ...s.availableParameters])],
      } : s);
    }
    const observationByKey = new Map<string, WaterObservation>();
    for (const o of snapshot.observations) {
      const key = JSON.stringify([o.stationId,o.parameter,iso(o.observedAt),o.source]);
      if (!observationByKey.has(key)) observationByKey.set(key,o);
    }
    let stations = 0;
    let observations = 0;
    const batchSize = 500;
    const stationRows = [...stationById.values()];
    for (let i=0; i<stationRows.length; i+=batchSize) {
      const batch = stationRows.slice(i,i+batchSize).map(s => ({
        id:s.id,source_station_id:s.sourceStationId,name:s.name,latitude:s.latitude,longitude:s.longitude,
        river:s.river,province:s.province,district:s.district,source:s.source,source_url:s.sourceUrl,
        kind:s.kind,available_parameters:s.availableParameters,last_observed_at:null,metadata_checked_at:snapshot.checkedAt,
      }));
      const result = await client.query(`INSERT INTO public.thaiwater_stations
        (id,source_station_id,name,latitude,longitude,river,province,district,source,source_url,kind,available_parameters,last_observed_at,metadata_checked_at)
        SELECT id,source_station_id,name,latitude,longitude,river,province,district,source,source_url,kind,available_parameters,last_observed_at,metadata_checked_at
        FROM jsonb_to_recordset($1::jsonb) AS input
        (id text,source_station_id text,name text,latitude double precision,longitude double precision,
         river text,province text,district text,source text,source_url text,kind text,
         available_parameters text[],last_observed_at timestamptz,metadata_checked_at timestamptz)
        ON CONFLICT (id) DO UPDATE SET name=CASE WHEN thaiwater_stations.metadata_checked_at IS NULL OR EXCLUDED.metadata_checked_at > thaiwater_stations.metadata_checked_at THEN EXCLUDED.name ELSE thaiwater_stations.name END,
        latitude=CASE WHEN thaiwater_stations.metadata_checked_at IS NULL OR EXCLUDED.metadata_checked_at > thaiwater_stations.metadata_checked_at THEN EXCLUDED.latitude ELSE thaiwater_stations.latitude END,
        longitude=CASE WHEN thaiwater_stations.metadata_checked_at IS NULL OR EXCLUDED.metadata_checked_at > thaiwater_stations.metadata_checked_at THEN EXCLUDED.longitude ELSE thaiwater_stations.longitude END,
        river=CASE WHEN thaiwater_stations.metadata_checked_at IS NULL OR EXCLUDED.metadata_checked_at > thaiwater_stations.metadata_checked_at THEN EXCLUDED.river ELSE thaiwater_stations.river END,
        province=CASE WHEN thaiwater_stations.metadata_checked_at IS NULL OR EXCLUDED.metadata_checked_at > thaiwater_stations.metadata_checked_at THEN EXCLUDED.province ELSE thaiwater_stations.province END,
        district=CASE WHEN thaiwater_stations.metadata_checked_at IS NULL OR EXCLUDED.metadata_checked_at > thaiwater_stations.metadata_checked_at THEN EXCLUDED.district ELSE thaiwater_stations.district END,
        source_url=CASE WHEN thaiwater_stations.metadata_checked_at IS NULL OR EXCLUDED.metadata_checked_at > thaiwater_stations.metadata_checked_at THEN EXCLUDED.source_url ELSE thaiwater_stations.source_url END,
        kind=CASE WHEN thaiwater_stations.metadata_checked_at IS NULL OR EXCLUDED.metadata_checked_at > thaiwater_stations.metadata_checked_at THEN EXCLUDED.kind ELSE thaiwater_stations.kind END,
        metadata_checked_at=GREATEST(thaiwater_stations.metadata_checked_at,EXCLUDED.metadata_checked_at),
        available_parameters=ARRAY(SELECT DISTINCT p FROM unnest(thaiwater_stations.available_parameters || EXCLUDED.available_parameters) p ORDER BY p),
        last_observed_at=thaiwater_stations.last_observed_at
        WHERE thaiwater_stations.source=EXCLUDED.source AND thaiwater_stations.source_station_id=EXCLUDED.source_station_id
        RETURNING id`, [JSON.stringify(batch)]);
      if (result.rows.length !== batch.length) throw new Error('ThaiWater station identity conflict.');
      stations += result.rows.length;
    }
    const observationRows = [...observationByKey.values()];
    for (let i=0; i<observationRows.length; i+=batchSize) {
      const batch = observationRows.slice(i,i+batchSize).map(o => ({
        station_id:o.stationId,parameter:o.parameter,value:o.value,unit:o.unit,
        observed_at:o.observedAt,received_at:o.receivedAt,source:o.source,quality_flag:o.qualityFlag,
      }));
      const result = await client.query(`INSERT INTO public.thaiwater_observations
        (station_id,parameter,value,unit,observed_at,received_at,source,quality_flag)
        SELECT station_id,parameter,value,unit,observed_at,received_at,source,quality_flag
        FROM jsonb_to_recordset($1::jsonb) AS input
        (station_id text,parameter text,value double precision,unit text,observed_at timestamptz,
         received_at timestamptz,source text,quality_flag text)
        ON CONFLICT (station_id,parameter,observed_at,source) DO NOTHING RETURNING station_id`, [JSON.stringify(batch)]);
      observations += result.rows.length;
    }
    // Observation timestamps are evidence only when valid at their first receipt.
    // Keep a plausible legacy recency if history is absent, but never let an
    // invalid future timestamp pin GREATEST forever. Raw observations stay intact.
    const touchedIds = [...new Set([...stationById.keys(), ...observationRows.map(o => o.stationId)])];
    await client.query(`UPDATE public.thaiwater_stations AS s SET last_observed_at=GREATEST(
      (SELECT max(o.observed_at) FROM public.thaiwater_observations o
       WHERE o.station_id=s.id AND o.observed_at <= o.received_at + interval '5 minutes'),
      CASE WHEN s.last_observed_at <= GREATEST(s.metadata_checked_at,$2::timestamptz) + interval '5 minutes'
        AND NOT EXISTS (SELECT 1 FROM public.thaiwater_observations o
          WHERE o.station_id=s.id AND o.observed_at=s.last_observed_at
            AND o.observed_at > o.received_at + interval '5 minutes')
        THEN s.last_observed_at ELSE NULL END)
      WHERE s.id=ANY($1::text[])`, [touchedIds,snapshot.checkedAt]);
    await client.query(`INSERT INTO public.thaiwater_snapshot_state
      (id,checked_at,last_success_at,upstream_status,error_message) VALUES (true,$1,$2,$3,$4)
      ON CONFLICT (id) DO UPDATE SET checked_at=GREATEST(thaiwater_snapshot_state.checked_at,EXCLUDED.checked_at),
      last_success_at=GREATEST(thaiwater_snapshot_state.last_success_at,EXCLUDED.last_success_at),
      upstream_status=CASE WHEN EXCLUDED.checked_at > thaiwater_snapshot_state.checked_at THEN EXCLUDED.upstream_status ELSE thaiwater_snapshot_state.upstream_status END,
      error_message=CASE WHEN EXCLUDED.checked_at > thaiwater_snapshot_state.checked_at THEN EXCLUDED.error_message ELSE thaiwater_snapshot_state.error_message END`,
    [snapshot.checkedAt,snapshot.lastSuccessAt,snapshot.upstreamStatus,sanitizeError(snapshot.error)]);
    await client.query('COMMIT');
    return {stations, observations};
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { client.release(); }
}

export async function readWaterHistory(query: {stationId:string;parameter?:WaterParameter;startDate?:string;endDate?:string;limit:number}): Promise<WaterObservation[]> {
  if (!Number.isInteger(query.limit) || query.limit < 1) throw new Error('limit must be a positive integer.');
  const values: unknown[] = [query.stationId];
  const clauses = ['station_id=$1'];
  if (query.parameter) { values.push(query.parameter); clauses.push(`parameter=$${values.length}`); }
  for (const [key,operator] of [['startDate','>='],['endDate','<=']] as const) {
    if (query[key]) {
      if (!Number.isFinite(Date.parse(query[key]!))) throw new Error(`${key} must be a valid ISO timestamp.`);
      values.push(query[key]); clauses.push(`observed_at ${operator} $${values.length}`);
    }
  }
  if (query.startDate && query.endDate && Date.parse(query.startDate)>Date.parse(query.endDate)) throw new Error('startDate must not follow endDate.');
  values.push(Math.min(query.limit,10_000));
  const result = await getPool().query<WaterObservation>(`SELECT ${observationColumns} FROM public.thaiwater_observations WHERE ${clauses.join(' AND ')} ORDER BY observed_at DESC,parameter,source LIMIT $${values.length}`, values);
  return result.rows.map(observation);
}

export async function readWaterDatabaseSnapshot(): Promise<WaterSnapshot | null> {
  const client: PoolClient = await getPool().connect();
  try {
    await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const state = (await client.query('SELECT * FROM public.thaiwater_snapshot_state WHERE id=true')).rows[0];
    if (!state) { await client.query('COMMIT'); return null; }
    const stations = (await client.query<WaterStation>(`SELECT ${stationColumns} FROM public.thaiwater_stations ORDER BY id`)).rows.map(s => ({...s,lastObservedAt:s.lastObservedAt ? iso(s.lastObservedAt) : null}));
    const observations = (await client.query<WaterObservation>(`SELECT DISTINCT ON (station_id,parameter,source) ${observationColumns}
      FROM public.thaiwater_observations ORDER BY station_id,parameter,source,observed_at DESC`)).rows.map(observation);
    await client.query('COMMIT');
    return {stations,observations,checkedAt:iso(state.checked_at),lastSuccessAt:state.last_success_at ? iso(state.last_success_at) : null,upstreamStatus:state.upstream_status,error:state.error_message,fromCache:true};
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { client.release(); }
}

export async function readWaterSyncLogs(limit=20): Promise<WaterSyncLog[]> {
  if (!Number.isInteger(limit) || limit < 1) throw new Error('limit must be a positive integer.');
  const rows = (await getPool().query<WaterSyncLog>(`SELECT id,source,status,records_fetched AS "recordsFetched",
    started_at AS "startedAt",completed_at AS "completedAt",error_message AS "errorMessage"
    FROM public.thaiwater_sync_logs ORDER BY started_at DESC LIMIT $1`, [Math.min(limit,1000)])).rows;
  return rows.map(row => ({...row,startedAt:iso(row.startedAt),completedAt:row.completedAt ? iso(row.completedAt) : null,errorMessage:sanitizeError(row.errorMessage)}));
}

export async function writeWaterSyncLog(log: WaterSyncLog): Promise<void> {
  await getPool().query(`INSERT INTO public.thaiwater_sync_logs
    (id,source,status,records_fetched,started_at,completed_at,error_message)
    VALUES ($1,$2,$3,$4,$5,$6,$7)
    ON CONFLICT (id) DO UPDATE SET source=EXCLUDED.source,status=EXCLUDED.status,
    records_fetched=EXCLUDED.records_fetched,started_at=EXCLUDED.started_at,
    completed_at=EXCLUDED.completed_at,error_message=EXCLUDED.error_message`,
  [log.id,log.source,log.status,log.recordsFetched,log.startedAt,log.completedAt,sanitizeError(log.errorMessage)]);
}
