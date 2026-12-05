-- Apply with a privileged migration role. Safe to re-run; no destructive DDL.
BEGIN;
CREATE TABLE IF NOT EXISTS public.thaiwater_stations (
  id text PRIMARY KEY,
  source_station_id text NOT NULL,
  name text NOT NULL,
  latitude double precision CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision CHECK (longitude BETWEEN -180 AND 180),
  river text NOT NULL DEFAULT '',
  province text NOT NULL DEFAULT '',
  district text NOT NULL DEFAULT '',
  source text NOT NULL,
  source_url text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('quality','hydrology')),
  available_parameters text[] NOT NULL DEFAULT '{}',
  last_observed_at timestamptz,
  UNIQUE (source, source_station_id),
  CHECK (available_parameters <@ ARRAY['do','ph','ec','temperature','turbidity','salinity','tds','water_level','discharge']::text[])
);
CREATE TABLE IF NOT EXISTS public.thaiwater_observations (
  station_id text NOT NULL REFERENCES public.thaiwater_stations(id),
  parameter text NOT NULL CHECK (parameter IN ('do','ph','ec','temperature','turbidity','salinity','tds','water_level','discharge')),
  value double precision NOT NULL CHECK (value NOT IN ('NaN'::float8,'Infinity'::float8,'-Infinity'::float8)),
  unit text NOT NULL,
  observed_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL,
  source text NOT NULL,
  quality_flag text,
  PRIMARY KEY (station_id, parameter, observed_at, source)
);
CREATE INDEX IF NOT EXISTS thaiwater_observations_history_idx
  ON public.thaiwater_observations (station_id, observed_at DESC);
CREATE INDEX IF NOT EXISTS thaiwater_observations_latest_idx
  ON public.thaiwater_observations (station_id, parameter, source, observed_at DESC);
CREATE TABLE IF NOT EXISTS public.thaiwater_sync_logs (
  id text PRIMARY KEY,
  source text NOT NULL,
  status text NOT NULL CHECK (status IN ('ok','failed','running')),
  records_fetched integer NOT NULL CHECK (records_fetched >= 0),
  started_at timestamptz NOT NULL,
  completed_at timestamptz,
  error_message text
);
CREATE INDEX IF NOT EXISTS thaiwater_sync_logs_started_idx ON public.thaiwater_sync_logs (started_at DESC);
-- Singleton metadata is committed atomically with a snapshot. History remains append-only.
CREATE TABLE IF NOT EXISTS public.thaiwater_snapshot_state (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  checked_at timestamptz NOT NULL,
  last_success_at timestamptz,
  upstream_status text NOT NULL CHECK (upstream_status IN ('ok','failed')),
  error_message text
);
-- No direct browser access. Use a privileged server-only DATABASE_URL role.
ALTER TABLE public.thaiwater_stations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.thaiwater_observations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.thaiwater_sync_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.thaiwater_snapshot_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.thaiwater_stations, public.thaiwater_observations,
  public.thaiwater_sync_logs, public.thaiwater_snapshot_state FROM PUBLIC;
DO $$
DECLARE browser_role text;
BEGIN
  FOREACH browser_role IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = browser_role) THEN
      EXECUTE format('REVOKE ALL ON TABLE public.thaiwater_stations, public.thaiwater_observations, public.thaiwater_sync_logs, public.thaiwater_snapshot_state FROM %I', browser_role);
    END IF;
  END LOOP;
END $$;
COMMIT;
