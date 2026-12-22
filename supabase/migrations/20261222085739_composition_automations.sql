-- Réglages et suivi des automatismes de composition par équipe.
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

create table public.team_composition_automation_settings (
  roster_id text primary key references public.atyom_rosters(id) on delete cascade,
  replacements_enabled boolean not null default true,
  reminders_enabled boolean not null default false,
  mvp_enabled boolean not null default false,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table public.team_composition_automation_runs (
  roster_id text not null,
  session_date date not null,
  kind text not null check (kind in ('reminder','mvp')),
  state text not null check (state in ('processing','sent','retry','uncertain','skipped')),
  detail text not null default '' check (char_length(detail) <= 240),
  message_id text check (message_id ~ '^[0-9]{15,24}$'),
  next_attempt_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (roster_id,session_date,kind),
  foreign key (roster_id,session_date) references public.team_composition_sessions(roster_id,session_date) on delete cascade
);
alter table public.team_composition_automation_settings enable row level security;
alter table public.team_composition_automation_runs enable row level security;
revoke all on public.team_composition_automation_settings, public.team_composition_automation_runs from public,anon,authenticated;
grant all on public.team_composition_automation_settings, public.team_composition_automation_runs to service_role;
