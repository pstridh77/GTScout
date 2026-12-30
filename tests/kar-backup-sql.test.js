const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

test("SQL badge targets match the static catalogue", () => {
    const sql = fs.readFileSync(path.join(__dirname, "..", "db", "kar-backup-copy.sql"), "utf8");
    const list = sql.match(/standard_badges text\[\] := array\[([\s\S]*?)\];/);
    assert.ok(list);
    const ids = [...list[1].matchAll(/'([^']+)'/g)].map(match => match[1]).sort();
    const badges = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "marken.json"), "utf8").replace(/^\uFEFF/, ""));
    assert.deepEqual(ids, badges.map(badge => badge.id).sort());
});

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
        await db.exec(`
            drop function public.get_shared_badge(text);
            alter table public.custom_badges add column tillhorighet text;
            create function public.get_shared_badge(requested_id text) returns table (id text, tillhorighet text)
                language sql stable as $$ select b.id, b.tillhorighet from public.custom_badges b where b.id = requested_id $$;
            insert into public.kar(id, namn) values ('00000000-0000-0000-0000-000000000099', 'Tillfällig');
            insert into public.custom_badges(id, kar_id, namn, tillhorighet)
                values ('egen-temp', '00000000-0000-0000-0000-000000000099', 'Märke', 'Distrikt');
        `);
        await assert.rejects(db.exec(schema), /sparad tillhörighet/);
        await db.exec("delete from public.kar where id = '00000000-0000-0000-0000-000000000099'");
        await db.exec(schema);
        assert.equal((await db.query(`select column_name from information_schema.columns
            where table_schema = 'public' and table_name = 'custom_badges' and column_name = 'tillhorighet'`)).rows.length, 0);
        for (const file of ["arrangemang.sql", "materialmallar.sql", "slap.sql", "arshjul.sql", "kokbok.sql", "lagerbal-planering.sql", "kar-backup.sql", "kar-backup-copy.sql"]) {
            await db.exec(sql(file));
        }
        await db.exec(sql("kar-backup-copy.sql"));
        await db.exec(`
            grant usage on schema public, auth, storage to authenticated;
            grant execute on all functions in schema auth to authenticated;
            grant select, insert, update, delete on all tables in schema public to authenticated;
            revoke all on public.kar_backup_copies from authenticated;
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
              values ('egen-test', '00000000-0000-0000-0000-000000000001', 'Märke', false),
                     ('egen-shared', '00000000-0000-0000-0000-000000000001', 'Delat', true);
            insert into public.badge_notes(kar_id, badge_id, note, updated_by)
              values ('00000000-0000-0000-0000-000000000001', 'egen-test', 'Anteckning', '10000000-0000-0000-0000-000000000001');
            insert into public.badge_placements(kar_id, badge_id, placement, updated_by)
              values ('00000000-0000-0000-0000-000000000001', 'hitta', 'Kårens vänstra bröstficka', '10000000-0000-0000-0000-000000000001');
            insert into public.kokbok_recept(id, kar_id, namn)
              values ('50000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Recept');
            insert into public.kokbok_recept_kategorier(recept_id, kategori)
              values ('50000000-0000-0000-0000-000000000001', 'Test');
            insert into public.arrangemang(id, kar_id, title, start_date, end_date, data)
              values ('60000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001',
                'Läger', '2026-01-01', '2026-01-02', '{"title":"Läger"}');
            insert into public.materialmallar(id, kar_id, title, items)
              values ('60000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001',
                'Kök', '[{"name":"Kastrull","group":"Kök","description":"","quantity":3,"weight":1.2}]');
            insert into public.slap(id, kar_id, name, payload_kg)
              values ('60000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'Släp', 400);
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
        const updatedTemplate = await db.query(`update public.materialmallar set title = 'Lägerkök'
            where id = '60000000-0000-0000-0000-000000000002' and version = 1 returning version`);
        assert.equal(updatedTemplate.rows[0].version, 2);
        const staleTemplate = await db.query(`update public.materialmallar set title = 'Gammal'
            where id = '60000000-0000-0000-0000-000000000002' and version = 1 returning id`);
        assert.equal(staleTemplate.rows.length, 0);
        await db.exec(`update public.materialmallar set items = '[{"id":"kit-row","kit_format":2,"group":"Kök","name":"Kastrull-set","description":"","components":["Kastrull","Lock"],"quantity":3,"weight":1.2}]'
            where id = '60000000-0000-0000-0000-000000000002'`);
        await assert.rejects(db.exec(`update public.materialmallar set items = '[{"group":"Kök","name":"Kastrull-set","description":"","quantity":3,"weight":1.2}]'
            where id = '60000000-0000-0000-0000-000000000002'`), /grupperade delar/);
        const updatedTrailer = await db.query("update public.slap set payload_kg = 450 where version = 1 returning version");
        assert.equal(updatedTrailer.rows[0].version, 2);
        assert.equal((await db.query("update public.slap set payload_kg = 500 where version = 1 returning id")).rows.length, 0);
        await assert.rejects(db.exec("update public.slap set payload_kg = -1"), /check constraint/);
        await db.exec(`update public.arrangemang set data = '{"equipment":{"material_format":1,"items":[{"name":"Kastrull","quantity":3,"unit_weight":1.2}]}}'
            where id = '60000000-0000-0000-0000-000000000001'`);
        await assert.rejects(db.exec(`update public.arrangemang set data = '{"equipment":{"items":[]}}'
            where id = '60000000-0000-0000-0000-000000000001'`), /material med antal och vikter/);
        await db.exec(`update public.arrangemang set data = '{"equipment":{"material_format":2,"items":[{"name":"Murrikka-set","quantity":1,"unit_weight":12,"components":["Häll","Brännare"]}]}}'
            where id = '60000000-0000-0000-0000-000000000001'`);
        await assert.rejects(db.exec(`update public.arrangemang set data = '{"equipment":{"material_format":1,"items":[]}}'
            where id = '60000000-0000-0000-0000-000000000001'`), /kit-innehåll/);
        await db.exec(`update public.arrangemang set data = '{"equipment":{"material_format":3,"items":[{"name":"Stormkök","quantity":2,"unit_weight":2,"trailer_allocations":[{"trailer_id":"70000000-0000-0000-0000-000000000001","quantity":1}]}]}}'
            where id = '60000000-0000-0000-0000-000000000001'`);
        await assert.rejects(db.exec(`update public.arrangemang set data = '{"equipment":{"material_format":2,"items":[]}}'
            where id = '60000000-0000-0000-0000-000000000001'`), /materialfördelning per släp/);
        await db.exec(`update public.arrangemang set data = '{"equipment":{"material_format":4,"items":[{"name":"Stormkök","quantity":2,"unit_weight":2,"trailer_allocations":[{"trailer_id":"70000000-0000-0000-0000-000000000001","quantity":1,"packed":true}]}]}}'
            where id = '60000000-0000-0000-0000-000000000001'`);
        await assert.rejects(db.exec(`update public.arrangemang set data = '{"equipment":{"material_format":3,"items":[]}}'
            where id = '60000000-0000-0000-0000-000000000001'`), /packstatus för material/);
        await db.exec("select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', false)");
        assert.equal((await db.query("select id from public.materialmallar")).rows.length, 0);
        assert.equal((await db.query("select id from public.slap")).rows.length, 0);
        await db.exec("select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', false)");
        const source = (await db.query("select public.export_kar_backup() as backup")).rows[0].backup;
        assert.equal(source.tables.aktiviteter.length, 1);
        assert.equal(source.tables.planeringar.length, 1);
        assert.equal(source.tables.materialmallar[0].items[0].weight, 1.2);
        assert.deepEqual(source.tables.materialmallar[0].items[0].components, ["Kastrull", "Lock"]);
        assert.equal(Number(source.tables.slap[0].payload_kg), 450);
        assert.equal(source.tables.scout_badges.length, 1);
        assert.equal(source.tables.badge_activities[0].activity_id, "other-activity");
        assert.equal(source.tables.badge_placements[0].placement, "Kårens vänstra bröstficka");
        assert.equal("tillhorighet" in source.tables.custom_badges.find(badge => badge.id === "egen-test"), false);
        await db.exec("set role anon");
        assert.equal((await db.query("select id from public.get_shared_badge('egen-shared')")).rows[0].id, "egen-shared");
        await db.exec("set role authenticated");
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
        assert.equal(restored.tables.materialmallar[0].items[0].quantity, 3);
        assert.equal(Number(restored.tables.slap[0].payload_kg), 450);
        assert.equal(restored.tables.planeringar[0].created_by, "10000000-0000-0000-0000-000000000003");
        assert.equal(restored.tables.planeringar[0].visibility, "private");
        assert.equal(restored.tables.planeringar[0].data.share_token, undefined);
        assert.equal(restored.tables.badge_activities[0].activity_id, "other-activity");
        assert.equal(restored.tables.custom_badges.find(badge => badge.id === "egen-test").is_active, false);
        assert.equal("tillhorighet" in restored.tables.custom_badges.find(badge => badge.id === "egen-test"), false);
        assert.equal(restored.tables.badge_notes[0].updated_by, null);
        assert.equal(restored.tables.badge_placements[0].updated_by, null);
        assert.equal(restored.tables.badge_placements[0].placement, "Kårens vänstra bröstficka");
        assert.equal(restored.tables.arshjul[0].data.recurrence_format, 2);
        assert.equal(restored.tables.kar_arshjul_settings[0].default_wheel_id, "70000000-0000-0000-0000-000000000001");
        await assert.rejects(restore(source, "40000000-0000-0000-0000-000000000002"), /tom kår/);

        const items = {
            aktiviteter: [{ ...source.tables.aktiviteter[0], id: "egen-copy" }],
            kokbok_recept: [{ ...source.tables.kokbok_recept[0], id: "50000000-0000-0000-0000-000000000099" }],
            kokbok_recept_kategorier: [{ ...source.tables.kokbok_recept_kategorier[0], recept_id: "50000000-0000-0000-0000-000000000099" }],
            planerade_lagerbal: [{ ...source.tables.planerade_lagerbal[0], id: "80000000-0000-0000-0000-000000000099" }]
        };
        const copy = (selection, id) => db.query("select public.copy_kar_backup_items($1::jsonb, $2::uuid) as result", [JSON.stringify(selection), id]);
        const noteItems = {
            aktiviteter: [], kokbok_recept: [], kokbok_recept_kategorier: [], planerade_lagerbal: [],
            badge_notes: [{ badge_id: "hitta", note: "Från backup" }, { badge_id: "karta", note: "Ska hoppas över" }]
        };
        await db.exec("reset role; insert into public.badge_notes(kar_id, badge_id, note) values ('00000000-0000-0000-0000-000000000003', 'karta', 'Befintlig'); set role authenticated");
        const notesId = "90000000-0000-0000-0000-000000000020";
        assert.equal((await copy(noteItems, notesId)).rows[0].result, "imported_notes:1:1");
        assert.equal((await copy(noteItems, notesId)).rows[0].result, "imported_notes:1:1");
        const notes = (await db.query("select badge_id, note from public.badge_notes where badge_id in ('hitta', 'karta') order by badge_id")).rows;
        assert.deepEqual(notes, [{ badge_id: "hitta", note: "Från backup" }, { badge_id: "karta", note: "Befintlig" }]);
        const badNote = structuredClone(noteItems);
        badNote.badge_notes = [{ badge_id: "saknas", note: "Får inte skapas" }];
        await assert.rejects(copy(badNote, "90000000-0000-0000-0000-000000000021"), /saknas eller är inaktivt/);
        badNote.badge_notes = [{ badge_id: "egen-test", note: "Inaktivt märke" }];
        await assert.rejects(copy(badNote, "90000000-0000-0000-0000-000000000022"), /saknas eller är inaktivt/);
        badNote.badge_notes = [{ badge_id: "hitta", note: "Ett" }, { badge_id: "hitta", note: "Två" }];
        await assert.rejects(copy(badNote, "90000000-0000-0000-0000-000000000023"), /samma målmärke/);
        await db.exec("reset role; insert into public.custom_badges(id, kar_id, namn) values ('egen-active', '00000000-0000-0000-0000-000000000003', 'Aktivt'); set role authenticated");
        badNote.badge_notes = [{ badge_id: "egen-active", note: "Egen anteckning" }];
        assert.equal((await copy(badNote, "90000000-0000-0000-0000-000000000024")).rows[0].result, "imported_notes:1:0");
        badNote.badge_notes = [{ badge_id: "egen-active", note: "Annan text" }];
        await assert.rejects(copy(badNote, "90000000-0000-0000-0000-000000000024"), /annat urval/);
        badNote.badge_notes = [{ badge_id: "varme", note: "Får inte bli kvar" }, { badge_id: "saknas", note: "Ogiltig" }];
        badNote.aktiviteter = [{ ...source.tables.aktiviteter[0], id: "egen-notes-rollback" }];
        await assert.rejects(copy(badNote, "90000000-0000-0000-0000-000000000025"), /saknas eller är inaktivt/);
        assert.equal((await db.query("select count(*)::int as count from public.badge_notes where badge_id='varme'")).rows[0].count, 0);
        assert.equal((await db.query("select count(*)::int as count from public.aktiviteter where id='egen-notes-rollback'")).rows[0].count, 0);
        const copyId = "90000000-0000-0000-0000-000000000001";
        assert.equal((await copy(items, copyId)).rows[0].result, "imported");
        assert.equal((await copy(items, copyId)).rows[0].result, "already_imported");
        const copied = (await db.query("select public.export_kar_backup() as backup")).rows[0].backup;
        assert.equal(copied.tables.aktiviteter.length, restored.tables.aktiviteter.length + 1);
        assert.equal(copied.tables.kokbok_recept.length, restored.tables.kokbok_recept.length + 1);
        assert.equal(copied.tables.planerade_lagerbal.length, restored.tables.planerade_lagerbal.length + 1);
        const copiedActivity = copied.tables.aktiviteter.find(row => row.id === "egen-copy");
        assert.equal(copiedActivity.kar_id, "00000000-0000-0000-0000-000000000003");
        assert.equal(copiedActivity.created_by, "10000000-0000-0000-0000-000000000003");
        assert.ok(copied.tables.kokbok_recept_kategorier.some(row => row.recept_id === "50000000-0000-0000-0000-000000000099"));
        assert.deepEqual(copied.tables.planeringar, restored.tables.planeringar);
        assert.deepEqual(copied.tables.planerade_lagerbal.find(row => row.id === "80000000-0000-0000-0000-000000000099").data,
            source.tables.planerade_lagerbal[0].data);
        const changed = structuredClone(items);
        changed.aktiviteter[0].namn = "Annat innehåll";
        await assert.rejects(copy(changed, copyId), /annat urval/);
        await assert.rejects(db.query("select * from public.kar_backup_copies"), /permission denied/);

        const arrangementItems = {
            aktiviteter: [], kokbok_recept: [], kokbok_recept_kategorier: [], planerade_lagerbal: [],
            arrangemang: [{
                ...source.tables.arrangemang[0], id: "60000000-0000-0000-0000-000000000099", title: "Läger (från backup)",
                data: {
                    id: "60000000-0000-0000-0000-000000000099", title: "Läger (från backup)",
                    agenda: [{ id: "agenda", source_type: "activity", source_id: "egen-copy", recipe_ids: [] }],
                    checklist: [{ id: "task", text: "Boka", done: true }], notes: "Bevarat",
                    _backup_reference_checks: [{ table: "aktiviteter", row: copiedActivity }]
                }
            }]
        };
        const arrangementId = "90000000-0000-0000-0000-000000000030";
        assert.equal((await copy(arrangementItems, arrangementId)).rows[0].result, "imported");
        assert.equal((await copy(arrangementItems, arrangementId)).rows[0].result, "already_imported");
        const savedArrangement = (await db.query("select * from public.arrangemang where id=$1", [arrangementItems.arrangemang[0].id])).rows[0];
        assert.equal(savedArrangement.kar_id, "00000000-0000-0000-0000-000000000003");
        assert.equal(savedArrangement.share_token, null);
        assert.equal(savedArrangement.data.share_token, null);
        assert.equal(savedArrangement.data._backup_reference_checks, undefined);
        assert.equal(savedArrangement.data.checklist[0].done, true);
        const staleArrangement = structuredClone(arrangementItems);
        staleArrangement.arrangemang[0].id = "60000000-0000-0000-0000-000000000098";
        staleArrangement.arrangemang[0].data._backup_reference_checks[0].row.namn = "Gammalt innehåll";
        staleArrangement.aktiviteter = [{ ...source.tables.aktiviteter[0], id: "egen-arr-rollback" }];
        await assert.rejects(copy(staleArrangement, "90000000-0000-0000-0000-000000000031"), /ändrats eller saknas/);
        assert.equal((await db.query("select count(*)::int as count from public.aktiviteter where id='egen-arr-rollback'")).rows[0].count, 0);
        staleArrangement.arrangemang[0].data._backup_reference_checks = [];
        await assert.rejects(copy(staleArrangement, "90000000-0000-0000-0000-000000000032"), /saknar verifierat mål/);
        const linkedCopies = structuredClone(staleArrangement);
        linkedCopies.aktiviteter[0].id = "egen-arr-new";
        linkedCopies.arrangemang[0].data.agenda[0].source_id = "egen-arr-new";
        assert.equal((await copy(linkedCopies, "90000000-0000-0000-0000-000000000033")).rows[0].result, "imported");
        const linked = (await db.query("select data from public.arrangemang where id=$1", [linkedCopies.arrangemang[0].id])).rows[0].data;
        assert.equal(linked.agenda[0].source_id, "egen-arr-new");
        const foreignArrangement = structuredClone(arrangementItems);
        foreignArrangement.arrangemang[0].id = "60000000-0000-0000-0000-000000000097";
        foreignArrangement.arrangemang[0].data.agenda[0].source_id = "other-activity";
        await db.exec("reset role");
        const foreignActivity = (await db.query("select * from public.aktiviteter where id='other-activity'")).rows[0];
        await db.exec("set role authenticated");
        foreignArrangement.arrangemang[0].data._backup_reference_checks = [{ table: "aktiviteter", row: foreignActivity }];
        await assert.rejects(copy(foreignArrangement, "90000000-0000-0000-0000-000000000035"), /ändrats eller saknas/);

        const planningArrangement = (await db.query("select public.export_kar_backup() as backup")).rows[0].backup.tables.arrangemang
            .find(row => row.id === savedArrangement.id);
        const planningItems = {
            aktiviteter: [{ ...source.tables.aktiviteter[0], id: "egen-planning-copy" }],
            kokbok_recept: [], kokbok_recept_kategorier: [], planerade_lagerbal: [],
            planeringar: [{
                ...source.tables.planeringar[0], id: "30000000-0000-0000-0000-000000000099", name: "Plan (från backup)",
                share_token: "90000000-0000-0000-0000-000000000099",
                data: {
                    id: "old", name: "old", note: "Bevarat", badges: ["hitta", "egen-active"],
                    template_badge_ids: ["egen-active"], activities: ["egen-planning-copy", "other-activity"],
                    arrangements: [{ id: savedArrangement.id, title: "Läger" }],
                    meetings: [{ id: "meeting", week: "12", date: "", responsible: "", location: "",
                        badgeIds: ["egen-active"], badgeId: "egen-active", games: ["other-activity"],
                        gameResponsible: { "other-activity": "Kim" }, activities: ["egen-planning-copy"],
                        activityResponsible: { "egen-planning-copy": "Alex" }, notes: "Möte" }],
                    _backup_reference_checks: [{ table: "aktiviteter", row: foreignActivity },
                        { table: "arrangemang", row: planningArrangement }]
                }
            }]
        };
        const planningId = "90000000-0000-0000-0000-000000000040";
        assert.equal((await copy(planningItems, planningId)).rows[0].result, "imported");
        assert.equal((await copy(planningItems, planningId)).rows[0].result, "already_imported");
        const savedPlanning = (await db.query("select * from public.planeringar where id=$1", [planningItems.planeringar[0].id])).rows[0];
        assert.equal(savedPlanning.kar_id, "00000000-0000-0000-0000-000000000003");
        assert.equal(savedPlanning.created_by, "10000000-0000-0000-0000-000000000003");
        assert.equal(savedPlanning.visibility, "private");
        assert.equal(savedPlanning.share_token, null);
        assert.equal(savedPlanning.data.id, savedPlanning.id);
        assert.equal(savedPlanning.data.name, savedPlanning.name);
        assert.equal(savedPlanning.data.created_by, savedPlanning.created_by);
        assert.equal(savedPlanning.data._backup_reference_checks, undefined);
        assert.equal(savedPlanning.data.meetings[0].gameResponsible["other-activity"], "Kim");
        const badgeCopyId = "90000000-0000-0000-0000-000000000101";
        const newBadgeId = "egen-11111111-1111-4111-8111-111111111111";
        const inactiveBadgeId = "egen-22222222-2222-4222-8222-222222222222";
        const imagePath = `00000000-0000-0000-0000-000000000003/${newBadgeId}/copy-${badgeCopyId}.png`;
        const badgeItems = {
            aktiviteter: [], kokbok_recept: [], kokbok_recept_kategorier: [], planerade_lagerbal: [],
            custom_badges: [
                { ...source.tables.custom_badges[0], id: newBadgeId, namn: "Kopierat märke", is_active: true,
                    bild: `https://example.invalid/storage/v1/object/public/badge-images/${imagePath}` },
                { ...source.tables.custom_badges[0], id: inactiveBadgeId, namn: "Inaktiv kopia", is_active: false }
            ],
            badge_notes: [{ badge_id: newBadgeId, note: "Kopierad anteckning" }],
            badge_activities: [{ badge_id: newBadgeId, activity_id: "other-activity", expected_activity: foreignActivity,
                source_badge_id: "egen-test", source_activity_id: "other-activity" }],
            planeringar: [{
                ...planningItems.planeringar[0], id: "30000000-0000-0000-0000-000000000101",
                data: { badges: [newBadgeId], template_badge_ids: [], activities: [], arrangements: [],
                    meetings: [], _backup_reference_checks: [] }
            }]
        };
        await assert.rejects(copy(badgeItems, badgeCopyId), /uppladdade bild saknas/);
        assert.equal((await db.query("select count(*)::int as count from public.custom_badges where id=$1", [newBadgeId])).rows[0].count, 0);
        await db.exec(`reset role; insert into storage.objects(bucket_id, name) values ('badge-images', '${imagePath}'); set role authenticated`);
        const invalidImage = structuredClone(badgeItems);
        invalidImage.custom_badges[0].bild += "/storage/v1/object/public/badge-images/extra";
        await assert.rejects(copy(invalidImage, badgeCopyId), /ogiltig adress/);
        const badgeResult = (await copy(badgeItems, badgeCopyId)).rows[0].result;
        assert.equal((await copy(badgeItems, badgeCopyId)).rows[0].result, badgeResult);
        const badgeReport = JSON.parse(badgeResult);
        assert.equal(badgeReport.notes_inserted, 1);
        assert.equal(badgeReport.links_inserted, 1);
        const badgeRows = (await db.query("select id, kar_id, created_by, program, is_active, bild from public.custom_badges where id in ($1, $2) order by id",
            [newBadgeId, inactiveBadgeId])).rows;
        assert.equal(badgeRows[0].kar_id, "00000000-0000-0000-0000-000000000003");
        assert.equal(badgeRows[0].created_by, "10000000-0000-0000-0000-000000000003");
        assert.deepEqual(badgeRows[0].program, ["Kår C"]);
        assert.equal(badgeRows[0].is_active, true);
        assert.equal(badgeRows[1].is_active, false);
        const linkedBadgePlan = (await db.query("select data from public.planeringar where id=$1", [badgeItems.planeringar[0].id])).rows[0].data;
        assert.deepEqual(linkedBadgePlan.badges, [newBadgeId]);
        const nameConflict = structuredClone(badgeItems);
        nameConflict.custom_badges = [{ ...nameConflict.custom_badges[1], id: "egen-33333333-3333-4333-8333-333333333333" }];
        nameConflict.badge_notes = [];
        nameConflict.badge_activities = [];
        nameConflict.planeringar = [];
        await assert.rejects(copy(nameConflict, "90000000-0000-0000-0000-000000000102"), /aktivt eller inaktivt märke/);
        const stalePlanning = structuredClone(planningItems);
        stalePlanning.planeringar[0].id = "30000000-0000-0000-0000-000000000098";
        stalePlanning.aktiviteter[0].id = "egen-planning-rollback";
        stalePlanning.planeringar[0].data.activities[0] = "egen-planning-rollback";
        stalePlanning.planeringar[0].data.meetings[0].activities[0] = "egen-planning-rollback";
        stalePlanning.planeringar[0].data.meetings[0].activityResponsible = { "egen-planning-rollback": "Alex" };
        stalePlanning.planeringar[0].data._backup_reference_checks[0].row.namn = "Ändrad";
        await assert.rejects(copy(stalePlanning, "90000000-0000-0000-0000-000000000041"), /ändrats eller saknas/);
        assert.equal((await db.query("select count(*)::int as count from public.aktiviteter where id='egen-planning-rollback'")).rows[0].count, 0);
        stalePlanning.planeringar[0].data._backup_reference_checks[0].row = foreignActivity;
        stalePlanning.planeringar[0].data.badges.push("unknown-badge");
        await assert.rejects(copy(stalePlanning, "90000000-0000-0000-0000-000000000042"), /må[m]?lmärke.*saknas/);
        const planningWithArrangementCopy = structuredClone(planningItems);
        planningWithArrangementCopy.aktiviteter = [];
        planningWithArrangementCopy.planeringar[0].id = "30000000-0000-0000-0000-000000000097";
        planningWithArrangementCopy.planeringar[0].data.activities = [];
        planningWithArrangementCopy.planeringar[0].data.meetings = [];
        planningWithArrangementCopy.planeringar[0].data.arrangements[0].id = "60000000-0000-0000-0000-000000000096";
        planningWithArrangementCopy.planeringar[0].data._backup_reference_checks = [];
        planningWithArrangementCopy.arrangemang = [{
            ...source.tables.arrangemang[0], id: "60000000-0000-0000-0000-000000000096",
            data: { agenda: [], _backup_reference_checks: [] }
        }];
        assert.equal((await copy(planningWithArrangementCopy, "90000000-0000-0000-0000-000000000043")).rows[0].result, "imported");
        const linkedPlanning = (await db.query("select data from public.planeringar where id=$1", [planningWithArrangementCopy.planeringar[0].id])).rows[0].data;
        assert.equal(linkedPlanning.arrangements[0].id, planningWithArrangementCopy.arrangemang[0].id);

        await db.exec("reset role; insert into public.custom_badges(id, kar_id, namn) values ('egen-foreign', '00000000-0000-0000-0000-000000000002', 'Annan kår'); set role authenticated");
        const linkItems = {
            aktiviteter: [{ ...source.tables.aktiviteter[0], id: "egen-link-new" }],
            kokbok_recept: [], kokbok_recept_kategorier: [], planerade_lagerbal: [],
            badge_notes: [{ badge_id: "plastra", note: "Ny anteckning" }],
            badge_activities: [
                { badge_id: "hitta", activity_id: "egen-link-new", expected_activity: null, source_badge_id: "hitta", source_activity_id: "original" },
                { badge_id: "karta", activity_id: "other-activity", expected_activity: foreignActivity, source_badge_id: "karta", source_activity_id: "other-activity" },
                { badge_id: "karta", activity_id: "other-activity", expected_activity: foreignActivity, source_badge_id: "karta", source_activity_id: "other-activity" },
                { badge_id: "varme", activity_id: "missing", expected_activity: { id: "missing" }, source_badge_id: "varme", source_activity_id: "missing" },
                { badge_id: "varme", activity_id: "other-activity", expected_activity: { ...foreignActivity, namn: "Ändrad" }, source_badge_id: "varme", source_activity_id: "old" },
                { badge_id: "egen-test", activity_id: "other-activity", expected_activity: foreignActivity, source_badge_id: "egen-test", source_activity_id: "other-activity" },
                { badge_id: "egen-foreign", activity_id: "other-activity", expected_activity: foreignActivity, source_badge_id: "egen-foreign", source_activity_id: "other-activity" }
            ]
        };
        const linkId = "90000000-0000-0000-0000-000000000036";
        const linkResult = (await copy(linkItems, linkId)).rows[0].result;
        const report = JSON.parse(linkResult);
        assert.deepEqual({ notes: report.notes_inserted, inserted: report.links_inserted, existing: report.links_existing, unresolved: report.links_unresolved.length },
            { notes: 1, inserted: 2, existing: 1, unresolved: 4 });
        assert.match(report.links_unresolved[0].reason, /saknas/);
        assert.match(report.links_unresolved[2].reason, /inaktivt/);
        assert.equal((await copy(linkItems, linkId)).rows[0].result, linkResult);
        assert.equal((await db.query("select count(*)::int as count from public.badge_activities where kar_id=$1 and activity_id in ('egen-link-new', 'other-activity')",
            ["00000000-0000-0000-0000-000000000003"])).rows[0].count, 4);
        const invalidLinks = structuredClone(linkItems);
        invalidLinks.aktiviteter[0].id = "egen-link-rollback";
        invalidLinks.badge_notes = [];
        invalidLinks.badge_activities = [{ badge_id: "hitta", activity_id: "other-activity" }];
        await assert.rejects(copy(invalidLinks, "90000000-0000-0000-0000-000000000037"), /Ogiltig märkes- och aktivitetskoppling/);
        assert.equal((await db.query("select count(*)::int as count from public.aktiviteter where id='egen-link-rollback'")).rows[0].count, 0);

        const wheelCopy = {
            aktiviteter: [], kokbok_recept: [], kokbok_recept_kategorier: [], planerade_lagerbal: [],
            arshjul: [{
                ...source.tables.arshjul[0], id: "70000000-0000-0000-0000-000000000099", share_token: "90000000-0000-0000-0000-000000000099",
                data: {
                    id: "wrong-id", name: "wrong-name", share_token: "old-token", local_kar_id: "old-kar",
                    schema_version: 7, recurrence_format: 2,
                    rings: [{ id: "r", name: "Ring", sync_arrangements: false, sync_meetings_from_department: false, sync_from_wheel: null }],
                    events: [{ id: "e", ring_id: "r", title: "Möte", source_arrangement_id: "", source_planning_id: "", source_wheel_id: "" }]
                }
            }]
        };
        const wheelCopyId = "90000000-0000-0000-0000-000000000010";
        assert.equal((await copy(wheelCopy, wheelCopyId)).rows[0].result, "imported");
        assert.equal((await copy(wheelCopy, wheelCopyId)).rows[0].result, "already_imported");
        const withWheel = (await db.query("select public.export_kar_backup() as backup")).rows[0].backup;
        const addedWheel = withWheel.tables.arshjul.find(row => row.id === wheelCopy.arshjul[0].id);
        assert.equal(addedWheel.kar_id, "00000000-0000-0000-0000-000000000003");
        assert.equal(addedWheel.created_by, "10000000-0000-0000-0000-000000000003");
        assert.equal(addedWheel.share_token, null);
        assert.equal(addedWheel.data.id, addedWheel.id);
        assert.equal(addedWheel.data.name, addedWheel.name);
        assert.equal(addedWheel.data.share_token, null);
        assert.equal(addedWheel.data.local_kar_id, undefined);
        assert.deepEqual(withWheel.tables.kar_arshjul_settings, restored.tables.kar_arshjul_settings);
        assert.deepEqual(withWheel.tables.arshjul.find(row => row.id === restored.tables.arshjul[0].id), restored.tables.arshjul[0]);
        const linkedWheel = structuredClone(wheelCopy);
        linkedWheel.arshjul[0].id = "70000000-0000-0000-0000-000000000098";
        linkedWheel.arshjul[0].data.rings[0].sync_arrangements = true;
        linkedWheel.aktiviteter = [{ ...source.tables.aktiviteter[0], id: "egen-wheel-rollback" }];
        await assert.rejects(copy(linkedWheel, "90000000-0000-0000-0000-000000000011"), /kopplingar måste kopplas loss/);
        assert.equal((await db.query("select count(*)::int as count from public.aktiviteter where id='egen-wheel-rollback'")).rows[0].count, 0);
        linkedWheel.arshjul[0].data.rings[0].sync_arrangements = false;
        linkedWheel.arshjul[0].data.events[0].source_wheel_id = "old-wheel";
        await assert.rejects(copy(linkedWheel, "90000000-0000-0000-0000-000000000011"), /kopplingar måste kopplas loss/);
        assert.equal((await db.query("select count(*)::int as count from public.arshjul where id='70000000-0000-0000-0000-000000000098'")).rows[0].count, 0);

        const invalidCopy = structuredClone(items);
        invalidCopy.aktiviteter[0].id = "egen-rollback";
        invalidCopy.kokbok_recept[0].id = "50000000-0000-0000-0000-000000000098";
        invalidCopy.kokbok_recept[0].portioner = 0;
        invalidCopy.kokbok_recept_kategorier[0].recept_id = invalidCopy.kokbok_recept[0].id;
        await assert.rejects(copy(invalidCopy, "90000000-0000-0000-0000-000000000002"));
        assert.equal((await db.query("select count(*)::int as count from public.aktiviteter where id='egen-rollback'")).rows[0].count, 0);
        const categoryOnly = {
            aktiviteter: [{ ...items.aktiviteter[0], id: "egen-category-rollback" }],
            kokbok_recept: [],
            kokbok_recept_kategorier: items.kokbok_recept_kategorier,
            planerade_lagerbal: []
        };
        await assert.rejects(copy(categoryOnly, "90000000-0000-0000-0000-000000000003"), /saknar ett valt recept/);
        assert.equal((await db.query("select count(*)::int as count from public.aktiviteter where id='egen-category-rollback'")).rows[0].count, 0);
        const unsupported = { ...items, scouts: source.tables.scouts };
        await assert.rejects(copy(unsupported, "90000000-0000-0000-0000-000000000004"), /Ogiltigt importunderlag/);
        const collision = structuredClone(items);
        collision.aktiviteter[0].id = "other-activity";
        collision.aktiviteter[0].namn = "Får inte skriva över";
        await assert.rejects(copy(collision, "90000000-0000-0000-0000-000000000007"), /duplicate key/);
        assert.equal((await db.query("select namn from public.aktiviteter where id='other-activity'")).rows[0].namn, "Other");
        await db.exec("reset role; update public.profiles set role='ledare' where id='10000000-0000-0000-0000-000000000003'; set role authenticated");
        await assert.rejects(db.query("select public.export_kar_backup()"), /administratör/);
        await assert.rejects(copy(items, "90000000-0000-0000-0000-000000000005"), /administratör/);
        await assert.rejects(copy(noteItems, "90000000-0000-0000-0000-000000000026"), /administratör/);
        await assert.rejects(copy(arrangementItems, "90000000-0000-0000-0000-000000000034"), /administratör/);
        await assert.rejects(copy(linkItems, "90000000-0000-0000-0000-000000000038"), /administratör/);
        await assert.rejects(copy(wheelCopy, "90000000-0000-0000-0000-000000000012"), /administratör/);
        await db.exec("reset role; update public.profiles set role='admin', kar_id=null where id='10000000-0000-0000-0000-000000000003'; set role authenticated");
        await assert.rejects(copy(items, "90000000-0000-0000-0000-000000000006"), /kårtillhörighet/);
    } finally {
        await db.close();
    }
});
