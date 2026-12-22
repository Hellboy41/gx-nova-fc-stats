-- Conserve les contributions EA des équipes indépendantes lors de la synchronisation.
alter table public.atyom_roster_results
  add column if not exists player_stats jsonb
  check (player_stats is null or jsonb_typeof(player_stats) = 'array');

-- Publication et texte du bilan des résultats, distincts des compositions et débriefs.
create table if not exists public.team_composition_evening_posts (
  roster_id text not null references public.atyom_rosters(id) on delete cascade,
  session_date date not null,
  message_template text,
  message_id text,
  channel_id text,
  webhook_id text,
  sync_lock_until timestamptz,
  last_error text,
  updated_at timestamptz not null default now(),
  primary key (roster_id, session_date)
);
alter table public.team_composition_evening_posts enable row level security;
revoke all on public.team_composition_evening_posts from anon, authenticated;
grant all on public.team_composition_evening_posts to service_role;

-- Une suppression de session retire aussi le suivi de son export.
create or replace function public.delete_composition_session(
  p_roster text, p_date date, p_version integer
) returns text language plpgsql security invoker set search_path=public,pg_temp as $$
declare v_version integer;
begin
  select version into v_version from public.team_composition_sessions
    where roster_id=p_roster and session_date=p_date for update;
  if not found then return 'missing'; end if;
  if v_version<>p_version or p_version is null then return 'changed'; end if;

  perform 1 from public.team_composition_posts where roster_id=p_roster and session_date=p_date for update;
  perform 1 from public.team_composition_mvp_polls where roster_id=p_roster and session_date=p_date for update;
  perform 1 from public.team_availability_requests where roster_id=p_roster and session_date=p_date for update;
  perform 1 from public.team_composition_evening_posts where roster_id=p_roster and session_date=p_date for update;
  if exists(select 1 from public.team_composition_posts where roster_id=p_roster
      and session_date=p_date and sync_lock_until>now())
    or exists(select 1 from public.team_composition_mvp_polls where roster_id=p_roster
      and session_date=p_date and sync_lock_until>now())
    or exists(select 1 from public.team_availability_requests where roster_id=p_roster
      and session_date=p_date and publish_lock_until>now())
    or exists(select 1 from public.team_composition_evening_posts where roster_id=p_roster
      and session_date=p_date and sync_lock_until>now()) then
    return 'busy';
  end if;
  delete from public.team_composition_evening_posts where roster_id=p_roster and session_date=p_date;
  delete from public.team_availability_requests where roster_id=p_roster and session_date=p_date;
  delete from public.team_composition_sessions where roster_id=p_roster and session_date=p_date;
  return 'deleted';
end;
$$;
revoke all on function public.delete_composition_session(text,date,integer) from public,anon,authenticated;
grant execute on function public.delete_composition_session(text,date,integer) to service_role;
