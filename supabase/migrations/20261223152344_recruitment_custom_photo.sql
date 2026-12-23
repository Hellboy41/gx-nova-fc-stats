-- Photo normalisée conservée pendant la préparation de l'annonce privée.
alter table public.team_discord_recruitment_drafts
  add column custom_photo text
  check (custom_photo is null or char_length(custom_photo) between 4 and 1500000);

-- Les commandes déjà configurées seront mises à jour à leur prochaine utilisation.
alter table public.team_discord_recruitment_settings
  add column command_revision smallint not null default 1
  check (command_revision >= 1);
