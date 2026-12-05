import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {afterAll, beforeAll, describe, expect, it, vi} from 'vitest';

vi.mock('server-only', () => ({}));
const state = vi.hoisted(() => ({db: null as PGlite | null, writes: 0}));
vi.mock('pg', () => ({Pool: class {
  on() {}
  async end() {}
  async connect() { return {query: this.query.bind(this), release() {}}; }
  async query(sql: string, values?: unknown[]) {
    if (/INSERT INTO public\.thaiwater_(stations|observations)/.test(sql)) state.writes++;
    return state.db!.query(sql, values);
  }
}}));
let sql: string;
beforeAll(async () => {
  state.db = new PGlite();
  vi.stubEnv('DATABASE_URL', 'postgres://embedded-test-only');
  sql = await readFile(new URL('../../migrations/001_thaiwater.sql', import.meta.url), 'utf8');
  await state.db.exec(sql);
  await state.db.exec(await readFile(new URL('../../migrations/002_thaiwater_audit.sql', import.meta.url), 'utf8'));
  await state.db.exec(await readFile(new URL('../../migrations/003_thaiwater_metadata_order.sql', import.meta.url), 'utf8'));
}, 30_000);
afterAll(async () => { await state.db?.close(); vi.unstubAllEnvs(); });

const station = {id:'thaiwater:quality:1',sourceStationId:'1',name:"Station ' one",latitude:14,longitude:100,river:'river',province:'province',district:'district',source:'thaiwater-quality',sourceUrl:'https://example.test',kind:'quality' as const,availableParameters:['do' as const],lastObservedAt:'2026-12-05T10:00:00.000Z'};
const observation = {stationId:station.id,parameter:'do' as const,value:0,unit:'mg/L',observedAt:'2026-12-05T10:00:00.000Z',receivedAt:'2026-12-05T10:01:00.000Z',source:station.source,qualityFlag:null};
const snapshot = {stations:[station],observations:[observation],checkedAt:'2026-12-05T10:02:00.000Z',lastSuccessAt:'2026-12-05T10:02:00.000Z',upstreamStatus:'ok' as const,error:null,fromCache:false};

