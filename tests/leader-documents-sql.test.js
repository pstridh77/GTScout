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

test("document ordering is kår-scoped and writable only by admins", {
    skip: PGlite ? false : "Installera @electric-sql/pglite för PostgreSQL-testet"
}, async () => {
    const db = new PGlite();
    try {
        await db.exec(`
            create role anon; create role authenticated;
            create schema storage;
            create table public.kar (id uuid primary key);
            create table storage.buckets (id text primary key, name text, public boolean, file_size_limit integer, allowed_mime_types text[]);
            create table storage.objects (bucket_id text, name text);
            create function storage.foldername(text) returns text[] language sql immutable as $$ select string_to_array($1, '/') $$;
            create function public.touch_updated_at() returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
            create function public.current_user_role() returns text language sql stable as $$ select current_setting('test.role', true) $$;
            create function public.current_user_kar_id() returns uuid language sql stable as $$ select nullif(current_setting('test.kar', true), '')::uuid $$;
            create function public.current_user_is_leader() returns boolean language sql stable as $$ select public.current_user_role() in ('ledare', 'admin') $$;
            create function public.current_user_is_system_admin() returns boolean language sql stable as $$ select public.current_user_role() = 'admin' and public.current_user_kar_id() is null $$;
            insert into public.kar values ('00000000-0000-0000-0000-000000000001'), ('00000000-0000-0000-0000-000000000002');
        `);
        const sql = fs.readFileSync(path.join(__dirname, "..", "db", "leader-documents.sql"), "utf8");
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
        await db.exec(`select set_config('test.role', 'ledare', false);`);
        assert.equal((await db.query("select * from public.leader_document_order")).rows.length, 1);
        const denied = await db.query("update public.leader_document_order set groups = '[]'");
        assert.equal(denied.affectedRows, 0);
        await db.exec(`select set_config('test.kar', '00000000-0000-0000-0000-000000000002', false);`);
        assert.equal((await db.query("select * from public.leader_document_order")).rows.length, 0);
        await db.exec(`select set_config('test.role', 'gast', false);`);
        assert.equal((await db.query("select * from public.leader_document_order")).rows.length, 0);
    } finally {
        await db.close();
    }
});
