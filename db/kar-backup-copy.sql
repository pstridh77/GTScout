-- Kör efter db/kar-backup.sql. Selektiv import skapar enbart nya poster.
create table if not exists public.kar_backup_copies (
    kar_id uuid not null references public.kar(id) on delete cascade,
    operation_id uuid not null,
    payload_hash text not null,
    primary key (kar_id, operation_id)
);

alter table public.kar_backup_copies enable row level security;
revoke all on public.kar_backup_copies from public, anon, authenticated;

create or replace function public.copy_kar_backup_items(items jsonb, operation_id uuid)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
    current_kar uuid := public.current_user_kar_id();
    current_user_id uuid := auth.uid();
    table_name text;
    source_data jsonb;
    row_data jsonb;
    input_hash text;
    previous_hash text;
    inserted integer;
    tables text[] := array['aktiviteter', 'kokbok_recept', 'kokbok_recept_kategorier', 'planerade_lagerbal', 'arshjul'];
begin
    if current_user_id is null or public.current_user_role() is distinct from 'admin' or current_kar is null then
        raise exception 'Endast en administratör med kårtillhörighet kan importera kopior.';
    end if;
    if operation_id is null or jsonb_typeof(items) is distinct from 'object' then
        raise exception 'Ogiltigt importunderlag.';
    end if;
    if exists (select 1 from jsonb_object_keys(items) k where not (k = any(tables))) then
        raise exception 'Ogiltigt importunderlag.';
    end if;
    foreach table_name in array tables loop
        if table_name = 'arshjul' and not (items ? table_name) then
            continue;
        end if;
        if jsonb_typeof(items->table_name) is distinct from 'array' then
            raise exception 'Tabellen % saknas eller har fel format.', table_name;
        end if;
    end loop;
    if jsonb_array_length(items->'aktiviteter') + jsonb_array_length(items->'kokbok_recept')
       + jsonb_array_length(items->'planerade_lagerbal') + coalesce(jsonb_array_length(items->'arshjul'), 0) = 0 then
        raise exception 'Välj minst en post att importera.';
    end if;

    input_hash := encode(sha256(convert_to(items::text, 'UTF8')), 'hex');
    insert into public.kar_backup_copies (kar_id, operation_id, payload_hash)
    values (current_kar, copy_kar_backup_items.operation_id, input_hash)
    on conflict on constraint kar_backup_copies_pkey do nothing;
    get diagnostics inserted = row_count;
    if inserted = 0 then
        select c.payload_hash into previous_hash from public.kar_backup_copies c
        where c.kar_id = current_kar and c.operation_id = copy_kar_backup_items.operation_id;
        if previous_hash is distinct from input_hash then
            raise exception 'Import-ID har redan använts för ett annat urval.';
        end if;
        return 'already_imported';
    end if;

    foreach table_name in array tables loop
        if table_name = 'arshjul' and not (items ? table_name) then
            continue;
        end if;
        for source_data in select value from jsonb_array_elements(items->table_name) loop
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
            if table_name = 'kokbok_recept_kategorier' and not exists (
                select 1 from jsonb_array_elements(items->'kokbok_recept') r
                where r->>'id' = source_data->>'recept_id'
            ) then
                raise exception 'En receptkategori saknar ett valt recept.';
            end if;
            if table_name = 'arshjul' then
                if jsonb_typeof(source_data->'data') is distinct from 'object'
                    or jsonb_typeof(source_data->'data'->'rings') is distinct from 'array'
                    or jsonb_typeof(source_data->'data'->'events') is distinct from 'array' then
                    raise exception 'Årshjulet har ett ogiltigt format.';
                end if;
                if exists (
                    select 1 from jsonb_array_elements(source_data->'data'->'rings') as r(ring)
                    where jsonb_typeof(ring) is distinct from 'object'
                       or ring->'sync_arrangements' is distinct from 'false'::jsonb
                       or ring->'sync_meetings_from_department' is distinct from 'false'::jsonb
                       or coalesce(ring->'sync_from_wheel', 'null'::jsonb) <> 'null'::jsonb
                ) or exists (
                    select 1 from jsonb_array_elements(source_data->'data'->'events') as e(event)
                    where jsonb_typeof(event) is distinct from 'object'
                       or coalesce(event->>'source_arrangement_id', '') <> ''
                       or coalesce(event->>'source_planning_id', '') <> ''
                       or coalesce(event->>'source_meeting_id', '') <> ''
                       or coalesce(event->>'source_wheel_id', '') <> ''
                       or coalesce(event->>'source_wheel_event_id', '') <> ''
                       or coalesce(event->>'source_wheel_ring_id', '') <> ''
                ) then
                    raise exception 'Årshjulets kopplingar måste kopplas loss före import.';
                end if;
            end if;
            row_data := source_data;
            if row_data ? 'kar_id' then
                row_data := jsonb_set(row_data, '{kar_id}', to_jsonb(current_kar));
            end if;
            if row_data ? 'created_by' then
                row_data := jsonb_set(row_data, '{created_by}', to_jsonb(current_user_id));
            end if;
            if row_data ? 'created_at' then
                row_data := jsonb_set(row_data, '{created_at}', to_jsonb(now()));
            end if;
            if row_data ? 'updated_at' then
                row_data := jsonb_set(row_data, '{updated_at}', to_jsonb(now()));
            end if;
            if table_name = 'arshjul' then
                row_data := jsonb_set(row_data, '{share_token}', 'null'::jsonb);
                row_data := jsonb_set(row_data, '{data}',
                    ((row_data->'data') - array['created_by', 'local_kar_id', 'updated_at', 'local_only', 'keep_local'])
                    || jsonb_build_object('id', row_data->'id', 'name', row_data->'name', 'share_token', null));
            end if;
            execute format('insert into public.%1$I select (jsonb_populate_record(null::public.%1$I, $1)).*', table_name)
                using row_data;
        end loop;
    end loop;
    return 'imported';
end;
$$;

revoke all on function public.copy_kar_backup_items(jsonb, uuid) from public, anon;
grant execute on function public.copy_kar_backup_items(jsonb, uuid) to authenticated;
