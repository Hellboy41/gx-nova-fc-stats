-- Les boutons restent liés à la publication Compo et à son salon Discord.
alter table public.team_composition_posts
  add column confirmation_token uuid not null default gen_random_uuid(),
  add column confirmation_hash text;
create unique index team_composition_posts_confirmation_token_idx
  on public.team_composition_posts(confirmation_token);

create table public.team_composition_confirmations (
  roster_id text not null,
  session_date date not null,
  player_key text not null,
  discord_id text not null check (discord_id ~ '^[0-9]{15,24}$'),
  status text not null check (status in ('confirmed','declined')),
  updated_at timestamptz not null default now(),
  primary key (roster_id,session_date,player_key),
  unique (roster_id,session_date,discord_id),
  foreign key (roster_id,session_date) references public.team_composition_sessions(roster_id,session_date) on delete cascade
);
alter table public.team_composition_confirmations enable row level security;
revoke all on public.team_composition_confirmations from public,anon,authenticated;
grant all on public.team_composition_confirmations to service_role;

create function public.record_composition_confirmation(
  p_token uuid,p_guild text,p_channel text,p_message text,p_user text,p_status text
) returns text language plpgsql security invoker set search_path=public,pg_temp as $$
declare v_roster text; v_date date; v_payload jsonb; v_player text; v_deadline text;
begin
  if p_user is null or p_user !~ '^[0-9]{15,24}$' or p_status is null or p_status not in ('confirmed','declined') then
    return 'invalid';
  end if;
  select p.roster_id,p.session_date,s.payload into v_roster,v_date,v_payload
    from public.team_composition_posts p
    join public.team_composition_sessions s on s.roster_id=p.roster_id and s.session_date=p.session_date
    join public.team_composition_channels c on c.roster_id=p.roster_id and c.kind='composition'
    where p.confirmation_token=p_token and p.kind='composition' and p.webhook_id='bot'
      and p.message_id=p_message and p.channel_id=p_channel and c.channel_id=p_channel and c.guild_id=p_guild
    for share of p,s;
  if not found then return 'closed'; end if;
  v_deadline:=v_payload#>>'{announcement,deadlineTime}';
  if v_deadline is null or v_deadline !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then v_deadline:='19:00'; end if;
  if now() >= ((v_date+v_deadline::time) at time zone 'Europe/Paris') then return 'closed'; end if;

  select player_key into v_player from public.team_discord_player_links
    where roster_id=v_roster and discord_id=p_user;
  if not found then
    select p->>'id' into v_player from jsonb_array_elements(coalesce(v_payload->'players','[]'::jsonb)) p
      where p->>'discordId'=p_user limit 1;
  end if;
  if v_player is null then return 'unlinked'; end if;
  if not exists(select 1 from jsonb_each_text(coalesce(v_payload->'assignments','{}'::jsonb)) a where a.value=v_player)
     and not (coalesce(v_payload->'bench','[]'::jsonb) ? v_player) then return 'unselected'; end if;

  delete from public.team_composition_confirmations
    where roster_id=v_roster and session_date=v_date and discord_id=p_user and player_key<>v_player;
  insert into public.team_composition_confirmations(roster_id,session_date,player_key,discord_id,status,updated_at)
    values(v_roster,v_date,v_player,p_user,p_status,now())
    on conflict(roster_id,session_date,player_key) do update
      set discord_id=excluded.discord_id,status=excluded.status,updated_at=excluded.updated_at;
  return 'recorded';
end;
$$;
revoke all on function public.record_composition_confirmation(uuid,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.record_composition_confirmation(uuid,text,text,text,text,text) to service_role;
