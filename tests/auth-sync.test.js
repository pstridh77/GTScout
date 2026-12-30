const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const leaderSession = { user: { id: "leader-1", email: "leader@example.test" } };
const leaderProfile = { role: "ledare", kar_id: "kar-1", scout_read: true, scout_write: true };

function loadParticipantHelpers(context) {
    context.window ||= {};
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "participants.js"), "utf8"), context);
}

    for (const signedIn of [false, true]) {
    test(`arrangements preserve the Ledare department ${signedIn ? "in database writes" : "locally"}`, async () => {
        const backend = createBackend(signedIn ? leaderSession : null);
        const page = createPage(backend);
        await page.auth.init();
        await page.runTimers();
        page.load("arrangemang-sync.js");
        const sync = page.window.GTScoutArrangements;
        const result = await sync.save({
            id: "leader-kickoff",
            title: "Kickoff",
            start_date: "2026-10-09",
            departments: ["Ledare"],
            agenda: [
                { id: "kickoff", date: "2026-10-09", title: "Kickoff", shared: false, departments: ["Ledare"] },
                { id: "excluded", date: "2026-10-09", title: "Scoutprogram", shared: true, excluded_departments: ["Ledare"] }
            ]
        });
        assert.equal(result.localOnly, !signedIn);
        const stored = JSON.parse(page.storage.get("gtscout_arrangemang"))[0];
        assert.deepEqual(stored.departments, ["Ledare"]);
        assert.deepEqual(stored.agenda[0].departments, ["Ledare"]);
        assert.deepEqual(stored.agenda[1].excluded_departments, ["Ledare"]);
        if (signedIn) {
            const write = backend.requests.find(request => request.table === "arrangemang" && request.operation === "upsert");
            assert.equal(write.rows.data.departments[0], "Ledare");
            assert.equal(write.rows.data.agenda[0].departments[0], "Ledare");
        }
        const reopened = createPage(createBackend(null), page.storage);
        reopened.load("arrangemang-sync.js");
        reopened.window.GTScoutArrangements.init({ onChange() {} });
        assert.equal(reopened.window.GTScoutArrangements.getAll()[0].departments[0], "Ledare");
        assert.equal(reopened.window.GTScoutArrangements.getAll()[0].agenda[0].departments[0], "Ledare");
    });
}

function deferred() {
    let resolve;
    const promise = new Promise(done => { resolve = done; });
    return { promise, resolve };
}

test("planned campfires persist locally and keep their ordered entries independent", async () => {
    const page = createPage(createBackend(null));
    await page.auth.init();
    page.load("campfire-plans-sync.js");
    const sync = page.window.GTScoutCampfirePlans;
    sync.init({ onChange() {} });
    const items = [{ id: "rop", title: "Ett rop" }, { id: "custom:unique", title: "Egen titel" }, { id: "sang", title: "En sång" }];
    const result = await sync.save({ id: "plan", title: "Kvällsbål", description: "Vid sjön", items });
    assert.equal(result.localOnly, true);
    items[0].title = "Ändrad";
    assert.equal(sync.getAll()[0].items[0].title, "Ett rop");
    const reopened = createPage(createBackend(null), page.storage);
    await reopened.auth.init();
    reopened.load("campfire-plans-sync.js");
    reopened.window.GTScoutCampfirePlans.init({ onChange() {} });
    assert.deepEqual(JSON.parse(JSON.stringify(reopened.window.GTScoutCampfirePlans.getAll()[0].items)),
        [{ id: "rop", title: "Ett rop" }, { id: "custom:unique", title: "Egen titel" }, { id: "sang", title: "En sång" }]);
    await reopened.window.GTScoutCampfirePlans.remove("plan");
    assert.deepEqual(JSON.parse(page.storage.get("gtscout_campfire_plans_guest")), []);
});

test("planned campfires sync to the current kår and retain local data on write errors", async () => {
    const backend = createBackend(leaderSession);
    const page = createPage(backend);
    await page.auth.init();
    await page.runTimers();
    page.load("campfire-plans-sync.js");
    const sync = page.window.GTScoutCampfirePlans;
    sync.init({ onChange() {} });
    await new Promise(resolve => setImmediate(resolve));
    const items = [{ id: "song", title: "Sång" }, { id: "custom:unique", title: "Egen titel" }];
    const saved = await sync.save({ id: "plan", title: "Kvällsbål", items });
    assert.equal(saved.localOnly, false);
    const write = backend.requests.find(request => request.table === "planerade_lagerbal" && request.operation === "upsert");
    assert.equal(write.rows.kar_id, "kar-1");
    assert.deepEqual(JSON.parse(JSON.stringify(write.rows.data.items)), items);
    backend.pending = { table: "planerade_lagerbal", promise: Promise.resolve({ error: { code: "42501", message: "Denied" } }) };
    const failed = await sync.save({ ...sync.getAll()[0], title: "Ändrat" });
    assert.equal(failed.localOnly, true);
    assert.ok(failed.error);
    assert.equal(JSON.parse(page.storage.get("gtscout_campfire_plans_kar_kar-1_leader-1"))[0].title, "Ändrat");
    await assert.rejects(sync.remove("plan"));
    assert.equal(sync.getAll()[0].title, "Ändrat");
    backend.pending = null;
    await sync.remove("plan");
    assert.equal(sync.getAll().length, 0);
    assert.ok(backend.requests.some(request => request.table === "planerade_lagerbal" && request.operation === "delete"));
});

test("planned campfires import guest lists only after confirmation and guests can save local drafts", async () => {
    const guestPlan = { id: "guest-plan", title: "Lokalt", items: [{ id: "song", title: "Sång" }], local_only: true };
    const storage = new Map([["gtscout_campfire_plans_guest", JSON.stringify([guestPlan])]]);
    const backend = createBackend(leaderSession);
    const page = createPage(backend, storage);
    await page.auth.init();
    await page.runTimers();
    let asked = 0;
    page.window.GTScoutLocalChanges.confirm = async () => { asked++; return "upload"; };
    page.load("campfire-plans-sync.js");
    page.window.GTScoutCampfirePlans.init({ onChange() {} });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(asked, 1);
    assert.equal(page.window.GTScoutCampfirePlans.getAll()[0].title, "Lokalt");
    assert.deepEqual(JSON.parse(storage.get("gtscout_campfire_plans_guest")), []);
    assert.ok(backend.requests.some(request => request.table === "planerade_lagerbal" && request.operation === "upsert"));

    const guestBackend = createBackend(leaderSession, { ...leaderProfile, role: "gast" });
    const guest = createPage(guestBackend);
    await guest.auth.init();
    await guest.runTimers();
    guestBackend.pending = {
        table: "planerade_lagerbal",
        promise: Promise.resolve({ data: [{
            id: "shared-plan", kar_id: "kar-1",
            data: { title: "Kårens lägerbål", items: [{ id: "song", title: "Sång" }] }
        }] })
    };
    guest.load("campfire-plans-sync.js");
    const guestSync = guest.window.GTScoutCampfirePlans;
    guestSync.init({ onChange() {} });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(guestSync.getAll()[0].title, "Kårens lägerbål");
    assert.equal(guestSync.canWrite(), false);
    assert.equal(guestSync.canEdit(), true);
    await assert.rejects(guestSync.save({ id: "shared-plan", title: "Ändrad", items: [] }), /skrivskyddade/);
    const draft = await guestSync.save({ title: "Mitt utkast", items: [] });
    assert.equal(draft.localOnly, true);
    assert.equal(guestBackend.requests.some(request => request.table === "planerade_lagerbal" && request.operation === "upsert"), false);
    assert.equal(JSON.parse(guest.storage.get("gtscout_campfire_plans_kar_kar-1_leader-1")).some(plan => plan.title === "Mitt utkast"), true);

    const noKarBackend = createBackend(leaderSession, { ...leaderProfile, role: "gast", kar_id: null });
    const noKarGuest = createPage(noKarBackend);
    await noKarGuest.auth.init();
    await noKarGuest.runTimers();
    noKarGuest.load("campfire-plans-sync.js");
    const noKarSync = noKarGuest.window.GTScoutCampfirePlans;
    noKarSync.init({ onChange() {} });
    await new Promise(resolve => setImmediate(resolve));
    const noKarDraft = await noKarSync.save({ title: "Utan kår", items: [] });
    assert.equal(noKarDraft.localOnly, true);
    assert.equal(noKarGuest.storage.has("gtscout_campfire_plans_user_leader-1"), true);
    assert.equal(noKarGuest.storage.has("gtscout_campfire_plans_guest"), false);
});

test("kept guest campfire plans remain locally editable without uploading", async () => {
    const storage = new Map([["gtscout_campfire_plans_guest", JSON.stringify([
        { id: "guest-plan", title: "Lokalt", items: [{ id: "song", title: "Sång" }], local_only: true }
    ])]]);
    const backend = createBackend(leaderSession);
    const page = createPage(backend, storage);
    await page.auth.init();
    await page.runTimers();
    page.window.GTScoutLocalChanges.confirm = async () => "cancel";
    page.load("campfire-plans-sync.js");
    const sync = page.window.GTScoutCampfirePlans;
    sync.init({ onChange() {} });
    await new Promise(resolve => setImmediate(resolve));
    const local = sync.getAll()[0];
    assert.equal(local.guest_local, true);
    await sync.save({ ...local, title: "Ändrat lokalt" });
    assert.equal(JSON.parse(storage.get("gtscout_campfire_plans_guest"))[0].title, "Ändrat lokalt");
    assert.equal(backend.requests.some(request => request.table === "planerade_lagerbal" && request.operation === "upsert"), false);
    await sync.remove(local.id);
    assert.deepEqual(JSON.parse(storage.get("gtscout_campfire_plans_guest")), []);
});

test("invalid local campfire data is reported and cannot be overwritten", async () => {
    const storage = new Map([["gtscout_campfire_plans_guest", "{broken"]]);
    const page = createPage(createBackend(null), storage);
    await page.auth.init();
    page.load("campfire-plans-sync.js");
    let state;
    const sync = page.window.GTScoutCampfirePlans;
    sync.init({ onChange: (_plans, next) => { state = next; } });
    assert.equal(state.storageError, true);
    assert.equal(sync.canEdit(), false);
    await assert.rejects(sync.save({ title: "Nytt", items: [] }));
    assert.equal(storage.get("gtscout_campfire_plans_guest"), "{broken");
});

test("a delayed campfire fetch cannot restore kår data after logout", async () => {
    const backend = createBackend(leaderSession);
    const page = createPage(backend);
    await page.auth.init();
    await page.runTimers();
    const response = deferred();
    backend.pending = { table: "planerade_lagerbal", ...response };
    page.load("campfire-plans-sync.js");
    const sync = page.window.GTScoutCampfirePlans;
    sync.init({ onChange() {} });
    await page.auth.signOut();
    await page.runTimers();
    response.resolve({ data: [{ id: "remote", data: { title: "Kårens lista", items: [] } }] });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(sync.getAll().length, 0);
    assert.equal(page.storage.has("gtscout_campfire_plans_kar_kar-1_leader-1"), false);
});

test("pending campfire changes are not uploaded by a different user in the same kår", async () => {
    const storage = new Map([["gtscout_campfire_plans_kar_kar-1_leader-1", JSON.stringify([
        { id: "pending", title: "Osynkad", items: [], local_only: true }
    ])]]);
    const backend = createBackend({ user: { id: "leader-2", email: "other@example.test" } });
    const page = createPage(backend, storage);
    await page.auth.init();
    await page.runTimers();
    page.load("campfire-plans-sync.js");
    const sync = page.window.GTScoutCampfirePlans;
    sync.init({ onChange() {} });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(sync.getAll().length, 0);
    assert.equal(backend.requests.some(request => request.table === "planerade_lagerbal" && request.operation === "upsert"), false);
    assert.equal(JSON.parse(storage.get("gtscout_campfire_plans_kar_kar-1_leader-1"))[0].title, "Osynkad");
});

test("shared arrangements preserve ordered campfire selections", async () => {
    const page = createPage(createBackend(null));
    await page.auth.init();
    await page.runTimers();
    page.window.location.pathname = "/arrangemang.html";
    page.window.location.search = "?share=example";
    const items = [{ id: "rop", title: "Ett rop" }, { id: "custom:unique", title: "Egen titel" }, { id: "sang", title: "En sång" }];
    page.auth.getClient().rpc = async (name, args) => {
        assert.equal(name, "get_shared_arrangement");
        assert.equal(args.requested_token, "example");
        return { data: [{ id: "shared", data: {
            title: "Läger", start_date: "2026-10-09", departments: ["Spårare"],
            participants: { departments: { "Spårare": { scouts: 12, leaders: 2, parents: 0 } } },
            participant_days: { "2026-10-09": { departments: { "Spårare": { scouts: 8 } } } },
            agenda: [{ id: "fire", date: "2026-10-09", kind: "campfire", title: "Lägerbål", campfire_items: items, participants_override: { departments: { "Spårare": { scouts: 5 } } } }]
        } }] };
    };
    page.load("arrangemang-sync.js");
    page.window.GTScoutArrangements.init({ onChange() {} });
    await new Promise(resolve => setImmediate(resolve));
    const shared = page.window.GTScoutArrangements.getAll()[0];
    assert.equal(shared.agenda[0].kind, "campfire");
    assert.deepEqual(JSON.parse(JSON.stringify(shared.agenda[0].campfire_items)), items);
    assert.equal(shared.participants.departments["Spårare"].scouts, null);
    assert.deepEqual(JSON.parse(JSON.stringify(shared.participant_days)), {});
    assert.equal(shared.agenda[0].participants_override, null);
});

for (const signedIn of [false, true]) {
    test(`campfire selections survive ${signedIn ? "database writes" : "local storage"} and reload`, async () => {
        const backend = createBackend(signedIn ? leaderSession : null);
        const page = createPage(backend);
        await page.auth.init();
        await page.runTimers();
        page.load("arrangemang-sync.js");
        const items = [{ id: "rop", title: "Ett rop" }, { id: "custom:unique", title: "Egen titel" }, { id: "sang", title: "En sång" }];
        await page.window.GTScoutArrangements.save({
            id: "campfire-test", title: "Läger", start_date: "2026-10-09", departments: ["Spårare"],
            agenda: [{ id: "fire", date: "2026-10-09", kind: "campfire", title: "Lägerbål", campfire_items: items }]
        });
        assert.deepEqual(JSON.parse(page.storage.get("gtscout_arrangemang"))[0].agenda[0].campfire_items, items);
        if (signedIn) {
            const write = backend.requests.find(request => request.table === "arrangemang" && request.operation === "upsert");
            assert.deepEqual(JSON.parse(JSON.stringify(write.rows.data.agenda[0].campfire_items)), items);
        }
        const reopened = createPage(createBackend(null), page.storage);
        reopened.load("arrangemang-sync.js");
        reopened.window.GTScoutArrangements.init({ onChange() {} });
        const first = reopened.window.GTScoutArrangements.getAll()[0].agenda[0];
        assert.equal(first.kind, "campfire");
        assert.deepEqual(JSON.parse(JSON.stringify(first.campfire_items)), items);
        first.campfire_items[0].title = "Ändrad";
        assert.equal(reopened.window.GTScoutArrangements.getAll()[0].agenda[0].campfire_items[0].title, "Ett rop");
    });
}

for (const signedIn of [false, true]) {
    test(`arrangement participant counts survive ${signedIn ? "database writes" : "local storage"} and reload`, async () => {
        const backend = createBackend(signedIn ? leaderSession : null);
        const page = createPage(backend);
        await page.auth.init();
        await page.runTimers();
        page.load("arrangemang-sync.js");
        await page.window.GTScoutArrangements.save({
            id: "participants-test", title: "Participants", start_date: "2026-10-09",
            departments: ["Spårare", "Ledare"],
            participants: { departments: {
                "Spårare": { scouts: 18, leaders: 0, parents: 5 },
                "Ledare": { scouts: 99, leaders: 6, parents: 99 },
                "Rover": { scouts: 10, leaders: 1 }
            }, officials: 2 }
        });
        const expected = { departments: { "Spårare": { scouts: 18, leaders: 0, parents: 5 }, "Ledare": { scouts: null, leaders: 6, parents: null } }, officials: 2 };
        assert.deepEqual(JSON.parse(page.storage.get("gtscout_arrangemang"))[0].participants, expected);
        if (signedIn) {
            const write = backend.requests.find(request => request.table === "arrangemang" && request.operation === "upsert");
            assert.deepEqual(JSON.parse(JSON.stringify(write.rows.data.participants)), expected);
        }
        const reopened = createPage(createBackend(null), page.storage);
        reopened.load("arrangemang-sync.js");
        reopened.window.GTScoutArrangements.init({ onChange() {} });
        const first = reopened.window.GTScoutArrangements.getAll()[0];
        assert.deepEqual(JSON.parse(JSON.stringify(first.participants)), expected);
        first.participants.departments["Spårare"].scouts = 100;
        assert.equal(reopened.window.GTScoutArrangements.getAll()[0].participants.departments["Spårare"].scouts, 18);
    });
}

for (const signedIn of [false, true]) {
    test(`arrangement equipment survives ${signedIn ? "database writes" : "local storage"} and reload`, async () => {
        const backend = createBackend(signedIn ? leaderSession : null);
        const page = createPage(backend);
        await page.auth.init();
        await page.runTimers();
        page.load("arrangemang-sync.js");
        const equipment = {
            items: [
                { id: "general-item", name: "Stormkök", quantity: 2, unit: "st.", scope: "general" },
                { id: "kitchen-item", name: "Gryta", scope: "kitchen" },
                { id: "agenda-item", name: "Rep", quantity: 12, unit: "m", scope: "agenda", agenda_id: "program-1" }
            ],
            tents_by_department: { "Spårare": { "3-manna": 2, "4-manna": 1, "Hängmatta": 3 }, Rover: ["Y-Tält", "Hängmatta"] },
            excluded_activity_materials: [{ agenda_id: "program-1", index: 1 }]
        };
        await page.window.GTScoutArrangements.save({
            id: "equipment-test", title: "Equipment", start_date: "2026-10-09", departments: ["Spårare", "Rover"],
            agenda: [{ id: "program-1", date: "2026-10-09", title: "Lägerbål" }], equipment
        });
        const expected = {
            items: [
                { id: "general-item", name: "Stormkök", scope: "general", department: "", agenda_id: "" },
                { id: "kitchen-item", name: "Gryta", scope: "kitchen", department: "", agenda_id: "" }
            ],
            tents_by_department: { "Spårare": { "3-manna": 2, "4-manna": 1, "Hängmatta": 3 }, Rover: { "Y-Tält": 1, "Hängmatta": 1 } },
            excluded_activity_materials: [{ agenda_id: "program-1", index: 1 }]
        };
        assert.deepEqual(JSON.parse(page.storage.get("gtscout_arrangemang"))[0].equipment, expected);
        assert.deepEqual(JSON.parse(page.storage.get("gtscout_arrangemang"))[0].agenda[0].materials, ["Rep"]);
        if (signedIn) {
            const write = backend.requests.find(request => request.table === "arrangemang" && request.operation === "upsert");
            assert.deepEqual(JSON.parse(JSON.stringify(write.rows.data.equipment)), expected);
            assert.deepEqual(JSON.parse(JSON.stringify(write.rows.data.agenda[0].materials)), ["Rep"]);
        }
        const reopened = createPage(createBackend(null), page.storage);
        reopened.load("arrangemang-sync.js");
        reopened.window.GTScoutArrangements.init({ onChange() {} });
        const first = reopened.window.GTScoutArrangements.getAll()[0];
        assert.deepEqual(JSON.parse(JSON.stringify(first.equipment)), expected);
        first.agenda[0].materials.push("Yxa");
        assert.deepEqual(JSON.parse(JSON.stringify(reopened.window.GTScoutArrangements.getAll()[0].agenda[0].materials)), ["Rep"]);
        first.equipment.tents_by_department["Spårare"]["Y-Tält"] = 1;
        first.equipment.excluded_activity_materials[0].index = 2;
        assert.deepEqual(JSON.parse(JSON.stringify(reopened.window.GTScoutArrangements.getAll()[0].equipment)), expected);
    });
}

test("arrangement equipment retains kit contents, counts, weights, and trailer", async () => {
    const backend = createBackend(leaderSession);
    const page = createPage(backend);
    await page.auth.init();
    await page.runTimers();
    page.load("arrangemang-sync.js");
    const equipment = {
        material_format: 2,
        items: [{
            id: "template-item", name: "Kastrull", scope: "general", department: "", agenda_id: "",
            group: "Kök", description: "Stor gryta", quantity: 3, unit_weight: 1.001, components: ["Gryta", "Lock", "Handtag"], source_template_id: "kitchen-template", trailer_id: "trailer-1"
        }],
        tents_by_department: {},
        excluded_activity_materials: []
    };
    await page.window.GTScoutArrangements.save({
        id: "template-equipment-test", title: "Läger", start_date: "2026-10-09", equipment
    });
    const saved = page.window.GTScoutArrangements.getAll()[0].equipment;
    assert.equal(saved.material_format, 2);
    assert.equal(saved.items[0].quantity, 3);
    assert.equal(saved.items[0].unit_weight, 1.001);
    assert.equal(saved.items[0].source_template_id, "kitchen-template");
    assert.equal(saved.items[0].trailer_id, "trailer-1");
    assert.deepEqual(JSON.parse(JSON.stringify(saved.items[0].components)), ["Gryta", "Lock", "Handtag"]);
    const write = backend.requests.find(request => request.table === "arrangemang" && request.operation === "upsert");
    assert.equal(write.rows.data.equipment.items[0].description, "Stor gryta");
    assert.equal(write.rows.data.equipment.items[0].trailer_id, "trailer-1");
    assert.deepEqual(write.rows.data.equipment.items[0].components, ["Gryta", "Lock", "Handtag"]);
});

