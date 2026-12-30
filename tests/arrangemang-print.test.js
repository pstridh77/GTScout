const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const readScript = name => fs.readFileSync(path.join(__dirname, "..", "js", name), "utf8");

test("planning print shows arrangement notes once before the schedule, not in packing", () => {
    const source = readScript("arrangemang-print.js");
    const context = vm.createContext({ window: {}, Intl });
    vm.runInContext(source.slice(source.indexOf("    function escapeHtml"), source.indexOf("    function getOverviewDates")), context);
    const arrangement = {
        title: "Läger", notes: "Gemensam <anteckning>",
        agenda: [{ date: "2027-01-22", kind: "program", title: "Aktivitet", notes: "Programanteckning" }],
        equipment: { items: [{ scope: "general", name: "Rep" }] }
    };
    const html = context.renderPlanningDocument(arrangement, [], [], []);
    assert.equal((html.match(/Gemensam &lt;anteckning&gt;/g) || []).length, 1);
    assert.ok(html.indexOf("Gemensam &lt;anteckning&gt;") < html.indexOf('<section class="schedule-section">'));
    assert.match(html, /Programanteckning/);
    assert.match(html.slice(html.indexOf('<section class="packing-section')), /Rep/);
    assert.doesNotMatch(html.slice(html.indexOf('<section class="packing-section')), /Anteckningar|Gemensam &lt;anteckning&gt;/);
    assert.doesNotMatch(context.renderPlanningDocument({ ...arrangement, notes: "" }, [], [], []), /<h2>Anteckningar<\/h2>/);
});

test("planning print omits empty sections but retains planned content", () => {
    const source = readScript("arrangemang-print.js");
    const context = vm.createContext({ window: {}, Intl });
    vm.runInContext(source.slice(source.indexOf("    function escapeHtml"), source.indexOf("    function getOverviewDates")), context);
    const arrangement = {
        title: "Läger", departments: ["Spårare", "Rover"],
        equipment: { items: [], tents_by_department: { "Spårare": { "3-manna": 0 } } }
    };
    const empty = context.renderPlanningDocument(arrangement, [], [], []);
    assert.match(empty, /<h1>Läger<\/h1>/);
    assert.doesNotMatch(empty, /intro-grid|Ansvariga och roller|Anteckningar|<h2>Schema<\/h2>|Packning och förberedelser|<h3>Tält och hängmattor<\/h3>|<h3>Checklista<\/h3>|<h3>Gemensamt<\/h3>|<h3>Spårare<\/h3>|<h3>Rover<\/h3>/);

    const filled = context.renderPlanningDocument({
        ...arrangement,
        responsibilities: [{ role: "Ledare", person: "Kim" }],
        agenda: [{ date: "2027-01-22", kind: "program", title: "Hajk", shared: false, departments: ["Spårare"], materials: ["Kompass"] }],
        checklist: [{ text: "Boka", done: false }],
        equipment: { items: [], tents_by_department: { "Spårare": { "3-manna": 2 } } }
    }, [], [], []);
    assert.match(filled, /Ansvariga och roller/);
    assert.match(filled, /<h2>Schema<\/h2>/);
    assert.match(filled, /<h2>Packning och förberedelser<\/h2>/);
    assert.match(filled, /<h3>Spårare<\/h3>[^]*Kompass/);
    assert.match(filled, /<h3>Tält och hängmattor<\/h3>[^]*2 × 3-manna/);
    assert.match(filled, /<h3>Checklista<\/h3>[^]*Boka/);
    assert.doesNotMatch(filled, /<h3>Gemensamt<\/h3>|<h3>Rover<\/h3>/);

    const generalOnly = context.renderPlanningDocument({
        ...arrangement, equipment: { items: [{ scope: "general", name: "Rep" }] }
    }, [], [], []);
    assert.match(generalOnly, /<h3>Gemensamt<\/h3>[^]*Rep/);
    assert.doesNotMatch(generalOnly, /<h3>Tält och hängmattor<\/h3>|<h3>Checklista<\/h3>|<h3>Spårare<\/h3>|<h3>Rover<\/h3>/);

    const tentsOnly = context.renderPlanningDocument({
        ...arrangement, equipment: { tents_by_department: { "Spårare": { "4-manna": 1 } } }
    }, [], [], []);
    assert.match(tentsOnly, /Packning och förberedelser[^]*<h3>Tält och hängmattor<\/h3>[^]*1 × 4-manna/);
    assert.doesNotMatch(tentsOnly, /packing-grid|<h3>Checklista<\/h3>/);
    const hammocksOnly = context.renderPlanningDocument({
        ...arrangement, equipment: { tents_by_department: { "Spårare": { "Hängmatta": 2 }, "Rover": { "Hängmatta": 1 } } }
    }, [], [], []);
    assert.match(hammocksOnly, /<h3>Tält och hängmattor<\/h3>[^]*<strong>Spårare:<\/strong> 2 × Hängmatta/);
    assert.match(hammocksOnly, /<strong>Rover:<\/strong> 1 × Hängmatta/);
    const checklistOnly = context.renderPlanningDocument({
        ...arrangement, checklist: [{ text: "Boka", done: false }]
    }, [], [], []);
    assert.match(checklistOnly, /Packning och förberedelser[^]*<h3>Checklista<\/h3>[^]*Boka/);
    assert.doesNotMatch(checklistOnly, /packing-grid|<h3>Tält och hängmattor<\/h3>/);
});

