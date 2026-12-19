const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "js", "badges-sync.js"), "utf8");

function harness(initialRows = [], options = {}) {
    let rows = initialRows;
    let karId = "kar-1";
    let appended = false;
    const handlers = {};
    const typeSelect = {
        options: [], value: "",
        replaceChildren(...options) { this.options = options.map(option => option.value); }
    };
    const fields = {
        namn: { value: "", focus() {} }, typ: typeSelect,
        kategori: { value: "" }, inledning: { value: "" }, kriterier: { value: "" },
        placering: { name: "placering" },
        bild: { files: [], addEventListener() {} }
    };
    const nodes = {
        "#customBadgeCategories": { replaceChildren() {} },
        "[data-custom-badge-preview]": {},
        "[data-custom-badge-status]": {},
        "[data-custom-badge-placement]": { classList: { add() {}, remove() {} } },
        "button[type='submit']": {},
        "#customBadgeTitle": {},
        ".close-popup": { addEventListener() {} }
    };
    const form = {
        elements: fields, reset() {},
        querySelector: selector => nodes[selector],
        querySelectorAll: selector => selector === "input, select, textarea" ? Object.values(fields) : [],
        addEventListener: (type, handler) => { handlers[type] = handler; }
    };
    const modal = {
        querySelector: selector => selector === "form" ? form : nodes[selector],
        classList: { add() {}, remove() {} },
        setAttribute() {},
        addEventListener() {}
    };
    const writes = [];
    const client = {
        from(table) {
            assert.equal(table, "custom_badges");
            return {
                select(columns) {
                    assert.doesNotMatch(columns, /tillhorighet/);
                    return { eq: () => ({ eq: () => ({ order: async () => ({ data: rows, error: null }) }) }) };
                },
                async insert(row) {
                    writes.push(row);
                    rows = [{ ...row, is_active: true }];
                    return { error: null };
                },
                update(row) {
                    writes.push(row);
                    return { eq: () => ({ eq: async () => {
                        rows = rows.map(existing => ({ ...existing, ...row }));
                        return { error: null };
                    } }) };
                }
            };
        }
    };
    const window = {
        GTScoutAuth: {
            getClient: () => client,
            getState: () => ({ karId, karName: "Kåren" }),
            getUser: () => ({ id: "user-1" }),
            isSignedIn: () => true,
            isLeader: () => true,
            isAdmin: () => true,
            onChange() {}
        },
        GTScoutSyncRetry: { withRetry: operation => operation() },
        GTScoutBadgePlacements: options.placementSync
    };
    const document = {
        getElementById: () => options.interactive && !appended ? null : modal,
        querySelectorAll: () => [],
        createElement: tag => tag === "div" ? modal : {},
        body: { appendChild() { appended = true; } }
    };
    class MockFormData {
        get(name) { return options.formValues?.[name] ?? null; }
        getAll(name) { return options.formValues?.[name] || []; }
    }
    vm.runInContext(source, vm.createContext({
        window, document, console, FormData: MockFormData, crypto: { randomUUID: () => "uuid" }
    }));
    return {
        api: window.GTScoutBadges, typeSelect, writes, nodes, modal, fields,
        getRows: () => rows, setKarId: value => { karId = value; },
        submit: () => handlers.submit({ preventDefault() {} })
    };
}

test("custom badge form offers all Scout types while preserving existing types", async () => {
    const { api, typeSelect } = harness();
    api.init({ getAvailableTypes: () => ["Intressemärke", "Äldre typ"] });
    await api.ensureLoaded();
    api.openCreateDialog();
    for (const type of [
        "Behörighetsmärke", "Bevismärke", "Deltagandemärke", "Förtjänstmärke",
        "Intressemärke", "Specialmärke", "Tillhörighetsmärke", "Utbildningsmärke", "Äldre typ"
    ]) assert.ok(typeSelect.options.includes(type), type);

    api.openEditDialog({
        id: "egen-1", kar_id: "kar-1", isCustom: true, namn: "Märke", kategori: "Övrigt",
        Typ: "Tidigare typ", inledning: "", kriterier: [], malgrupp: []
    });
    assert.ok(typeSelect.options.includes("Tidigare typ"));
    assert.equal(typeSelect.value, "Tidigare typ");
    assert.doesNotMatch(source, /name="tillhorighet"/);
});

