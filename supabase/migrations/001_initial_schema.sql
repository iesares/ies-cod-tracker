-- IES COD Tracker: initial schema
-- Run in the Supabase SQL Editor for a new project.

create extension if not exists pgcrypto;

create type public.ies_role as enum ('owner','admin','statistician','manager','player');
create type public.game_mode as enum ('hardpoint','search_and_destroy','hijack');
create type public.match_status as enum ('draft','submitted','under_review','approved','rejected');
create type public.award_period_type as enum ('weekly','seasonal');

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  created_at timestamptz not null default now()
);

insert into public.organizations (name, slug)
values ('IES Esports','ies')
on conflict (slug) do nothing;

create table public.user_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  role public.ies_role not null default 'player',
  created_at timestamptz not null default now(),
  primary key (user_id, organization_id)
);

create table public.players (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  user_id uuid references auth.users(id) on delete set null,
  gamertag text not null,
  normalized_gamertag text generated always as (lower(trim(gamertag))) stored,
  display_name text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (organization_id, normalized_gamertag),
  unique (id, organization_id)
);

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  name text not null,
  slug text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (organization_id, slug),
  unique (id, organization_id)
);

create table public.roster_memberships (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  team_id uuid not null,
  player_id uuid not null,
  role_label text,
  starts_on date not null default current_date,
  ends_on date,
  created_at timestamptz not null default now(),
  foreign key (team_id, organization_id) references public.teams(id, organization_id),
  foreign key (player_id, organization_id) references public.players(id, organization_id),
  check (ends_on is null or ends_on >= starts_on)
);

create unique index one_active_team_per_player
on public.roster_memberships(player_id)
where ends_on is null;

create table public.seasons (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  name text not null,
  starts_on date not null,
  ends_on date not null,
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  unique (id, organization_id),
  check (ends_on >= starts_on)
);

create unique index one_active_season_per_org
on public.seasons(organization_id) where is_active = true;

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  season_id uuid,
  team_id uuid,
  opponent_name text not null,
  played_at timestamptz not null,
  series_format text,
  team_series_wins integer not null default 0 check (team_series_wins >= 0),
  opponent_series_wins integer not null default 0 check (opponent_series_wins >= 0),
  status public.match_status not null default 'draft',
  submitted_by uuid references auth.users(id),
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  foreign key (season_id, organization_id) references public.seasons(id, organization_id),
  foreign key (team_id, organization_id) references public.teams(id, organization_id),
  unique (id, organization_id)
);

create table public.match_maps (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  match_id uuid not null,
  map_number integer not null check (map_number > 0),
  mode public.game_mode not null,
  map_name text,
  team_round_or_map_wins integer,
  opponent_round_or_map_wins integer,
  team_won boolean,
  created_at timestamptz not null default now(),
  foreign key (match_id, organization_id) references public.matches(id, organization_id),
  unique (match_id, map_number),
  unique (id, organization_id)
);

create table public.player_map_stats (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  match_id uuid not null,
  match_map_id uuid not null,
  player_id uuid not null,
  team_id uuid,
  kills integer not null default 0 check (kills >= 0),
  deaths integer not null default 0 check (deaths >= 0),
  assists integer not null default 0 check (assists >= 0),
  score integer not null default 0 check (score >= 0),
  damage integer not null default 0 check (damage >= 0),
  objective_time_seconds integer not null default 0 check (objective_time_seconds >= 0),
  plants integer not null default 0 check (plants >= 0),
  defuses integer not null default 0 check (defuses >= 0),
  captures integer not null default 0 check (captures >= 0),
  extracted_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (match_id, organization_id) references public.matches(id, organization_id),
  foreign key (match_map_id, organization_id) references public.match_maps(id, organization_id),
  foreign key (player_id, organization_id) references public.players(id, organization_id),
  foreign key (team_id, organization_id) references public.teams(id, organization_id),
  unique (match_map_id, player_id)
);

create table public.screenshot_uploads (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  match_id uuid,
  storage_path text not null,
  original_filename text,
  uploaded_by uuid references auth.users(id),
  uploaded_at timestamptz not null default now(),
  foreign key (match_id, organization_id) references public.matches(id, organization_id)
);

create table public.stat_reviews (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  screenshot_id uuid not null references public.screenshot_uploads(id) on delete cascade,
  extracted_payload jsonb not null default '{}'::jsonb,
  corrected_payload jsonb,
  status public.match_status not null default 'under_review',
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  review_notes text,
  created_at timestamptz not null default now()
);

