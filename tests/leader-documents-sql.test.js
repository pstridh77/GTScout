const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

let PGlite;
try {
    ({ PGlite } = require("@electric-sql/pglite"));
} catch (error) {
    if (error.code !== "MODULE_NOT_FOUND" || !error.message.includes("'@electric-sql/pglite'")) throw error;
}

async function createDatabase() {
    const db = new PGlite();
    await db.exec(`
            create role anon; create role authenticated;
            create schema storage;
            create table public.kar (id uuid primary key);
            create table storage.buckets (id text primary key, name text, public boolean, file_size_limit integer, allowed_mime_types text[]);
            create table storage.objects (bucket_id text, name text);
            alter table storage.objects enable row level security;
            grant usage on schema storage to authenticated;
            grant select on storage.objects to authenticated;
            create function storage.foldername(text) returns text[] language sql immutable as $$ select string_to_array($1, '/') $$;
            create function public.touch_updated_at() returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
            create function public.current_user_role() returns text language sql stable as $$ select current_setting('test.role', true) $$;
            create function public.current_user_kar_id() returns uuid language sql stable as $$ select nullif(current_setting('test.kar', true), '')::uuid $$;
            create function public.current_user_is_leader() returns boolean language sql stable as $$ select public.current_user_role() in ('ledare', 'admin') $$;
            create function public.current_user_is_system_admin() returns boolean language sql stable as $$ select public.current_user_role() = 'admin' and public.current_user_kar_id() is null $$;
            insert into public.kar values ('00000000-0000-0000-0000-000000000001'), ('00000000-0000-0000-0000-000000000002');
        `);
    return db;
}

const sql = fs.readFileSync(path.join(__dirname, "..", "db", "leader-documents.sql"), "utf8");
const skip = PGlite ? false : "Installera @electric-sql/pglite för PostgreSQL-testet";

