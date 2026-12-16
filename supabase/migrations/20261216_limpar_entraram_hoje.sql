-- MALTA RP | Iniciantes Retorno
-- Migração: LIMPAR ENTRARAM HOJE (arquivamento lógico)
-- Execute no Supabase SQL Editor APÓS schema.sql e admin_helpers.sql.
-- Esta migração NÃO exclui nenhum registro. Ela apenas marca os registros
-- de hoje (America/Sao_Paulo) como ocultos na aba "Entraram hoje".
-- É idempotente: pode ser executada mais de uma vez com segurança.

-- 1. Colunas de arquivamento lógico em entrants
alter table public.entrants
  add column if not exists today_cleared_at timestamptz,
  add column if not exists today_cleared_by uuid references auth.users(id),
  add column if not exists today_clear_id uuid;

create index if not exists entrants_today_cleared_idx
  on public.entrants(entered_on, today_cleared_at);

-- 2. Log de auditoria de cada operação de limpeza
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

-- Somente administradores leem o log. Não há políticas de insert/update/delete:
-- a gravação acontece exclusivamente pela função admin_clear_today().
drop policy if exists "admins read today clears" on public.entrant_today_clears;
create policy "admins read today clears" on public.entrant_today_clears
for select to authenticated using (public.is_admin());

revoke insert, update, delete on public.entrant_today_clears from anon, authenticated;

-- 3. Proteção das colunas de arquivamento: só podem ser alteradas pela função
create or replace function public.protect_today_clear_columns()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if coalesce(current_setting('app.clearing_today', true), '') = 'on' then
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

-- 4. Operação de limpeza (somente administradores)
create or replace function public.admin_clear_today()
returns table(clear_id uuid, cleared_for_date date, records_count integer, cleared_at timestamptz)
language plpgsql
security definer
set search_path = public, auth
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

  select email into v_email from auth.users where id = v_uid;

  insert into public.entrant_today_clears(cleared_by, cleared_by_email, cleared_at, cleared_for_date)
  values (v_uid, v_email, v_now, v_today)
  returning id into v_clear_id;

  perform set_config('app.clearing_today', 'on', true);

  update public.entrants
     set today_cleared_at = v_now,
         today_cleared_by = v_uid,
         today_clear_id = v_clear_id
   where entered_on = v_today
     and today_cleared_at is null;
  get diagnostics v_count = row_count;

  perform set_config('app.clearing_today', 'off', true);

  update public.entrant_today_clears
     set records_count = v_count
   where id = v_clear_id;

  return query select v_clear_id, v_today, v_count, v_now;
end;
$$;

revoke all on function public.admin_clear_today() from public, anon;
grant execute on function public.admin_clear_today() to authenticated;
