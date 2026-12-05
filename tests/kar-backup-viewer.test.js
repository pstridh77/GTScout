const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { webcrypto } = require("node:crypto");

const source = fs.readFileSync(path.join(__dirname, "..", "js", "kar-backup-viewer.js"), "utf8");
const diffSource = fs.readFileSync(path.join(__dirname, "..", "js", "kar-backup-diff.js"), "utf8");
const recurrenceSource = fs.readFileSync(path.join(__dirname, "..", "js", "arshjul-recurrence.js"), "utf8");
const wheelSource = fs.readFileSync(path.join(__dirname, "..", "js", "arshjul.js"), "utf8");
const tables = [
    "planeringar", "badge_notes", "aktiviteter", "custom_badges", "badge_activities",
    "scouts", "scout_badges", "arrangemang", "arshjul", "kar_arshjul_settings",
    "kokbok_recept", "kokbok_recept_kategorier", "planerade_lagerbal"
];

class Element {
    constructor(tag = "div") {
        this.tag = tag;
        this.children = [];
        this.handlers = {};
        this.textContent = "";
        this.value = "";
        this.files = [];
        this.hidden = false;
        this.disabled = false;
        this.checked = false;
        this.classList = { toggle() {} };
    }
    appendChild(child) { this.children.push(child); return child; }
    replaceChildren(...children) { this.children = children; }
    addEventListener(name, callback) { this.handlers[name] = callback; }
    async emit(name) { if (this.handlers[name]) await this.handlers[name]({ target: this }); }
    querySelectorAll(selector) {
        assert.equal(selector, "input[type=checkbox]");
        const found = [];
        const visit = element => {
            if (element.tag === "input" && element.type === "checkbox") found.push(element);
            element.children.forEach(visit);
        };
        visit(this);
        return found;
    }
}

function fixture() {
    const data = { kar: { id: "source-kar", namn: "Källa" }, tables: Object.fromEntries(tables.map(table => [table, []])) };
    data.tables.aktiviteter.push({ id: "old-activity", namn: "<img onerror=alert(1)>", kar_id: "source-kar" });
    data.tables.kokbok_recept.push({ id: "old-recipe", namn: "Soppa", kar_id: "source-kar" });
    data.tables.kokbok_recept_kategorier.push({ recept_id: "old-recipe", kategori: "Mat" });
    data.tables.planerade_lagerbal.push({
        id: "old-campfire", kar_id: "source-kar",
        data: { title: "Lägerelden", items: [{ id: "missing-song", title: "Saknad sång" }, { id: "custom:1", title: "Egen titel" }] }
    });
    data.tables.badge_activities.push({ badge_id: "hitta", activity_id: "old-activity" });
    data.tables.planeringar.push({ id: "old-planning", name: "Vårtermin", data: { activities: ["old-activity"] } });
    return { data };
}

function wheelFixture() {
    const data = fixture();
    data.data.tables.arshjul.push({
        id: "old-wheel", kar_id: "source-kar", name: "Kårens hjul", share_token: "old-token",
        data: {
            id: "old-wheel", name: "Kårens hjul", share_token: "old-token", start_month: 8, schema_version: 7, recurrence_format: 2,
            rings: [
                { id: "parent", name: "Kåren", color: "#123456", sync_arrangements: true },
                { id: "child", name: "Styrelsen", parent_id: "parent", sync_meetings_from_department: true,
                    sync_from_wheel: { wheel_id: "other-wheel", ring_ids: ["other-ring"] } }
            ],
            events: [
                { id: "event", ring_id: "parent", title: "Läger", start_date: "2026-01-01", end_date: "2026-01-02",
                    source_arrangement_id: "arrangement", checklist: [{ id: "task", text: "Boka", responsible: "Ledare", done: true }] },
                { id: "series", ring_id: "child", title: "Möte", start_date: "2026-02-01", end_date: "2026-02-01",
                    source_planning_id: "planning", source_meeting_id: "meeting", source_wheel_id: "other-wheel",
                    source_wheel_event_id: "other-event", source_wheel_ring_id: "other-ring",
                    recurrence: { type: "monthly_date", day: 1 }, exceptions: { "2026-03-01": { cancelled: true } },
                    checklist: [{ id: "task", text: "Planera", responsible: "", done: false }],
                    occurrence_checklists: { "2026-02-01": [{ id: "task", text: "Planera", responsible: "", done: true }] },
                    copied_from_id: "event" }
            ]
        }
    });
    return data;
}

function target(tables = {}) {
    return { data: { kar: { id: "target-kar" }, tables: {
        aktiviteter: [], kokbok_recept: [], kokbok_recept_kategorier: [], planerade_lagerbal: [], arshjul: [], arrangemang: [], ...tables
    } } };
}

function text(element) {
    return [element.textContent, ...element.children.map(text)].join("\n");
}

function comparisonLabel(card) {
    return card.children.find(child => child.className === "backup-viewer-match").children[0];
}

