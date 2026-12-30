-- Kör efter schema.sql och alla modulers SQL-skript.
-- Kvittot gör det säkert att försöka samma återställning igen efter nätverksfel.
create table if not exists public.kar_backup_restores (
    kar_id uuid not null references public.kar(id) on delete cascade,
    restore_id uuid not null,
    payload_hash text not null,
    primary key (kar_id, restore_id)
);

alter table public.kar_backup_restores enable row level security;
drop policy if exists "kar_backup_restores_admin" on public.kar_backup_restores;
drop policy if exists "kar_backup_restores_select" on public.kar_backup_restores;
create policy "kar_backup_restores_select" on public.kar_backup_restores
    for select to authenticated
    using (public.current_user_role() = 'admin' and kar_id = public.current_user_kar_id());
drop policy if exists "kar_backup_restores_insert" on public.kar_backup_restores;
create policy "kar_backup_restores_insert" on public.kar_backup_restores
    for insert to authenticated
    with check (public.current_user_role() = 'admin' and kar_id = public.current_user_kar_id());
grant select, insert on public.kar_backup_restores to authenticated;

create or replace function public.export_kar_backup()
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
    current_kar uuid := public.current_user_kar_id();
    result jsonb;
begin
    if auth.uid() is null or public.current_user_role() <> 'admin' or current_kar is null then
        raise exception 'Endast en administratör med kårtillhörighet kan exportera.';
    end if;

    select jsonb_build_object(
        'kar', (select to_jsonb(k) from public.kar k where k.id = current_kar),
        'tables', jsonb_build_object(
            'planeringar', coalesce((select jsonb_agg(to_jsonb(t)) from public.planeringar t where t.kar_id = current_kar), '[]'::jsonb),
            'badge_notes', coalesce((select jsonb_agg(to_jsonb(t)) from public.badge_notes t where t.kar_id = current_kar), '[]'::jsonb),
            'badge_placements', coalesce((select jsonb_agg(to_jsonb(t)) from public.badge_placements t where t.kar_id = current_kar), '[]'::jsonb),
            'kar_shirt_guides', coalesce((select jsonb_agg(to_jsonb(t)) from public.kar_shirt_guides t where t.kar_id = current_kar), '[]'::jsonb),
            'aktiviteter', coalesce((select jsonb_agg(to_jsonb(t)) from public.aktiviteter t where t.kar_id = current_kar), '[]'::jsonb),
            'custom_badges', coalesce((select jsonb_agg(to_jsonb(t)) from public.custom_badges t where t.kar_id = current_kar), '[]'::jsonb),
            'badge_activities', coalesce((select jsonb_agg(to_jsonb(t)) from public.badge_activities t where t.kar_id = current_kar), '[]'::jsonb),
            'scouts', coalesce((select jsonb_agg(to_jsonb(t)) from public.scouts t where t.kar_id = current_kar), '[]'::jsonb),
            'scout_badges', coalesce((select jsonb_agg(to_jsonb(t)) from public.scout_badges t join public.scouts s on s.id = t.scout_id where s.kar_id = current_kar), '[]'::jsonb),
            'arrangemang', coalesce((select jsonb_agg(to_jsonb(t)) from public.arrangemang t where t.kar_id = current_kar), '[]'::jsonb),
            'materialmallar', coalesce((select jsonb_agg(to_jsonb(t)) from public.materialmallar t where t.kar_id = current_kar), '[]'::jsonb),
            'slap', coalesce((select jsonb_agg(to_jsonb(t)) from public.slap t where t.kar_id = current_kar), '[]'::jsonb),
            'arshjul', coalesce((select jsonb_agg(to_jsonb(t)) from public.arshjul t where t.kar_id = current_kar), '[]'::jsonb),
            'kar_arshjul_settings', coalesce((select jsonb_agg(to_jsonb(t)) from public.kar_arshjul_settings t where t.kar_id = current_kar), '[]'::jsonb),
            'kokbok_recept', coalesce((select jsonb_agg(to_jsonb(t)) from public.kokbok_recept t where t.kar_id = current_kar), '[]'::jsonb),
            'kokbok_recept_kategorier', coalesce((select jsonb_agg(to_jsonb(t)) from public.kokbok_recept_kategorier t join public.kokbok_recept r on r.id = t.recept_id where r.kar_id = current_kar), '[]'::jsonb),
            'planerade_lagerbal', coalesce((select jsonb_agg(to_jsonb(t)) from public.planerade_lagerbal t where t.kar_id = current_kar), '[]'::jsonb)
        ),
        'schema', (
            select jsonb_object_agg(t.name, (
                select jsonb_agg(a.attname order by a.attnum)
                from pg_catalog.pg_attribute a
                where a.attrelid = to_regclass(format('public.%I', t.name))
                  and a.attnum > 0 and not a.attisdropped
            ))
            from unnest(array[
                'planeringar', 'badge_notes', 'badge_placements', 'aktiviteter', 'custom_badges', 'badge_activities',
                    'kar_shirt_guides', 'scouts', 'scout_badges', 'arrangemang', 'materialmallar', 'slap', 'arshjul', 'kar_arshjul_settings',
                'kokbok_recept', 'kokbok_recept_kategorier', 'planerade_lagerbal'
            ]) as t(name)
        )
    ) into result;
    return result;
end;
$$;

revoke all on function public.export_kar_backup() from public;
grant execute on function public.export_kar_backup() to authenticated;

