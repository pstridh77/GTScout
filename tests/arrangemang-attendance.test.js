const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function createAttendancePage(options = {}) {
    const stored = options.stored || [];
    const requests = [];
    const listeners = new Set();
    const authState = {
        signedIn: options.signedIn !== false,
        canReadScouts: options.canReadScouts === true
    };
    const client = {
        from(table) {
            const request = { table, operation: "select", filters: {} };
            requests.push(request);
            const query = {
                select(columns) { request.columns = columns; return this; },
                eq(column, value) { request.filters[column] = value; return this; },
                in(column, value) { request.filters[column] = value; return this; },
                ilike(column, value) { request.filters[column] = value; return this; },
                order() { return this; },
                limit() { return this; },
                upsert(row, options) {
                    request.operation = "upsert";
                    request.row = row;
                    request.options = options;
                    return Promise.resolve({ error: null });
                },
                then(resolve, reject) {
                    const rows = table === "arrangemang_attendance"
                        ? stored.filter(row => row.kar_id === request.filters.kar_id && request.filters.arrangemang_id.includes(row.arrangemang_id))
                        : [];
                    const response = {
                        data: rows,
                        error: options.readError ? new Error(options.readError) : null
                    };
                    const result = options.deferRead && table === "arrangemang_attendance"
                        ? new Promise(resolveRead => { request.resolveRead = () => resolveRead(response); })
                        : Promise.resolve(response);
                    return result.then(resolve, reject);
                }
            };
            return query;
        }
    };
    const context = vm.createContext({
        window: {
            GTScoutSyncRetry: { withRetry: operation => operation() },
            GTScoutArrangements: { canWrite: () => authState.signedIn && options.canWrite !== false },
            GTScoutAuth: {
                getClient: () => client,
                getState: () => ({ karId: "kar-1" }),
                getUser: () => authState.signedIn ? { id: "leader-1" } : null,
                isSignedIn: () => authState.signedIn,
                isLeader: () => options.canWrite !== false,
                canReadScouts: () => authState.canReadScouts,
                onChange(callback) { listeners.add(callback); callback(); }
            },
            addEventListener() {}
        },
        document: { body: { classList: { contains: () => options.shared === true } } },
        console,
        crypto: globalThis.crypto
    });
    vm.runInContext(
        fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang-attendance-sync.js"), "utf8"),
        context
    );
    return {
        api: context.window.GTScoutArrangementAttendance,
        requests,
        authState,
        emitAuthChange() { listeners.forEach(callback => callback()); }
    };
}

test("private attendee data loads and saves only through the authenticated kår table", async () => {
    const page = createAttendancePage({
        stored: [{
            arrangemang_id: "event-1",
            kar_id: "kar-1",
            data: {
                attendees: [
                    { id: "person-1", scout_id: "scout-1", name: " Ada ", department: "Spårare", comment: "  Allergi  " },
                    { id: "duplicate", scout_id: "scout-1", name: "Duplicate", department: "Spårare" },
                    { id: "item-only", name: "Bo", department: "Rover", scope: "agenda", agenda_id: "activity-1" }
                ],
                agenda_overrides: {
                    "activity-1": { included_ids: ["person-1", "unknown"], excluded_ids: ["item-only"] }
                }
            }
        }]
    });
    page.api.init({ onChange() {} });
    page.api.setArrangements([{ id: "event-1", local_only: false }]);
    await new Promise(resolve => setImmediate(resolve));

    const loaded = page.api.get("event-1");
    assert.equal(loaded.attendees.length, 2);
    assert.equal(loaded.attendees[0].name, "Ada");
    assert.equal(loaded.attendees[0].comment, "Allergi");
    assert.deepEqual(Array.from(loaded.agenda_overrides["activity-1"].included_ids), ["person-1"]);
    assert.equal(page.requests[0].table, "arrangemang_attendance");
    assert.equal(page.requests[0].filters.kar_id, "kar-1");

    await page.api.save("event-1", loaded);
    const write = page.requests.find(request => request.operation === "upsert");
    assert.equal(write.row.kar_id, "kar-1");
    assert.equal(write.row.arrangemang_id, "event-1");
    assert.equal(write.row.data.attendees[0].comment, "Allergi");
    assert.equal(write.options.onConflict, "arrangemang_id");
});

