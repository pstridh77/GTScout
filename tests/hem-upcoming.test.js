const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const pad = value => String(value).padStart(2, "0");

function loadHome({ withRecurrence = true, stored = {}, visiblePages = [], openPreferencesDialog = () => {} } = {}) {
    const elements = new Map();
    const element = id => {
        if (!elements.has(id)) {
            elements.set(id, {
                innerHTML: "",
                textContent: "",
                value: "",
                classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
                listeners: {},
                addEventListener(type, callback) { this.listeners[type] = callback; },
                dispatch(type, event = {}) { this.listeners[type]?.(event); },
                querySelector: () => null,
                querySelectorAll: () => []
            });
        }
        return elements.get(id);
    };
    let yearWheelChange = null;
    const context = vm.createContext({
        window: {
            addEventListener() {},
            GTScoutYearWheelSync: { init: options => { yearWheelChange = options.onChange; } },
            GTScoutAuth: { getState: () => ({ role: "ledare" }), onChange() {} },
            GTScoutNavPreferences: { getVisiblePages: () => visiblePages, openPreferencesDialog }
        },
        document: {
            getElementById: element,
            querySelectorAll: () => [],
            addEventListener() {}
        },
        localStorage: {
            getItem: key => (key in stored ? stored[key] : null),
            setItem: (key, value) => { stored[key] = value; },
            removeItem: key => { delete stored[key]; }
        },
        console
    });
    if (withRecurrence) {
        vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "arshjul-recurrence.js"), "utf8"), context);
    }
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "hem.js"), "utf8"), context);
    return { element, homeSettings: context.window.GTScoutHomeSettings, stored, showWheels: wheels => yearWheelChange(wheels) };
}

test("home module cards follow saved navigation order", () => {
    const { element } = loadHome({ visiblePages: ["planering", "utvecklingstrappa"] });
    const html = element("homeModules").innerHTML;
    assert.ok(html.indexOf("Planeringar") < html.indexOf("Utvecklingstrappa"));
});

test("the leader document page appears as a Start shortcut when selected", () => {
    const { element } = loadHome({ visiblePages: ["ledardokument"] });
    const html = element("homeModules").innerHTML;
    assert.match(html, /href="ledardokument\.html"/);
    assert.match(html, /Ledardokument/);
    assert.match(html, /src="images\/marken\/overlevnad\.png"/);
});

test("the empty home module card opens Start settings", () => {
    let opened = false;
    const { element } = loadHome({ openPreferencesDialog: () => { opened = true; } });
    const modules = element("homeModules");
    assert.match(modules.innerHTML, /<button\b[^>]*data-home-nav-preferences/);
    modules.dispatch("click", {
        target: { closest: selector => selector === "[data-home-nav-preferences]" ? {} : null }
    });
    assert.equal(opened, true);
});

test("the module heading settings button opens Start settings at its section", () => {
    let openedSection = null;
    const { element } = loadHome({ openPreferencesDialog: section => { openedSection = section; } });
    element("homeNavSettingsBtn").dispatch("click");
    assert.equal(openedSection, "pages");
});

test("the upcoming heading settings button opens Start settings at Kommande", () => {
    let openedSection = null;
    const { element } = loadHome({ openPreferencesDialog: section => { openedSection = section; } });
    element("homeUpcomingSettingsBtn").dispatch("click");
    assert.equal(openedSection, "upcoming");
});

test("the shared upcoming section includes count and event filters", () => {
    const { element, homeSettings } = loadHome();
    homeSettings.renderUpcomingSettings(element("upcomingSettings"));
    assert.match(element("upcomingSettings").innerHTML, /Antal händelser/);
    assert.match(element("upcomingSettings").innerHTML, /Möten/);
    assert.match(element("upcomingSettings").innerHTML, /Arrangemang/);
    assert.match(element("upcomingSettings").innerHTML, /Årshjul/);
});

test("the shared reset and save actions handle upcoming filters and count", () => {
    const { homeSettings, stored } = loadHome();
    const inputs = [
        { value: "meetings", checked: false, dataset: { type: "meetings" } },
        { value: "arrangements", checked: false, dataset: { type: "arrangements" } },
        { value: "yearwheel", checked: false, dataset: { type: "yearwheel" } },
        { value: "Upptäckare", checked: false, dataset: { level: "Upptäckare" } },
        { value: "wheel-1", checked: false, dataset: { wheel: "wheel-1" } }
    ];
    const makeChildren = () => ({ classList: { toggle() {} } });
    const meetingChildren = makeChildren();
    const wheelChildren = makeChildren();
    const container = {
        querySelectorAll(selector) {
            if (selector === 'input[type="checkbox"]') return inputs;
            if (selector === "input[data-level]:checked") return inputs.filter(input => input.dataset.level && input.checked);
            if (selector === "input[data-type]:checked") return inputs.filter(input => input.dataset.type && input.checked);
            if (selector === "input[data-wheel]:checked") return inputs.filter(input => input.dataset.wheel && input.checked);
            return [];
        },
        querySelector(selector) {
            if (selector === 'input[data-type="meetings"]') return inputs[0];
            if (selector === 'input[data-type="yearwheel"]') return inputs[2];
            if (selector.includes('data-section="meetings"')) return meetingChildren;
            if (selector.includes('data-section="yearwheel"')) return wheelChildren;
            return null;
        }
    };
    const count = { value: "8" };
    const modal = {
        querySelector: selector => selector === "[data-home-upcoming-settings]" ? container : selector === "#homeUpcomingCount" ? count : null
    };

    homeSettings.resetUpcomingSettings(modal);
    assert.ok(inputs.every(input => input.checked));
    assert.equal(count.value, "4");

    inputs.find(input => input.value === "arrangements").checked = false;
    inputs.find(input => input.value === "Upptäckare").checked = false;
    count.value = "7";
    homeSettings.saveUpcomingSettings(modal);
    assert.equal(stored.gtscout_home_upcoming_types, JSON.stringify(["meetings", "yearwheel"]));
    assert.equal(stored.gtscout_home_upcoming_levels, JSON.stringify([]));
    assert.equal(stored.gtscout_home_upcoming_wheels, JSON.stringify(["wheel-1"]));
    assert.equal(stored.gtscout_home_upcoming_count, "7");
});