function harness(initial = fixture()) {
    const ids = ["Access", "Content", "File", "Source", "KarInfo", "Selection", "Search", "SelectAll", "Clear", "Compare", "CompareStatus",
        "Count", "Groups", "Warnings", "WarningList", "Import", "Abandon", "Status"];
    const elements = Object.fromEntries(ids.map(id => [id, new Element()]));
    let state = { signedIn: true, role: "admin", karId: "target-kar", karName: "Mål" };
    let listener;
    let response = { data: "imported" };
    let comparisonResponse = { data: { kar: { id: "target-kar" }, tables: {
        aktiviteter: [], kokbok_recept: [], kokbok_recept_kategorier: [], planerade_lagerbal: [], arshjul: [], arrangemang: []
    } } };
    let comparisonRequests = 0;
    let onCopy = null;
    let catalogResponse = { ok: true, json: async () => [
        { id: "hitta", namn: "Hitta" }, { id: "karta", namn: "Karta" }, { id: "varme", namn: "Värme" }
    ] };
    const requests = [];
    const client = {
        async rpc(method, args) {
            if (method === "export_kar_backup") { comparisonRequests++; return comparisonResponse; }
            requests.push({ method, args: structuredClone(args) });
            if (onCopy) onCopy(args);
            return response;
        }
    };
    const context = () => {
        if (!state.signedIn || state.role !== "admin" || !state.karId) throw new Error("Behörighet saknas.");
        return { karId: state.karId, userId: "user", client };
    };
    const window = {
        GTScoutKarBackup: {
            context,
            guard: saved => state.signedIn && state.role === "admin" && state.karId === saved.karId && saved.client === client,
            readBackup: async () => structuredClone(initial)
        },
        GTScoutAuth: { getState: () => state, onChange(callback) { listener = callback; callback(state); } },
        GTScoutSongCatalog: { load: async () => [{ id: "known-song" }], isCustomId: id => id.startsWith("custom:") },
        GTScoutSyncRetry: { withRetry: operation => operation() },
        confirm: () => true,
        addEventListener() {}
    };
    const jsContext = vm.createContext({
        window, document: {
            readyState: "complete",
            getElementById: id => elements[id.replace("backupViewer", "")],
            createElement: tag => new Element(tag)
        },
        crypto: webcrypto,
        fetch: async () => catalogResponse,
        console: { error() {} },
        Set, Map, JSON
    });
    vm.runInContext(diffSource, jsContext);
    vm.runInContext(recurrenceSource, jsContext);
    vm.runInContext(source, jsContext);
    return {
        elements, requests, window,
        setResponse(value) { response = value; },
        setCatalog(value) { catalogResponse = value; },
        setComparison(value) { comparisonResponse = value; },
        setOnCopy(value) { onCopy = value; },
        comparisonRequests() { return comparisonRequests; },
        setState(value) { state = { ...state, ...value }; listener(state); },
        async read() { elements.File.files = [{ name: "backup.json" }]; await elements.File.emit("change"); },
        card(label, index = 0) {
            const group = elements.Groups.children.find(item => item.children[0].textContent.startsWith(label));
            return group.children[index + 1];
        },
        checkbox(label, index = 0) {
            const group = elements.Groups.children.find(item => item.children[0].textContent.startsWith(label));
            return group.querySelectorAll("input[type=checkbox]")[index];
        }
    };
}

function normalizeArrangement(item) {
    const sync = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang-sync.js"), "utf8");
    const context = vm.createContext({
        crypto: webcrypto, window: {},
        DEPARTMENTS: ["Familjescouter", "Spårare", "Upptäckare", "Äventyrare", "Utmanare", "Rover", "Ledare"],
        TENT_TYPES: ["3-manna", "4-manna", "Y-Tält", "Militärtält"]
    });
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "participants.js"), "utf8"), context);
    vm.runInContext(sync.slice(sync.indexOf("    function normalizeParticipantCount"), sync.indexOf("    function readLocal()")), context);
    return context.normalize(item);
}

test("badge note comparison and import use existing targets without overwriting", async () => {
    const data = fixture();
    data.exported_at = "2026-03-01T10:00:00Z";
    data.data.tables.badge_notes.push(
        { badge_id: "hitta", note: "Källtext" },
        { badge_id: "karta", note: "Annan text" },
        { badge_id: "egen-old", note: "Egen text" },
        { badge_id: "varme", note: "Identisk" }
    );
    data.data.tables.custom_badges.push({ id: "egen-old", namn: "Eget märke" });
    const app = harness(data);
    app.setComparison(target({
        badge_notes: [
            { kar_id: "target-kar", badge_id: "karta", note: "Befintlig text" },
            { kar_id: "target-kar", badge_id: "varme", note: "Identisk" }
        ],
        custom_badges: [
            { kar_id: "target-kar", id: "egen-target", namn: "Eget märke", is_active: true },
            { kar_id: "target-kar", id: "egen-inactive", namn: "Inaktivt", is_active: false }
        ]
    }));
    await app.read();
    assert.match(text(app.card("Märkesanteckningar", 0)), /Anteckning saknas/);
    assert.match(text(app.card("Märkesanteckningar", 1)), /Annan text – importeras inte/);
    assert.match(text(app.card("Märkesanteckningar", 1)), /Befintlig text/);
    assert.match(text(app.card("Märkesanteckningar", 2)), /namnförslag: Eget märke/);
    assert.match(text(app.card("Märkesanteckningar", 3)), /Samma text – importeras inte/);
    assert.equal(app.checkbox("Märkesanteckningar", 1).disabled, true);
    const select = app.card("Märkesanteckningar", 2).children.find(item => item.tag === "label" && item.children.some(child => child.tag === "select")).children[0];
    assert.doesNotMatch(text(select), /Inaktivt/);
    select.value = "egen-target";
    await select.emit("change");
    for (const index of [0, 2]) {
        const input = app.checkbox("Märkesanteckningar", index);
        input.checked = true;
        await input.emit("change");
    }
    app.setResponse({ data: "imported_notes:1:1" });
    await app.elements.Import.emit("click");
    assert.deepEqual(app.requests[0].args.items.badge_notes, [
        { badge_id: "hitta", note: "[Från säkerhetskopia: Källa, 2026-03-01]\n\nKälltext" },
        { badge_id: "egen-target", note: "[Från säkerhetskopia: Källa, 2026-03-01]\n\nEgen text" }
    ]);
    assert.match(app.elements.Status.textContent, /1 importerade, 1 överhoppade/);
});

test("arrangements can be compared before selecting them for import", async () => {
    const data = fixture();
    data.data.tables.arrangemang.push({
        id: "arrangement", kar_id: "source-kar", title: "Hajk", share_token: "source-token",
        data: { id: "arrangement", title: "Hajk", notes: "Från backup", created_by: "old-user", share_token: "source-token" }
    });
    const app = harness(data);
    app.setComparison(target({ arrangemang: [{
        id: "arrangement", kar_id: "target-kar", title: "Hajk", share_token: "target-token",
        data: { id: "arrangement", title: "Hajk", notes: "Kårens text", created_by: "new-user", share_token: "target-token" }
    }] }));
    await app.read();
    const card = app.card("Arrangemang");
    assert.match(comparisonLabel(card).textContent, /Skillnader · samma ID/);
    assert.ok(app.checkbox("Arrangemang"));
    const detail = card.children.find(item => item.tag === "details");
    detail.open = true;
    await detail.emit("toggle");
    assert.match(text(detail), /Från backup/);
    assert.match(text(detail), /Kårens text/);
    assert.doesNotMatch(text(detail), /source-token|old-user/);
});

