-- Arquivamento lógico auditável de registros exibidos em "Entraram hoje".
-- Nenhum registro existente é excluído.

begin;

alter table public.entrants
  add column if not exists today_cleared_at timestamptz,
  add column if not exists today_cleared_by uuid references auth.users(id),
  add column if not exists today_clear_id uuid;

create index if not exists entrants_today_cleared_idx
  on public.entrants(entered_on, today_cleared_at);

create table if not exists public.entrant_today_clears (
  id uuid primary key default gen_random_uuid(),
  cleared_by uuid not null references auth.users(id),
  cleared_by_email text,
  cleared_at timestamptz not null default now(),
  cleared_for_date date not null,
  timezone text not null default 'America/Sao_Paulo',
  records_count integer not null default 0
);

alter table public.entrants
  drop constraint if exists entrants_today_clear_id_fkey;
alter table public.entrants
  add constraint entrants_today_clear_id_fkey
  foreign key (today_clear_id) references public.entrant_today_clears(id);

alter table public.entrant_today_clears enable row level security;
revoke all on public.entrant_today_clears from anon, authenticated;
grant select on public.entrant_today_clears to authenticated;

drop policy if exists "admins read today clears" on public.entrant_today_clears;
create policy "admins read today clears" on public.entrant_today_clears
  for select to authenticated using (public.is_admin());

create or replace function public.protect_today_clear_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(pg_catalog.current_setting('app.clearing_today', true), '') = 'on' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.today_cleared_at := null;
    new.today_cleared_by := null;
    new.today_clear_id := null;
    return new;
  end if;

  if new.today_cleared_at is distinct from old.today_cleared_at
     or new.today_cleared_by is distinct from old.today_cleared_by
     or new.today_clear_id is distinct from old.today_clear_id then
    raise exception 'Os campos de arquivamento só podem ser alterados pela operação Limpar Entraram hoje';
  end if;

  return new;
end;
$$;

drop trigger if exists entrants_protect_today_clear on public.entrants;
create trigger entrants_protect_today_clear
  before insert or update on public.entrants
  for each row execute function public.protect_today_clear_columns();

alter function public.is_admin() set search_path = '';
alter function public.can_view_app() set search_path = '';

create or replace function public.admin_assign_role_by_email(target_email text, target_role_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_user uuid;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Apenas administradores podem atribuir cargos' using errcode = '42501';
  end if;

  if target_email is null or pg_catalog.btrim(target_email) = '' or target_role_id is null then
    raise exception 'E-mail e cargo são obrigatórios' using errcode = '22023';
  end if;

  select u.id into target_user
  from auth.users as u
  where pg_catalog.lower(u.email) = pg_catalog.lower(pg_catalog.btrim(target_email))
  limit 1;

  if target_user is null then
    raise exception 'Usuário ainda não existe no sistema';
  end if;

  insert into public.user_roles(user_id, role_id)
  values (target_user, target_role_id)
  on conflict do nothing;
end;
$$;

revoke all on function public.admin_assign_role_by_email(text, uuid) from public, anon;
grant execute on function public.admin_assign_role_by_email(text, uuid) to authenticated;

create or replace function public.admin_clear_today()
returns table(clear_id uuid, cleared_for_date date, records_count integer, cleared_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_email text;
  v_clear_id uuid;
  v_count integer;
  v_now timestamptz := now();
begin
  if v_uid is null or not public.is_admin() then
    raise exception 'Apenas administradores podem limpar Entraram hoje'
      using errcode = '42501';
  end if;

  select u.email into v_email
  from auth.users as u
  where u.id = v_uid;

  insert into public.entrant_today_clears(cleared_by, cleared_by_email, cleared_at, cleared_for_date)
  values (v_uid, v_email, v_now, v_today)
  returning id into v_clear_id;

  perform pg_catalog.set_config('app.clearing_today', 'on', true);

  update public.entrants
     set today_cleared_at = v_now,
         today_cleared_by = v_uid,
         today_clear_id = v_clear_id
   where entered_on = v_today
     and today_cleared_at is null;
  get diagnostics v_count = row_count;

  perform pg_catalog.set_config('app.clearing_today', 'off', true);

  update public.entrant_today_clears
     set records_count = v_count
   where id = v_clear_id;

  return query select v_clear_id, v_today, v_count, v_now;
end;
$$;

revoke all on function public.admin_clear_today() from public, anon;
grant execute on function public.admin_clear_today() to authenticated;

commit;
