-- Kör efter db/kar-backup.sql. Selektiv import skapar enbart nya poster.
create table if not exists public.kar_backup_copies (
    kar_id uuid not null references public.kar(id) on delete cascade,
    operation_id uuid not null,
    payload_hash text not null,
    primary key (kar_id, operation_id)
);

alter table public.kar_backup_copies add column if not exists result text;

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
    previous_result text;
    inserted integer;
    notes_inserted integer := 0;
    notes_skipped integer := 0;
    links_inserted integer := 0;
    links_existing integer := 0;
    links_unresolved jsonb := '[]'::jsonb;
    target_badge text;
    reference jsonb;
    expected jsonb;
    actual jsonb;
    reference_table text;
    reference_id text;
    tables text[] := array['aktiviteter', 'kokbok_recept', 'kokbok_recept_kategorier', 'planerade_lagerbal', 'arshjul', 'custom_badges', 'badge_notes', 'arrangemang', 'planeringar', 'badge_activities'];
    standard_badges text[] := array[
        'varme', 'tanda', 'brinna', 'elda', 'ta_fyr', 'smaka', 'matettan', 'mattvaan', 'mattrean', 'mat_avancerat',
        'skogsgourmet', 'fika', 'bygga', 'surra', 'bygga_avancerat', 'bygga_permanent', 'utforska', 'hitta', 'karta',
        'navigera', 'goda_garningar', 'varldsforbattraren', 'superhjalte', 'aj', 'plastra', 'hjalpa', 'radda',
        'sortera_och_atervinn', 'hallbarhet', 'klimat', 'minipatrullen', 'bra_kompis', 'forebild', 'superpatrullen',
        'pyssla', 'skapa', 'sy', 'fixa', 'hantverk', 'far_till_troja', 'forsta_repmarket', 'andra_repmarket',
        'tredje_repmarket', 'sno', 'morker', 'vader', 'ny_i_naturen', 'naturligt', 'fauna', 'flora', 'skogsexpert',
        'klura', 'losa', 'koda', 'livraddning', 'isvett', 'sjovett', 'kapsejsa', 'leka', 'barkbat', 'racing',
        'da_och_nu', 'internationellt', 'varldens_utmaning', 'upptack_varlden', 'varldsmedborgare', 'klattring',
        'klattra_kebnekaise', 'klattra_everest', 'grottning', 'dykning', 'pa_ytan', 'under_ytan', 'vatten', 'spela',
        'fota', 'filma', 'musik', 'instrument', 'orkester', 'skogsrejv', 'min_rost', 'demokrati', 'lagerbal',
        'dassmarket', 'kroppslig_halsa', 'psykisk_halsa', 'paddla', 'paddla_vanern', 'paddla_gotland', 'inkludering',
        'genus_hbtqplus', 'livsaskadning', 'materialvard', 'reparera', 'vara_ute_vinter', 'vara_ute_staden',
        'vara_ute_skogen', 'vara_ute_sjon', 'vara_ute_fjall', 'vara_ute_sjalv', 'vandra_sjalv',
        'vandra_goteborg_stockholm', 'vandra_sverige', 'offline', 'overlevnad', 'dygna', 'hela_aret_runt',
        'kottmarket', 'kottmarket_rover', 'sova_borta_helg', 'sova_borta_vecka', 'sova_borta_manad',
        'sova_borta_100', 'sova_borta_ar', 'mitt_eget_marke', 'froet', 'blomman', 'skorden', 'experimentettan',
        'experimenttvaan', 'experimenttrean', 'saker_pa_natet', 'tekniken', 'maskinen', 'innovationen', 'spara',
        'budgetera', 'deklarera', 'specialistmarken', 'familjescout_bla', 'tidsspar', 'fotspar', 'ljusspar',
        'djurspar', 'berattelsen', 'fjarran', 'horisonten', 'manniskan', 'nara', 'vagen', 'bygget', 'forebilden',
        'hajken', 'miljon', 'motet', 'rosten', 'scenen', 'varlden', 'kniv', 'yxa_och_sag', 'simma', 'oppet_hav',
        'stormkok', 'hlr', 'kustske', '100_scout', '12_12_sova', '12_12_bada', '12_12_vandra', 'HYX'
    ];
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
        if table_name in ('arshjul', 'custom_badges', 'badge_notes', 'arrangemang', 'planeringar', 'badge_activities') and not (items ? table_name) then
            continue;
        end if;
        if jsonb_typeof(items->table_name) is distinct from 'array' then
            raise exception 'Tabellen % saknas eller har fel format.', table_name;
        end if;
    end loop;
    if jsonb_array_length(items->'aktiviteter') + jsonb_array_length(items->'kokbok_recept')
       + jsonb_array_length(items->'planerade_lagerbal') + coalesce(jsonb_array_length(items->'arshjul'), 0)
       + coalesce(jsonb_array_length(items->'custom_badges'), 0)
       + coalesce(jsonb_array_length(items->'badge_notes'), 0)
       + coalesce(jsonb_array_length(items->'arrangemang'), 0)
       + coalesce(jsonb_array_length(items->'planeringar'), 0)
       + coalesce(jsonb_array_length(items->'badge_activities'), 0) = 0 then
        raise exception 'Välj minst en post att importera.';
    end if;

    input_hash := encode(sha256(convert_to(items::text, 'UTF8')), 'hex');
    insert into public.kar_backup_copies (kar_id, operation_id, payload_hash)
    values (current_kar, copy_kar_backup_items.operation_id, input_hash)
    on conflict on constraint kar_backup_copies_pkey do nothing;
    get diagnostics inserted = row_count;
    if inserted = 0 then
        select c.payload_hash, c.result into previous_hash, previous_result from public.kar_backup_copies c
        where c.kar_id = current_kar and c.operation_id = copy_kar_backup_items.operation_id;
        if previous_hash is distinct from input_hash then
            raise exception 'Import-ID har redan använts för ett annat urval.';
        end if;
        return coalesce(previous_result, 'already_imported');
    end if;

    foreach table_name in array tables loop
        if table_name in ('arshjul', 'custom_badges', 'badge_notes', 'arrangemang', 'planeringar', 'badge_activities') and not (items ? table_name) then
            continue;
        end if;
        for source_data in select value from jsonb_array_elements(items->table_name) loop
            if jsonb_typeof(source_data) is distinct from 'object' then
                raise exception 'Ogiltig rad i %.', table_name;
            end if;
            if table_name = 'badge_notes' then
                if (select count(*) from jsonb_object_keys(source_data)) <> 2
                   or jsonb_typeof(source_data->'badge_id') is distinct from 'string'
                   or jsonb_typeof(source_data->'note') is distinct from 'string'
                   or btrim(source_data->>'note') = '' then
                    raise exception 'Ogiltig märkesanteckning.';
                end if;
                target_badge := source_data->>'badge_id';
                if (select count(*) from jsonb_array_elements(items->'badge_notes') n
                    where n->>'badge_id' = target_badge) <> 1 then
                    raise exception 'Flera anteckningar har samma målmärke.';
                end if;
                if not (target_badge = any(standard_badges)) then
                    perform 1 from public.custom_badges b
                    where b.id = target_badge and b.kar_id = current_kar and b.is_active = true
                    for share;
                    if not found then
                        raise exception 'Målmärket % saknas eller är inaktivt.', target_badge;
                    end if;
                end if;
                insert into public.badge_notes (kar_id, badge_id, note, updated_by)
                values (current_kar, target_badge, source_data->>'note', current_user_id)
                on conflict (kar_id, badge_id) do nothing;
                get diagnostics inserted = row_count;
                notes_inserted := notes_inserted + inserted;
                notes_skipped := notes_skipped + 1 - inserted;
                continue;
            end if;
            if table_name = 'badge_activities' then
                if (select count(*) from jsonb_object_keys(source_data)) <> 5
                   or jsonb_typeof(source_data->'badge_id') is distinct from 'string'
                   or jsonb_typeof(source_data->'activity_id') is distinct from 'string'
                   or jsonb_typeof(source_data->'source_badge_id') is distinct from 'string'
                   or jsonb_typeof(source_data->'source_activity_id') is distinct from 'string'
                   or coalesce(jsonb_typeof(source_data->'expected_activity'), '') not in ('object', 'null')
                   or btrim(source_data->>'badge_id') = '' or btrim(source_data->>'activity_id') = ''
                   or btrim(source_data->>'source_badge_id') = '' or btrim(source_data->>'source_activity_id') = '' then
                    raise exception 'Ogiltig märkes- och aktivitetskoppling.';
                end if;
                target_badge := source_data->>'badge_id';
                reference_id := source_data->>'activity_id';
                if not (target_badge = any(standard_badges)) then
                    perform 1 from public.custom_badges b
                    where b.id = target_badge and b.kar_id = current_kar and b.is_active = true
                    for share;
                    if not found then
                        links_unresolved := links_unresolved || jsonb_build_array(
                            jsonb_build_object('badge_id', source_data->>'source_badge_id',
                                'activity_id', source_data->>'source_activity_id', 'target_badge_id', target_badge,
                                'target_activity_id', reference_id, 'reason', 'Målmärket saknas eller är inaktivt'));
                        continue;
                    end if;
                end if;
                select to_jsonb(a) into actual from public.aktiviteter a where a.id = reference_id for share;
                if actual is null
                   or (source_data->'expected_activity' = 'null'::jsonb and not exists (
                       select 1 from jsonb_array_elements(items->'aktiviteter') a where a->>'id' = reference_id))
                   or (source_data->'expected_activity' <> 'null'::jsonb and
                       (actual - array['created_at', 'updated_at', 'created_by'])
                       is distinct from ((source_data->'expected_activity') - array['created_at', 'updated_at', 'created_by'])) then
                    links_unresolved := links_unresolved || jsonb_build_array(
                        jsonb_build_object('badge_id', source_data->>'source_badge_id',
                            'activity_id', source_data->>'source_activity_id', 'target_badge_id', target_badge,
                            'target_activity_id', reference_id, 'reason', 'Målaktiviteten saknas eller har ändrats'));
                    continue;
                end if;
                insert into public.badge_activities (kar_id, badge_id, activity_id)
                values (current_kar, target_badge, reference_id)
                on conflict (kar_id, badge_id, activity_id) do nothing;
                get diagnostics inserted = row_count;
                links_inserted := links_inserted + inserted;
                links_existing := links_existing + 1 - inserted;
                continue;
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
            if table_name = 'custom_badges' then
                if coalesce(source_data->>'id', '') !~ '^egen-[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
                   or jsonb_typeof(source_data->'namn') is distinct from 'string'
                   or btrim(source_data->>'namn') = '' or length(source_data->>'namn') > 100
                   or jsonb_typeof(source_data->'is_active') is distinct from 'boolean' then
                    raise exception 'Det egna märket har ett ogiltigt ID, namn eller aktiv status.';
                end if;
                if source_data->>'bild' is distinct from 'images/marken/specialistmarken.png' then
                    reference_id := format('%s/%s/copy-%s.png', current_kar, source_data->>'id', operation_id);
                    if coalesce(source_data->>'bild', '') !~ '^https?://[^/?#]+/storage/v1/object/public/badge-images/'
                       or substring(source_data->>'bild' from position('/storage/v1/object/public/badge-images/' in source_data->>'bild')
                           + length('/storage/v1/object/public/badge-images/')) <> reference_id
                       or not exists (select 1 from storage.objects o where o.bucket_id = 'badge-images' and o.name = reference_id) then
                        raise exception 'Märkets uppladdade bild saknas eller har en ogiltig adress.';
                    end if;
                end if;
                if exists (select 1 from public.custom_badges b
                    where b.kar_id = current_kar and b.namn = source_data->>'namn') then
                    raise exception 'Det finns redan ett aktivt eller inaktivt märke med namnet %.', source_data->>'namn';
                end if;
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
            if table_name = 'arrangemang' then
                if jsonb_typeof(source_data->'data') is distinct from 'object'
                    or jsonb_typeof(source_data->'data'->'agenda') is distinct from 'array'
                    or jsonb_typeof(source_data->'data'->'_backup_reference_checks') is distinct from 'array' then
                    raise exception 'Arrangemangets innehåll eller kopplingar har ett ogiltigt format.';
                end if;
                for reference in
                    select jsonb_build_object('table', case when e->>'source_type' = 'activity' then 'aktiviteter' else 'kokbok_recept' end, 'id', e->>'source_id')
                    from jsonb_array_elements(source_data->'data'->'agenda') e
                    where e->>'source_type' in ('activity', 'recipe') and coalesce(e->>'source_id', '') <> ''
                    union
                    select jsonb_build_object('table', 'kokbok_recept', 'id', r #>> '{}')
                    from jsonb_array_elements(source_data->'data'->'agenda') e
                    cross join lateral jsonb_array_elements(coalesce(e->'recipe_ids', '[]'::jsonb)) r
                loop
                    reference_table := reference->>'table';
                    reference_id := reference->>'id';
                    if reference_id is null or reference_id = '' then
                        raise exception 'En koppling saknar ID.';
                    end if;
                    if exists (select 1 from jsonb_array_elements(items->reference_table) r where r->>'id' = reference_id) then
                        continue;
                    end if;
                    select c->'row' into expected
                    from jsonb_array_elements(source_data->'data'->'_backup_reference_checks') c
                    where c->>'table' = reference_table and c->'row'->>'id' = reference_id;
                    if expected is null then
                        raise exception 'Arrangemangets koppling % saknar verifierat mål.', reference_id;
                    end if;
                    execute format('select to_jsonb(t) - array[''id'', ''kar_id'', ''created_by'', ''updated_by'', ''created_at'', ''updated_at''] from public.%I t where t.id::text = $1 and t.kar_id = $2 for share', reference_table)
                        into actual using reference_id, current_kar;
                    if actual is distinct from (expected - array['id', 'kar_id', 'created_by', 'updated_by', 'created_at', 'updated_at']) then
                        raise exception 'Arrangemangets koppling % har ändrats eller saknas. Uppdatera jämförelsen.', reference_id;
                    end if;
                end loop;
            end if;
            if table_name = 'planeringar' then
                if jsonb_typeof(source_data->'data') is distinct from 'object'
                   or jsonb_typeof(source_data->'data'->'activities') is distinct from 'array'
                   or jsonb_typeof(source_data->'data'->'badges') is distinct from 'array'
                   or jsonb_typeof(source_data->'data'->'template_badge_ids') is distinct from 'array'
                   or jsonb_typeof(source_data->'data'->'arrangements') is distinct from 'array'
                   or jsonb_typeof(source_data->'data'->'meetings') is distinct from 'array'
                   or jsonb_typeof(source_data->'data'->'_backup_reference_checks') is distinct from 'array' then
                    raise exception 'Planeringens innehåll eller kopplingar har ett ogiltigt format.';
                end if;
                if exists (
                    select 1 from jsonb_array_elements(source_data->'data'->'meetings') m
                    where jsonb_typeof(m) is distinct from 'object'
                       or jsonb_typeof(m->'activities') is distinct from 'array'
                       or jsonb_typeof(m->'games') is distinct from 'array'
                       or jsonb_typeof(m->'badgeIds') is distinct from 'array'
                       or jsonb_typeof(m->'activityResponsible') is distinct from 'object'
                       or jsonb_typeof(m->'gameResponsible') is distinct from 'object'
                       or exists (select 1 from jsonb_object_keys(m) k where k not in
                           ('id', 'week', 'date', 'responsible', 'location', 'gameResponsible', 'badgeIds',
                            'badgeId', 'games', 'activities', 'activityResponsible', 'notes'))
                ) or exists (
                    select 1 from jsonb_array_elements(source_data->'data'->'arrangements') a
                    where jsonb_typeof(a) is distinct from 'object' or coalesce(a->>'id', '') = ''
                ) then
                    raise exception 'Planeringens möten eller arrangemang har ett ogiltigt format.';
                end if;
                for reference in
                    select jsonb_build_object('table', 'aktiviteter', 'id', a #>> '{}')
                    from jsonb_array_elements(source_data->'data'->'activities') a
                    union
                    select jsonb_build_object('table', 'aktiviteter', 'id', a #>> '{}')
                    from jsonb_array_elements(source_data->'data'->'meetings') m
                    cross join lateral jsonb_array_elements((m->'activities') || (m->'games')) a
                    union
                    select jsonb_build_object('table', 'aktiviteter', 'id', r.key)
                    from jsonb_array_elements(source_data->'data'->'meetings') m
                    cross join lateral jsonb_object_keys((m->'activityResponsible') || (m->'gameResponsible')) r(key)
                    union
                    select jsonb_build_object('table', 'arrangemang', 'id', a->>'id')
                    from jsonb_array_elements(source_data->'data'->'arrangements') a
                loop
                    reference_table := reference->>'table';
                    reference_id := reference->>'id';
                    if reference_id is null or reference_id = '' then
                        raise exception 'En planeringskoppling saknar ID.';
                    end if;
                    if exists (select 1 from jsonb_array_elements(coalesce(items->reference_table, '[]'::jsonb)) r
                               where r->>'id' = reference_id) then
                        continue;
                    end if;
                    select c->'row' into expected
                    from jsonb_array_elements(source_data->'data'->'_backup_reference_checks') c
                    where c->>'table' = reference_table and c->'row'->>'id' = reference_id;
                    if expected is null then
                        raise exception 'Planeringens koppling % saknar verifierat mål.', reference_id;
                    end if;
                    if reference_table = 'aktiviteter' then
                        select to_jsonb(a) into actual from public.aktiviteter a where a.id = reference_id for share;
                        if actual is null or (actual - array['created_at', 'updated_at', 'created_by'])
                            is distinct from (expected - array['created_at', 'updated_at', 'created_by']) then
                            raise exception 'Planeringens koppling % har ändrats eller saknas. Uppdatera jämförelsen.', reference_id;
                        end if;
                    else
                        select to_jsonb(a) into actual from public.arrangemang a
                        where a.id::text = reference_id and a.kar_id = current_kar for share;
                        if actual is null or (actual - array['created_at', 'updated_at', 'created_by'])
                            is distinct from (expected - array['created_at', 'updated_at', 'created_by']) then
                            raise exception 'Planeringens koppling % har ändrats eller saknas. Uppdatera jämförelsen.', reference_id;
                        end if;
                    end if;
                end loop;
                for target_badge in
                    select b #>> '{}' from jsonb_array_elements((source_data->'data'->'badges') || (source_data->'data'->'template_badge_ids')) b
                    union
                    select b #>> '{}' from jsonb_array_elements(source_data->'data'->'meetings') m
                    cross join lateral jsonb_array_elements(m->'badgeIds') b
                    union
                    select m->>'badgeId' from jsonb_array_elements(source_data->'data'->'meetings') m
                    where coalesce(m->>'badgeId', '') <> ''
                loop
                    if target_badge is null or target_badge = '' then
                        raise exception 'En märkeskoppling saknar ID.';
                    end if;
                    if not (target_badge = any(standard_badges)) then
                        perform 1 from public.custom_badges b
                        where b.id = target_badge and b.kar_id = current_kar and b.is_active = true for share;
                        if not found then
                            raise exception 'Planeringens målmärke % saknas eller är inaktivt. Uppdatera jämförelsen.', target_badge;
                        end if;
                    end if;
                end loop;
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
            if table_name = 'custom_badges' then
                row_data := jsonb_set(row_data, '{program}',
                    (select jsonb_build_array(k.namn) from public.kar k where k.id = current_kar));
            end if;
            if table_name = 'arshjul' then
                row_data := jsonb_set(row_data, '{share_token}', 'null'::jsonb);
                row_data := jsonb_set(row_data, '{data}',
                    ((row_data->'data') - array['created_by', 'local_kar_id', 'updated_at', 'local_only', 'keep_local'])
                    || jsonb_build_object('id', row_data->'id', 'name', row_data->'name', 'share_token', null));
            end if;
            if table_name = 'arrangemang' then
                row_data := jsonb_set(row_data, '{share_token}', 'null'::jsonb);
                row_data := jsonb_set(row_data, '{data}',
                    ((row_data->'data') - array['created_by', 'created_by_name', 'updated_by_name', 'local_kar_id',
                        'updated_at', 'local_only', 'keep_local', '_backup_reference_checks'])
                    || jsonb_build_object('id', row_data->'id', 'title', row_data->'title',
                        'start_date', row_data->'start_date', 'end_date', row_data->'end_date',
                        'status', row_data->'status', 'created_by', current_user_id, 'share_token', null));
            end if;
            if table_name = 'planeringar' then
                row_data := jsonb_set(row_data, '{share_token}', 'null'::jsonb);
                row_data := jsonb_set(row_data, '{data}',
                    ((row_data->'data') - array['created_by', 'created_by_name', 'updated_by_name', 'local_kar_id',
                        'updated_at', 'local_only', 'keep_local', '_backup_reference_checks'])
                    || jsonb_build_object('id', row_data->'id', 'name', row_data->'name',
                        'level', coalesce(row_data->>'level', ''), 'year', coalesce(nullif(row_data->'year', 'null'::jsonb), '""'::jsonb),
                        'term', coalesce(row_data->>'term', ''), 'visibility', row_data->'visibility',
                        'created_by', current_user_id, 'share_token', null));
            end if;
            execute format('insert into public.%1$I select (jsonb_populate_record(null::public.%1$I, $1)).*', table_name)
                using row_data;
        end loop;
    end loop;
    if items ? 'badge_activities' then
        previous_result := jsonb_build_object('result', 'imported_links', 'notes_inserted', notes_inserted,
            'notes_skipped', notes_skipped, 'links_inserted', links_inserted,
            'links_existing', links_existing, 'links_unresolved', links_unresolved)::text;
        update public.kar_backup_copies set result = previous_result
        where kar_id = current_kar and kar_backup_copies.operation_id = copy_kar_backup_items.operation_id;
        return previous_result;
    end if;
    if items ? 'badge_notes' then
        previous_result := format('imported_notes:%s:%s', notes_inserted, notes_skipped);
        update public.kar_backup_copies set result = previous_result
        where kar_id = current_kar and kar_backup_copies.operation_id = copy_kar_backup_items.operation_id;
        return previous_result;
    end if;
    return 'imported';
end;
$$;

revoke all on function public.copy_kar_backup_items(jsonb, uuid) from public, anon;
grant execute on function public.copy_kar_backup_items(jsonb, uuid) to authenticated;