test("arrangement copies reconnect selected items and describe unresolved links", async () => {
    const data = fixture();
    data.data.tables.arrangemang.push({
        id: "original", kar_id: "source-kar", title: "Läger", start_date: "2026-06-01", end_date: "2026-06-02",
        status: "completed", share_token: "old",
        data: {
            id: "original", title: "Läger", start_date: "2026-06-01", end_date: "2026-06-02", status: "completed",
            notes: "Originaltext", experience: "Erfarenhet", checklist: [{ id: "check", text: "Boka", done: true }],
            agenda: [
                { id: "a", date: "2026-06-01", title: "Aktivitet", kind: "activity", source_type: "activity", source_id: "old-activity", recipe_ids: [] },
                { id: "b", date: "2026-06-01", title: "Mat", kind: "meal", source_type: "recipe", source_id: "old-recipe",
                    recipe_ids: ["old-recipe", "missing-recipe"], recipe_aliases: { "old-recipe": "Soppa", "missing-recipe": "Efterrätt" } }
            ],
            equipment: { items: [], excluded_activity_materials: [{ agenda_id: "a", index: 1 }], tents_by_department: {} }, responsibilities: []
        }
    });
    const app = harness(data);
    await app.read();
    for (const label of ["Aktiviteter", "Recept", "Arrangemang"]) {
        const input = app.checkbox(label);
        input.checked = true;
        await input.emit("change");
    }
    assert.match(text(app.elements.WarningList), /missing-recipe/);
    await app.elements.Import.emit("click");
    const items = app.requests[0].args.items;
    const copy = items.arrangemang[0];
    assert.notEqual(copy.id, "original");
    assert.equal(copy.title, "Läger (från backup)");
    assert.equal(copy.data.id, copy.id);
    assert.equal(copy.data.title, copy.title);
    assert.equal(copy.share_token, null);
    assert.equal(copy.data.status, "completed");
    assert.equal(copy.data.experience, "Erfarenhet");
    assert.equal(copy.data.checklist[0].done, true);
    assert.equal(copy.data.agenda[0].source_id, items.aktiviteter[0].id);
    assert.notEqual(copy.data.agenda[0].id, "a");
    assert.equal(copy.data.equipment.excluded_activity_materials[0].agenda_id, copy.data.agenda[0].id);
    assert.notEqual(copy.data.checklist[0].id, "check");
    assert.equal(copy.data.agenda[1].source_id, items.kokbok_recept[0].id);
    assert.deepEqual(copy.data.agenda[1].recipe_ids, [items.kokbok_recept[0].id]);
    assert.equal(copy.data.agenda[1].recipe_aliases[items.kokbok_recept[0].id], "Soppa");
    assert.match(copy.data.notes, /Originaltext/);
    assert.match(copy.data.notes, /missing-recipe \(Efterrätt\)/);
    assert.match(app.elements.Status.textContent, /kan inte kopplas säkert/);
});

test("arrangement import rejects unsupported contents rather than silently dropping them", async () => {
    const data = fixture();
    data.data.tables.arrangemang.push({
        id: "original", kar_id: "source-kar", title: "Läger", start_date: "2026-06-01", end_date: "2026-06-01",
        status: "planned", share_token: null,
        data: { id: "original", title: "Läger", start_date: "2026-06-01", end_date: "2026-06-01", status: "planned",
            agenda: [{ id: "a", date: "2026-06-01", title: "Post", kind: "program", future_field: "must not disappear" }] }
    });
    const app = harness(data);
    await app.read();
    const input = app.checkbox("Arrangemang");
    input.checked = true;
    await input.emit("change");
    await app.elements.Import.emit("click");
    assert.equal(app.requests.length, 0);
    assert.match(app.elements.Status.textContent, /okända fältet future_field/);
});

test("arrangement preserves long notes and records detached materials and legacy tents", async () => {
    const data = fixture();
    const notes = "A".repeat(2000);
    data.data.tables.arrangemang.push({
        id: "original", kar_id: "source-kar", title: "Läger", start_date: "2026-06-01", end_date: "2026-06-01",
        status: "planned", share_token: null,
        data: { id: "original", title: "Läger", start_date: "2026-06-01", end_date: "2026-06-01", status: "planned",
            notes, departments: ["Spårare"],
            agenda: [{ id: "a", date: "2026-06-01", title: "Post", kind: "activity", source_type: "activity", source_id: "missing" }],
            equipment: { items: [], tents_by_department: { "Spårare": ["3-manna", "Y-Tält"] },
                excluded_activity_materials: [{ agenda_id: "a", index: 2 }] } }
    });
    const app = harness(data);
    await app.read();
    const input = app.checkbox("Arrangemang");
    input.checked = true;
    await input.emit("change");
    await app.elements.Import.emit("click");
    const copy = app.requests[0].args.items.arrangemang[0].data;
    assert.ok(copy.notes.startsWith(notes));
    assert.match(copy.notes, /aktivitet missing/);
    assert.match(copy.notes, /Materialundantag för programpunkt a: index 2/);
    assert.deepEqual(copy.equipment.excluded_activity_materials, []);
    assert.deepEqual(copy.equipment.tents_by_department["Spårare"], ["3-manna", "Y-Tält"]);
    const opened = normalizeArrangement(copy);
    assert.equal(opened.notes, copy.notes);
    assert.deepEqual({ ...opened.equipment.tents_by_department["Spårare"] }, { "3-manna": 1, "Y-Tält": 1 });
    assert.equal(opened.agenda[0].source_id, "");
});