create table public.mvp_periods (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  season_id uuid not null,
  period_type public.award_period_type not null,
  label text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  created_at timestamptz not null default now(),
  foreign key (season_id, organization_id) references public.seasons(id, organization_id),
  check (ends_at > starts_at),
  unique (id, organization_id)
);

create table public.mvp_awards (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  period_id uuid not null,
  player_id uuid not null,
  score numeric(12,4),
  rationale jsonb not null default '{}'::jsonb,
  awarded_by uuid references auth.users(id),
  awarded_at timestamptz not null default now(),
  foreign key (period_id, organization_id) references public.mvp_periods(id, organization_id),
  foreign key (player_id, organization_id) references public.players(id, organization_id),
  unique (period_id)
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id),
  actor_user_id uuid references auth.users(id),
  entity_table text not null,
  entity_id uuid,
  action text not null,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz not null default now()
);

create index matches_org_played_at_idx on public.matches(organization_id, played_at desc);
create index match_maps_mode_idx on public.match_maps(organization_id, mode);
create index player_stats_player_idx on public.player_map_stats(organization_id, player_id);
create index player_stats_team_idx on public.player_map_stats(organization_id, team_id);
create index roster_player_dates_idx on public.roster_memberships(player_id, starts_on, ends_on);
create index mvp_periods_dates_idx on public.mvp_periods(organization_id, starts_at, ends_at);

-- Role helper functions. SECURITY DEFINER avoids recursive RLS policy evaluation.
create or replace function public.has_ies_role(allowed public.ies_role[])
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.organizations o on o.id = ur.organization_id
    where ur.user_id = auth.uid()
      and o.slug = 'ies'
      and ur.role = any(allowed)
  );
$$;

create or replace function public.is_ies_user()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.organizations o on o.id = ur.organization_id
    where ur.user_id = auth.uid() and o.slug = 'ies'
  );
$$;

grant execute on function public.has_ies_role(public.ies_role[]) to authenticated;
grant execute on function public.is_ies_user() to authenticated;

-- RLS is enabled on every organization-owned table.
alter table public.organizations enable row level security;
alter table public.user_roles enable row level security;
alter table public.players enable row level security;
alter table public.teams enable row level security;
alter table public.roster_memberships enable row level security;
alter table public.seasons enable row level security;
alter table public.matches enable row level security;
alter table public.match_maps enable row level security;
alter table public.player_map_stats enable row level security;
alter table public.screenshot_uploads enable row level security;
alter table public.stat_reviews enable row level security;
alter table public.mvp_periods enable row level security;
alter table public.mvp_awards enable row level security;
alter table public.audit_log enable row level security;

-- Authenticated IES users can read approved organization data.
create policy "IES users read organization" on public.organizations
for select to authenticated using (slug = 'ies' and public.is_ies_user());

create policy "IES users read roles" on public.user_roles
for select to authenticated using (public.is_ies_user());

create policy "IES users read players" on public.players
for select to authenticated using (public.is_ies_user());

create policy "IES staff manage players" on public.players
for all to authenticated
using (public.has_ies_role(array['owner','admin']::public.ies_role[]))
with check (public.has_ies_role(array['owner','admin']::public.ies_role[]));

create policy "IES users read teams" on public.teams
for select to authenticated using (public.is_ies_user());

create policy "IES staff manage teams" on public.teams
for all to authenticated
using (public.has_ies_role(array['owner','admin']::public.ies_role[]))
with check (public.has_ies_role(array['owner','admin']::public.ies_role[]));

create policy "IES users read rosters" on public.roster_memberships
for select to authenticated using (public.is_ies_user());

create policy "IES staff manage rosters" on public.roster_memberships
for all to authenticated
using (public.has_ies_role(array['owner','admin','manager']::public.ies_role[]))
with check (public.has_ies_role(array['owner','admin','manager']::public.ies_role[]));

create policy "IES users read seasons" on public.seasons
for select to authenticated using (public.is_ies_user());

create policy "IES admins manage seasons" on public.seasons
for all to authenticated
using (public.has_ies_role(array['owner','admin']::public.ies_role[]))
with check (public.has_ies_role(array['owner','admin']::public.ies_role[]));

-- Match rows are visible to IES users; staff roles manage workflow.
create policy "IES users read matches" on public.matches
for select to authenticated using (public.is_ies_user());

