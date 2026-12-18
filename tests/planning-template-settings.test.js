const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function section(file, start, end) {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", file), "utf8");
    const from = source.indexOf(start);
    const to = source.indexOf(end, from);
    assert.ok(from >= 0 && to > from);
    return source.slice(from, to);
}

function planningSetup() {
    let state = { signedIn: true, karId: "a", profile: {} };
    const requests = [];
    const db = {
        from() {
            return { select() { return { eq(column, id) { return {
                maybeSingle() { return new Promise(resolve => requests.push({ id, resolve })); }
            }; } }; } };
        }
    };
    const context = vm.createContext({
        window: { GTScoutAuth: { getState: () => state, getUser: () => ({ id: "user" }), getClient: () => db } },
        groupModal: { dataset: {}, classList: { contains: () => true } },
        console: { error() {} },
        planningKarTemplateName: null, planningKarTemplateStatus: "loading",
        planningKarTemplateError: "", planningKarTemplateContext: "", planningKarTemplateRevision: 0
    });
    vm.runInContext(section("planering.js", "function getPlanningTemplateContext()", "\n// ── Target-group"), context);
    return { context, requests, setState: next => { state = next; } };
}

test("changing troop while fetching cannot apply the previous troop's setting", async () => {
    const { context, requests, setState } = planningSetup();
    const first = context.loadKarPlanningTemplate();
    setState({ signedIn: true, karId: "b", profile: {} });
    const second = context.loadKarPlanningTemplate();
    requests[1].resolve({ data: { default_planning_template: "Mall B" } });
    await second;
    requests[0].resolve({ data: { default_planning_template: "Mall A" } });
    await first;
    assert.equal(context.planningKarTemplateName, "Mall B");
    assert.equal(context.planningKarTemplateStatus, "ready");
});

test("settings fetch failure is explicit; local mode uses the default", async () => {
    const { context, requests, setState } = planningSetup();
    const first = context.loadKarPlanningTemplate();
    requests[0].resolve({ error: new Error("Missing column") });
    await first;
    assert.equal(context.planningKarTemplateStatus, "error");
    assert.match(context.planningKarTemplateError, /databasen är uppdaterad/);
    setState({ signedIn: false, karId: null });
    await context.loadKarPlanningTemplate();
    assert.equal(context.planningKarTemplateStatus, "ready");
    assert.equal(context.planningKarTemplateName, null);
    setState({ signedIn: true, karId: null, profile: null });
    await context.loadKarPlanningTemplate();
    assert.equal(context.planningKarTemplateStatus, "error");
    assert.match(context.planningKarTemplateError, /Kårtillhörigheten kunde inte fastställas/);
});

function adminSetup() {
    let state = { karId: "a" };
    const writes = [];
    const messages = [];
    const button = { disabled: false };
    const select = { value: "Mall B" };
    const row = { querySelector: selector => selector.includes("data-field") ? select : button };
    const db = {
        from(table) {
            assert.equal(table, "kar");
            return { update(value) { return { eq(column, id) { return { select() { return {
                async maybeSingle() { writes.push({ id, value }); return { data: { id } }; }
            }; } }; } }; } };
        }
    };
    const auth = { getUser: () => ({ id: "user" }), getState: () => state, isAdmin: () => true };
    const context = vm.createContext({
        document: { querySelector: () => row },
        client: () => db, auth: () => auth, planningSettingsError: "", planningTemplateNames: ["Mall A", "Mall B"],
        window: { GTScoutSyncRetry: { withRetry: async (operation, guard) => { assert.equal(guard(), true); await operation(); } } },
        setMessage: (text, error) => messages.push({ text, error }),
        refresh: async text => messages.push({ text, error: false }),
        console: { warn() {} }
    });
    vm.runInContext(section("admin.js", "async function saveKarPlanningTemplate(", "\n    function openCoordinatesDialog("), context);
    return { context, writes, messages, select, setState: next => { state = next; } };
}

test("administrator saves only a valid selection for their own troop", async () => {
    const { context, writes, messages, select } = adminSetup();
    await context.saveKarPlanningTemplate("a");
    assert.equal(writes.length, 1);
    assert.equal(writes[0].id, "a");
    assert.equal(writes[0].value.default_planning_template, "Mall B");
    select.value = "";
    await context.saveKarPlanningTemplate("a");
    assert.equal(writes[1].value.default_planning_template, null);
    select.value = "Borttagen";
    await context.saveKarPlanningTemplate("a");
    assert.equal(writes.length, 2);
    assert.equal(messages.at(-1).error, true);
    select.value = "Mall A";
    await context.saveKarPlanningTemplate("b");
    assert.equal(writes.length, 2);
    assert.equal(messages.at(-1).error, true);
});

test("administrator's retry guard stops a write after a troop change", async () => {
    const { context, writes, setState } = adminSetup();
    context.window.GTScoutSyncRetry.withRetry = async (operation, guard) => {
        setState({ karId: "b" });
        assert.equal(guard(), false);
        await operation();
    };
    await context.saveKarPlanningTemplate("a");
    assert.equal(writes.length, 0);
});
