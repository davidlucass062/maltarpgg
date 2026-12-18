-- Execute após schema.sql. Função limitada a administradores.
create or replace function public.admin_assign_role_by_email(target_email text, target_role_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare target_user uuid;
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
  insert into public.user_roles(user_id,role_id) values(target_user,target_role_id)
  on conflict do nothing;
end;
$$;
revoke all on function public.admin_assign_role_by_email(text,uuid) from public, anon;
grant execute on function public.admin_assign_role_by_email(text,uuid) to authenticated;
