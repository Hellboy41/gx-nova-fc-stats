-- Le secret est créé séparément dans Supabase Vault et dans Vercel.
do $migration$
begin
  if not exists (select 1 from vault.secrets where name='atyom_composition_automation_secret') then
    raise exception 'Secret du planificateur de composition manquant dans Vault';
  end if;
  perform cron.schedule(
    'atyom-composition-automations',
    '*/10 * * * *',
    $job$
      select net.http_post(
        url := 'https://atyom-fc-stats.vercel.app/api/cron/composition-automations',
        headers := jsonb_build_object(
          'Content-Type','application/json',
          'Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='atyom_composition_automation_secret')
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 55000
      );
    $job$
  );
end
$migration$;
