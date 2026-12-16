-- Execute após schema.sql. Função limitada a administradores.
create or replace function public.admin_assign_role_by_email(target_email text, target_role_id uuid)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare target_user uuid;
begin
  if not public.is_admin() then
    raise exception 'Apenas administradores podem atribuir cargos';
  end if;
  select id into target_user from auth.users where lower(email)=lower(target_email) limit 1;
  if target_user is null then
    raise exception 'Usuário ainda não existe no sistema';
  end if;
  insert into public.user_roles(user_id,role_id) values(target_user,target_role_id)
  on conflict do nothing;
end;
$$;
grant execute on function public.admin_assign_role_by_email(text,uuid) to authenticated;