test("migrates existing documents and their order safely on repeated runs", { skip }, async () => {
    const db = await createDatabase();
    try {
        await db.exec(`
            create table public.leader_documents (
                id uuid primary key default gen_random_uuid(),
                kar_id uuid not null references public.kar(id) on delete cascade,
                kind text not null check (kind in ('welcome', 'guide', 'handbook', 'appendix', 'safety', 'crisis')),
                title text not null check (length(trim(title)) between 1 and 120),
                description text,
                url text not null check (url ~* '^https://[^[:space:]]+$'),
                sort_order integer not null default 0,
                created_at timestamptz not null default now(),
                updated_at timestamptz not null default now(),
                cover_path text,
                group_name text
            );
            create unique index leader_documents_one_primary_per_kar
                on public.leader_documents (kar_id, kind) where kind <> 'appendix';
            create table public.leader_document_order (
                kar_id uuid primary key references public.kar(id),
                revision uuid not null,
                groups jsonb not null,
                documents jsonb not null
            );
            insert into public.leader_documents (id, kar_id, kind, title, url, group_name)
            values
                ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'welcome', 'Eget välkomstbrev', 'https://example.test/1', null),
                ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'guide', 'Ledar Guide', 'https://example.test/2', null),
                ('20000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'handbook', 'Kårhandbok', 'https://example.test/3', 'Stöd'),
                ('20000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000001', 'safety', 'Säker scout', 'https://example.test/4', null),
                ('20000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000001', 'crisis', 'Krisplan', 'https://example.test/5', null),
                ('20000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000001', 'appendix', 'Policy', 'https://example.test/6', null),
                ('20000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-000000000002', 'guide', 'Annan kår', 'https://example.test/7', null);
            insert into public.leader_document_order (kar_id, revision, groups, documents)
            values ('00000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
                '["Stöd","Kårens dokument","Bilagor & småskrifter"]',
                '["handbook","guide","welcome","appendix:20000000-0000-0000-0000-000000000006","crisis","safety","unknown"]');
        `);
        await db.exec(sql);
        const documents = (await db.query("select id::text, kind, title, group_name from public.leader_documents order by id")).rows;
        assert.deepEqual(documents.map(row => row.kind), ["brev", "dokument", "dokument", "dokument", "dokument", "bilaga", "dokument"]);
        assert.equal(documents[0].title, "Eget välkomstbrev");
        assert.equal(documents[0].group_name, "Kårens dokument");
        assert.equal(documents[2].group_name, "Stöd");
        assert.equal(documents[5].group_name, "Bilagor & småskrifter");
        const order = (await db.query("select revision::text, groups, documents from public.leader_document_order")).rows[0];
        assert.notEqual(order.revision, "10000000-0000-0000-0000-000000000001");
        assert.deepEqual(order.documents, [
            "document:20000000-0000-0000-0000-000000000003",
            "document:20000000-0000-0000-0000-000000000002",
            "document:20000000-0000-0000-0000-000000000001",
            "document:20000000-0000-0000-0000-000000000006",
            "document:20000000-0000-0000-0000-000000000005",
            "document:20000000-0000-0000-0000-000000000004",
            "unknown"
        ]);
        await db.exec(`
            insert into public.leader_documents (kar_id, kind, title, url)
            values ('00000000-0000-0000-0000-000000000001', 'brev', 'Brev 2', 'https://example.test/8'),
                   ('00000000-0000-0000-0000-000000000001', 'bilaga', 'Bilaga 2', 'https://example.test/9');
        `);
        await db.exec(sql);
        assert.deepEqual((await db.query("select id::text, kind, title, group_name from public.leader_documents where title not in ('Brev 2', 'Bilaga 2') order by id")).rows, documents);
        assert.deepEqual((await db.query("select revision::text, groups, documents from public.leader_document_order")).rows[0], order);
        assert.deepEqual((await db.query("select kind from public.leader_documents where title in ('Brev 2', 'Bilaga 2') order by title")).rows.map(row => row.kind), ["bilaga", "brev"]);
        await db.exec("insert into public.leader_documents (kar_id, kind, title, url) values ('00000000-0000-0000-0000-000000000001', 'lank', 'Bokning', 'https://booking.example.test')");
        await db.exec(sql);
        assert.equal((await db.query("select kind from public.leader_documents where title = 'Bokning'")).rows[0].kind, "lank");
        await assert.rejects(db.exec("insert into public.leader_documents (kar_id, kind, title, url) values ('00000000-0000-0000-0000-000000000001', 'lank', 'Fel', 'javascript:alert(1)')"), /check constraint/);
        await assert.rejects(db.exec("insert into public.leader_documents (kar_id, kind, title, url) values ('00000000-0000-0000-0000-000000000001', 'invalid', 'Fel', 'https://example.test')"), /check constraint/);
    } finally {
        await db.close();
    }
});

test("appendices reference only documents in the same kår and survive parent deletion", { skip }, async () => {
    const db = await createDatabase();
    try {
        await db.exec(sql);
        await db.exec(`
            insert into public.leader_documents (id, kar_id, kind, title, url)
            values
                ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'dokument', 'Handbok', 'https://example.test/1'),
                ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'brev', 'Brev', 'https://example.test/2'),
                ('20000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000002', 'dokument', 'Annan kår', 'https://example.test/3'),
                ('20000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000001', 'bilaga', 'Bilaga', 'https://example.test/4');
            update public.leader_documents set parent_document_id = '20000000-0000-0000-0000-000000000001'
                where id = '20000000-0000-0000-0000-000000000004';
        `);
        await db.exec(sql);
        assert.equal((await db.query("select parent_document_id::text as parent from public.leader_documents where title = 'Bilaga'")).rows[0].parent, "20000000-0000-0000-0000-000000000001");
        const updateParent = id => `update public.leader_documents set parent_document_id = '${id}' where title = 'Bilaga'`;
        await assert.rejects(db.exec(updateParent("20000000-0000-0000-0000-000000000002")), /foreign key/);
        await assert.rejects(db.exec(updateParent("20000000-0000-0000-0000-000000000003")), /foreign key/);
        await assert.rejects(db.exec(updateParent("20000000-0000-0000-0000-000000000004")), /check constraint/);
        await assert.rejects(db.exec("update public.leader_documents set kind = 'brev' where title = 'Handbok'"), /foreign key/);
        await assert.rejects(db.exec("update public.leader_documents set kind = 'brev' where title = 'Bilaga'"), /check constraint/);
        await db.exec(`
            set role authenticated;
            select set_config('test.role', 'admin', false);
            select set_config('test.kar', '00000000-0000-0000-0000-000000000001', false);
            delete from public.leader_documents where title = 'Handbok';
        `);
        assert.deepEqual((await db.query("select kind, parent_document_id from public.leader_documents where title = 'Bilaga'")).rows, [
            { kind: "bilaga", parent_document_id: null }
        ]);
    } finally {
        await db.close();
    }
});

