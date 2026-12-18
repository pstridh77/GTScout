const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const test = require("node:test");
const vm = require("node:vm");

const userId = "11111111-1111-4111-8111-111111111111";
const actorId = "22222222-2222-4222-8222-222222222222";
const handlerPath = path.join(__dirname, "..", "supabase", "functions", "confirm-user-email", "handler.mjs");

test("status RPC limits access to administrators and grants no anonymous access", () => {
    const schema = fs.readFileSync(path.join(__dirname, "..", "db", "schema.sql"), "utf8");
    const start = schema.indexOf("create or replace function public.admin_email_confirmation_status()");
    const end = schema.indexOf("-- ── Planeringar", start);
    assert.ok(start >= 0 && end > start);
    const sql = schema.slice(start, end);
    assert.match(sql, /auth\.uid\(\) is null or public\.current_user_role\(\) <> 'admin'/);
    assert.match(sql, /u\.email_confirmed_at is not null/);
    assert.match(sql, /p\.kar_id = public\.current_user_kar_id\(\)/);
    assert.match(sql, /revoke all on function public\.admin_email_confirmation_status\(\) from public, anon/);
    assert.match(sql, /grant execute on function public\.admin_email_confirmation_status\(\) to authenticated/);
});

test("admin data returned after a troop change does not replace the current status", async () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "admin.js"), "utf8");
    const start = source.indexOf("async function loadData(");
    const end = source.indexOf("\n    async function loadPlanningTemplateNames(", start);
    assert.ok(start >= 0 && end > start);
    let resolveStatus;
    const db = {
        from(table) {
            return { select() {
                if (table === "profiles") return { order: async () => ({ data: [] }) };
                return Promise.resolve({ data: [] });
            } };
        },
        rpc: () => new Promise(resolve => { resolveStatus = resolve; })
    };
    const existing = new Map([["current", { email_confirmed: true }]]);
    const context = vm.createContext({
        client: () => db,
        selectKarer: async () => ({ data: [] }),
        loadPlanningTemplateNames: async () => ({ names: [], error: "" }),
        emailConfirmationStatus: existing
    });
    vm.runInContext(source.slice(start, end), context);
    const pending = context.loadData(() => false);
    resolveStatus({ data: [{ user_id: "stale", email_confirmed: false }] });
    assert.equal(await pending, false);
    assert.equal(context.emailConfirmationStatus, existing);
});

function serverSetup() {
    let actor = { id: actorId, role: "admin", kar_id: "kar-a" };
    let target = { id: userId, role: "gast", kar_id: "kar-a", requested_kar_id: null };
    let user = { id: userId, email: "test@example.com", email_confirmed_at: null };
    let updates = 0;
    const admin = {
        auth: {
            getUser: async token => token === "valid" ? { data: { user: { id: actorId } } } : { error: "invalid" },
            admin: {
                getUserById: async () => ({ data: { user } }),
                updateUserById: async (id, values) => {
                    assert.equal(id, userId);
                    assert.equal(values.email_confirm, true);
                    updates++;
                    user.email_confirmed_at = "now";
                    return {};
                }
            }
        },
        from() {
            return { select() { return { eq(field, id) { return {
                async maybeSingle() { return { data: id === actorId ? actor : target }; }
            }; } }; } };
        }
    };
    const request = (body = { userId, email: "test@example.com" }, token = "valid") =>
        new Request("https://example.test/confirm-user-email", {
            method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
            body: JSON.stringify(body)
        });
    return {
        admin, request,
        setActor: value => { actor = value; }, setTarget: value => { target = value; },
        setUser: value => { user = value; }, updates: () => updates
    };
}

test("server requires an authenticated administrator with authority over the target", async () => {
    const { handleConfirmation } = await import(pathToFileURL(handlerPath).href);
    const setup = serverSetup();
    assert.equal((await handleConfirmation(setup.request(undefined, "invalid"), setup.admin)).status, 401);
    setup.setActor({ id: actorId, role: "ledare", kar_id: "kar-a" });
    assert.equal((await handleConfirmation(setup.request(), setup.admin)).status, 403);
    setup.setActor({ id: actorId, role: "admin", kar_id: "kar-a" });
    setup.setTarget({ id: userId, role: "gast", kar_id: "kar-b", requested_kar_id: "kar-a" });
    assert.equal((await handleConfirmation(setup.request(), setup.admin)).status, 403);
    setup.setTarget({ id: userId, role: "gast", kar_id: null, requested_kar_id: null });
    assert.equal((await handleConfirmation(setup.request(), setup.admin)).status, 403);
    setup.setTarget({ id: userId, role: "admin", kar_id: null, requested_kar_id: "kar-a" });
    assert.equal((await handleConfirmation(setup.request(), setup.admin)).status, 403);
    assert.equal(setup.updates(), 0);
});

