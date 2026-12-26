const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function createArrangementPage(role = "admin", localCache = [], archivedRemote = false) {
    const arrangement = {
        id: "arrangement-1",
        kar_id: "kar-1",
        created_by: "leader-1",
        updated_at: "2026-10-01T10:00:00.000Z",
        share_token: "share-token",
        data: {
            title: "Hajk",
            start_date: "2026-10-01",
            end_date: "2026-10-01",
            status: "completed",
            description: archivedRemote ? "" : "Privat beskrivning",
            notes: "Packa extra kläder",
            experience: "Väl fungerande upplägg",
            checklist: [{ id: "task-1", text: "Kontrollera stormköket", done: true }],
            responsibilities: [{ id: "role-1", person: "Alex", role: "Ledare", description: "Samordna samlingen" }],
            agenda: [{
                id: "agenda-1",
                date: "2026-10-01",
                title: "Samling",
                responsible: "Alex",
                notes: "Ta med kartan"
            }],
            archived_at: archivedRemote ? "2026-10-02T10:00:00.000Z" : null
        }
    };
    if (archivedRemote) arrangement.share_token = null;
    const rpcCalls = [];
    const localValues = new Map();
    if (localCache.length) localValues.set("gtscout_arrangemang", JSON.stringify(localCache));
    const client = {
        from(table) {
            const filters = {};
            return {
                select() { return this; },
                eq(column, value) { filters[column] = value; return this; },
                upsert() {
                    rpcCalls.push({ name: "upsert", table });
                    return Promise.resolve({ error: null });
                },
                then(resolve, reject) {
                    const data = table === "arrangemang" && filters.kar_id === "kar-1"
                        ? [arrangement]
                        : [];
                    return Promise.resolve({ data, error: null }).then(resolve, reject);
                }
            };
        },
        async rpc(name, args) {
            rpcCalls.push({ name, args });
            if (name === "delete_archived_arrangement") {
                return { data: { id: args.requested_arrangement_id, deleted: true }, error: null };
            }
            arrangement.share_token = null;
            arrangement.data = {
                ...arrangement.data,
                archived_at: "2026-10-02T10:00:00.000Z"
            };
            return {
                data: {
                    id: arrangement.id,
                    created_by: arrangement.created_by,
                    updated_at: "2026-10-02T10:00:00.000Z",
                    share_token: null,
                    archived_at: arrangement.data.archived_at,
                    data: arrangement.data
                },
                error: null
            };
        }
    };
    const context = vm.createContext({
        window: {
            GTScoutAuth: {
                getClient: () => client,
                getState: () => ({ karId: "kar-1" }),
                getUser: () => ({ id: "admin-1" }),
                isSignedIn: () => true,
                isLeader: () => ["ledare", "admin"].includes(role),
                isAdmin: () => role === "admin",
                onChange(callback) { callback(); }
            },
            GTScoutParticipants: {
                normalizeOverride(value) { return value || null; }
            },
            GTScoutSyncRetry: {
                withRetry(operation) { return operation(); }
            },
            addEventListener() {},
            location: { pathname: "/arrangemang.html", search: "" }
        },
        document: {
            body: {
                classList: {
                    add() {},
                    contains() { return false; }
                }
            }
        },
        localStorage: {
            getItem(key) { return localValues.get(key) || null; },
            setItem(key, value) { localValues.set(key, value); }
        },
        URLSearchParams,
        crypto: globalThis.crypto,
        console
    });
    vm.runInContext(
        fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang-sync.js"), "utf8"),
        context
    );
    return {
        api: context.window.GTScoutArrangements,
        rpcCalls,
        async load() {
            this.api.init({ onChange() {} });
            await new Promise(resolve => setImmediate(resolve));
        },
        localValues
    };
}