test("document ordering is kår-scoped and writable only by admins", { skip }, async () => {
    const db = await createDatabase();
    try {
        await db.exec(sql);
        await db.exec(sql);
        await db.exec(`
            set role authenticated;
            select set_config('test.role', 'admin', false);
            select set_config('test.kar', '00000000-0000-0000-0000-000000000001', false);
            insert into public.leader_document_order (kar_id, revision, groups, documents)
            values ('00000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '["A"]', '["welcome"]');
        `);
        await assert.rejects(db.exec(`
            insert into public.leader_document_order (kar_id, revision, groups, documents)
            values ('00000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', '[]', '[]');
        `), /row-level security/);
        const update = "update public.leader_document_order set revision = '10000000-0000-0000-0000-000000000002' where revision = '10000000-0000-0000-0000-000000000001'";
        assert.equal((await db.query(update)).affectedRows, 1);
        assert.equal((await db.query(update)).affectedRows, 0);
        await db.exec(`select set_config('test.role', 'gast', false);`);
        assert.equal((await db.query("select * from public.leader_document_order")).rows.length, 1);
        assert.equal((await db.query(update)).affectedRows, 0);
        await db.exec(`select set_config('test.role', 'ledare', false);`);
        assert.equal((await db.query("select * from public.leader_document_order")).rows.length, 1);
        const denied = await db.query("update public.leader_document_order set groups = '[]'");
        assert.equal(denied.affectedRows, 0);
        await db.exec(`select set_config('test.kar', '00000000-0000-0000-0000-000000000002', false);`);
        assert.equal((await db.query("select * from public.leader_document_order")).rows.length, 0);
    } finally {
        await db.close();
    }
});

test("guests can read only their own kår's documents and cover images", { skip }, async () => {
    const db = await createDatabase();
    try {
        await db.exec(sql);
        await db.exec(`
            insert into public.leader_documents (kar_id, kind, title, url)
            values
                ('00000000-0000-0000-0000-000000000001', 'dokument', 'Egen kår', 'https://example.test/1'),
                ('00000000-0000-0000-0000-000000000002', 'dokument', 'Annan kår', 'https://example.test/2');
            insert into storage.objects (bucket_id, name) values
                ('leader-document-covers', '00000000-0000-0000-0000-000000000001/doc/cover.png'),
                ('leader-document-covers', '00000000-0000-0000-0000-000000000002/doc/cover.png');
            insert into public.leader_document_order (kar_id, revision, groups, documents)
            values ('00000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '[]', '[]');
            set role authenticated;
            select set_config('test.role', 'gast', false);
            select set_config('test.kar', '00000000-0000-0000-0000-000000000001', false);
        `);
        assert.deepEqual((await db.query("select title from public.leader_documents")).rows, [{ title: "Egen kår" }]);
        assert.equal((await db.query("select * from public.leader_document_order")).rows.length, 1);
        assert.deepEqual((await db.query("select name from storage.objects")).rows, [
            { name: "00000000-0000-0000-0000-000000000001/doc/cover.png" }
        ]);
        assert.equal((await db.query("update public.leader_documents set title = 'Ändrad'")).affectedRows, 0);
        await db.exec(`select set_config('test.role', 'medlem', false);`);
        assert.equal((await db.query("select * from public.leader_documents")).rows.length, 0);
        assert.equal((await db.query("select * from public.leader_document_order")).rows.length, 0);
        assert.deepEqual((await db.query("select name from storage.objects")).rows, []);
    } finally {
        await db.close();
    }
});
