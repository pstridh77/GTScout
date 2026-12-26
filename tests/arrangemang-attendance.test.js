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
                    { id: "person-1", scout_id: "scout-1", name: " Ada ", department: "Spårare", comment: "  Allergi  ", has_allergy: true, allergy_details: " Jordnötter " },
                    { id: "duplicate", scout_id: "scout-1", name: "Duplicate", department: "Spårare" },
                    { id: "item-only", name: "Bo", department: "Rover", scope: "agenda", agenda_id: "activity-1", allergy_details: "Ska rensas när kryssrutan är av" }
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
    assert.equal(loaded.attendees[0].has_allergy, true);
    assert.equal(loaded.attendees[0].allergy_details, "Jordnötter");
    assert.equal(loaded.attendees[1].allergy_details, "");
    assert.equal(page.api.getEffectiveAttendees("event-1", "activity-1")[0].allergy_details, "Jordnötter");
    assert.deepEqual(Array.from(loaded.agenda_overrides["activity-1"].included_ids), ["person-1"]);
    assert.equal(page.requests[0].table, "arrangemang_attendance");
    assert.equal(page.requests[0].filters.kar_id, "kar-1");

    await page.api.save("event-1", loaded);
    const write = page.requests.find(request => request.operation === "upsert");
    assert.equal(write.row.kar_id, "kar-1");
    assert.equal(write.row.arrangemang_id, "event-1");
    assert.equal(write.row.data.attendees[0].comment, "Allergi");
    assert.equal(write.row.data.attendees[0].allergy_details, "Jordnötter");
    assert.equal(write.options.onConflict, "arrangemang_id");
});

test("allergy details are limited to checked attendees and saved with their registrations", async () => {
    const page = createAttendancePage();
    page.api.init({ onChange() {} });
    page.api.setArrangements([{ id: "event-1", local_only: false }]);
    await new Promise(resolve => setImmediate(resolve));

    const saved = await page.api.save("event-1", {
        attendees: [
            { id: "allergy", name: "Ada", has_allergy: true, allergy_details: ` ${"N".repeat(510)} ` },
            { id: "unchecked", name: "Bo", has_allergy: false, allergy_details: "Gammal uppgift" }
        ]
    });

    assert.equal(saved.attendees[0].allergy_details.length, 500);
    assert.equal(saved.attendees[1].allergy_details, "");
    const write = page.requests.find(request => request.operation === "upsert");
    assert.equal(write.row.data.attendees[0].has_allergy, true);
    assert.equal(write.row.data.attendees[1].has_allergy, false);
    assert.equal(write.row.data.attendees[1].allergy_details, "");
});

test("attendance dates are saved uniquely and legacy attendees default to every day", async () => {
    const page = createAttendancePage();
    page.api.init({ onChange() {} });
    page.api.setArrangements([{ id: "event-1", local_only: false }]);
    await new Promise(resolve => setImmediate(resolve));

    const saved = await page.api.save("event-1", {
        attendees: [
            { id: "legacy", name: "Ada" },
            { id: "partial", name: "Bo", attendance_dates: ["2026-07-11", "invalid", "2026-07-11", "2026-07-12"] },
            { id: "none", name: "Ce", attendance_dates: [] }
        ]
    });

    assert.equal(saved.attendees[0].attendance_dates, null);
    assert.deepEqual(Array.from(saved.attendees[1].attendance_dates), ["2026-07-11", "2026-07-12"]);
    assert.deepEqual(Array.from(saved.attendees[2].attendance_dates), []);
    const write = page.requests.find(request => request.operation === "upsert");
    assert.deepEqual(Array.from(write.row.data.attendees[1].attendance_dates), ["2026-07-11", "2026-07-12"]);
});

test("archived arrangements are excluded from named-attendance reads", async () => {
    const page = createAttendancePage({
        stored: [{
            arrangemang_id: "active-event",
            kar_id: "kar-1",
            data: { attendees: [{ id: "person-1", name: "Ada" }] }
        }]
    });
    page.api.init({ onChange() {} });
    page.api.setArrangements([
        { id: "archived-event", archived_at: "2026-10-02T10:00:00.000Z", local_only: false },
        { id: "active-event", local_only: false }
    ]);
    await new Promise(resolve => setImmediate(resolve));

    const read = page.requests.find(request => request.operation === "select");
    assert.deepEqual(Array.from(read.filters.arrangemang_id), ["active-event"]);
});

test("uncertain status survives saving and reloading for arrangement and agenda attendees", async () => {
    const page = createAttendancePage();
    page.api.init({ onChange() {} });
    page.api.setArrangements([{ id: "event-1", local_only: false }]);
    await new Promise(resolve => setImmediate(resolve));
    await page.api.save("event-1", {
        attendees: [
            { id: "person-1", name: "Ada", status: "uncertain" },
            { id: "person-2", name: "Bo", status: "uncertain", scope: "agenda", agenda_id: "activity-1" }
        ]
    });
    const saved = page.requests.find(request => request.operation === "upsert").row;
    assert.deepEqual(Array.from(saved.data.attendees, person => person.status), ["uncertain", "uncertain"]);

    const reloaded = createAttendancePage({ stored: [saved] });
    reloaded.api.init({ onChange() {} });
    reloaded.api.setArrangements([{ id: "event-1", local_only: false }]);
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(Array.from(reloaded.api.get("event-1").attendees, person => person.status), ["uncertain", "uncertain"]);
});

test("Funktionär group survives saving and reloading for arrangement and agenda attendees", async () => {
    const page = createAttendancePage();
    page.api.init({ onChange() {} });
    page.api.setArrangements([{ id: "event-1", local_only: false }]);
    await new Promise(resolve => setImmediate(resolve));
    await page.api.save("event-1", {
        attendees: [
            { id: "person-1", name: "Ada", department: "Funktionär" },
            { id: "person-2", name: "Bo", department: "Funktionär", scope: "agenda", agenda_id: "activity-1" }
        ]
    });
    const saved = page.requests.find(request => request.operation === "upsert").row;
    assert.deepEqual(Array.from(saved.data.attendees, person => person.department), ["Funktionär", "Funktionär"]);

    const reloaded = createAttendancePage({ stored: [saved] });
    reloaded.api.init({ onChange() {} });
    reloaded.api.setArrangements([{ id: "event-1", local_only: false }]);
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(Array.from(reloaded.api.get("event-1").attendees, person => person.department), ["Funktionär", "Funktionär"]);
});

function createAttendanceImportParser() {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const start = source.indexOf("function getAttendanceStatusLabels(");
    const end = source.indexOf("function getEffectiveAgendaAttendees(", start);
    const context = vm.createContext({ departments: ["Familjescouter", "Spårare", "Upptäckare", "Äventyrare", "Utmanare", "Rover", "Ledare"] });
    vm.runInContext(source.slice(start, end), context);
    return context.parseAttendanceImport;
}

test("Excel paste accepts optional headers, quoted tabs and multiline comments", () => {
    const parse = createAttendanceImportParser();
    const result = parse('\uFEFFNamn\tGrupp\tStatus\tKommentar\r\nAda\tledare\tANMÄLD\t"Mat\tallergi\r\nrad ""två"""\r\nBo\tGäst\tVet ej\t\r\n');
    assert.deepEqual(Array.from(result.errors), []);
    assert.deepEqual(JSON.parse(JSON.stringify(result.rows)), [
        { line: 2, name: "Ada", group: "ledare", department: "Ledare", status: "ANMÄLD", statusCode: "registered", comment: 'Mat\tallergi\nrad "två"', allergy: "", errors: [] },
        { line: 4, name: "Bo", group: "Gäst", department: "Gäst", status: "Vet ej", statusCode: "uncertain", comment: "", allergy: "", errors: [] }
    ]);
    const withAllergy = parse("Namn\tGrupp\tStatus\tKommentar\tAllergi\nAda\tLedare\tAnmäld\t\tNötter");
    assert.deepEqual(Array.from(withAllergy.errors), []);
    assert.equal(withAllergy.rows[0].allergy, "Nötter");
    assert.equal(withAllergy.rows[0].comment, "");
    const noHeader = parse("Namnsson\tSpårare\tPlanerad\nBo\tRover\tKan inte");
    assert.equal(noHeader.rows.length, 2);
    assert.equal(noHeader.rows[0].name, "Namnsson");
    assert.equal(noHeader.rows[1].statusCode, "declined");
    assert.deepEqual(Array.from(noHeader.errors), []);
    assert.equal(parse("Namn\tGrupp\tStatus\nAda\tLedare\tPlanerad").rows.length, 1);
    const official = parse("Ada\tfunktionär\tAnmäld");
    assert.equal(official.rows[0].department, "Funktionär");
    assert.deepEqual(Array.from(official.rows[0].errors), []);
});

