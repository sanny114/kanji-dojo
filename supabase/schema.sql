-- Supabase project: kanji-dojo (ref: ejtgwrslbhuqlywipenw, ap-northeast-1)
-- このマイグレーションは適用済み（init_kanji_dojo）。参照用。

create table public.kids (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 20),
  color text not null default '#ff5d73',
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create index kids_owner_idx on public.kids(owner);

create table public.kid_state (
  kid_id uuid primary key references public.kids(id) on delete cascade,
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  srs jsonb not null default '{}'::jsonb,
  passed jsonb not null default '{}'::jsonb,
  chars jsonb not null default '["fude"]'::jsonb,
  days jsonb not null default '{}'::jsonb,
  correct int not null default 0,
  client_ts bigint not null default 0,
  updated_at timestamptz not null default now()
);
create index kid_state_owner_idx on public.kid_state(owner);

create table public.activity_log (
  id bigint generated always as identity primary key,
  client_id uuid not null unique,
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kid_id uuid not null references public.kids(id) on delete cascade,
  at timestamptz not null,
  mode text not null check (mode in ('write','trace','review','bushu','yomi','okuri','douon')),
  kanji text,
  correct boolean not null
);
create index activity_log_kid_at_idx on public.activity_log(kid_id, at);
create index activity_log_owner_idx on public.activity_log(owner);

alter table public.kids enable row level security;
alter table public.kid_state enable row level security;
alter table public.activity_log enable row level security;

create policy kids_own on public.kids for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
create policy kid_state_own on public.kid_state for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()) and exists (select 1 from public.kids k where k.id = kid_id and k.owner = (select auth.uid())));
create policy activity_select on public.activity_log for select to authenticated
  using (owner = (select auth.uid()));
create policy activity_insert on public.activity_log for insert to authenticated
  with check (owner = (select auth.uid()) and exists (select 1 from public.kids k where k.id = kid_id and k.owner = (select auth.uid())));

create view public.daily_summary with (security_invoker = on) as
select k.name as kid, (a.at at time zone 'Asia/Tokyo')::date as day, a.mode,
       count(*) as answers, count(*) filter (where a.correct) as correct
from public.activity_log a join public.kids k on k.id = a.kid_id
group by 1,2,3;

create view public.kanji_weakness with (security_invoker = on) as
select k.name as kid, a.kanji, count(*) as answers, count(*) filter (where not a.correct) as misses,
       max(a.at) as last_at
from public.activity_log a join public.kids k on k.id = a.kid_id
where a.kanji is not null
group by 1,2;

grant select, insert, update, delete on public.kids, public.kid_state to authenticated;
grant select, insert on public.activity_log to authenticated;
grant select on public.daily_summary, public.kanji_weakness to authenticated;
revoke all on public.kids, public.kid_state, public.activity_log, public.daily_summary, public.kanji_weakness from anon;
