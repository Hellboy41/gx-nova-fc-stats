-- Accès limité à la page composition et débrief.
alter table public.staff_profiles drop constraint if exists staff_profiles_access_scope_check;
alter table public.staff_profiles add constraint staff_profiles_access_scope_check
  check (access_scope in ('structure','rosters','composition'));

create table if not exists public.team_composition_sessions (
  roster_id text not null references public.atyom_rosters(id) on delete cascade,
  session_date date not null,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  version integer not null check (version > 0),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (roster_id, session_date)
);
alter table public.team_composition_sessions enable row level security;

create table if not exists public.team_composition_guests (
  roster_id text not null references public.atyom_rosters(id) on delete cascade,
  player_key text not null check (player_key ~ '^manual:[0-9a-f-]{36}$'),
  display_name text not null check (char_length(trim(display_name)) between 2 and 40),
  shirt_number smallint check (shirt_number between 1 and 99),
  discord_id text check (discord_id ~ '^[0-9]{15,24}$'),
  is_active boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (roster_id, player_key)
);
alter table public.team_composition_guests enable row level security;

create table if not exists public.team_composition_channels (
  roster_id text not null references public.atyom_rosters(id) on delete cascade,
  kind text not null check (kind in ('composition','debrief')),
  webhook_ciphertext text not null,
  guild_id text not null,
  channel_id text not null,
  updated_at timestamptz not null default now(),
  primary key (roster_id, kind)
);
alter table public.team_composition_channels enable row level security;

create table if not exists public.team_composition_posts (
  roster_id text not null references public.atyom_rosters(id) on delete cascade,
  session_date date not null,
  kind text not null check (kind in ('composition','debrief')),
  channel_id text not null,
  webhook_id text not null,
  message_id text,
  synced_version integer not null default 0,
  sync_lock_until timestamptz,
  last_error text,
  updated_at timestamptz not null default now(),
  primary key (roster_id, session_date, kind),
  foreign key (roster_id, session_date) references public.team_composition_sessions(roster_id, session_date) on delete cascade
);
alter table public.team_composition_posts enable row level security;
-- Accès uniquement via les routes serveur après contrôle du compte et du roster.
revoke all on public.team_composition_sessions, public.team_composition_guests, public.team_composition_channels, public.team_composition_posts from anon, authenticated;
grant all on public.team_composition_sessions, public.team_composition_guests, public.team_composition_channels, public.team_composition_posts to service_role;