test("arrangement reuses matching existing content only and preserves unresolved identifiers", async () => {
    const data = fixture();
    data.data.tables.arrangemang.push({
        id: "original", kar_id: "source-kar", title: "Hajk", start_date: "2026-06-01", end_date: "2026-06-01",
        status: "planned", share_token: null,
        data: { id: "original", title: "Hajk", start_date: "2026-06-01", end_date: "2026-06-01", status: "planned", notes: "",
            agenda: [
                { id: "a", date: "2026-06-01", title: "Aktivitet", kind: "activity", source_type: "activity", source_id: "old-activity", recipe_ids: [] },
                { id: "b", date: "2026-06-01", title: "Måltid", kind: "meal", source_type: "recipe", source_id: "old-recipe", recipe_ids: ["old-recipe"], recipe_aliases: {} }
            ]
        }
    });
    const app = harness(data);
    app.setComparison(target({
        aktiviteter: [{ ...data.data.tables.aktiviteter[0], kar_id: "target-kar" }],
        kokbok_recept: [{ ...data.data.tables.kokbok_recept[0], kar_id: "target-kar", namn: "Ändrad" }]
    }));
    await app.read();
    const input = app.checkbox("Arrangemang");
    input.checked = true;
    await input.emit("change");
    await app.elements.Import.emit("click");
    const copy = app.requests[0].args.items.arrangemang[0];
    assert.equal(copy.data.agenda[0].source_id, "old-activity");
    assert.equal(copy.data._backup_reference_checks[0].row.id, "old-activity");
    assert.equal(copy.data.agenda[1].source_id, "");
    assert.deepEqual(copy.data.agenda[1].recipe_ids, []);
    assert.match(copy.data.notes, /old-recipe/);
});

test("arrangement retry uses the same IDs and retains its unresolved-link warning", async () => {
    const data = fixture();
    data.data.tables.arrangemang.push({
        id: "original", kar_id: "source-kar", title: "Hajk", start_date: "2026-06-01", end_date: "2026-06-01",
        status: "planned", share_token: null,
        data: { id: "original", title: "Hajk", start_date: "2026-06-01", end_date: "2026-06-01", status: "planned",
            agenda: [{ id: "a", date: "2026-06-01", title: "Post", kind: "activity", source_type: "activity", source_id: "missing" }] }
    });
    const app = harness(data);
    await app.read();
    const input = app.checkbox("Arrangemang");
    input.checked = true;
    await input.emit("change");
    app.setResponse({ error: { message: "Failed to fetch" } });
    await app.elements.Import.emit("click");
    assert.match(app.elements.Status.textContent, /Resultatet kan vara okänt/);
    app.setResponse({ data: "already_imported" });
    await app.elements.Import.emit("click");
    assert.deepEqual(app.requests[0].args, app.requests[1].args);
    assert.match(app.elements.Status.textContent, /missing/);
});

test("badge notes with the same target are rejected before writing", async () => {
    const data = fixture();
    data.data.tables.badge_notes.push({ badge_id: "hitta", note: "Ett" }, { badge_id: "other", note: "Två" });
    const app = harness(data);
    app.setComparison(target({ badge_notes: [], custom_badges: [] }));
    await app.read();
    const select = app.card("Märkesanteckningar", 1).children.find(item => item.tag === "label" && item.children.some(child => child.tag === "select")).children[0];
    select.value = "hitta";
    await select.emit("change");
    for (const index of [0, 1]) {
        const input = app.checkbox("Märkesanteckningar", index);
        input.checked = true;
        await input.emit("change");
    }
    await app.elements.Import.emit("click");
    assert.equal(app.requests.length, 0);
    assert.match(app.elements.Status.textContent, /samma målmärke/);
});

test("refresh removes selected notes that now exist, and catalog errors disable note imports", async () => {
    const data = fixture();
    data.data.tables.badge_notes.push({ badge_id: "hitta", note: "Text" });
    const app = harness(data);
    app.setComparison(target({ badge_notes: [], custom_badges: [] }));
    await app.read();
    const input = app.checkbox("Märkesanteckningar");
    input.checked = true;
    await input.emit("change");
    app.setComparison(target({ badge_notes: [{ kar_id: "target-kar", badge_id: "hitta", note: "Ny text" }], custom_badges: [] }));
    await app.elements.Compare.emit("click");
    assert.equal(app.checkbox("Märkesanteckningar").checked, false);
    assert.match(app.elements.CompareStatus.textContent, /1 valda anteckningar avmarkerades/);
    app.setCatalog({ ok: false });
    await app.elements.Compare.emit("click");
    assert.equal(app.checkbox("Märkesanteckningar").disabled, true);
    assert.match(app.elements.CompareStatus.textContent, /kunde inte jämföras/);
    await app.elements.SelectAll.emit("click");
    await app.elements.Import.emit("click");
    assert.equal(app.requests[0].args.items.badge_notes, undefined);
});

test("an uncertain badge note import retries the identical operation and preserves the report", async () => {
    const data = fixture();
    data.data.tables.badge_notes.push({ badge_id: "hitta", note: "Text" });
    const app = harness(data);
    app.setComparison(target({ badge_notes: [], custom_badges: [] }));
    await app.read();
    const input = app.checkbox("Märkesanteckningar");
    input.checked = true;
    await input.emit("change");
    app.setResponse({ error: { message: "Failed to fetch" } });
    await app.elements.Import.emit("click");
    assert.match(app.elements.Status.textContent, /Resultatet kan vara okänt/);
    app.setComparison(target({ badge_notes: [{ kar_id: "target-kar", badge_id: "hitta", note: "Text" }], custom_badges: [] }));
    app.setResponse({ data: "imported_notes:1:0" });
    await app.elements.Import.emit("click");
    assert.deepEqual(app.requests[0].args, app.requests[1].args);
    assert.match(app.elements.Status.textContent, /1 importerade, 0 överhoppade/);
});