test("planning print shows copied package quantities and weighs only known equipment", () => {
    const source = readScript("arrangemang-print.js");
    const context = vm.createContext({ window: {}, Intl });
    vm.runInContext(source.slice(source.indexOf("    function escapeHtml"), source.indexOf("    function getOverviewDates")), context);
    const html = context.renderPlanningDocument({
        title: "Hajk", equipment: {
            material_format: 1,
            items: [
                { id: "box", name: "Låda 1", scope: "general", group: "Grönt skåp", description: "Bestick", quantity: 2, unit_weight: 4.6 },
                { id: "pot", name: "Kastrull", scope: "kitchen", group: "Kök", quantity: 3, unit_weight: 1.2 },
                { id: "unknown", name: "Vattenbehållare", scope: "general", quantity: 1, unit_weight: null }
            ]
        },
        agenda: [{ id: "activity", kind: "program", title: "Matlagning", materials: ["Aktivitetsrep"] }]
    }, [], [], []);
    assert.match(html, /2 × Låda 1/);
    assert.match(html, /4,6 kg\/st · 9,2 kg/);
    assert.match(html, /3 × Kastrull/);
    assert.match(html, /Känd delvikt: 12,8 kg · vikt eller antal saknas för 1 rad/);
    assert.match(html, /Aktivitetsrep/);
    assert.doesNotMatch(html, /Känd delvikt[^]*Aktivitetsrep/);
    const old = context.renderPlanningDocument({
        title: "Äldre", equipment: { items: [{ id: "manual", name: "Rep", scope: "general" }] }
    }, [], [], []);
    assert.doesNotMatch(old, /Beräknad materialvikt|Känd delvikt/);
});

test("planning print reports trailer loads, capacity overages and missing allocations", () => {
    const source = readScript("arrangemang-print.js");
    const context = vm.createContext({ window: {}, Intl });
    vm.runInContext(readScript("slap-packplan.js"), context);
    vm.runInContext(source.slice(source.indexOf("    function escapeHtml"), source.indexOf("    function getOverviewDates")), context);
    const html = context.renderPlanningDocument({
        title: "Hajk",
        equipment: { material_format: 2, items: [
            { name: "Stormkök", scope: "general", quantity: 3, unit_weight: 2, components: ["Brännare", "Kastruller"], trailer_id: "small" },
            { name: "Vatten", quantity: 1, unit_weight: null, trailer_id: "small" },
            { name: "Tält", quantity: 1, unit_weight: 4 }
        ] }
    }, [], [], [], [{ id: "small", name: "Lilla släpet", payload_kg: 5 }]);
    assert.match(html, /Lilla släpet · 6 kg känd last av 5 kg/);
    assert.match(html, /<h3>Packlista per släp<\/h3>/);
    assert.match(html, /3 × Stormkök[^]*Ingår:<\/small><ul><li>Brännare<\/li><li>Kastruller<\/li>/);
    assert.doesNotMatch(html, /<h3>Gemensamt<\/h3>[^]*Stormkök/);
    assert.match(html, /Överskrider lastvikten med 1 kg/);
    assert.match(html, /Vikt eller antal saknas för 1 rad/);
    assert.match(html, /Ej fördelat · 1 materialrad · 4 kg känd vikt/);
    assert.match(html, /<h4>Ej fördelat ·[^]*1 × Tält · 4 kg\/st · 4 kg/);
    assert.match(html, /inte en kontroll av laglig eller säker last/);
});

