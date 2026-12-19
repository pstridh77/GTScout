const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "js", "badges-sync.js"), "utf8");

function harness(initialRows = []) {
    let rows = initialRows;
    const typeSelect = {
        options: [], value: "",
        replaceChildren(...options) { this.options = options.map(option => option.value); }
    };
    const fields = {
        namn: { value: "", focus() {} }, typ: typeSelect,
        kategori: { value: "" }, inledning: { value: "" }, kriterier: { value: "" }
    };
    const nodes = {
        "#customBadgeCategories": { replaceChildren() {} },
        "[data-custom-badge-preview]": {},
        "[data-custom-badge-status]": {},
        "button[type='submit']": {},
        "#customBadgeTitle": {}
    };
    const form = {
        elements: fields, reset() {},
        querySelector: selector => nodes[selector],
        querySelectorAll: () => []
    };
    const modal = {
        querySelector: selector => selector === "form" ? form : nodes[selector],
        classList: { remove() {} }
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
            getState: () => ({ karId: "kar-1", karName: "Kåren" }),
            getUser: () => ({ id: "user-1" }),
            isSignedIn: () => true,
            isLeader: () => true,
            isAdmin: () => true,
            onChange() {}
        },
        GTScoutSyncRetry: { withRetry: operation => operation() }
    };
    const document = {
        getElementById: () => modal,
        querySelectorAll: () => [],
        createElement: () => ({})
    };
    vm.runInContext(source, vm.createContext({ window, document, console }));
    return { api: window.GTScoutBadges, typeSelect, writes, getRows: () => rows };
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