test("arrangement materials sort general, department, then program groups", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const start = source.indexOf("function getAgendaTargetDepartments(");
    const end = source.indexOf("async function loadArrangementMaterialTemplates(", start);
    const context = vm.createContext({
        Intl,
        activities: [{ id: "activity-1", namn: "Baka", material: ["Tändstål"] }],
        departments: ["Spårare", "Upptäckare"],
        tentTypes: ["3-manna", "4-manna", "Y-Tält", "Militärtält", "Hängmatta"],
        collapsedArrangementEquipment: new Set(),
        escapeArrangementHtml: value => String(value ?? "").replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]),
        formatArrangementDate: date => date
    });
    vm.runInContext(source.slice(start, end), context);
    const arrangement = {
        id: "materials-sort-test",
        departments: ["Spårare", "Upptäckare"],
        agenda: [
            { id: "bake-point", date: "2026-10-09", title: "Lägerbål", kind: "activity", source_type: "activity", source_id: "activity-1", shared: false, departments: ["Spårare"], materials: ["Rep"] },
            { id: "all-point", date: "2026-10-09", title: "Samling", materials: ["Ved"] }
        ],
        equipment: { items: [
            { id: "general-lid", name: "Låda kompass", scope: "general" },
            { id: "general-compass", name: "Kompass", scope: "general" },
            { id: "kitchen-pot", name: "Gryta", scope: "kitchen" },
            { id: "template-pot", name: "Kastrull", scope: "kitchen", group: "Låda 1", description: "Stor", quantity: 3, unit_weight: 1.2 },
            { id: "department-stove", name: "Stormkök", scope: "department", department: "Spårare" },
            { id: "department-map", name: "Karta", scope: "department", department: "Spårare" },
        ], tents_by_department: { "Spårare": { "3-manna": 2, "4-manna": 1, "Hängmatta": 2 }, "Upptäckare": { "3-manna": 1, "Hängmatta": 1 } }, excluded_activity_materials: [] }
    };
    const html = context.renderArrangementEquipment(arrangement, false);
    const groupTitles = [...html.matchAll(/<h5><strong>(.*?)<\/strong><\/h5>/g)].map(match => match[1]);
    assert.deepEqual(groupTitles, ["Allmänt", "Matlag", "Spårare"]);
    assert.ok(html.indexOf("Kompass") < html.indexOf("Låda kompass"));
    assert.ok(html.indexOf("Karta") < html.indexOf("Stormkök"));
    assert.match(html, /arrangement-equipment-group--kitchen[^>]*><h5><strong>Matlag<\/strong><\/h5><ul class="arrangement-equipment-list"><li class="arrangement-equipment-row" data-equipment-item="kitchen-pot"><span><strong>Gryta<\/strong>/);
    assert.match(html, /<small>Låda 1 · Stor<\/small><strong>3 × Kastrull<\/strong><small>1,2 kg\/st · totalt 3,6 kg<\/small>/);
    const generalStart = html.indexOf('class="arrangement-equipment-group arrangement-equipment-group--general"');
    const departmentStart = html.indexOf('class="arrangement-equipment-group arrangement-equipment-group--department');
    const generalMarkup = html.slice(generalStart, departmentStart);
    const departmentMarkup = html.slice(departmentStart, html.indexOf("</section>", departmentStart));
    assert.doesNotMatch(html, /<h4>Material<\/h4>/);
    assert.match(html, /<h4>Tält och hängmattor per avdelning<\/h4>/);
    assert.match(generalMarkup, /<strong>Ved<\/strong><small>Samling<\/small>/);
    assert.doesNotMatch(generalMarkup, /Rep|Tändstål/);
    assert.match(departmentMarkup, /<strong>Rep<\/strong><small>Lägerbål<\/small>/);
    assert.match(departmentMarkup, /<strong>Tändstål<\/strong><small>Lägerbål<\/small>/);
    assert.match(html, /<strong>Rep<\/strong><small>Lägerbål<\/small>/);
    assert.match(html, /4 tält · 3 hängmattor/);
    assert.match(html, /<strong>Spårare<\/strong><span>2 × 3-manna, 1 × 4-manna, 2 × Hängmatta<\/span>/);
    assert.match(html, /<strong>Upptäckare<\/strong><span>1 × 3-manna, 1 × Hängmatta<\/span>/);
    assert.doesNotMatch(html, /<table class="arrangement-equipment-tent-matrix"|<tfoot>/);
    assert.doesNotMatch(html, /Y-Tält|Militärtält/);
    const editableHtml = context.renderArrangementEquipment(arrangement, true);
    assert.match(editableHtml, /<th scope="col">Hängmatta<\/th>/);
    assert.match(editableHtml, /value="2" data-equipment-tent-count data-department="Spårare" data-tent-type="Hängmatta"/);
    assert.match(editableHtml, /<tfoot><tr><th scope="row">Totalt<\/th><td>3<\/td><td>1<\/td><td>0<\/td><td>0<\/td><td>3<\/td><td>7<\/td>/);
    const hammockOnly = context.renderArrangementEquipment({
        ...arrangement, agenda: [], equipment: { items: [], tents_by_department: { "Spårare": { "Hängmatta": 1 } } }
    }, false);
    assert.match(hammockOnly, /0 material · 1 hängmatta/);
    assert.match(hammockOnly, /<strong>Spårare<\/strong><span>1 × Hängmatta<\/span>/);
    assert.match(editableHtml, /data-edit-equipment="kitchen-pot"/);
    assert.match(editableHtml, /aria-label="Redigera Gryta"/);
    assert.doesNotMatch(editableHtml, /data-edit-equipment="bake-point"/);
});

test("hammock counts can be added and removed without changing other departments or tents", async () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const marker = source.indexOf('const tentInput = event.target.closest("[data-equipment-tent-count]")');
    const start = source.lastIndexOf('arrangementsGrid.addEventListener("change", async event => {', marker);
    const end = source.indexOf('arrangementsGrid.addEventListener("submit",', start);
    const arrangement = { id: "event-1", equipment: { items: [], tents_by_department: {
        "Spårare": { "3-manna": 2 }, "Rover": { "Hängmatta": 1 }
    } } };
    let handler;
    const context = vm.createContext({
        arrangements: [arrangement],
        arrangementsGrid: { addEventListener(type, callback) { handler = callback; } },
        isArrangementDetailEditable: () => true,
        saveArrangementEquipment: async (item, equipment) => { item.equipment = equipment; },
        showArrangementToast: message => { context.error = message; }
    });
    vm.runInContext(source.slice(source.indexOf("function cloneArrangementEquipment("), source.indexOf("async function saveArrangementEquipment(")), context);
    vm.runInContext(source.slice(start, end), context);
    const input = {
        value: "3", dataset: { department: "Spårare", tentType: "Hängmatta" },
        closest: () => ({ dataset: { arrangementId: "event-1" } })
    };
    await handler({ target: { closest: selector => selector === "[data-equipment-tent-count]" ? input : null } });
    assert.deepEqual(JSON.parse(JSON.stringify(arrangement.equipment.tents_by_department)), {
        "Spårare": { "3-manna": 2, "Hängmatta": 3 }, "Rover": { "Hängmatta": 1 }
    });
    input.value = "0";
    await handler({ target: { closest: selector => selector === "[data-equipment-tent-count]" ? input : null } });
    assert.deepEqual(JSON.parse(JSON.stringify(arrangement.equipment.tents_by_department)), {
        "Spårare": { "3-manna": 2 }, "Rover": { "Hängmatta": 1 }
    });
    input.value = "-1";
    await handler({ target: { closest: selector => selector === "[data-equipment-tent-count]" ? input : null } });
    assert.equal(arrangement.equipment.tents_by_department["Spårare"]["Hängmatta"], undefined);
});

test("adding a material template copies grouped weights and counts without changing the source", async () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const start = source.indexOf("async function addArrangementMaterialTemplate(");
    const end = source.indexOf("async function saveArrangementEquipment(", start);
    const arrangement = { id: "event", equipment: { items: [], tents_by_department: {}, excluded_activity_materials: [] } };
    const template = {
        id: "template", title: "Hajkök", items: [{
            group: "Grönt skåp", name: "Låda 1", description: "Bestick", components: ["Besticklåda", "Skedar"], quantity: 2, weight: 4.6
        }]
    };
    const templateStatus = { textContent: "" };
    const templateSelect = { value: "template" };
    const button = {
        dataset: { addMaterialTemplate: "event" },
        closest: () => ({ querySelector: selector => selector === "[data-template-status]" ? templateStatus
            : selector === "[data-material-template-select]" ? templateSelect : null })
    };
    let copiedEquipment;
    const context = vm.createContext({
        arrangements: [arrangement], arrangementMaterialTemplates: [template],
        crypto: { randomUUID: () => "copied-row" },
        isArrangementDetailEditable: () => true,
        cloneArrangementEquipment: equipment => ({ ...equipment, items: equipment.items.map(item => ({ ...item })) }),
        saveArrangementEquipment: async (_item, equipment) => { copiedEquipment = equipment; },
        showArrangementToast: message => { context.toast = message; }
    });
    vm.runInContext(source.slice(start, end), context);
    await context.addArrangementMaterialTemplate(button);
    assert.deepEqual(JSON.parse(JSON.stringify(copiedEquipment)), {
        material_format: 2,
        items: [{
            id: "copied-row", name: "Låda 1", scope: "general", department: "", agenda_id: "",
            group: "Grönt skåp", description: "Bestick", quantity: 2, unit_weight: 4.6, components: ["Besticklåda", "Skedar"],
            source_template_id: "template"
        }],
        tents_by_department: {}, excluded_activity_materials: []
    });
    assert.equal(template.items[0].weight, 4.6);
    assert.match(context.toast, /Mallen är oförändrad/);
});

test("kit flows from template to trailer assignment, saved arrangement and weight warnings", async () => {
    const backend = createBackend(leaderSession);
    const page = createPage(backend);
    await page.auth.init();
    await page.runTimers();
    page.load("arrangemang-sync.js");

    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const modelSource = fs.readFileSync(path.join(__dirname, "..", "js", "materialmallar-model.js"), "utf8");
    const trailerSource = fs.readFileSync(path.join(__dirname, "..", "js", "slap-packplan.js"), "utf8");
    const printSource = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang-print.js"), "utf8");
    let changeHandler;
    const trailer = { id: "trailer", name: "Lilla släpet", payload_kg: 8 };
    const secondTrailer = { id: "trailer-b", name: "Stora släpet", payload_kg: 7 };
    const handlers = {};
    const context = vm.createContext({
        window: { GTScoutArrangements: page.window.GTScoutArrangements },
        arrangements: [], arrangementMaterialTemplates: [], arrangementTrailers: [trailer, secondTrailer],
        arrangementTrailerStatus: "", arrangementTrailerLoaded: true,
        arrangementsGrid: { addEventListener(type, callback) { handlers[type] = callback; if (type === "change") changeHandler = callback; } },
        crypto: { randomUUID: () => "copied-kit" },
        isArrangementDetailEditable: () => true,
        renderArrangements() {},
        showArrangementToast: message => { context.toast = message; },
        escapeArrangementHtml: value => String(value ?? "").replace(/[&<>"']/g, character => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
        })[character]),
        Intl, console
    });
    vm.runInContext(modelSource, context);
    vm.runInContext(trailerSource, context);
    page.window.GTScoutArrangements.init({ onChange(items) { context.arrangements = items; } });
    await page.window.GTScoutArrangements.save({
        id: "kit-event", title: "Hajk", start_date: "2026-10-09", departments: []
    });
    const normalized = context.window.GTScoutMaterialmallarModel.normalize("Kök", [{
        id: "template-kit", group: "Kök", name: "Murrikka-set",
        components: "Häll\nBrännare\nBen", quantity: "2", weight: "8"
    }]);
    const template = { id: "kitchen-template", ...normalized };
    context.arrangementMaterialTemplates = [template];
    const status = { textContent: "" };
    const button = {
        dataset: { addMaterialTemplate: "kit-event" },
        closest: () => ({ querySelector: selector => selector === "[data-template-status]" ? status
            : selector === "[data-material-template-select]" ? { value: "kitchen-template" } : null })
    };
    vm.runInContext(source.slice(source.indexOf("function cloneArrangementEquipment("), source.indexOf("async function saveArrangementChecklist(")), context);
    await context.addArrangementMaterialTemplate(button);
    assert.match(context.toast, /Mallen är oförändrad/);
    assert.equal(context.arrangements[0].equipment.items.length, 1);
    template.items[0].components.push("Extra del");
    assert.deepEqual(JSON.parse(JSON.stringify(context.arrangements[0].equipment.items[0].components)), ["Häll", "Brännare", "Ben"]);

    const changeStart = source.indexOf('arrangementsGrid.addEventListener("change", async event => {');
    vm.runInContext(source.slice(changeStart, source.indexOf('arrangementsGrid.addEventListener("submit",', changeStart)), context);
    let activeControl = {
        value: "trailer",
        matches: selector => selector === "[data-equipment-allocation-trailer]",
        dataset: { arrangementId: "kit-event", equipmentAllocationTrailer: "copied-kit", allocationIndex: "0" }
    };
    const change = () => changeHandler({ target: {
        closest: selector => selector === "[data-equipment-allocation-packed]"
            ? activeControl.dataset.equipmentAllocationPacked ? activeControl : null
            : selector === "[data-equipment-allocation-trailer], [data-equipment-allocation-quantity]"
                ? activeControl : null
    } });
    await change();
    const stored = JSON.parse(page.storage.get("gtscout_arrangemang"))[0];
    assert.equal(stored.equipment.material_format, 3);
    assert.deepEqual(stored.equipment.items[0].trailer_allocations, [{ trailer_id: "trailer", quantity: 2 }]);
    const write = backend.requests.filter(request => request.table === "arrangemang" && request.operation === "upsert").at(-1);
    assert.deepEqual(JSON.parse(JSON.stringify(write.rows.data.equipment.items[0].components)), ["Häll", "Brännare", "Ben"]);
    assert.deepEqual(JSON.parse(JSON.stringify(write.rows.data.equipment.items[0].trailer_allocations)), [{ trailer_id: "trailer", quantity: 2 }]);

    const writesBeforeOverAllocation = backend.requests.filter(request => request.table === "arrangemang" && request.operation === "upsert").length;
    activeControl = {
        value: "3",
        matches: selector => selector === "[data-equipment-allocation-quantity]",
        dataset: { arrangementId: "kit-event", equipmentAllocationQuantity: "copied-kit", allocationIndex: "0" }
    };
    await change();
    assert.match(context.toast, /får inte överstiga/);
    assert.equal(backend.requests.filter(request => request.table === "arrangemang" && request.operation === "upsert").length, writesBeforeOverAllocation);

    activeControl = {
        value: "1",
        matches: selector => selector === "[data-equipment-allocation-quantity]",
        dataset: { arrangementId: "kit-event", equipmentAllocationQuantity: "copied-kit", allocationIndex: "0" }
    };
    await change();
    const clickStart = source.indexOf('arrangementsGrid.addEventListener("click", async event => {');
    vm.runInContext(source.slice(clickStart, source.indexOf('arrangementsGrid.addEventListener("pointerdown"', clickStart)), context);
    const addAllocationButton = {
        dataset: { addEquipmentAllocation: "copied-kit", arrangementId: "kit-event" },
        disabled: false
    };
    await handlers.click({ target: { closest: selector => selector === "[data-add-equipment-allocation]" ? addAllocationButton : null } });
    activeControl = {
        value: "trailer-b",
        matches: selector => selector === "[data-equipment-allocation-trailer]",
        dataset: { arrangementId: "kit-event", equipmentAllocationTrailer: "copied-kit", allocationIndex: "1" }
    };
    await change();
    activeControl = {
        checked: true,
        disabled: false,
        dataset: { arrangementId: "kit-event", equipmentAllocationPacked: "copied-kit", trailerId: "trailer" }
    };
    await change();
    assert.equal(context.arrangements[0].equipment.material_format, 4);
    assert.equal(context.arrangements[0].equipment.items[0].trailer_allocations[0].packed, true);

    const reopened = createPage(createBackend(null), page.storage);
    reopened.load("arrangemang-sync.js");
    reopened.window.GTScoutArrangements.init({ onChange() {} });
    const restored = reopened.window.GTScoutArrangements.getAll()[0];
    assert.deepEqual(JSON.parse(JSON.stringify(restored.equipment.items[0].components)), ["Häll", "Brännare", "Ben"]);
    assert.deepEqual(JSON.parse(JSON.stringify(restored.equipment.items[0].trailer_allocations)), [
        { trailer_id: "trailer", quantity: 1, packed: true }, { trailer_id: "trailer-b", quantity: 1, packed: false }
    ]);
    const renderStart = source.indexOf("function renderTrailerPlan(");
    vm.runInContext(source.slice(renderStart, source.indexOf("function cloneArrangementEquipment(", renderStart)), context);
    const warning = context.renderTrailerPlan(restored, restored.equipment.items, true);
    assert.match(warning, /Lilla släpet<\/strong><span>8 kg känd last av 8 kg/);
    assert.match(warning, /Stora släpet<\/strong><span>8 kg känd last av 7 kg/);
    assert.match(warning, /Överskrider lastvikten med 1 kg/);
    assert.match(warning, /Packlista/);
    assert.match(warning, /Packlista · 1 av 1 rader packade/);
    assert.match(warning, /1 × Murrikka-set/);
    assert.match(warning, /Ingår:<\/small><ul><li>Häll<\/li><li>Brännare<\/li><li>Ben<\/li>/);
    const atCapacity = context.renderTrailerPlan(restored, [{ ...restored.equipment.items[0], unit_weight: 7.5 }], true);
    assert.match(atCapacity, /Överskrider lastvikten med 0,5 kg/);
    const missing = context.renderTrailerPlan(restored, [{ ...restored.equipment.items[0], unit_weight: null }], true);
    assert.match(missing, /Vikt eller antal saknas för 1 rad/);
    assert.doesNotMatch(missing, /Överskrider lastvikten/);
    context.arrangementTrailers = [];
    const deleted = context.renderTrailerPlan(restored, restored.equipment.items, true);
    assert.match(deleted, /Släp saknas i registret/);
    assert.match(deleted, /Tillåten lastvikt saknas/);
    assert.match(deleted, /8 kg känd last/);
    assert.doesNotMatch(deleted, /Överskrider lastvikten/);
    context.arrangementTrailers = [trailer, secondTrailer];

    vm.runInContext(printSource.slice(printSource.indexOf("    function escapeHtml"), printSource.indexOf("    function getOverviewDates")), context);
    const print = context.renderPlanningDocument(restored, [], [], [], [trailer, secondTrailer]);
    assert.match(print, /Lilla släpet · 8 kg känd last av 8 kg/);
    assert.match(print, /Stora släpet · 8 kg känd last av 7 kg/);
    assert.match(print, /1 × Murrikka-set/);
    assert.match(print, /Packade rader: 1 av 1/);
    assert.match(print, /\[x\] Packad/);
    assert.match(print, /\[ \] Ej packad/);
    assert.match(print, /<h3>Packlista per släp<\/h3>/);
    assert.match(print, /Ingår:<\/small><ul><li>Häll<\/li><li>Brännare<\/li><li>Ben<\/li>/);
    assert.match(print, /Stora släpet[^]*Överskrider lastvikten med 1 kg/);
    assert.match(print, /Överskrider lastvikten med 1 kg/);
    assert.doesNotMatch(print, /Extra del/);

    const writesBeforeInvalid = backend.requests.filter(request => request.table === "arrangemang" && request.operation === "upsert").length;
    activeControl = {
        value: "unknown",
        matches: selector => selector === "[data-equipment-allocation-trailer]",
        dataset: { arrangementId: "kit-event", equipmentAllocationTrailer: "copied-kit", allocationIndex: "1" }
    };
    await change();
    assert.match(context.toast, /Släpet finns inte/);
    assert.equal(backend.requests.filter(request => request.table === "arrangemang" && request.operation === "upsert").length, writesBeforeInvalid);
    assert.deepEqual(JSON.parse(JSON.stringify(context.arrangements[0].equipment.items[0].trailer_allocations)), [
        { trailer_id: "trailer", quantity: 1, packed: true }, { trailer_id: "trailer-b", quantity: 1, packed: false }
    ]);
    activeControl.value = "";
    await change();
    assert.equal(context.arrangements[0].equipment.items[0].trailer_allocations[1].trailer_id, "");
    assert.match(context.renderTrailerPlan(context.arrangements[0], context.arrangements[0].equipment.items, true), /Ej fördelat: 1 materialrad/);
});

test("agenda material text parses one trimmed item per line", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const start = source.indexOf("function parseAgendaMaterials(");
    const end = source.indexOf("function createAgendaMaterialsField(", start);
    const context = vm.createContext({});
    vm.runInContext(source.slice(start, end), context);
    assert.deepEqual(Array.from(context.parseAgendaMaterials(" Rep \n\n Stormkök\nRep  ")), ["Rep", "Stormkök"]);
});

test("new agenda points default to one hour after their start", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const start = source.indexOf("function getAgendaDefaultEndTime(");
    const end = source.indexOf("function parseAgendaMaterials(", start);
    const context = vm.createContext({});
    vm.runInContext(source.slice(start, end), context);
    assert.equal(context.getAgendaDefaultEndTime("09:15"), "10:15");
    assert.equal(context.getAgendaDefaultEndTime("23:30"), "");
    assert.equal(context.getAgendaDefaultEndTime(""), "");
    const startInput = { value: "09:15" };
    const endInput = { value: "" };
    context.updateAgendaEndTimeFromStart(startInput, endInput, "");
    assert.equal(endInput.value, "10:15");
    startInput.value = "10:00";
    context.updateAgendaEndTimeFromStart(startInput, endInput, "09:15");
    assert.equal(endInput.value, "11:00");
    endInput.value = "11:30";
    startInput.value = "10:30";
    context.updateAgendaEndTimeFromStart(startInput, endInput, "10:00");
    assert.equal(endInput.value, "11:30");
});

