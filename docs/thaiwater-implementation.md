# ThaiWater integration — implemented scope and deployment

## Status

The existing Next.js project is extended; Zenodo/laboratory, IWIS/HII, assessment and LINE routes are retained. New code is in `src/lib/thaiwater-*`, `src/components/WaterMonitoring.tsx`, new water routes and `/stations/[id]`. The original map stays available separately. No synthetic stations or measurements are emitted by the new production adapter. Test fixtures are confined to test files.

**A working local current-API verification is not a deployed Vercel integration.** Production PostgreSQL, API authorization and a scheduled job have not been provisioned by this change. No Git commit/push is performed.

## Verified official HTTP sources

| Purpose | Actual endpoint | Access | Tested schema |
|---|---|---|---|
| Legacy latest quality (default fallback) | `https://api-v3.thaiwater.net/api/v1/thaiwater30/provinces/waterquality?data_limit=200` | No key observed | `data.result`, `data.data[]` |
| Current quality map | `https://twa-api-public.thaiwater.net/v2/waterquality` | `x-api-key` | province-keyed GeoJSON FeatureCollections |
| Current water level map | `https://twa-api-public.thaiwater.net/v2/waterlevel` | `x-api-key` | province-keyed GeoJSON FeatureCollections |
| Current discharge map | `https://twa-api-public.thaiwater.net/v2/waterlevel-discharge` | `x-api-key` | same; `waterlevelDischarge` can be null |
| Quality history | `https://twa-api-public.thaiwater.net/data/platform/v1/public/waterquality/graph` | `x-api-key` | `data[]` with `datetime`, `value`; unit in `graphMetadata` |
| Level/discharge history | `https://twa-api-public.thaiwater.net/data/platform/v1/public/water_level/graph` | `x-api-key` | `data[]`, units in `graphMetadata` |

Graph query fields observed from official frontend and responses: `stationId`, `measurementName`, `startDatetime`, `endDatetime`, `graphType=hourly`. Names verified: quality `do`, `ph`, `temp`, `salinity`; hydrology `waterlevel_msl`, `discharge`. Adapter accepts bounded UTC ISO8601 inputs and renders Asia/Bangkok. Only request parameters that actually occur in station metadata. Missing/null graph points are not interpolated; chart lines break at provider-null timestamps and large gaps. Requests are bounded to 31 days and 500 returned observations. Supported date span is an application limit, **not proof of provider retention**.

No-header current API probes returned 401. The public website supplied a guest header during local research; its value was used only transiently, never committed or written to environment files. A website-visible guest key is not a grant for third-party production reuse. Obtain an authorized key, permitted scope, redistribution terms and limits from ThaiWater/HII via official contact channels; enter it into the hosting secret store, never into chat or `NEXT_PUBLIC_*`.

`https://standard.thaiwater.net/` was accessible and describes data interchange standards; it is not treated as a working endpoint catalog. See `thaiwater-api-research.md` and source evidence artifacts for discovery details. No documented production rate limit, authoritative update cadence, historical retention guarantee, station uptime SLA, or blanket redistribution license was verified. No global pagination contract was verified; the legacy `data_limit=200` request is not a completeness guarantee. CORS permits `*` in checked current HTTP responses, but all application access remains server-side to protect secrets and control requests.

## Actual parameters and coverage

Current quality snapshot includes DO (mg/L), pH (pH scale), temperature (°C), salinity (g/L). Not every station has all values. EC and turbidity were not verified in these responses and are not invented or plotted. Legacy quality can additionally expose conductivity and TDS; their presence depends on that source/version. Hydrology includes water level in m MSL and discharge in m³/s; never derive discharge from water level.

Local verification snapshots initially returned 84 quality stations, 858 normalized level stations and 362 discharge stations (including stations whose discharge is null); numbers vary by fetch and are recorded by the verification scripts. Raw counts and normalized valid-coordinate counts can differ; check per-response metrics instead of assuming station totals are fixed. Quality coverage in Chiang Rai was empty in the checked source; four medium dams there are not substituted as quality stations. No map coverage is a water-safety certificate.

## Freshness and analysis

Source local timestamps without offsets are interpreted as Asia/Bangkok and normalized to UTC. Original observation time and HTTP receipt/check time are separate. Future-dated readings are retained with a quality flag, excluded from confirmed recency, and never silently rewritten. INVALID units, missing timestamp/coordinates, null/sentinel values and malformed payloads do not produce invented measurements.

- `LIVE`: deliberately not emitted because authoritative near-real-time cadence was not verified.
- `UNKNOWN`: otherwise recent data whose freshness cannot be certified.
- `DELAYED`: observation exceeds configured application-age threshold.
- `OFFLINE`: fetch failed; retained data still shows its original observation time.
- `HISTORICAL`: archived/chart observations.

The default `THAIWATER_FRESHNESS_MINUTES=180` is an application display threshold, not provider cadence. Cached data never acquires a fabricated newer observation time. The five requested alert categories are represented but Warning/Critical must not be fabricated without applicable evidence. Current automatic detection can request Monitoring for suspect pH/sensor values and large historical change, but this is **not** proof of pollution or statutory noncompliance. DO class criteria use percentile/method/water-class restrictions; isolated telemetry cannot certify compliance. No class mapping is assigned without an official waterbody determination. Where applicable criterion/class is missing, status is `Insufficient Data`/`Insufficient standard data`. See `thaiwater-analysis-references.md` for official PCD sources and assessment restrictions. Drinking-water safety is never inferred.

## PostgreSQL / Supabase

New production dependency: `pg`; dev tests use PostgreSQL-compatible PGlite SQL engine. Set `DATABASE_URL` to an actual PostgreSQL/Supabase pooler connection string. Server-only environment, no service key/client database access. Default driver TLS verification is retained; supply a trusted CA if the hosting connection requires one, never disable certificate verification.

