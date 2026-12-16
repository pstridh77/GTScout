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

alter table public.leader_documents
    add column if not exists cover_path text;

alter table public.leader_documents
    add column if not exists group_name text check (group_name is null or length(trim(group_name)) between 1 and 80);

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

create table if not exists public.leader_document_order (
    kar_id uuid primary key references public.kar(id) on delete cascade,
    revision uuid not null,
    groups jsonb not null check (jsonb_typeof(groups) = 'array'),
    documents jsonb not null check (jsonb_typeof(documents) = 'array')
);

alter table public.leader_document_order enable row level security;
revoke all on public.leader_document_order from anon;
grant select, insert, update on public.leader_document_order to authenticated;

drop policy if exists "leader_document_order_select_kar_leader" on public.leader_document_order;
create policy "leader_document_order_select_kar_leader" on public.leader_document_order
    for select to authenticated using (
        public.current_user_is_system_admin()
        or (public.current_user_is_leader() and kar_id = public.current_user_kar_id())
    );

drop policy if exists "leader_document_order_insert_kar_admin" on public.leader_document_order;
create policy "leader_document_order_insert_kar_admin" on public.leader_document_order
    for insert to authenticated with check (
        public.current_user_is_system_admin()
        or (public.current_user_role() = 'admin' and kar_id = public.current_user_kar_id())
    );

drop policy if exists "leader_document_order_update_kar_admin" on public.leader_document_order;
create policy "leader_document_order_update_kar_admin" on public.leader_document_order
    for update to authenticated using (
        public.current_user_is_system_admin()
        or (public.current_user_role() = 'admin' and kar_id = public.current_user_kar_id())
    ) with check (
        public.current_user_is_system_admin()
        or (public.current_user_role() = 'admin' and kar_id = public.current_user_kar_id())
    );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'leader-document-covers',
    'leader-document-covers',
    false,
    5242880,
    array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "leader_document_covers_select_kar_leader" on storage.objects;
create policy "leader_document_covers_select_kar_leader" on storage.objects
    for select to authenticated
    using (
        bucket_id = 'leader-document-covers'
        and (
            public.current_user_is_system_admin()
            or (
                public.current_user_is_leader()
                and (storage.foldername(name))[1] = public.current_user_kar_id()::text
            )
        )
    );

drop policy if exists "leader_document_covers_insert_kar_admin" on storage.objects;
create policy "leader_document_covers_insert_kar_admin" on storage.objects
    for insert to authenticated
    with check (
        bucket_id = 'leader-document-covers'
        and (
            public.current_user_is_system_admin()
            or (
                public.current_user_role() = 'admin'
                and (storage.foldername(name))[1] = public.current_user_kar_id()::text
            )
        )
    );

drop policy if exists "leader_document_covers_update_kar_admin" on storage.objects;
create policy "leader_document_covers_update_kar_admin" on storage.objects
    for update to authenticated
    using (
        bucket_id = 'leader-document-covers'
        and (
            public.current_user_is_system_admin()
            or (
                public.current_user_role() = 'admin'
                and (storage.foldername(name))[1] = public.current_user_kar_id()::text
            )
        )
    )
    with check (
        bucket_id = 'leader-document-covers'
        and (
            public.current_user_is_system_admin()
            or (
                public.current_user_role() = 'admin'
                and (storage.foldername(name))[1] = public.current_user_kar_id()::text
            )
        )
    );

drop policy if exists "leader_document_covers_delete_kar_admin" on storage.objects;
create policy "leader_document_covers_delete_kar_admin" on storage.objects
    for delete to authenticated
    using (
        bucket_id = 'leader-document-covers'
        and (
            public.current_user_is_system_admin()
            or (
                public.current_user_role() = 'admin'
                and (storage.foldername(name))[1] = public.current_user_kar_id()::text
            )
        )
    );