test("changing an arrangement start date preserves its day span", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const start = source.indexOf("function getArrangementDateSpan(");
    const end = source.indexOf("async function openArrangementEditor(", start);
    const context = vm.createContext({});
    vm.runInContext(source.slice(start, end), context);
    const duration = context.getArrangementDateSpan("2026-10-09", "2026-10-11");
    assert.equal(duration, 2);
    assert.equal(context.addDaysToArrangementDate("2026-10-10", duration), "2026-10-12");
    assert.equal(context.addDaysToArrangementDate("2026-10-09", 0), "2026-10-09");
});

test("new year-wheel event end date follows its start and preserves edited date spans", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arshjul.js"), "utf8");
    const start = source.indexOf("function dateKey(");
    const end = source.indexOf("function showEventInCurrentPeriod(", start);
    const context = vm.createContext({});
    vm.runInContext(source.slice(start, end), context);

    const newStart = { value: "2027-02-01", dataset: { previousValue: "2026-01-01" } };
    const newEnd = { value: "2026-01-01" };
    context.updateEventEndDateFromStart(newStart, newEnd, newStart.dataset.previousValue);
    assert.equal(newEnd.value, "2027-02-01");

    const intervalStart = { value: "2027-03-01", dataset: { previousValue: "2027-02-01" } };
    const intervalEnd = { value: "2027-05-31" };
    context.updateEventEndDateFromStart(intervalStart, intervalEnd, intervalStart.dataset.previousValue);
    assert.equal(intervalEnd.value, "2027-06-28");
});

test("copying year-wheel event dates advances one year and clamps leap days", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arshjul.js"), "utf8");
    const start = source.indexOf("function isDate(");
    const end = source.indexOf("function getEventDateSpan(", start);
    const context = vm.createContext({});
    vm.runInContext(source.slice(start, end), context);

    assert.equal(context.shiftDateToNextYear("2026-03-15"), "2027-03-15");
    assert.equal(context.shiftDateToNextYear("2024-02-29"), "2025-02-28");
    assert.equal(context.shiftDateToNextYear("2023-02-28"), "2024-02-28");
    assert.equal(context.shiftDateToNextYear("9999-12-31"), "");
    assert.equal(context.shiftDateToNextYear("invalid"), "");
    assert.equal(context.shiftDateToNextYear("2023-02-30"), "");

    const event = {
        id: "source",
        ring_id: "ring",
        title: "Läger",
        start_date: "2026-06-01",
        end_date: "2026-06-03",
        responsible: "Ledare",
        location: "Skogen",
        notes: "Ta med tält"
    };
    assert.equal(context.hasNextYearCopy(event, [event]), false);
    assert.equal(context.hasNextYearCopy(event, [
        event,
        { ...event, id: "copy", start_date: "2027-06-01", end_date: "2027-06-03" }
    ]), true);
    assert.equal(context.hasNextYearCopy(event, [
        event,
        { ...event, id: "copy", copied_from_id: event.id, title: "Ändrad kopia", start_date: "2027-06-02", end_date: "2027-06-04" }
    ]), true);
    assert.equal(context.hasNextYearCopy({ ...event, copied_from_id: "source" }, [event]), true);
});

test("year-wheel events use ring, light, dark, or custom colors", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arshjul.js"), "utf8");
    const start = source.indexOf("function adjustHexColor(");
    const end = source.indexOf("function renderRingList(", start);
    const context = vm.createContext({});
    vm.runInContext(source.slice(start, end), context);
    const ring = { color: "#41a62a" };

    assert.equal(context.getEventColor({ color_variant: "ring" }, ring), "#41a62a");
    assert.equal(context.getEventColor({ color_variant: "light" }, ring), "#7ec26e");
    assert.equal(context.getEventColor({ color_variant: "dark" }, ring), "#317e20");
    assert.equal(context.getEventColor({ color_variant: "custom", color: "#123456" }, ring), "#123456");
    assert.equal(context.getRingBackgroundColor(ring), "#e1f1dd");
    assert.equal(
        context.getRingBackgroundColor({ id: "__department_group__", color: "#00a8e1" }),
        context.getRingBackgroundColor({ color: "#00a8e1" })
    );
});

test("year-wheel event arcs are at least one week wide", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arshjul.js"), "utf8");
    const start = source.indexOf("function getEventArcFractions(");
    const end = source.indexOf("function renderWheelChart(", start);
    const context = vm.createContext({});
    vm.runInContext(source.slice(start, end), context);
    const days = 365;
    const width = arc => (arc.to - arc.from) * days;

    const singleDay = context.getEventArcFractions(100, 101, days);
    assert.ok(width(singleDay) >= 7 - 1e-9);
    assert.ok(Math.abs((singleDay.from + singleDay.to) / 2 - 100.5 / days) < 1e-12);

    const atYearStart = context.getEventArcFractions(0, 1, days);
    assert.ok(width(atYearStart) >= 7 - 1e-9);
    assert.equal(atYearStart.from, 0);

    const atYearEnd = context.getEventArcFractions(364, 365, days);
    assert.ok(width(atYearEnd) >= 7 - 1e-9);
    assert.equal(atYearEnd.to, 1);

    const longerEvent = context.getEventArcFractions(100, 107, days);
    assert.ok(Math.abs(width(longerEvent) - 7) < 1e-9);
});

test("overlapping year-wheel events use separate lanes and group overflow", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arshjul.js"), "utf8");
    const start = source.indexOf("function getEventLaneLayout(");
    const end = source.indexOf("function openEventOverflow(", start);
    const context = vm.createContext({});
    vm.runInContext(source.slice(start, end), context);
    const events = [
        { event: { id: "a", title: "A" }, from: 0, to: 7 },
        { event: { id: "b", title: "B" }, from: 0, to: 7 },
        { event: { id: "c", title: "C" }, from: 0, to: 7 },
        { event: { id: "d", title: "D" }, from: 1, to: 8 },
        { event: { id: "e", title: "E" }, from: 2, to: 9 },
        { event: { id: "f", title: "F" }, from: 12, to: 19 },
        { event: { id: "g", title: "G" }, from: 20, to: 27 },
        { event: { id: "h", title: "H" }, from: 20, to: 27 },
        { event: { id: "i", title: "I" }, from: 20, to: 27 },
        { event: { id: "j", title: "J" }, from: 20, to: 27 }
    ];

    const layout = context.getEventLaneLayout(events, 3);
    assert.equal(JSON.stringify(layout.lanes.map(lane => lane.map(item => item.event.id))), JSON.stringify([
        ["a", "f", "g"],
        ["b", "h"],
        ["c", "i"]
    ]));
    assert.equal(JSON.stringify(layout.overflowGroups.map(group => ({
        from: group.from,
        to: group.to,
        ids: group.events.map(event => event.id)
    }))), JSON.stringify([
        { from: 1, to: 9, ids: ["a", "b", "c", "d", "e"] },
        { from: 20, to: 27, ids: ["g", "h", "i", "j"] }
    ]));

    const sparseLayout = context.getEventLaneLayout([
        { event: { id: "overlap-a", title: "A" }, from: 0, to: 7 },
        { event: { id: "overlap-b", title: "B" }, from: 0, to: 7 },
        { event: { id: "solo", title: "Solo" }, from: 10, to: 17 }
    ], 3);
    const bands = sparseLayout.lanes.flat().map(item => ({
        id: item.event.id,
        laneIndex: item.laneIndex,
        laneCount: item.laneCount
    }));
    assert.deepEqual(JSON.parse(JSON.stringify(bands)), [
        { id: "overlap-a", laneIndex: 0, laneCount: 2 },
        { id: "solo", laneIndex: 0, laneCount: 1 },
        { id: "overlap-b", laneIndex: 1, laneCount: 2 }
    ]);
});

test("year-wheel root rings can summarize child rings or show them separately", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arshjul.js"), "utf8");
    const start = source.indexOf("function getDisplayedRings(");
    const end = source.indexOf("function renderRingList(", start);
    const context = vm.createContext({});

    {
        const source = fs.readFileSync(path.join(__dirname, "..", "js", "arshjul.js"), "utf8");
        const start = source.indexOf("function syncArrangementEvents(");
        const end = source.indexOf("function getDisplayedRings(", start);
        const context = vm.createContext({ crypto: globalThis.crypto, window: {} });
        vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "arshjul-recurrence.js"), "utf8"), context);
        vm.runInContext(source.slice(source.indexOf("    const VIEW_STORAGE_KEY"), source.indexOf("    function readViewPreferences(")), context);
        vm.runInContext(source.slice(start, end), context);
        const wheel = {
            id: "wheel",
            rings: [{ id: "arrangements", name: "Arrangemang" }],
            events: []
        };
        const arrangement = {
            id: "event-1",
            title: "Hajk",
            start_date: "2026-05-01",
            end_date: "2026-05-03",
            location: "Skogen",
            notes: "Ta med tält",
            responsibilities: [{ person: "Ada", role: "Hajkledare" }]
        };
        const inserted = context.syncArrangementEvents(wheel, [arrangement]);
        assert.equal(inserted.events.length, 1);
        assert.equal(inserted.events[0].ring_id, "arrangements");
        assert.equal(inserted.events[0].source_arrangement_id, "event-1");
        assert.equal(inserted.events[0].responsible, "Ada (Hajkledare)");
        assert.equal(inserted.events[0].location, "Skogen");
        assert.equal(inserted.events[0].notes, "Ta med tält");
        assert.deepEqual(JSON.parse(JSON.stringify(inserted.events[0].source_arrangement_fields)), {
            responsible: true,
            location: true,
            notes: true
        });
        assert.equal(context.syncArrangementEvents(inserted, [arrangement]), null);

        const updated = context.syncArrangementEvents(inserted, [{
            ...arrangement,
            title: "Vårhajk",
            start_date: "2026-05-02",
            end_date: "2026-05-04",
            location: "",
            notes: "",
            responsibilities: []
        }]);
        assert.equal(updated.events.length, 1);
        assert.equal(updated.events[0].title, "Vårhajk");
        assert.equal(updated.events[0].start_date, "2026-05-02");
        assert.equal(updated.events[0].responsible, "");
        assert.equal(updated.events[0].location, "");
        assert.equal(updated.events[0].notes, "");
        assert.deepEqual(JSON.parse(JSON.stringify(updated.events[0].source_arrangement_fields)), {
            responsible: false,
            location: false,
            notes: false
        });
    }
    vm.runInContext(source.slice(start, end), context);
    const wheel = { rings: [
        { id: "department-root", name: "Avdelning", color: "#123456", children_display: "grouped" },
        { id: "scout-1", name: "Spårare", color: "#41a62a", parent_id: "department-root" },
        { id: "board", name: "Styrelse", color: "#398a86" },
        { id: "scout-2", name: "Upptäckare", color: "#00a8e1", parent_id: "department-root" },
        { id: "scout-leaders", name: "Ledare", color: "#455a64", parent_id: "department-root" }
    ] };

    const allShown = context.getDisplayedRings(wheel, new Set(wheel.rings.map(ring => ring.id)));
    assert.deepEqual(
        JSON.parse(JSON.stringify(allShown.map(ring => ({
            id: ring.id,
            name: ring.name,
            sourceIds: ring.sourceRings?.map(sourceRing => sourceRing.id) || null
        })))),
        [
            { id: "department-root", name: "Avdelning", sourceIds: ["department-root", "scout-1", "scout-2", "scout-leaders"] },
            { id: "board", name: "Styrelse", sourceIds: null }
        ]
    );

    const oneDepartment = context.getDisplayedRings(wheel, new Set(["scout-2"]));
    assert.equal(oneDepartment.length, 1);
    assert.equal(oneDepartment[0].name, "Avdelning");
    assert.deepEqual(JSON.parse(JSON.stringify(oneDepartment[0].sourceRings.map(ring => ring.id))), ["scout-2"]);

    const individualWheel = {
        ...wheel,
        rings: wheel.rings.map(ring => ring.id === "department-root" ? { ...ring, children_display: "individual" } : ring)
    };
    const individualDepartments = context.getDisplayedRings(individualWheel, new Set(wheel.rings.map(ring => ring.id)));
    assert.equal(
        JSON.stringify(individualDepartments.map(ring => ring.id)),
        JSON.stringify(["department-root", "scout-1", "scout-2", "scout-leaders", "board"])
    );
});

test("year-wheel ring configuration shows only existing rings", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arshjul.js"), "utf8");
    const start = source.indexOf("function ringOptionsMarkup(");
    const end = source.indexOf("function openRingForm(", start);
    const context = vm.createContext({
        ringGroupOpen: true,
        escapeHtml: value => String(value),
    });
    vm.runInContext(source.slice(source.indexOf("function normalizeText("), source.indexOf("function normalizeWheel(")), context);
    vm.runInContext(source.slice(start, end), context);

    const scoutRing = { id: "scout", name: "Spårare", color: "#41a62a", color_variant: "standard" };
    const customRing = { id: "custom", name: "Styrelse extra", color: "#123456", color_variant: "custom" };
    const events = [{ id: "event-1", ring_id: "scout" }];
    const markup = context.ringOptionsMarkup([scoutRing, customRing], events);
    assert.match(markup, /data-ring-id="scout"/);
    assert.match(markup, /data-ring-id="custom"/);
    assert.doesNotMatch(markup, /ring_ids|ring_names|Terminer/);
    assert.match(markup, /<small>1 händelse<\/small>/);
    const multipleEventsMarkup = context.ringOptionsMarkup(
        [scoutRing, customRing], [...events, { id: "event-2", ring_id: "scout" }]
    );
    assert.match(multipleEventsMarkup, /<small>2 händelser<\/small>/);
    assert.equal(context.getRingEventCount(events, "scout"), 1);
    assert.equal(context.getRingEventCount(events, "custom"), 0);
});

test("year-wheel events are grouped chronologically by their start month", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arshjul.js"), "utf8");
    const start = source.indexOf("function groupEventsByMonth(");
    const end = source.indexOf("function renderEventList(", start);
    const context = vm.createContext({});
    vm.runInContext(source.slice(start, end), context);
    const groups = context.groupEventsByMonth([
        { id: "march-b", title: "B", start_date: "2027-03-12" },
        { id: "february", title: "C", start_date: "2027-02-20" },
        { id: "march-a", title: "A", start_date: "2027-03-01" }
    ]);

    assert.equal(JSON.stringify([...groups].map(([month, events]) => [month, events.map(event => event.id)])),
        JSON.stringify([["2027-02", ["february"]], ["2027-03", ["march-a", "march-b"]]]));
});

test("year-wheel month toggle collapses any open months and expands all collapsed months", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arshjul.js"), "utf8");
    const start = source.indexOf("function toggleEventMonths(");
    const end = source.indexOf("function updateEventMonthToggle(", start);
    const context = vm.createContext({});
    vm.runInContext(source.slice(start, end), context);
    const collapsedMonths = new Set(["2027-03"]);
    const groups = [
        { open: true, dataset: { eventMonth: "2027-02" } },
        { open: false, dataset: { eventMonth: "2027-03" } },
        { open: true, dataset: { eventMonth: "2027-04" } }
    ];

    assert.equal(context.toggleEventMonths(groups, collapsedMonths), true);
    assert.deepEqual(groups.map(group => group.open), [false, false, false]);
    assert.deepEqual([...collapsedMonths], ["2027-03", "2027-02", "2027-04"]);

    assert.equal(context.toggleEventMonths(groups, collapsedMonths), false);
    assert.deepEqual(groups.map(group => group.open), [true, true, true]);
    assert.equal(collapsedMonths.size, 0);
});

test("arrangement participant totals include officials as leaders and only selected departments", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const start = source.indexOf("function getParticipantTotals(");
    const end = source.indexOf("function renderParticipantTable(", start);
    const context = vm.createContext({});
    vm.runInContext(source.slice(start, end), context);
    const participants = { departments: {
        "Spårare": { scouts: 18, leaders: 4 },
        "Upptäckare": { scouts: 12, leaders: 3 },
        "Ledare": { scouts: 99, leaders: 6 },
        "Rover": { scouts: 10, leaders: 1 }
    }, officials: 2 };
    const selected = ["Spårare", "Upptäckare", "Ledare"];
    assert.deepEqual(JSON.parse(JSON.stringify(context.getParticipantTotals(selected, participants))),
        { scouts: 30, leaders: 15, parents: 0, total: 45, complete: true, hasCounts: true });
    assert.equal(context.getParticipantSummary(selected, participants), "45 deltagare · 30 scouter · 15 ledare");
    assert.equal(context.getParticipantSummary(selected, participants, true), "45 deltagare");
    assert.equal(context.getParticipantSummary(["Ledare"], participants), "8 deltagare · 0 scouter · 8 ledare");
    participants.departments["Spårare"].scouts = null;
    assert.equal(context.getParticipantSummary(selected, participants), "27 deltagare · 12 scouter · 15 ledare · Preliminärt");
    assert.equal(context.getParticipantSummary(selected, participants, true), "27 deltagare · Preliminärt");
    assert.equal(context.getParticipantSummary(selected, undefined), "Antal ej angivet");
    assert.equal(context.getParticipantSummary(selected, undefined, true), "Antal ej angivet");
    assert.equal(context.getParticipantSummary(["Ledare"], { departments: { "Ledare": { leaders: 0 } }, officials: 0 }),
        "0 deltagare · 0 scouter · 0 ledare");
    participants.departments["Spårare"].scouts = 18;
    participants.departments["Spårare"].parents = 5;
    assert.equal(context.getParticipantSummary(selected, participants), "50 deltagare · 30 scouter · 15 ledare · 5 föräldrar");
    assert.equal(context.getParticipantSummary(selected, participants, true), "50 deltagare");
    participants.departments["Spårare"].parents = null;
    assert.equal(context.getParticipantSummary(selected, participants), "45 deltagare · 30 scouter · 15 ledare · Preliminärt");
});

test("arrangement participant section hides unknown counts only in read mode", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const start = source.indexOf("function getParticipantTotals(");
    const end = source.indexOf("function closeMealRecipeDialog(", start);
    const context = vm.createContext({
        escapeArrangementHtml: value => String(value ?? ""),
        expandedParticipantOverviewIds: new Set(),
        isSharedArrangementView: false,
        window: {}
    });
    loadParticipantHelpers(context);
    vm.runInContext(source.slice(start, end), context);
    const item = { id: "participants-test", title: "Test", departments: ["Spårare"] };
    assert.equal(context.renderArrangementParticipants(item, false), "");
    const editable = context.renderArrangementParticipants(item, true);
    assert.match(editable, /class="arrangement-participant-cell-edit"[^>]*data-edit-participants/);
    assert.ok(editable.indexOf("</summary>") < editable.indexOf("class=\"arrangement-participant-cell-edit\""));
    assert.doesNotMatch(editable, /arrangement-participants-edit/);
    item.participants = { departments: { "Spårare": { scouts: null, leaders: null } }, officials: null };
    assert.equal(context.renderArrangementParticipants(item, false), "");
    assert.match(context.renderArrangementParticipants(item, true), /class="arrangement-participant-cell-edit"/);
    item.participants.departments["Spårare"].scouts = 0;
    assert.match(context.renderArrangementParticipants(item, false), /arrangement-participants-overview/);
    item.participants.departments["Spårare"].scouts = null;
    item.participants.officials = 2;
    assert.match(context.renderArrangementParticipants(item, false), /arrangement-participants-overview/);
    item.participants.officials = null;
    item.participants.departments["Spårare"].parents = 3;
    assert.match(context.renderArrangementParticipants(item, false), /3 föräldrar/);
    assert.match(context.renderParticipantTable(item.departments, item.participants, true), /aria-label="Föräldrar, Spårare"/);
    const inheritedTable = context.renderParticipantTable(item.departments, null, true, { departments: { "Spårare": { scouts: 18, leaders: 3, parents: 0 } }, officials: 2 });
    assert.match(inheritedTable, /data-participant-field="officials" value="" placeholder="2"/);
    assert.match(inheritedTable, /data-participant-field="parents" value="" placeholder="0"/);
});

test("arrangement overview hides unknown participant totals when locked", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const helpers = source.slice(source.indexOf("function getParticipantTotals("), source.indexOf("function renderParticipantTable("));
    const start = source.indexOf("        const participantTags =");
    const end = source.indexOf("        const participantsHtml =", start);
    let editable = false;
    const item = { departments: ["Spårare"] };
    const context = vm.createContext({
        item, departments: ["Spårare"], escapeArrangementHtml: value => String(value ?? ""),
        isArrangementDetailEditable: () => editable, renderArrangementSchedule: () => "",
        isSharedArrangementView: false,
        window: { GTScoutArrangementAttendance: { canRead: () => false } }
    });
    vm.runInContext(helpers, context);
    const render = () => vm.runInContext(`{${source.slice(start, end)} participantSummary;}`, context);
    assert.equal(render(), "");
    editable = true;
    assert.match(render(), /Antal ej angivet/);
    editable = false;
    item.participants = { departments: { "Spårare": { scouts: 0, leaders: 0, parents: 0 } }, officials: 0 };
    assert.match(render(), /Planerat antal: 0 deltagare/);
    item.participants.departments["Spårare"].scouts = 18;
    assert.match(render(), /Planerat antal: 18 deltagare/);
    assert.doesNotMatch(render(), /scouter|ledare|föräldrar|ej angivet/);
    context.window.GTScoutArrangementAttendance = {
        canRead: () => true,
        get: () => ({ attendees: [] }),
        isLoading: () => false,
        getError: () => ""
    };
    context.getAgendaAttendanceData = () => ({
        attendees: [
            { status: "registered", scope: "arrangement" },
            { status: "registered" },
            { status: "planned" },
            { status: "declined" },
            { status: "registered", scope: "agenda" }
        ]
    });
    assert.match(render(), /Planerat antal: 18 deltagare · 2 anmälda/);
    item.participants = undefined;
    assert.match(render(), /2 anmälda/);
    assert.doesNotMatch(render(), /Antal ej angivet|Planerat antal/);
    context.window.GTScoutArrangementAttendance.isLoading = () => true;
    assert.doesNotMatch(render(), /2 anmälda/);
});