test("signed-out and shared views never load or expose attendee data", async () => {
    for (const options of [{ signedIn: false }, { shared: true }]) {
        const page = createAttendancePage({
            ...options,
            stored: [{
                arrangemang_id: "event-1",
                kar_id: "kar-1",
                data: { attendees: [{ id: "private", name: "Privat namn" }] }
            }]
        });
        page.api.init({ onChange() {} });
        page.api.setArrangements([{ id: "event-1", local_only: false }]);
        await new Promise(resolve => setImmediate(resolve));
        assert.deepEqual(JSON.parse(JSON.stringify(page.api.get("event-1"))), { attendees: [], agenda_overrides: {} });
        assert.equal(page.requests.length, 0);
        await assert.rejects(page.api.save("event-1", { attendees: [{ id: "x", name: "Privat" }] }));
    }
});

test("signing out clears the in-memory attendance cache", async () => {
    const page = createAttendancePage({
        stored: [{
            arrangemang_id: "event-1",
            kar_id: "kar-1",
            data: { attendees: [{ id: "private", name: "Privat namn" }] }
        }]
    });
    page.api.init({ onChange() {} });
    page.api.setArrangements([{ id: "event-1", local_only: false }]);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(page.api.get("event-1").attendees[0].name, "Privat namn");

    page.authState.signedIn = false;
    page.emitAuthChange();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(JSON.parse(JSON.stringify(page.api.get("event-1"))), { attendees: [], agenda_overrides: {} });
});

test("attendance saves are blocked while reading or after a read failure", async () => {
    const pendingPage = createAttendancePage({ deferRead: true });
    pendingPage.api.init({ onChange() {} });
    pendingPage.api.setArrangements([{ id: "event-1", local_only: false }]);
    assert.equal(pendingPage.api.isLoading(), true);
    await assert.rejects(
        pendingPage.api.save("event-1", { attendees: [] }),
        /laddas fortfarande/
    );
    pendingPage.requests[0].resolveRead();
    await new Promise(resolve => setImmediate(resolve));

    const failedPage = createAttendancePage({ readError: "offline" });
    failedPage.api.init({ onChange() {} });
    failedPage.api.setArrangements([{ id: "event-1", local_only: false }]);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(failedPage.api.getError(), "offline");
    await assert.rejects(
        failedPage.api.save("event-1", { attendees: [] }),
        /kunde inte läsas/
    );
    assert.equal(failedPage.requests.some(request => request.operation === "upsert"), false);
});

test("agenda attendance inherits arrangement attendees and applies point overrides", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const start = source.indexOf("function getEffectiveAgendaAttendees(");
    const end = source.indexOf("function renderArrangementAttendance(", start);
    const context = vm.createContext({});
    vm.runInContext(source.slice(start, end), context);
    const data = {
        attendees: [
            { id: "inherited", name: "Ada", status: "planned", scope: "arrangement" },
            { id: "excluded", name: "Bo", status: "registered", scope: "arrangement" },
            { id: "declined", name: "Ce", status: "declined", scope: "arrangement" },
            { id: "included", name: "De", status: "declined", scope: "arrangement" },
            { id: "activity-only", name: "Eli", status: "planned", scope: "agenda", agenda_id: "activity-1" },
            { id: "other-activity", name: "Fox", status: "planned", scope: "agenda", agenda_id: "activity-2" }
        ],
        agenda_overrides: {
            "activity-1": { included_ids: ["included"], excluded_ids: ["excluded"] }
        }
    };
    const names = context.getEffectiveAgendaAttendees(data, "activity-1").map(person => person.name);
    assert.deepEqual(Array.from(names), ["Ada", "De", "Eli"]);
});

