-- Garante que o botão Discord marque o retorno somente do iniciante clicado
-- e desfaz marcações em massa gravadas no mesmo instante (mesma transação).

begin;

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

with bulk as (
  select manual_returned_at
  from public.entrants
  where manual_returned_at is not null
  group by 1
  having count(*) > 1
)
update public.entrants e
set manual_returned_at = null,
    manual_returned_by = null
from bulk b
where e.manual_returned_at = b.manual_returned_at;

commit;