test("Excel paste reports malformed input and invalid rows without silently changing data", () => {
    const parse = createAttendanceImportParser();
    assert.match(parse('Ada\tLedare\tPlanerad\t"bruten').errors[0], /Rad 1.*saknar avslutande/);
    assert.match(parse('Ada\tLedare\tPlanerad\t"ok"fel').errors[0], /Rad 1.*oväntad text/);
    assert.match(parse("Namn\tGrupp\tStatus\tKommentar").errors[0], /minst en deltagare/);
    const result = parse(`\tOkänd\tKanske\t${"x".repeat(2001)}\n${"A".repeat(121)}\tLedare\tAnmäld\tKommentar\textra\textra`);
    assert.equal(result.rows.length, 2);
    assert.match(result.rows[0].errors.join(" "), /Namn saknas/);
    assert.match(result.rows[0].errors.join(" "), /Okänd grupp/);
    assert.match(result.rows[0].errors.join(" "), /Okänd status/);
    assert.match(result.rows[0].errors.join(" "), /2000 tecken/);
    assert.match(result.rows[1].errors.join(" "), /tre, fyra eller fem kolumner/);
    assert.match(result.rows[1].errors.join(" "), /120 tecken/);
    assert.match(parse(`Ada\tLedare\tAnmäld\t\t${"x".repeat(501)}`).rows[0].errors.join(" "), /Allergin får vara högst 500 tecken/);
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

test("agenda attendance applies day availability before point overrides", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const start = source.indexOf("function isAttendingOnDate(");
    const end = source.indexOf("function renderArrangementAttendance(", start);
    const context = vm.createContext({});
    vm.runInContext(source.slice(start, end), context);
    const data = {
        attendees: [
            { id: "inherited", name: "Ada", status: "planned", scope: "arrangement" },
            { id: "excluded", name: "Bo", status: "registered", scope: "arrangement" },
            { id: "declined", name: "Ce", status: "declined", scope: "arrangement" },
            { id: "included", name: "De", status: "declined", scope: "arrangement" },
            { id: "other-day", name: "Gia", status: "registered", scope: "arrangement", attendance_dates: ["2026-07-12"] },
            { id: "activity-only", name: "Eli", status: "planned", scope: "agenda", agenda_id: "activity-1" },
            { id: "other-activity", name: "Fox", status: "planned", scope: "agenda", agenda_id: "activity-2" }
        ],
        agenda_overrides: {
            "activity-1": { included_ids: ["included", "other-day"], excluded_ids: ["excluded"] }
        }
    };
    const names = context.getEffectiveAgendaAttendees(data, "activity-1", "2026-07-11").map(person => person.name);
    assert.deepEqual(Array.from(names), ["Ada", "De", "Eli"]);
    const nextDayNames = context.getEffectiveAgendaAttendees(data, "activity-1", "2026-07-12").map(person => person.name);
    assert.deepEqual(Array.from(nextDayNames), ["Ada", "De", "Gia", "Eli"]);
});

test("saving a programpunkt preserves overrides for attendees unavailable that day", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const unavailableInputs = ["person-1", "person-2"].map(id => ({
        checked: false,
        dataset: { agendaAttendancePerson: id, agendaAttendanceUnavailable: "true" }
    }));
    const editor = {
        querySelectorAll: selector => selector === "[data-agenda-attendance-person]" ? unavailableInputs : []
    };
    const data = {
        attendees: [
            { id: "person-1", name: "Ada", scope: "arrangement" },
            { id: "person-2", name: "Bo", scope: "arrangement" }
        ],
        agenda_overrides: {
            "activity-1": { included_ids: ["person-1"], excluded_ids: ["person-2"] }
        }
    };
    const context = vm.createContext({
        window: { GTScoutArrangementAttendance: { canRead: () => true, isLoading: () => false, getError: () => "" } },
        agendaEntryDialogFields: { querySelector: () => editor },
        getAgendaAttendanceData: () => JSON.parse(JSON.stringify(data))
    });
    vm.runInContext(source.slice(source.indexOf("function readAgendaAttendance("), source.indexOf("function readAgendaFromDom(")), context);

    const saved = context.readAgendaAttendance("event-1", "activity-1");

    assert.deepEqual(Array.from(saved.agenda_overrides["activity-1"].included_ids), ["person-1"]);
    assert.deepEqual(Array.from(saved.agenda_overrides["activity-1"].excluded_ids), ["person-2"]);
});

test("agenda attendance survives a pending arrangement save and a failed retry", async () => {
    const page = createAttendancePage({
        stored: [{
            arrangemang_id: "event-1", kar_id: "kar-1",
            data: { attendees: [{ id: "inherited", name: "Ada", department: "Ledare", status: "registered" }], agenda_overrides: {} }
        }]
    });
    page.api.init({ onChange() {} });
    page.api.setArrangements([{ id: "event-1", local_only: false }]);
    await new Promise(resolve => setImmediate(resolve));
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const status = { textContent: "" };
    const saveButton = { disabled: false };
    const checkbox = { checked: false, dataset: { agendaAttendancePerson: "inherited" } };
    const guestFields = {
        "[data-agenda-attendee-name]": { value: "Guest" },
        "[data-agenda-attendee-department]": { value: "Gäst" },
        "[data-agenda-attendee-status]": { value: "registered" },
        "[data-agenda-attendee-comment]": { value: "Guest comment" }
    };
    const guest = { dataset: { personId: "guest-1" }, querySelector: selector => guestFields[selector] };
    const editor = { querySelectorAll: selector => selector === "[data-agenda-attendance-person]" ? [checkbox] : [guest] };
    const auth = { getUser: () => ({ id: "leader-1" }), getState: () => ({ karId: "kar-1" }) };
    const context = vm.createContext({
        agendaEntrySaveInFlight: false,
        attendanceSaveInFlight: false,
        agendaAttendanceSaveHold: null,
        activeAgendaEntryId: "activity-1",
        activeAgendaEntryIsNew: true,
        activeAgendaEntryIsCopy: false,
        arrangements: [{ id: "event-1", local_only: false }],
        window: { GTScoutArrangementAttendance: page.api, GTScoutAuth: auth, GTScoutArrangements: {} },
        document: { getElementById: id => id === "saveAgendaEntryBtn" ? saveButton : status },
        agendaEntryDialogFields: { querySelector: () => editor },
        isArrangementDetailEditable: () => true,
        closeAgendaEntryDialog() { context.closed = true; context.agendaAttendanceSaveHold = null; context.syncAttendanceArrangements(context.arrangements); },
        showArrangementToast() {},
        arrangementSyncStatus: { textContent: "" }
    });
    vm.runInContext(source.slice(source.indexOf("function getAgendaAttendanceData("), source.indexOf("function getAttendanceStatusLabels(")), context);
    vm.runInContext(source.slice(source.indexOf("function readAgendaAttendance("), source.indexOf("function readAgendaFromDom(")), context);
    const saveStart = source.indexOf("async function saveAgendaEntryChanges(");
    vm.runInContext(source.slice(saveStart, source.indexOf('document.getElementById("responsibilityDialogRole")', saveStart)), context);
    let fail = true;
    context.window.GTScoutArrangements.save = async item => {
        assert.equal(context.attendanceSaveInFlight, true);
        context.arrangements = [{ ...item, local_only: true }];
        context.syncAttendanceArrangements(context.arrangements);
        if (fail) return { localOnly: true, error: new Error("offline") };
        context.arrangements = [{ ...item, local_only: false }];
        context.syncAttendanceArrangements(context.arrangements);
        return { localOnly: false };
    };
    const agenda = [{ id: "activity-1" }];
    const draft = context.readAgendaAttendance("event-1", "activity-1");
    context.attendanceSaveInFlight = true;
    await context.saveAgendaEntryChanges(context.arrangements[0], agenda, "Sparat", draft);
    assert.match(status.textContent, /sparas redan/);
    assert.equal(page.requests.filter(request => request.operation === "upsert").length, 0);
    context.attendanceSaveInFlight = false;
    await context.saveAgendaEntryChanges(context.arrangements[0], agenda, "Sparat", draft);
    assert.match(status.textContent, /Namngivna deltagare och kommentarer sparas inte lokalt/);
    assert.equal(context.activeAgendaEntryIsNew, false);
    assert.equal(context.closed, undefined);
    assert.equal(context.attendanceSaveInFlight, false);
    assert.equal(page.api.isLoading(), false);
    assert.equal(page.api.get("event-1").attendees[0].name, "Ada");
    assert.equal(page.requests.filter(request => request.operation === "select").length, 1);

    fail = false;
    await context.saveAgendaEntryChanges(context.arrangements[0], agenda, "Sparat", context.readAgendaAttendance("event-1", "activity-1"));
    const write = page.requests.find(request => request.operation === "upsert");
    assert.deepEqual(Array.from(write.row.data.agenda_overrides["activity-1"].excluded_ids), ["inherited"]);
    assert.equal(write.row.data.attendees.find(person => person.id === "guest-1").comment, "Guest comment");
    assert.equal(context.closed, true);
    const reloaded = createAttendancePage({ stored: [write.row] });
    reloaded.api.init({ onChange() {} });
    reloaded.api.setArrangements([{ id: "event-1", local_only: false }]);
    await new Promise(resolve => setImmediate(resolve));
    const loaded = reloaded.api.get("event-1");
    assert.deepEqual(Array.from(loaded.agenda_overrides["activity-1"].excluded_ids), ["inherited"]);
    assert.equal(loaded.attendees.find(person => person.id === "guest-1").name, "Guest");

    const writesBefore = page.requests.filter(request => request.operation === "upsert").length;
    context.window.GTScoutArrangements.save = async () => {
        auth.getState = () => ({ karId: "other-kar" });
        return { localOnly: false };
    };
    await context.saveAgendaEntryChanges(context.arrangements[0], agenda, "Sparat", context.readAgendaAttendance("event-1", "activity-1"));
    assert.match(status.textContent, /Inloggning eller kår ändrades/);
    assert.equal(page.requests.filter(request => request.operation === "upsert").length, writesBefore);
});

