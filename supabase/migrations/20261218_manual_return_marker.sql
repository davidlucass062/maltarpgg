begin;

alter table public.entrants
  add column if not exists manual_returned_at timestamptz,
  add column if not exists manual_returned_by uuid references auth.users(id) on delete set null;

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

commit;
