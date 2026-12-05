-- Application safeguard only; not a ThaiWater provider quota.
CREATE TABLE IF NOT EXISTS public.thaiwater_api_budget (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  window_start timestamptz NOT NULL,
  request_count integer NOT NULL CHECK (request_count >= 0)
);
ALTER TABLE public.thaiwater_api_budget ENABLE ROW LEVEL SECURITY;
-- The runtime role owns the table and uses the atomic upsert below. No API credentials are stored.