test("attendance updates do not replace the agenda editor during a pending save", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const start = source.indexOf("window.GTScoutArrangementAttendance?.init({");
    const end = source.indexOf("window.GTScoutArrangements.init({", start);
    let onChange;
    let renders = 0;
    let readable = true;
    const context = vm.createContext({
        agendaAttendeeContext: null,
        agendaAttendanceSaveHold: { arrangementId: "event-1" },
        agendaEntryModal: { classList: { contains: () => false } },
        agendaEntryDetailModal: { classList: { contains: () => true } },
        agendaEntryDialogFields: { contains: () => false },
        arrangements: [{ id: "event-1" }],
        activeAgendaArrangementId: "event-1",
        document: { activeElement: {} },
        window: { GTScoutArrangementAttendance: { init: config => { onChange = config.onChange; }, canRead: () => readable } },
        renderArrangements() {},
        renderAgendaEntryDialog() { renders++; },
        readAgendaEntryDialog: () => ({})
    });
    vm.runInContext(source.slice(start, end), context);
    onChange();
    assert.equal(renders, 0);
    readable = false;
    onChange();
    assert.equal(renders, 1);
    readable = true;
    context.agendaAttendanceSaveHold = null;
    onChange();
    assert.equal(renders, 2);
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
        attendees: [
            { id: "person-1", name: "Ada <Scout>", department: "Spårare", status: "registered", comment: "Nötallergi\n<Observera>" },
            { id: "person-2", name: "Bo", department: "Ledare", status: "planned", comment: "", attendance_dates: ["2026-07-12"] }
        ],
        agenda_overrides: {}
    };
    const render = (canWrite, editing = canWrite, drafts = new Map()) => {
        const context = vm.createContext({
            isSharedArrangementView: false,
            attendanceDrafts: drafts,
            expandedAttendanceIds: new Set(),
            expandedAttendanceRowIds: new Set(["event-1:person-1"]),
            departments: ["Spårare"],
            arrangementDates: () => ["2026-07-11", "2026-07-12"],
            formatArrangementDate: date => date,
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
                GTScoutAuth: { canReadScouts: () => false, getUser: () => ({ id: "user-1" }), getState: () => ({ karId: "kar-1" }) }
            }
        });
        vm.runInContext(source.slice(start, end), context);
        return context.renderArrangementAttendance({
            id: "event-1", local_only: false, start_date: "2026-07-11", end_date: "2026-07-12"
        }, editing);
    };
    const leaderHtml = render(true);
    assert.match(leaderHtml, /Ada &lt;Scout&gt;/);
    assert.match(leaderHtml, /Nötallergi/);
    assert.match(leaderHtml, /data-attendance-comment/);
    assert.match(leaderHtml, /data-attendance-add-form/);
    assert.match(leaderHtml, /data-attendance-manual-status/);
    assert.match(leaderHtml, /<option value="Funktionär">Funktionär<\/option>/);
    assert.match(leaderHtml, /data-attendance-manual-comment/);
    assert.match(leaderHtml, /<span class="visually-hidden">Eventuell Allergi<\/span><textarea rows="2" maxlength="500" data-attendance-allergy-details>/);
    assert.doesNotMatch(leaderHtml, /data-attendance-has-allergy/);
    assert.match(leaderHtml, /class="arrangement-attendee-row"[^>]* open/);
    assert.match(leaderHtml, /data-person-id="person-2"><summary><span class="arrangement-attendee-fields"><strong>Bo[\s\S]*?data-attendance-department-preview>Ledare<\/span>[\s\S]*?data-attendance-status-preview>Planerad<\/span>/);
    assert.match(leaderHtml, /data-person-id="person-1"[\s\S]*?<select data-attendance-department>[\s\S]*?<option value="Spårare" selected>Spårare<\/option>[\s\S]*?<option value="Funktionär">Funktionär<\/option>/);
    assert.match(leaderHtml, /data-attendance-comment-preview>Nötallergi\n&lt;Observera&gt;/);
    assert.match(leaderHtml, /data-attendance-allergy-preview><\/span>/);
    assert.match(leaderHtml, /<span>Dagar<\/span>/);
    assert.match(leaderHtml, /data-attendance-date="2026-07-11" checked/);
    assert.match(leaderHtml, /data-attendance-date="2026-07-12" checked/);
    assert.match(leaderHtml, /<details class="arrangement-attendance-date-picker"><summary><span class="visually-hidden">Närvaro: <\/span><span data-attendance-date-label>Alla dagar<\/span>/);
    assert.match(leaderHtml, /data-person-id="person-2"[\s\S]*?data-attendance-date="2026-07-11"><span>2026-07-11<\/span>[\s\S]*?data-attendance-date="2026-07-12" checked/);
    assert.match(leaderHtml, /data-person-id="person-2"[\s\S]*?<details class="arrangement-attendance-date-picker" open><summary><span class="visually-hidden">Närvaro: <\/span>/);
    assert.match(leaderHtml, /arrangement-attendee-name-field[\s\S]*?arrangement-attendee-group[\s\S]*?arrangement-attendee-status[\s\S]*?arrangement-attendance-date-picker[\s\S]*?arrangement-attendee-comment[\s\S]*?arrangement-attendee-allergy[\s\S]*?arrangement-attendee-actions-row[\s\S]*?data-remove-attendee="person-1"[\s\S]*?data-attendance-row-actions/);
    assert.match(leaderHtml, /type="button" data-add-manual-attendee/);
    assert.match(leaderHtml, /type="button" data-open-attendance-import/);
    assert.match(leaderHtml, /data-save-attendee>Spara/);
    assert.match(leaderHtml, /data-undo-attendee>Ångra/);
    assert.doesNotMatch(leaderHtml, /data-save-attendance/);
    assert.match(leaderHtml, /data-attendance-manual-name[\s\S]*data-attendance-manual-department[\s\S]*data-attendance-manual-status[\s\S]*data-attendance-manual-comment[\s\S]*data-add-manual-attendee>Lägg till deltagare/);
    const drafts = new Map([["event-1:person-1", {
        userId: "user-1", karId: "kar-1",
        values: { department: "Funktionär", status: "uncertain", comment: "Utkast", allergy: "Mjölk" }
    }]]);
    assert.match(render(true, true, drafts), /data-attendance-dirty> · Osparad/);
    assert.match(render(true, true, drafts), /data-attendance-comment-preview>Utkast/);
    drafts.get("event-1:person-1").userId = "other-user";
    assert.doesNotMatch(render(true, true, drafts), /data-attendance-comment-preview>Utkast/);
    for (const memberHtml of [render(false), render(true, false)]) {
        assert.match(memberHtml, /<ul class="arrangement-attendance-readonly-list" role="list">/);
        assert.match(memberHtml, /<li class="arrangement-attendee-readonly"><details class="arrangement-attendee-readonly-detail"><summary>[\s\S]*?<strong>Ada &lt;Scout&gt;<\/strong>[\s\S]*?Nötallergi\n&lt;Observera&gt;[\s\S]*?<\/summary><\/details><\/li>/);
        assert.match(memberHtml, /<strong>Bo<\/strong>[\s\S]*?Ledare<\/span>[\s\S]*?Planerad<\/span>/);
        assert.match(memberHtml, /data-attendance-allergy-preview><\/span>/);
        assert.doesNotMatch(memberHtml, /data-attendance-row|data-attendance-department|data-attendance-comment|data-attendance-add-form|data-open-attendance-import/);
    }
    data.attendees = [];
    assert.match(render(false), /Inga namngivna deltagare/);
    assert.doesNotMatch(render(false), /arrangement-attendance-readonly-list/);
    data.attendees = [{ id: "legacy", name: "Ada", department: "Spårare", status: "registered", has_allergy: true, allergy_details: "" }];
    assert.match(render(true), /data-attendance-allergy-details>Allergi ej specificerad<\/textarea>/);
    assert.match(render(false), /<details class="arrangement-attendee-readonly-detail"><summary>[\s\S]*?MATALLERGI · Ej specificerad[\s\S]*?<\/summary><\/details>/);
});

test("arrangement attendees are sorted by group and displayed status without changing stored order", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const start = source.indexOf("function getAgendaAttendanceData(");
    const end = source.indexOf("function showReadonlyAgendaEntryDetail(", start);
    const data = {
        attendees: [
            { id: "1", name: "Äventyr", department: "Äventyrare", status: "registered" },
            { id: "2", name: "Planerad först", department: "Spårare", status: "planned" },
            { id: "3", name: "Avböjd", department: "Spårare", status: "declined" },
            { id: "4", name: "Anmäld", department: "Spårare", status: "registered" },
            { id: "5", name: "Ledare", department: "Ledare", status: "planned" },
            { id: "6", name: "Planerad sist", department: "Spårare", status: "planned" },
            { id: "7", name: "Endast programpunkt", department: "Ledare", status: "registered", scope: "agenda" },
            { id: "8", name: "Osäker", department: "Spårare", status: "uncertain" }
        ],
        agenda_overrides: {}
    };
    const originalOrder = data.attendees.map(person => person.id);
    const context = vm.createContext({
        isSharedArrangementView: false,
        attendanceDrafts: new Map(),
        expandedAttendanceIds: new Set(),
        expandedAttendanceRowIds: new Set(),
        departments: ["Spårare"],
        escapeArrangementHtml: value => String(value ?? ""),
        window: {
            GTScoutArrangementAttendance: {
                canRead: () => true, canWrite: () => true,
                get: () => data, getError: () => "", isLoading: () => false
            },
            GTScoutAuth: { canReadScouts: () => false }
        }
    });
    vm.runInContext(source.slice(start, end), context);
    const expected = ["Ledare", "Anmäld", "Avböjd", "Planerad först", "Planerad sist", "Osäker", "Äventyr"];
    for (const canEdit of [false, true]) {
        const html = context.renderArrangementAttendance({ id: "event-1" }, canEdit);
        const positions = expected.map(name => html.indexOf(`<strong>${name}${canEdit ? "<span " : "</strong>"}`));
        assert.ok(positions.every((position, index) => position >= 0 && (index === 0 || position > positions[index - 1])));
        assert.doesNotMatch(html, /Endast programpunkt/);
    }
    assert.deepEqual(data.attendees.map(person => person.id), originalOrder);
});

