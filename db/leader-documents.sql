-- Ledardokument: kårsvisa länkar till dokument som lagras i exempelvis Teams.
-- Kör efter db/schema.sql.

create table if not exists public.leader_documents (
    id uuid primary key default gen_random_uuid(),
    kar_id uuid not null references public.kar(id) on delete cascade,
    kind text not null check (kind in ('welcome', 'guide', 'handbook', 'appendix', 'safety', 'crisis')),
    title text not null check (length(trim(title)) between 1 and 120),
    description text,
    url text not null check (url ~* '^https://[^[:space:]]+$'),
    sort_order integer not null default 0,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create unique index if not exists leader_documents_one_primary_per_kar
    on public.leader_documents (kar_id, kind)
    where kind <> 'appendix';

drop trigger if exists touch_leader_documents_updated_at on public.leader_documents;
create trigger touch_leader_documents_updated_at
    before update on public.leader_documents
    for each row execute function public.touch_updated_at();

alter table public.leader_documents enable row level security;

revoke all on public.leader_documents from anon;
grant select, insert, update, delete on public.leader_documents to authenticated;

drop policy if exists "leader_documents_select_kar_leader" on public.leader_documents;
create policy "leader_documents_select_kar_leader" on public.leader_documents
    for select to authenticated
    using (
        public.current_user_is_system_admin()
        or (
            public.current_user_is_leader()
            and kar_id = public.current_user_kar_id()
        )
    );

drop policy if exists "leader_documents_insert_kar_admin" on public.leader_documents;
create policy "leader_documents_insert_kar_admin" on public.leader_documents
    for insert to authenticated
    with check (
        public.current_user_is_system_admin()
        or (
            public.current_user_role() = 'admin'
            and kar_id = public.current_user_kar_id()
        )
    );

drop policy if exists "leader_documents_update_kar_admin" on public.leader_documents;
create policy "leader_documents_update_kar_admin" on public.leader_documents
    for update to authenticated
    using (
        public.current_user_is_system_admin()
        or (
            public.current_user_role() = 'admin'
            and kar_id = public.current_user_kar_id()
        )
    )
    with check (
        public.current_user_is_system_admin()
        or (
            public.current_user_role() = 'admin'
            and kar_id = public.current_user_kar_id()
        )
    );

drop policy if exists "leader_documents_delete_kar_admin" on public.leader_documents;
create policy "leader_documents_delete_kar_admin" on public.leader_documents
    for delete to authenticated
    using (
        public.current_user_is_system_admin()
        or (
            public.current_user_role() = 'admin'
            and kar_id = public.current_user_kar_id()
        )
    );
