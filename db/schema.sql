-- GTScout – steg 1: kårer och användarhantering
-- Kör hela filen i Supabase SQL Editor (Database > SQL Editor).

-- ── Roller ───────────────────────────────────────────────────────────────────
do $$
begin
    if not exists (select 1 from pg_type where typname = 'user_role') then
        create type public.user_role as enum ('gast', 'ledare', 'admin');
    end if;
end
$$;

-- ── Kårer ────────────────────────────────────────────────────────────────────
create table if not exists public.kar (
    id uuid primary key default gen_random_uuid(),
    namn text not null unique,
    ort text,
    latitude double precision,
    longitude double precision,
    created_at timestamptz not null default now()
);

-- Kårens hemmaplats används för soluppgång/solnedgång i planering och arrangemang.
alter table public.kar add column if not exists latitude double precision;
alter table public.kar add column if not exists longitude double precision;
alter table public.kar add column if not exists default_planning_template text;
alter table public.kar drop constraint if exists kar_latitude_range;
alter table public.kar add constraint kar_latitude_range check (latitude is null or abs(latitude) <= 90);
alter table public.kar drop constraint if exists kar_longitude_range;
alter table public.kar add constraint kar_longitude_range check (longitude is null or abs(longitude) <= 180);

-- ── Profiler (en rad per konto i auth.users) ─────────────────────────────────
create table if not exists public.profiles (
    id uuid primary key references auth.users(id) on delete cascade,
    email text not null,
    full_name text,
    role public.user_role not null default 'gast',
    scout_read boolean not null default false,
    scout_write boolean not null default false,
    kar_id uuid references public.kar(id) on delete set null,
    requested_kar_id uuid references public.kar(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.profiles
    add column if not exists requested_kar_id uuid references public.kar(id) on delete set null;

alter table public.profiles
    add column if not exists scout_read boolean not null default false;

alter table public.profiles
    add column if not exists scout_write boolean not null default false;

update public.profiles
set scout_read = false,
    scout_write = false
where role = 'gast';

do $$
begin
    if not exists (
        select 1 from pg_constraint where conname = 'profiles_scout_permissions_role_check'
    ) then
        alter table public.profiles
            add constraint profiles_scout_permissions_role_check
            check (role <> 'gast' or (not scout_read and not scout_write));
    end if;
end
$$;

create index if not exists profiles_kar_id_idx on public.profiles (kar_id);
create index if not exists profiles_requested_kar_id_idx on public.profiles (requested_kar_id);

-- Skapa profil automatiskt när ett konto registreras. Önskad kår är bara en
-- ansökan – en admin måste sätta kar_id för att ge åtkomst till kårens data.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    insert into public.profiles (id, email, full_name, requested_kar_id)
    values (
        new.id,
        new.email,
        nullif(new.raw_user_meta_data ->> 'full_name', ''),
        (select id from public.kar where id::text = new.raw_user_meta_data ->> 'requested_kar_id')
    )
    on conflict (id) do nothing;
    return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
    after insert on auth.users
    for each row execute function public.handle_new_user();

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

drop trigger if exists profiles_touch_updated_at on public.profiles;
create trigger profiles_touch_updated_at
    before update on public.profiles
    for each row execute function public.touch_updated_at();

-- ── Hjälpfunktioner (security definer för att undvika rekursiva RLS-anrop) ───
create or replace function public.current_user_role()
returns public.user_role
language sql
stable
security definer
set search_path = public
as $$
    select coalesce((select role from public.profiles where id = auth.uid()), 'gast'::public.user_role);
$$;

create or replace function public.current_user_kar_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
    select kar_id from public.profiles where id = auth.uid();
$$;

create or replace function public.current_user_is_leader()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select public.current_user_role() in ('ledare', 'admin');
$$;

-- Administratörer har alltid åtkomst. För övriga användare måste den tilldelas
-- uttryckligen av en administratör i samma kår.
create or replace function public.current_user_can_read_scouts()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select public.current_user_role() = 'admin'
        or (
            public.current_user_role() = 'ledare'
            and coalesce((select scout_read or scout_write from public.profiles where id = auth.uid()), false)
        );
$$;

create or replace function public.current_user_can_write_scouts()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select public.current_user_role() = 'admin'
        or (
            public.current_user_role() = 'ledare'
            and coalesce((select scout_write from public.profiles where id = auth.uid()), false)
        );
$$;

-- En admin utan egen kårtillhörighet är systemadmin och hanterar alla kårer.
create or replace function public.current_user_is_system_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select public.current_user_role() = 'admin' and public.current_user_kar_id() is null;
$$;

-- Används i profiles_update_self för att jämföra oförändrade värden utan att
-- fråga profiles-tabellen direkt (annars uppstår rekursiv RLS-utvärdering).
create or replace function public.current_user_scout_read()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select scout_read from public.profiles where id = auth.uid();
$$;

create or replace function public.current_user_scout_write()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select scout_write from public.profiles where id = auth.uid();
$$;

-- Konton måste tas bort från auth.users, inte bara från profiltabellen.
create or replace function public.delete_user_by_admin(target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
    target_kar_id uuid;
begin
    if target_user_id = auth.uid() then
        raise exception 'Du kan inte ta bort ditt eget konto.';
    end if;

    select kar_id into target_kar_id
    from public.profiles
    where id = target_user_id;

    if not found then
        raise exception 'Användaren finns inte.';
    end if;

    if not public.current_user_is_system_admin()
       and not (
           public.current_user_role() = 'admin'
           and target_kar_id = public.current_user_kar_id()
       ) then
        raise exception 'Du saknar behörighet att ta bort användaren.';
    end if;

    delete from auth.users where id = target_user_id;
end;
$$;

revoke all on function public.delete_user_by_admin(uuid) from public;
grant execute on function public.delete_user_by_admin(uuid) to authenticated;

-- Endast administratörer får se verifieringsstatus för profiler de kan hantera.
create or replace function public.admin_email_confirmation_status()
returns table (user_id uuid, auth_email text, email_confirmed boolean)
language plpgsql
security definer
set search_path = ''
as $$
begin
    if auth.uid() is null or public.current_user_role() <> 'admin' then
        raise exception 'Endast administratörer kan se verifieringsstatus.';
    end if;

    return query
    select p.id, u.email::text, u.email_confirmed_at is not null
    from public.profiles p
    join auth.users u on u.id = p.id
    where public.current_user_is_system_admin()
       or p.kar_id is null
       or p.kar_id = public.current_user_kar_id()
       or p.requested_kar_id = public.current_user_kar_id();
end;
$$;

revoke all on function public.admin_email_confirmation_status() from public, anon;
grant execute on function public.admin_email_confirmation_status() to authenticated;

-- ── Planeringar ──────────────────────────────────────────────────────────────
-- Varje planering sparas som ett JSON-dokument så att klientens datamodell kan
-- utvecklas utan schemaändringar. Kolumnerna utanför data är till för filtrering.
create table if not exists public.planeringar (
    id uuid primary key,
    kar_id uuid not null references public.kar(id) on delete cascade,
    created_by uuid references public.profiles(id) on delete set null,
    name text not null default '',
    level text,
    year integer,
    term text,
    share_token uuid unique,
    -- private: bara ägare + admin ser/ändrar. kar_view: hela kåren ser, bara ägare + admin ändrar.
    -- kar_edit: hela kåren ser och ändrar (tidigare standardbeteende).
    visibility text not null default 'kar_edit',
    data jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint planeringar_visibility_check check (visibility in ('private', 'kar_view', 'kar_edit'))
);

alter table public.planeringar
    add column if not exists visibility text not null default 'kar_edit';

alter table public.planeringar
    add column if not exists share_token uuid unique;

create or replace function public.get_shared_planning(requested_token uuid)
returns table (id uuid, data jsonb, visibility text)
language sql
stable
security definer
set search_path = public
as $$
    select p.id, p.data, p.visibility
    from public.planeringar p
    where p.share_token = requested_token;
$$;

revoke all on function public.get_shared_planning(uuid) from public;
grant execute on function public.get_shared_planning(uuid) to anon, authenticated;

do $$
begin
    if not exists (
        select 1 from pg_constraint where conname = 'planeringar_visibility_check'
    ) then
        alter table public.planeringar
            add constraint planeringar_visibility_check check (visibility in ('private', 'kar_view', 'kar_edit'));
    end if;
end
$$;

create index if not exists planeringar_kar_id_idx on public.planeringar (kar_id);

drop trigger if exists planeringar_touch_updated_at on public.planeringar;
create trigger planeringar_touch_updated_at
    before update on public.planeringar
    for each row execute function public.touch_updated_at();

-- ── Märkesanteckningar ───────────────────────────────────────────────────────
-- En anteckning per märke och kår.
create table if not exists public.badge_notes (
    kar_id uuid not null references public.kar(id) on delete cascade,
    badge_id text not null,
    note text not null default '',
    updated_by uuid references public.profiles(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (kar_id, badge_id)
);

-- Kårens egen rekommendation för var ett märke ska placeras.
create table if not exists public.badge_placements (
    kar_id uuid not null references public.kar(id) on delete cascade,
    badge_id text not null,
    placement text not null,
    updated_by uuid references public.profiles(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (kar_id, badge_id),
    constraint badge_placements_badge_id_check check (length(btrim(badge_id)) > 0),
    constraint badge_placements_placement_check check (
        length(btrim(placement)) between 1 and 200
    )
);

-- En skjortguide per kår, som administratören kan hantera.
create table if not exists public.kar_shirt_guides (
    kar_id uuid primary key references public.kar(id) on delete cascade,
    image_path text not null,
    description text not null default 'Bilden visar kårens rekommendation för var märken placeras på scoutskjortan.',
    updated_by uuid references public.profiles(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint kar_shirt_guides_image_path_check check (
        image_path like kar_id::text || '/%'
    )
);

alter table public.kar_shirt_guides add column if not exists description text not null
    default 'Bilden visar kårens rekommendation för var märken placeras på scoutskjortan.';

-- ── Aktiviteter ─────────────────────────────────────────────────────────────
-- Aktiviteter är globala att läsa (även för gäster), men ägs av en kår.
-- Endast ledare/admin i ägande kår får ändra.
create table if not exists public.aktiviteter (
    id text primary key,
    kar_id uuid not null references public.kar(id) on delete cascade,
    created_by uuid references public.profiles(id) on delete set null,
    namn text not null,
    kategori text,
    malgrupp text[] not null default '{}',
    beskrivning text,
    tid text,
    material text[] not null default '{}',
    genomforande text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.aktiviteter
    add column if not exists malgrupp text[] not null default '{}';

create index if not exists aktiviteter_kar_id_idx on public.aktiviteter (kar_id);
create index if not exists aktiviteter_namn_idx on public.aktiviteter (namn);

drop trigger if exists aktiviteter_touch_updated_at on public.aktiviteter;
create trigger aktiviteter_touch_updated_at
    before update on public.aktiviteter
    for each row execute function public.touch_updated_at();

-- ── Kårägda märken ──────────────────────────────────────────────────────────
-- Egna märken delas inom kåren. ID-prefixet skiljer dem från märkena i JSON-filen.
create table if not exists public.custom_badges (
    id text primary key,
    kar_id uuid not null references public.kar(id) on delete cascade,
    created_by uuid references public.profiles(id) on delete set null,
    namn text not null,
    kategori text,
    malgrupp text[] not null default '{}',
    inledning text,
    kriterier text[] not null default '{}',
    program text[] not null default '{}',
    typ text not null default 'Eget märke',
    bild text not null default 'images/marken/specialistmarken.png',
    is_active boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint custom_badges_id_check check (id like 'egen-%'),
    constraint custom_badges_kar_namn_unique unique (kar_id, namn)
);

alter table public.custom_badges
    alter column program set default '{}';

do $$
declare
    has_affiliation boolean;
begin
    if exists (
        select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'custom_badges' and column_name = 'tillhorighet'
    ) then
        execute $query$select exists (
            select 1 from public.custom_badges where nullif(btrim(tillhorighet), '') is not null
        )$query$ into has_affiliation;
        if has_affiliation then
            raise exception 'Märken har sparad tillhörighet. Kontrollera uppgifterna innan kolumnen tas bort.';
        end if;
    end if;
end
$$;

drop function if exists public.get_shared_badge(text);
alter table public.custom_badges drop column if exists tillhorighet;

create index if not exists custom_badges_kar_id_idx on public.custom_badges (kar_id);

drop trigger if exists custom_badges_touch_updated_at on public.custom_badges;
create trigger custom_badges_touch_updated_at
    before update on public.custom_badges
    for each row execute function public.touch_updated_at();

create function public.get_shared_badge(requested_id text)
returns table (
    id text,
    kar_id uuid,
    namn text,
    kategori text,
    malgrupp text[],
    inledning text,
    kriterier text[],
    program text[],
    typ text,
    bild text,
    is_active boolean
)
language sql
stable
security definer
set search_path = public
as $$
    select
        badge.id,
        badge.kar_id,
        badge.namn,
        badge.kategori,
        badge.malgrupp,
        badge.inledning,
        badge.kriterier,
        badge.program,
        badge.typ,
        badge.bild,
        badge.is_active
    from public.custom_badges badge
    where badge.id = requested_id
      and badge.is_active = true;
$$;

revoke all on function public.get_shared_badge(text) from public;
grant execute on function public.get_shared_badge(text) to anon, authenticated;

-- Kårspecifika kopplingar mellan märken och aktiviteter. Aktiviteten kan ägas
-- av vilken kår som helst (delad aktivitetsbank) – behörigheten för länken
-- avgörs av länkens egen kar_id, se RLS-policyn nedan.
create table if not exists public.badge_activities (
    kar_id uuid not null references public.kar(id) on delete cascade,
    badge_id text not null,
    activity_id text not null references public.aktiviteter(id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (kar_id, badge_id, activity_id)
);

create index if not exists badge_activities_badge_id_idx on public.badge_activities (badge_id);
create index if not exists badge_activities_activity_id_idx on public.badge_activities (activity_id);

-- ── Scoutspårning ───────────────────────────────────────────────────────────
-- Enkel kårintern lista över scouter och deras märkesstatus.
create table if not exists public.scouts (
    id uuid primary key default gen_random_uuid(),
    kar_id uuid not null references public.kar(id) on delete cascade,
    namn text not null,
    fodelsear integer not null,
    aktiv boolean not null default true,
    arkiverad_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint scouts_namn_not_blank check (length(trim(namn)) > 0),
    constraint scouts_fodelsear_check check (fodelsear between 1900 and 2200)
);

create table if not exists public.scout_badges (
    scout_id uuid not null references public.scouts(id) on delete cascade,
    badge_id text not null,
    status text not null default 'not_started',
    antal integer not null default 0,
    updated_by uuid references public.profiles(id) on delete set null,
    updated_at timestamptz not null default now(),
    primary key (scout_id, badge_id),
    constraint scout_badges_status_check check (status in ('not_started', 'in_progress', 'completed')),
    constraint scout_badges_antal_check check (antal >= 0)
);

alter table public.scout_badges
    add column if not exists antal integer not null default 0;

alter table public.scouts
    drop column if exists fodelsedatum;

alter table public.scouts
    drop column if exists medlemsnummer;

alter table public.scouts
    drop column if exists created_by;

alter table public.scouts
    add column if not exists arkiverad_at timestamptz;

update public.scouts
set arkiverad_at = updated_at
where not aktiv and arkiverad_at is null;

update public.scouts
set arkiverad_at = null
where aktiv;

drop index if exists scouts_kar_medlemsnummer_idx;

create index if not exists scouts_kar_id_idx on public.scouts (kar_id);
create index if not exists scouts_fodelsear_idx on public.scouts (fodelsear);
create index if not exists scout_badges_scout_id_idx on public.scout_badges (scout_id);

drop trigger if exists scouts_touch_updated_at on public.scouts;
create trigger scouts_touch_updated_at
    before update on public.scouts
    for each row execute function public.touch_updated_at();

create or replace function public.prevent_scout_reactivation_by_leader()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    if not old.aktiv and new.aktiv and public.current_user_role() <> 'admin' then
        raise exception 'Endast administratör kan återaktivera en scout';
    end if;
    return new;
end;
$$;

drop trigger if exists scouts_prevent_reactivation on public.scouts;
create trigger scouts_prevent_reactivation
    before update on public.scouts
    for each row execute function public.prevent_scout_reactivation_by_leader();

create or replace function public.purge_archived_scouts()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    deleted_count integer;
begin
    delete from public.scouts
    where not aktiv
      and arkiverad_at is not null
      and arkiverad_at < now() - interval '1 year';
    get diagnostics deleted_count = row_count;
    return deleted_count;
end;
$$;

revoke all on function public.purge_archived_scouts() from public;
grant execute on function public.purge_archived_scouts() to service_role;

create extension if not exists pg_cron with schema extensions;
do $$
begin
    if exists (select 1 from cron.job where jobname = 'purge-archived-scouts') then
        perform cron.unschedule(jobid) from cron.job where jobname = 'purge-archived-scouts';
    end if;
    perform cron.schedule(
        'purge-archived-scouts',
        '15 3 * * *',
        'select public.purge_archived_scouts();'
    );
end
$$;

alter table public.scouts enable row level security;
alter table public.scout_badges enable row level security;

drop policy if exists "scouts_select_kar" on public.scouts;
create policy "scouts_select_kar" on public.scouts
    for select to authenticated
    using (public.current_user_can_read_scouts() and kar_id = public.current_user_kar_id());

drop policy if exists "scouts_write_leader" on public.scouts;
create policy "scouts_write_leader" on public.scouts
    for all to authenticated
    using (public.current_user_can_write_scouts() and kar_id = public.current_user_kar_id())
    with check (public.current_user_can_write_scouts() and kar_id = public.current_user_kar_id());

drop policy if exists "scout_badges_select_kar" on public.scout_badges;
create policy "scout_badges_select_kar" on public.scout_badges
    for select to authenticated
    using (public.current_user_can_read_scouts() and exists (
        select 1 from public.scouts s
        where s.id = scout_id and s.kar_id = public.current_user_kar_id()
    ));

drop policy if exists "scout_badges_write_leader" on public.scout_badges;
create policy "scout_badges_write_leader" on public.scout_badges
    for all to authenticated
    using (public.current_user_can_write_scouts() and exists (
        select 1 from public.scouts s
        where s.id = scout_id and s.kar_id = public.current_user_kar_id()
    ))
    with check (public.current_user_can_write_scouts() and exists (
        select 1 from public.scouts s
        where s.id = scout_id and s.kar_id = public.current_user_kar_id()
    ));

drop trigger if exists badge_notes_touch_updated_at on public.badge_notes;
create trigger badge_notes_touch_updated_at
    before update on public.badge_notes
    for each row execute function public.touch_updated_at();

drop trigger if exists badge_placements_touch_updated_at on public.badge_placements;
create trigger badge_placements_touch_updated_at
    before update on public.badge_placements
    for each row execute function public.touch_updated_at();

drop trigger if exists kar_shirt_guides_touch_updated_at on public.kar_shirt_guides;
create trigger kar_shirt_guides_touch_updated_at
    before update on public.kar_shirt_guides
    for each row execute function public.touch_updated_at();

-- ── RLS ──────────────────────────────────────────────────────────────────────
alter table public.kar enable row level security;
alter table public.profiles enable row level security;
alter table public.planeringar enable row level security;
alter table public.badge_notes enable row level security;
alter table public.badge_placements enable row level security;
alter table public.kar_shirt_guides enable row level security;
alter table public.aktiviteter enable row level security;
alter table public.custom_badges enable row level security;
alter table public.badge_activities enable row level security;

-- Kårernas namn måste kunna listas innan inloggning, för valet vid registrering.
drop policy if exists "kar_select_all" on public.kar;
create policy "kar_select_all" on public.kar
    for select to anon, authenticated
    using (true);

-- Systemadmin hanterar alla kårer, kårens admin får bara ändra sin egen kår.
drop policy if exists "kar_admin_write" on public.kar;
create policy "kar_admin_write" on public.kar
    for all to authenticated
    using (
        public.current_user_is_system_admin()
        or (public.current_user_role() = 'admin' and id = public.current_user_kar_id())
    )
    with check (
        public.current_user_is_system_admin()
        or (public.current_user_role() = 'admin' and id = public.current_user_kar_id())
    );

drop policy if exists "profiles_select_self" on public.profiles;
create policy "profiles_select_self" on public.profiles
    for select to authenticated
    using (id = auth.uid());

-- Systemadmin ser alla profiler. Kårens admin ser sin egen kår, konton utan kår
-- och de som ansökt till kåren.
drop policy if exists "profiles_select_kar_admin" on public.profiles;
create policy "profiles_select_kar_admin" on public.profiles
    for select to authenticated
    using (
        public.current_user_is_system_admin()
        or (
            public.current_user_role() = 'admin'
            and (
                kar_id is null
                or kar_id = public.current_user_kar_id()
                or requested_kar_id = public.current_user_kar_id()
            )
        )
    );

drop policy if exists "profiles_select_scout_badge_registrars" on public.profiles;
create policy "profiles_select_scout_badge_registrars" on public.profiles
    for select to authenticated
    using (
        public.current_user_is_leader()
        and exists (
            select 1
            from public.scout_badges sb
            join public.scouts s on s.id = sb.scout_id
            where sb.updated_by = profiles.id
              and s.kar_id = public.current_user_kar_id()
        )
    );

-- Egen profil får uppdateras, men inte roll eller kårtillhörighet.
drop policy if exists "profiles_update_self" on public.profiles;
create policy "profiles_update_self" on public.profiles
    for update to authenticated
    using (id = auth.uid())
    with check (
        id = auth.uid()
        and role = public.current_user_role()
        and scout_read is not distinct from public.current_user_scout_read()
        and scout_write is not distinct from public.current_user_scout_write()
        and kar_id is not distinct from public.current_user_kar_id()
    );

-- Systemadmin får tilldela vilken kår som helst. Kårens admin får hantera sin
-- egen kår, icke tilldelade konton och dem som ansökt till kåren.
drop policy if exists "profiles_update_kar_admin" on public.profiles;
create policy "profiles_update_kar_admin" on public.profiles
    for update to authenticated
    using (
        public.current_user_is_system_admin()
        or (
            public.current_user_role() = 'admin'
            and (
                kar_id is null
                or kar_id = public.current_user_kar_id()
                or requested_kar_id = public.current_user_kar_id()
            )
        )
    )
    with check (
        public.current_user_is_system_admin()
        or (
            public.current_user_role() = 'admin'
            -- kårens admin får inte sänka sin egen behörighet; det kräver systemadmin
            and not (id = auth.uid() and role <> 'admin')
            -- kårens admin får aldrig skapa/behålla en systemadmin (admin utan kår)
            and not (role = 'admin' and kar_id is null)
            and (kar_id is null or kar_id = public.current_user_kar_id())
        )
    );

-- Planeringar delas inom kåren men kan göras privata (visibility='private'),
-- och redigering kan begränsas till ägare + admin (visibility='kar_view').
drop policy if exists "planeringar_select_kar" on public.planeringar;
create policy "planeringar_select_kar" on public.planeringar
    for select to authenticated
    using (
        kar_id = public.current_user_kar_id()
        and (
            visibility <> 'private'
            or created_by = auth.uid()
            or public.current_user_role() = 'admin'
        )
    );

drop policy if exists "planeringar_write_leader" on public.planeringar;
create policy "planeringar_write_leader" on public.planeringar
    for insert to authenticated
    with check (
        public.current_user_is_leader()
        and kar_id = public.current_user_kar_id()
    );

-- Ägare och admin får alltid ändra. Övriga ledare får bara ändra när
-- planeringen är satt till visibility='kar_edit'.
drop policy if exists "planeringar_update_leader" on public.planeringar;
create policy "planeringar_update_leader" on public.planeringar
    for update to authenticated
    using (
        kar_id = public.current_user_kar_id()
        and (
            public.current_user_role() = 'admin'
            or created_by = auth.uid()
            or (visibility = 'kar_edit' and public.current_user_is_leader())
        )
    )
    with check (
        kar_id = public.current_user_kar_id()
        and (
            public.current_user_role() = 'admin'
            or created_by = auth.uid()
            or (visibility = 'kar_edit' and public.current_user_is_leader())
        )
    );

-- Admin får radera vilken planering som helst i sin kår.
-- Ledare får bara radera planering de skapat själva.
drop policy if exists "planeringar_delete_admin" on public.planeringar;
create policy "planeringar_delete_admin" on public.planeringar
    for delete to authenticated
    using (
        public.current_user_role() = 'admin'
        and kar_id = public.current_user_kar_id()
    );

drop policy if exists "planeringar_delete_own" on public.planeringar;
create policy "planeringar_delete_own" on public.planeringar
    for delete to authenticated
    using (
        public.current_user_is_leader()
        and kar_id = public.current_user_kar_id()
        and created_by = auth.uid()
    );

-- Anteckningar delas inom kåren och får bara ändras av ledare och admin.
drop policy if exists "badge_notes_select_kar" on public.badge_notes;
create policy "badge_notes_select_kar" on public.badge_notes
    for select to authenticated
    using (kar_id = public.current_user_kar_id());

drop policy if exists "badge_notes_write_leader" on public.badge_notes;
create policy "badge_notes_write_leader" on public.badge_notes
    for all to authenticated
    using (
        public.current_user_is_leader()
        and kar_id = public.current_user_kar_id()
    )
    with check (
        public.current_user_is_leader()
        and kar_id = public.current_user_kar_id()
    );

drop policy if exists "badge_placements_select_kar" on public.badge_placements;
create policy "badge_placements_select_kar" on public.badge_placements
    for select to authenticated
    using (kar_id = public.current_user_kar_id());

drop policy if exists "badge_placements_write_leader" on public.badge_placements;
create policy "badge_placements_write_leader" on public.badge_placements
    for all to authenticated
    using (
        public.current_user_is_leader()
        and kar_id = public.current_user_kar_id()
    )
    with check (
        public.current_user_is_leader()
        and kar_id = public.current_user_kar_id()
    );

drop policy if exists "kar_shirt_guides_select_kar" on public.kar_shirt_guides;
create policy "kar_shirt_guides_select_kar" on public.kar_shirt_guides
    for select to authenticated
    using (kar_id = public.current_user_kar_id());

drop policy if exists "kar_shirt_guides_insert_admin" on public.kar_shirt_guides;
create policy "kar_shirt_guides_insert_admin" on public.kar_shirt_guides
    for insert to authenticated
    with check (
        public.current_user_role() = 'admin'
        and kar_id = public.current_user_kar_id()
    );

drop policy if exists "kar_shirt_guides_update_admin" on public.kar_shirt_guides;
create policy "kar_shirt_guides_update_admin" on public.kar_shirt_guides
    for update to authenticated
    using (
        public.current_user_role() = 'admin'
        and kar_id = public.current_user_kar_id()
    )
    with check (
        public.current_user_role() = 'admin'
        and kar_id = public.current_user_kar_id()
    );

drop policy if exists "kar_shirt_guides_delete_admin" on public.kar_shirt_guides;
create policy "kar_shirt_guides_delete_admin" on public.kar_shirt_guides
    for delete to authenticated
    using (
        public.current_user_role() = 'admin'
        and kar_id = public.current_user_kar_id()
    );

-- Alla får läsa aktiviteter och aktivitetskopplingar, även utan inloggning.
drop policy if exists "aktiviteter_select_all" on public.aktiviteter;
create policy "aktiviteter_select_all" on public.aktiviteter
    for select to anon, authenticated
    using (true);

drop policy if exists "badge_activities_select_all" on public.badge_activities;
create policy "badge_activities_select_all" on public.badge_activities
    for select to anon, authenticated
    using (true);

-- Endast ledare/admin i kåren får skapa och ändra kårens aktiviteter.
drop policy if exists "aktiviteter_write_kar_leader" on public.aktiviteter;
drop policy if exists "aktiviteter_insert_kar_leader" on public.aktiviteter;
create policy "aktiviteter_insert_kar_leader" on public.aktiviteter
    for insert to authenticated
    with check (
        public.current_user_is_leader()
        and kar_id = public.current_user_kar_id()
    );

drop policy if exists "aktiviteter_update_kar_leader" on public.aktiviteter;
create policy "aktiviteter_update_kar_leader" on public.aktiviteter
    for update to authenticated
    using (
        public.current_user_is_leader()
        and kar_id = public.current_user_kar_id()
    )
    with check (
        public.current_user_is_leader()
        and kar_id = public.current_user_kar_id()
    );

-- Kårägda märken syns inom kåren och hanteras av ledare/admin.
drop policy if exists "custom_badges_select_kar" on public.custom_badges;
create policy "custom_badges_select_kar" on public.custom_badges
    for select to authenticated
    using (kar_id = public.current_user_kar_id());

drop policy if exists "custom_badges_insert_kar_leader" on public.custom_badges;
create policy "custom_badges_insert_kar_leader" on public.custom_badges
    for insert to authenticated
    with check (
        public.current_user_is_leader()
        and kar_id = public.current_user_kar_id()
    );

drop policy if exists "custom_badges_update_kar_leader" on public.custom_badges;
drop policy if exists "custom_badges_update_kar_admin" on public.custom_badges;
create policy "custom_badges_update_kar_admin" on public.custom_badges
    for update to authenticated
    using (
        public.current_user_role() = 'admin'
        and kar_id = public.current_user_kar_id()
    )
    with check (
        public.current_user_role() = 'admin'
        and kar_id = public.current_user_kar_id()
    );

-- ── Märkesbilder i Supabase Storage ─────────────────────────────────────────
-- Sökväg: <kar-id>/<badge-id>/<fil-id>.png
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('badge-images', 'badge-images', true, 102400, array['image/png'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "badge_images_insert_kar_leader" on storage.objects;
create policy "badge_images_insert_kar_leader" on storage.objects
    for insert to authenticated
    with check (
        bucket_id = 'badge-images'
        and public.current_user_is_leader()
        and (storage.foldername(name))[1] = public.current_user_kar_id()::text
        and lower(storage.extension(name)) = 'png'
    );

drop policy if exists "badge_images_delete_owner_or_admin" on storage.objects;
create policy "badge_images_delete_owner_or_admin" on storage.objects
    for delete to authenticated
    using (
        bucket_id = 'badge-images'
        and (storage.foldername(name))[1] = public.current_user_kar_id()::text
        and (
            owner_id = auth.uid()::text
            or public.current_user_role() = 'admin'
        )
    );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('kar-shirt-guides', 'kar-shirt-guides', false, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "kar_shirt_guides_storage_select_kar" on storage.objects;
create policy "kar_shirt_guides_storage_select_kar" on storage.objects
    for select to authenticated
    using (
        bucket_id = 'kar-shirt-guides'
        and exists (
            select 1 from public.kar_shirt_guides guide
            where guide.kar_id = public.current_user_kar_id()
              and guide.image_path = storage.objects.name
        )
    );

-- Uppladdning med upsert och städning kräver även läsning av ännu okopplade filer.
drop policy if exists "kar_shirt_guides_storage_select_admin" on storage.objects;
create policy "kar_shirt_guides_storage_select_admin" on storage.objects
    for select to authenticated
    using (
        bucket_id = 'kar-shirt-guides'
        and public.current_user_role() = 'admin'
        and (storage.foldername(name))[1] = public.current_user_kar_id()::text
    );

drop policy if exists "kar_shirt_guides_storage_insert_admin" on storage.objects;
create policy "kar_shirt_guides_storage_insert_admin" on storage.objects
    for insert to authenticated
    with check (
        bucket_id = 'kar-shirt-guides'
        and public.current_user_role() = 'admin'
        and (storage.foldername(name))[1] = public.current_user_kar_id()::text
        and lower(storage.extension(name)) in ('png', 'jpg', 'jpeg', 'webp')
    );

drop policy if exists "kar_shirt_guides_storage_update_admin" on storage.objects;
create policy "kar_shirt_guides_storage_update_admin" on storage.objects
    for update to authenticated
    using (
        bucket_id = 'kar-shirt-guides'
        and public.current_user_role() = 'admin'
        and (storage.foldername(name))[1] = public.current_user_kar_id()::text
    )
    with check (
        bucket_id = 'kar-shirt-guides'
        and public.current_user_role() = 'admin'
        and (storage.foldername(name))[1] = public.current_user_kar_id()::text
        and lower(storage.extension(name)) in ('png', 'jpg', 'jpeg', 'webp')
    );

drop policy if exists "kar_shirt_guides_storage_delete_admin" on storage.objects;
create policy "kar_shirt_guides_storage_delete_admin" on storage.objects
    for delete to authenticated
    using (
        bucket_id = 'kar-shirt-guides'
        and public.current_user_role() = 'admin'
        and (storage.foldername(name))[1] = public.current_user_kar_id()::text
    );

-- Endast administratörer får radera aktiviteter från den egna kåren.
drop policy if exists "aktiviteter_delete_kar_admin" on public.aktiviteter;
create policy "aktiviteter_delete_kar_admin" on public.aktiviteter
    for delete to authenticated
    using (
        public.current_user_role() = 'admin'
        and kar_id = public.current_user_kar_id()
    );

-- Endast ledare/admin i kåren får hantera kårens märkeskopplingar. Aktiviteten
-- som länkas behöver inte ägas av den egna kåren (t.ex. statiska json-aktiviteter
-- eller andra kårers delade aktiviteter) – behörigheten avgörs av kopplingens egen kar_id.
drop policy if exists "badge_activities_write_kar_leader" on public.badge_activities;
create policy "badge_activities_write_kar_leader" on public.badge_activities
    for all to authenticated
    using (
        public.current_user_is_leader()
        and kar_id = public.current_user_kar_id()
    )
    with check (
        public.current_user_is_leader()
        and kar_id = public.current_user_kar_id()
    );

-- ── Kom igång ────────────────────────────────────────────────────────────────-- 1. insert into public.kar (namn, ort) values ('Gullbrandstorps Scoutkår', 'Halmstad');
-- 2. Skapa användaren via Authentication > Users (e-post + lösenord).
-- 3. update public.profiles
--       set role = 'admin',
--           kar_id = (select id from public.kar where namn = 'Gullbrandstorps Scoutkår')
--     where email = 'din@epost.se';