test("server rejects an email changed before confirmation and retries do not reconfirm", async () => {
    const { handleConfirmation } = await import(pathToFileURL(handlerPath).href);
    const setup = serverSetup();
    setup.setTarget({ id: userId, role: "gast", kar_id: null, requested_kar_id: "kar-a" });
    assert.equal((await handleConfirmation(setup.request({ userId, email: "old@example.com" }), setup.admin)).status, 409);
    assert.equal(setup.updates(), 0);
    assert.equal((await handleConfirmation(setup.request(), setup.admin)).status, 200);
    assert.equal((await handleConfirmation(setup.request(), setup.admin)).status, 200);
    assert.equal(setup.updates(), 1);
});

test("system administrator can confirm another troop and errors are reported", async () => {
    const { handleConfirmation } = await import(pathToFileURL(handlerPath).href);
    const setup = serverSetup();
    setup.setActor({ id: actorId, role: "admin", kar_id: null });
    setup.setTarget({ id: userId, role: "gast", kar_id: "kar-b" });
    setup.setUser({ id: userId, email: "test@example.com", email_confirmed_at: null });
    setup.admin.auth.admin.updateUserById = async () => ({ error: { message: "failed" } });
    const response = await handleConfirmation(setup.request(), setup.admin);
    assert.equal(response.status, 500);
    assert.match((await response.json()).error, /kunde inte bekräftas/);
});

function clientSetup(accepted) {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "admin.js"), "utf8");
    const start = source.indexOf("async function confirmUserEmail(");
    const end = source.indexOf("\n    /* ── Rendering", start);
    assert.ok(start >= 0 && end > start);
    let calls = 0;
    let warning = "";
    const label = { textContent: "" };
    const button = { disabled: false, removed: false, remove() { this.removed = true; }, closest: () => ({ querySelector: () => label }) };
    const db = { functions: { invoke: async (name, options) => {
        calls++;
        assert.equal(name, "confirm-user-email");
        assert.equal(options.body.email, "test@example.com");
        return { data: { confirmed: true } };
    } } };
    const currentAuth = { isAdmin: () => true, getState: () => ({ karId: "kar-a" }), getUser: () => ({ id: actorId }) };
    const status = { auth_email: "test@example.com", email_confirmed: false };
    const context = vm.createContext({
        profiles: [{ id: userId, email: "test@example.com", role: "gast", kar_id: "kar-a" }],
        emailConfirmationStatus: new Map([[userId, status]]),
        auth: () => currentAuth, client: () => db,
        window: {
            confirm: message => { warning = message; return accepted; },
            GTScoutSyncRetry: { withRetry: async (operation, guard) => { assert.equal(guard(), true); await operation(); } }
        },
        setMessage() {}, console
    });
    vm.runInContext(source.slice(start, end), context);
    return { context, button, status, label, calls: () => calls, warning: () => warning };
}

test("cancelled warning sends no command; confirmation updates status without rebuilding the form", async () => {
    const cancel = clientSetup(false);
    await cancel.context.confirmUserEmail(userId, cancel.button);
    assert.match(cancel.warning(), /kontrollerar inte vem som äger adressen/);
    assert.equal(cancel.calls(), 0);
    const accept = clientSetup(true);
    await accept.context.confirmUserEmail(userId, accept.button);
    assert.equal(accept.calls(), 1);
    assert.equal(accept.status.email_confirmed, true);
    assert.equal(accept.label.textContent, "E-post bekräftad");
    assert.equal(accept.button.removed, true);
});

test("client reports failures instead of marking the email confirmed", async () => {
    const setup = clientSetup(true);
    setup.context.client().functions.invoke = async () => ({ error: { message: "Funktionen kunde inte nås." } });
    const messages = [];
    setup.context.setMessage = (message, isError) => messages.push({ message, isError });
    await setup.context.confirmUserEmail(userId, setup.button);
    assert.equal(setup.status.email_confirmed, false);
    assert.equal(setup.button.removed, false);
    assert.equal(setup.button.disabled, false);
    assert.equal(messages[0].isError, true);
});
