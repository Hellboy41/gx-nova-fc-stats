-- Permettre les publications directes par le bot, en conservant les webhooks existants.
alter table public.team_composition_channels
  add column delivery_mode text not null default 'webhook'
    check (delivery_mode in ('webhook','bot')),
  alter column webhook_ciphertext drop not null;
alter table public.team_composition_channels add constraint team_composition_delivery_check
  check ((delivery_mode='webhook' and webhook_ciphertext is not null)
      or (delivery_mode='bot' and webhook_ciphertext is null));

create function public.configure_team_discord_bot_channels(
  p_roster text, p_guild text, p_composition text, p_debrief text, p_availability text
) returns void language plpgsql security invoker set search_path = '' as $$
begin
  if p_guild !~ '^[0-9]{15,24}$' or p_composition !~ '^[0-9]{15,24}$'
     or p_debrief !~ '^[0-9]{15,24}$' or p_availability !~ '^[0-9]{15,24}$'
     or p_composition=p_debrief or p_composition=p_availability or p_debrief=p_availability
     or p_guild is null or p_composition is null or p_debrief is null or p_availability is null then
    raise exception 'Salons invalides';
  end if;
  insert into public.team_composition_channels
    (roster_id,kind,delivery_mode,webhook_ciphertext,guild_id,channel_id,updated_at)
  values (p_roster,'composition','bot',null,p_guild,p_composition,now()),
         (p_roster,'debrief','bot',null,p_guild,p_debrief,now())
  on conflict (roster_id,kind) do update set
    delivery_mode=excluded.delivery_mode,webhook_ciphertext=null,guild_id=excluded.guild_id,
    channel_id=excluded.channel_id,updated_at=now();
  insert into public.team_availability_channels (roster_id,guild_id,channel_id,updated_at)
  values (p_roster,p_guild,p_availability,now())
  on conflict (roster_id) do update set guild_id=excluded.guild_id,channel_id=excluded.channel_id,updated_at=now();
end;
$$;
revoke all on function public.configure_team_discord_bot_channels(text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.configure_team_discord_bot_channels(text,text,text,text,text) to service_role;
