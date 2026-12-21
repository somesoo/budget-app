-- A plan for a calendar year, one row per year, saved so it can be revisited
-- and changed as the year goes. The numbers the year screen shows are worked
-- out in the app (src/lib/yearPlan.ts) from the history, the regular costs
-- and the goals; what's stored here is only what can't be worked out:
--
-- people        per person: the month they turn 26, the month their student
--               status ends, what kind of contract they're paid on. In Poland
--               these change net pay (the PIT relief for the young, no ZUS on
--               a student's contract of mandate), so the year screen asks for
--               the new pay at those months.
-- income_steps  net pay per person from a month on: a raise, pay after
--               turning 26, a new job. The latest step before a month wins.
-- raise_save_share  of the extra pay a raise brings, the percent planned to
--               be saved rather than spent.
-- inflation     expected rise in prices over the year, percent.
-- adjustments   one-off changes to a month the history can't know about:
--               { month, category_id (null: not tied to a category), amount, note }.
create table if not exists public.year_plans (
  year             integer     not null,
  inflation        numeric(5, 2) not null default 4,
  raise_save_share integer     not null default 50,
  people           jsonb       not null default '[]'::jsonb,
  income_steps     jsonb       not null default '[]'::jsonb,
  adjustments      jsonb       not null default '[]'::jsonb,
  note             text,
  updated_at       timestamptz not null default now(),
  constraint year_plans_pkey primary key (year),
  constraint year_plans_year_check check (year between 2000 and 2100),
  constraint year_plans_inflation_check check (inflation between -20 and 50),
  constraint year_plans_raise_save_share_check check (raise_save_share between 0 and 100)
);

alter table public.year_plans enable row level security;
drop policy if exists "signed in full access year_plans" on public.year_plans;
create policy "signed in full access year_plans" on public.year_plans
  for all to authenticated using (true) with check (true);
alter table public.year_plans replica identity full;

do $$
begin
  alter publication supabase_realtime add table public.year_plans;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;