create policy "IES staff manage matches" on public.matches
for all to authenticated
using (public.has_ies_role(array['owner','admin','statistician']::public.ies_role[]))
with check (public.has_ies_role(array['owner','admin','statistician']::public.ies_role[]));

create policy "IES users read maps" on public.match_maps
for select to authenticated using (public.is_ies_user());

create policy "IES staff manage maps" on public.match_maps
for all to authenticated
using (public.has_ies_role(array['owner','admin','statistician']::public.ies_role[]))
with check (public.has_ies_role(array['owner','admin','statistician']::public.ies_role[]));

-- Only approved-match statistics are exposed through the app's approved_stats view.
create policy "IES users read approved player map stats" on public.player_map_stats
for select to authenticated using (
  public.has_ies_role(array['owner','admin','statistician']::public.ies_role[])
  or (
    public.is_ies_user()
    and exists (
      select 1 from public.matches m
      where m.id = player_map_stats.match_id
        and m.organization_id = player_map_stats.organization_id
        and m.status = 'approved'
    )
  )
);

create policy "IES staff manage player map stats" on public.player_map_stats
for all to authenticated
using (public.has_ies_role(array['owner','admin','statistician']::public.ies_role[]))
with check (public.has_ies_role(array['owner','admin','statistician']::public.ies_role[]));

create policy "IES users read screenshot metadata" on public.screenshot_uploads
for select to authenticated using (public.has_ies_role(array['owner','admin','statistician']::public.ies_role[]));

create policy "IES staff manage screenshot metadata" on public.screenshot_uploads
for all to authenticated
using (public.has_ies_role(array['owner','admin','statistician']::public.ies_role[]))
with check (public.has_ies_role(array['owner','admin','statistician']::public.ies_role[]));

create policy "IES staff read stat reviews" on public.stat_reviews
for select to authenticated using (public.has_ies_role(array['owner','admin','statistician']::public.ies_role[]));

create policy "IES staff manage stat reviews" on public.stat_reviews
for all to authenticated
using (public.has_ies_role(array['owner','admin','statistician']::public.ies_role[]))
with check (public.has_ies_role(array['owner','admin','statistician']::public.ies_role[]));

create policy "IES users read MVP periods" on public.mvp_periods
for select to authenticated using (public.is_ies_user());

create policy "IES admins manage MVP periods" on public.mvp_periods
for all to authenticated
using (public.has_ies_role(array['owner','admin']::public.ies_role[]))
with check (public.has_ies_role(array['owner','admin']::public.ies_role[]));

create policy "IES users read MVP awards" on public.mvp_awards
for select to authenticated using (public.is_ies_user());

create policy "IES admins manage MVP awards" on public.mvp_awards
for all to authenticated
using (public.has_ies_role(array['owner','admin']::public.ies_role[]))
with check (public.has_ies_role(array['owner','admin']::public.ies_role[]));

create policy "IES admins read audit log" on public.audit_log
for select to authenticated using (public.has_ies_role(array['owner','admin']::public.ies_role[]));

create policy "IES staff insert audit log" on public.audit_log
for insert to authenticated
with check (public.has_ies_role(array['owner','admin','statistician']::public.ies_role[]));

-- Approved-only view. Use this view for official player stats and leaderboards.
create or replace view public.approved_player_map_stats
with (security_invoker = true) as
select
  pms.*,
  mm.mode,
  mm.map_name,
  m.played_at,
  m.season_id,
  m.team_id as match_team_id
from public.player_map_stats pms
join public.match_maps mm on mm.id = pms.match_map_id
join public.matches m on m.id = pms.match_id
where m.status = 'approved';

grant select on public.approved_player_map_stats to authenticated;

-- Private screenshot bucket. Create bucket once; objects are staff-only.
insert into storage.buckets (id, name, public)
values ('ies-match-screenshots','ies-match-screenshots',false)
on conflict (id) do nothing;

create policy "IES staff read screenshot objects"
on storage.objects for select to authenticated
using (bucket_id = 'ies-match-screenshots' and public.has_ies_role(array['owner','admin','statistician']::public.ies_role[]));

create policy "IES staff upload screenshot objects"
on storage.objects for insert to authenticated
with check (bucket_id = 'ies-match-screenshots' and public.has_ies_role(array['owner','admin','statistician']::public.ies_role[]));

create policy "IES staff delete screenshot objects"
on storage.objects for delete to authenticated
using (bucket_id = 'ies-match-screenshots' and public.has_ies_role(array['owner','admin']::public.ies_role[]));