create or replace function public.restore_kar_backup(backup jsonb, restore_id uuid)
returns text
language plpgsql
security invoker
set search_path = public
as $$
declare
    current_kar uuid := public.current_user_kar_id();
    current_user_id uuid := auth.uid();
    table_name text;
    row_data jsonb;
    source_data jsonb;
    payload_hash text := encode(sha256(convert_to(backup::text, 'UTF8')), 'hex');
    previous_hash text;
    has_rows boolean;
    tables text[] := array[
        'aktiviteter', 'custom_badges', 'scouts', 'kokbok_recept',
        'planeringar', 'arrangemang', 'materialmallar', 'slap', 'arshjul', 'planerade_lagerbal',
        'badge_notes', 'badge_placements', 'kar_shirt_guides', 'badge_activities', 'scout_badges',
        'kokbok_recept_kategorier', 'kar_arshjul_settings'
    ];
begin
    if current_user_id is null or public.current_user_role() <> 'admin' or current_kar is null then
        raise exception 'Endast en administratör med kårtillhörighet kan återställa.';
    end if;
    if restore_id is null or jsonb_typeof(backup) is distinct from 'object'
       or jsonb_typeof(backup->'tables') is distinct from 'object' then
        raise exception 'Ogiltig backup.';
    end if;

    -- Främmande nycklar till kåren hindrar nya kårposter medan importen pågår.
    perform 1 from public.kar where id = current_kar for update;
    select r.payload_hash into previous_hash
    from public.kar_backup_restores r where r.kar_id = current_kar and r.restore_id = restore_kar_backup.restore_id;
    if found then
        if previous_hash <> payload_hash then
            raise exception 'Återställnings-ID har redan använts för en annan backup.';
        end if;
        return 'already_restored';
    end if;

    foreach table_name in array tables loop
        if jsonb_typeof(backup->'tables'->table_name) is distinct from 'array' then
            raise exception 'Tabellen % saknas eller har fel format.', table_name;
        end if;
    end loop;

    foreach table_name in array array[
        'aktiviteter', 'custom_badges', 'scouts', 'kokbok_recept',
        'planeringar', 'arrangemang', 'materialmallar', 'slap', 'arshjul', 'planerade_lagerbal',
        'badge_notes', 'badge_placements', 'kar_shirt_guides', 'badge_activities', 'kar_arshjul_settings'
    ] loop
        execute format('select exists (select 1 from public.%I where kar_id = $1)', table_name)
            into has_rows using current_kar;
        if has_rows then
            raise exception 'Kåren innehåller redan data i %. Import kräver en tom kår.', table_name;
        end if;
    end loop;

    foreach table_name in array tables loop
        for source_data in select value from jsonb_array_elements(backup->'tables'->table_name) loop
            if jsonb_typeof(source_data) is distinct from 'object' then
                raise exception 'Ogiltig rad i %.', table_name;
            end if;
            if exists (
                select 1 from jsonb_object_keys(source_data) as k(key)
                where not exists (
                    select 1 from pg_catalog.pg_attribute a
                    where a.attrelid = to_regclass(format('public.%I', table_name))
                      and a.attnum > 0 and not a.attisdropped and a.attname = k.key
                )
            ) or exists (
                select 1 from pg_catalog.pg_attribute a
                where a.attrelid = to_regclass(format('public.%I', table_name))
                  and a.attnum > 0 and not a.attisdropped and not (source_data ? a.attname)
            ) then
                raise exception 'Kolumnerna i % skiljer sig från måldatabasen.', table_name;
            end if;
            row_data := source_data;
            if row_data ? 'kar_id' then
                row_data := jsonb_set(row_data, '{kar_id}', to_jsonb(current_kar));
            end if;
            if row_data ? 'created_by' or table_name = 'planeringar' then
                row_data := jsonb_set(row_data, '{created_by}',
                    case when table_name = 'planeringar' then to_jsonb(current_user_id) else 'null'::jsonb end);
            end if;
            if row_data ? 'updated_by' then
                row_data := jsonb_set(row_data, '{updated_by}', 'null'::jsonb);
            end if;
            if row_data ? 'share_token' then
                row_data := jsonb_set(row_data, '{share_token}', 'null'::jsonb);
            end if;
            if table_name in ('planeringar', 'arrangemang', 'arshjul') then
                if jsonb_typeof(row_data->'data') is distinct from 'object' then
                    raise exception 'Ogiltigt JSON-innehåll i %.', table_name;
                end if;
                row_data := jsonb_set(row_data, '{data}',
                    ((row_data->'data') - array['created_by', 'created_by_name', 'updated_by_name',
                        'share_token', 'local_kar_id', 'local_only', 'keep_local'])
                    || case when table_name = 'planeringar'
                        then jsonb_build_object('created_by', current_user_id)
                        else '{}'::jsonb end);
            end if;
            execute format('insert into public.%1$I select (jsonb_populate_record(null::public.%1$I, $1)).*', table_name)
                using row_data;
        end loop;
    end loop;

    insert into public.kar_backup_restores (kar_id, restore_id, payload_hash)
    values (current_kar, restore_id, payload_hash);
    return 'restored';
end;
$$;

revoke all on function public.restore_kar_backup(jsonb, uuid) from public;
grant execute on function public.restore_kar_backup(jsonb, uuid) to authenticated;
