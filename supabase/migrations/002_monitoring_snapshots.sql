-- Service-role-only snapshot store: public clients must use sanitized Next.js routes.
create table if not exists public.monitoring_snapshots (
 id text primary key check (id = 'latest'),
 payload jsonb not null,
 updated_at timestamptz not null default now()
);
alter table public.monitoring_snapshots enable row level security;
revoke all on public.monitoring_snapshots from anon, authenticated;
grant all on public.monitoring_snapshots to service_role;