test("kåradmins can archive through the RPC and the sanitized record is cached", async () => {
    const page = createArrangementPage();
    await page.load();

    const result = await page.api.archive("arrangement-1");

    assert.equal(page.rpcCalls.length, 1);
    assert.equal(page.rpcCalls[0].name, "archive_arrangement");
    assert.equal(page.rpcCalls[0].args.requested_arrangement_id, "arrangement-1");
    assert.equal(result.item.archived_at, "2026-10-02T10:00:00.000Z");
    assert.equal(result.item.description, "Privat beskrivning");
    assert.equal(result.item.notes, "Packa extra kläder");
    assert.equal(result.item.experience, "Väl fungerande upplägg");
    assert.equal(result.item.checklist[0].text, "Kontrollera stormköket");
    assert.equal(result.item.responsibilities[0].person, "Alex");
    assert.equal(result.item.agenda[0].responsible, "Alex");
    assert.equal(result.item.agenda[0].notes, "Ta med kartan");
    assert.equal(page.api.getAll()[0].share_token, null);
    const local = JSON.parse(page.localValues.get("gtscout_arrangemang"));
    assert.equal(local[0].archived_at, result.item.archived_at);
    assert.equal(local[0].notes, "Packa extra kläder");
});

test("leaders cannot archive even if they call the sync API directly", async () => {
    const page = createArrangementPage("ledare");
    await page.load();

    await assert.rejects(page.api.archive("arrangement-1"), /Endast en kåradministratör/);
    assert.equal(page.rpcCalls.length, 0);
});

test("kåradmins can permanently delete archived arrangements through the RPC", async () => {
    const page = createArrangementPage("admin", [], true);
    await page.load();

    const result = await page.api.deleteArchived("arrangement-1");

    assert.equal(result.localOnly, false);
    assert.equal(page.rpcCalls.length, 1);
    assert.equal(page.rpcCalls[0].name, "delete_archived_arrangement");
    assert.equal(page.rpcCalls[0].args.requested_arrangement_id, "arrangement-1");
    assert.equal(page.api.getAll().length, 0);
    assert.deepEqual(JSON.parse(page.localValues.get("gtscout_arrangemang")), []);
});

test("leaders cannot permanently delete archived arrangements or remove them directly", async () => {
    const page = createArrangementPage("ledare", [], true);
    await page.load();

    await assert.rejects(page.api.deleteArchived("arrangement-1"), /Endast en kåradministratör/);
    await assert.rejects(page.api.remove("arrangement-1"), /Arkiverade arrangemang/);
    assert.equal(page.rpcCalls.length, 0);
    assert.equal(page.api.getAll()[0].archived_at, "2026-10-02T10:00:00.000Z");
});

test("a stale local draft cannot replace a sanitized archived server record", async () => {
    const page = createArrangementPage("admin", [{
        id: "arrangement-1",
        title: "Hajk",
        start_date: "2026-10-01",
        end_date: "2026-10-01",
        status: "completed",
        description: "Gammal privat beskrivning",
        local_only: true
    }], true);
    await page.load();

    assert.equal(page.api.getAll()[0].archived_at, "2026-10-02T10:00:00.000Z");
    assert.equal(page.api.getAll()[0].description, "");
    assert.equal(page.api.getAll()[0].local_only, false);
    assert.equal(page.rpcCalls.some(call => call.name === "upsert"), false);
    assert.equal(page.api.getSyncState().error, false);
});

test("archive RPC is admin-only, kår-scoped, atomic with attendee deletion, and blocks stale writes", () => {
    const sql = fs.readFileSync(path.join(__dirname, "..", "db", "arrangemang.sql"), "utf8");
    const functionStart = sql.indexOf("create or replace function public.archive_arrangement(");
    const functionEnd = sql.indexOf("$$;", functionStart);
    const archiveFunction = sql.slice(functionStart, functionEnd);
    assert.match(sql, /create or replace function public\.archive_arrangement\(requested_arrangement_id uuid\)[\s\S]*security definer/i);
    assert.match(sql, /auth\.uid\(\) is null or public\.current_user_role\(\) <> 'admin'/i);
    assert.match(sql, /a\.kar_id = current_kar[\s\S]*for update/i);
    assert.match(sql, /delete from public\.arrangemang_attendance[\s\S]*arrangemang_id = arrangement\.id/i);
    assert.match(sql, /coalesce\(data ->> 'archived_at', ''\) = ''/i);
    assert.match(sql, /coalesce\(a\.data ->> 'archived_at', ''\) = ''/i);
    assert.match(sql, /grant execute on function public\.archive_arrangement\(uuid\) to authenticated/i);
    assert.match(archiveFunction, /'attendee_comments'/);
    assert.doesNotMatch(archiveFunction, /'notes'|'checklist'|'responsible'|'person'|'description'/);
});

