-- Configuration de la commande de recrutement par équipe et serveur.
create table public.team_discord_recruitment_settings (
  roster_id text primary key references public.atyom_rosters(id) on delete cascade,
  guild_id text not null unique check (guild_id ~ '^[0-9]{15,24}$'),
  staff_role_id text not null check (staff_role_id ~ '^[0-9]{15,24}$'),
  channel_id text not null check (channel_id ~ '^[0-9]{15,24}$'),
  command_id text not null check (command_id ~ '^[0-9]{15,24}$'),
  updated_at timestamptz not null default now()
);

-- Aperçus privés de courte durée, publiés au maximum une fois.
create table public.team_discord_recruitment_drafts (
  id uuid primary key default gen_random_uuid(),
  roster_id text not null references public.atyom_rosters(id) on delete cascade,
  guild_id text not null,
  channel_id text not null,
  author_id text not null,
  player_id text not null,
  player_name text not null,
  avatar_url text not null,
  position text not null,
  shirt_number integer check (shirt_number between 1 and 99),
  message text not null,
  status text not null default 'pending' check (status in ('pending','publishing','published','uncertain','cancelled')),
  discord_message_id text,
  expires_at timestamptz not null default (now() + interval '15 minutes'),
  created_at timestamptz not null default now()
);
create index team_discord_recruitment_drafts_expiry on public.team_discord_recruitment_drafts(expires_at);
alter table public.team_discord_recruitment_settings enable row level security;
alter table public.team_discord_recruitment_drafts enable row level security;
revoke all on public.team_discord_recruitment_settings, public.team_discord_recruitment_drafts from anon, authenticated;
grant all on public.team_discord_recruitment_settings, public.team_discord_recruitment_drafts to service_role;
