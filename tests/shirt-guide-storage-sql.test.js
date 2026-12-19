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

test("shirt guide storage allows admin uploads and cleanup without exposing unlinked files", {
    skip: PGlite ? false : "Installera @electric-sql/pglite för PostgreSQL-testet"
}, async () => {
    const db = new PGlite();
    try {
        await db.exec(`
            create role authenticated;
            create schema storage;
            create function public.current_user_kar_id() returns uuid language sql stable as $$
                select current_setting('test.kar')::uuid
            $$;
            create function public.current_user_role() returns text language sql stable as $$
                select current_setting('test.role')
            $$;
            create function storage.foldername(text) returns text[] language sql immutable as $$
                select string_to_array($1, '/')
            $$;
            create function storage.extension(text) returns text language sql immutable as $$
                select split_part($1, '.', 2)
            $$;
            create table public.kar_shirt_guides (kar_id uuid primary key, image_path text not null);
            alter table public.kar_shirt_guides enable row level security;
            create policy guide_select on public.kar_shirt_guides for select to authenticated
                using (kar_id = public.current_user_kar_id());
            create table storage.objects (bucket_id text, name text, primary key (bucket_id, name));
            alter table storage.objects enable row level security;
            grant usage on schema storage to authenticated;
            grant select on public.kar_shirt_guides to authenticated;
            grant select, insert, update, delete on storage.objects to authenticated;
        `);
        const schema = fs.readFileSync(path.join(__dirname, "..", "db", "schema.sql"), "utf8");
        const start = schema.indexOf('drop policy if exists "kar_shirt_guides_storage_select_kar"');
        const end = schema.indexOf("-- Endast administratörer får radera aktiviteter", start);
        assert.ok(start >= 0 && end > start);
        await db.exec(schema.slice(start, end));

        const kar = "00000000-0000-0000-0000-000000000001";
        const otherKar = "00000000-0000-0000-0000-000000000002";
        const image = `${kar}/new.png`;
        await db.exec(`set role authenticated;
            select set_config('test.kar', '${kar}', false);
            select set_config('test.role', 'admin', false);`);
        const upload = () => db.query(`
            insert into storage.objects (bucket_id, name) values ('kar-shirt-guides', $1)
            on conflict (bucket_id, name) do update set name = excluded.name returning name
        `, [image]);
        assert.equal((await upload()).rowCount, 1);
        assert.equal((await upload()).rowCount, 1);

        await db.exec("select set_config('test.role', 'leader', false)");
        assert.equal((await db.query("select name from storage.objects")).rows.length, 0);
        await assert.rejects(upload(), /row-level security/);

        await db.exec(`reset role;
            insert into public.kar_shirt_guides values ('${kar}', '${image}');
            set role authenticated;`);
        assert.equal((await db.query("select name from storage.objects")).rows[0].name, image);

        await db.exec(`select set_config('test.kar', '${otherKar}', false);
            select set_config('test.role', 'admin', false);`);
        assert.equal((await db.query("select name from storage.objects")).rows.length, 0);
        assert.equal((await db.query("delete from storage.objects where name = $1 returning name", [image])).rowCount, 0);

        await db.exec(`reset role; delete from public.kar_shirt_guides;
            set role authenticated; select set_config('test.kar', '${kar}', false);`);
        assert.equal((await db.query("delete from storage.objects where name = $1 returning name", [image])).rowCount, 1);
    } finally {
        await db.close();
    }
});