describe('ThaiWater PostgreSQL persistence', () => {
  it('keeps newer hydro metadata across instances while unioning parameters and appending older observations', async () => {
    const newerDb = await import('./thaiwater-db');
    const hydro = {...station,id:'thaiwater:hydro:1',source:'thaiwater-hydro',kind:'hydrology' as const,availableParameters:['water_level' as const]};
    try {
      await newerDb.saveWaterSnapshot({...snapshot,checkedAt:'2026-12-05T12:00:00Z',stations:[{...hydro,name:'Newest',latitude:15,longitude:101}],observations:[{...observation,stationId:hydro.id,source:hydro.source,parameter:'water_level'}]});
      vi.resetModules();
      const olderDb = await import('./thaiwater-db');
      await olderDb.saveWaterSnapshot({...snapshot,stations:[{...hydro,name:'Older',availableParameters:['discharge']}],observations:[{...observation,stationId:hydro.id,source:hydro.source,parameter:'discharge',observedAt:'2026-12-04T10:00:00Z'}]});
      const saved = await olderDb.readWaterDatabaseSnapshot();
      expect(saved!.stations[0]).toMatchObject({name:'Newest',latitude:15,longitude:101,availableParameters:['discharge','water_level']});
      expect(await olderDb.readWaterHistory({stationId:hydro.id,limit:10})).toHaveLength(2);
    } finally {
      await state.db!.exec('DELETE FROM thaiwater_observations; DELETE FROM thaiwater_stations; DELETE FROM thaiwater_snapshot_state;');
    }
  });
  it.each(['ok','failed'] as const)('keeps the newest snapshot check and its %s status/error across instances', async (status) => {
    const db = await import('./thaiwater-db');
    try {
      await db.saveWaterSnapshot({...snapshot,checkedAt:'2026-12-05T12:00:00Z',lastSuccessAt:status === 'ok' ? '2026-12-05T12:00:00Z' : null,upstreamStatus:status,error:status === 'failed' ? 'Newest failure' : null});
      vi.resetModules();
      const olderDb = await import('./thaiwater-db');
      await olderDb.saveWaterSnapshot({...snapshot,upstreamStatus:status === 'ok' ? 'failed' : 'ok',error:status === 'ok' ? 'Old failure' : null});
      expect(await olderDb.readWaterDatabaseSnapshot()).toMatchObject({checkedAt:'2026-12-05T12:00:00.000Z',upstreamStatus:status,error:status === 'failed' ? 'Newest failure' : null,lastSuccessAt:status === 'ok' ? '2026-12-05T12:00:00.000Z' : snapshot.lastSuccessAt});
    } finally {
      await state.db!.exec('DELETE FROM thaiwater_observations; DELETE FROM thaiwater_stations; DELETE FROM thaiwater_snapshot_state;');
    }
  });
  it('recovers legacy future recency from valid receipt-time observations without altering flagged history', async () => {
    const db = await import('./thaiwater-db');
    const future = {...observation,observedAt:'2077-01-01T00:00:00.000Z',value:999,qualityFlag:'future_timestamp'};
    try {
      await db.saveWaterSnapshot({...snapshot,stations:[{...station,lastObservedAt:future.observedAt}],observations:[future]});
      expect((await db.readWaterDatabaseSnapshot())!.stations[0].lastObservedAt).toBeNull();
      await state.db!.query('UPDATE thaiwater_stations SET last_observed_at=$1 WHERE id=$2', [future.observedAt,station.id]);
      await db.saveWaterSnapshot({...snapshot,observations:[observation]});
      expect((await db.readWaterDatabaseSnapshot())!.stations[0].lastObservedAt).toBe(observation.observedAt);
      expect(await db.readWaterHistory({stationId:station.id,limit:10})).toEqual([future,observation]);
    } finally {
      await state.db!.exec('DELETE FROM thaiwater_observations; DELETE FROM thaiwater_stations; DELETE FROM thaiwater_snapshot_state;');
    }
  });
  it('retains previous valid recency on empty or future-only refreshes even without stored history', async () => {
    const db = await import('./thaiwater-db');
    try {
      await db.saveWaterSnapshot(snapshot);
      await state.db!.exec('DELETE FROM thaiwater_observations');
      await db.saveWaterSnapshot({...snapshot,stations:[{...station,lastObservedAt:null}],observations:[]});
      expect((await db.readWaterDatabaseSnapshot())!.stations[0].lastObservedAt).toBe(observation.observedAt);
      await db.saveWaterSnapshot({...snapshot,stations:[{...station,lastObservedAt:'2077-01-01T00:00:00Z'}],observations:[{...observation,observedAt:'2077-01-01T00:00:00Z',qualityFlag:'future_timestamp'}]});
      expect((await db.readWaterDatabaseSnapshot())!.stations[0].lastObservedAt).toBe(observation.observedAt);
    } finally {
      await state.db!.exec('DELETE FROM thaiwater_observations; DELETE FROM thaiwater_stations; DELETE FROM thaiwater_snapshot_state;');
    }
  });
  it('accepts exactly five minutes of receipt-time skew but excludes a millisecond beyond it', async () => {
    const db = await import('./thaiwater-db');
    const boundary = {...observation,observedAt:'2026-12-05T10:06:00.000Z',qualityFlag:'suspect'};
    const invalid = {...boundary,observedAt:'2026-12-05T10:06:00.001Z'};
    try {
      await db.saveWaterSnapshot({...snapshot,stations:[{...station,lastObservedAt:invalid.observedAt}],observations:[boundary,invalid]});
      expect((await db.readWaterDatabaseSnapshot())!.stations[0].lastObservedAt).toBe(boundary.observedAt);
      await db.saveWaterSnapshot({...snapshot,checkedAt:'2026-12-06T10:02:00Z',observations:[]});
      expect((await db.readWaterDatabaseSnapshot())!.stations[0].lastObservedAt).toBe(boundary.observedAt);
      expect(await db.readWaterHistory({stationId:station.id,limit:10})).toEqual([invalid,boundary]);
    } finally {
      await state.db!.exec('DELETE FROM thaiwater_observations; DELETE FROM thaiwater_stations; DELETE FROM thaiwater_snapshot_state;');
    }
  });
  it('bulk-writes 120 stations and observations with bounded database roundtrips', async () => {
    const db = await import('./thaiwater-db');
    const stations = Array.from({length:120}, (_, i) => ({...station,id:`thaiwater:quality:bulk-${i}`,sourceStationId:`bulk-${i}`}));
    const observations = stations.map(s => ({...observation,stationId:s.id}));
    state.writes = 0;
    try {
      expect(await db.saveWaterSnapshot({...snapshot,stations,observations})).toEqual({stations:120,observations:120});
      expect(state.writes).toBeLessThanOrEqual(4);
      expect((await state.db!.query('SELECT count(*)::int AS n FROM thaiwater_observations WHERE station_id LIKE $1', ['thaiwater:quality:bulk-%'])).rows).toEqual([{n:120}]);
    } finally {
      await state.db!.exec('DELETE FROM thaiwater_observations; DELETE FROM thaiwater_stations; DELETE FROM thaiwater_snapshot_state;');
    }
  });
  it('merges duplicate station rows and retains the first receipt for duplicate observations', async () => {
    const db = await import('./thaiwater-db');
    try {
      expect(await db.saveWaterSnapshot({...snapshot,
        stations:[station,{...station,name:'Updated',availableParameters:['ph'],lastObservedAt:'2026-12-04T10:00:00Z'}],
        observations:[observation,{...observation,observedAt:'2026-12-05T17:00:00+07:00',receivedAt:'2026-12-05T11:00:00Z',value:9}],
      })).toEqual({stations:1,observations:1});
      const saved = await db.readWaterDatabaseSnapshot();
      expect(saved!.stations[0]).toMatchObject({name:'Updated',availableParameters:['do','ph'],lastObservedAt:station.lastObservedAt});
      expect(saved!.observations[0]).toMatchObject({value:0,receivedAt:observation.receivedAt});
    } finally {
      await state.db!.exec('DELETE FROM thaiwater_observations; DELETE FROM thaiwater_stations; DELETE FROM thaiwater_snapshot_state;');
    }
  });
  it('rolls back earlier batches and metadata when a later row violates a constraint', async () => {
    const db = await import('./thaiwater-db');
    await expect(db.saveWaterSnapshot({...snapshot,stations:[station],observations:[observation,{...observation,parameter:'ph',value:Infinity}]})).rejects.toThrow();
    expect(await db.readWaterDatabaseSnapshot()).toBeNull();
    expect((await state.db!.query('SELECT id FROM thaiwater_stations')).rows).toEqual([]);
  });
  it('rejects conflicting station identities and rolls back an earlier station insert', async () => {
    const db = await import('./thaiwater-db');
    try {
      await db.saveWaterSnapshot({...snapshot,observations:[]});
      await expect(db.saveWaterSnapshot({...snapshot,stations:[
        {...station,id:'thaiwater:quality:new',sourceStationId:'new'},
        {...station,sourceStationId:'changed'},
      ],observations:[]})).rejects.toThrow('ThaiWater station identity conflict');
      expect((await state.db!.query('SELECT id FROM thaiwater_stations ORDER BY id')).rows).toEqual([{id:station.id}]);
    } finally {
      await state.db!.exec('DELETE FROM thaiwater_observations; DELETE FROM thaiwater_stations; DELETE FROM thaiwater_snapshot_state;');
    }
  });
  it('persists stations and deduplicates observations preserving first receipt', async () => {
    const db = await import('./thaiwater-db');
    expect(await db.readWaterDatabaseSnapshot()).toBeNull();
    expect(await db.saveWaterSnapshot(snapshot)).toEqual({stations:1, observations:1});
    expect(await db.saveWaterSnapshot({...snapshot,stations:[{...station,availableParameters:['ph']}],observations:[{...observation,receivedAt:'2026-12-05T11:00:00Z',value:9}]})).toEqual({stations:1, observations:0});
    expect((await db.readWaterDatabaseSnapshot())!.stations[0].availableParameters).toEqual(['do','ph']);
    await state.db!.exec('DELETE FROM thaiwater_observations; DELETE FROM thaiwater_stations; DELETE FROM thaiwater_snapshot_state;');
  });
  it('filters parameter and inclusive timestamps and clamps invalid limits', async () => {
    const db = await import('./thaiwater-db');
    await db.saveWaterSnapshot({...snapshot, observations:[observation,{...observation,parameter:'ph',value:7},{...observation,observedAt:'2026-12-04T10:00:00Z',value:4}]});
    expect(await db.readWaterHistory({stationId:station.id,parameter:'do',startDate:'2026-12-05T00:00:00Z',endDate:observation.observedAt,limit:10})).toEqual([observation]);
    expect(await db.readWaterHistory({stationId:"x' OR true --",limit:10})).toEqual([]);
    await expect(db.readWaterHistory({stationId:station.id,limit:NaN})).rejects.toThrow('limit');
    await state.db!.exec('DELETE FROM thaiwater_observations; DELETE FROM thaiwater_stations; DELETE FROM thaiwater_snapshot_state;');
  });
  it('writes and reads sync logs while redacting connection-like error details', async () => {
    const db = await import('./thaiwater-db');
    await db.writeWaterSyncLog({id:'sync-1',source:'thaiwater',status:'failed',recordsFetched:2,startedAt:'2026-12-05T10:00:00Z',completedAt:'2026-12-05T10:01:00Z',errorMessage:'password=supersecret postgres://user:secret@db.example/x'});
    expect(await db.readWaterSyncLogs()).toEqual([{id:'sync-1',source:'thaiwater',status:'failed',recordsFetched:2,startedAt:'2026-12-05T10:00:00.000Z',completedAt:'2026-12-05T10:01:00.000Z',errorMessage:'[redacted] [redacted]'}]);
    await state.db!.exec('DELETE FROM thaiwater_sync_logs;');
  });
  it('backfills legacy metadata check time and re-applies migration 003 without regressing it', async () => {
    const migration = await readFile(new URL('../../migrations/003_thaiwater_metadata_order.sql', import.meta.url), 'utf8');
    const db = await import('./thaiwater-db');
    try {
      await db.saveWaterSnapshot(snapshot);
      await state.db!.exec('ALTER TABLE thaiwater_stations DROP COLUMN metadata_checked_at');
      await state.db!.exec(migration);
      expect((await state.db!.query<{checked:string}>('SELECT metadata_checked_at::text AS checked FROM thaiwater_stations')).rows[0].checked).toContain('2026-12-05 10:02:00');
      await state.db!.exec("UPDATE thaiwater_stations SET metadata_checked_at='2026-12-05T12:00:00Z'");
      await state.db!.exec(migration);
      expect((await state.db!.query<{checked:string}>('SELECT metadata_checked_at::text AS checked FROM thaiwater_stations')).rows[0].checked).toContain('2026-12-05 12:00:00');
    } finally {
      await state.db!.exec('DELETE FROM thaiwater_observations; DELETE FROM thaiwater_stations; DELETE FROM thaiwater_snapshot_state;');
    }
  });
  it('applies the migration repeatedly without destroying existing station data', async () => {
    await state.db!.query(`INSERT INTO thaiwater_stations
      (id,source_station_id,name,river,province,district,source,source_url,kind,available_parameters)
      VALUES ('migration-test','1','test','','','','test','https://example.test','quality',ARRAY['do'])`);
    await state.db!.exec(sql);
    expect((await state.db!.query('SELECT id FROM thaiwater_stations')).rows).toEqual([{id:'migration-test'}]);
    await state.db!.query('DELETE FROM thaiwater_stations');
  });
});
