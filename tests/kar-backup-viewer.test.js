const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { webcrypto } = require("node:crypto");

const source = fs.readFileSync(path.join(__dirname, "..", "js", "kar-backup-viewer.js"), "utf8");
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

function harness(initial = fixture()) {
    const ids = ["Access", "Content", "File", "Source", "KarInfo", "Selection", "Search", "SelectAll", "Clear",
        "Count", "Groups", "Warnings", "WarningList", "Import", "Abandon", "Status"];
    const elements = Object.fromEntries(ids.map(id => [id, new Element()]));
    let state = { signedIn: true, role: "admin", karId: "target-kar", karName: "Mål" };
    let listener;
    let response = { data: "imported" };
    const requests = [];
    const client = {
        async rpc(method, args) {
            requests.push({ method, args: structuredClone(args) });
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
    vm.runInNewContext(source, {
        window, document: {
            readyState: "complete",
            getElementById: id => elements[id.replace("backupViewer", "")],
            createElement: tag => new Element(tag)
        },
        crypto: webcrypto,
        console: { error() {} },
        Set, Map, JSON
    });
    return {
        elements, requests, window,
        setResponse(value) { response = value; },
        setState(value) { state = { ...state, ...value }; listener(state); },
        async read() { elements.File.files = [{ name: "backup.json" }]; await elements.File.emit("change"); },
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
