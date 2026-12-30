-- Kör efter db/schema.sql och före db/kar-backup.sql.
create table if not exists public.slap (
    id uuid primary key,
    kar_id uuid not null references public.kar(id) on delete cascade,
    created_by uuid references public.profiles(id) on delete set null,
    name text not null check (length(trim(name)) between 1 and 120),
    payload_kg numeric(8,3) check (payload_kg >= 0 and payload_kg <= 10000),
    version integer not null default 1 check (version > 0),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists slap_kar_idx on public.slap (kar_id);

create or replace function public.slap_update_version()
returns trigger language plpgsql set search_path = public as $$
begin
    new.version := old.version + 1;
    new.updated_at := now();
    return new;
end;
$$;

drop trigger if exists slap_update_version on public.slap;
create trigger slap_update_version before update on public.slap
    for each row execute function public.slap_update_version();

alter table public.slap enable row level security;
revoke all on public.slap from public, anon;
grant select, insert, update, delete on public.slap to authenticated;

drop policy if exists "slap_select_kar" on public.slap;
create policy "slap_select_kar" on public.slap for select to authenticated
    using (kar_id = public.current_user_kar_id());
drop policy if exists "slap_insert_leader" on public.slap;
create policy "slap_insert_leader" on public.slap for insert to authenticated
    with check (public.current_user_is_leader() and kar_id = public.current_user_kar_id());
drop policy if exists "slap_update_leader" on public.slap;
create policy "slap_update_leader" on public.slap for update to authenticated
    using (public.current_user_is_leader() and kar_id = public.current_user_kar_id())
    with check (public.current_user_is_leader() and kar_id = public.current_user_kar_id());
drop policy if exists "slap_delete_leader" on public.slap;
create policy "slap_delete_leader" on public.slap for delete to authenticated
    using (public.current_user_is_leader() and kar_id = public.current_user_kar_id());
