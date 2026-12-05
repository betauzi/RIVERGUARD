# ThaiWater database persistence

> For the current full integration, shared request budget, migration runner and deployment requirements, see [thaiwater-implementation.md](thaiwater-implementation.md). This note describes the earlier adapter/persistence phase.

The database adapter in `src/lib/thaiwater-db.ts` is server-only. It uses `pg.Pool` and reads `DATABASE_URL` at runtime; it never falls back to memory or silently mocks a missing database. The application owner must add `pg` and `@types/pg` to the project dependencies.

## Setup

1. Set `DATABASE_URL` in the server runtime (the value is never logged).
2. Apply `migrations/001_thaiwater.sql` with a privileged migration role.
3. Grant the runtime role access to the four `public.thaiwater_*` tables. The migration revokes browser-facing `PUBLIC`, `anon`, and `authenticated` access and enables RLS; the server role must be granted deliberately by the deployment owner.

The migration is additive and safe to re-run. It does not drop or truncate tables.

## Stored data

- `thaiwater_stations`: normalized station metadata, with stable application `id` and a unique `(source, source_station_id)` identity.
- `thaiwater_observations`: append-only normalized readings. The primary key `(station_id, parameter, observed_at, source)` makes repeated upstream snapshots idempotent. `ON CONFLICT DO NOTHING` preserves the first `received_at` and original value.
- `thaiwater_snapshot_state`: one row describing the latest atomically persisted snapshot status.
- `thaiwater_sync_logs`: bounded sync-run records. Error messages are truncated and connection-like values are redacted before storage/readback.

All timestamps are `timestamptz` and are returned as UTC ISO strings. Reads use parameterized SQL. Snapshot writes run in one transaction; a station, observation, or metadata failure rolls the whole write back.

## API

- `databaseConfigured()` is synchronous and reports whether a non-empty `DATABASE_URL` exists.
- `saveWaterSnapshot(snapshot)` returns inserted station/observation counts. Existing station rows are updated; duplicate observations are ignored.
- `readWaterHistory({stationId, parameter?, startDate?, endDate?, limit})` returns newest-first readings and validates query dates/limits. Limits are capped at 10,000.
- `readWaterDatabaseSnapshot()` returns the latest persisted snapshot or `null` before the first successful write.
- `readWaterSyncLogs(limit?)` returns newest-first sync logs, capped at 1,000.
- `writeWaterSyncLog(log)` upserts a sync log by id.

## Local verification

The integration test uses `@electric-sql/pglite` only as a dev/test dependency to execute the real migration and SQL behavior without external credentials. It verifies migration re-application, station persistence, observation deduplication and first-received preservation, filtered history, SQL-parameter safety, snapshot reads, log redaction, and validation. Production still requires `pg` plus a real PostgreSQL-compatible `DATABASE_URL`.