test("arrangement meals link each recipe to the combined participant count", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const totals = source.slice(source.indexOf("function getParticipantTotals("), source.indexOf("function getParticipantSummary("));
    const recipeNames = source.slice(source.indexOf("function getMealRecipeName("), source.indexOf("function renderMealRecipeAliasFields("));
    const render = source.slice(source.indexOf("function getArrangementMealServingInfo("), source.indexOf("function showReadonlyAgendaEntryDetail("));
    const attendanceHelpers = source.slice(source.indexOf("function getEffectiveAgendaAttendees("), source.indexOf("function renderArrangementAttendance("));
    const attendanceData = {
        attendees: [
            { id: "registered-all", status: "registered" },
            { id: "registered-other-day", status: "registered", attendance_dates: ["2026-10-10"] },
            { id: "planned", status: "planned" },
            { id: "registered-meal", status: "registered", scope: "agenda", agenda_id: "meal" },
            { id: "registered-other-meal", status: "registered", scope: "agenda", agenda_id: "other-meal" }
        ],
        agenda_overrides: {}
    };
    let attendanceReadable = false;
    let attendanceLoading = false;
    const context = vm.createContext({
        URLSearchParams, isSharedArrangementView: false,
        window: {
            location: { search: "" },
            GTScoutArrangementAttendance: {
                canRead: () => attendanceReadable,
                get: () => attendanceData,
                isLoading: () => attendanceLoading,
                getError: () => ""
            }
        },
        recipes: [{ id: "soup&bread", namn: "Soup" }, { id: "bread", namn: "Bread" }],
        collapsedArrangementMeals: new Set(), getMealRecipeIds: entry => entry.recipe_ids || [],
        formatArrangementDate: date => date, escapeArrangementHtml: value => String(value ?? ""),
        getAgendaAttendanceData: () => attendanceData,
        isAttendingOnDate: (person, date) => !Array.isArray(person.attendance_dates) || person.attendance_dates.includes(date)
    });
    loadParticipantHelpers(context);
    vm.runInContext(attendanceHelpers, context);
    vm.runInContext(totals + recipeNames + render, context);
    const item = { id: "meal-test", departments: ["Spårare", "Ledare"], participants: { departments: {
        "Spårare": { scouts: 41, leaders: 4, parents: 10 }, "Ledare": { leaders: 4 }
    }, officials: 2 }, agenda: [{ id: "meal", kind: "meal", date: "2026-10-09", title: "Lunch", meal_type: "Lunch", recipe_ids: ["soup&bread", "bread"], recipe_aliases: { "soup&bread": "Kapten Carbonara" } }] };
    const url = new URL(context.getArrangementRecipeUrl(item, "soup&bread"), "https://example.test/");
    assert.equal(url.searchParams.get("recipe"), "soup&bread");
    assert.equal(url.searchParams.get("servings"), "61");
    const html = context.renderArrangementMealSummary(item);
    assert.match(html, /Kapten Carbonara/);
    assert.match(html, />Bread</);
    assert.match(context.renderScheduleEntry(item.agenda[0], null, item.id), /Lunch \(Kapten Carbonara, Bread\)/);
    assert.doesNotMatch(html, /class="arrangement-meal-recipe-link"[^>]*target=/);
    assert.match(html, /shopping=meal-test&servings=61/);
    context.window.location.search = "?share=token%26value";
    item.participants.departments["Spårare"].leaders = null;
    const shoppingUrl = new URL(context.getArrangementShoppingUrl(item), "https://example.test/");
    assert.equal(shoppingUrl.searchParams.get("share"), "token&value");
    assert.equal(shoppingUrl.searchParams.get("preliminary"), "1");
    context.window.location.search = "";
    assert.match(html, /recipe=soup%26bread&servings=61/);
    assert.match(html, /recipe=bread&servings=61/);
    assert.match(context.renderArrangementMealSummary(item, true), /data-edit-agenda="meal"/);
    item.participants = undefined;
    assert.equal(new URL(context.getArrangementRecipeUrl(item, "bread"), "https://example.test/").searchParams.has("servings"), false);
    attendanceReadable = true;
    const fallbackUrl = new URL(context.getArrangementRecipeUrl(item, "bread", item.agenda[0]), "https://example.test/");
    assert.equal(fallbackUrl.searchParams.get("servings"), "2");
    const fallbackHtml = context.renderArrangementMealSummary(item);
    assert.match(fallbackHtml, /2 anmälda/);
    assert.match(fallbackHtml, /för 2 anmälda/);
    assert.doesNotMatch(fallbackHtml, /receptets grundantal/);
    const shoppingFallbackUrl = new URL(context.getArrangementShoppingUrl(item), "https://example.test/");
    assert.equal(shoppingFallbackUrl.searchParams.get("servings"), "2");
    attendanceLoading = true;
    assert.equal(new URL(context.getArrangementRecipeUrl(item, "bread", item.agenda[0]), "https://example.test/").searchParams.has("servings"), false);
    assert.equal(new URL(context.getArrangementShoppingUrl(item), "https://example.test/").searchParams.has("servings"), false);
    item.agenda[0].recipe_ids = [];
    assert.doesNotMatch(context.renderArrangementMealSummary(item), /class="arrangement-meal-recipe-link"/);
});

test("recipe links initialize valid serving counts for only the requested recipe", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "kokbok.js"), "utf8");
    const setup = source.slice(source.indexOf("const recipeUrlParams ="), source.indexOf("const RECIPE_MEAL_TYPES ="));
    const target = source.slice(source.indexOf("function getRecipeTargetServings("), source.indexOf("function openSharedRecipeFromUrl("));
    for (const [search, expected] of [
        ["?recipe=soup&servings=61", 61], ["?recipe=soup&servings=2", 2],
        ["?recipe=soup", 4], ["?recipe=soup&servings=0", 0],
        ["?recipe=soup&servings=-2", 4], ["?recipe=soup&servings=1.5", 4],
        ["?recipe=soup&servings=invalid", 4], ["?servings=61", 4]
    ]) {
        const context = vm.createContext({ window: { location: { search } }, URLSearchParams });
        vm.runInContext(setup + target, context);
        assert.equal(context.getRecipeTargetServings({ id: "soup", portioner: 4 }), expected);
        assert.equal(context.getRecipeTargetServings({ id: "other", portioner: 10 }), 10);
        vm.runInContext("recipeServingSelections.set('soup', 12)", context);
        assert.equal(context.getRecipeTargetServings({ id: "soup", portioner: 4 }), 12);
    }
});

test("embedded recipe view shows only the selected recipe and forwards Escape", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "kokbok.js"), "utf8");
    const setup = source.slice(source.indexOf("const recipeUrlParams ="), source.indexOf("const RECIPE_MEAL_TYPES ="));
    const filter = source.slice(source.indexOf("function visibleRecipes("), source.indexOf("function parseAmount("));
    let keydown;
    let bodyClass;
    let message;
    const context = vm.createContext({
        URLSearchParams, window: { location: { search: "?recipe=soup&servings=61&embedded=1" }, parent: { postMessage: value => { message = value; } } },
        document: { body: { classList: { add: value => { bodyClass = value; } } }, addEventListener: (event, callback) => { keydown = callback; } },
        recipes: [{ id: "soup", namn: "Soup", kategori: "Lunch", ingredienser: [] }, { id: "bread", namn: "Bread", kategori: "Lunch", ingredienser: [] }],
        recipeSearch: { value: "" }, recipeCategoryFilter: { value: "Alla" }, recipeDifficultyFilter: { value: "Alla" },
        getRecipeMealType: recipe => recipe.kategori
    });
    vm.runInContext(setup + filter, context);
    assert.equal(bodyClass, "recipe-embedded-view");
    assert.equal(context.visibleRecipes().length, 1);
    assert.equal(context.visibleRecipes()[0].id, "soup");
    keydown({ key: "Enter" });
    assert.equal(message, undefined);
    keydown({ key: "Escape" });
    assert.equal(message.type, "gtscout-close-recipe");
});

test("recipe ingredients scale to arrangement counts including groups smaller than four", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "kokbok.js"), "utf8");
    const start = source.indexOf("function parseAmount(");
    const end = source.indexOf("function renderIngredientEditor(", start);
    const context = vm.createContext({ RECIPE_SCALE_OPTIONS: [4, 10, 25, 50, 100] });
    vm.runInContext(source.slice(start, end), context);
    const ingredient = { mangder: { "4": "400 g", "10": "1000 g", "25": "2500 g", "50": "5000 g", "100": "10000 g" } };
    assert.equal(context.scaleIngredientAmount(ingredient, {}, 61), "6,1 kg");
    assert.equal(context.scaleIngredientAmount(ingredient, {}, 2), "200 g");
    assert.equal(context.scaleIngredientAmount({ mangder: { "4": "1 st", "10": "10 st" } }, {}, 2), "0,5 st");
});

test("kitchen recipe packets scale repeated recipes to each meal's participant count", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "kokbok.js"), "utf8");
    const start = source.indexOf("function parseAmount(");
    const allergyStart = source.indexOf("function getMealAllergyState(", start);
    const end = source.indexOf("function renderIngredientEditor(", start);
    const elements = {
        kitchenStatus: { textContent: "" },
        kitchenRecipePages: { innerHTML: "", replaceChildren() { this.innerHTML = ""; } },
        printKitchenBtn: { disabled: true }
    };
    const recipe = {
        id: "porridge", namn: "Havregröt", portioner: 4,
        ingredienser_skalningar: [{ namn: "Havregryn", mangder: { "4": "400 g", "10": "1000 g", "25": "2500 g", "50": "5000 g", "100": "10000 g" } }],
        instruktioner: "Koka upp vatten.\nRör ner grynen."
    };
    const context = vm.createContext({
        RECIPE_SCALE_OPTIONS: [4, 10, 25, 50, 100],
        isKitchenPacketView: true,
        isKitchenPrintPreview: false,
        recipes: [recipe],
        shoppingArrangement: {
            title: "Hösthajk",
            departments: ["Spårare"],
            participants: { departments: { "Spårare": { scouts: 8, leaders: 0, parents: 0 } }, officials: 0 },
            agenda: [
                { kind: "meal", date: "2026-10-10", time: "08:00", title: "Frukost", recipe_ids: ["porridge", "porridge"] },
                { kind: "meal", date: "2026-10-10", time: "18:00", title: "Kvällsmål", recipe_ids: ["porridge"], participants_override: { departments: { "Spårare": { scouts: 2, leaders: 0, parents: 0 } }, officials: 0 } }
            ]
        },
        window: {
            GTScoutCookbook: { getSyncState: () => ({ loading: false, error: false }) },
            GTScoutArrangementAttendance: {
                canRead: () => true,
                isLoading: () => false,
                getError: () => "",
                getEffectiveAttendees: () => []
            }
        },
        document: { getElementById(id) { return elements[id]; } }
    });
    loadParticipantHelpers(context);
    context.escapeRecipeHtml = value => String(value ?? "");
    vm.runInContext(`${source.slice(start, allergyStart)}\n${source.slice(allergyStart, end)}`, context);
    context.renderKitchenPacket();
    const html = elements.kitchenRecipePages.innerHTML;
    assert.match(html, /Frukost/);
    assert.match(html, /8 portioner/);
    assert.match(html, /800 g Havregryn/);
    assert.match(html, /Kvällsmål/);
    assert.match(html, /2 portioner/);
    assert.match(html, /200 g Havregryn/);
    assert.equal((html.match(/Havregröt/g) || []).length, 2);
    assert.match(html, /Koka upp vatten\.<br>Rör ner grynen\./);
});

test("arrangement shopping lists sum repeated meals and compatible units without duplicating recipe selections", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "kokbok.js"), "utf8");
    const start = source.indexOf("function parseAmount(");
    const end = source.indexOf("function renderIngredientEditor(", start);
    const context = vm.createContext({ RECIPE_SCALE_OPTIONS: [4, 10, 25, 50, 100] });
    loadParticipantHelpers(context);
    vm.runInContext(source.slice(start, end), context);
    const catalog = [
        { id: "rice", namn: "Rice", portioner: 4, ingredienser_skalningar: [
            { namn: "Ris", mangder: { "4": "400 g" } }, { namn: "Vatten", mangder: { "4": "1 l" } }
        ] },
        { id: "other", namn: "Other", portioner: 4, ingredienser_skalningar: [
            { namn: "ris", mangder: { "4": "0,2 kg" } }, { namn: "Vatten", mangder: { "4": "5 dl" } }
        ] }
    ];
    const arrangement = { agenda: [
        { kind: "meal", recipe_ids: ["rice", "rice"] }, { kind: "meal", recipe_ids: ["rice", "other"] },
        { kind: "activity", recipe_ids: ["rice"] }
    ] };
    const list = context.buildArrangementShoppingList(arrangement, catalog, 8);
    assert.equal(list.mealCount, 2);
    assert.deepEqual(JSON.parse(JSON.stringify(list.ingredients)), [
        { name: "Ris", amount: "2 kg", contributions: ["800 g", "1,2 kg"] },
        { name: "Vatten", amount: "5 l", contributions: ["2 l", "3 l"] }
    ]);
    assert.equal(list.warnings.length, 0);
    const base = context.buildArrangementShoppingList({ agenda: [{ kind: "meal", source_type: "recipe", source_id: "rice" }] }, catalog, 0);
    assert.equal(base.ingredients[0].amount, "400 g");
    const incomplete = context.buildArrangementShoppingList({ agenda: [
        { kind: "meal", title: "Manual" }, { kind: "meal", recipe_ids: ["missing"] },
        { kind: "meal", recipe_ids: ["salt"] }
    ] }, [{ id: "salt", namn: "Salt", ingredienser: ["Salt efter smak"], portioner: 4 }], 8);
    assert.equal(incomplete.warnings.length, 3);
    assert.equal(incomplete.ingredients[0].amount, "Mängd ej angiven");
    assert.deepEqual(JSON.parse(JSON.stringify(incomplete.ingredients[0].contributions)), [null, null, "Mängd ej angiven"]);
    const incompatible = context.buildArrangementShoppingList({ agenda: [{ kind: "meal", recipe_ids: ["mixed"] }] }, [{
        id: "mixed", namn: "Mixed", portioner: 4, ingredienser_skalningar: [
            { namn: "Olja", mangder: { "4": "1 l" } }, { namn: "Olja", mangder: { "4": "1 kg" } }
        ]
    }], 4);
    assert.equal(incompatible.ingredients.length, 2);
    assert.deepEqual(JSON.parse(JSON.stringify(incompatible.ingredients.map(row => row.amount))), ["1 l", "1 kg"]);
    context.checkedShoppingItems = new Set();
    context.escapeRecipeHtml = value => String(value ?? "");
    assert.doesNotMatch(context.renderShoppingIngredientGrid(list, false), /shopping-meal-cell/);
    assert.match(context.renderShoppingIngredientGrid(list, true), /800 g/);
    assert.match(context.renderShoppingIngredientGrid(list, true), /1,2 kg/);
    const chronological = context.buildArrangementShoppingList({ agenda: [
        { kind: "meal", date: "2026-10-10", time: "12:00", meal_type: "Lunch", recipe_ids: ["rice"] },
        { kind: "meal", date: "2026-10-09", time: "18:00", meal_type: "Middag", recipe_ids: ["other"] }
    ] }, catalog, 8);
    assert.deepEqual(JSON.parse(JSON.stringify(chronological.meals.map(meal => meal.date))), ["2026-10-09", "2026-10-10"]);
    assert.deepEqual(JSON.parse(JSON.stringify(chronological.ingredients[0].contributions)), ["0,4 kg", "0,8 kg"]);
    const headers = context.renderShoppingIngredientGrid(chronological, true);
    assert.match(headers, />fredag</);
    assert.match(headers, />lördag</);
    assert.doesNotMatch(headers, /2026|18:00|12:00/);
    const varying = { departments: ["Spårare"], participants: { departments: { "Spårare": { scouts: 8, leaders: 0, parents: 0 } }, officials: 0 },
        participant_days: { "2026-10-10": { departments: { "Spårare": { scouts: 4 } } } }, agenda: [
            { kind: "meal", date: "2026-10-09", recipe_ids: ["rice"] },
            { kind: "meal", date: "2026-10-10", recipe_ids: ["rice"], participants_override: { departments: { "Spårare": { scouts: 2 } } } },
            { kind: "meal", date: "2026-10-10", recipe_ids: ["rice"] }
        ] };
    const variedList = context.buildArrangementShoppingList(varying, catalog, 8);
    assert.deepEqual(JSON.parse(JSON.stringify(variedList.meals.map(meal => meal.servings))), [8, 2, 4]);
    assert.equal(variedList.ingredients[0].amount, "1,4 kg");
    varying.agenda[1].participants_override.departments["Spårare"].scouts = 0;
    const zeroMeal = context.buildArrangementShoppingList(varying, catalog, 8);
    assert.equal(zeroMeal.meals[1].servings, 0);
    assert.equal(zeroMeal.ingredients[0].contributions[1], null);
    assert.equal(context.buildArrangementShoppingList(varying, catalog, 8, true).ingredients[0].amount, "2,4 kg");
});

test("participant overrides inherit by field from arrangement to day to meal and preserve zero", async () => {
    const page = createPage(createBackend(null));
    page.load("arrangemang-sync.js");
    const item = { id: "inheritance", title: "Inheritance", start_date: "2026-10-09", end_date: "2026-10-10", departments: ["Spårare"],
        participants: { departments: { "Spårare": { scouts: 41, leaders: 10, parents: 10 } }, officials: 0 },
        participant_days: { "2026-10-10": { departments: { "Spårare": { scouts: 25 } } }, "2026-11-01": { officials: 10 } },
        agenda: [{ id: "meal", kind: "meal", title: "Breakfast", date: "2026-10-10", participants_override: { departments: { "Spårare": { scouts: 20, parents: 0 } } } }]
    };
    await page.window.GTScoutArrangements.save(item);
    const saved = page.window.GTScoutArrangements.getAll()[0];
    const resolve = page.window.GTScoutParticipants.resolve;
    assert.equal(resolve(saved, "2026-10-09").totals.total, 61);
    assert.equal(resolve(saved, "2026-10-10").totals.total, 45);
    assert.equal(resolve(saved, "2026-10-10", saved.agenda[0]).totals.total, 30);
    assert.equal(resolve(saved, "2026-10-10", saved.agenda[0]).source, "meal");
    assert.equal(resolve(saved, "2026-10-10").source, "day");
    assert.equal(saved.participant_days["2026-11-01"], undefined);
    saved.participant_days["2026-10-10"].departments["Spårare"].scouts = 99;
    saved.agenda[0].participants_override.departments["Spårare"].parents = 99;
    assert.equal(resolve(page.window.GTScoutArrangements.getAll()[0], "2026-10-10").totals.total, 45);
    assert.equal(resolve(page.window.GTScoutArrangements.getAll()[0], "2026-10-10", page.window.GTScoutArrangements.getAll()[0].agenda[0]).totals.total, 30);
    assert.equal(page.window.GTScoutParticipants.normalizeOverride({ officials: "", departments: { "Spårare": { scouts: -1 } } }, ["Spårare"]), null);
    const reopened = createPage(createBackend(null), page.storage);
    reopened.load("arrangemang-sync.js");
    reopened.window.GTScoutArrangements.init({ onChange() {} });
    assert.equal(resolve(reopened.window.GTScoutArrangements.getAll()[0], "2026-10-10").totals.total, 45);
});

for (const signedIn of [false, true]) {
    test(`all agenda kinds retain participant overrides ${signedIn ? "in database writes" : "locally"} and after reload`, async () => {
        const backend = createBackend(signedIn ? leaderSession : null);
        const page = createPage(backend);
        await page.auth.init();
        await page.runTimers();
        page.load("arrangemang-sync.js");
        const item = {
            id: "agenda-counts", title: "Läger", start_date: "2026-10-10",
            departments: ["Spårare", "Rover"],
            participants: { departments: { "Spårare": { scouts: 12, leaders: 2, parents: 0 }, Rover: { scouts: 5, leaders: 1, parents: 0 } }, officials: 1 },
            participant_days: { "2026-10-10": { departments: { "Spårare": { scouts: 8 } } } },
            agenda: ["activity", "program", "campfire", "meal"].map((kind, index) => ({
                id: kind, kind, date: "2026-10-10", title: kind,
                shared: false, departments: ["Spårare"],
                participants_override: { departments: { "Spårare": { scouts: index === 0 ? 0 : 3 } } }
            }))
        };
        await page.window.GTScoutArrangements.save(item);
        const saved = page.window.GTScoutArrangements.getAll()[0];
        const resolve = page.window.GTScoutParticipants.resolve;
        assert.deepEqual(saved.agenda.map(entry => resolve(saved, entry.date, entry).totals.total), [9, 12, 12, 12]);
        assert.deepEqual(saved.agenda.map(entry => resolve(saved, entry.date, entry).source), ["entry", "entry", "entry", "meal"]);
        if (signedIn) {
            const write = backend.requests.find(request => request.table === "arrangemang" && request.operation === "upsert");
            assert.equal(write.rows.data.agenda[0].participants_override.departments["Spårare"].scouts, 0);
        }
        saved.agenda[0].participants_override.departments["Spårare"].scouts = 99;
        assert.equal(page.window.GTScoutArrangements.getAll()[0].agenda[0].participants_override.departments["Spårare"].scouts, 0);
        const reopened = createPage(createBackend(null), page.storage);
        reopened.load("arrangemang-sync.js");
        reopened.window.GTScoutArrangements.init({ onChange() {} });
        const restored = reopened.window.GTScoutArrangements.getAll()[0];
        assert.deepEqual(Array.from(restored.agenda, entry => entry.participants_override.departments["Spårare"].scouts), [0, 3, 3, 3]);
        restored.agenda[0].participants_override = null;
        assert.equal(resolve(restored, "2026-10-10", restored.agenda[0]).totals.total, 17);
    });
}

