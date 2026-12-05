# ThaiWater verification report

Local verification only; no Git push/deployment or remote PostgreSQL is claimed. See `thaiwater-implementation.md` for complete architecture, routes, official URLs, environment and deployment requirements.

## Executed gates

- `npm test`: 135 tests passed across 32 test files before addition of explicitly gated real-source persistence smoke. Covers original application behavior, parser/schema/time/units, stale state, failures, authorization, SQL atomic budgets, cross-instance metadata ordering, fallback-version isolation and deduplication. Final rerun: 135 passed, 1 intentionally gated live-source test skipped in the default offline suite; that live test was separately executed and passed against the real source.
- `npx tsc --noEmit`: passed.
- `npm run build`: production compilation/typecheck/static generation passed; station page plus water quality/level/discharge/history/status/cron routes present.
- `TEST_BASE_URL=http://localhost:3126 node scripts/verify-thaiwater.cjs`: passed against a production-mode local server accessing actual current ThaiWater APIs. Local runtime temporarily used the official website guest header, never persisted; this does not authorize third-party production reuse. Explicit non-Vercel single-process request budget used; no production shared DB bypass.
- `TEST_BASE_URL=http://localhost:3126 node scripts/verify-thaiwater-ui.cjs`: passed at widths 390 and 1440; filters, station details, provider-backed history chart and station permalink; no page errors or horizontal overflow. DOM/geometry checks, not a claim of human visual review.
- `TEST_BASE_URL=http://localhost:3126 npx vitest run scripts/live-thaiwater-persistence.test.ts`: passed using 84 actual stations, 263 actual latest observations and 67 actual historical salinity observations. Real normalized values inserted into PostgreSQL-compatible PGlite engine via production adapter, reinserted, read back; no duplicates and original first receipt preserved. Not a remote managed PostgreSQL/Supabase test.
- `npm run db:migrate` without a connection: exited 1 with `DATABASE_URL is required; no migration was applied`, as intended. No remote migration was fabricated.
- `git diff --check`: passed; Git reports line-ending notices only. Local changed/new text scan found no hardcoded credential values.

## Real API snapshot

API smoke checked at `2026-12-05T15:09:32.332Z` (Asia/Bangkok display handled by UI):

| Category | Normalized stations shown | Observations returned | Province names represented | Latest valid source observation |
|---|---:|---:|---:|---|
| Current quality | 84 | 263 | 45 | 2026-12-05T15:00:00Z |
| Current level | 857 | 857 | 77 | 2026-12-05T14:50:00Z |
| Current discharge (stations with actual discharge) | 260 | 520 (level + discharge) | 57 | 2026-12-05T14:00:00Z |

Counts change with upstream updates. Raw discharge map had additional stations with null discharge; they are not counted as stations with a flow measurement. Recent source time is not an uptime/live or quality certificate. 70/84 quality stations exceeded the configured application 180-minute display threshold at this fetch; 14 were UNKNOWN and none were labeled LIVE. API returns retained future-dated upstream values flagged, excludes them from confirmed recency and does not rewrite them into current values.

Other real graph checks exercised salinity (g/L), level (m MSL), and discharge (m³/s). Empty parameter data and null points are not synthesized. Current checked quality parameters: DO, pH, temperature, salinity. EC/turbidity missing from current verified map; not invented.

## Security review and remaining gates

Initial independent review identified public credentialed-proxy budgeting, cross-instance metadata regression, future-observation recency poisoning and fallback version mixing. Added focused SQL/pure tests and fixes; independent follow-up review found no remaining security/logic blockers in those four fixes and separately ran 41 focused tests across seven files successfully. Migrations 003/004 must be applied before those database protections can be relied on. Shared request budgets fail closed when database is not configured on Vercel.

`npm audit --json` reported 9 dependency advisories (4 moderate, 3 high, 2 critical) across the existing Next/Zod/Vitest/transitive toolchain. Suggested remediation includes major upgrades. This integration does not silently perform a framework/test-framework major upgrade; dependency security remediation is a remaining release consideration, not a passed security audit.

Not verified: authorized production key/redistribution terms, actual provider polling quota/cadence, remote PostgreSQL/Supabase connection, Vercel runtime/current-source access, hosted cron success or an all-station historical backfill. Scheduled sync is latest-only; verified history is queried/persisted on demand. Official-standard compliance cannot be assigned to waterbodies without class/method evidence; no drinking-water or contamination claims are made.
