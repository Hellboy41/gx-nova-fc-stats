-- Évite les modifications Discord identiques lors de réponses simultanées.
alter table public.team_availability_requests
  add column if not exists rendered_payload_hash text;