test("agenda participant editor keeps inherited counts compact and supports overrides for every kind", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const context = vm.createContext({
        escapeArrangementHtml: value => String(value ?? "").replace(/[&<>"']/g, character => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
        })[character])
    });
    loadParticipantHelpers(context);
    vm.runInContext(source.slice(source.indexOf("function getParticipantTotals("), source.indexOf("function readParticipantInputs(")), context);
    vm.runInContext(source.slice(source.indexOf("function renderAgendaParticipantEditor("), source.indexOf("function updateAgendaParticipantEditor(")), context);
    const arrangement = {
        departments: ["Spårare", "Rover"],
        participants: { departments: { "Spårare": { scouts: 10, leaders: 2, parents: 0 }, Rover: { scouts: 5, leaders: 1, parents: 0 } }, officials: 0 },
        participant_days: { "2026-10-10": { departments: { "Spårare": { scouts: 6 } } } }
    };
    const inheritedHtml = context.renderAgendaParticipantEditor(arrangement, { kind: "program", date: "2026-10-10" });
    assert.match(inheritedHtml, /14 deltagare · Dagens antal/);
    assert.match(inheritedHtml, /Anpassa antal/);
    assert.match(inheritedHtml, /value="day" checked/);
    assert.match(inheritedHtml, /class="agenda-participant-fields hidden"[^>]*data-agenda-participant-fields/);
    assert.match(inheritedHtml, /agenda-participants-reset hidden[^>]*data-reset-agenda-participants/);

    for (const kind of ["meal", "activity", "program", "campfire"]) {
        const entry = { kind, date: "2026-10-10", shared: false, departments: ["Spårare"], participants_override: { departments: { "Spårare": { scouts: 0 } } } };
        const html = context.renderAgendaParticipantEditor(arrangement, entry);
        assert.match(html, /Redigera antal/);
        assert.match(html, /8 deltagare · Eget antal/);
        assert.match(html, /8 deltagare/);
        assert.match(html, /name="agendaParticipantMode" value="own" checked/);
        assert.match(html, /class="agenda-participant-fields hidden"[^>]*data-agenda-participant-fields/);
        assert.match(html, /value="0" placeholder="6"/);
        assert.match(html, /data-reset-agenda-participants>Återställ till dagens antal/);
        if (kind !== "meal") assert.match(html, /Tomma fält använder dagens antal/);
    }
});

test("the arrangement editor preserves existing participant overrides for every agenda kind", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const kinds = ["activity", "program", "campfire", "meal"];
    const counts = { departments: { "Spårare": { scouts: 0 } } };
    const rows = kinds.map(kind => ({
        dataset: { agendaId: kind },
        querySelector(selector) {
            if (selector === '[data-agenda-field="kind"]') return { value: kind };
            if (selector === '[data-agenda-field="title"]') return { value: kind };
            return null;
        },
        querySelectorAll: () => []
    }));
    const context = vm.createContext({
        arrangementAgendaList: { querySelectorAll: () => rows },
        draftAgenda: kinds.map(kind => ({ id: kind, participants_override: counts })),
        getSelectedArrangementDepartments: () => ["Spårare"],
        readCampfireItems: () => [],
        readMealRecipeAliases: () => ({}),
        parseAgendaMaterials: () => []
    });
    vm.runInContext(source.slice(source.indexOf("function readAgendaFromDom("), source.indexOf("function syncDraftAgenda(")), context);
    for (const entry of context.readAgendaFromDom()) assert.equal(entry.participants_override, counts);
});

test("read-only agenda details show only differing participant counts without source labels", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const body = {};
    const context = vm.createContext({
        document: { getElementById: id => id === "agendaEntryDetailBody" ? body : { focus() {} } },
        agendaEntryDetailModal: { classList: { remove() {} } },
        isSharedArrangementView: false,
        window: { GTScoutArrangementAttendance: { canRead: () => false } },
        activities: [{ id: "a", namn: "Hajk" }], recipes: [], departments: ["Spårare"],
        formatArrangementDate: value => value,
        escapeArrangementHtml: value => String(value ?? ""),
        getMealRecipeIds: () => [],
        getMealRecipeName: () => "",
        campfireSongs: [], campfireCatalogState: "loaded"
    });
    loadParticipantHelpers(context);
    vm.runInContext(source.slice(source.indexOf("function getParticipantTotals("), source.indexOf("function renderParticipantTable(")), context);
    vm.runInContext(source.slice(source.indexOf("function getAgendaAttendanceData("), source.indexOf("function renderArrangements(")), context);
    const arrangement = { departments: ["Spårare"], participants: { departments: { "Spårare": { scouts: 5, leaders: 0, parents: 0 } }, officials: 0 } };
    const entry = { kind: "activity", source_id: "a", title: "Hajk", date: "2026-10-10", participants_override: { departments: { "Spårare": { scouts: 0 } } } };
    context.showReadonlyAgendaEntryDetail(arrangement, entry, null);
    assert.match(body.innerHTML, /<span>Deltagare<\/span><strong>0 deltagare/);
    assert.doesNotMatch(body.innerHTML, /Eget antal|Dagens antal/);
    context.showReadonlyAgendaEntryDetail(arrangement, { ...entry, participants_override: null }, null);
    assert.doesNotMatch(body.innerHTML, /<span>Deltagare<\/span>/);
});

test("schedule agenda entries show only differing participant counts", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const context = vm.createContext({
        departments: ["Spårare"],
        isSharedArrangementView: false,
        window: { GTScoutArrangementAttendance: { canRead: () => false } },
        escapeArrangementHtml: value => String(value ?? ""),
        parseScheduleTime: () => null,
        getMealRecipeIds: () => [],
        getMealRecipeName: () => ""
    });
    loadParticipantHelpers(context);
    vm.runInContext(source.slice(source.indexOf("function getParticipantTotals("), source.indexOf("function renderParticipantTable(")), context);
    vm.runInContext(source.slice(source.indexOf("function renderScheduleEntry("), source.indexOf("function showReadonlyAgendaEntryDetail(")), context);
    const arrangement = {
        departments: ["Spårare"],
        participants: { departments: { "Spårare": { scouts: 5, leaders: 0, parents: 0 } }, officials: 0 },
        participant_days: { "2026-10-10": { departments: { "Spårare": { scouts: 3 } } } }
    };
    const baseEntry = { kind: "program", date: "2026-10-10", title: "Lägerbål" };
    const dayOverride = context.renderScheduleEntry(baseEntry, null, "camp", false, arrangement);
    assert.match(dayOverride, /3 deltagare/);
    assert.doesNotMatch(dayOverride, /Eget antal|Dagens antal/);
    assert.doesNotMatch(context.renderScheduleEntry({ ...baseEntry, date: "2026-10-11" }, null, "camp", false, arrangement), /arrangement-schedule-participant-count/);
    const ownCount = { ...baseEntry, participants_override: { departments: { "Spårare": { scouts: 2 } } } };
    const entryOverride = context.renderScheduleEntry(ownCount, null, "camp", false, arrangement);
    assert.match(entryOverride, /2 deltagare/);
    assert.doesNotMatch(entryOverride, /Eget antal|Dagens antal/);
});

test("participant overview days show only differences while the dialog retains all days", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const start = source.indexOf("function getParticipantTotals(");
    const end = source.indexOf("function closeMealRecipeDialog(", start);
    const dates = ["2026-10-09", "2026-10-10", "2026-10-11"];
    const context = vm.createContext({
        escapeArrangementHtml: value => String(value ?? ""),
        arrangementDates: () => dates,
        formatArrangementDate: date => date,
        expandedParticipantOverviewIds: new Set(),
        isSharedArrangementView: false,
        window: {}
    });
    loadParticipantHelpers(context);
    vm.runInContext(source.slice(start, end), context);
    const item = { departments: ["Spårare"], start_date: dates[0], end_date: dates[2],
        participants: { departments: { "Spårare": { scouts: 18, leaders: 4, parents: 0 } }, officials: 0 } };
    const container = { innerHTML: "", querySelectorAll: () => [] };
    context.renderParticipantDaysEditor(container, item, item.participants, {}, false, true);
    assert.equal(container.innerHTML, "");
    const overrides = {
        [dates[0]]: { departments: { "Spårare": { scouts: 18 } } },
        [dates[1]]: { departments: { "Spårare": { scouts: 17, leaders: 5 } } },
        [dates[2]]: { departments: { "Spårare": { scouts: 0 } } }
    };
    context.renderParticipantDaysEditor(container, item, item.participants, overrides, false, true);
    assert.match(container.innerHTML, /Deltagare per dag/);
    assert.doesNotMatch(container.innerHTML, /data-participant-date="2026-10-09"/);
    assert.match(container.innerHTML, /data-participant-date="2026-10-10"/);
    assert.match(container.innerHTML, /data-participant-date="2026-10-11"/);
    assert.match(container.innerHTML, /4 deltagare/);
    assert.doesNotMatch(container.innerHTML, /Dagens antal|Eget antal/);
    context.renderParticipantDaysEditor(container, item, item.participants, {}, true);
    assert.match(container.innerHTML, /class="participant-days-group"/);
    assert.doesNotMatch(container.innerHTML, /class="participant-days-group" open/);
    context.renderParticipantDaysEditor(container, item, item.participants, overrides, true);
    assert.match(container.innerHTML, /class="participant-days-group" open/);
    assert.doesNotMatch(container.innerHTML, /avvikande dagar/);
    dates.forEach(date => assert.ok(container.innerHTML.includes(`data-participant-date="${date}"`)));
    container.querySelectorAll = selector => selector === ".participant-days-group" ? [{ open: false }] : [];
    context.renderParticipantDaysEditor(container, item, item.participants, overrides, true);
    assert.doesNotMatch(container.innerHTML, /class="participant-days-group" open/);
    container.querySelectorAll = () => [];
    context.renderParticipantDaysEditor(container, item, item.participants, {}, false, false);
    assert.match(container.innerHTML, /class="participant-days-group"/);
    assert.doesNotMatch(container.innerHTML, /class="participant-days-group" open/);
    context.renderParticipantDaysEditor(container, item, item.participants, overrides, false, false);
    assert.match(container.innerHTML, /class="participant-days-group" open/);
    assert.doesNotMatch(container.innerHTML, /<input/);
    context.renderParticipantDaysEditor(container, item, item.participants, { [dates[0]]: overrides[dates[0]] }, false, false);
    assert.doesNotMatch(container.innerHTML, /class="participant-days-group" open/);
    context.document = { createElement: () => ({ innerHTML: "", querySelectorAll: () => [] }) };
    for (const unlocked of [false, true]) {
        item.participant_days = {};
        assert.doesNotMatch(context.renderArrangementParticipants(item, unlocked), /Deltagare per dag/);
        item.participant_days = overrides;
        const overview = context.renderArrangementParticipants(item, unlocked);
        assert.match(overview, /class="participant-days-group" open/);
        assert.match(overview, /<span>2 avvikande dagar<\/span>/);
        assert.doesNotMatch(overview, /data-participant-date="2026-10-09"/);
        assert.match(overview, /data-participant-date="2026-10-10"/);
        assert.match(overview, /data-participant-date="2026-10-11"/);
        item.participant_days = { [dates[1]]: overrides[dates[1]] };
        assert.match(context.renderArrangementParticipants(item, unlocked), /<span>1 avvikande dag<\/span>/);
    }
});

test("arrangement deletion requires unlocked editing in cards and dialogs", async () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const item = { id: "delete-test", title: "Test", local_only: true };
    let editable = false;
    let confirmations = 0;
    let removals = 0;
    let modalHandler;
    const context = vm.createContext({
        item, canEditDetails: false, arrangements: [item],
        deleteButton: { dataset: { deleteArrangement: item.id } },
        arrangementForm: { dataset: { arrangementId: item.id } },
        arrangementModal: { classList: { add() {} } },
        isArrangementEditable: () => true, isArrangementDetailEditable: () => editable,
        escapeArrangementHtml: value => String(value ?? ""),
        confirm: () => { confirmations++; return true; }, alert: message => assert.fail(message),
        window: { GTScoutArrangements: { canWrite: () => false, remove: async () => { removals++; } } },
        document: { getElementById: () => ({ addEventListener: (event, callback) => { modalHandler = callback; } }) }
    });
    const actionsStart = source.indexOf("        const canShare =");
    const actionsEnd = source.indexOf("        const notes =", actionsStart);
    const render = () => vm.runInContext(`{${source.slice(actionsStart, actionsEnd)} actions;}`, context);
    assert.doesNotMatch(render(), /data-delete-arrangement/);
    context.canEditDetails = true;
    assert.match(render(), /data-delete-arrangement/);
    const handlerStart = source.indexOf("    if (!deleteButton) return;");
    const handlerEnd = source.indexOf("\n});", handlerStart);
    const deleteFromCard = () => vm.runInContext(`(async () => {${source.slice(handlerStart, handlerEnd)}})()`, context);
    const modalStart = source.indexOf('document.getElementById("deleteArrangementBtn").addEventListener');
    const modalEnd = source.indexOf("\n});", modalStart);
    vm.runInContext(source.slice(modalStart, modalEnd + 4), context);
    await deleteFromCard();
    await modalHandler();
    assert.equal(confirmations, 0);
    assert.equal(removals, 0);
    editable = true;
    await deleteFromCard();
    await modalHandler();
    assert.equal(confirmations, 2);
    assert.equal(removals, 2);
});

test("schedule cards use compact layout at one hour and below", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const start = source.indexOf("function getScheduleCompactClasses(");
    const end = source.indexOf("function renderArrangementScheduleOverview(", start);
    const context = vm.createContext({});
    vm.runInContext(source.slice(start, end), context);
    assert.match(context.getScheduleCompactClasses(60), /--compact/);
    assert.doesNotMatch(context.getScheduleCompactClasses(60), /--short/);
    assert.match(context.getScheduleCompactClasses(45), /--compact.*--short/);
    assert.equal(context.getScheduleCompactClasses(61), "");
    assert.match(context.getScheduleCompactClasses(1440, false), /--compact/);
});

test("empty arrangement schedules hide only in read mode and retain every agenda kind", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const start = source.indexOf("function renderArrangementSchedule(item)");
    const end = source.indexOf("function renderArrangementMealSummary(", start);
    let editable = false;
    const context = vm.createContext({
        departments: ["Spårare"],
        isArrangementDetailEditable: () => editable,
        arrangementScheduleOverview: new Set(["schedule-test"]),
        arrangementDayExpansion: new Map(),
        arrangementSchemaExpansion: new Set(),
        getScheduleCompactClasses: () => "",
        arrangementDates: () => [],
        renderArrangementScheduleOverview: () => "<p>Agenda</p>",
        escapeArrangementHtml: value => String(value ?? "")
    });
    vm.runInContext(source.slice(start, end), context);
    const item = { id: "schedule-test", departments: ["Spårare"], agenda: [] };
    assert.equal(context.renderArrangementSchedule(item), "");
    editable = true;
    assert.match(context.renderArrangementSchedule(item), /class="arrangement-schedule"/);
    editable = false;
    for (const kind of ["program", "activity", "meal"]) {
        item.agenda = [{ kind, title: "Test", date: "2026-10-09" }];
        assert.match(context.renderArrangementSchedule(item), /class="arrangement-schedule"/);
        assert.match(context.renderArrangementSchedule(item), /1 programpunkt/);
    }
});

test("arrangement participant normalization keeps unknown counts distinct from zero", async () => {
    const page = createPage(createBackend(null));
    page.load("arrangemang-sync.js");
    const sync = page.window.GTScoutArrangements;
    await sync.save({ id: "legacy-participants", title: "Legacy", start_date: "2026-10-09", departments: ["Spårare"] });
    assert.equal(sync.getAll()[0].participants.departments["Spårare"].scouts, null);
    assert.equal(sync.getAll()[0].participants.departments["Spårare"].parents, 0);
    assert.equal(sync.getAll()[0].participants.officials, null);
    await sync.save({ id: "legacy-participants", title: "Legacy", start_date: "2026-10-09", departments: ["Spårare"],
        participants: { departments: { "Spårare": { scouts: -1, leaders: 1.5, parents: -2 } }, officials: "" } });
    assert.equal(sync.getAll()[0].participants.departments["Spårare"].scouts, null);
    assert.equal(sync.getAll()[0].participants.departments["Spårare"].leaders, null);
    assert.equal(sync.getAll()[0].participants.departments["Spårare"].parents, null);
    await sync.save({ id: "legacy-participants", title: "Legacy", start_date: "2026-10-09", departments: ["Spårare"],
        participants: { departments: { "Spårare": { scouts: "0", leaders: "3", parents: "0" } }, officials: 0 } });
    assert.equal(sync.getAll()[0].participants.departments["Spårare"].scouts, 0);
    assert.equal(sync.getAll()[0].participants.departments["Spårare"].leaders, 3);
    assert.equal(sync.getAll()[0].participants.departments["Spårare"].parents, 0);
    assert.equal(sync.getAll()[0].participants.officials, 0);
});

test("arrangement detail edits preserve participants without a duplicate participant editor", async () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const html = fs.readFileSync(path.join(__dirname, "..", "arrangemang.html"), "utf8");
    assert.doesNotMatch(html, /id="arrangementParticipants"|id="arrangementParticipantDays"/);
    assert.match(html, /id="participantsModal"/);
    assert.doesNotMatch(source, /"arrangementParticipants"|"arrangementParticipantDays"/);
    const participants = { departments: { "Spårare": { scouts: 18, leaders: 4, parents: 0 } }, officials: 2 };
    const participantDays = { "2026-10-09": { departments: { "Spårare": { scouts: 0, leaders: null, parents: null } }, officials: 0 } };
    const fields = {
        arrangementTitle: "Updated camp", arrangementStartDate: "2026-10-09",
        arrangementEndDate: "2026-10-10", arrangementStatus: "planned"
    };
    const context = vm.createContext({
        document: { getElementById: id => ({ value: fields[id] || "" }) },
        arrangementForm: { dataset: { arrangementId: "detail-edit" } },
        planningOptions: [], draftParticipants: participants, draftParticipantDays: participantDays,
        draftEquipment: { items: [], tents_by_department: {} },
        getSelectedArrangementDepartments: () => ["Spårare"],
        readAgendaFromDom: () => [], readResponsibilitiesFromDom: () => []
    });
    vm.runInContext(source.slice(source.indexOf("function readFormPayload("), source.indexOf("async function openResponsibilityDialog(")), context);
    const payload = context.readFormPayload();
    assert.deepEqual(payload.participants, participants);
    assert.deepEqual(payload.participant_days, participantDays);
    const page = createPage(createBackend(null));
    page.load("arrangemang-sync.js");
    await page.window.GTScoutArrangements.save(payload);
    const stored = JSON.parse(page.storage.get("gtscout_arrangemang"))[0];
    assert.deepEqual(stored.participants, participants);
    assert.deepEqual(stored.participant_days, participantDays);
    assert.deepEqual(stored.equipment, { items: [], tents_by_department: {}, excluded_activity_materials: [] });
});

function createBackend(session = leaderSession, profile = leaderProfile) {
    return { session, profile, callbacks: [], locked: false, requests: [], pending: null };
}

test("planning keeps deleted arrangements visible in the section and print output", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "planering.js"), "utf8");
    const normalizeStart = source.indexOf("function normalizePlanningArrangementLinks(");
    const normalizeEnd = source.indexOf("function clearDuplicateShareTokens(", normalizeStart);
    const renderStart = source.indexOf("function getPlanningArrangementSnapshot(");
    const renderEnd = source.indexOf("function renderGroupBadges(", renderStart);
    const context = vm.createContext({
        ARRANGEMENT_DEPARTMENTS: ["Familjescouter", "Spårare", "Upptäckare", "Äventyrare", "Utmanare", "Rover", "Ledare"],
        allArrangemang: [],
        allAktiviteter: [],
        formatShortDateSv: date => `${Number(date.slice(8, 10))}/${Number(date.slice(5, 7))}`,
        getShortWeekdaySv: () => "Fre",
        calculateSunsetTime: () => "",
        renderLinkedText: value => String(value),
        escapeHtml: value => String(value ?? "").replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[character]))
    });
    vm.runInContext(source.slice(normalizeStart, normalizeEnd), context);
    vm.runInContext(source.slice(renderStart, renderEnd), context);
    const link = {
        id: "deleted-camp",
        title: "Vårhajk",
        responsible: "Anna Andersson",
        start_date: "2027-04-16",
        end_date: "2027-04-18",
        departments: ["Spårare"]
    };
    const normalized = context.normalizePlanningArrangementLinks([link, link]);
    assert.equal(normalized.length, 1);
    assert.equal(normalized[0].responsible, "Anna Andersson");
    const section = context.renderPlanningArrangementSection({ id: "planning-1", arrangements: normalized }, true);
    const schedule = context.renderPlanningScheduleForPrint(
        { arrangements: normalized },
        [{ week: "15", date: "2027-04-15" }, { week: "17", date: "2027-04-20" }],
        (_group, meeting) => `<article class="pdf-meeting">Träff ${meeting.week}</article>`
    );
    assert.match(section, /Arrangemang saknas, kanske blivit borttaget/);
    assert.match(section, /Vårhajk/);
    assert.match(section, /value="Anna Andersson"/);
    assert.match(section, /16\/4 2027–18\/4 2027/);
    assert.match(schedule, /Tidsöversikt/);
    assert.match(schedule, /Arrangemang saknas i registret/);
    assert.match(schedule, /Ansvarig: Anna Andersson/);
    assert.ok(schedule.indexOf("Träff 15") < schedule.indexOf("Vårhajk"));
    assert.ok(schedule.indexOf("Vårhajk") < schedule.indexOf("Träff 17"));
    assert.doesNotMatch(schedule, /pdf-arrangements/);
    const tableStart = source.indexOf("const renderLeaderTable = (group, meetings,");
    const tableEnd = source.indexOf("const renderMeetingBadgeOverview", tableStart);
    const renderLeaderTable = vm.runInContext(`${source.slice(tableStart, tableEnd)}\nrenderLeaderTable;`, context);
    const table = renderLeaderTable({ arrangements: normalized }, [
        { week: "15", date: "2027-04-15" },
        { week: "17", date: "2027-04-20" }
    ]);
    assert.ok(table.indexOf("15/4") < table.indexOf("Vårhajk"));
    assert.ok(table.indexOf("Vårhajk") < table.indexOf("20/4"));
    assert.match(table, /<td>Anna Andersson<\/td>/);
    assert.match(table, /class="pdf-leader-row-last pdf-leader-arrangement-row"/);
    assert.doesNotMatch(source, /renderPlanningTimeline|planning-timeline|renderPlanningArrangementsForPrint|pdf-arrangements/);
    const printBranch = source.slice(source.indexOf("function generatePlanningPdf("), source.indexOf("const printTitle", source.indexOf("function generatePlanningPdf(")));
    assert.equal((printBranch.match(/renderLeaderTable\(group, meetings(?:, selectedArrangementIds)?\)/g) || []).length, 2);
});