Run `npm run db:migrate` **after securely configuring DATABASE_URL in the shell**. Migration runner applies the migration SQL files transactionally/idempotently. The migration names use a ThaiWater prefix to avoid overwriting existing laboratory schemas:

- `thaiwater_stations` = requested water_stations
- `thaiwater_observations` = requested water_observations
- `thaiwater_sync_logs` = requested data_sync_logs
- `thaiwater_snapshot_state` = retained last-fetch state

Station identity is version + category + provider station ID; level/discharge share canonical hydrology identity. Observation uniqueness is `(station_id, parameter, observed_at, source)`; original first receipt is retained on repeated ingestion. Coordinates, units, UTC timestamps, source/provenance, original values and quality flags persist. Indexes cover station/parameter/time and province. RLS is enabled with no public policies and no anonymous grants. Server runtime must use a role with appropriate restricted backend access.

Migrations also add created/updated metadata and monotonically ordered station/snapshot metadata; late-arriving older syncs cannot replace newer metadata. Actual SQL migration, deduplication, rollback and fallback are exercised in PGlite tests, not a fabricated API/DB response. **A live remote PostgreSQL connection, production DB provisioning and production cron execution are not verified in this environment.**

Without a configured DB, live credential-free legacy quality still works; no persistent local history is claimed. Current authenticated public proxy calls require the shared database request budget. A single-process local/self-host test may explicitly opt into `THAIWATER_SINGLE_INSTANCE=true` when not on Vercel; this is not a Vercel workaround. The budget is an application safeguard (default 30 credentialed upstream attempts/hour), not a discovered provider quota. DB failures fail closed for credentialed calls; existing retained/cached data remains labeled.

## API routes and compatibility

- `GET /api/stations?source=thaiwater` (existing no-source Zenodo shape remains unchanged)
- `GET /api/stations/[id]` supports existing lab IDs and canonical `thaiwater:...` IDs
- `GET /api/water-quality` and `/api/water-quality/latest`
- `GET /api/water-quality/history?station_id=...&parameter=...&start_date=...&end_date=...&limit=...`
- `GET /api/water-level`
- `GET /api/water-discharge`
- `GET /api/data-status` (policy, database state, logs; does not force all source fetches)
- `POST /api/admin/sync/thaiwater`, `GET /api/cron/thaiwater`

Latest filters: `province` (exact source province name), `station_id`, `parameter`, `limit`. Date filters belong to history; latest requests with dates return 400 rather than pretending to retrieve older data. Invalid or unsupported query parameters return 400. Station/latest payloads retain source time, source URL, check/success time, limitations and error state. Credentials/raw connection errors are never returned. History fallback merges only real DB points, never fills missing times with synthesized values.

## Synchronization and Vercel deployment

1. Keep the existing project and Vercel root `E:\RIVERGUARD`; user pushes to Git themselves.
2. Configure server `DATABASE_URL`, `THAIWATER_API_VERSION=v2`, authorized `THAIWATER_API_KEY`, and a high-entropy `CRON_SECRET` (at least 24 characters). Optional freshness/cache thresholds and the app request budget are described in `.env.example`/source; timeouts and retries are bounded in the client.
3. Run migrations and verify `/api/data-status`; do not claim history persistence merely because the page renders.
4. Verify latest endpoints and station/history responses on Vercel itself, not only locally. Without current API access, legacy quality remains an explicit limited alternative, not fabricated level/discharge/history.
5. Obtain provider cadence/quota first. Then explicitly set `THAIWATER_SYNC_ENABLED=true` and `THAIWATER_PROVIDER_MIN_INTERVAL_MINUTES` (application minimum 15 minutes); cron refuses to run without operator configuration and database. These are operator-confirmed values, never defaults asserted as official limits.
6. Configure a Vercel Cron or external scheduler to call `/api/cron/thaiwater` with `Authorization: Bearer <CRON_SECRET>` at the approved interval. No new cron schedule is activated automatically. Plan frequency/runtime limits apply; cron is not a guarantee of real-time data. Keep existing unrelated cron behavior intact.
7. Sync acquires a PostgreSQL advisory lock, checks last attempts to avoid overlapping/rate-too-soon jobs, fetches metadata/latest categories, persists normalized actual observations and logs. History is loaded and persisted on demand through verified graph endpoints, not by an automatic all-station historical backfill; **do not interpret latest polling as a complete historical backfill**. Source failures do not delete retained data. Partial success is reported and logged.

Browser refresh is manual; source fetches use bounded process cache and retry with backoff. Serverless process cache is not durable or a globally shared provider quota. Shared SQL request budgets cover credentialed upstream attempts including retries. No sample `vercel.json` frequency is promoted as an official polling recommendation.

## Verification artifacts

Run `npm test`, `npm run build`, `TEST_BASE_URL=http://localhost:<port> node scripts/verify-thaiwater.cjs` and `node scripts/verify-thaiwater-ui.cjs` (same base variable). API smoke covers quality/level/discharge, timestamps, coordinates, units, real history, error 400/401/503/404 and legacy compatibility. UI smoke covers 390px and 1440px, filters, map marker labels, station details, history, station permalink, browser errors, and horizontal overflow. Artifacts under `artifacts/` are local verification outputs and ignored by Git. No screenshot-based visual judgment is claimed; DOM, browser errors and geometry were exercised.

Known remaining deployment requirements: authorized production API access/terms, remote DB credentials/provisioning, approved polling cadence and actual Vercel verification. CCTV/reservoir endpoints are not integrated into quality because they do not provide the requested chemistry evidence.