test("uncertain attendees retain their status in arrangements and agenda views", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const data = {
        attendees: [
            { id: "person-1", name: "Ada", department: "Spårare", status: "uncertain", comment: "" },
            { id: "person-2", name: "Bo", department: "Spårare", status: "uncertain", comment: "", scope: "agenda", agenda_id: "activity-1" },
            { id: "person-3", name: "Ce", department: "Spårare", status: "declined", comment: "" }
        ],
        agenda_overrides: { "activity-1": { included_ids: ["person-3"], excluded_ids: [] } }
    };
    const context = vm.createContext({
        isSharedArrangementView: false,
        attendanceDrafts: new Map(),
        expandedAttendanceIds: new Set(),
        expandedAttendanceRowIds: new Set(),
        departments: ["Spårare"],
        escapeArrangementHtml: value => String(value ?? ""),
        isArrangementDetailEditable: () => true,
        getParticipantDeviationSummary: () => "",
        window: {
            GTScoutArrangementAttendance: {
                canRead: () => true, canWrite: () => true,
                get: () => data, getError: () => "", isLoading: () => false
            },
            GTScoutAuth: { canReadScouts: () => false }
        }
    });
    vm.runInContext(source.slice(source.indexOf("function renderScheduleEntry("), source.indexOf("function showReadonlyAgendaEntryDetail(")), context);
    vm.runInContext(source.slice(source.indexOf("function renderAgendaAttendanceAddition("), source.indexOf("function renderAgendaEntryDialog(")), context);
    const item = { id: "event-1", departments: ["Spårare"] };
    const entry = { id: "activity-1", title: "Test", kind: "program", responsible: "Emma" };

    const overview = context.renderArrangementAttendance(item, true);
    assert.match(overview, /1 vet ej/);
    assert.match(overview, /<option value="uncertain" selected>Vet ej<\/option>/);
    assert.match(context.renderArrangementAttendance(item, false), /Ada<\/strong>[\s\S]*?<span>Spårare<\/span>[\s\S]*?<span>Vet ej<\/span>/);
    const editor = context.renderAgendaAttendanceEditor(item, entry);
    assert.match(editor, /data-agenda-attendance-person="person-1" checked/);
    assert.match(editor, /<option value="uncertain" selected>Vet ej<\/option>/);
    const details = context.renderAgendaAttendanceDetails(item, entry);
    assert.match(details, /data-agenda-attendee-detail="person-1"[^>]*>Ada<\/button> <span class="agenda-attendance-person-meta" data-agenda-attendee-summary-meta>Spårare · Vet ej/);
    assert.match(details, /data-agenda-attendee-detail="person-2"[^>]*>Bo<\/button> <span class="agenda-attendance-person-meta" data-agenda-attendee-summary-meta>Spårare · Vet ej/);
    assert.match(details, /data-agenda-attendee-detail="person-3"[^>]*>Ce<\/button> <span class="agenda-attendance-person-meta" data-agenda-attendee-summary-meta>Spårare · Kan inte/);
    const schedule = context.renderScheduleEntry(entry, null, item.id, false, item);
    assert.match(schedule, /2 vet ej/);
    assert.doesNotMatch(schedule, /planerade/);
    assert.match(schedule, /class="arrangement-schedule-responsible">Ansvarig: Emma<\/small><small class="arrangement-schedule-participant-count">2 vet ej<\/small>/);
});

test("schedule hides inherited attendee counts and shows them when an agenda list differs", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const data = {
        attendees: [
            { id: "person-1", name: "Ada", status: "registered" },
            { id: "person-2", name: "Bo", status: "registered" }
        ],
        agenda_overrides: {}
    };
    const context = vm.createContext({
        data,
        departments: ["Spårare"],
        isSharedArrangementView: false,
        window: {
            GTScoutArrangementAttendance: {
                canRead: () => true, isLoading: () => false,
                get: () => data
            }
        },
        escapeArrangementHtml: value => String(value ?? ""),
        parseScheduleTime: () => null,
        getParticipantDeviationSummary: () => "",
        getMealRecipeIds: () => [],
        getMealRecipeName: () => "",
        getAgendaAttendanceData: () => data
    });
    const attendeesStart = source.indexOf("function getEffectiveAgendaAttendees(");
    const attendeesEnd = source.indexOf("function renderArrangementAttendance(", attendeesStart);
    vm.runInContext(source.slice(attendeesStart, attendeesEnd), context);
    vm.runInContext(source.slice(source.indexOf("function renderScheduleEntry("), source.indexOf("function showReadonlyAgendaEntryDetail(")), context);

    const arrangement = { id: "event-1", departments: ["Spårare"] };
    const entry = { id: "activity-1", title: "Aktivitet", kind: "activity" };
    const inherited = context.renderScheduleEntry(entry, null, arrangement.id, false, arrangement);
    assert.doesNotMatch(inherited, /arrangement-schedule-participant-count|anmälda/);

    data.agenda_overrides["activity-1"] = { included_ids: [], excluded_ids: ["person-2"] };
    const deviating = context.renderScheduleEntry(entry, null, arrangement.id, false, arrangement);
    assert.match(deviating, /1 anmälda/);
});