test("shared arrangement rendering omits attendee details", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const start = source.indexOf("function getAgendaAttendanceData(");
    const end = source.indexOf("function showReadonlyAgendaEntryDetail(", start);
    const context = vm.createContext({
        isSharedArrangementView: true,
        window: { GTScoutArrangementAttendance: { canRead: () => true } }
    });
    vm.runInContext(source.slice(start, end), context);
    assert.equal(context.renderArrangementAttendance({ id: "event-1" }, true), "");
    assert.equal(context.renderAgendaAttendanceDetails({ id: "event-1" }, { id: "activity-1" }), "");
});

test("attendance UI keeps comments editable for leaders and read-only for other members", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const start = source.indexOf("function getAgendaAttendanceData(");
    const end = source.indexOf("function showReadonlyAgendaEntryDetail(", start);
    const data = {
        attendees: [{ id: "person-1", name: "Ada <Scout>", department: "Spårare", status: "registered", comment: "Nötallergi" }],
        agenda_overrides: {}
    };
    const render = canWrite => {
        const context = vm.createContext({
            isSharedArrangementView: false,
            expandedAttendanceIds: new Set(),
            departments: ["Spårare"],
            escapeArrangementHtml: value => String(value ?? "").replace(/[&<>"']/g, character => ({
                "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
            })[character]),
            window: {
                GTScoutArrangementAttendance: {
                    canRead: () => true,
                    canWrite: () => canWrite,
                    get: () => data,
                    getError: () => "",
                    isLoading: () => false
                },
                GTScoutAuth: { canReadScouts: () => false }
            }
        });
        vm.runInContext(source.slice(start, end), context);
        return context.renderArrangementAttendance({ id: "event-1", local_only: false }, canWrite);
    };
    const leaderHtml = render(true);
    assert.match(leaderHtml, /Ada &lt;Scout&gt;/);
    assert.match(leaderHtml, /Nötallergi/);
    assert.match(leaderHtml, /data-attendance-comment/);
    assert.match(leaderHtml, /data-attendance-add-form/);
    const memberHtml = render(false);
    assert.match(memberHtml, /Nötallergi/);
    assert.doesNotMatch(memberHtml, /data-attendance-comment|data-attendance-add-form/);
});

test("named attendance is nested under participants and hidden from shared views", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const start = source.indexOf("function renderArrangementParticipants(");
    const end = source.indexOf("function closeMealRecipeDialog(", start);
    const render = shared => {
        const context = vm.createContext({
            isSharedArrangementView: shared,
            escapeArrangementHtml: value => String(value ?? ""),
            getParticipantTotals: () => ({ hasCounts: false }),
            renderArrangementAttendance: () => '<details class="arrangement-attendance-summary"><summary>Anmälda</summary></details>',
            renderParticipantDaysEditor() {},
            renderParticipantTable: () => "",
            getParticipantSummary: () => "Antal ej angivet",
            window: { GTScoutArrangementAttendance: { canRead: () => true } }
        });
        vm.runInContext(source.slice(start, end), context);
        return context.renderArrangementParticipants({ id: "event-1", departments: [], participants: {} }, false);
    };

    const html = render(false);
    const participantsStart = html.indexOf("arrangement-participants-content");
    const attendanceStart = html.indexOf("arrangement-attendance-summary");
    assert.ok(participantsStart >= 0);
    assert.ok(attendanceStart > participantsStart);
    assert.equal(render(true), "");
});

test("SQL protects private attendance by kår and strips participant data from public shares", () => {
    const sql = fs.readFileSync(path.join(__dirname, "..", "db", "arrangemang.sql"), "utf8");
    assert.match(sql, /revoke all on public\.arrangemang_attendance from public, anon/i);
    assert.match(sql, /for select to authenticated[\s\S]*kar_id = public\.current_user_kar_id\(\)/i);
    assert.match(sql, /public\.current_user_is_leader\(\)[\s\S]*kar_id = public\.current_user_kar_id\(\)/i);
    assert.match(sql, /a\.data - 'participants' - 'participant_days'/i);
    assert.match(sql, /point\.value - 'participants_override'/i);
});
