const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "js", "admin.js"), "utf8");
const start = source.indexOf("function renderUsers()");
const end = source.indexOf("\n    function onKarListClick(", start);
assert.ok(start >= 0 && end > start);

function setup() {
    let currentKar = "kar-1";
    let currentUser = "viewer";
    const list = {
        innerHTML: "",
        groups: [],
        querySelectorAll: () => list.groups
    };
    const profiles = [
        { id: "leader", email: "leader@example.test", role: "ledare", kar_id: "kar-1" },
        { id: "pending", email: "pending@example.test", role: "gast", kar_id: null, requested_kar_id: "kar-1" },
        { id: "admin", email: "admin@example.test", role: "admin", kar_id: "kar-1" },
        { id: "system", email: "system@example.test", role: "admin", kar_id: null },
        { id: "guest", email: "guest@example.test", role: "gast", kar_id: "kar-1" }
    ];
    const context = vm.createContext({
        document: { getElementById: () => list },
        auth: () => ({ getState: () => ({ karId: currentKar }), getUser: () => ({ id: currentUser }) }),
        isSystemAdmin: () => !currentKar,
        escapeHtml: value => String(value ?? "").replace(/[&<>"']/g, char => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
        }[char])),
        karName: () => "Testkår",
        karer: [{ id: "kar-1", namn: "Testkår" }], profiles,
        emailConfirmationStatus: new Map(), emailConfirmationStatusError: "",
        ROLE_OPTIONS: [{ value: "gast", label: "Gäst" }, { value: "ledare", label: "Ledare" }, { value: "admin", label: "Admin" }],
        renderedUsersContext: ""
    });
    vm.runInContext(source.slice(start, end), context);
    return { context, list, profiles, setIdentity: (user, kar) => { currentUser = user; currentKar = kar; } };
}

test("pending users remain visible first while assigned users are grouped by role", () => {
    const { context, list } = setup();
    context.renderUsers();
    const html = list.innerHTML;
    const pending = html.indexOf("Väntar på tilldelning (1)");
    const admin = html.indexOf('data-user-role="admin"');
    const leader = html.indexOf('data-user-role="ledare"');
    const guest = html.indexOf('data-user-role="gast"');
    assert.ok(pending >= 0 && pending < guest && guest < leader && leader < admin);
    assert.match(html.slice(pending, guest), /pending@example\.test/);
    assert.match(html.slice(pending, guest), /Ansöker om Testkår/);
    assert.match(html.slice(guest, leader), /guest@example\.test/);
    assert.match(html.slice(leader, admin), /leader@example\.test/);
    assert.match(html.slice(admin), /Administratörer \(2\)/);
    assert.match(html.slice(admin), /system@example\.test/);
    assert.doesNotMatch(html, /data-user-role="(?:admin|ledare|gast)" open/);
    assert.equal((html.match(/data-profile-row="pending"/g) || []).length, 1);
});

test("open role groups survive refresh but not a change of administrator or troop", () => {
    const { context, list, setIdentity } = setup();
    context.renderUsers();
    list.groups = [{ open: true, dataset: { userRole: "ledare" } }];
    context.renderUsers();
    assert.match(list.innerHTML, /data-user-role="ledare" open/);
    assert.doesNotMatch(list.innerHTML, /data-user-role="admin" open/);
    setIdentity("different", "kar-1");
    context.renderUsers();
    assert.doesNotMatch(list.innerHTML, /data-user-role="ledare" open/);
});

test("a newly assigned user moves into their collapsed role group", () => {
    const { context, list, profiles } = setup();
    context.renderUsers();
    profiles.find(profile => profile.id === "pending").kar_id = "kar-1";
    context.renderUsers();
    assert.doesNotMatch(list.innerHTML, /Väntar på tilldelning/);
    const guestGroup = list.innerHTML.slice(list.innerHTML.indexOf('data-user-role="gast"'));
    assert.match(guestGroup, /Gäster \(2\)/);
    assert.match(guestGroup, /pending@example\.test/);
});

test("unverified emails are identified and only eligible accounts get the confirm button", () => {
    const { context, list, profiles } = setup();
    profiles.push({ id: "other", email: "other@example.test", role: "gast", kar_id: null });
    context.emailConfirmationStatus = new Map([
        ["pending", { auth_email: "pending@example.test", email_confirmed: false }],
        ["guest", { auth_email: "changed@example.test", email_confirmed: false }],
        ["other", { auth_email: "other@example.test", email_confirmed: false }],
        ["system", { auth_email: "system@example.test", email_confirmed: false }],
        ["leader", { auth_email: "leader@example.test", email_confirmed: true }]
    ]);
    context.renderUsers();
    const pending = list.innerHTML.slice(0, list.innerHTML.indexOf('data-user-role="gast"'));
    assert.match(pending, /E-post inte verifierad/);
    assert.match(pending, /data-action="confirm-email" data-id="pending"/);
    assert.doesNotMatch(pending, /data-action="confirm-email" data-id="other"/);
    assert.match(list.innerHTML, /E-post inte verifierad: changed@example\.test/);
    assert.match(list.innerHTML, /data-action="confirm-email" data-id="guest"/);
    assert.doesNotMatch(list.innerHTML, /data-action="confirm-email" data-id="system"/);
    assert.doesNotMatch(list.innerHTML, /data-action="confirm-email" data-id="leader"/);
});

test("unknown verification status is shown as an error without confirmation controls", () => {
    const { context, list } = setup();
    context.emailConfirmationStatusError = "E-poststatus kunde inte hämtas.";
    context.renderUsers();
    assert.match(list.innerHTML, /role="alert">E-poststatus kunde inte hämtas/);
    assert.doesNotMatch(list.innerHTML, /data-action="confirm-email"/);
});