test("print selection lists meetings and arrangements together by date", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "planering.js"), "utf8");
    const start = source.indexOf("function renderMeetingSelectionList(");
    const end = source.indexOf("function populateMeetingPlanningSelect(", start);
    const list = { children: [], replaceChildren(...children) { this.children = children; } };
    list.appendChild = child => list.children.push(child);
    const createElement = tagName => ({
        tagName,
        dataset: {},
        children: [],
        append(...children) { this.children.push(...children); },
        addEventListener() {}
    });
    const context = vm.createContext({
        groups: [{ id: "plan-1", meetings: [
            { id: "meeting-1", week: "2", date: "2027-04-20" },
            { id: "meeting-2", week: "1", date: "2027-04-10" }
        ], arrangements: [
            { id: "arr-live", title: "Vårhajk", responsible: "Anna Andersson", start_date: "2027-04-15", end_date: "2027-04-17", departments: [] },
            { id: "arr-missing", title: "Läger", start_date: "2027-04-25", end_date: "2027-04-26", departments: [] }
        ] }],
        meetingSelectionGroupId: "plan-1",
        meetingSelectionState: new Set(["meeting-2"]),
        arrangementSelectionState: new Set(["arr-live"]),
        allArrangemang: [{ id: "arr-live", title: "Vårhajk", start_date: "2027-04-15", end_date: "2027-04-17", departments: [] }],
        document: {
            getElementById: () => list,
            querySelector: () => ({ value: "overview" }),
            createElement
        },
        normalizeMeetingList: meetings => meetings,
        normalizePlanningArrangementLinks: links => links,
        getPlanningArrangementSnapshot: arrangement => arrangement,
        getPlanningArrangementDateLabel: arrangement => arrangement.start_date,
        updatePrintAvailability() {}
    });
    vm.runInContext(source.slice(start, end), context);
    context.renderMeetingSelectionList();
    const rows = list.children;
    assert.deepEqual(rows.map(row => row.children[1].children[0].textContent), ["Träff 1", "Vårhajk", "Träff 2", "Läger"]);
    assert.deepEqual(rows.map(row => row.children[0].checked), [true, true, false, false]);
    assert.match(rows[1].children[1].children[1].textContent, /Ansvarig: Anna Andersson/);
    assert.match(rows[3].className, /pdf-selection-option--missing/);
});

test("meeting activities are included in the planning activity list", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "planering.js"), "utf8");
    const start = source.indexOf("function addMeetingActivitiesToPlanning(");
    const end = source.indexOf("function removeMeetingFromGroup(", start);
    const context = vm.createContext({
        groups: [{ id: "planning-1", activities: ["existing"], meetings: [{ id: "meeting-1", activities: ["older"], games: [] }] }],
        normalizeMeetingBadgeIds: input => input.flat().filter(Boolean),
        normalizeMeetingList: meetings => meetings,
        saveGroups() {},
        renderPlanning() {},
        crypto: { randomUUID: () => "meeting-2" }
    });
    vm.runInContext(source.slice(start, end), context);
    context.createMeetingForGroup("planning-1", { id: "meeting-2", activities: ["new-activity"], games: ["new-game"] });
    context.updateMeetingForGroup("planning-1", "meeting-1", { activities: ["updated-activity"], games: ["updated-game"] });
    assert.deepEqual(JSON.parse(JSON.stringify(context.groups[0].activities)), [
        "existing", "new-activity", "updated-activity"
    ]);
});

test("new agenda entries stay pending locally until the database confirms the save", async () => {
    const backend = createBackend();
    const page = createPage(backend);
    await page.auth.init();
    await page.runTimers();
    page.load("arrangemang-sync.js");
    const sync = page.window.GTScoutArrangements;
    const response = deferred();
    backend.pending = { table: "arrangemang", ...response };
    const saving = sync.save({
        id: "agenda-save", title: "Camp", start_date: "2026-10-09",
        agenda: [{ id: "new-entry", date: "2026-10-09", title: "Opening" }]
    });
    assert.equal(JSON.parse(page.storage.get("gtscout_arrangemang"))[0].local_only, true);
    response.resolve({ data: [] });
    const result = await saving;
    assert.equal(result.localOnly, false);
    assert.equal(JSON.parse(page.storage.get("gtscout_arrangemang"))[0].local_only, false);
    assert.equal(sync.getAll()[0].agenda[0].title, "Opening");
});

test("failed agenda writes preserve new entries and a subsequent update syncs them", async () => {
    const backend = createBackend();
    const page = createPage(backend);
    await page.auth.init();
    await page.runTimers();
    page.load("arrangemang-sync.js");
    const sync = page.window.GTScoutArrangements;
    const error = { code: "42501", message: "Permission denied" };
    backend.pending = { table: "arrangemang", promise: Promise.resolve({ error }) };
    const first = await sync.save({
        id: "failed-agenda", title: "Camp", start_date: "2026-10-09",
        agenda: [{ id: "new-entry", date: "2026-10-09", title: "Opening" }]
    });
    assert.equal(first.localOnly, true);
    assert.equal(first.error, error);
    assert.equal(JSON.parse(page.storage.get("gtscout_arrangemang"))[0].agenda[0].title, "Opening");
    backend.pending = null;
    const updated = await sync.save(sync.getAll()[0]);
    assert.equal(updated.localOnly, false);
    assert.equal(sync.getAll()[0].local_only, false);
    assert.equal(sync.getAll()[0].agenda[0].title, "Opening");
});

test("local-only arrangements upload only after the user confirms", async () => {
    const backend = createBackend();
    const page = createPage(backend);
    await page.auth.init();
    await page.runTimers();
    page.localStorage.setItem("gtscout_arrangemang", JSON.stringify([
        { id: "offline-arrangement", title: "Offline camp", start_date: "2026-10-08", local_only: true }
    ]));
    page.load("arrangemang-sync.js");
    const sync = page.window.GTScoutArrangements;
    sync.init({ onChange() {} });
    await new Promise(resolve => setImmediate(resolve));
    await new Promise(resolve => setImmediate(resolve));

    assert.equal(backend.requests.some(request => request.table === "arrangemang" && request.operation === "upsert"), false);
    assert.equal(sync.getAll()[0].local_only, true);

    page.window.confirm = () => true;
    await sync.reload();
    assert.equal(backend.requests.some(request => request.table === "arrangemang" && request.operation === "upsert"), true);
    assert.equal(sync.getAll()[0].local_only, false);
});

test("agenda save feedback includes the database error and preserves local fallback", async () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const start = source.indexOf("async function saveAgendaEntryChanges(");
    const end = source.indexOf('document.getElementById("responsibilityDialogRole")', start);
    const saveButton = { disabled: false };
    const status = { textContent: "" };
    const syncStatus = { textContent: "" };
    let toast;
    const context = vm.createContext({
        agendaEntrySaveInFlight: false,
        agendaAttendanceSaveHold: null,
        activeAgendaEntryIsNew: false,
        activeAgendaEntryIsCopy: false,
        document: { getElementById: id => id === "saveAgendaEntryBtn" ? saveButton : status },
        window: { GTScoutArrangements: { save: async () => ({
            localOnly: true, error: { code: "42501", message: "Permission denied" }
        }) } },
        isArrangementDetailEditable: () => true,
        closeAgendaEntryDialog() {},
        showArrangementToast: (message, type) => { toast = { message, type }; },
        arrangementSyncStatus: syncStatus
    });
    vm.runInContext(source.slice(start, end), context);
    await context.saveAgendaEntryChanges({}, [], "Saved locally.");
    assert.match(toast.message, /42501: Permission denied/);
    assert.equal(toast.type, "error");
    assert.match(syncStatus.textContent, /42501: Permission denied/);
    assert.equal(saveButton.disabled, false);
});

test("local activities remain editable through the shared save API", async () => {
    const original = { id: "egen-local-test", namn: "Original", material: [], kar_id: null };
    const page = createPage(createBackend(null), new Map([["gtscout_custom_activities", JSON.stringify([original])]]));
    page.load("activities-sync.js");
    const sync = page.window.GTScoutActivities;
    sync.init({ onChange() {} });
    assert.equal(sync.canEditActivity(sync.getAllActivities()[0]), true);
    await sync.saveActivity({ ...original, namn: "Updated" });
    assert.equal(sync.getAllActivities()[0].namn, "Updated");
    assert.equal(sync.getAllActivities()[0].kar_id, null);
});

for (const signedIn of [false, true]) {
    test(`activity target groups survive ${signedIn ? "database writes" : "local storage"}`, async () => {
        const backend = createBackend(signedIn ? leaderSession : null);
        const id = signedIn ? "database-target-groups" : "egen-target-groups";
        const activity = { id, namn: "Målgruppstest", kar_id: signedIn ? "kar-1" : null, material: [], malgrupp: ["Rover"] };
        const page = createPage(backend, new Map([["gtscout_custom_activities", JSON.stringify([activity])]]));
        if (signedIn) {
            await page.auth.init();
            await page.runTimers();
            backend.pending = { table: "aktiviteter", promise: Promise.resolve({ data: [{ ...activity, kategori: "Lek" }] }) };
        }
        page.load("activities-sync.js");
        const sync = page.window.GTScoutActivities;
        sync.init({ onChange() {} });
        await sync.ensureLoaded();
        await sync.saveActivity({ ...sync.getAllActivities()[0], malgrupp: ["Rover", "Familjescouter", "Rover"] });
        const expected = ["Familjescouter", "Rover"];
        if (signedIn) {
            const write = backend.requests.find(request => request.table === "aktiviteter" && request.operation === "upsert");
            assert.deepEqual(JSON.parse(JSON.stringify(write.rows.malgrupp)), expected);
        } else {
            assert.deepEqual(JSON.parse(JSON.stringify(sync.getAllActivities()[0].malgrupp)), expected);
            const stored = JSON.parse(page.storage.get("gtscout_custom_activities"))[0];
            assert.deepEqual(JSON.parse(JSON.stringify(stored.malgrupp)), expected);
        }
    });
}

test("leaders cannot edit or delete activities from another kar", async () => {
    const backend = createBackend();
    const page = createPage(backend);
    await page.auth.init();
    await page.runTimers();
    backend.pending = { table: "aktiviteter", promise: Promise.resolve({ data: [{ id: "foreign", namn: "Foreign", kar_id: "kar-2", material: [] }] }) };
    page.load("activities-sync.js");
    const sync = page.window.GTScoutActivities;
    await sync.reload();
    assert.equal(sync.canEditActivity(sync.getAllActivities()[0]), false);
    assert.equal(sync.canDeleteActivity(sync.getAllActivities()[0]), false);
    await assert.rejects(sync.saveActivity({ id: "foreign", namn: "Changed" }), /behörighet/);
    await assert.rejects(sync.deleteActivity("foreign"));
    assert.equal(backend.requests.some(request => request.operation === "upsert" || request.operation === "delete"), false);
});

for (const [role, activityKarId, editable, deletable] of [
    ["gast", "kar-1", false, false],
    ["ledare", "kar-1", true, false],
    ["admin", "kar-1", true, true],
    ["admin", "kar-2", false, false]
]) {
    test(`activity permissions for ${role} and ${activityKarId}`, async () => {
        const backend = createBackend(leaderSession, { ...leaderProfile, role });
        const page = createPage(backend);
        await page.auth.init();
        await page.runTimers();
        const activity = { id: "database-activity", namn: "Original", kar_id: activityKarId, material: [] };
        backend.pending = { table: "aktiviteter", promise: Promise.resolve({ data: [activity] }) };
        page.load("activities-sync.js");
        const sync = page.window.GTScoutActivities;
        await sync.reload();
        assert.equal(sync.canEditActivity(sync.getAllActivities()[0]), editable);
        assert.equal(sync.canDeleteActivity(sync.getAllActivities()[0]), deletable);
        if (editable) {
            await sync.saveActivity({ ...activity, namn: "Updated" });
            const write = backend.requests.find(request => request.table === "aktiviteter" && request.operation === "upsert");
            assert.equal(write.rows.kar_id, "kar-1");
        } else {
            await assert.rejects(sync.saveActivity({ ...activity, namn: "Updated" }));
        }
        if (deletable) {
            await sync.deleteActivity(activity.id);
            const deletion = backend.requests.find(request => request.table === "aktiviteter" && request.operation === "delete");
            assert.equal(deletion.kar_id, "kar-1");
        } else {
            await assert.rejects(sync.deleteActivity(activity.id));
        }
    });
}

test("activity sync reports a failed fetch while preserving its local fallback", async () => {
    const backend = createBackend();
    const cached = { id: "cached-activity", namn: "Cached activity", kar_id: "kar-1", material: [] };
    const page = createPage(backend, new Map([["gtscout_custom_activities", JSON.stringify([cached])]]));
    await page.auth.init();
    await page.runTimers();
    backend.pending = { table: "aktiviteter", promise: Promise.resolve({ error: {
        code: "42501", status: 403, message: "Simulated fetch failure", details: "Policy denied", hint: "Check RLS"
    } }) };
    page.load("activities-sync.js");
    let lastState;
    page.window.GTScoutActivities.init({ onChange(state) { lastState = state; } });
    await page.window.GTScoutActivities.ensureLoaded();
    assert.equal(lastState.loaded, true);
    assert.equal(lastState.error, true);
    assert.match(lastState.errorDetails, /aktiviteter\.select.*kod=42501.*HTTP=403.*Policy denied.*Check RLS/);
    assert.equal(lastState.activities[0].namn, "Cached activity");
});

test("activity save error includes operation and database diagnostics", async () => {
    const backend = createBackend();
    const page = createPage(backend);
    await page.auth.init();
    await page.runTimers();
    page.load("activities-sync.js");
    const sync = page.window.GTScoutActivities;
    await sync.ensureLoaded();
    backend.pending = { table: "aktiviteter", promise: Promise.resolve({ error: {
        code: "23505", status: 409, message: "Duplicate key", details: "Key already exists", hint: "Use a unique id"
    } }) };

    await assert.rejects(sync.saveActivity({ id: "activity-1", namn: "Test" }), error => {
        assert.match(error.message, /aktiviteter\.upsert/);
        assert.match(error.message, /kod=23505/);
        assert.match(error.message, /HTTP=409/);
        assert.match(error.message, /Duplicate key.*Key already exists.*Use a unique id/);
        assert.match(error.message, /tid=\d{4}-\d{2}-\d{2}T/);
        return true;
    });
});

for (const fails of [false, true]) {
    test(`recipe sync reports loading and ${fails ? "a fetch error with local fallback" : "the fetched recipe count"}`, async () => {
        const backend = createBackend();
        const cached = { id: "cached-recipe", namn: "Cached recipe", ingredienser: [], portioner: 4 };
        const page = createPage(backend, new Map([["gtscout_kokbok_recept", JSON.stringify([cached])]]));
        await page.auth.init();
        await page.runTimers();
        const response = deferred();
        backend.pending = { table: "kokbok_recept", ...response };
        page.load("kokbok-sync.js");
        const cookbook = page.window.GTScoutCookbook;
        const states = [];
        cookbook.init({ onChange(recipes) { states.push({ ...cookbook.getSyncState(), count: recipes.length }); } });
        assert.equal(cookbook.getSyncState().loading, true);
        assert.equal(cookbook.getSyncState().error, false);
        response.resolve(fails
            ? { error: { message: "Simulated recipe fetch failure" } }
            : { data: [cached, { ...cached, id: "second-recipe", namn: "Second recipe" }] });
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(cookbook.getSyncState().loading, false);
        assert.equal(cookbook.getSyncState().error, fails);
        assert.equal(states.at(-1).count, fails ? 1 : 2);
    });
}

function createElement() {
    const classes = new Set();
    const history = [];
    let text = "";
    return {
        history,
        get textContent() { return text; },
        set textContent(value) { text = value; history.push(value); },
        appendChild(child) { text += child.textContent; },
        classList: {
            add: name => classes.add(name),
            remove: name => classes.delete(name),
            contains: name => classes.has(name),
            toggle(name, enabled) { if (enabled) classes.add(name); else classes.delete(name); }
        }
    };
}

function createAuthUi(page) {
    const status = createElement();
    const button = createElement();
    const environment = createElement();
    page.elements.set("authStatus", status);
    page.elements.set("authActionBtn", button);
    page.elements.set(".database-environment", [environment]);
    return { status, button, environment };
}

function createPage(backend, storage = new Map(), displayStorage = new Map()) {
    const timers = new Map();
    const elements = new Map();
    const windowListeners = new Map();
    let nextTimer = 0;
    const localStorage = {
        getItem: key => storage.get(key) ?? null,
        setItem: (key, value) => storage.set(key, value),
        removeItem: key => storage.delete(key)
    };
    const emit = (event, session) => {
        backend.session = session;
        backend.locked = true;
        try {
            backend.callbacks.forEach(callback => assert.equal(callback(event, session), undefined));
        } finally {
            backend.locked = false;
        }
    };
    const client = {
        auth: {
            getSession: async () => backend.pending?.table === "session" ? backend.pending.promise : { data: { session: backend.session } },
            onAuthStateChange(callback) {
                backend.callbacks.push(callback);
                backend.locked = true;
                try {
                    assert.equal(callback("INITIAL_SESSION", backend.session), undefined);
                } finally {
                    backend.locked = false;
                }
            },
            async signInWithPassword() { emit("SIGNED_IN", leaderSession); return {}; },
            async signOut() { emit("SIGNED_OUT", null); return {}; }
        },
        from(table) {
            assert.equal(backend.locked, false, "Database query inside the auth lock");
            const request = { table, operation: "select" };
            backend.requests.push(request);
            const query = {
                select() { return this; },
                eq(column, value) { request[column] = value; return this; },
                order() { return this; },
                in() { return this; },
                not() { return this; },
                upsert(rows) { request.operation = "upsert"; request.rows = rows; return this; },
                delete() { request.operation = "delete"; return this; },
                maybeSingle() {
                    if (backend.pending?.table === table) return backend.pending.promise;
                    return Promise.resolve({ data: table === "profiles" ? backend.profile : { namn: "Testkar" } });
                },
                then(resolve, reject) {
                    const result = backend.pending?.table === table ? backend.pending.promise : Promise.resolve({ data: [] });
                    return result.then(resolve, reject);
                }
            };
            return query;
        }
    };
    const context = vm.createContext({
        window: {
            GTSCOUT_SUPABASE_CONFIG: { url: "https://example.test", anonKey: "test" },
            supabase: { createClient: () => client },
            location: { search: "" },
            addEventListener(name, callback) {
                if (!windowListeners.has(name)) windowListeners.set(name, new Set());
                windowListeners.get(name).add(callback);
            },
            confirm: message => message.startsWith("Osynkade lokala uppgifter"),
            GTScoutLocalChanges: {
                confirm: async config => context.window.confirm(`${config.kind}: ${config.items.map(item => item.title).join(", ")}`) ? "upload" : "cancel"
            }
        },
        document: {
            readyState: "loading",
            addEventListener() {},
            createElement,
            createTextNode: text => ({ textContent: text }),
            getElementById: id => elements.get(id) || null,
            querySelectorAll: selector => elements.get(selector) || [],
            body: { classList: { add() {} } }
        },
        localStorage,
        sessionStorage: {
            getItem: key => displayStorage.get(key) ?? null,
            setItem: (key, value) => displayStorage.set(key, value),
            removeItem: key => displayStorage.delete(key)
        },
        console,
        URLSearchParams,
        crypto: globalThis.crypto,
        setTimeout(callback) { const timer = ++nextTimer; timers.set(timer, callback); return timer; },
        clearTimeout: timer => timers.delete(timer)
    });
    const load = filename => vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", filename), "utf8"), context);
    const runTimers = async () => {
        for (const [timer, callback] of [...timers]) {
            timers.delete(timer);
            await callback();
        }
    };
    load("sync-retry.js");
    load("participants.js");
    load("auth.js");
    return {
        window: context.window, localStorage, storage, displayStorage, elements, load, emit, runTimers,
        emitStorage: key => windowListeners.get("storage")?.forEach(callback => callback({ key })),
        auth: context.window.GTScoutAuth
    };
}

