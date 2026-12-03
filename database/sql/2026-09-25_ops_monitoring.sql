-- Production health dashboard (/admin/ops) storage.
-- Run once in the LiveKaart Supabase project: SQL Editor -> paste -> Run.
-- Only adds new tables; nothing existing is changed. Safe to run twice.
--
-- Row-level security is on with NO policies, so the public (anon) key and
-- logged-in users cannot read or write these tables. Only the backend,
-- which connects as the database owner, can.

create table if not exists ops_events (
  id       bigserial primary key,
  ts       timestamptz not null default now(),
  source   text not null,          -- api | web | ios | android | probe
  kind     text not null,          -- req | fetch | page | screen | vital | error | beat | search | ai | voice | action | start | probe
  name     text,
  path     text,
  status   int,
  dur_ms   real,
  value    real,
  session  text,                   -- random id per app launch or browser tab; never a user id
  trace    text,
  meta     jsonb
);
create index if not exists ops_events_ts_idx        on ops_events (ts desc);
create index if not exists ops_events_kind_ts_idx   on ops_events (kind, ts desc);
create index if not exists ops_events_trace_idx     on ops_events (trace) where trace is not null;
alter table ops_events enable row level security;

create table if not exists ops_snapshots (
  id          bigserial primary key,
  created_at  timestamptz not null default now(),
  summary     jsonb not null,
  report      jsonb
);
alter table ops_snapshots enable row level security;

create table if not exists ops_test_results (
  id          bigserial primary key,
  created_at  timestamptz not null default now(),
  suite       text not null,
  passed      int not null default 0,
  failed      int not null default 0,
  total       int not null default 0,
  data        jsonb
);
create index if not exists ops_test_results_suite_idx on ops_test_results (suite, created_at desc);
alter table ops_test_results enable row level security;

create table if not exists ops_kv (
  key         text primary key,
  value       jsonb,
  updated_at  timestamptz not null default now()
);
alter table ops_kv enable row level security;

-- Make sure the public roles hold no grants on these tables.
revoke all on ops_events, ops_snapshots, ops_test_results, ops_kv from anon, authenticated;

-- Optional, for the "Average DB query" and "Slowest queries" rows:
create extension if not exists pg_stat_statements;