test("viewer copies only selected rows with new ids and the selected recipe categories", async () => {
    const app = harness();
    await app.read();
    assert.equal(app.elements.Selection.hidden, false);
    const activity = app.checkbox("Aktiviteter");
    const recipe = app.checkbox("Recept");
    const campfire = app.checkbox("Lägerbålslistor");
    for (const input of [activity, recipe, campfire]) { input.checked = true; await input.emit("change"); }
    assert.match(app.elements.Count.textContent, /^3 poster/);
    const warnings = app.elements.WarningList.children.map(item => item.textContent).join("\n");
    assert.match(warnings, /kopplingen till märket hitta/);
    assert.match(warnings, /planeringen "Vårtermin"/);
    assert.match(warnings, /Saknad sång/);
    assert.doesNotMatch(warnings, /Egen titel.*saknas/);
    await app.elements.Import.emit("click");
    assert.equal(app.requests.length, 1);
    const { method, args } = app.requests[0];
    assert.equal(method, "copy_kar_backup_items");
    assert.deepEqual(Object.keys(args.items).sort(), ["aktiviteter", "kokbok_recept", "kokbok_recept_kategorier", "planerade_lagerbal"].sort());
    assert.match(args.items.aktiviteter[0].id, /^egen-/);
    assert.notEqual(args.items.aktiviteter[0].id, "old-activity");
    assert.equal(args.items.aktiviteter[0].namn, "<img onerror=alert(1)> (från backup)");
    assert.notEqual(args.items.kokbok_recept[0].id, "old-recipe");
    assert.equal(args.items.kokbok_recept[0].namn, "Soppa (från backup)");
    assert.equal(args.items.kokbok_recept_kategorier[0].recept_id, args.items.kokbok_recept[0].id);
    assert.notEqual(args.items.planerade_lagerbal[0].id, "old-campfire");
    assert.equal(args.items.planerade_lagerbal[0].data.title, "Lägerelden (från backup)");
    assert.match(app.elements.Status.textContent, /3 kopior har importerats/);
});

test("year wheel copies preserve saved content and internal links while detaching all sources", async () => {
    const data = wheelFixture();
    const app = harness(data);
    await app.read();
    assert.match(text(app.card("Årshjul")), /2 ringar · 2 sparade händelser/);
    assert.match(comparisonLabel(app.card("Årshjul")).textContent, /Ingen match hittad/);
    const input = app.checkbox("Årshjul");
    input.checked = true;
    await input.emit("change");
    const warnings = text(app.elements.WarningList);
    assert.match(warnings, /arrangemang, planeringar och möten, andra årshjul/);
    assert.match(warnings, /standardårshjul/);
    await app.elements.Import.emit("click");
    const copy = app.requests[0].args.items.arshjul[0];
    assert.notEqual(copy.id, "old-wheel");
    assert.equal(copy.data.id, copy.id);
    assert.equal(copy.name, "Kårens hjul (från backup)");
    assert.equal(copy.data.name, copy.name);
    assert.equal(copy.share_token, null);
    assert.equal(copy.data.share_token, null);
    assert.equal(copy.data.rings[1].parent_id, "parent");
    for (const ring of copy.data.rings) {
        assert.equal(ring.sync_arrangements, false);
        assert.equal(ring.sync_meetings_from_department, false);
        assert.equal(ring.sync_from_wheel, null);
    }
    for (const event of copy.data.events) {
        for (const field of ["source_arrangement_id", "source_planning_id", "source_meeting_id", "source_wheel_id",
            "source_wheel_event_id", "source_wheel_ring_id"]) assert.equal(event[field], "");
    }
    assert.equal(copy.data.events[1].copied_from_id, "event");
    assert.deepEqual(copy.data.events[1].recurrence, data.data.tables.arshjul[0].data.events[1].recurrence);
    assert.deepEqual(copy.data.events[1].exceptions, data.data.tables.arshjul[0].data.events[1].exceptions);
    assert.deepEqual(copy.data.events[1].occurrence_checklists, data.data.tables.arshjul[0].data.events[1].occurrence_checklists);
    assert.equal(copy.data.events[0].checklist[0].done, true);
    assert.match(app.elements.Status.textContent, /synkning och kopplingar/);
    assert.match(app.elements.Status.textContent, /Årshjul: Kårens hjul \(från backup\)/);

    const yearWheel = vm.createContext({ crypto: webcrypto, window: {} });
    vm.runInContext(recurrenceSource, yearWheel);
    vm.runInContext(wheelSource.slice(wheelSource.indexOf("    const VIEW_STORAGE_KEY"), wheelSource.indexOf("    function readViewPreferences")), yearWheel);
    vm.runInContext(wheelSource.slice(wheelSource.indexOf("    function syncArrangementEvents("), wheelSource.indexOf("    function getDisplayedRings(")), yearWheel);
    const loaded = yearWheel.normalizeWheel(copy.data);
    assert.equal(loaded.events.length, 2);
    assert.equal(loaded.events[0].checklist[0].done, true);
    assert.equal(loaded.events[1].occurrence_checklists["2026-02-01"][0].done, true);
    assert.equal(yearWheel.syncArrangementEvents(loaded, [{ id: "arrangement", title: "Ändrad", start_date: "2026-01-01" }]), null);
    assert.equal(yearWheel.syncPlanningMeetingEvents(loaded, [{ id: "planning", level: "Styrelsen", meetings: [] }]), null);
    assert.equal(yearWheel.syncWheelSources([loaded])[0], loaded);
});

test("year wheel comparisons ignore wheel metadata but show changes in saved content", async () => {
    const data = wheelFixture();
    const original = data.data.tables.arshjul[0];
    const app = harness(data);
    const saved = structuredClone(original);
    saved.id = "new-wheel";
    saved.kar_id = "target-kar";
    saved.share_token = "new-token";
    saved.data.id = "new-wheel";
    saved.data.local_kar_id = "target-kar";
    app.setComparison(target({ arshjul: [saved] }));
    await app.read();
    assert.match(text(app.card("Årshjul")), /Samma innehåll · möjlig match på namn/);
    saved.data.events[0].title = "Annat läger";
    app.setComparison(target({ arshjul: [saved] }));
    await app.elements.Compare.emit("click");
    assert.match(text(app.card("Årshjul")), /Skillnader · möjlig match på namn/);
});