test("schedule day headers show daily planned totals and registered attendee counts in both layouts", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const dates = ["2027-01-22", "2027-01-23"];
    const attendanceData = {
        attendees: [
            { id: "all-days", status: "registered" },
            { id: "first-day", status: "registered", attendance_dates: [dates[0]] },
            { id: "agenda-only", status: "registered", scope: "agenda", attendance_dates: [dates[0]] },
            { id: "planned", status: "planned", attendance_dates: [dates[0]] }
        ],
        agenda_overrides: {}
    };
    const baseParticipants = { departments: { Spårare: { scouts: 10, leaders: 0, parents: 0 } }, officials: 0 };
    const firstDayParticipants = { departments: { Spårare: { scouts: 8, leaders: 0, parents: 0 } }, officials: 0 };
    const context = vm.createContext({
        departments: ["Spårare"],
        isSharedArrangementView: false,
        arrangementScheduleOverview: new Set(),
        arrangementDayExpansion: new Map(),
        arrangementSchemaExpansion: new Set(),
        isArrangementDetailEditable: () => true,
        arrangementDates: () => dates,
        formatArrangementDate: date => date,
        renderSunTimesHtml: () => "",
        getAgendaAttendanceData: () => attendanceData,
        isAttendingOnDate: (person, date) => !Array.isArray(person.attendance_dates) || person.attendance_dates.includes(date),
        parseScheduleTime: value => /^\d{2}:\d{2}$/.test(value || "") ? Number(value.slice(0, 2)) * 60 + Number(value.slice(3)) : null,
        formatScheduleTime: minutes => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`,
        getScheduleCompactClasses: () => "",
        escapeArrangementHtml: value => String(value ?? ""),
        window: {
            GTScoutParticipants: {
                resolve: (item, date) => ({ participants: item.participant_days?.[date] || item.participants })
            },
            GTScoutArrangementAttendance: {
                canRead: () => true,
                get: () => attendanceData,
                isLoading: () => false,
                getError: () => ""
            }
        }
    });
    const participantStart = source.indexOf("function getParticipantTotals(");
    const participantEnd = source.indexOf("function renderParticipantTable(", participantStart);
    vm.runInContext(source.slice(participantStart, participantEnd), context);
    const scheduleStart = source.indexOf("function getScheduleCompactClasses(");
    const scheduleEnd = source.indexOf("function getArrangementRecipeUrl(", scheduleStart);
    vm.runInContext(source.slice(scheduleStart, scheduleEnd), context);

    const item = {
        id: "event-1",
        start_date: dates[0],
        end_date: dates[1],
        start_time: "09:00",
        end_time: "17:00",
        departments: ["Spårare"],
        participants: baseParticipants,
        participant_days: { [dates[0]]: firstDayParticipants },
        agenda: []
    };
    const expectedFirstDay = /Planerat: 8 deltagare · 2 anmälda/;
    const expectedSecondDay = /Planerat: 10 deltagare · 1 anmälda/;

    const dayView = context.renderArrangementSchedule(item);
    assert.match(dayView, expectedFirstDay);
    assert.match(dayView, expectedSecondDay);

    context.arrangementScheduleOverview.add(item.id);
    const fullSchedule = context.renderArrangementSchedule(item);
    assert.match(fullSchedule, expectedFirstDay);
    assert.match(fullSchedule, expectedSecondDay);
});

test("agenda attendance lists are collapsed and show names, groups and statuses without inherited comments", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const data = {
        attendees: [
            { id: "inherited", name: "Ada <Scout>", department: "Spårare", status: "registered", comment: "Lång kommentar" },
            { id: "extra", name: "Bo", department: "Ledare", status: "planned", comment: "Extra kommentar", scope: "agenda", agenda_id: "activity-1" }
        ],
        agenda_overrides: {}
    };
    const context = vm.createContext({
        isSharedArrangementView: false,
        departments: ["Spårare", "Ledare"],
        escapeArrangementHtml: value => String(value ?? "").replace(/[&<>"']/g, character => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
        })[character]),
        isArrangementDetailEditable: () => true,
        window: { GTScoutArrangementAttendance: { canRead: () => true, canWrite: () => true, get: () => data } }
    });
    vm.runInContext(source.slice(source.indexOf("function getAgendaAttendanceData("), source.indexOf("function showReadonlyAgendaEntryDetail(")), context);
    vm.runInContext(source.slice(source.indexOf("function renderAgendaAttendanceAddition("), source.indexOf("function renderAgendaEntryDialog(")), context);
    const item = { id: "event-1" };
    const entry = { id: "activity-1" };
    const editor = context.renderAgendaAttendanceEditor(item, entry);
    assert.match(editor, /<details class="agenda-attendance-editor" data-agenda-attendance-editor><summary>Namngivna deltagare <span class="agenda-attendance-count" data-agenda-attendance-count>· 2 personer i listan<\/span><\/summary>/);
    assert.match(editor, /data-agenda-attendance-person="inherited" checked><span class="agenda-attendance-person-info"><button[^>]*data-agenda-attendee-detail="inherited"[^>]*>Ada &lt;Scout&gt;<\/button> <span class="agenda-attendance-person-meta" data-agenda-attendee-summary-meta>Spårare · Anmäld<\/span>/);
    assert.doesNotMatch(editor, /Lång kommentar/);
    assert.match(editor, /data-agenda-attendance-addition data-person-id="extra"><summary data-agenda-attendee-summary><span class="agenda-attendance-person-info"><button[^>]*data-agenda-attendee-detail="extra"[^>]*>Bo<\/button> <span class="agenda-attendance-person-meta" data-agenda-attendee-summary-meta>Ledare · Planerad<\/span>/);
    assert.match(editor, /data-agenda-attendee-comment>Extra kommentar<\/textarea>/);
    assert.match(editor, /<span>Eventuell Allergi<\/span><textarea rows="2" maxlength="500" data-agenda-attendee-allergy-details><\/textarea>/);
    assert.doesNotMatch(editor, /data-agenda-attendee-has-allergy/);
    assert.match(context.renderAgendaAttendanceAddition({ id: "legacy", name: "Bo", department: "Ledare", status: "planned", has_allergy: true, allergy_details: "" }, true), /data-agenda-attendee-allergy-details>Allergi ej specificerad<\/textarea>/);
    assert.match(context.renderAgendaAttendanceAddition({ id: "new", name: "", department: "Gäst", status: "planned", comment: "" }, true), /data-person-id="new" open>/);
    assert.match(context.renderAgendaAttendanceAddition({ id: "new", name: "Bo", department: "Funktionär", status: "planned", comment: "" }, true), /<option value="Funktionär" selected>Funktionär<\/option>/);
    assert.match(context.renderAgendaAttendanceAddition(data.attendees[1], false), /Ledare · Planerad/);
    const details = context.renderAgendaAttendanceDetails(item, entry);
    assert.match(details, /<details><summary>Anmälda till programpunkten <span class="agenda-attendance-count">· 2 personer i listan<\/span><\/summary>/);
    assert.match(details, /Ada &lt;Scout&gt;[\s\S]*Spårare · Anmäld[\s\S]*Bo[\s\S]*Ledare · Planerad/);
    assert.doesNotMatch(details, /Lång kommentar|Extra kommentar/);
    const fields = {
        "[data-agenda-attendee-name]": { value: "  Bea  " },
        "[data-agenda-attendee-department]": { value: "Ledare" },
        "[data-agenda-attendee-status]": { value: "uncertain" },
        "[data-agenda-attendee-allergy-details]": { value: "" },
        "[data-agenda-attendee-summary-name]": { textContent: "" },
        "[data-agenda-attendee-summary-meta]": { textContent: "" }
    };
    context.updateAgendaAttendanceAdditionSummary({ querySelector: selector => fields[selector] });
    assert.equal(fields["[data-agenda-attendee-summary-name]"].textContent, "Bea");
    assert.equal(fields["[data-agenda-attendee-summary-meta]"].textContent, "Ledare · Vet ej");
    fields["[data-agenda-attendee-allergy-details]"].value = "  Nötter ";
    context.updateAgendaAttendanceAdditionSummary({ querySelector: selector => fields[selector] });
    assert.equal(fields["[data-agenda-attendee-summary-meta]"].textContent, "Ledare · Vet ej · MATALLERGI");
    data.agenda_overrides["activity-1"] = { included_ids: [], excluded_ids: ["inherited"] };
    assert.match(context.renderAgendaAttendanceEditor(item, entry), /· 2 personer i listan/);
    assert.match(context.renderAgendaAttendanceDetails(item, entry), /· 1 person i listan/);
    const counter = { textContent: "" };
    const names = [{ value: "  " }, { value: "Bo" }];
    const countEditor = {
        querySelectorAll: selector => selector === "[data-agenda-attendance-person]" ? [{ checked: false }] : names,
        querySelector: () => counter
    };
    context.updateAgendaAttendanceCount(countEditor);
    assert.equal(counter.textContent, "· 2 personer i listan");
    names[0].value = "Ce";
    context.updateAgendaAttendanceCount(countEditor);
    assert.equal(counter.textContent, "· 3 personer i listan");
    names.splice(0, 2);
    context.updateAgendaAttendanceCount(countEditor);
    assert.equal(counter.textContent, "· 1 person i listan");
});

test("attendee dialog reads current comments, restores focus and clears private data", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const start = source.indexOf("function openAgendaAttendeeDetails(");
    const end = source.indexOf("function renderAgendaAttendanceEditor(", start);
    const elements = Object.fromEntries(["agendaAttendeeTitle", "agendaAttendeeMeta", "agendaAttendeeComment", "agendaAttendeeAllergyDetails", "closeAgendaAttendeeModal", "closeAgendaEntryModal", "closeAgendaEntryDetail"].map(id => [id, { textContent: "", focus() { this.focused = true; } }]));
    elements.agendaAttendeeAllergy = { classList: { toggle() {}, add() {} } };
    const modal = { classList: { add() { modal.hidden = true; }, remove() { modal.hidden = false; } } };
    const background = { tagName: "MAIN", inert: false };
    const alreadyInert = { tagName: "DIV", inert: true };
    const attendee = { id: "inherited", name: "Ada", department: "Ledare", status: "registered", comment: "Kommentar", has_allergy: true, allergy_details: "Jordnötter", scope: "arrangement" };
    const context = vm.createContext({
        isSharedArrangementView: false,
        agendaAttendeeModal: modal,
        agendaAttendeeContext: null,
        agendaAttendeeInertState: new Map(),
        agendaEntryModal: { classList: { contains: () => false } },
        document: { getElementById: id => elements[id], body: { children: [background, alreadyInert, modal] } },
        window: {
            GTScoutArrangementAttendance: { canRead: () => true },
            GTScoutAuth: { getUser: () => ({ id: "user-1" }), getState: () => ({ karId: "kar-1" }) }
        },
        getAgendaAttendanceData: () => ({ attendees: [attendee] }),
        getAttendanceStatusLabels: () => ({ planned: "Planerad", registered: "Anmäld", uncertain: "Vet ej" })
    });
    vm.runInContext(source.slice(start, end), context);
    const trigger = { dataset: { agendaAttendeeDetail: "inherited" }, isConnected: true, closest: () => null, focus() { this.focused = true; } };
    context.openAgendaAttendeeDetails(trigger, "event-1", "activity-1");
    assert.equal(elements.agendaAttendeeTitle.textContent, "Ada");
    assert.equal(elements.agendaAttendeeComment.textContent, "Kommentar");
    assert.equal(elements.agendaAttendeeAllergyDetails.textContent, "Jordnötter");
    assert.equal(background.inert, true);
    context.closeAgendaAttendeeDetails();
    assert.equal(elements.agendaAttendeeComment.textContent, "");
    assert.equal(elements.agendaAttendeeAllergyDetails.textContent, "");
    assert.equal(background.inert, false);
    assert.equal(alreadyInert.inert, true);
    assert.equal(trigger.focused, true);

    const fields = {
        "[data-agenda-attendee-name]": { value: "  Bo  " },
        "[data-agenda-attendee-department]": { value: "Spårare" },
        "[data-agenda-attendee-status]": { value: "uncertain" },
        "[data-agenda-attendee-comment]": { value: "Osparad kommentar" },
        "[data-agenda-attendee-allergy-details]": { value: "Nötter" }
    };
    const extra = { ...trigger, closest: () => ({ querySelector: selector => fields[selector] }) };
    context.openAgendaAttendeeDetails(extra, "event-1", "activity-1");
    assert.equal(elements.agendaAttendeeTitle.textContent, "Bo");
    assert.equal(elements.agendaAttendeeMeta.textContent, "Spårare · Vet ej");
    assert.equal(elements.agendaAttendeeComment.textContent, "Osparad kommentar");
    assert.equal(elements.agendaAttendeeAllergyDetails.textContent, "Nötter");
    context.closeAgendaAttendeeDetails(true);
    context.window.GTScoutArrangementAttendance.canRead = () => false;
    context.openAgendaAttendeeDetails(trigger, "event-1", "activity-1");
    assert.equal(modal.hidden, true);
    assert.equal(elements.agendaAttendeeComment.textContent, "");
});

test("manual attendee button saves the entered name, group, status and comment", async () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const start = source.indexOf("function createArrangementUuid(");
    const end = source.indexOf("function renderAgendaAttendanceDetails(", start);
    const existingData = { attendees: [{ id: "existing", comment: "Sparad" }], agenda_overrides: {} };
    const cryptoApi = { randomUUID: () => "person-1" };
    const context = vm.createContext({
        window: { crypto: cryptoApi },
        expandedAttendanceRowIds: new Set(["event-1:existing"]),
        getAttendanceDates: () => ["2026-07-11"],
        readAttendanceDates: () => ["2026-07-11"],
        getAgendaAttendanceData: () => JSON.parse(JSON.stringify(existingData)),
        saveArrangementAttendance: async (...args) => { context.saved = args; }
    });
    vm.runInContext(source.slice(start, end), context);
    const form = {
        querySelector(selector) {
            if (selector === "[data-attendance-manual-name]") return { value: "  Patric  " };
            if (selector === "[data-attendance-manual-department]") return { value: "Funktionär" };
            if (selector === "[data-attendance-manual-status]") return { value: "registered" };
            if (selector === "[data-attendance-manual-comment]") return { value: "  Kommer efter lunch  " };
            if (selector === "[data-attendance-allergy-details]") return { value: "  Nötter  " };
            return null;
        }
    };
    const card = {};
    const item = { id: "event-1", start_date: "2026-07-11", end_date: "2026-07-11" };

    await context.addManualArrangementAttendee(form, card, item);

    const [savedCard, savedItem, data, message] = context.saved;
    assert.equal(savedCard, card);
    assert.equal(savedItem, item);
    assert.deepEqual(JSON.parse(JSON.stringify(data.attendees)), [{ id: "existing", comment: "Sparad" }, {
        id: "person-1",
        scout_id: null,
        name: "Patric",
        department: "Funktionär",
        status: "registered",
        comment: "Kommer efter lunch",
        has_allergy: true,
        allergy_details: "Nötter",
        attendance_dates: null,
        scope: "arrangement",
        agenda_id: ""
    }]);
    assert.equal(context.expandedAttendanceRowIds.has("event-1:person-1"), false);
    assert.equal(context.expandedAttendanceRowIds.has("event-1:existing"), true);
    assert.equal(message, "Deltagaren har lagts till.");
});

test("editing a participant updates the collapsed group, status and comment preview", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const start = source.indexOf("function updateArrangementAttendeePreview(");
    const end = source.indexOf("async function saveArrangementAttendance(", start);
    const statusPreview = { textContent: "" };
    const departmentPreview = { textContent: "" };
    const commentPreview = { textContent: "" };
    const allergyDetails = { value: " Nötter " };
    const allergyPreview = { textContent: "" };
    const controls = {
        "[data-attendance-department]": { selectedOptions: [{ textContent: "Funktionär" }] },
        "[data-attendance-department-preview]": departmentPreview,
        "[data-attendance-status]": { selectedOptions: [{ textContent: "Anmäld" }] },
        "[data-attendance-status-preview]": statusPreview,
        "[data-attendance-comment]": { value: "  Ny <kommentar>\nrad två  " },
        "[data-attendance-comment-preview]": commentPreview,
        "[data-attendance-allergy-details]": allergyDetails,
        "[data-attendance-allergy-preview]": allergyPreview
    };
    const context = vm.createContext({
        readAttendanceDates: () => ["2026-07-11"],
        formatAttendanceDateLabel: () => "Alla dagar"
    });
    vm.runInContext(source.slice(start, end), context);
    const row = { querySelector: selector => controls[selector] };
    context.updateArrangementAttendeePreview(row);
    assert.equal(departmentPreview.textContent, "Funktionär");
    assert.equal(statusPreview.textContent, "Anmäld");
    assert.equal(commentPreview.textContent, "  Ny <kommentar>\nrad två  ");
    assert.equal(allergyPreview.textContent, "MATALLERGI · Nötter");
    allergyDetails.value = "   ";
    context.updateArrangementAttendeePreview(row);
    assert.equal(allergyPreview.textContent, "");
    controls["[data-attendance-comment]"].value = "";
    context.updateArrangementAttendeePreview(row);
    assert.equal(commentPreview.textContent, "");
});

test("typing allergy text in the add form does not update a missing attendee row", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const start = source.indexOf('arrangementsGrid.addEventListener("input",');
    const end = source.indexOf('arrangementsGrid.addEventListener("change",', start);
    const context = vm.createContext({
        arrangementsGrid: { addEventListener: (type, handler) => { context.handler = handler; } },
        arrangements: [{ id: "event-1" }],
        captureAttendanceRowDraft: (item, row) => { context.updatedRow = row; },
        clearTimeout() {},
        attendanceSearchTimer: null
    });
    vm.runInContext(source.slice(start, end), context);
    const row = { closest: () => ({ dataset: { arrangementId: "event-1" } }) };
    const event = containingRow => ({
        target: {
            matches: selector => selector.includes("[data-attendance-allergy-details]"),
            closest: selector => selector === "[data-attendance-row]" ? containingRow : null
        }
    });
    context.handler(event(null));
    assert.equal(context.updatedRow, undefined);
    context.handler(event(row));
    assert.equal(context.updatedRow, row);
});

function createAttendanceDraftHarness() {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    let data = {
        attendees: [
            { id: "person-1", scout_id: "scout-1", name: "Ada", department: "Spårare", status: "registered", comment: "", has_allergy: true, allergy_details: "" },
            { id: "person-2", name: "Bo", department: "Ledare", status: "planned", comment: "", has_allergy: false, allergy_details: "" }
        ],
        agenda_overrides: { "activity-1": { included_ids: ["person-1"], excluded_ids: [] } }
    };
    const clone = value => JSON.parse(JSON.stringify(value));
    const rows = data.attendees.map(person => {
        const fields = {
            "[data-attendance-department]": { value: person.department },
            "[data-attendance-status]": { value: person.status, selectedOptions: [{ textContent: person.status }] },
            "[data-attendance-comment]": { value: person.comment },
            "[data-attendance-allergy-details]": { value: person.has_allergy ? person.allergy_details || "Allergi ej specificerad" : "" },
            "[data-attendance-row-status]": { textContent: "" },
            "[data-attendance-row-actions]": { classList: { toggle() {}, add() {} } },
            "[data-attendance-dirty]": { hidden: true }
        };
        return {
            dataset: { personId: person.id }, fields,
            querySelector: selector => fields[selector] || null,
            querySelectorAll: () => []
        };
    });
    const card = {
        dataset: { arrangementId: "event-1" },
        querySelector: () => ({ textContent: "" }),
        querySelectorAll: () => rows
    };
    const context = vm.createContext({
        attendanceDrafts: new Map(), attendanceSaveInFlight: false, attendanceSavingRowKey: null,
        getAttendanceDates: () => ["2026-07-11"],
        getSelectedAttendanceDates: person => Array.isArray(person.attendance_dates)
            ? person.attendance_dates
            : ["2026-07-11"],
        expandedParticipantOverviewIds: new Set(), expandedAttendanceIds: new Set(),
        expandedAttendanceRowIds: new Set(["event-1:person-1", "event-1:person-2"]),
        window: {
            GTScoutAuth: { getUser: () => ({ id: "user-1" }), getState: () => ({ karId: "kar-1" }) },
            GTScoutArrangementAttendance: {
                canWrite: () => true,
                save: async (id, value) => { data = clone(value); }
            }
        },
        getAgendaAttendanceData: () => clone(data),
        isArrangementDetailEditable: () => true,
        arrangementsGrid: { querySelectorAll: () => [card] },
        renderArrangements() {}, showArrangementToast() {}
    });
    vm.runInContext(source.slice(source.indexOf("function getAttendancePersonValues("), source.indexOf("function createArrangementUuid(")), context);
    return {
        context, rows, card,
        item: { id: "event-1", start_date: "2026-07-11", end_date: "2026-07-11" },
        getData: () => clone(data), setData: value => { data = clone(value); }
    };
}

test("saving one attendee preserves other drafts and the legacy allergy", async () => {
    const { context, rows, card, item, getData } = createAttendanceDraftHarness();
    rows[0].fields["[data-attendance-department]"].value = "Funktionär";
    rows[1].fields["[data-attendance-comment]"].value = "Osparad";
    rows.forEach(row => context.captureAttendanceRowDraft(item, row));
    assert.equal(await context.saveAttendanceRow(card, item, rows[0]), true);
    const data = getData();
    assert.equal(data.attendees[0].department, "Funktionär");
    assert.equal(data.attendees[0].allergy_details, "Allergi ej specificerad");
    assert.equal(data.attendees[0].has_allergy, true);
    assert.equal(data.attendees[1].comment, "");
    assert.equal(context.attendanceDrafts.get("event-1:person-2").values.comment, "Osparad");
    assert.equal(context.attendanceDrafts.has("event-1:person-1"), false);
    assert.deepEqual(data.agenda_overrides["activity-1"].included_ids, ["person-1"]);
    rows[1].fields["[data-attendance-allergy-details]"].value = "  Nötter  ";
    context.captureAttendanceRowDraft(item, rows[1]);
    await context.saveAttendanceRow(card, item, rows[1]);
    assert.equal(getData().attendees[1].allergy_details, "Nötter");
    assert.equal(getData().attendees[1].has_allergy, true);
});

test("drafts can be reverted or undone without affecting other participants", () => {
    const { context, rows, item } = createAttendanceDraftHarness();
    rows[0].fields["[data-attendance-comment]"].value = "Ändrad";
    rows[1].fields["[data-attendance-comment]"].value = "Annat utkast";
    rows.forEach(row => context.captureAttendanceRowDraft(item, row));
    rows[0].fields["[data-attendance-comment]"].value = "";
    context.captureAttendanceRowDraft(item, rows[0]);
    assert.equal(context.attendanceDrafts.has("event-1:person-1"), false);
    context.undoAttendanceRow(item, rows[1]);
    assert.equal(rows[1].fields["[data-attendance-comment]"].value, "");
    assert.equal(context.attendanceDrafts.size, 0);
});

test("failed saves retain drafts, and editing while saving retains the newer value", async () => {
    const { context, rows, card, item, getData, setData } = createAttendanceDraftHarness();
    const row = rows[0];
    row.fields["[data-attendance-comment]"].value = "Första";
    context.captureAttendanceRowDraft(item, row);
    context.window.GTScoutArrangementAttendance.save = async () => { throw new Error("Nätverksfel"); };
    assert.equal(await context.saveAttendanceRow(card, item, row), false);
    assert.equal(context.attendanceDrafts.get("event-1:person-1").values.comment, "Första");
    assert.equal(row.fields["[data-attendance-row-status]"].textContent, "Nätverksfel");
    let finish;
    context.window.GTScoutArrangementAttendance.save = (id, value) => new Promise(resolve => {
        finish = () => { setData(value); resolve(); };
    });
    const pending = context.saveAttendanceRow(card, item, row);
    row.fields["[data-attendance-comment]"].value = "";
    context.captureAttendanceRowDraft(item, row);
    finish();
    assert.equal(await pending, true);
    assert.equal(getData().attendees[0].comment, "Första");
    assert.equal(context.attendanceDrafts.get("event-1:person-1").values.comment, "");
    assert.equal(context.attendanceDrafts.get("event-1:person-1").original.comment, "Första");
});

test("changed saved data is not overwritten by an older local draft", async () => {
    const { context, rows, card, item, getData, setData } = createAttendanceDraftHarness();
    rows[0].fields["[data-attendance-comment]"].value = "Utkast";
    context.captureAttendanceRowDraft(item, rows[0]);
    const newer = getData();
    newer.attendees[0].comment = "Annan ändring";
    setData(newer);
    assert.equal(await context.saveAttendanceRow(card, item, rows[0]), false);
    assert.equal(getData().attendees[0].comment, "Annan ändring");
    assert.match(rows[0].fields["[data-attendance-row-status]"].textContent, /ändrats sedan redigeringen/);
    assert.equal(context.attendanceDrafts.has("event-1:person-1"), true);
});

test("a save error remains visible if the original row was re-rendered", async () => {
    const { context, rows, card, item } = createAttendanceDraftHarness();
    const row = rows[0];
    row.fields["[data-attendance-comment]"].value = "Utkast";
    context.captureAttendanceRowDraft(item, row);
    const originalStatus = row.fields["[data-attendance-row-status]"];
    originalStatus.isConnected = false;
    originalStatus.closest = () => row;
    const newStatus = { textContent: "" };
    row.fields["[data-attendance-row-status]"] = newStatus;
    row.querySelector = selector => selector === "[data-attendance-row-status]" ? originalStatus : row.fields[selector] || null;
    const updatedRow = { dataset: row.dataset, querySelector: () => newStatus };
    card.querySelectorAll = () => [updatedRow];
    context.window.GTScoutArrangementAttendance.save = async () => { throw new Error("Nätverksfel"); };
    assert.equal(await context.saveAttendanceRow(card, item, row), false);
    assert.equal(newStatus.textContent, "Nätverksfel");
    assert.equal(context.attendanceDrafts.has("event-1:person-1"), true);
});

test("closing a changed row offers save, discard and continued editing", async () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const marker = source.indexOf('const summary = event.target.closest("details.arrangement-attendee-row > summary")');
    const start = source.lastIndexOf('arrangementsGrid.addEventListener("click", async event => {', marker);
    const end = source.indexOf('arrangementsGrid.addEventListener("submit",', start);
    let handler;
    const card = {};
    const status = { textContent: "" };
    const row = {
        open: true, isConnected: true, dataset: { personId: "person-1" },
        closest: selector => selector === ".arrangement-card" ? card : { dataset: { arrangementId: "event-1" } },
        querySelector: () => status
    };
    const summary = { parentElement: row };
    const context = vm.createContext({
        arrangementsGrid: { addEventListener(type, callback, capture) { assert.equal(capture, true); handler = callback; } },
        arrangements: [{ id: "event-1" }],
        attendanceDrafts: new Map([["event-1:person-1", {}]]),
        attendanceSaveInFlight: false,
        askForArrangementConfirmation: async options => { context.options = options; return context.choice; },
        saveAttendanceRow: async () => { context.saved = true; row.open = false; },
        undoAttendanceRow: () => { context.undone = true; }
    });
    vm.runInContext(source.slice(start, end), context);
    const click = async () => {
        const event = { target: { closest: selector => selector === "[data-select-all-attendance-days]" ? null : summary }, preventDefault() { this.prevented = true; }, stopPropagation() {} };
        await handler(event);
        assert.equal(event.prevented, true);
    };
    context.choice = false;
    await click();
    assert.equal(row.open, true);
    assert.equal(context.saved, undefined);
    assert.equal(context.options.confirmLabel, "Spara");
    assert.equal(context.options.alternateLabel, "Kasta ändringar");
    assert.equal(context.options.cancelLabel, "Fortsätt redigera");
    context.choice = "alternate";
    await click();
    assert.equal(context.undone, true);
    assert.equal(row.open, false);
    row.open = true;
    context.choice = true;
    await click();
    assert.equal(context.saved, true);
    assert.equal(row.open, false);
    row.open = true;
    context.attendanceSaveInFlight = true;
    await click();
    assert.equal(row.open, true);
    assert.match(status.textContent, /sparas redan/);
});

test("auth changes clear unauthorized drafts and navigation warns about remaining drafts", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const start = source.lastIndexOf("window.GTScoutAuth?.onChange(() => {");
    let userId = "user-1", karId = "kar-1", canWrite = true, authCallback, unloadCallback;
    const drafts = new Map([["event-1:person-1", { userId, karId }]]);
    const context = vm.createContext({
        attendanceDrafts: drafts, agendaAttendanceSaveHold: null, agendaAttendeeContext: null,
        attendanceImportContext: null, updateSyncStatus() {},
        window: {
            GTScoutAuth: { getUser: () => ({ id: userId }), getState: () => ({ karId }), onChange: callback => { authCallback = callback; } },
            GTScoutArrangementAttendance: { canWrite: () => canWrite },
            addEventListener: (type, callback) => { if (type === "beforeunload") unloadCallback = callback; }
        }
    });
    vm.runInContext(source.slice(start), context);
    const event = { preventDefault() { this.prevented = true; }, returnValue: undefined };
    unloadCallback(event);
    assert.equal(event.prevented, true);
    authCallback();
    assert.equal(drafts.size, 1);
    karId = "kar-2";
    authCallback();
    assert.equal(drafts.size, 0);
    drafts.set("event-1:person-1", { userId, karId });
    userId = "user-2";
    authCallback();
    assert.equal(drafts.size, 0);
    drafts.set("event-1:person-1", { userId, karId });
    canWrite = false;
    authCallback();
    assert.equal(drafts.size, 0);
    const cleanEvent = { preventDefault() { this.prevented = true; } };
    unloadCallback(cleanEvent);
    assert.equal(cleanEvent.prevented, undefined);
});

test("agenda attendance derives allergy warnings from the optional text", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const start = source.indexOf("function readAgendaAttendance(");
    const end = source.indexOf("function readAgendaFromDom(", start);
    const makeRow = (id, value) => ({
        dataset: { personId: id },
        querySelector(selector) {
            const fields = {
                "[data-agenda-attendee-name]": { value: id },
                "[data-agenda-attendee-department]": { value: "Ledare" },
                "[data-agenda-attendee-status]": { value: "registered" },
                "[data-agenda-attendee-comment]": { value: "" },
                "[data-agenda-attendee-allergy-details]": { value }
            };
            return fields[selector];
        }
    });
    const rows = [makeRow("allergy", "  Mjölk  "), makeRow("none", "   ")];
    const editor = { querySelectorAll: selector => selector === "[data-agenda-attendance-person]" ? [] : rows };
    const context = vm.createContext({
        window: { GTScoutArrangementAttendance: { canRead: () => true } },
        agendaEntryDialogFields: { querySelector: () => editor },
        getAgendaAttendanceData: () => ({ attendees: [], agenda_overrides: {} })
    });
    vm.runInContext(source.slice(start, end), context);
    const result = context.readAgendaAttendance("event-1", "activity-1");
    assert.deepEqual(Array.from(result.attendees, person => [person.has_allergy, person.allergy_details]), [[true, "Mjölk"], [false, ""]]);
});

test("bulk import uses saved data and keeps the dialog open on failure", async () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const start = source.indexOf("async function submitAttendanceImport(");
    const end = source.indexOf("async function addManualArrangementAttendee(", start);
    const status = { textContent: "" };
    const saveButton = { disabled: false, focus() { this.focused = true; } };
    const controls = [saveButton, { disabled: false }];
    const card = { isConnected: true };
    const trigger = { focus() { context.focused = true; } };
    const importContext = { arrangementId: "event-1", card, userId: "user-1", karId: "kar-1" };
    const existing = { attendees: [{ id: "existing", status: "registered", comment: "sparad" }], agenda_overrides: { activity: { excluded_ids: ["existing"] } } };
    const context = vm.createContext({
        attendanceImportContext: importContext,
        attendanceImportSaving: false,
        attendanceImportForm: { querySelectorAll: () => controls },
        document: { getElementById: id => id === "attendanceImportStatus" ? status : saveButton },
        arrangements: [{ id: "event-1" }],
        arrangementsGrid: { querySelectorAll: () => [{ dataset: { arrangementId: "event-1" }, querySelector: () => trigger }] },
        window: { GTScoutAuth: { getUser: () => ({ id: "user-1" }), getState: () => ({ karId: "kar-1" }) } },
        updateAttendanceImportPreview: () => context.preview,
        createArrangementUuid: () => "new-id",
        getAgendaAttendanceData: () => JSON.parse(JSON.stringify(existing)),
        closeAttendanceImport() { context.closed = true; context.attendanceImportContext = null; },
        saveArrangementAttendance: async (...args) => { context.saved = args; status.textContent = "Nätverksfel"; return false; }
    });
    vm.runInContext(source.slice(start, end), context);
    context.preview = { rows: [{ errors: ["Namn saknas."] }], errors: [] };
    await context.submitAttendanceImport();
    assert.equal(context.saved, undefined);
    assert.equal(context.closed, undefined);

    context.preview = { rows: [{ name: "Ada", department: "Ledare", statusCode: "uncertain", comment: "Hej", allergy: "Nötter", errors: [] }], errors: [] };
    await context.submitAttendanceImport();
    assert.equal(context.closed, undefined);
    assert.equal(status.textContent, "Nätverksfel");
    assert.equal(saveButton.disabled, false);
    assert.equal(saveButton.focused, true);
    assert.deepEqual(JSON.parse(JSON.stringify(context.saved[2])), {
        attendees: [
            { id: "existing", status: "registered", comment: "sparad" },
            { id: "new-id", scout_id: null, name: "Ada", department: "Ledare", status: "uncertain", comment: "Hej", has_allergy: true, allergy_details: "Nötter", attendance_dates: null, scope: "arrangement", agenda_id: "" }
        ],
        agenda_overrides: { activity: { excluded_ids: ["existing"] } }
    });
    assert.equal(existing.attendees.length, 1);
    context.window.GTScoutAuth.getUser = () => ({ id: "other-user" });
    context.saved = null;
    await context.submitAttendanceImport();
    assert.equal(context.closed, true);
    assert.equal(context.saved, null);
});

test("attendance snapshot saving reports failures and leaves other rows open", async () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const start = source.indexOf("async function saveArrangementAttendance(");
    const end = source.indexOf("function createArrangementUuid(", start);
    const status = { textContent: "" };
    const card = {
        querySelector(selector) {
            if (selector === "[data-attendance-status-message]") return status;
            return null;
        }
    };
    const updatedCard = {
        dataset: { arrangementId: "event-1" },
        querySelector: selector => selector === "[data-attendance-status-message]" ? status : null
    };
    const context = vm.createContext({
        window: { GTScoutArrangementAttendance: { canWrite: () => true, save: async () => {} } },
        isArrangementDetailEditable: () => true,
        expandedParticipantOverviewIds: new Set(),
        expandedAttendanceIds: new Set(),
        expandedAttendanceRowIds: new Set(["event-1:a", "event-1:b", "event-2:a"]),
        attendanceSaveInFlight: false,
        renderArrangements() { context.rowsAtRender = [...context.expandedAttendanceRowIds]; },
        arrangementsGrid: { querySelectorAll: () => [updatedCard] }
    });
    vm.runInContext(source.slice(start, end), context);

    await context.saveArrangementAttendance(card, { id: "event-1" }, { attendees: [] }, "Sparat.");

    assert.equal(context.expandedParticipantOverviewIds.has("event-1"), true);
    assert.equal(context.expandedAttendanceIds.has("event-1"), true);
    assert.deepEqual(context.rowsAtRender, ["event-1:a", "event-1:b", "event-2:a"]);
    assert.equal(status.textContent, "Sparat.");

    context.window.GTScoutArrangementAttendance.save = async () => { throw new Error("Nätverksfel"); };
    await context.saveArrangementAttendance(card, { id: "event-1" }, { attendees: [] }, "Sparat.");
    assert.deepEqual([...context.expandedAttendanceRowIds], ["event-1:a", "event-1:b", "event-2:a"]);
    assert.equal(status.textContent, "Nätverksfel");

    const importStatus = { textContent: "" };
    status.textContent = "Tidigare status";
    await context.saveArrangementAttendance(card, { id: "event-1" }, { attendees: [] }, "Sparat.", importStatus);
    assert.equal(status.textContent, "Tidigare status");
    assert.equal(importStatus.textContent, "Nätverksfel");

    context.window.GTScoutArrangementAttendance.save = async () => {};
    await context.saveArrangementAttendance(card, { id: "event-1" }, { attendees: [] }, "Sparat.");
    assert.deepEqual(context.rowsAtRender, ["event-1:a", "event-1:b", "event-2:a"]);
    assert.equal(status.textContent, "Sparat.");
});

test("removing a participant preserves other drafts and clears only the removed draft after saving", async () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const marker = source.indexOf('const saveButton = event.target.closest("[data-save-attendee]")');
    const start = source.lastIndexOf('arrangementsGrid.addEventListener("click", async event => {', marker);
    const end = source.indexOf('document.getElementById("attendanceImportText").addEventListener(', start);
    let clickHandler;
    const card = {};
    const item = { id: "event-1" };
    const context = vm.createContext({
        arrangementsGrid: { addEventListener(type, handler) { clickHandler = handler; } },
        arrangements: [item],
        attendanceDrafts: new Map([["event-1:person-1", {}], ["event-1:person-2", {}]]),
        expandedAttendanceRowIds: new Set(["event-1:person-1", "event-1:person-2"]),
        getAgendaAttendanceData: () => ({ attendees: [{ id: "person-1" }, { id: "person-2" }] }),
        askForArrangementConfirmation: async () => true,
        saveArrangementAttendance: async (...args) => { context.saved = args; args[5](); return true; }
    });
    vm.runInContext(source.slice(start, end), context);
    const click = async (selector, button) => clickHandler({
        preventDefault() {},
        target: {
            closest(query) {
                if (query === selector) return button;
                if (query === ".arrangement-attendance-summary") return { dataset: { arrangementId: item.id } };
                if (query === ".arrangement-card") return card;
                return null;
            }
        }
    });
    context.askForArrangementConfirmation = async () => false;
    await click("[data-remove-attendee]", { dataset: { removeAttendee: "person-1" } });
    assert.equal(context.saved, undefined);
    assert.equal(context.attendanceDrafts.has("event-1:person-1"), true);
    context.askForArrangementConfirmation = async () => true;
    context.saveArrangementAttendance = async () => false;
    await click("[data-remove-attendee]", { dataset: { removeAttendee: "person-1" } });
    assert.equal(context.attendanceDrafts.has("event-1:person-1"), true);
    context.saveArrangementAttendance = async (...args) => { context.saved = args; args[5](); return true; };
    await click("[data-remove-attendee]", { dataset: { removeAttendee: "person-1" } });
    assert.equal(context.saved[2].attendees.length, 1);
    assert.equal(context.saved[2].attendees[0].id, "person-2");
    assert.equal(context.attendanceDrafts.has("event-1:person-1"), false);
    assert.equal(context.attendanceDrafts.has("event-1:person-2"), true);
});

test("attendee UUID generation works when randomUUID is unavailable", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const start = source.indexOf("function createArrangementUuid(");
    const end = source.indexOf("async function addManualArrangementAttendee(", start);
    const context = vm.createContext({
        window: {
            crypto: {
                getRandomValues(bytes) {
                    bytes.set(Array.from({ length: 16 }, (_, index) => index));
                    return bytes;
                }
            }
        }
    });
    vm.runInContext(source.slice(start, end), context);

    assert.equal(context.createArrangementUuid(), "00010203-0405-4607-8809-0a0b0c0d0e0f");
});

test("named attendance is nested under participants and hidden from shared views", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "arrangemang.js"), "utf8");
    const start = source.indexOf("function renderArrangementAttendanceDailyOverview(");
    const end = source.indexOf("function closeMealRecipeDialog(", start);
    const render = (shared, options = {}, canEdit = false) => {
        const context = vm.createContext({
            isSharedArrangementView: shared,
            expandedParticipantOverviewIds: new Set(["event-1"]),
            escapeArrangementHtml: value => String(value ?? ""),
            getParticipantTotals: () => ({ hasCounts: Boolean(options.hasCounts) }),
            getAgendaAttendanceData: () => ({ attendees: options.attendees || [] }),
            getAttendanceDates: () => options.dates || [],
            getAttendanceStatusLabels: () => ({ planned: "Planerad", registered: "Anmäld", declined: "Kan inte", uncertain: "Vet ej" }),
            isAttendingOnDate: (person, date) => !Array.isArray(person.attendance_dates) || person.attendance_dates.includes(date),
            formatArrangementDate: date => date,
            renderArrangementAttendance: () => '<details class="arrangement-attendance-summary"><summary>Anmälda</summary></details>',
            renderParticipantDaysEditor() {},
            renderParticipantTable: () => options.hasCounts ? "<table>Antal</table>" : "",
            getParticipantSummary: () => "Antal ej angivet",
            window: {
                GTScoutArrangementAttendance: {
                    canRead: () => true,
                    get: () => ({ attendees: options.attendees || [] }),
                    isLoading: () => Boolean(options.loading),
                    getError: () => options.error || ""
                }
            }
        });
        vm.runInContext(source.slice(start, end), context);
        return context.renderArrangementParticipants({ id: "event-1", departments: [], participants: {} }, canEdit);
    };

    assert.equal(render(false), "");
    const html = render(false, { attendees: [{ id: "person-1", scope: "arrangement" }] });
    const participantsStart = html.indexOf("arrangement-participants-content");
    const attendanceStart = html.indexOf("arrangement-attendance-summary");
    assert.ok(participantsStart >= 0);
    assert.match(html, /class="arrangement-participants-overview"[^>]* open/);
    assert.ok(attendanceStart > participantsStart);
    assert.match(render(false, { hasCounts: true }), /class="arrangement-participants-overview"/);
    assert.match(render(false, { loading: true }), /class="arrangement-participants-overview"/);
    assert.match(render(false, {}, true), /class="arrangement-participants-overview"/);
    const daily = render(false, {
        hasCounts: true,
        dates: ["2026-07-11", "2026-07-12"],
        attendees: [
            { id: "ada", name: "Ada", department: "Spårare", status: "registered" },
            { id: "bo", name: "Bo", department: "Ledare", status: "planned", attendance_dates: ["2026-07-11"] },
            { id: "ce", name: "Ce", department: "Spårare", status: "uncertain", attendance_dates: ["2026-07-12"] },
            { id: "de", name: "De", department: "Spårare", status: "declined" }
        ]
    });
    assert.match(daily, /Namngivna anmälningar per dag/);
    assert.match(daily, /2026-07-11<\/strong><span>1 planerade · 1 anmälda/);
    assert.match(daily, /2026-07-12<\/strong><span>1 anmälda · 1 vet ej/);
    const informationStart = daily.indexOf("arrangement-participant-information");
    const estimatesStart = daily.indexOf("arrangement-participant-estimates");
    const dailyOverviewStart = daily.indexOf("arrangement-attendance-daily");
    const attendeeListStart = daily.indexOf("arrangement-attendance-summary");
    assert.ok(informationStart >= 0);
    assert.ok(informationStart < estimatesStart && estimatesStart < dailyOverviewStart && dailyOverviewStart < attendeeListStart);
    assert.match(daily, /Planerat deltagarantal/);
    assert.doesNotMatch(daily, /De<\/p>/);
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
