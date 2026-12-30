-- GTScout arrangemang. Kör efter db/schema.sql i samma Supabase-projekt.
-- Arrangemang lagras separat från terminsplaneringar, aktiviteter och recept.

create table if not exists public.arrangemang (
    id uuid primary key,
    kar_id uuid not null references public.kar(id) on delete cascade,
    created_by uuid references public.profiles(id) on delete set null,
    title text not null,
    start_date date not null,
    end_date date not null,
    status text not null default 'planned',
    share_token uuid unique,
    data jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint arrangemang_title_not_blank check (length(trim(title)) > 0),
    constraint arrangemang_date_range_check check (end_date >= start_date),
    constraint arrangemang_status_check check (status in ('planned', 'completed', 'cancelled'))
);

create table if not exists public.arrangemang_attendance (
    arrangemang_id uuid primary key references public.arrangemang(id) on delete cascade,
    kar_id uuid not null references public.kar(id) on delete cascade,
    data jsonb not null default '{"attendees":[],"agenda_overrides":{}}'::jsonb,
    updated_at timestamptz not null default now(),
    constraint arrangemang_attendance_data_object check (jsonb_typeof(data) = 'object')
);

alter table public.arrangemang
    add column if not exists share_token uuid unique;

create or replace function public.get_shared_arrangement(requested_token uuid)
returns table (id uuid, data jsonb)
language sql
stable
security definer
set search_path = public
as $$
    select
        a.id,
        case
            when jsonb_typeof(a.data -> 'agenda') = 'array' then
                jsonb_set(
                    a.data - 'participants' - 'participant_days' - 'participants_override'
                        - 'attendees' - 'attendance' - 'attendee_comments' - 'attendee_ids',
                    '{agenda}',
                    (
                        select coalesce(
                            jsonb_agg(
                                case
                                    when jsonb_typeof(point.value) = 'object' then
                                        point.value - 'participants_override' - 'participants'
                                            - 'participant_days' - 'attendees' - 'attendance'
                                            - 'attendee_comments' - 'attendee_ids'
                                    else point.value
                                end
                                order by point.ordinality
                            ),
                            '[]'::jsonb
                        )
                        from jsonb_array_elements(a.data -> 'agenda') with ordinality as point(value, ordinality)
                    ),
                    false
                )
            else
                a.data - 'participants' - 'participant_days' - 'participants_override'
                    - 'attendees' - 'attendance' - 'attendee_comments' - 'attendee_ids'
        end as data
    from public.arrangemang a
    where a.share_token = requested_token;
$$;

revoke all on function public.get_shared_arrangement(uuid) from public;
grant execute on function public.get_shared_arrangement(uuid) to anon, authenticated;

