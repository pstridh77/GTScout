const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8");

function loadFunctions(context, start, end) {
    vm.runInContext(source.slice(source.indexOf(start), source.indexOf(end)), context);
}

test("badge menu keeps the development ladder and target group view without the old option", () => {
    const html = fs.readFileSync(path.join(__dirname, "..", "marken.html"), "utf8");
    assert.doesNotMatch(html, /standardPlanningBadgesBtn|Standardplaneringens märken/);
    assert.match(html, /href="utvecklingstrappa.html"/);
    assert.match(html, /id="targetGroupViewBtn"/);
    assert.match(html, /id="showKarShirtGuideBtn"[^>]*>Märkesplacering<\/button>\s*<button[^>]*data-create-custom-badge/);
});

test("shirt guide is available to everyone and links to Scouterna", () => {
    const html = fs.readFileSync(path.join(__dirname, "..", "marken.html"), "utf8");
    const dialog = html.match(/<dialog id="shirtGuideDialog"[\s\S]*?<\/dialog>/)?.[0];
    assert.ok(dialog);
    const actions = dialog.match(/<div class="shirt-guide-dialog-actions">([\s\S]*?)<p id="shirtGuideDialogDescription"/)?.[1];
    assert.ok(actions);
    assert.match(html, /id="showKarShirtGuideBtn" class="btn-secondary"/);
    assert.match(dialog, /id="manageShirtGuideBtn"[^>]*hidden[^>]*>Redigera<\/button>/);
    assert.ok(actions.indexOf('id="shirtGuideBadgeControls"') < actions.indexOf('id="printShirtGuideBtn"'));
    assert.match(actions, /id="printShirtGuideBtn"[^>]*aria-label="Skriv ut eller spara märkesplaceringen som PDF"[^>]*disabled/);
    assert.match(dialog, /<svg viewBox="0 0 24 24"[^>]*aria-hidden="true"><path fill="currentColor" d="M18,3H6V7H18/);
    assert.match(dialog, /id="shirtGuideDialogContext"/);
    assert.match(dialog, /Mer info:<\/strong>/);
    assert.match(dialog, />Scouternas placeringsguide<\/a>/);
    assert.match(dialog, /href="https:\/\/www\.scouterna\.se\/scout-ledare-kar\/jag-ar-scout\/marken-scoutskjorta\/"/);
});

test("catalogue badges have a recommended placement and the detail renderer links to Scouterna", () => {
    const badgesJson = fs.readFileSync(path.join(__dirname, "..", "data", "marken.json"), "utf8").replace(/^\uFEFF/, "");
    const badges = JSON.parse(badgesJson);
    assert.ok(badges.length > 0);
    assert.ok(badges.every(badge => typeof badge.rekommenderadPlacering === "string"));

    const context = vm.createContext({
        escapeHtml: value => String(value)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;")
    });
    loadFunctions(context, "function renderBadgePlacement(", "function normalizeUrl(");

    const markup = context.renderBadgePlacement("Vänster ärm <script>");
    assert.match(markup, /Placering enligt Scouterna:/);
    assert.match(markup, /Vänster ärm &lt;script&gt;/);
    assert.match(markup, /https:\/\/www\.scouterna\.se\/scout-ledare-kar\/jag-ar-scout\/marken-scoutskjorta\//);
    assert.match(markup, /Kårer kan ha egna traditioner/);
    const karMarkup = context.renderBadgePlacement("Vänster ärm", "Kårens vänstra bröstficka", true);
    assert.match(karMarkup, /Placering enligt kåren:/);
    assert.match(karMarkup, /Kårens vänstra bröstficka/);
    assert.match(karMarkup, /Scouterna rekommenderar: Vänster ärm/);
    assert.match(karMarkup, /Se Scouternas placeringsguide/);
    assert.ok(karMarkup.indexOf("Scouterna rekommenderar")
        < karMarkup.indexOf("Se Scouternas placeringsguide"));
    assert.match(karMarkup, /id="badgePlacementForm"/);
    assert.match(karMarkup, /id="toggleBadgePlacementEditorBtn"/);
    assert.match(karMarkup, /aria-label="Redigera kårens placering"/);
    assert.doesNotMatch(karMarkup, /<details|<summary/);
    const unsetKarMarkup = context.renderBadgePlacement("Vänster ärm", "", true);
    assert.match(unsetKarMarkup, /id="toggleBadgePlacementEditorBtn"/);
    assert.doesNotMatch(unsetKarMarkup, /Kårens placering:/);
    assert.doesNotMatch(context.renderBadgePlacement("Vänster ärm", "", false), /badgePlacementForm/);
    assert.match(context.renderBadgePlacement("", "", false, "offline"), /id="retryBadgePlacementBtn"/);
    const shirtGuideMarkup = context.renderBadgePlacement("", "", false, "", "", true);
    assert.match(shirtGuideMarkup, /id="showShirtGuideBtn"[^>]*aria-label="Visa kårens skjortbild">Visa<\/button>/);
    for (const [recommended, kar, value] of [
        ["Vänster ärm", "Kårens bröstficka", "Kårens bröstficka"],
        ["Vänster ärm", "", "Vänster ärm"],
        ["", "Kårens bröstficka", "Kårens bröstficka"]
    ]) {
        const guideMarkup = context.renderBadgePlacement(recommended, kar, false, "", "", true);
        assert.ok(guideMarkup.indexOf(value) < guideMarkup.indexOf('id="showShirtGuideBtn"'));
        assert.match(guideMarkup, /id="showShirtGuideBtn"[^>]*>Visa<\/button><\/p>/);
        if (recommended) {
            assert.ok(guideMarkup.indexOf('id="showShirtGuideBtn"') < guideMarkup.indexOf("<small>"));
        }
    }
    assert.equal(context.renderBadgePlacement("", "", false, "", "", false), "");
    assert.equal(context.renderBadgePlacement(""), "");
});

test("activity details open above the badge description", () => {
    const closeButton = { addEventListener() {} };
    const popup = {
        style: {},
        querySelector: () => closeButton,
        addEventListener() {}
    };
    const context = vm.createContext({
        document: {
            createElement: () => popup,
            body: { appendChild() {} }
        }
    });

    loadFunctions(context, "function createActivityPopup() {", "const activityPopup = createActivityPopup();");

    assert.equal(context.createActivityPopup().style.zIndex, "1450");
});

test("badge details display the badge type for catalogue and custom badges", () => {
    const body = {};
    const button = { addEventListener() {} };
    const popup = {
        querySelector(selector) {
            if (selector === ".popup-body") return body;
            return ["#editBadgeNoteBtn", "#shareBadgeBtn", "#addBadgeToPlanningBtn"].includes(selector) ? button : null;
        },
        querySelectorAll: () => [],
        classList: { remove() {} }
    };
    const context = vm.createContext({
        popup, window: {}, activePopupBadge: null, badgeActivityKarFilter: "Alla",
        escapeHtml: value => String(value).replace(/</g, "&lt;").replace(/>/g, "&gt;"),
        getCategoryIconPaths: () => [], formatTargetGroups: () => "Alla",
        getBadgePlannings: () => [], loadBadgeNotes: () => ({}), getActivitiesForBadge: () => [],
        isActivityVisibleForKarFilter: () => true, renderBadgePlacement: () => ""
    });
    loadFunctions(context, "function showPopup(marke) {", 'window.addEventListener("storage"');
    const badge = { id: "test", namn: "Test", kategori: "Friluftsliv", inledning: "Beskrivning" };
    for (const [type, expected] of [
        [{ Typ: "Intressemärke" }, "Intressemärke"],
        [{ typ: "Eget <märke>", isCustom: true }, "Eget &lt;märke&gt;"],
        [{}, "Intressemärke"]
    ]) {
        context.showPopup({ ...badge, ...type });
        assert.ok(body.innerHTML.includes(`<span class="visually-hidden">Märkestyp: </span>${expected}</p>`));
        assert.ok(body.innerHTML.indexOf('class="detail-image"') < body.innerHTML.indexOf('class="badge-detail-type"'));
        assert.ok(body.innerHTML.indexOf('class="badge-detail-type"') < body.innerHTML.indexOf("<h2>Test</h2>"));
        assert.ok(body.innerHTML.indexOf("<h2>Test</h2>") < body.innerHTML.indexOf('class="detail-introduction"'));
        assert.ok(body.innerHTML.indexOf('class="detail-introduction"') < body.innerHTML.indexOf("<strong>Kategori:</strong>"));
    }
    context.showPopup({ ...badge, Typ: "Tillhörighetsmärke", tillhorighet: "Distrikt <test>" });
    assert.doesNotMatch(body.innerHTML, /Distrikt|Tillhörighet: /);
});

for (const failure of [null, "http", "network"]) {
    test(`badge loading is independent of planning templates (${failure || "success"})`, async () => {
        const requests = [];
        const errors = [];
        const rendered = [];
        const details = { innerHTML: "" };
        const badges = [{ id: "catalogue-badge" }];
        const customBadges = [{ id: "custom-badge" }];
        const context = vm.createContext({
            fetch: async url => {
                requests.push(url);
                assert.equal(url, "data/marken.json");
                if (failure === "network") throw new Error("Offline");
                return { ok: failure !== "http", json: async () => badges };
            },
            window: {
                GTScoutBadges: {
                    ensureLoaded: async () => {},
                    getAllBadges: () => customBadges
                }
            },
            document: { getElementById: () => details },
            console: { error: (...args) => errors.push(args) },
            sharedBadgeIdFromUrl: null,
            baseMarken: [],
            allMarken: [],
            allAktiviteter: [],
            loadCustomActivities: () => [],
            renderMarken: items => rendered.push(items),
            openSharedBadgeFromUrl() {}
        });
        loadFunctions(context, "async function loadMarken(", "function openSharedBadgeFromUrl(");
        await context.loadMarken();
        assert.deepEqual(requests, ["data/marken.json"]);
        if (failure) {
            assert.equal(rendered.length, 0);
            assert.equal(errors.length, 1);
            assert.match(details.innerHTML, /Märkeskatalogen kunde inte laddas/);
            assert.doesNotMatch(details.innerHTML, /standardplanering/);
        } else {
            assert.deepEqual(Array.from(rendered[0]), [...badges, ...customBadges]);
            assert.equal(errors.length, 0);
        }
    });
}

test("an old saved standard-planning preference does not hide badges or lock target group view", () => {
    const stored = new Map([["gtscout_show_standard_planning_badges", "true"]]);
    const attributes = {};
    const handlers = {};
    const button = {
        disabled: false,
        setAttribute: (name, value) => { attributes[name] = value; },
        querySelector: () => ({}),
        addEventListener: (name, handler) => { handlers[name] = handler; }
    };
    const badges = [
        { id: "catalogue-badge", namn: "Fire", kategori: "Nature", malgrupp: ["Spårare"], program: ["A"] },
        { id: "custom-badge", namn: "Camp", kategori: "Nature", malgrupp: ["Rover"], program: ["B"], typ: "Custom" }
    ];
    const filters = { search: "", category: "Alla", targetGroup: ["Alla"], type: "Alla", program: "Alla" };
    const context = vm.createContext({
        document: { getElementById: () => button },
        localStorage: {
            getItem: key => stored.get(key) ?? null,
            setItem: (key, value) => stored.set(key, value)
        },
        SHOW_MISSING_BADGES_STORAGE_KEY: "gtscout_show_missing_badges",
        EXPANDED_BADGES_STORAGE_KEY: "gtscout_expanded_badges",
        expandedBadgeStacks: new Set(),
        allMarken: badges,
        filters,
        getTargetGroups: badge => badge.malgrupp,
        renderMarken() {}
    });
    loadFunctions(context, "function getStoredBoolean(", "const siteMenuBtn");
    loadFunctions(context, "const targetGroupViewBtn", "let baseMarken");
    loadFunctions(context, "function getFilteredMarken(", "function renderMarken(");
    const filteredIds = () => Array.from(context.getFilteredMarken(), badge => badge.id);
    assert.deepEqual(filteredIds(), ["catalogue-badge", "custom-badge"]);
    assert.equal(attributes["aria-pressed"], "false");
    handlers.click();
    assert.equal(attributes["aria-pressed"], "true");
    assert.equal(stored.get("gtscout_show_missing_badges"), "true");
    assert.equal(stored.get("gtscout_expanded_badges"), "false");
    assert.equal(button.disabled, false);
    assert.deepEqual(filteredIds(), ["catalogue-badge", "custom-badge"]);
    handlers.click();
    assert.equal(attributes["aria-pressed"], "false");
    filters.search = "camp";
    assert.deepEqual(filteredIds(), ["custom-badge"]);
    filters.search = "";
    filters.type = "Custom";
    assert.deepEqual(filteredIds(), ["custom-badge"]);
    filters.type = "Alla";
    filters.targetGroup = ["Spårare"];
    assert.deepEqual(filteredIds(), ["catalogue-badge"]);
    filters.program = "B";
    assert.deepEqual(filteredIds(), []);
    filters.targetGroup = ["Alla"];
    filters.category = "Other";
    assert.deepEqual(filteredIds(), []);
});