test("planning print splits one material row across trailers and prints only its remainder as unassigned", () => {
    const source = readScript("arrangemang-print.js");
    const context = vm.createContext({ window: {}, Intl });
    vm.runInContext(readScript("slap-packplan.js"), context);
    vm.runInContext(source.slice(source.indexOf("    function escapeHtml"), source.indexOf("    function getOverviewDates")), context);
    const html = context.renderPlanningDocument({
        title: "Hajk",
        equipment: { material_format: 3, items: [{
            id: "stove", name: "Stormkök", scope: "general", group: "Kök",
            quantity: 5, unit_weight: 2, components: ["Brännare"],
            trailer_allocations: [
                { trailer_id: "small", quantity: 2 },
                { trailer_id: "large", quantity: 1 }
            ]
        }] }
    }, [], [], [], [
        { id: "small", name: "Lilla släpet", payload_kg: 4 },
        { id: "large", name: "Stora släpet", payload_kg: 3 }
    ]);

    assert.match(html, /Lilla släpet · 4 kg känd last av 4 kg/);
    assert.match(html, /Stora släpet · 2 kg känd last av 3 kg/);
    assert.match(html, /2 × Stormkök[^]*Kök/);
    assert.match(html, /1 × Stormkök[^]*Kök/);
    assert.match(html, /Ej fördelat · 1 materialrad · 4 kg känd vikt/);
    assert.match(html, /<h4>Ej fördelat ·[^]*2 × Stormkök · 2 kg\/st · 4 kg/);
    const generalList = html.slice(html.indexOf("<h3>Gemensamt</h3>"), html.indexOf("</section>", html.indexOf("<h3>Gemensamt</h3>")));
    assert.match(generalList, /2 × Stormkök/);
    assert.doesNotMatch(generalList, /1 × Stormkök/);
    assert.match(html, /Beräknad materialvikt: 10 kg/);
});

test("planning schedule prints effective agenda participant counts including zero", () => {
    const source = readScript("arrangemang-print.js");
    const context = vm.createContext({ window: {}, Intl });
    vm.runInContext(readScript("participants.js"), context);
    vm.runInContext(source.slice(source.indexOf("    function escapeHtml"), source.indexOf("    function getOverviewDates")), context);
    const arrangement = {
        title: "Hajk", departments: ["Spårare"],
        participants: { departments: { "Spårare": { scouts: 8, leaders: 2, parents: 0 } }, officials: 0 },
        agenda: [
            { kind: "activity", date: "2027-01-22", title: "Hajk", participants_override: { departments: { "Spårare": { scouts: 0, leaders: 0 } } } },
            { kind: "program", date: "2027-01-22", title: "Samling" }
        ]
    };
    const html = context.renderPlanningDocument(arrangement, [], [], []);
    assert.match(html, /Aktivitet · Spårare · 0 deltagare/);
    assert.match(html, /Program · Spårare · 10 deltagare/);
});

