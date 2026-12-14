-- Venus Tanks leaderboard for Supabase.
-- Run this once in the SQL editor of an existing Supabase project (no new project needed),
-- then put the project URL and the anon (public) key into tanks.html.

create table if not exists public.venus_tanks_scores (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  name        text not null check (char_length(name) between 1 and 16),
  score       integer not null check (score between 1 and 10000000),
  mission     integer not null check (mission between 1 and 1000),
  mode        text not null default 'solo' check (mode in ('solo', 'coop')),
  kills       integer not null default 0 check (kills between 0 and 10000),
  duration_s  integer not null default 0 check (duration_s between 0 and 360000)
);

create index if not exists venus_tanks_scores_rank on public.venus_tanks_scores (mode, score desc);

alter table public.venus_tanks_scores enable row level security;

-- Anyone may read the leaderboard.
drop policy if exists "venus tanks read" on public.venus_tanks_scores;
create policy "venus tanks read" on public.venus_tanks_scores
  for select to anon using (true);

-- Anyone may add a score, but only plausible ones:
-- at most 15,000 points per mission reached and at least 5 seconds of play per mission.
drop policy if exists "venus tanks insert" on public.venus_tanks_scores;
create policy "venus tanks insert" on public.venus_tanks_scores
  for insert to anon
  with check (score <= mission * 15000 and duration_s >= mission * 5);

-- No update or delete policies: scores cannot be changed from the browser.