test("archived-arrangement deletion is admin-only, kår-scoped, and excludes active arrangements", () => {
    const sql = fs.readFileSync(path.join(__dirname, "..", "db", "arrangemang.sql"), "utf8");
    const functionStart = sql.indexOf("create or replace function public.delete_archived_arrangement(");
    const functionEnd = sql.indexOf("$$;", functionStart);
    const deleteFunction = sql.slice(functionStart, functionEnd);
    assert.match(deleteFunction, /security definer/i);
    assert.match(deleteFunction, /auth\.uid\(\) is null or public\.current_user_role\(\) <> 'admin'/i);
    assert.match(deleteFunction, /a\.kar_id = current_kar[\s\S]*for update/i);
    assert.match(deleteFunction, /coalesce\(arrangement\.data ->> 'archived_at', ''\) = ''/i);
    assert.match(deleteFunction, /delete from public\.arrangemang[\s\S]*kar_id = current_kar[\s\S]*returning id into deleted_id/i);
    assert.match(sql, /grant execute on function public\.delete_archived_arrangement\(uuid\) to authenticated/i);
    assert.match(sql, /public\.current_user_role\(\) = 'admin'[\s\S]*coalesce\(data ->> 'archived_at', ''\) <> ''/i);
});

test("arrangement UI gives admins an archive action and explains retained planning data", () => {
    const html = fs.readFileSync(path.join(__dirname, "..", "arrangemang.html"), "utf8");
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    assert.match(html, /<option value="archived">Arkiverade<\/option>/);
    assert.match(html, /id="arrangementConfirmModal" class="modal hidden" role="dialog"/);
    assert.match(html, /class="modal-actions">[\s\S]*class="btn-secondary"[\s\S]*class="btn-primary"/);
    assert.match(source, /window\.GTScoutArrangements\?\.canArchive\?\.\(\)/);
    assert.match(source, /dataset\.archiveArrangement/);
    assert.match(source, /selectedStatus === "archived"/);
    assert.match(source, /anteckningar, checklistor och ansvariga/);
    assert.match(source, /function canCopyArrangement\(item\)/);
    const copyPermissionStart = source.indexOf("function canCopyArrangement(item)");
    const copyPermissionEnd = source.indexOf("\n}", copyPermissionStart) + 2;
    const copyPermission = source.slice(copyPermissionStart, copyPermissionEnd);
    assert.match(copyPermission, /isArrangementEditable\(item\)/);
    assert.match(copyPermission, /item\.archived_at && !isSharedArrangementView && window\.GTScoutArrangements\?\.canWrite\?\.\(\)/);
    assert.match(source, /if \(item\?\.archived_at\) \{/);
    assert.match(source, /if \(canCopyArrangement\(item\)\)/);
    assert.match(source, /copyButton\.textContent = "Kopiera som nytt"/);
    assert.match(source, /if \(item && canCopyArrangement\(item\)\) openArrangementEditor\(item, "", true\)/);
    assert.match(source, /dataset\.deleteArchivedArrangement/);
    assert.match(source, /window\.GTScoutArrangements\?\.canArchive\?\.\(\)/);
    assert.match(source, /askToDeleteArchivedArrangement\(item, deleteArchivedButton\)/);
    assert.match(source, /GTScoutArrangements\.deleteArchived\(item\.id\)/);
    const archiveHandlerStart = source.indexOf("if (archiveButton) {");
    const archiveHandlerEnd = source.indexOf("if (detailEditButton)", archiveHandlerStart);
    const archiveHandler = source.slice(archiveHandlerStart, archiveHandlerEnd);
    assert.match(archiveHandler, /askToArchiveArrangement/);
    assert.doesNotMatch(archiveHandler, /confirm\(/);
});
