-- Salons et réponses de disponibilité, accessibles uniquement par le serveur.
create table if not exists public.team_availability_channels (
  roster_id text primary key references public.atyom_rosters(id) on delete cascade,
  guild_id text not null,
  channel_id text not null,
  updated_at timestamptz not null default now()
);
create table if not exists public.team_availability_requests (
  id uuid primary key default gen_random_uuid(),
  roster_id text not null references public.atyom_rosters(id) on delete cascade,
  session_date date not null,
  guild_id text not null,
  channel_id text not null,
  message_id text,
  closes_at timestamptz not null,
  is_open boolean not null default true,
  publish_lock_until timestamptz,
  created_at timestamptz not null default now(),
  unique(roster_id, session_date)
);
create table if not exists public.team_availability_responses (
  request_id uuid not null references public.team_availability_requests(id) on delete cascade,
  discord_id text not null check (discord_id ~ '^[0-9]{15,24}$'),
  display_name text not null check (char_length(display_name) between 2 and 40),
  status text not null check (status in ('available','maybe','absent')),
  updated_at timestamptz not null default now(),
  primary key(request_id,discord_id)
);
create table if not exists public.team_discord_player_links (
  roster_id text not null references public.atyom_rosters(id) on delete cascade,
  discord_id text not null check (discord_id ~ '^[0-9]{15,24}$'),
  player_key text not null,
  primary key(roster_id,discord_id),
  unique(roster_id,player_key)
);
alter table public.team_availability_channels enable row level security;
alter table public.team_availability_requests enable row level security;
alter table public.team_availability_responses enable row level security;
alter table public.team_discord_player_links enable row level security;
revoke all on public.team_availability_channels,public.team_availability_requests,
  public.team_availability_responses,public.team_discord_player_links from anon,authenticated;
grant all on public.team_availability_channels,public.team_availability_requests,
  public.team_availability_responses,public.team_discord_player_links to service_role;

create or replace function public.record_team_availability(
  p_request uuid,p_guild text,p_channel text,p_message text,p_user text,p_name text,p_status text
) returns boolean language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if p_user !~ '^[0-9]{15,24}$' or p_status not in ('available','maybe','absent')
    or char_length(p_name) not between 2 and 40 then return false; end if;
  perform 1 from public.team_availability_requests
    where id=p_request and guild_id=p_guild and channel_id=p_channel and message_id=p_message
      and is_open and closes_at>now() for share;
  if not found then return false; end if;
  insert into public.team_availability_responses(request_id,discord_id,display_name,status,updated_at)
    values(p_request,p_user,p_name,p_status,now())
    on conflict(request_id,discord_id) do update set
      display_name=excluded.display_name,status=excluded.status,updated_at=excluded.updated_at;
  return true;
end;
$$;
revoke all on function public.record_team_availability(uuid,text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.record_team_availability(uuid,text,text,text,text,text,text) to service_role;
