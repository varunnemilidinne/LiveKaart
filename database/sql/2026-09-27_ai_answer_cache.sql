-- Saved assistant answers, reused for repeated questions (backend/ai_gateway.py).
-- The key covers schema version, prompt version, scope, language, intent and
-- the normalized question. An answer is reused only while catalog_version (a
-- hash of every product, active deal and store row, read at the start of the
-- request) still matches, and until expires_at (24 h). Actions and personal
-- requests are never saved. No user ids: only answers without a personal action
-- are saved. Server-only: row-level security on with no policies, and no
-- grants to the public API roles.
create table if not exists ai_answer_cache (
  key             text primary key,          -- sha256 of prompt version, intent and normalized question
  question        text not null,             -- first wording seen
  norm            text not null,             -- normalized form: lowercase, no filler words, sorted
  intent          text,
  language        text,                      -- latin, hi, te, ta: answers in different scripts never collide
  scope           text not null default 'global', -- market or store scope once answers depend on location
  schema_version  text not null,             -- /chat answer JSON shape
  catalog_version text not null,             -- read at the start of the request that produced the answer
  prompt_version  text not null,
  answer          jsonb not null,
  rag             jsonb,                     -- keywords, candidate ids and counts, for the dashboard and evals
  provenance      jsonb,                     -- products given, keywords, versions, model, generated_at
  validation      jsonb,                     -- checks passed before saving (schema, action, prices, products, stores)
  model           text,
  input_tokens    int,
  output_tokens   int,
  cost            numeric,                   -- USD of the call that produced it: what each reuse saves
  hits            int not null default 0,
  created_at      timestamptz not null default now(),
  last_hit_at     timestamptz,
  expires_at      timestamptz not null
);
create index if not exists ai_answer_cache_expires_idx on ai_answer_cache (expires_at);
alter table ai_answer_cache enable row level security;
revoke all on ai_answer_cache from anon, authenticated;
