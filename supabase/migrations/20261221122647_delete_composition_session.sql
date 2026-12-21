-- Suppression atomique d'une session et de sa collecte de disponibilités.
create function public.delete_composition_session(
  p_roster text, p_date date, p_version integer
) returns text language plpgsql security invoker set search_path=public,pg_temp as $$
declare v_version integer;
begin
  select version into v_version from public.team_composition_sessions
    where roster_id=p_roster and session_date=p_date for update;
  if not found then return 'missing'; end if;
  if v_version<>p_version or p_version is null then return 'changed'; end if;

  -- Les publications Discord utilisent ces verrous pendant leur synchronisation.
  perform 1 from public.team_composition_posts
    where roster_id=p_roster and session_date=p_date for update;
  perform 1 from public.team_composition_mvp_polls
    where roster_id=p_roster and session_date=p_date for update;
  perform 1 from public.team_availability_requests
    where roster_id=p_roster and session_date=p_date for update;
  if exists(select 1 from public.team_composition_posts where roster_id=p_roster
      and session_date=p_date and sync_lock_until>now())
    or exists(select 1 from public.team_composition_mvp_polls where roster_id=p_roster
      and session_date=p_date and sync_lock_until>now())
    or exists(select 1 from public.team_availability_requests where roster_id=p_roster
      and session_date=p_date and publish_lock_until>now()) then
    return 'busy';
  end if;

  delete from public.team_availability_requests where roster_id=p_roster and session_date=p_date;
  -- Les publications, confirmations et votes liés sont supprimés par les clés étrangères.
  delete from public.team_composition_sessions where roster_id=p_roster and session_date=p_date;
  return 'deleted';
end;
$$;
revoke all on function public.delete_composition_session(text,date,integer) from public,anon,authenticated;
grant execute on function public.delete_composition_session(text,date,integer) to service_role;
