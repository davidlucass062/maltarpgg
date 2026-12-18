-- MALTA RP | Iniciantes Retorno
-- Execute no Supabase SQL Editor. Depois crie o primeiro usuário pelo app
-- e execute o bloco FINAL para promovê-lo a Diretor WallStreet.

create extension if not exists pgcrypto;

create table if not exists public.app_roles (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  color text not null default '#a1a1aa',
  can_admin boolean not null default false,
  can_view boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.user_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role_id uuid not null references public.app_roles(id) on delete cascade,
  assigned_at timestamptz not null default now(),
  primary key (user_id, role_id)
);

create table if not exists public.entrants (
  id uuid primary key default gen_random_uuid(),
  player_name text not null,
  player_id text,
  discord_id text,
  city text default 'Malta',
  first_access timestamptz,
  last_logout timestamptz,
  played_yesterday text,
  spawn text,
  organization text,
  entered_on date not null default current_date,
  returned_next_day boolean not null default false,
  manual_returned_at timestamptz,
  manual_returned_by uuid references auth.users(id) on delete set null,
  source text not null default 'manual',
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);

create index if not exists entrants_entered_on_idx on public.entrants(entered_on desc);
create index if not exists entrants_discord_idx on public.entrants(discord_id);
create index if not exists entrants_player_idx on public.entrants(player_name);
create unique index if not exists entrants_player_day_unique on public.entrants(player_id, entered_on) where player_id is not null and player_id <> '';

create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);

insert into public.app_roles(name,color,can_admin,can_view) values
 ('Diretor WallStreet','#ef4444',true,true),
 ('Lobo WallStreet','#f59e0b',false,true),
 ('Resp WallStreet','#e5e7eb',false,true),
 ('Aux WallStreet','#a1a1aa',false,true),
 ('Resp Interação','#f97316',false,true)
on conflict(name) do nothing;

insert into public.app_settings(key,value) values
 ('return_message', jsonb_build_object('text','Atenção: acompanhe os iniciantes e registre os retornos.','active',true)),
 ('api_config', jsonb_build_object('url','http://api.santagroup.com.br:4030'))
on conflict(key) do nothing;

create or replace function public.is_admin()
returns boolean language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles ur
    join public.app_roles r on r.id = ur.role_id
    where ur.user_id = auth.uid() and r.can_admin = true
  );
$$;

create or replace function public.can_view_app()
returns boolean language sql stable security definer
set search_path = ''
as $$
  select auth.uid() is not null and (
    public.is_admin() or exists (
      select 1 from public.user_roles ur
      join public.app_roles r on r.id = ur.role_id
      where ur.user_id = auth.uid() and r.can_view = true
    )
  );
$$;

create or replace function public.mark_entrant_returned(target_entrant_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.can_view_app() then
    raise exception 'Not authorized' using errcode = '42501';
  end if;

  update public.entrants
  set manual_returned_at = coalesce(public.entrants.manual_returned_at, now()),
      manual_returned_by = coalesce(public.entrants.manual_returned_by, auth.uid())
  where public.entrants.id = target_entrant_id;

  if not found then
    raise exception 'Entrant not found' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.mark_entrant_returned(uuid) from public, anon;
grant execute on function public.mark_entrant_returned(uuid) to authenticated;

alter table public.app_roles enable row level security;
alter table public.user_roles enable row level security;
alter table public.entrants enable row level security;
alter table public.app_settings enable row level security;

drop policy if exists "authenticated read roles" on public.app_roles;
create policy "authenticated read roles" on public.app_roles
for select to authenticated using (public.can_view_app());

drop policy if exists "admins manage roles" on public.app_roles;
create policy "admins manage roles" on public.app_roles
for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "authorized read user roles" on public.user_roles;
create policy "authorized read user roles" on public.user_roles
for select to authenticated using (public.can_view_app());

drop policy if exists "admins manage user roles" on public.user_roles;
create policy "admins manage user roles" on public.user_roles
for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "authorized read entrants" on public.entrants;
create policy "authorized read entrants" on public.entrants
for select to authenticated using (public.can_view_app());

drop policy if exists "admins manage entrants" on public.entrants;
create policy "admins manage entrants" on public.entrants
for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "authorized read settings" on public.app_settings;
create policy "authorized read settings" on public.app_settings
for select to authenticated using (public.can_view_app());

drop policy if exists "admins manage settings" on public.app_settings;
create policy "admins manage settings" on public.app_settings
for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- PROMOÇÃO DO ADMIN INICIAL:
-- 1. Cadastre-se no app com davidviana0062@gmail.com.
-- 2. Execute este bloco. A senha é definida no fluxo seguro do Supabase Auth,
--    nunca gravada no frontend, no SQL ou no Git.
-- insert into public.user_roles(user_id, role_id)
-- select u.id, r.id
-- from auth.users u cross join public.app_roles r
-- where lower(u.email) = lower('davidviana0062@gmail.com')
--   and r.name = 'Diretor WallStreet'
-- on conflict do nothing;