test("editing badges saves the selected type without a separate affiliation", async () => {
    const { api, writes, getRows } = harness([{
        id: "egen-1", kar_id: "kar-1", namn: "Märke", kategori: "Övrigt", typ: "Tillhörighetsmärke",
        malgrupp: ["Spårare"], kriterier: ["Delta"]
    }]);
    await api.reload();
    assert.equal(api.getAllBadges()[0].Typ, "Tillhörighetsmärke");
    assert.equal("tillhorighet" in api.getAllBadges()[0], false);
    await api.updateBadge({ ...api.getAllBadges()[0], namn: "Nytt namn" });
    assert.equal("tillhorighet" in writes[0], false);
    assert.equal(getRows()[0].typ, "Tillhörighetsmärke");
});

test("creating a badge saves its optional placement using the shared placement service", async () => {
    const calls = [];
    const formValues = {
        namn: "Kårmärke", typ: "Tillhörighetsmärke", kategori: "Kåren",
        malgrupp: ["Spårare"], inledning: "", kriterier: "Delta", placering: "Vänster ärm"
    };
    const app = harness([], {
        interactive: true, formValues,
        placementSync: {
            async ensureLoaded() { calls.push("load"); },
            async savePlacement(id, value) { calls.push([id, value]); }
        }
    });
    app.api.openCreateDialog();
    assert.match(app.modal.innerHTML, /name="placering"[^>]*maxlength="200"/);
    await app.submit();
    assert.equal(app.writes.length, 1);
    assert.deepEqual(calls, ["load", ["egen-uuid", "Vänster ärm"]]);
});

test("a failed placement can be retried without creating the badge twice", async () => {
    let attempts = 0;
    const formValues = {
        namn: "Kårmärke", typ: "Tillhörighetsmärke", kategori: "Kåren",
        malgrupp: ["Spårare"], inledning: "", kriterier: "Delta", placering: "Vänster ärm"
    };
    const app = harness([], {
        interactive: true, formValues,
        placementSync: {
            async ensureLoaded() {},
            async savePlacement() {
                if (++attempts === 1) throw new Error("Nätverksfel");
            }
        }
    });
    app.api.openCreateDialog();
    await app.submit();
    assert.match(app.nodes["[data-custom-badge-status]"].textContent, /Märket har skapats.*Nätverksfel/);
    assert.equal(app.fields.namn.disabled, true);
    assert.notEqual(app.fields.placering.disabled, true);
    await app.submit();
    assert.equal(app.writes.length, 1);
    assert.equal(attempts, 2);
});

test("placement retry cannot write to a different kår", async () => {
    let attempts = 0;
    const app = harness([], {
        interactive: true,
        formValues: {
            namn: "Kårmärke", typ: "Tillhörighetsmärke", kategori: "Kåren",
            malgrupp: ["Spårare"], kriterier: "Delta", placering: "Vänster ärm"
        },
        placementSync: {
            async ensureLoaded() {},
            async savePlacement() { attempts++; throw new Error("Nätverksfel"); }
        }
    });
    app.api.openCreateDialog();
    await app.submit();
    app.setKarId("kar-2");
    await app.submit();
    assert.equal(attempts, 1);
    assert.match(app.nodes["[data-custom-badge-status]"].textContent, /bytt kår eller användare/);
});

test("creating a badge without a placement does not write a placement", async () => {
    const app = harness([], {
        interactive: true,
        formValues: {
            namn: "Kårmärke", typ: "Tillhörighetsmärke", kategori: "Kåren",
            malgrupp: ["Spårare"], kriterier: "Delta", placering: " "
        }
    });
    app.api.openCreateDialog();
    await app.submit();
    assert.equal(app.writes.length, 1);
    assert.equal(app.nodes["[data-custom-badge-status]"].textContent, "Sparar...");
});
