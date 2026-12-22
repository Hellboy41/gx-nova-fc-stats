alter table public.team_discord_player_links
  add column discord_display_name text check (char_length(discord_display_name) between 1 and 40),
  add column discord_name_updated_at timestamptz;
