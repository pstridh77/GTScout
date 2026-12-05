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

test("kårbackup restores all tables transactionally with RLS and safe retries", {
    skip: PGlite ? false : "Installera @electric-sql/pglite för PostgreSQL-testet"
}, async () => {
    const db = new PGlite();
    try {
        await db.exec(`
            create role anon; create role authenticated; create role service_role;
            create schema auth; create schema storage; create schema extensions;
            create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
            create function auth.uid() returns uuid language sql stable as $$
                select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
            $$;
            create table storage.buckets (id text primary key, name text, public boolean, file_size_limit integer, allowed_mime_types text[]);
            create table storage.objects (bucket_id text, name text, owner_id text);
            alter table storage.objects enable row level security;
            create function storage.foldername(text) returns text[] language sql immutable as $$ select string_to_array($1, '/') $$;
            create function storage.extension(text) returns text language sql immutable as $$ select split_part($1, '.', 2) $$;
        `);
        const sql = file => fs.readFileSync(path.join(__dirname, "..", "db", file), "utf8");
        let schema = sql("schema.sql");
        const cronStart = schema.indexOf("create extension if not exists pg_cron");
        const cronEnd = schema.indexOf("alter table public.scouts enable row level security;", cronStart);
        assert.ok(cronStart >= 0 && cronEnd > cronStart);
        schema = schema.slice(0, cronStart) + schema.slice(cronEnd);
        await db.exec(schema);
        for (const file of ["arrangemang.sql", "arshjul.sql", "kokbok.sql", "lagerbal-planering.sql", "kar-backup.sql"]) {
            await db.exec(sql(file));
        }
        await db.exec(`
            grant usage on schema public, auth, storage to authenticated;
            grant execute on all functions in schema auth to authenticated;
            grant select, insert, update, delete on all tables in schema public to authenticated;
            insert into public.kar(id, namn) values
              ('00000000-0000-0000-0000-000000000001', 'Kår A'),
              ('00000000-0000-0000-0000-000000000002', 'Kår B');
            insert into auth.users(id, email) values
              ('10000000-0000-0000-0000-000000000001', 'admin@example.invalid'),
              ('10000000-0000-0000-0000-000000000002', 'admin2@example.invalid');
            update public.profiles set role='admin', kar_id='00000000-0000-0000-0000-000000000001'
                where id='10000000-0000-0000-0000-000000000001';
            update public.profiles set role='admin', kar_id='00000000-0000-0000-0000-000000000002'
                where id='10000000-0000-0000-0000-000000000002';
            insert into public.aktiviteter(id, kar_id, namn) values
              ('egen-activity', '00000000-0000-0000-0000-000000000001', 'Test'),
              ('other-activity', '00000000-0000-0000-0000-000000000002', 'Other');
            insert into public.scouts(id, kar_id, namn, fodelsear) values
              ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Scout', 2010),
              ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000002', 'Scout B', 2010);
            insert into public.scout_badges(scout_id, badge_id, status)
              values ('20000000-0000-0000-0000-000000000001', 'hitta', 'completed');
            insert into public.custom_badges(id, kar_id, namn, is_active)
              values ('egen-test', '00000000-0000-0000-0000-000000000001', 'Märke', false);
            insert into public.badge_notes(kar_id, badge_id, note, updated_by)
              values ('00000000-0000-0000-0000-000000000001', 'egen-test', 'Anteckning', '10000000-0000-0000-0000-000000000001');
            insert into public.kokbok_recept(id, kar_id, namn)
              values ('50000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Recept');
            insert into public.kokbok_recept_kategorier(recept_id, kategori)
              values ('50000000-0000-0000-0000-000000000001', 'Test');
            insert into public.arrangemang(id, kar_id, title, start_date, end_date, data)
              values ('60000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001',
                'Läger', '2026-01-01', '2026-01-02', '{"title":"Läger"}');
            insert into public.arshjul(id, kar_id, name, data)
              values ('70000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001',
                'Hjul', '{"name":"Hjul","recurrence_format":2}');
            insert into public.kar_arshjul_settings(kar_id, default_wheel_id)
              values ('00000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-000000000001');
            insert into public.planerade_lagerbal(id, kar_id, data)
              values ('80000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', '{"title":"Lägerbål","items":[]}');
            insert into public.planeringar(id, kar_id, created_by, name, visibility, data)
              values ('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001',
                '10000000-0000-0000-0000-000000000001', 'Privat', 'private',
                '{"name":"Privat","created_by":"10000000-0000-0000-0000-000000000001","share_token":"old"}');
            insert into public.badge_activities(kar_id, badge_id, activity_id)
              values ('00000000-0000-0000-0000-000000000001', 'hitta', 'other-activity');
            set role authenticated;
            select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', false);
        `);
        const source = (await db.query("select public.export_kar_backup() as backup")).rows[0].backup;
        assert.equal(source.tables.aktiviteter.length, 1);
        assert.equal(source.tables.planeringar.length, 1);
        assert.equal(source.tables.scout_badges.length, 1);
        assert.equal(source.tables.badge_activities[0].activity_id, "other-activity");
        await db.exec(`
            reset role;
            insert into public.kar(id, namn) values ('00000000-0000-0000-0000-000000000003', 'Kår C');
            insert into auth.users(id, email) values ('10000000-0000-0000-0000-000000000003', 'admin3@example.invalid');
            update public.profiles set role='admin', kar_id='00000000-0000-0000-0000-000000000003'
              where id='10000000-0000-0000-0000-000000000003';
            delete from public.kar where id='00000000-0000-0000-0000-000000000001';
            set role authenticated;
            select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', false);
        `);
        const restore = (backup, id) => db.query("select public.restore_kar_backup($1::jsonb, $2::uuid) as result", [JSON.stringify(backup), id]);
        const invalid = structuredClone(source);
        invalid.tables.badge_activities[0].activity_id = "missing-activity";
        await assert.rejects(restore(invalid, "40000000-0000-0000-0000-000000000003"));
        assert.equal((await db.query("select public.export_kar_backup() as backup")).rows[0].backup.tables.aktiviteter.length, 0);
        const wrongSchema = structuredClone(source);
        wrongSchema.tables.aktiviteter[0].unexpected_field = "must not be discarded";
        await assert.rejects(restore(wrongSchema, "40000000-0000-0000-0000-000000000005"), /Kolumnerna/);
        const foreign = structuredClone(source);
        foreign.tables.scout_badges[0].scout_id = "20000000-0000-0000-0000-000000000002";
        await assert.rejects(restore(foreign, "40000000-0000-0000-0000-000000000004"));
        assert.equal((await db.query("select public.export_kar_backup() as backup")).rows[0].backup.tables.scouts.length, 0);
        const uuid = "40000000-0000-0000-0000-000000000001";
        assert.equal((await restore(source, uuid)).rows[0].result, "restored");
        assert.equal((await restore(source, uuid)).rows[0].result, "already_restored");
        const restored = (await db.query("select public.export_kar_backup() as backup")).rows[0].backup;
        for (const [table, rows] of Object.entries(source.tables)) {
            assert.equal(restored.tables[table].length, rows.length, `row count for ${table}`);
        }
        assert.equal(restored.tables.scout_badges[0].status, "completed");
        assert.equal(restored.tables.planeringar[0].created_by, "10000000-0000-0000-0000-000000000003");
        assert.equal(restored.tables.planeringar[0].visibility, "private");
        assert.equal(restored.tables.planeringar[0].data.share_token, undefined);
        assert.equal(restored.tables.badge_activities[0].activity_id, "other-activity");
        assert.equal(restored.tables.custom_badges[0].is_active, false);
        assert.equal(restored.tables.badge_notes[0].updated_by, null);
        assert.equal(restored.tables.arshjul[0].data.recurrence_format, 2);
        assert.equal(restored.tables.kar_arshjul_settings[0].default_wheel_id, "70000000-0000-0000-0000-000000000001");
        await assert.rejects(restore(source, "40000000-0000-0000-0000-000000000002"), /tom kår/);
        await db.exec("reset role; update public.profiles set role='ledare' where id='10000000-0000-0000-0000-000000000003'; set role authenticated");
        await assert.rejects(db.query("select public.export_kar_backup()"), /administratör/);
    } finally {
        await db.close();
    }
});
