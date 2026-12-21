-- Payments from last year the year screen asked about ("will this come
-- again?") and that were answered "no, a one-off": they stop being asked.
-- Each is "<category_id>:<note, normalized>" (src/lib/patterns.ts
-- normalizeNote), the same key the year plan finds them by.
alter table public.year_plans
  add column if not exists dismissed jsonb not null default '[]'::jsonb;