create or replace function public.archive_arrangement(requested_arrangement_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    current_kar uuid := public.current_user_kar_id();
    arrangement public.arrangemang%rowtype;
    cleaned_data jsonb;
begin
    if auth.uid() is null or public.current_user_role() <> 'admin' then
        raise exception 'Only kår administrators can archive arrangements.' using errcode = '42501';
    end if;
    if current_kar is null then
        raise exception 'A kår must be selected before archiving an arrangement.' using errcode = '42501';
    end if;

    select a.*
    into arrangement
    from public.arrangemang a
    where a.id = requested_arrangement_id
        and a.kar_id = current_kar
    for update;

    if not found then
        raise exception 'Arrangement not found in the current kår.' using errcode = 'P0002';
    end if;

    if coalesce(arrangement.data ->> 'archived_at', '') = '' then
        cleaned_data := arrangement.data
            - 'attendees' - 'attendance' - 'attendee_comments' - 'attendee_ids'
            - 'share_token';

        if jsonb_typeof(arrangement.data -> 'agenda') = 'array' then
            cleaned_data := jsonb_set(
                cleaned_data,
                '{agenda}',
                (
                    select coalesce(
                        jsonb_agg(
                            case
                                when jsonb_typeof(point.value) = 'object' then
                                    (point.value
                                        - 'attendees' - 'attendance' - 'attendee_comments' - 'attendee_ids')
                                else point.value
                            end
                            order by point.ordinality
                        ),
                        '[]'::jsonb
                    )
                    from jsonb_array_elements(arrangement.data -> 'agenda')
                        with ordinality as point(value, ordinality)
                ),
                true
            );
        end if;

        update public.arrangemang
        set share_token = null,
            data = cleaned_data || jsonb_build_object('archived_at', now())
        where id = arrangement.id
            and kar_id = current_kar
        returning * into arrangement;
    end if;

    delete from public.arrangemang_attendance
    where arrangemang_id = arrangement.id
        and kar_id = current_kar;

    return jsonb_build_object(
        'id', arrangement.id,
        'created_by', arrangement.created_by,
        'updated_at', arrangement.updated_at,
        'share_token', null,
        'archived_at', arrangement.data ->> 'archived_at',
        'data', arrangement.data
    );
end;
$$;

revoke all on function public.archive_arrangement(uuid) from public;
grant execute on function public.archive_arrangement(uuid) to authenticated;

create or replace function public.delete_archived_arrangement(requested_arrangement_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    current_kar uuid := public.current_user_kar_id();
    arrangement public.arrangemang%rowtype;
    deleted_id uuid;
begin
    if auth.uid() is null or public.current_user_role() <> 'admin' then
        raise exception 'Only kår administrators can delete archived arrangements.' using errcode = '42501';
    end if;
    if current_kar is null then
        raise exception 'A kår must be selected before deleting an archived arrangement.' using errcode = '42501';
    end if;

    select a.*
    into arrangement
    from public.arrangemang a
    where a.id = requested_arrangement_id
        and a.kar_id = current_kar
    for update;

    if not found then
        raise exception 'Arrangement not found in the current kår.' using errcode = 'P0002';
    end if;
    if coalesce(arrangement.data ->> 'archived_at', '') = '' then
        raise exception 'Only archived arrangements can be permanently deleted.' using errcode = '42501';
    end if;

    delete from public.arrangemang
    where id = arrangement.id
        and kar_id = current_kar
    returning id into deleted_id;

    return jsonb_build_object('id', deleted_id, 'deleted', true);
end;
$$;

revoke all on function public.delete_archived_arrangement(uuid) from public;
grant execute on function public.delete_archived_arrangement(uuid) to authenticated;

create index if not exists arrangemang_kar_dates_idx on public.arrangemang (kar_id, start_date, end_date);
create index if not exists arrangemang_status_idx on public.arrangemang (kar_id, status);

create or replace function public.prevent_arrangement_equipment_downgrade()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
    if old.data #> '{equipment,material_format}' = '4'::jsonb
       and new.data #> '{equipment,material_format}' is distinct from '4'::jsonb then
        raise exception 'Arrangemanget innehåller packstatus för material som den här appversionen inte stöder. Ladda om appen innan du sparar.';
    elsif old.data #> '{equipment,material_format}' = '3'::jsonb
       and new.data #> '{equipment,material_format}' is distinct from '3'::jsonb
       and new.data #> '{equipment,material_format}' is distinct from '4'::jsonb then
        raise exception 'Arrangemanget innehåller materialfördelning per släp som den här appversionen inte stöder. Ladda om appen innan du sparar.';
    elsif old.data #> '{equipment,material_format}' = '2'::jsonb
       and new.data #> '{equipment,material_format}' is distinct from '2'::jsonb then
        if new.data #> '{equipment,material_format}' is distinct from '3'::jsonb
           and new.data #> '{equipment,material_format}' is distinct from '4'::jsonb then
            raise exception 'Arrangemanget innehåller material med kit-innehåll som den här appversionen inte stöder. Ladda om appen innan du sparar.';
        end if;
    elsif old.data #> '{equipment,material_format}' = '1'::jsonb
       and new.data #> '{equipment,material_format}' is distinct from '1'::jsonb
       and new.data #> '{equipment,material_format}' is distinct from '2'::jsonb
       and new.data #> '{equipment,material_format}' is distinct from '3'::jsonb
       and new.data #> '{equipment,material_format}' is distinct from '4'::jsonb then
        raise exception 'Arrangemanget innehåller material med antal och vikter som den här appversionen inte stöder. Ladda om appen innan du sparar.';
    end if;
    return new;
end;
$$;

drop trigger if exists arrangemang_prevent_equipment_downgrade on public.arrangemang;
create trigger arrangemang_prevent_equipment_downgrade
    before update of data on public.arrangemang
    for each row execute function public.prevent_arrangement_equipment_downgrade();

drop trigger if exists arrangemang_touch_updated_at on public.arrangemang;
create trigger arrangemang_touch_updated_at
    before update on public.arrangemang
    for each row execute function public.touch_updated_at();

revoke all on public.arrangemang_attendance from public, anon;
grant select, insert, update, delete on public.arrangemang_attendance to authenticated;

drop trigger if exists arrangemang_attendance_touch_updated_at on public.arrangemang_attendance;
create trigger arrangemang_attendance_touch_updated_at
    before update on public.arrangemang_attendance
    for each row execute function public.touch_updated_at();

alter table public.arrangemang_attendance enable row level security;

drop policy if exists "arrangemang_attendance_select_kar" on public.arrangemang_attendance;
create policy "arrangemang_attendance_select_kar" on public.arrangemang_attendance
    for select to authenticated
    using (
        kar_id = public.current_user_kar_id()
        and exists (
            select 1
            from public.arrangemang a
            where a.id = arrangemang_attendance.arrangemang_id
                and a.kar_id = arrangemang_attendance.kar_id
                and coalesce(a.data ->> 'archived_at', '') = ''
        )
    );

drop policy if exists "arrangemang_attendance_write_leader" on public.arrangemang_attendance;
create policy "arrangemang_attendance_write_leader" on public.arrangemang_attendance
    for all to authenticated
    using (
        public.current_user_is_leader()
        and kar_id = public.current_user_kar_id()
        and exists (
            select 1
            from public.arrangemang a
            where a.id = arrangemang_attendance.arrangemang_id
                and a.kar_id = arrangemang_attendance.kar_id
                and coalesce(a.data ->> 'archived_at', '') = ''
        )
    )
    with check (
        public.current_user_is_leader()
        and kar_id = public.current_user_kar_id()
        and exists (
            select 1
            from public.arrangemang a
            where a.id = arrangemang_attendance.arrangemang_id
                and a.kar_id = arrangemang_attendance.kar_id
                and coalesce(a.data ->> 'archived_at', '') = ''
        )
    );

alter table public.arrangemang enable row level security;

drop policy if exists "arrangemang_select_kar" on public.arrangemang;
create policy "arrangemang_select_kar" on public.arrangemang
    for select to authenticated
    using (kar_id = public.current_user_kar_id());

drop policy if exists "arrangemang_insert_leader" on public.arrangemang;
create policy "arrangemang_insert_leader" on public.arrangemang
    for insert to authenticated
    with check (public.current_user_is_leader() and kar_id = public.current_user_kar_id());

drop policy if exists "arrangemang_update_leader" on public.arrangemang;
create policy "arrangemang_update_leader" on public.arrangemang
    for update to authenticated
    using (
        public.current_user_is_leader()
        and kar_id = public.current_user_kar_id()
        and coalesce(data ->> 'archived_at', '') = ''
    )
    with check (
        public.current_user_is_leader()
        and kar_id = public.current_user_kar_id()
        and coalesce(data ->> 'archived_at', '') = ''
    );

drop policy if exists "arrangemang_delete_leader" on public.arrangemang;
create policy "arrangemang_delete_leader" on public.arrangemang
    for delete to authenticated
    using (
        kar_id = public.current_user_kar_id()
        and (
            (
                public.current_user_is_leader()
                and coalesce(data ->> 'archived_at', '') = ''
            )
            or (
                public.current_user_role() = 'admin'
                and coalesce(data ->> 'archived_at', '') <> ''
            )
        )
    );