test("attendance report separates planned totals, statuses and agenda deviations; comments are opt-in", () => {
    const source = readScript("arrangemang-print.js");
    const context = vm.createContext({ window: {}, Intl });
    vm.runInContext(readScript("participants.js"), context);
    vm.runInContext(source.slice(source.indexOf("    function escapeHtml"), source.indexOf("    function getOverviewDates")), context);
    const arrangement = {
        title: "Läger", start_date: "2027-01-22", end_date: "2027-01-23", location: "Skogen", departments: ["Spårare", "Ledare"],
        participants: { departments: { "Spårare": { scouts: 4, leaders: 1, parents: 0 }, "Ledare": { leaders: null } }, officials: 1 },
        agenda: [
            { id: "same", title: "Samling", date: "2027-01-22" },
            { id: "changed", title: "Hajk", date: "2027-01-22", participants_override: { departments: { "Spårare": { scouts: 0 } } } }
        ]
    };
    const ada = { id: "ada", name: "Ada <A>", department: "Spårare", status: "registered", comment: "Privat <text>", attendance_dates: ["2027-01-22"] };
    const bo = { id: "bo", name: "Bo", department: "Ledare", status: "uncertain", comment: "" };
    const declined = { id: "ce", name: "Ce", department: "Spårare", status: "declined", comment: "" };
    const guest = { id: "guest", name: "Gäst", department: "Gäst", status: "planned", comment: "Extra privat" };
    const report = { attendees: [ada, bo, declined], agendaAttendees: { same: [ada, bo], changed: [bo, guest] } };
    const html = context.renderAttendanceReport(arrangement, report);
    assert.match(html, /Läger/);
    assert.match(html, /Skogen/);
    assert.match(html, /6 deltagare · preliminärt/);
    assert.match(html, /Anmäld: 1 · Planerad: 0 · Vet ej: 1 · Kan inte: 1/);
    assert.match(html, /Ada &lt;A&gt;/);
    assert.match(html, /<th>Dagar<\/th>/);
    assert.ok(html.includes(`<td>${context.formatDate("2027-01-22", { weekday: "short", day: "numeric", month: "short" })}</td>`));
    assert.match(html, /class="checkbox"/);
    assert.match(html, /2 deltagare · preliminärt/);
    assert.match(html, /Tillkommer: Gäst \(Planerad\)/);
    assert.match(html, /Deltar inte: Ada &lt;A&gt; \(Anmäld\)/);
    assert.doesNotMatch(html, /Samling|Privat|Extra privat|<th>Kommentar<\/th>/);

    const withComments = context.renderAttendanceReport(arrangement, report, true);
    assert.match(withComments, /<th>Kommentar<\/th>/);
    assert.match(withComments, /Privat &lt;text&gt;/);
    assert.match(withComments, /Extra privat/);
    const unavailable = context.renderAttendanceReport(arrangement, { unavailable: "Hämtning <misslyckades>" });
    assert.match(unavailable, /Hämtning &lt;misslyckades&gt;/);
    assert.match(unavailable, /Avvikelser i namngivna deltagare är inte tillgängliga/);
    assert.doesNotMatch(unavailable, /Anmäld: 0/);

    const empty = context.renderAttendanceReport({
        title: "Tomt", departments: ["Spårare"],
        participants: { departments: { "Spårare": { scouts: 1, leaders: 0 } }, officials: 0 },
        agenda: [{ id: "none", title: "Ingen deltar", date: "2027-01-22", participants_override: { departments: { "Spårare": { scouts: 0 } } } }]
    }, { attendees: [], agendaAttendees: { none: [] } });
    assert.match(empty, /Inga namngivna deltagare/);
    assert.match(empty, /Ingen deltar<\/strong><div>0 deltagare<\/div>/);
});

test("attendance preview defaults comments off, rerenders on change and closes when access changes", () => {
    const listeners = {};
    const filterInput = (key, value) => ({ checked: true, dataset: { [key]: value }, addEventListener(type, fn) { this[type] = fn; } });
    const statusInputs = ["registered", "planned", "uncertain", "declined"].map(value => filterInput("printStatus", value));
    const groupInputs = ["Gäst", "Ledare", "Spårare"].map(value => filterInput("printGroup", value));
    const elements = {
        "[data-print-preview]": { disabled: true, addEventListener(type, fn) { this[type] = fn; } },
        "[data-close-print-preview]": { addEventListener(type, fn) { this[type] = fn; }, focus() {} },
        "[data-print-comments]": { checked: false, addEventListener(type, fn) { this[type] = fn; } }
    };
    const frame = {
        addEventListener(type, fn) { this[type] = fn; },
        contentWindow: { print() {} }
    };
    const preview = {
        setAttribute() {},
        querySelector: selector => elements[selector],
        querySelectorAll: selector => selector === "[data-print-status]" ? statusInputs : groupInputs,
        append() {},
        remove() { this.removed = true; }
    };
    const classes = new Set();
    const document = {
        getElementById: () => null,
        createElement: tag => tag === "iframe" ? frame : preview,
        body: { append() {}, classList: { add: name => classes.add(name), remove: name => classes.delete(name) } },
        addEventListener() {},
        removeEventListener() {}
    };
    let userId = "user-1";
    let authChange;
    let unsubscribed = false;
    const window = {
        GTScoutAuth: {
            getUser: () => ({ id: userId }), getState: () => ({ karId: "kar-1" }),
            onChange(callback) { authChange = callback; callback(); return () => { unsubscribed = true; }; }
        },
        GTScoutArrangementAttendance: { canRead: () => true },
        addEventListener(type, fn) { listeners[type] = fn; },
        removeEventListener(type) { delete listeners[type]; }
    };
    const context = vm.createContext({ window, document, URL, Intl });
    vm.runInContext(readScript("participants.js"), context);
    vm.runInContext(readScript("arrangemang-print.js"), context);
    const attendee = { id: "a", name: "Ada", department: "Spårare", status: "registered", comment: "Hemlig kommentar" };
    const other = { id: "b", name: "Bo", department: "Ledare", status: "planned", comment: "" };
    const guest = { id: "c", name: "Ce", department: "Gäst", status: "registered", comment: "" };
    const arrangement = { id: "event", title: "Hajk", departments: ["Spårare"], agenda: [{ id: "entry", title: "Lägerbål" }] };
    window.GTScoutArrangementPrint.openDocument(arrangement, "attendance", [], [], [], { attendees: [attendee, other], agendaAttendees: { entry: [attendee, other, guest] } });
    assert.match(preview.innerHTML, /Skriv ut kommentarer \(kan innehålla känslig information\)/);
    assert.match(preview.innerHTML, /data-print-status="registered" checked/);
    assert.match(preview.innerHTML, /data-print-group="Spårare" checked/);
    assert.match(preview.innerHTML, /data-print-group="Gäst" checked/);
    assert.doesNotMatch(frame.srcdoc, /Hemlig kommentar/);
    frame.load();
    assert.equal(elements["[data-print-preview]"].disabled, false);
    elements["[data-print-comments]"].checked = true;
    elements["[data-print-comments]"].change();
    assert.equal(elements["[data-print-preview]"].disabled, true);
    assert.match(frame.srcdoc, /Hemlig kommentar/);
    elements["[data-print-comments]"].checked = false;
    elements["[data-print-comments]"].change();
    assert.doesNotMatch(frame.srcdoc, /Hemlig kommentar/);
    statusInputs[0].checked = false;
    statusInputs[0].change();
    assert.doesNotMatch(frame.srcdoc, />Ada<\/td>/);
    assert.match(frame.srcdoc, />Bo<\/td>/);
    assert.equal(elements["[data-print-preview]"].disabled, true);
    statusInputs[0].checked = true;
    statusInputs[0].change();
    groupInputs[1].checked = false;
    groupInputs[1].change();
    assert.match(frame.srcdoc, />Ada<\/td>/);
    assert.doesNotMatch(frame.srcdoc, />Bo<\/td>/);
    assert.match(frame.srcdoc, /Tillkommer: Ce/);
    groupInputs[0].checked = false;
    groupInputs[0].change();
    assert.doesNotMatch(frame.srcdoc, /Tillkommer: Ce/);
    groupInputs[2].checked = false;
    groupInputs[2].change();
    assert.match(frame.srcdoc, /Inga deltagare matchar urvalet/);
    assert.doesNotMatch(frame.srcdoc, />Ada<\/td>|>Bo<\/td>/);
    userId = "user-2";
    authChange();
    assert.equal(preview.removed, true);
    assert.equal(classes.has("arrangement-print-preview-open"), false);
    assert.equal(unsubscribed, true);
});

