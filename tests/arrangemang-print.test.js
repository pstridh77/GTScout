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
    assert.doesNotMatch(empty, /intro-grid|Ansvariga och roller|Anteckningar|<h2>Schema<\/h2>|Packning och förberedelser|<h3>Tält<\/h3>|<h3>Checklista<\/h3>|<h3>Gemensamt<\/h3>|<h3>Spårare<\/h3>|<h3>Rover<\/h3>/);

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
    assert.match(filled, /<h3>Tält<\/h3>[^]*2 × 3-manna/);
    assert.match(filled, /<h3>Checklista<\/h3>[^]*Boka/);
    assert.doesNotMatch(filled, /<h3>Gemensamt<\/h3>|<h3>Rover<\/h3>/);

    const generalOnly = context.renderPlanningDocument({
        ...arrangement, equipment: { items: [{ scope: "general", name: "Rep" }] }
    }, [], [], []);
    assert.match(generalOnly, /<h3>Gemensamt<\/h3>[^]*Rep/);
    assert.doesNotMatch(generalOnly, /<h3>Tält<\/h3>|<h3>Checklista<\/h3>|<h3>Spårare<\/h3>|<h3>Rover<\/h3>/);

    const tentsOnly = context.renderPlanningDocument({
        ...arrangement, equipment: { tents_by_department: { "Spårare": { "4-manna": 1 } } }
    }, [], [], []);
    assert.match(tentsOnly, /Packning och förberedelser[^]*<h3>Tält<\/h3>[^]*1 × 4-manna/);
    assert.doesNotMatch(tentsOnly, /packing-grid|<h3>Checklista<\/h3>/);
    const checklistOnly = context.renderPlanningDocument({
        ...arrangement, checklist: [{ text: "Boka", done: false }]
    }, [], [], []);
    assert.match(checklistOnly, /Packning och förberedelser[^]*<h3>Checklista<\/h3>[^]*Boka/);
    assert.doesNotMatch(checklistOnly, /packing-grid|<h3>Tält<\/h3>/);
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
        shoppingArrangement: { title: "Läger", agenda: [{ kind: "meal", date: "2027-01-22", title: "Lunch", recipe_ids: ["a"] }] },
        recipes: [{ id: "a", namn: "Soppa", portioner: 4, ingredienser: [], instruktioner: "Koka" }],
        getIngredientRows: () => [{ namn: "Morot" }],
        scaleIngredientAmount: (row, recipe, servings) => `${servings} st`,
        escapeRecipeHtml: value => String(value ?? "").replace(/[&<>"']/g, character => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
        })[character])
    });
    vm.runInContext(source.slice(source.indexOf("function formatKitchenDate"), source.indexOf("function renderIngredientEditor")), context);
    context.renderKitchenPacket();
    assert.equal(elements.printKitchenBtn.disabled, true);
    assert.equal(elements.kitchenStatus.textContent, "Hämtar recept...");
    state.loading = false;
    state.error = true;
    context.renderKitchenPacket();
    assert.equal(elements.printKitchenBtn.disabled, false);
    assert.match(elements.kitchenRecipePages.innerHTML, /25 portioner · preliminärt antal/);
    assert.match(elements.kitchenRecipePages.innerHTML, /25 st Morot/);
    assert.match(elements.kitchenRecipePages.innerHTML, /Tillgängliga lokala recept visas/);
    assert.equal(messages.at(-1).message.ready, true);
    assert.equal(messages.at(-1).origin, "https://example.test");
    context.shoppingArrangement = null;
    context.renderKitchenPacket();
    assert.equal(elements.printKitchenBtn.disabled, true);
    assert.equal(elements.kitchenRecipePages.innerHTML, "");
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