test("copy name previews preserve existing markers and show safe shortening at each limit", async () => {
    const data = wheelFixture();
    const suffix = " (från backup)";
    const wheelBase = "A".repeat(100 - suffix.length - 1) + "😀XYZ";
    data.data.tables.arshjul[0].name = wheelBase;
    data.data.tables.arshjul[0].data.name = wheelBase;
    data.data.tables.kokbok_recept[0].namn = "R".repeat(120);
    data.data.tables.planerade_lagerbal[0].data.title = "L".repeat(160);
    data.data.tables.aktiviteter[0].namn = "Redan märkt (från backup)";
    const app = harness(data);
    await app.read();
    for (const label of ["Årshjul", "Recept", "Lägerbålslistor"]) {
        assert.match(text(app.card(label)), /Importeras som: .* \(från backup\) \(namnet förkortas\)/);
    }
    assert.match(text(app.card("Aktiviteter")), /Importeras som: Redan märkt \(från backup\)/);
    for (const label of ["Aktiviteter", "Recept", "Lägerbålslistor", "Årshjul"]) {
        const input = app.checkbox(label);
        input.checked = true;
        await input.emit("change");
    }
    await app.elements.Import.emit("click");
    const items = app.requests[0].args.items;
    assert.equal(items.aktiviteter[0].namn, "Redan märkt (från backup)");
    for (const [value, limit] of [[items.kokbok_recept[0].namn, 120],
        [items.planerade_lagerbal[0].data.title, 160], [items.arshjul[0].name, 100]]) {
        assert.ok(value.length <= limit);
        assert.ok(value.endsWith(suffix));
        assert.doesNotMatch(value, /[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
    }
    assert.equal(items.kokbok_recept[0].namn.length, 120);
    assert.equal(items.planerade_lagerbal[0].data.title.length, 160);
    assert.equal(items.arshjul[0].name, "A".repeat(100 - suffix.length - 1) + suffix);
    assert.equal(items.arshjul[0].data.name, items.arshjul[0].name);
});

test("comparison finds shortened backup names after importing", async () => {
    const data = wheelFixture();
    data.data.tables.arshjul[0].name = "H".repeat(100);
    data.data.tables.arshjul[0].data.name = "H".repeat(100);
    data.data.tables.kokbok_recept[0].namn = "R".repeat(120);
    data.data.tables.planerade_lagerbal[0].data.title = "L".repeat(160);
    const app = harness(data);
    await app.read();
    for (const label of ["Recept", "Lägerbålslistor", "Årshjul"]) {
        const input = app.checkbox(label);
        input.checked = true;
        await input.emit("change");
    }
    app.setOnCopy(args => {
        const rows = table => args.items[table].map(row => ({ ...row, kar_id: "target-kar" }));
        app.setComparison(target({
            kokbok_recept: rows("kokbok_recept"),
            kokbok_recept_kategorier: args.items.kokbok_recept_kategorier,
            planerade_lagerbal: rows("planerade_lagerbal"),
            arshjul: rows("arshjul")
        }));
    });
    await app.elements.Import.emit("click");
    for (const label of ["Recept", "Lägerbålslistor", "Årshjul"]) {
        assert.match(comparisonLabel(app.card(label)).textContent, /Skillnader · möjlig match på namn/);
    }
});

test("comparison shows both original and backup-marked name matches as uncertain", async () => {
    const app = harness();
    app.setComparison(target({ kokbok_recept: [
        { id: "original", kar_id: "target-kar", namn: "Soppa" },
        { id: "copy", kar_id: "target-kar", namn: "Soppa (från backup)" }
    ] }));
    await app.read();
    const card = app.card("Recept");
    assert.match(text(card), /Osäker match – 2 poster/);
    assert.match(text(card), /ID: original/);
    assert.match(text(card), /ID: copy/);
});

test("invalid or newer year wheel contents stop the import instead of losing information", async () => {
    for (const mutate of [
        wheel => { wheel.schema_version = 8; },
        wheel => { wheel.rings[1].parent_id = "missing"; },
        wheel => { wheel.events[1].recurrence.type = "unknown"; },
        wheel => { wheel.events[1].occurrence_checklists["2026-02-01"][0].extra = "must not disappear"; },
        wheel => { wheel.events[1].exceptions["2026-03-01"].notes = "must not disappear"; },
        wheel => { wheel.rings[0].color = "not-a-color"; },
        wheel => { wheel.events[1].unknown_field = "must not disappear"; }
    ]) {
        const data = wheelFixture();
        mutate(data.data.tables.arshjul[0].data);
        const app = harness(data);
        await app.read();
        const input = app.checkbox("Årshjul");
        input.checked = true;
        await input.emit("change");
        await app.elements.Import.emit("click");
        assert.equal(app.requests.length, 0);
        assert.match(app.elements.Status.textContent, /kan inte kopieras/);
    }
});

test("a removed occurrence checklist retains the protected format marker", async () => {
    const data = wheelFixture();
    const wheel = data.data.tables.arshjul[0].data;
    wheel.schema_version = 5;
    wheel.recurrence_format = 1;
    wheel.events[0].checklist = null;
    wheel.events[1].checklist = null;
    wheel.events[1].occurrence_checklists = { "2026-02-01": null };
    const app = harness(data);
    await app.read();
    const input = app.checkbox("Årshjul");
    input.checked = true;
    await input.emit("change");
    await app.elements.Import.emit("click");
    assert.equal(app.requests[0].args.items.arshjul[0].data.schema_version, 7);
    assert.equal(app.requests[0].args.items.arshjul[0].data.recurrence_format, 2);
});

test("year wheel retries keep the same copy and report detached missing references", async () => {
    const data = wheelFixture();
    data.data.tables.arshjul[0].data.events[0].copied_from_id = "missing-event";
    const app = harness(data);
    await app.read();
    const input = app.checkbox("Årshjul");
    input.checked = true;
    await input.emit("change");
    assert.match(text(app.elements.WarningList), /kopieringsreferenser till saknade händelser/);
    app.setResponse({ error: { message: "Nätverksfel" } });
    await app.elements.Import.emit("click");
    assert.equal(app.requests[0].args.items.arshjul[0].data.events[0].copied_from_id, "");
    app.setResponse({ data: "already_imported" });
    await app.elements.Import.emit("click");
    assert.deepEqual(app.requests[1], app.requests[0]);
    assert.match(app.elements.Status.textContent, /kopieringsreferenser till saknade händelser/);
});

test("an uncertain import retries exactly the same operation and locks selection", async () => {
    const app = harness();
    await app.read();
    const input = app.checkbox("Aktiviteter");
    input.checked = true;
    await input.emit("change");
    app.setResponse({ error: { message: "Nätverksfel" } });
    await app.elements.Import.emit("click");
    assert.equal(app.elements.File.disabled, true);
    assert.equal(input.disabled, true);
    assert.equal(app.elements.Abandon.hidden, false);
    assert.match(app.elements.Status.textContent, /Resultatet kan vara okänt/);
    app.setResponse({ data: "already_imported" });
    await app.elements.Import.emit("click");
    assert.equal(app.requests.length, 2);
    assert.deepEqual(app.requests[0], app.requests[1]);
    assert.equal(app.elements.File.disabled, false);
    assert.match(app.elements.Status.textContent, /1 kopior har importerats/);
});

test("a single selection excludes the other types and cancellation does not write", async () => {
    const app = harness();
    await app.read();
    const input = app.checkbox("Aktiviteter");
    input.checked = true;
    await input.emit("change");
    app.window.confirm = () => false;
    await app.elements.Import.emit("click");
    assert.equal(app.requests.length, 0);
    app.window.confirm = () => true;
    await app.elements.Import.emit("click");
    const items = app.requests[0].args.items;
    assert.equal(items.aktiviteter.length, 1);
    assert.equal(items.kokbok_recept.length, 0);
    assert.equal(items.kokbok_recept_kategorier.length, 0);
    assert.equal(items.planerade_lagerbal.length, 0);
});

test("invalid campfire data is not submitted and a signed-out viewer clears the archive", async () => {
    const data = fixture();
    data.data.tables.planerade_lagerbal[0].data.items.push({ id: "missing-song", title: "Dublett" });
    const app = harness(data);
    await app.read();
    const input = app.checkbox("Lägerbålslistor");
    input.checked = true;
    await input.emit("change");
    await app.elements.Import.emit("click");
    assert.equal(app.requests.length, 0);
    assert.match(app.elements.Status.textContent, /ogiltigt innehåll/);
    app.setState({ signedIn: false, karId: null });
    assert.equal(app.elements.Content.hidden, true);
    assert.equal(app.elements.Selection.hidden, true);
    assert.equal(app.elements.Groups.children.length, 0);
    assert.equal(app.elements.Status.textContent, "");
});

test("a file read completing after sign-out cannot display backup contents", async () => {
    const app = harness();
    let resolve;
    app.window.GTScoutKarBackup.readBackup = () => new Promise(done => { resolve = done; });
    const reading = app.read();
    app.setState({ signedIn: false, karId: null });
    resolve(fixture());
    await reading;
    assert.equal(app.elements.Content.hidden, true);
    assert.equal(app.elements.Selection.hidden, true);
    assert.equal(app.elements.Groups.children.length, 0);
});

test("comparison matches by id, suggests name matches, and shows field and category differences", async () => {
    const data = fixture();
    data.data.tables.aktiviteter[0].beskrivning = "Samma";
    data.data.tables.aktiviteter[0].malgrupp = ["Rover", "Spårare"];
    data.data.tables.aktiviteter.push({ id: "missing", kar_id: "source-kar", namn: "Finns inte" });
    const app = harness(data);
    app.setComparison(target({
        aktiviteter: [{ id: "old-activity", kar_id: "target-kar", namn: "<img onerror=alert(1)>",
            beskrivning: "Samma", malgrupp: ["Spårare", "Rover"], created_by: "another-user", created_at: "2026-01-01" }],
        kokbok_recept: [{ id: "old-recipe", kar_id: "target-kar", namn: "Soppa", beskrivning: "Ändrad" }],
        kokbok_recept_kategorier: [
            { recept_id: "old-recipe", kategori: "Mat" },
            { recept_id: "old-recipe", kategori: "Vegetariskt" }
        ],
        planerade_lagerbal: [{ ...structuredClone(data.data.tables.planerade_lagerbal[0]), id: "new-campfire", kar_id: "target-kar" }]
    }));
    await app.read();
    assert.match(text(app.card("Aktiviteter")), /Samma innehåll · samma ID/);
    assert.match(text(app.card("Aktiviteter", 1)), /Ingen match hittad/);
    assert.match(text(app.card("Recept")), /Skillnader · samma ID/);
    assert.match(text(app.card("Lägerbålslistor")), /Samma innehåll · möjlig match på namn/);
    assert.match(comparisonLabel(app.card("Aktiviteter")).className, /--same\b/);
    assert.match(comparisonLabel(app.card("Aktiviteter", 1)).className, /--missing\b/);
    assert.match(comparisonLabel(app.card("Recept")).className, /--different\b/);
    assert.match(comparisonLabel(app.card("Lägerbålslistor")).className, /--uncertain\b/);
    const diff = app.card("Recept").children.find(child => child.tag === "details" && child.children[0].textContent.startsWith("Jämför med"));
    diff.open = true;
    await diff.emit("toggle");
    const rendered = text(diff);
    assert.match(rendered, /Receptkategorier/);
    assert.match(rendered, /Vegetariskt/);
    assert.match(rendered, /Beskrivning/);
    assert.match(rendered, /\(fältet saknas\)/);
    assert.doesNotMatch(rendered, /created_by|created_at|kar_id/);
});

test("ambiguous name matches show every candidate and never claim a definite match", async () => {
    const app = harness();
    app.setComparison(target({
        aktiviteter: [
            { id: "new-a", kar_id: "target-kar", namn: "<IMG ONERROR=ALERT(1)>" },
            { id: "new-b", kar_id: "target-kar", namn: "<img onerror=alert(1)>" }
        ]
    }));
    await app.read();
    const card = app.card("Aktiviteter");
    assert.match(text(card), /Osäker match – 2 poster/);
    assert.match(comparisonLabel(card).className, /--uncertain\b/);
    assert.match(text(card), /ID: new-a/);
    assert.match(text(card), /ID: new-b/);
    assert.doesNotMatch(text(card), /Samma innehåll ·/);
});

test("a single name match with different content is clearly only a suggestion", async () => {
    const app = harness();
    app.setComparison(target({
        aktiviteter: [{ id: "new-activity", kar_id: "target-kar", namn: "<img onerror=alert(1)>", beskrivning: "Ny beskrivning" }]
    }));
    await app.read();
    const card = app.card("Aktiviteter");
    assert.match(text(card), /Skillnader · möjlig match på namn/);
    assert.match(comparisonLabel(card).className, /--uncertain\b/);
    const diff = card.children.find(child => child.tag === "details" && child.children[0].textContent.startsWith("Jämför med"));
    diff.open = true;
    await diff.emit("toggle");
    assert.match(text(diff), /Ny beskrivning/);
    assert.match(text(diff), /\(fältet saknas\)/);
});

test("a row without a name has an uncertain comparison label", async () => {
    const data = fixture();
    delete data.data.tables.aktiviteter[0].namn;
    const app = harness(data);
    await app.read();
    const label = comparisonLabel(app.card("Aktiviteter"));
    assert.equal(label.textContent, "Osäker match – namn saknas");
    assert.match(label.className, /--uncertain\b/);
});

test("comparison ignores category ordering and JSON object key ordering", async () => {
    const data = fixture();
    data.data.tables.kokbok_recept[0].ingredienser_skalningar = [{ namn: "Mjöl", mangder: { dl: "1", kg: "2" } }];
    data.data.tables.kokbok_recept_kategorier.push({ recept_id: "old-recipe", kategori: "Vegetariskt" });
    const app = harness(data);
    app.setComparison(target({
        kokbok_recept: [{ id: "new-recipe", kar_id: "target-kar", namn: "Soppa",
            ingredienser_skalningar: [{ mangder: { kg: "2", dl: "1" }, namn: "Mjöl" }] }],
        kokbok_recept_kategorier: [
            { recept_id: "new-recipe", kategori: "Vegetariskt" },
            { recept_id: "new-recipe", kategori: "Mat" }
        ]
    }));
    await app.read();
    assert.match(text(app.card("Recept")), /Samma innehåll · möjlig match på namn/);
});

test("failed comparisons do not report missing items and can be refreshed without losing selection", async () => {
    const app = harness();
    app.setComparison({ error: { message: "Databasen svarar inte" } });
    await app.read();
    assert.match(app.elements.CompareStatus.textContent, /Databasen svarar inte/);
    assert.match(text(app.card("Aktiviteter")), /Kunde inte jämföras/);
    assert.match(comparisonLabel(app.card("Aktiviteter")).className, /--error\b/);
    assert.doesNotMatch(text(app.card("Aktiviteter")), /Ingen match hittad/);
    const input = app.checkbox("Aktiviteter");
    input.checked = true;
    await input.emit("change");
    app.setComparison(target());
    await app.elements.Compare.emit("click");
    assert.match(text(app.card("Aktiviteter")), /Ingen match hittad/);
    assert.equal(app.checkbox("Aktiviteter").checked, true);
    assert.equal(app.requests.length, 0);
});

test("the comparison refreshes after importing, matching the new copy by name", async () => {
    const app = harness();
    await app.read();
    const input = app.checkbox("Aktiviteter");
    input.checked = true;
    await input.emit("change");
    app.setOnCopy(args => {
        app.setComparison(target({ aktiviteter: [{ ...args.items.aktiviteter[0], kar_id: "target-kar", created_by: "new-admin" }] }));
    });
    await app.elements.Import.emit("click");
    assert.equal(app.comparisonRequests(), 2);
    assert.match(text(app.card("Aktiviteter")), /Skillnader · möjlig match på namn/);
});

test("a comparison response after sign-out is discarded", async () => {
    const app = harness();
    let resolve;
    app.setComparison(new Promise(done => { resolve = done; }));
    const reading = app.read();
    await new Promise(done => setImmediate(done));
    assert.match(text(app.card("Aktiviteter")), /Inte jämförd/);
    assert.match(comparisonLabel(app.card("Aktiviteter")).className, /--pending\b/);
    app.setState({ signedIn: false, karId: null });
    resolve(target({ aktiviteter: [{ id: "private", kar_id: "target-kar", namn: "Hemligt" }] }));
    await reading;
    assert.equal(app.elements.Content.hidden, true);
    assert.equal(app.elements.Groups.children.length, 0);
    assert.equal(app.elements.CompareStatus.textContent, "");
});

test("an invalid target snapshot is reported instead of treating its records as missing", async () => {
    const app = harness();
    app.setComparison(target({ aktiviteter: [{ id: "foreign", kar_id: "other-kar", namn: "Annan kår" }] }));
    await app.read();
    assert.match(app.elements.CompareStatus.textContent, /ogiltig rad/);
    assert.match(text(app.card("Aktiviteter")), /Kunde inte jämföras/);
    assert.doesNotMatch(text(app.card("Aktiviteter")), /Ingen match hittad/);
});

test("an older comparison cannot overwrite a newer backup file's result", async () => {
    const app = harness();
    let resolve;
    app.setComparison(new Promise(done => { resolve = done; }));
    const first = app.read();
    await new Promise(done => setImmediate(done));
    app.setComparison(target({ aktiviteter: [
        { id: "old-activity", kar_id: "target-kar", namn: "<img onerror=alert(1)>" }
    ] }));
    await app.read();
    assert.match(text(app.card("Aktiviteter")), /Samma innehåll · samma ID/);
    resolve(target());
    await first;
    assert.match(text(app.card("Aktiviteter")), /Samma innehåll · samma ID/);
});

test("a comparison started before import cannot replace the refreshed post-import result", async () => {
    const app = harness();
    await app.read();
    const input = app.checkbox("Aktiviteter");
    input.checked = true;
    await input.emit("change");
    let resolve;
    app.setComparison(new Promise(done => { resolve = done; }));
    const oldComparison = app.elements.Compare.emit("click");
    await new Promise(done => setImmediate(done));
    app.setOnCopy(args => {
        app.setComparison(target({ aktiviteter: [{ ...args.items.aktiviteter[0], kar_id: "target-kar" }] }));
    });
    await app.elements.Import.emit("click");
    assert.match(text(app.card("Aktiviteter")), /Skillnader · möjlig match på namn/);
    resolve(target());
    await oldComparison;
    assert.match(text(app.card("Aktiviteter")), /Skillnader · möjlig match på namn/);
});