test("attendance report filters all named people and sorts by group, status and name", () => {
    const source = readScript("arrangemang-print.js");
    const context = vm.createContext({ window: {}, Intl });
    vm.runInContext(readScript("participants.js"), context);
    vm.runInContext(source.slice(source.indexOf("    function escapeHtml"), source.indexOf("    function getOverviewDates")), context);
    const person = (id, name, department, status) => ({ id, name, department, status, comment: `Kommentar ${name}` });
    const participants = [
        person("1", "Anna", "Spårare", "uncertain"),
        person("2", "Zara", "Spårare", "registered"),
        person("3", "Bo", "Ledare", "registered"),
        person("4", "Bertil", "Spårare", "registered"),
        person("5", "Clara", "Spårare", "planned")
    ];
    const extra = person("6", "Dorotea", "Gäst", "registered");
    const arrangement = {
        title: "Hajk", departments: ["Spårare"],
        participants: { departments: { "Spårare": { scouts: 4, leaders: 0 } }, officials: 0 },
        agenda: [
            { id: "same", title: "Samling", date: "2027-01-22" },
            { id: "changed", title: "Hajk", date: "2027-01-22", participants_override: { departments: { "Spårare": { scouts: 0 } } } }
        ]
    };
    const report = { attendees: participants, agendaAttendees: { same: participants, changed: [participants[0], participants[2], participants[3], participants[4], extra] } };
    const all = context.renderAttendanceReport(arrangement, report);
    const names = [">Bo</td>", ">Bertil</td>", ">Zara</td>", ">Clara</td>", ">Anna</td>"];
    assert.ok(names.every((name, index) => all.indexOf(name) >= 0 && (index === 0 || all.indexOf(names[index - 1]) < all.indexOf(name))));
    assert.deepEqual(Array.from(context.attendanceReportGroups(report)), ["Gäst", "Ledare", "Spårare"]);

    const filtered = context.renderAttendanceReport(arrangement, report, true, {
        statuses: new Set(["registered", "uncertain"]), groups: new Set(["Spårare", "Gäst"])
    });
    assert.match(filtered, /Urval: Anmäld, Vet ej · Gäst, Spårare/);
    assert.match(filtered, /Anmäld: 2 · Vet ej: 1/);
    assert.match(filtered, /Tillkommer: Dorotea \(Anmäld\)/);
    assert.match(filtered, /Deltar inte: Zara \(Anmäld\)/);
    assert.match(filtered, /0 deltagare/);
    assert.doesNotMatch(filtered, /Samling|>Bo<\/td>|Kommentar Bo|>Clara<\/td>|Kommentar Clara/);
    const noStatuses = context.renderAttendanceReport(arrangement, report, true, {
        statuses: new Set(), groups: new Set(["Spårare", "Gäst"])
    });
    assert.match(noStatuses, /inga statusar/);
    assert.match(noStatuses, /Inga deltagare matchar urvalet/);
    assert.doesNotMatch(noStatuses, /Tillkommer:|Deltar inte:|Kommentar/);
});

