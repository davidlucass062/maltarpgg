create or replace function public.admin_save_manual_entrant(
  p_player_name text,
  p_player_id text default null,
  p_discord_id text default null,
  p_city text default 'Malta'
)
returns table(entrant_id uuid, was_existing boolean, was_reactivated boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_player_name text := pg_catalog.btrim(coalesce(p_player_name, ''));
  v_player_id text := nullif(pg_catalog.btrim(coalesce(p_player_id, '')), '');
  v_discord_id text := nullif(pg_catalog.btrim(coalesce(p_discord_id, '')), '');
  v_city text := coalesce(nullif(pg_catalog.btrim(coalesce(p_city, '')), ''), 'Malta');
  v_entered_on date := (pg_catalog.now() at time zone 'America/Sao_Paulo')::date;
  v_entrant_id uuid;
  v_existing_cleared_at timestamptz;
  v_was_existing boolean := false;
  v_was_reactivated boolean := false;
begin
  if v_uid is null or not public.is_admin() then
    raise exception 'Apenas administradores podem lançar iniciantes manualmente'
      using errcode = '42501';
  end if;

  if v_player_name = '' or pg_catalog.char_length(v_player_name) > 120 then
    raise exception 'Informe um nome com até 120 caracteres'
      using errcode = '22023';
  end if;

  if v_player_id is not null and pg_catalog.char_length(v_player_id) > 100 then
    raise exception 'O ID do jogador deve ter até 100 caracteres'
      using errcode = '22023';
  end if;

  if v_discord_id is not null and v_discord_id !~ '^[0-9]{17,20}$' then
    raise exception 'Informe um ID do Discord válido'
      using errcode = '22023';
  end if;

  if pg_catalog.char_length(v_city) > 100 then
    raise exception 'A cidade deve ter até 100 caracteres'
      using errcode = '22023';
  end if;

  perform pg_catalog.set_config('app.clearing_today', 'on', true);

  if v_player_id is not null then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(v_player_id || ':' || v_entered_on::text, 0)
    );

    select e.id, e.today_cleared_at
      into v_entrant_id, v_existing_cleared_at
      from public.entrants as e
     where e.player_id = v_player_id
       and e.entered_on = v_entered_on
     for update;

    v_was_existing := found;
    v_was_reactivated := v_was_existing and v_existing_cleared_at is not null;
  end if;

  if v_was_existing then
    update public.entrants as e
       set player_name = v_player_name,
           discord_id = v_discord_id,
           city = v_city,
           source = 'manual',
           created_by = v_uid,
           today_cleared_at = null
     where e.id = v_entrant_id;
  else
    insert into public.entrants (
      player_name,
      player_id,
      discord_id,
      city,
      entered_on,
      returned_next_day,
      source,
      created_by
    ) values (
      v_player_name,
      v_player_id,
      v_discord_id,
      v_city,
      v_entered_on,
      false,
      'manual',
      v_uid
    )
    on conflict (player_id, entered_on)
      where player_id is not null and player_id <> ''
    do update set
      player_name = excluded.player_name,
      discord_id = excluded.discord_id,
      city = excluded.city,
      source = 'manual',
      created_by = v_uid,
      today_cleared_at = null
    returning id into v_entrant_id;
  end if;

  perform pg_catalog.set_config('app.clearing_today', 'off', true);

  return query select v_entrant_id, v_was_existing, v_was_reactivated;
end;
$$;

revoke all on function public.admin_save_manual_entrant(text, text, text, text) from public, anon;
grant execute on function public.admin_save_manual_entrant(text, text, text, text) to authenticated;
