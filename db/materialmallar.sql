-- Kör efter db/schema.sql och före db/kar-backup.sql.
create table if not exists public.materialmallar (
    id uuid primary key,
    kar_id uuid not null references public.kar(id) on delete cascade,
    created_by uuid references public.profiles(id) on delete set null,
    title text not null check (length(trim(title)) between 1 and 120),
    items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array'),
    version integer not null default 1 check (version > 0),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists materialmallar_kar_idx on public.materialmallar (kar_id);

create or replace function public.materialmallar_update_version()
returns trigger language plpgsql set search_path = public as $$
begin
    new.version := old.version + 1;
    new.updated_at := now();
    return new;
end;
$$;

drop trigger if exists materialmallar_update_version on public.materialmallar;
create trigger materialmallar_update_version
    before update on public.materialmallar
    for each row execute function public.materialmallar_update_version();

alter table public.materialmallar enable row level security;
revoke all on public.materialmallar from public, anon;
grant select, insert, update, delete on public.materialmallar to authenticated;

drop policy if exists "materialmallar_select_kar" on public.materialmallar;
create policy "materialmallar_select_kar" on public.materialmallar
    for select to authenticated using (kar_id = public.current_user_kar_id());

drop policy if exists "materialmallar_insert_leader" on public.materialmallar;
create policy "materialmallar_insert_leader" on public.materialmallar
    for insert to authenticated
    with check (public.current_user_is_leader() and kar_id = public.current_user_kar_id());

drop policy if exists "materialmallar_update_leader" on public.materialmallar;
create policy "materialmallar_update_leader" on public.materialmallar
    for update to authenticated
    using (public.current_user_is_leader() and kar_id = public.current_user_kar_id())
    with check (public.current_user_is_leader() and kar_id = public.current_user_kar_id());

drop policy if exists "materialmallar_delete_leader" on public.materialmallar;
create policy "materialmallar_delete_leader" on public.materialmallar
    for delete to authenticated
    using (public.current_user_is_leader() and kar_id = public.current_user_kar_id());
