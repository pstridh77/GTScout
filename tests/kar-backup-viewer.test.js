const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { webcrypto } = require("node:crypto");

const source = fs.readFileSync(path.join(__dirname, "..", "js", "kar-backup-viewer.js"), "utf8");
const diffSource = fs.readFileSync(path.join(__dirname, "..", "js", "kar-backup-diff.js"), "utf8");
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

function target(tables = {}) {
    return { data: { kar: { id: "target-kar" }, tables: {
        aktiviteter: [], kokbok_recept: [], kokbok_recept_kategorier: [], planerade_lagerbal: [], ...tables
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
        aktiviteter: [], kokbok_recept: [], kokbok_recept_kategorier: [], planerade_lagerbal: []
    } } };
    let comparisonRequests = 0;
    let onCopy = null;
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
        console: { error() {} },
        Set, Map, JSON
    });
    vm.runInContext(diffSource, jsContext);
    vm.runInContext(source, jsContext);
    return {
        elements, requests, window,
        setResponse(value) { response = value; },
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
    assert.notEqual(args.items.kokbok_recept[0].id, "old-recipe");
    assert.equal(args.items.kokbok_recept_kategorier[0].recept_id, args.items.kokbok_recept[0].id);
    assert.notEqual(args.items.planerade_lagerbal[0].id, "old-campfire");
    assert.match(app.elements.Status.textContent, /3 kopior har importerats/);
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
    assert.match(text(app.card("Aktiviteter")), /Samma innehåll · möjlig match på namn/);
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
    assert.match(text(app.card("Aktiviteter")), /Samma innehåll · möjlig match på namn/);
    resolve(target());
    await oldComparison;
    assert.match(text(app.card("Aktiviteter")), /Samma innehåll · möjlig match på namn/);
});
