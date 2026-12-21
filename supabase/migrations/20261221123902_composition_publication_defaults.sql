-- Modèle de publication partagé par les personnes autorisées à gérer une équipe.
create table public.team_composition_publication_defaults (
  roster_id text primary key references public.atyom_rosters(id) on delete cascade,
  announcement jsonb not null check (jsonb_typeof(announcement) = 'object'),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.team_composition_publication_defaults enable row level security;
revoke all on public.team_composition_publication_defaults from public,anon,authenticated;
grant all on public.team_composition_publication_defaults to service_role;