test("auth UI waits for session and profile without flashing guest or local mode", async () => {
    const backend = createBackend();
    const page = createPage(backend);
    const { status, button, environment } = createAuthUi(page);
    const planningStatus = createElement();
    page.elements.set("planningSyncStatus", planningStatus);
    page.load("planering-sync.js");
    page.window.GTScoutPlanningSync.init({ getGroups: () => [], applyGroups() {} });
    const sessionResponse = deferred();
    backend.pending = { table: "session", ...sessionResponse };
    const initialization = page.auth.init();
    assert.equal(status.textContent, "");
    assert.equal(button.textContent, "Logga in");
    assert.equal(button.disabled, true);
    assert.equal(button.classList.contains("hidden"), false);
    assert.equal(environment.history.includes("Lokalt läge"), false);
    assert.equal(planningStatus.textContent, "Kontrollerar inloggning...");

    const profileResponse = deferred();
    backend.pending = { table: "profiles", ...profileResponse };
    sessionResponse.resolve({ data: { session: leaderSession } });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(status.textContent, "");
    profileResponse.resolve({ data: leaderProfile });
    await initialization;
    await page.runTimers();
    assert.match(status.textContent, /^Ledare: leader@example.test/);
    assert.equal(button.textContent, "Logga ut");
    assert.equal(button.disabled, false);
    assert.equal(button.classList.contains("hidden"), false);
    assert.equal(status.history.some(text => text.startsWith("Gäst")), false);
    assert.equal(planningStatus.history.some(text => text.includes("inte inloggad")), false);
});

test("auth UI shows guest only after session restoration confirms no login", async () => {
    const backend = createBackend(null);
    const page = createPage(backend);
    const { status, button } = createAuthUi(page);
    const response = deferred();
    backend.pending = { table: "session", ...response };
    const initialization = page.auth.init();
    assert.equal(status.textContent, "");
    assert.equal(button.textContent, "Logga in");
    assert.equal(button.disabled, true);
    response.resolve({ data: { session: null } });
    await initialization;
    await page.runTimers();
    assert.equal(status.textContent, "Gäst");
    assert.equal(button.textContent, "Logga in");
    assert.equal(button.classList.contains("hidden"), false);
});

test("auth UI marks guests with a kår as read-only", async () => {
    const page = createPage(createBackend(leaderSession, { ...leaderProfile, role: "gast" }));
    const { status } = createAuthUi(page);
    await page.auth.init();
    await page.runTimers();
    assert.match(status.textContent, /^Gäst \(endast läsning\):/);
    assert.match(status.textContent, /Testkar/);
    assert.match(status.title, /endast läsbehörighet/);
});

test("cached identity is rendered before DOMContentLoaded without starting authentication", async () => {
    const backend = createBackend();
    const firstPage = createPage(backend);
    const previous = createAuthUi(firstPage);
    await firstPage.auth.init();
    await firstPage.runTimers();
    const page = createPage(backend, firstPage.storage, firstPage.displayStorage);
    const { status, button } = createAuthUi(page);
    const requestsBeforePreview = backend.requests.length;
    page.auth.renderPreview();
    assert.equal(status.textContent, previous.status.textContent);
    assert.equal(button.textContent, previous.button.textContent);
    assert.equal(button.disabled, true);
    assert.equal(page.auth.isOnline(), false);
    assert.equal(page.auth.isSignedIn(), false);
    assert.equal(backend.requests.length, requestsBeforePreview);
    await page.auth.init();
    await page.runTimers();
    assert.equal(status.textContent, previous.status.textContent);
    assert.equal(button.disabled, false);
});

for (const restoredSession of [leaderSession, null]) {
    test(`cached identity remains during navigation and is ${restoredSession ? "confirmed" : "removed for an expired session"}`, async () => {
        const backend = createBackend();
        const firstPage = createPage(backend);
        const previous = createAuthUi(firstPage);
        await firstPage.auth.init();
        await firstPage.runTimers();
        const previousName = previous.status.textContent;

        backend.session = restoredSession;
        const page = createPage(backend, firstPage.storage, firstPage.displayStorage);
        const { status, button } = createAuthUi(page);
        const response = deferred();
        backend.pending = { table: "session", ...response };
        const initialization = page.auth.init();
        assert.equal(status.textContent, previousName);
        assert.equal(button.textContent, previous.button.textContent);
        assert.equal(button.textContent, "Logga ut");
        assert.equal(button.disabled, true);
        assert.equal(page.auth.isSignedIn(), false);
        assert.equal(page.auth.isLeader(), false);

        response.resolve({ data: { session: restoredSession } });
        await initialization;
        await page.runTimers();
        assert.equal(status.textContent, restoredSession ? previousName : "Gäst");
        assert.equal(button.textContent, restoredSession ? "Logga ut" : "Logga in");
        assert.equal(button.disabled, false);
        if (!restoredSession) assert.equal(page.displayStorage.size, 0);
        await page.auth.signOut();
        assert.equal(page.displayStorage.size, 0);
    });
}

test("auth UI shows local mode immediately when Supabase is not configured", async () => {
    const page = createPage(createBackend(null));
    const { status, button, environment } = createAuthUi(page);
    page.window.GTSCOUT_SUPABASE_CONFIG = {};
    await page.auth.init();
    assert.equal(status.textContent, "Gäst (lokalt läge)");
    assert.equal(environment.textContent, "Lokalt läge");
    assert.equal(button.classList.contains("hidden"), true);
});

test("planning sync exposes details for a failed database load", async () => {
    const backend = createBackend();
    const page = createPage(backend);
    const status = createElement();
    page.elements.set("planningSyncStatus", status);
    backend.pending = { table: "planeringar", promise: Promise.resolve({ error: {
        code: "42501", status: 403, message: "Load Error", details: "Policy denied", hint: "Check select policy"
    } }) };
    page.load("planering-sync.js");
    page.window.GTScoutPlanningSync.init({ getGroups: () => [], applyGroups() {} });
    await page.auth.init();
    await page.runTimers();

    assert.match(status.textContent, /planeringar\.select.*kod=42501.*HTTP=403.*Load Error.*Policy denied.*Check select policy/);
});

test("planning save status includes the failed database operation and diagnostics", async () => {
    const backend = createBackend();
    const page = createPage(backend);
    const status = createElement();
    page.elements.set("planningSyncStatus", status);
    page.load("planering-sync.js");
    page.window.GTScoutPlanningSync.init({ getGroups: () => [], applyGroups() {} });
    await page.auth.init();
    await page.runTimers();
    backend.pending = { table: "planeringar", promise: Promise.resolve({ error: {
        code: "42501", status: 403, message: "Write denied", details: "Policy denied", hint: "Check update policy"
    } }) };

    page.window.GTScoutPlanningSync.scheduleSave([{ id: "planning-1", name: "Test" }]);
    await page.runTimers();

    assert.match(status.textContent, /planeringar\.upsert.*kod=42501.*HTTP=403.*Write denied.*Policy denied.*Check update policy/);
    assert.match(status.textContent, /ändringarna finns kvar lokalt/);
});

test("planning finishes loading while INITIAL_SESSION revalidates the same profile", async () => {
    const backend = createBackend();
    const page = createPage(backend);
    const status = { textContent: "", classList: { toggle() {} } };
    page.elements.set("planningSyncStatus", status);
    let groups = [{ id: "planning-1", name: "Cached planning" }];
    const planningResponse = deferred();
    backend.pending = { table: "planeringar", ...planningResponse };
    page.load("planering-sync.js");
    page.window.GTScoutPlanningSync.init({ getGroups: () => groups, applyGroups: next => { groups = next; } });
    await page.auth.init();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(status.textContent, "Hämtar planeringar...");

    const profileResponse = deferred();
    backend.pending = { table: "profiles", ...profileResponse };
    const refresh = page.runTimers();
    try {
        planningResponse.resolve({ data: [{ id: "planning-1", data: { name: "Database planning" } }] });
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(status.textContent, "Synkad med databasen (1 planeringar)");
        assert.equal(groups[0].name, "Database planning");
        assert.equal(page.window.GTScoutPlanningSync.canWrite(), true);
    } finally {
        profileResponse.resolve({ data: leaderProfile });
        await refresh;
    }
});

test("login on arrangements restores the same session and database writes on planning", async () => {
    const backend = createBackend(null);
    const storage = new Map();
    const arrangementsPage = createPage(backend, storage);
    await arrangementsPage.auth.init();
    await arrangementsPage.runTimers();
    await arrangementsPage.auth.signIn("leader@example.test", "test-password");
    await arrangementsPage.runTimers();

    const planningPage = createPage(backend, storage);
    planningPage.load("planering-sync.js");
    planningPage.window.GTScoutPlanningSync.init({ getGroups: () => [], applyGroups() {} });
    await planningPage.auth.init();
    await planningPage.runTimers();
    assert.equal(planningPage.auth.isSignedIn(), true);
    assert.equal(planningPage.auth.isLeader(), true);
    assert.equal(planningPage.window.GTScoutPlanningSync.canWrite(), true);
    planningPage.window.GTScoutPlanningSync.scheduleSave([{ id: "planning-1", name: "Test" }]);
    await planningPage.runTimers();
    const save = backend.requests.find(request => request.table === "planeringar" && request.operation === "upsert");
    assert.equal(save.rows[0].kar_id, "kar-1");
    assert.equal(save.rows[0].created_by, "leader-1");
});

test("guest badge notes survive initial auth events and navigation between modules", async () => {
    const backend = createBackend(null);
    const storage = new Map();
    const notes = { "badge-1": "Local guest note" };
    const key = "gtscout_badge_notes";
    const firstPage = createPage(backend, storage);
    await firstPage.auth.init();
    await firstPage.runTimers();
    firstPage.localStorage.setItem(key, JSON.stringify(notes));

    for (const moduleName of [null, "notes-sync.js"]) {
        const page = createPage(backend, storage);
        if (moduleName) {
            page.load(moduleName);
            page.window.GTScoutNotes.init({ onChange() {} });
        }
        await page.auth.init();
        await page.runTimers();
        assert.equal(page.auth.isSignedIn(), false);
        assert.deepEqual(JSON.parse(storage.get(key)), notes);
        page.emit("TOKEN_REFRESHED", null);
        await page.runTimers();
        assert.deepEqual(JSON.parse(storage.get(key)), notes);
        if (moduleName) {
            assert.equal(page.window.GTScoutNotes.isLocalOnly("badge-1"), true);
        }
    }
    assert.equal(backend.requests.some(request => request.table === "badge_notes"), false);
});

test("a lost authenticated session clears cached badge notes even without a SIGNED_OUT event", async () => {
    const page = createPage(createBackend());
    await page.auth.init();
    await page.runTimers();
    page.localStorage.setItem("gtscout_badge_notes", JSON.stringify({ "badge-1": "Private note" }));
    page.emit("TOKEN_REFRESHED", null);
    await page.runTimers();
    assert.equal(page.auth.isSignedIn(), false);
    assert.equal(page.storage.has("gtscout_badge_notes"), false);
});

test("logout on another page clears private caches but preserves preferences and public recipes", async () => {
    const backend = createBackend();
    const privateKeys = ["gtscout_planering", "gtscout_badge_notes", "gtscout_custom_activities", "gtscout_custom_badge_activities", "gtscout_arrangemang", "gtscout_scouts"];
    const storage = new Map([...privateKeys, "gtscout_show_meetings", "gtscout_kokbok_recept"].map(key => [key, "cached"]));
    const firstPage = createPage(backend, storage);
    const secondPage = createPage(backend, storage);
    await firstPage.auth.init();
    await secondPage.auth.init();
    await firstPage.runTimers();
    await secondPage.runTimers();
    await firstPage.auth.signOut();
    assert.equal(firstPage.auth.isSignedIn(), false);
    await secondPage.runTimers();
    assert.equal(secondPage.auth.isSignedIn(), false);
    assert.equal(secondPage.auth.getProfile(), null);
    privateKeys.forEach(key => assert.equal(storage.has(key), false));
    assert.equal(storage.get("gtscout_show_meetings"), "cached");
    assert.equal(storage.get("gtscout_kokbok_recept"), "cached");
});

test("queued token refresh cannot undo logout", async () => {
    const page = createPage(createBackend());
    await page.auth.init();
    await page.runTimers();
    page.emit("TOKEN_REFRESHED", leaderSession);
    await page.auth.signOut();
    await page.runTimers();
    assert.equal(page.auth.isSignedIn(), false);
    assert.equal(page.auth.getState().karId, null);
});

test("a late profile response cannot restore permissions after logout", async () => {
    const backend = createBackend();
    const page = createPage(backend);
    await page.auth.init();
    await page.runTimers();
    backend.pending = { table: "profiles", ...deferred() };
    page.emit("TOKEN_REFRESHED", leaderSession);
    const refresh = page.runTimers();
    await page.auth.signOut();
    backend.pending.resolve({ data: leaderProfile });
    await refresh;
    await page.runTimers();
    assert.equal(page.auth.isSignedIn(), false);
    assert.equal(page.auth.isLeader(), false);
    assert.equal(page.auth.getState().karId, null);
});

test("logout clears cached arrangements even while the first reload is pending", async () => {
    const backend = createBackend();
    const page = createPage(backend);
    await page.auth.init();
    await page.runTimers();
    const cached = { id: "arrangement-1", title: "Private arrangement", start_date: "2026-10-08" };
    page.localStorage.setItem("gtscout_arrangemang", JSON.stringify([cached]));
    backend.pending = { table: "arrangemang", ...deferred() };
    page.load("arrangemang-sync.js");
    const sync = page.window.GTScoutArrangements;
    sync.init({ onChange() {} });
    assert.equal(sync.getAll().length, 1);
    await page.auth.signOut();
    assert.equal(sync.getAll().length, 0);
    backend.pending.resolve({ data: [{ id: cached.id, data: cached }] });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(sync.getAll().length, 0);
});

test("arrangement sync reports loading until fetched items are available", async () => {
    const backend = createBackend();
    const page = createPage(backend);
    await page.auth.init();
    await page.runTimers();
    const response = deferred();
    backend.pending = { table: "arrangemang", ...response };
    page.load("arrangemang-sync.js");
    const sync = page.window.GTScoutArrangements;
    const states = [];
    sync.init({ onChange: () => states.push({ ...sync.getSyncState(), count: sync.getAll().length }) });
    assert.equal(sync.getSyncState().loading, true);
    assert.equal(sync.getSyncState().error, false);
    response.resolve({ data: [
        { id: "arrangement-1", data: { title: "First", start_date: "2026-10-08" } },
        { id: "arrangement-2", data: { title: "Second", start_date: "2026-10-09" } }
    ] });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(sync.getSyncState().loading, false);
    assert.equal(sync.getAll().length, 2);
    assert.equal(states.at(-1).loading, false);
    assert.equal(states.at(-1).count, 2);
});

test("queued planning and note saves do not transfer to the next login", async () => {
    const backend = createBackend();
    const page = createPage(backend);
    await page.auth.init();
    await page.runTimers();
    page.load("planering-sync.js");
    page.load("notes-sync.js");
    page.window.GTScoutPlanningSync.init({ getGroups: () => [], applyGroups() {} });
    page.window.GTScoutNotes.init({ onChange() {} });
    await new Promise(resolve => setImmediate(resolve));
    page.window.GTScoutPlanningSync.scheduleSave([{ id: "old-planning" }]);
    page.window.GTScoutNotes.scheduleSave("badge-1", "Old private note");
    await page.auth.signOut();
    page.emit("SIGNED_IN", { user: { id: "leader-2", email: "other@example.test" } });
    await page.runTimers();
    assert.equal(backend.requests.some(request => request.operation === "upsert"), false);
});

const localDialogCases = [
    {
        filename: "notes-sync.js", moduleName: "GTScoutNotes", table: "badge_notes", key: "gtscout_badge_notes",
        local: { "badge-new": "Local note", "badge-conflict": "Local conflict", "badge-same": "Same" },
        remote: [
            { badge_id: "badge-conflict", note: "Remote conflict" },
            { badge_id: "badge-same", note: "Same" },
            { badge_id: "remote", note: "Remote only" }
        ],
        titles: ["Elda", "Bada"]
    },
    {
        filename: "kokbok-sync.js", moduleName: "GTScoutCookbook", table: "kokbok_recept", key: "gtscout_kokbok_recept",
        local: [{ id: "local-new", namn: "Pinnbröd", kategori: "Bröd", portioner: 8, local_only: true }],
        remote: [{ id: "remote", namn: "Soppa", kar_id: "kar-1" }],
        titles: ["Pinnbröd"], detail: "Bröd · 8 portioner"
    },
    {
        filename: "activities-sync.js", moduleName: "GTScoutActivities", table: "aktiviteter", key: "gtscout_custom_activities",
        local: [{ id: "egen-new", namn: "Repstafett", kategori: "Lek", malgrupp: ["Spårare"] }],
        remote: [{ id: "remote", namn: "Remote activity", kar_id: "kar-1" }],
        titles: ["Repstafett"], detail: "Lek · Spårare"
    },
    {
        filename: "arrangemang-sync.js", moduleName: "GTScoutArrangements", table: "arrangemang", key: "gtscout_arrangemang",
        local: [{ id: "local-new", title: "Hajk", start_date: "2026-10-08", end_date: "2026-10-09", local_only: true }],
        remote: [{ id: "remote", data: { title: "Remote camp", start_date: "2026-11-08" } }],
        titles: ["Hajk"], detail: "2026-10-08 – 2026-10-09"
    },
    {
        filename: "planering-sync.js", moduleName: "GTScoutPlanningSync", table: "planeringar", key: "gtscout_planering",
        local: [{ id: "local-new", name: "Spårarna", year: 2026, term: "HT", local_only: true }],
        remote: [{ id: "remote", data: { name: "Remote planning" } }],
        titles: ["Spårarna"], detail: "2026 · HT"
    },
    {
        filename: "arshjul-sync.js", moduleName: "GTScoutYearWheelSync", table: "arshjul", key: "gtscout_arshjul",
        local: [{ id: "local-new", name: "Kårens årshjul", rings: [{ id: "ring" }], events: [], local_only: true }],
        remote: [{ id: "remote", name: "Remote wheel", data: { rings: [], events: [] } }],
        titles: ["Kårens årshjul"], detail: "Ringar: 1 · Händelser: 0"
    }
];

for (const spec of localDialogCases) {
    for (const action of ["cancel", "delete", "upload"]) {
        test(`${spec.moduleName} lists affected local data and honors ${action} without changing other database posts`, async () => {
            const backend = createBackend();
            const page = createPage(backend);
            await page.auth.init();
            await page.runTimers();
            page.storage.set(spec.key, JSON.stringify(spec.local));
            backend.pending = { table: spec.table, promise: Promise.resolve({ data: spec.remote }) };
            const dialogs = [];
            page.window.GTScoutLocalChanges.confirm = async config => { dialogs.push(config); return action; };
            let groups = structuredClone(spec.local);
            page.load(spec.filename);
            const sync = page.window[spec.moduleName];
            sync.init({
                getGroups: () => groups,
                applyGroups: value => { groups = value; page.storage.set(spec.key, JSON.stringify(value)); },
                getBadges: async () => [
                    { id: "badge-new", namn: "Elda" }, { id: "badge-conflict", namn: "Bada" }
                ],
                onChange() {}
            });
            await new Promise(resolve => setImmediate(resolve));
            await page.runTimers();
            assert.equal(dialogs.length, 1);
            assert.deepEqual(Array.from(dialogs[0].items, item => item.title), spec.titles);
            if (spec.detail) assert.equal(dialogs[0].items[0].detail, spec.detail);
            if (spec.moduleName === "GTScoutNotes") {
                assert.equal(dialogs[0].items[0].text, "Local note");
                assert.equal(dialogs[0].items[1].remoteText, "Remote conflict");
            }
            const writes = backend.requests.filter(request => request.table === spec.table && request.operation === "upsert");
            assert.equal(writes.length > 0, action === "upload");
            assert.equal(backend.requests.some(request => request.table === spec.table && request.operation === "delete"), false);
            const stored = JSON.parse(page.storage.get(spec.key));
            if (spec.moduleName === "GTScoutNotes") {
                assert.equal(stored["badge-new"], action === "delete" ? undefined : "Local note");
                assert.equal(stored["badge-conflict"], action === "delete" ? "Remote conflict" : "Local conflict");
                assert.equal(stored["badge-same"], "Same");
                assert.equal(stored.remote, "Remote only");
                if (action === "upload") assert.deepEqual(Array.from(writes[0].rows, row => row.badge_id), ["badge-new", "badge-conflict"]);
            } else {
                assert.ok(stored.some(item => item.id === "remote"));
                assert.equal(stored.some(item => item.id === spec.local[0].id), action !== "delete");
                if (action === "upload") {
                    const rows = writes.flatMap(write => [write.rows].flat());
                    assert.deepEqual(rows.map(row => row.id), [spec.local[0].id]);
                }
            }
        });
    }
}

test("read-only members retain local badge notes and recipes without an upload dialog", async () => {
    for (const spec of localDialogCases.filter(spec => ["GTScoutNotes", "GTScoutCookbook"].includes(spec.moduleName))) {
        const backend = createBackend(leaderSession, { ...leaderProfile, role: "gast" });
        const page = createPage(backend);
        await page.auth.init();
        await page.runTimers();
        page.storage.set(spec.key, JSON.stringify(spec.local));
        backend.pending = { table: spec.table, promise: Promise.resolve({ data: spec.remote }) };
        page.window.GTScoutLocalChanges.confirm = async () => assert.fail("Read-only members cannot upload");
        page.load(spec.filename);
        page.window[spec.moduleName].init({ onChange() {} });
        await new Promise(resolve => setImmediate(resolve));
        const stored = JSON.parse(page.storage.get(spec.key));
        if (spec.moduleName === "GTScoutNotes") assert.equal(stored["badge-new"], "Local note");
        else assert.ok(stored.some(item => item.id === "local-new"));
        assert.equal(backend.requests.some(request => request.operation === "upsert"), false);
    }
});

