-- Track source check time independently of observation time and database write time.
BEGIN;
ALTER TABLE public.thaiwater_stations ADD COLUMN IF NOT EXISTS metadata_checked_at timestamptz;
UPDATE public.thaiwater_stations SET metadata_checked_at = state.checked_at
FROM public.thaiwater_snapshot_state AS state
WHERE metadata_checked_at IS NULL AND state.id = true;
COMMIT;