test("attendance print only reads names when permitted and the list has loaded", () => {
    const source = readScript("arrangemang.js");
    const marker = source.indexOf('const button = event.target.closest("[data-print-arrangement]");');
    const start = source.lastIndexOf('arrangementsGrid.addEventListener("click", event => {', marker);
    const end = source.indexOf('document.getElementById("arrangementSearch")', start);
    let handler;
    let readable = true;
    let loading = false;
    let error = "";
    let reads = 0;
    let report;
    const attendees = [{ id: "ada", name: "Ada", status: "registered", scope: "arrangement" }];
    const item = { id: "event", agenda: [{ id: "entry" }] };
    const context = vm.createContext({
        arrangementsGrid: { addEventListener(type, callback) { handler = callback; } },
        arrangements: [item],
        arrangementTrailers: [],
        recipes: [], activities: [], campfireSongs: [],
        isSharedArrangementView: false,
        showArrangementToast() {},
        getEffectiveAgendaAttendees: data => data.attendees,
        window: {
            GTScoutArrangementAttendance: {
                canRead: () => readable, isLoading: () => loading, getError: () => error,
                get() { reads++; return { attendees, agenda_overrides: {} }; }
            },
            GTScoutArrangementPrint: { openDocument(...args) { report = args[5]; return true; } }
        }
    });
    vm.runInContext(source.slice(start, end), context);
    const click = () => handler({
        target: { closest: () => ({ dataset: { arrangementId: "event", printArrangement: "attendance" } }) },
        preventDefault() {}, stopPropagation() {}
    });
    click();
    assert.equal(reads, 1);
    assert.equal(report.attendees[0].name, "Ada");
    assert.equal(report.agendaAttendees.entry[0].id, "ada");
    readable = false;
    click();
    assert.match(report.unavailable, /Logga in/);
    readable = true;
    loading = true;
    click();
    assert.match(report.unavailable, /hämtas fortfarande/);
    loading = false;
    error = "offline";
    click();
    assert.match(report.unavailable, /offline/);
    item.local_only = true;
    click();
    assert.match(report.unavailable, /lokala arrangemang/);
    context.isSharedArrangementView = true;
    report = null;
    click();
    assert.equal(report, null);
    assert.equal(reads, 1);
});