test("cookbook offers retained guest recipes when the user signs in on the same page", async () => {
    const page = createPage(createBackend(null));
    await page.auth.init();
    await page.runTimers();
    page.storage.set("gtscout_kokbok_recept", JSON.stringify([{ id: "guest-recipe", namn: "Pinnbröd" }]));
    const dialogs = [];
    page.window.GTScoutLocalChanges.confirm = async config => { dialogs.push(config); return "cancel"; };
    page.load("kokbok-sync.js");
    page.window.GTScoutCookbook.init({ onChange() {} });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(dialogs.length, 0);
    assert.equal(page.window.GTScoutCookbook.getAll()[0].namn, "Pinnbröd");
    await page.auth.signIn("leader@example.test", "test-password");
    await page.runTimers();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(dialogs.length, 1);
    assert.equal(dialogs[0].items[0].title, "Pinnbröd");
});

test("activities ask once when INITIAL_SESSION and token refresh repeat the same login", async () => {
    const page = createPage(createBackend());
    await page.auth.init();
    page.storage.set("gtscout_custom_activities", JSON.stringify([{ id: "egen-new", namn: "Repstafett" }]));
    const dialogs = [];
    page.window.GTScoutLocalChanges.confirm = async config => { dialogs.push(config); return "cancel"; };
    page.load("activities-sync.js");
    page.window.GTScoutActivities.init({ onChange() {} });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(dialogs.length, 1);
    await page.runTimers();
    await new Promise(resolve => setImmediate(resolve));
    page.emit("TOKEN_REFRESHED", leaderSession);
    await page.runTimers();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(dialogs.length, 1);
});

test("kept dialog decisions are cleared at logout and when session restoration confirms no login", async () => {
    for (const signedIn of [false, true]) {
        const sessionStorage = new Map([["gtscout_local_changes_kept", "remembered choices"]]);
        const page = createPage(createBackend(signedIn ? leaderSession : null), new Map(), sessionStorage);
        await page.auth.init();
        await page.runTimers();
        if (signedIn) {
            assert.equal(sessionStorage.has("gtscout_local_changes_kept"), true);
            await page.auth.signOut();
        }
        assert.equal(sessionStorage.has("gtscout_local_changes_kept"), false);
    }
});

for (const confirmLogout of [false, true]) {
    test(`logout warning ${confirmLogout ? "permits confirmed data loss" : "can be cancelled without clearing data or the login"}`, async () => {
        const page = createPage(createBackend());
        await page.auth.init();
        await page.runTimers();
        const data = new Map([
            ["gtscout_badge_notes", JSON.stringify({ "badge-1": "Keep my note" })],
            ["gtscout_badge_notes_unsynced", JSON.stringify(["badge-1"])],
            ["gtscout_custom_activities", JSON.stringify([{ id: "egen-1", namn: "Local game" }, { id: "remote", kar_id: "kar-1" }])],
            ["gtscout_arrangemang", JSON.stringify([{ id: "local", local_only: true }])],
            ["gtscout_planering", JSON.stringify([{ id: "local", local_only: true }])],
            ["gtscout_kokbok_recept", JSON.stringify([{ id: "local", namn: "Public recipe", local_only: true }])],
            ["gtscout_arshjul", JSON.stringify([{ id: "local", local_kar_id: "kar-1", local_only: true }])]
        ]);
        data.forEach((value, key) => page.storage.set(key, value));
        let warning = "";
        page.window.confirm = message => { warning = message; return confirmLogout; };
        await page.auth.signOut();
        assert.match(warning, /Märkesanteckningar: 1/);
        assert.match(warning, /Aktiviteter: 1/);
        assert.match(warning, /Arrangemang: 1/);
        assert.match(warning, /Planeringar: 1/);
        assert.match(warning, /Behåll lokalt/);
        assert.match(warning, /kan inte återställas/);
        assert.doesNotMatch(warning, /Recept|Årshjul/);
        assert.equal(page.auth.isSignedIn(), !confirmLogout);
        if (!confirmLogout) {
            data.forEach((value, key) => assert.equal(page.storage.get(key), value));
            assert.equal(page.auth.getState().karId, "kar-1");
        } else {
            assert.equal(page.storage.has("gtscout_badge_notes"), false);
            assert.equal(page.storage.has("gtscout_badge_notes_unsynced"), false);
            assert.equal(page.storage.has("gtscout_custom_activities"), false);
        }
        assert.equal(page.storage.get("gtscout_kokbok_recept"), data.get("gtscout_kokbok_recept"));
        assert.equal(page.storage.get("gtscout_arshjul"), data.get("gtscout_arshjul"));
    });
}

test("logout does not warn about verified database caches or local recipes and year wheels that remain stored", async () => {
    const page = createPage(createBackend());
    await page.auth.init();
    await page.runTimers();
    page.storage.set("gtscout_badge_notes", JSON.stringify({ "badge-1": "Synced note" }));
    page.storage.set("gtscout_badge_notes_unsynced", "[]");
    page.storage.set("gtscout_custom_activities", JSON.stringify([{ id: "remote", kar_id: "kar-1" }]));
    page.storage.set("gtscout_arrangemang", JSON.stringify([{ id: "remote", local_only: false }]));
    page.storage.set("gtscout_planering", JSON.stringify([{ id: "remote", local_only: false }]));
    page.storage.set("gtscout_scouts", JSON.stringify([{ id: "remote", kar_id: "kar-1" }]));
    page.storage.set("gtscout_kokbok_recept", JSON.stringify([{ id: "local", local_only: true }]));
    page.storage.set("gtscout_arshjul", JSON.stringify([{ id: "local", local_only: true }]));
    page.window.confirm = () => assert.fail("Synced caches must not cause a warning");
    await page.auth.signOut();
    assert.equal(page.auth.isSignedIn(), false);
});

test("notes retained at login warn about data loss even when logout occurs on another module", async () => {
    const backend = createBackend();
    const page = createPage(backend);
    await page.auth.init();
    await page.runTimers();
    page.storage.set("gtscout_badge_notes", JSON.stringify({ "badge-1": "Guest note" }));
    page.load("notes-sync.js");
    page.window.GTScoutNotes.init({ onChange() {} });
    await new Promise(resolve => setImmediate(resolve));
    const anotherModule = createPage(backend, page.storage);
    await anotherModule.auth.init();
    await anotherModule.runTimers();
    let warning = "";
    anotherModule.window.confirm = message => { warning = message; return false; };
    await anotherModule.auth.signOut();
    assert.match(warning, /Märkesanteckningar: 1 osynkade ändringar/);
    assert.equal(anotherModule.auth.isSignedIn(), true);
    assert.equal(page.storage.get("gtscout_badge_notes"), JSON.stringify({ "badge-1": "Guest note" }));
});

for (const links of [{}, { "badge-1": [] }]) {
    test(`logout does not warn or query the database for empty activity links ${JSON.stringify(links)}`, async () => {
        const backend = createBackend();
        const page = createPage(backend);
        await page.auth.init();
        await page.runTimers();
        page.storage.set("gtscout_custom_badge_activities", JSON.stringify(links));
        page.window.confirm = () => assert.fail("Empty activity links must not cause a warning");
        await page.auth.signOut();
        assert.equal(page.auth.isSignedIn(), false);
        assert.equal(backend.requests.some(request => request.table === "badge_activities"), false);
    });
}

for (const missing of [false, true]) {
    test(`logout ${missing ? "warns only about missing" : "does not warn about saved"} activity links on another page`, async () => {
        const backend = createBackend();
        const page = createPage(backend);
        await page.auth.init();
        await page.runTimers();
        const links = JSON.stringify({ "badge-1": ["saved", "saved"], "badge-2": ["saved"] });
        page.storage.set("gtscout_custom_badge_activities", links);
        const response = deferred();
        backend.pending = { table: "badge_activities", ...response };
        response.resolve({ data: [
            { badge_id: "badge-1", activity_id: "saved" },
            ...(missing ? [] : [{ badge_id: "badge-2", activity_id: "saved" }])
        ] });
        let warning = "";
        page.window.confirm = message => { warning = message; return false; };
        await page.auth.signOut();
        assert.equal(page.auth.isSignedIn(), missing);
        if (missing) {
            assert.match(warning, /Aktivitetskopplingar: 1 lokala poster/);
            assert.doesNotMatch(warning, /synkstatus kunde inte kontrolleras/);
            assert.equal(page.storage.get("gtscout_custom_badge_activities"), links);
            page.window.confirm = () => true;
            await page.auth.signOut();
        } else {
            assert.equal(warning, "");
        }
        assert.equal(page.auth.isSignedIn(), false);
        assert.equal(page.storage.has("gtscout_custom_badge_activities"), false);
    });
}

for (const value of ["{", "[]", '{"badge-1":"invalid"}', '{"badge-1":[null]}', '{"badge-1":["activity-1"]}']) {
    test(`logout retains a precautionary warning for invalid or unverifiable activity links ${value}`, async () => {
        const backend = createBackend();
        const page = createPage(backend);
        await page.auth.init();
        await page.runTimers();
        page.storage.set("gtscout_custom_badge_activities", value);
        const response = deferred();
        backend.pending = { table: "badge_activities", ...response };
        response.resolve({ error: { message: "Network unavailable" } });
        let warning = "";
        page.window.confirm = message => { warning = message; return false; };
        await page.auth.signOut();
        assert.match(warning, /Aktivitetskopplingar: synkstatus kunde inte kontrolleras/);
        assert.equal(page.auth.isSignedIn(), true);
        assert.equal(page.storage.get("gtscout_custom_badge_activities"), value);
    });
}

test("logging out after loading activities does not warn about their empty link cache", async () => {
    const page = createPage(createBackend());
    await page.auth.init();
    await page.runTimers();
    page.load("activities-sync.js");
    await page.window.GTScoutActivities.ensureLoaded();
    assert.equal(page.storage.get("gtscout_custom_badge_activities"), "{}");
    page.window.confirm = () => assert.fail("Loading activities must not create a logout warning");
    await page.auth.signOut();
    assert.equal(page.auth.isSignedIn(), false);
});

test("a pending activity-link check cannot log out a changed auth context", async () => {
    const backend = createBackend();
    const page = createPage(backend);
    await page.auth.init();
    await page.runTimers();
    page.storage.set("gtscout_custom_badge_activities", '{"badge-1":["activity-1"]}');
    const response = deferred();
    backend.pending = { table: "badge_activities", ...response };
    page.window.confirm = () => assert.fail("Stale logout must not show a warning");
    const logout = page.auth.signOut();
    page.emit("SIGNED_OUT", null);
    await page.runTimers();
    await page.auth.signIn("leader@example.test", "password");
    await page.runTimers();
    response.resolve({ data: [] });
    await logout;
    assert.equal(page.auth.isSignedIn(), true);
});

test("a successful note save clears its warning while a failed save retains it", async () => {
    for (const fails of [false, true]) {
        const backend = createBackend();
        const page = createPage(backend);
        await page.auth.init();
        await page.runTimers();
        page.load("notes-sync.js");
        const notes = page.window.GTScoutNotes;
        notes.init({ onChange() {} });
        await new Promise(resolve => setImmediate(resolve));
        page.storage.set("gtscout_badge_notes", JSON.stringify({ "badge-1": "New note" }));
        notes.scheduleSave("badge-1", "New note");
        if (fails) backend.pending = { table: "badge_notes", promise: Promise.resolve({ error: { code: "42501", message: "Denied" } }) };
        await page.runTimers();
        assert.deepEqual(JSON.parse(page.storage.get("gtscout_badge_notes_unsynced")), fails ? ["badge-1"] : []);
        let warned = false;
        page.window.confirm = () => { warned = true; return false; };
        await page.auth.signOut();
        assert.equal(warned, fails);
        assert.equal(page.auth.isSignedIn(), fails);
    }
});

test("guest note changes immediately notify badge views when the local label appears and disappears", async () => {
    const page = createPage(createBackend(null));
    await page.auth.init();
    await page.runTimers();
    page.load("notes-sync.js");
    const notes = page.window.GTScoutNotes;
    const renderedLabels = [];
    notes.init({ onChange: () => renderedLabels.push(notes.isLocalOnly("badge-1")) });
    renderedLabels.length = 0;
    page.storage.set("gtscout_badge_notes", JSON.stringify({ "badge-1": "Guest note" }));
    notes.scheduleSave("badge-1", "Guest note");
    assert.deepEqual(renderedLabels, [true]);
    page.storage.set("gtscout_badge_notes", "{}");
    notes.scheduleSave("badge-1", "");
    assert.deepEqual(renderedLabels, [true, false]);
    assert.equal(notes.isLocalOnly("badge-1"), false);
});

test("logout removes both the retained note and its local label in the notified view", async () => {
    const page = createPage(createBackend());
    await page.auth.init();
    await page.runTimers();
    page.storage.set("gtscout_badge_notes", JSON.stringify({ "badge-1": "Kept note" }));
    page.load("notes-sync.js");
    const notes = page.window.GTScoutNotes;
    const renderedLabels = [];
    notes.init({ onChange: () => renderedLabels.push(notes.isLocalOnly("badge-1")) });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(notes.isLocalOnly("badge-1"), true);
    await page.auth.signOut();
    assert.equal(notes.isLocalOnly("badge-1"), false);
    assert.equal(renderedLabels.at(-1), false);
});

test("a note stays locally labelled until its database write is confirmed", async () => {
    const backend = createBackend();
    const page = createPage(backend);
    await page.auth.init();
    await page.runTimers();
    page.load("notes-sync.js");
    const notes = page.window.GTScoutNotes;
    const renderedLabels = [];
    notes.init({ onChange: () => renderedLabels.push(notes.isLocalOnly("badge-1")) });
    await new Promise(resolve => setImmediate(resolve));
    page.storage.set("gtscout_badge_notes", JSON.stringify({ "badge-1": "New note" }));
    notes.scheduleSave("badge-1", "New note");
    assert.equal(renderedLabels.at(-1), true);
    const write = deferred();
    backend.pending = { table: "badge_notes", ...write };
    const saving = page.runTimers();
    assert.equal(notes.isLocalOnly("badge-1"), true);
    write.resolve({ data: [] });
    await saving;
    assert.equal(notes.isLocalOnly("badge-1"), false);
    assert.equal(renderedLabels.at(-1), false);
});

test("read-only members see only unsynced notes labelled as local", async () => {
    const backend = createBackend(leaderSession, { ...leaderProfile, role: "gast" });
    const page = createPage(backend);
    await page.auth.init();
    await page.runTimers();
    backend.pending = { table: "badge_notes", promise: Promise.resolve({ data: [{ badge_id: "synced", note: "Remote note" }] }) };
    page.storage.set("gtscout_badge_notes", JSON.stringify({ synced: "Remote note", local: "Local note" }));
    page.load("notes-sync.js");
    const notes = page.window.GTScoutNotes;
    notes.init({ onChange() {} });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(notes.isLocalOnly("synced"), false);
    assert.equal(notes.isLocalOnly("local"), true);
});

test("note and sync-status storage changes refresh badge views in another tab", async () => {
    const page = createPage(createBackend());
    await page.auth.init();
    await page.runTimers();
    page.load("notes-sync.js");
    const notes = page.window.GTScoutNotes;
    const renderedLabels = [];
    notes.init({ onChange: () => renderedLabels.push(notes.isLocalOnly("badge-1")) });
    await new Promise(resolve => setImmediate(resolve));
    page.storage.set("gtscout_badge_notes", JSON.stringify({ "badge-1": "Local note" }));
    page.storage.set("gtscout_badge_notes_unsynced", JSON.stringify(["badge-1"]));
    page.emitStorage("gtscout_badge_notes");
    assert.equal(renderedLabels.at(-1), true);
    page.storage.set("gtscout_badge_notes_unsynced", "[]");
    page.emitStorage("gtscout_badge_notes_unsynced");
    assert.equal(renderedLabels.at(-1), false);
    page.storage.delete("gtscout_badge_notes");
    page.emitStorage("gtscout_badge_notes");
    assert.equal(renderedLabels.at(-1), false);
});

test("queued planning and scout writes warn until the database confirms them", async () => {
    for (const [filename, moduleName, flag] of [
        ["planering-sync.js", "GTScoutPlanningSync", "gtscout_planering_unsynced"],
        ["scouts-sync.js", "GTScoutScouts", "gtscout_scouts_unsynced"]
    ]) {
        const page = createPage(createBackend());
        await page.auth.init();
        await page.runTimers();
        page.load(filename);
        const sync = page.window[moduleName];
        sync.init({ getGroups: () => [], applyGroups() {}, onChange() {} });
        await new Promise(resolve => setImmediate(resolve));
        if (moduleName === "GTScoutPlanningSync") sync.scheduleSave([]);
        else sync.add({ id: "scout-1", namn: "Testscout", fodelsear: 2015 });
        assert.ok(page.storage.get(flag));
        let warned = false;
        page.window.confirm = () => { warned = true; return false; };
        await page.auth.signOut();
        assert.equal(warned, true);
        assert.equal(page.auth.isSignedIn(), true);
        await page.runTimers();
        assert.equal(page.storage.has(flag), false);
        page.window.confirm = () => assert.fail("Confirmed writes must no longer warn");
        await page.auth.signOut();
        assert.equal(page.auth.isSignedIn(), false);
    }
});

test("a completed earlier save cannot clear the warning for newer local changes", async () => {
    for (const [filename, moduleName, table, flag] of [
        ["notes-sync.js", "GTScoutNotes", "badge_notes", "gtscout_badge_notes_unsynced"],
        ["planering-sync.js", "GTScoutPlanningSync", "planeringar", "gtscout_planering_unsynced"],
        ["scouts-sync.js", "GTScoutScouts", "scouts", "gtscout_scouts_unsynced"]
    ]) {
        const backend = createBackend();
        const page = createPage(backend);
        await page.auth.init();
        await page.runTimers();
        page.load(filename);
        const sync = page.window[moduleName];
        sync.init({ getGroups: () => [], applyGroups() {}, onChange() {} });
        await new Promise(resolve => setImmediate(resolve));
        const change = value => {
            if (moduleName === "GTScoutNotes") {
                page.storage.set("gtscout_badge_notes", JSON.stringify({ "badge-1": value }));
                sync.scheduleSave("badge-1", value);
            } else if (moduleName === "GTScoutPlanningSync") {
                sync.scheduleSave([{ id: "plan-1", name: value }]);
            } else {
                sync.add({ id: value, namn: value, fodelsear: 2015 });
            }
        };
        change("First");
        const first = deferred();
        backend.pending = { table, ...first };
        const saving = page.runTimers();
        change("Second");
        const latestMarker = page.storage.get(flag);
        first.resolve({ data: [] });
        await saving;
        assert.equal(page.storage.get(flag), latestMarker);
        let warned = false;
        page.window.confirm = () => { warned = true; return false; };
        await page.auth.signOut();
        assert.equal(warned, true);
        assert.equal(page.auth.isSignedIn(), true);
        await page.runTimers();
        if (moduleName === "GTScoutNotes") assert.equal(page.storage.get(flag), "[]");
        else assert.equal(page.storage.has(flag), false);
    }
});

for (const spec of localDialogCases) {
    test(`${spec.moduleName} ignores an upload decision returned after logout`, async () => {
        const backend = createBackend();
        const page = createPage(backend);
        await page.auth.init();
        await page.runTimers();
        page.storage.set(spec.key, JSON.stringify(spec.local));
        backend.pending = { table: spec.table, promise: Promise.resolve({ data: spec.remote }) };
        const decision = deferred();
        page.window.GTScoutLocalChanges.confirm = () => decision.promise;
        page.load(spec.filename);
        const sync = page.window[spec.moduleName];
        sync.init({
            getGroups: () => spec.local,
            applyGroups: groups => page.storage.set(spec.key, JSON.stringify(groups)),
            getBadges: async () => [],
            onChange() {}
        });
        await new Promise(resolve => setImmediate(resolve));
        await page.auth.signOut();
        await page.runTimers();
        decision.resolve("upload");
        await new Promise(resolve => setImmediate(resolve));
        await page.runTimers();
        assert.equal(backend.requests.some(request => request.operation === "upsert"), false);
        if (spec.moduleName === "GTScoutActivities") {
            assert.ok(backend.requests.some(request => request.table === "aktiviteter" && request.operation === "select"),
                "The cancelled activity load must restart for the current auth context");
        }
    });
}

for (const [filename, moduleName, table, key, row] of [
    ["planering-sync.js", "GTScoutPlanningSync", "planeringar", "gtscout_planering", { id: "planning-1", data: { name: "Private planning" } }],
    ["arrangemang-sync.js", "GTScoutArrangements", "arrangemang", "gtscout_arrangemang", { id: "arrangement-1", data: { title: "Private arrangement", start_date: "2026-10-08" } }],
    ["notes-sync.js", "GTScoutNotes", "badge_notes", "gtscout_badge_notes", { badge_id: "badge-1", note: "Private note" }],
    ["scouts-sync.js", "GTScoutScouts", "scouts", "gtscout_scouts", { id: "scout-1", namn: "Private scout", fodelsear: 2015 }]
]) {
    test(`${moduleName} ignores a database response received after logout`, async () => {
        const backend = createBackend();
        const page = createPage(backend);
        await page.auth.init();
        await page.runTimers();
        backend.pending = { table, ...deferred() };
        page.load(filename);
        const sync = page.window[moduleName];
        sync.init({
            getGroups: () => [],
            applyGroups: groups => page.localStorage.setItem(key, JSON.stringify(groups)),
            onChange() {}
        });
        await page.auth.signOut();
        await page.runTimers();
        backend.pending.resolve({ data: [row] });
        await new Promise(resolve => setImmediate(resolve));
        assert.ok(!page.storage.get(key)?.includes("Private"), "Private data reappeared after logout");
    });
}