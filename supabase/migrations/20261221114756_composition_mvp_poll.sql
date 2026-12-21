-- Un sondage par équipe et par session, avec un vote modifiable par compte Discord.
create table public.team_composition_mvp_polls (
  id uuid primary key default gen_random_uuid(),
  roster_id text not null,
  session_date date not null,
  guild_id text not null check (guild_id ~ '^[0-9]{15,24}$'),
  channel_id text not null check (channel_id ~ '^[0-9]{15,24}$'),
  message_id text check (message_id ~ '^[0-9]{15,24}$'),
  candidates jsonb not null check (jsonb_typeof(candidates) = 'array' and jsonb_array_length(candidates) between 2 and 23),
  is_open boolean not null default false,
  sync_lock_until timestamptz,
  rendered_payload_hash text,
  created_at timestamptz not null default now(),
  unique (roster_id, session_date),
  foreign key (roster_id, session_date) references public.team_composition_sessions(roster_id, session_date) on delete cascade
);
create table public.team_composition_mvp_votes (
  poll_id uuid not null references public.team_composition_mvp_polls(id) on delete cascade,
  discord_id text not null check (discord_id ~ '^[0-9]{15,24}$'),
  candidate_index integer not null check (candidate_index between 0 and 22),
  updated_at timestamptz not null default now(),
  primary key (poll_id, discord_id)
);
alter table public.team_composition_mvp_polls enable row level security;
alter table public.team_composition_mvp_votes enable row level security;
revoke all on public.team_composition_mvp_polls, public.team_composition_mvp_votes from public, anon, authenticated;
grant all on public.team_composition_mvp_polls, public.team_composition_mvp_votes to service_role;

create function public.record_composition_mvp_vote(
  p_poll uuid, p_guild text, p_channel text, p_message text, p_user text, p_choice integer
) returns boolean language plpgsql security invoker set search_path = public, pg_temp as $$
declare candidate_count integer;
begin
  if p_user is null or p_user !~ '^[0-9]{15,24}$' or p_choice is null or p_choice < 0 then return false; end if;
  select jsonb_array_length(candidates) into candidate_count
    from public.team_composition_mvp_polls
    where id=p_poll and guild_id=p_guild and channel_id=p_channel and message_id=p_message and is_open
    for share;
  if not found or p_choice >= candidate_count then return false; end if;
  insert into public.team_composition_mvp_votes(poll_id,discord_id,candidate_index,updated_at)
    values(p_poll,p_user,p_choice,now())
    on conflict(poll_id,discord_id) do update set candidate_index=excluded.candidate_index,updated_at=excluded.updated_at;
  return true;
end;
$$;
revoke all on function public.record_composition_mvp_vote(uuid,text,text,text,text,integer) from public,anon,authenticated;
grant execute on function public.record_composition_mvp_vote(uuid,text,text,text,text,integer) to service_role;