test("kitchen preview stays on the arrangement page and prints only after its content is ready", () => {
    const listeners = {};
    const classes = new Set();
    const buttons = {
        "[data-print-preview]": { disabled: true, addEventListener(type, fn) { this[type] = fn; } },
        "[data-close-print-preview]": { addEventListener(type, fn) { this[type] = fn; }, focus() {} }
    };
    const frame = {
        events: {},
        addEventListener(type, fn) { this.events[type] = fn; },
        contentWindow: {
            postMessage(data, origin) { this.message = { data, origin }; },
            print() { this.printed = true; }
        }
    };
    const preview = {
        setAttribute() {},
        querySelector: selector => buttons[selector],
        append() {},
        remove() { this.removed = true; }
    };
    const document = {
        getElementById: () => null,
        createElement: tag => tag === "iframe" ? frame : preview,
        body: { append() {}, classList: { add: name => classes.add(name), remove: name => classes.delete(name) } },
        addEventListener() {},
        removeEventListener() {}
    };
    const window = {
        location: { href: "https://example.test/arrangemang.html?share=secret", origin: "https://example.test" },
        addEventListener(type, fn) { listeners[type] = fn; },
        removeEventListener(type, fn) { if (listeners[type] === fn) delete listeners[type]; }
    };
    const context = vm.createContext({ window, document, URL, Intl });
    vm.runInContext(readScript("arrangemang-print.js"), context);
    const arrangement = { id: "local-1", title: "Läger", agenda: [{ title: "Middag" }] };
    window.GTScoutArrangementPrint.openDocument(arrangement, "kitchen");

    const url = new URL(frame.src);
    assert.equal(url.pathname, "/kokbok.html");
    assert.equal(url.searchParams.get("shopping"), "local-1");
    assert.equal(url.searchParams.get("printPreview"), "1");
    assert.equal(url.searchParams.has("share"), false);
    assert.equal(buttons["[data-print-preview]"].disabled, true);
    frame.events.load();
    assert.equal(frame.contentWindow.message.data.arrangement, arrangement);
    assert.equal(frame.contentWindow.message.origin, window.location.origin);
    listeners.message({ source: {}, origin: window.location.origin, data: { type: "gtscout-kitchen-print-state", ready: true } });
    assert.equal(buttons["[data-print-preview]"].disabled, true);
    listeners.message({ source: frame.contentWindow, origin: "https://other.test", data: { type: "gtscout-kitchen-print-state", ready: true } });
    assert.equal(buttons["[data-print-preview]"].disabled, true);
    listeners.message({ source: frame.contentWindow, origin: window.location.origin, data: { type: "gtscout-kitchen-print-state", ready: true } });
    assert.equal(buttons["[data-print-preview]"].disabled, false);
    buttons["[data-print-preview]"].click();
    assert.equal(frame.contentWindow.printed, true);
    listeners.message({ source: frame.contentWindow, origin: window.location.origin, data: { type: "gtscout-kitchen-print-state", ready: false } });
    assert.equal(buttons["[data-print-preview]"].disabled, true);
    buttons["[data-close-print-preview]"].click();
    assert.equal(preview.removed, true);
    assert.equal(classes.has("arrangement-print-preview-open"), false);
    assert.equal(listeners.message, undefined);
});

test("kitchen packet waits for data and retains scaled recipes and warnings", () => {
    const source = readScript("kokbok.js");
    const elements = {
        kitchenStatus: { textContent: "" },
        kitchenRecipePages: { innerHTML: "", replaceChildren() { this.innerHTML = ""; } },
        printKitchenBtn: { disabled: true }
    };
    const messages = [];
    const state = { loading: true, error: false };
    const window = {
        location: { origin: "https://example.test" },
        parent: { postMessage: (message, origin) => messages.push({ message, origin }) },
        GTScoutAuth: { getState: () => ({ loading: false }) },
        GTScoutCookbook: { getSyncState: () => state },
        GTScoutParticipants: { resolve: () => ({ totals: { hasCounts: true, total: 25, complete: false } }) }
    };
    const context = vm.createContext({
        window, document: { getElementById: id => elements[id] }, Intl,
        isKitchenPacketView: true, isKitchenPrintPreview: true,
        shoppingArrangement: {
            title: "Läger",
            agenda: [{ id: "meal-1", kind: "meal", date: "2027-01-22", title: "Lunch", recipe_ids: ["a"] }],
            kitchen_allergies_by_meal: {
                "meal-1": [{ name: "Ada <A>", department: "Spårare", allergy_details: "Jordnötter & mandel" }]
            },
            kitchen_allergies_unavailable: ""
        },
        recipes: [{ id: "a", namn: "Soppa", portioner: 4, ingredienser: [], instruktioner: "Koka" }],
        getIngredientRows: () => [{ namn: "Morot" }],
        scaleIngredientAmount: (row, recipe, servings) => `${servings} st`,
        escapeRecipeHtml: value => String(value ?? "").replace(/[&<>"']/g, character => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
        })[character])
    });
    vm.runInContext(source.slice(source.indexOf("function getMealAllergyState"), source.indexOf("function renderIngredientEditor")), context);
    context.renderKitchenPacket();
    assert.equal(elements.printKitchenBtn.disabled, true);
    assert.equal(elements.kitchenStatus.textContent, "Hämtar recept...");
    state.loading = false;
    state.error = true;
    context.renderKitchenPacket();
    assert.equal(elements.printKitchenBtn.disabled, false);
    assert.match(elements.kitchenRecipePages.innerHTML, /25 portioner · preliminärt antal/);
    assert.match(elements.kitchenRecipePages.innerHTML, /25 st Morot/);
    assert.match(elements.kitchenRecipePages.innerHTML, /MATALLERGI/);
    assert.match(elements.kitchenRecipePages.innerHTML, /Ada &lt;A&gt;/);
    assert.match(elements.kitchenRecipePages.innerHTML, /Jordnötter &amp; mandel/);
    assert.match(elements.kitchenRecipePages.innerHTML, /Tillgängliga lokala recept visas/);
    assert.equal(messages.at(-1).message.ready, true);
    assert.equal(messages.at(-1).origin, "https://example.test");
    context.shoppingArrangement = null;
    context.renderKitchenPacket();
    assert.equal(elements.printKitchenBtn.disabled, true);
    assert.equal(elements.kitchenRecipePages.innerHTML, "");
});