test("both home section buttons and the single Visa action open the shared settings", () => {
    const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
    const moduleHeading = html.match(/<div class="home-section-heading">\s*<h2 id="homeModulesTitle">[^<]*<\/h2>[\s\S]*?<\/div>/)?.[0] || "";
    const upcomingHeading = html.match(/<div class="home-section-heading">\s*<h2 id="homeUpcomingTitle">[^<]*<\/h2>[\s\S]*?<\/div>/)?.[0] || "";
    const visaSection = html.match(/<details class="site-menu-section">\s*<summary class="planning-menu-section-label">Visa<\/summary>([\s\S]*?)<\/details>/)?.[1] || "";
    assert.match(moduleHeading, /id="homeNavSettingsBtn"/);
    assert.match(upcomingHeading, /id="homeUpcomingSettingsBtn"/);
    assert.match(visaSection, /data-nav-preferences/);
    assert.match(visaSection, /Anpassa Start…/);
    assert.equal((visaSection.match(/data-nav-preferences/g) || []).length, 1);
    assert.doesNotMatch(html, /homeUpcomingMenuSettingsBtn|homeUpcomingModal/);
});

// Den 15:e i månaden ett givet antal månader framåt – alltid ett giltigt datum.
function futureDate(monthsAhead) {
    const now = new Date();
    const target = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + monthsAhead, 15));
    return `${target.getUTCFullYear()}-${pad(target.getUTCMonth() + 1)}-15`;
}

const wheel = events => [{ id: "wheel-1", name: "Kårens årshjul", events }];

test("recurring year wheel event from a past year appears within the next 12 months", () => {
    const { element, showWheels } = loadHome();
    const date = futureDate(6);
    const [year, month, day] = date.split("-").map(Number);
    const startDate = `${year - 2}-${pad(month)}-${pad(day)}`;
    showWheels(wheel([{
        id: "event-1", ring_id: "ring-1", title: "Vårmöte",
        start_date: startDate, end_date: startDate,
        recurrence: { type: "yearly_date", month, day }, exceptions: {}
    }]));
    const html = element("homeUpcoming").innerHTML;
    assert.ok(html.includes("Vårmöte"), "kommande tillfälle av återkommande händelse ska synas");
    assert.ok(!html.includes(String(year - 2)), "seriens gamla startdatum ska inte visas");
});

test("non-recurring events within 12 months are shown, later ones are not", () => {
    const { element, showWheels } = loadHome();
    const near = futureDate(6);
    const far = futureDate(13);
    showWheels(wheel([
        { id: "event-1", ring_id: "ring-1", title: "Vårläger", start_date: near, end_date: near },
        { id: "event-2", ring_id: "ring-1", title: "Avlägset läger", start_date: far, end_date: far }
    ]));
    const html = element("homeUpcoming").innerHTML;
    assert.ok(html.includes("Vårläger"));
    assert.ok(!html.includes("Avlägset läger"));
});

test("ongoing multi-day events are shown", () => {
    const { element, showWheels } = loadHome();
    const day = 86400000;
    const start = new Date(Date.now() - day).toISOString().slice(0, 10);
    const end = new Date(Date.now() + day).toISOString().slice(0, 10);
    showWheels(wheel([{ id: "event-1", ring_id: "ring-1", title: "Helgläger", start_date: start, end_date: end }]));
    assert.ok(element("homeUpcoming").innerHTML.includes("Helgläger"));
});

test("count setting applies across types without a per-type limit", () => {
    const { element, showWheels } = loadHome({ stored: { gtscout_home_upcoming_count: "5" } });
    const events = [1, 2, 3, 4, 5].map(months => {
        const date = futureDate(months);
        return { id: `event-${months}`, ring_id: "ring-1", title: `Händelse ${months}`, start_date: date, end_date: date };
    });
    showWheels(wheel(events));
    const html = element("homeUpcoming").innerHTML;
    const positions = [1, 2, 3, 4, 5].map(months => html.indexOf(`Händelse ${months}`));
    assert.ok(positions.every(position => position >= 0), "alla fem händelser ska synas");
    assert.deepEqual(positions, [...positions].sort((left, right) => left - right), "händelserna ska visas i datumordning");
});

test("without the recurrence module only future series start dates are shown", () => {
    const { element, showWheels } = loadHome({ withRecurrence: false });
    const date = futureDate(6);
    const [year, month, day] = date.split("-").map(Number);
    const startDate = `${year - 2}-${pad(month)}-${pad(day)}`;
    showWheels(wheel([{
        id: "event-1", ring_id: "ring-1", title: "Vårmöte",
        start_date: startDate, end_date: startDate,
        recurrence: { type: "yearly_date", month, day }, exceptions: {}
    }]));
    assert.ok(!element("homeUpcoming").innerHTML.includes("Vårmöte"));
});