test("shopping plan and print markup mark attendee allergies per meal", () => {
    const source = readScript("kokbok.js");
    const context = vm.createContext({
        window: {
            GTScoutArrangementAttendance: {
                canRead: () => true,
                isLoading: () => false,
                getError: () => "",
                getEffectiveAttendees: () => [
                    { name: "Ada <A>", department: "Spårare", has_allergy: true, allergy_details: "Nötter & mandel" },
                    { name: "Bo", department: "Spårare", has_allergy: false, allergy_details: "" }
                ]
            }
        },
        checkedShoppingItems: new Set(),
        escapeRecipeHtml: value => String(value ?? "").replace(/[&<>"']/g, character => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
        })[character]),
        formatKitchenDate: () => "fredag 22 januari"
    });
    const start = source.indexOf("function getMealAllergyState");
    const end = source.indexOf("function renderShoppingList", start);
    vm.runInContext(source.slice(start, end), context);
    const arrangement = {
        id: "event-1",
        agenda: [{ id: "meal-1", kind: "meal", date: "2027-01-22", title: "Lunch" }]
    };
    const data = context.getShoppingAllergyData(arrangement);
    const notice = context.renderShoppingAllergyNotice(data);
    const grid = context.renderShoppingIngredientGrid({
        meals: [{
            date: "2027-01-22", name: "Lunch", recipes: [], servings: null,
            allergies: data.states[0].attendees
        }],
        ingredients: []
    }, true);

    assert.match(notice, /MATALLERGI/);
    assert.match(notice, /Ada &lt;A&gt;/);
    assert.match(notice, /Nötter &amp; mandel/);
    assert.match(grid, /shopping-meal-allergy-warning/);
    assert.match(grid, /Nötter &amp; mandel/);
    assert.doesNotMatch(notice, /Bo/);

    context.window.GTScoutArrangementAttendance = null;
    const pending = context.getShoppingAllergyData(arrangement);
    assert.equal(pending.loading, true);
    assert.match(context.renderShoppingAllergyNotice(pending), /Hämtar allergiuppgifter/);
    context.window.GTScoutArrangementAttendanceLoadError = true;
    const failed = context.getShoppingAllergyData(arrangement);
    assert.equal(failed.loading, false);
    assert.match(context.renderShoppingAllergyNotice(failed), /kunde inte kontrolleras/);
});

test("kitchen preview accepts only the matching arrangement from its parent", () => {
    const source = readScript("kokbok.js");
    const start = source.lastIndexOf("if (isKitchenPrintPreview) {");
    const end = source.indexOf("} else if (isShoppingListView) {", start);
    const listeners = {};
    const parent = {};
    const window = {
        parent, location: { origin: "https://example.test" },
        addEventListener(type, callback) { listeners[type] = callback; }
    };
    const context = vm.createContext({
        window, isKitchenPrintPreview: true, shoppingArrangementId: "a",
        shoppingArrangement: null, renderKitchenPacket() { context.rendered = true; }
    });
    vm.runInContext(`${source.slice(start, end)}}`, context);
    listeners.message({ source: {}, origin: window.location.origin, data: { type: "gtscout-kitchen-print-arrangement", arrangement: { id: "a" } } });
    listeners.message({ source: parent, origin: "https://other.test", data: { type: "gtscout-kitchen-print-arrangement", arrangement: { id: "a" } } });
    listeners.message({ source: parent, origin: window.location.origin, data: { type: "gtscout-kitchen-print-arrangement", arrangement: { id: "b" } } });
    assert.equal(context.shoppingArrangement, null);
    assert.equal(context.rendered, undefined);
    const arrangement = { id: "a", title: "Läger" };
    listeners.message({ source: parent, origin: window.location.origin, data: { type: "gtscout-kitchen-print-arrangement", arrangement } });
    assert.equal(context.shoppingArrangement, arrangement);
    assert.equal(context.rendered, true);
});
