const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function loadNavPreferences(stored = null, role = "gast", canReadScouts = true, migrated = true, dialogTest = null, savedOrder = null, navLinks = [], menus = [], narrowScreen = false, karId = null) {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "nav-preferences.js"), "utf8");
    const values = {
        gtscout_nav_preferences: stored,
        gtscout_nav_order: savedOrder,
        gtscout_nav_lagerbal_added: migrated ? "1" : null
    };
    const selectedPages = new Set(dialogTest?.selectedPages || []);
    const checkboxes = ["marken", "aktiviteter", "lagerbal", "kokbok", "utvecklingstrappa", "planering", "arrangemang", "arshjul", "scouter", "ledardokument", "admin"]
        .map(value => ({ value, checked: selectedPages.has(value) }));
    const rowOrder = dialogTest?.orderedPages || ["marken", "aktiviteter", "lagerbal", "kokbok", "utvecklingstrappa", "planering", "arrangemang", "arshjul", "scouter", "ledardokument", "admin"];
    const list = {
        children: [],
        listeners: {},
        addEventListener(type, callback) { this.listeners[type] = callback; },
        querySelectorAll(selector) {
            if (selector === "[data-nav-item]") return this.children;
            if (selector === "input[type='checkbox']") return checkboxes;
            if (selector === "input[type='checkbox']:checked") return checkboxes.filter(checkbox => checkbox.checked);
            return [];
        },
        appendChild(item) {
            const currentIndex = this.children.indexOf(item);
            if (currentIndex >= 0) this.children.splice(currentIndex, 1);
            this.children.push(item);
        },
        insertBefore(item, reference) {
            const currentIndex = this.children.indexOf(item);
            if (currentIndex >= 0) this.children.splice(currentIndex, 1);
            const referenceIndex = this.children.indexOf(reference);
            this.children.splice(referenceIndex < 0 ? this.children.length : referenceIndex, 0, item);
        }
    };
    const makeRow = id => {
        const row = {
            dataset: { navItem: id },
            classList: { add() {}, remove() {} },
            offsetHeight: 40,
            getBoundingClientRect: () => ({ top: 0 }),
            querySelector(selector) {
                if (selector === "[data-nav-move='up']") return buttons.up;
                if (selector === "[data-nav-move='down']") return buttons.down;
                if (selector === "[data-nav-move=\"up\"]") return buttons.up;
                if (selector === "[data-nav-move=\"down\"]") return buttons.down;
                return null;
            }
        };
        const makeButton = direction => {
            const button = {
                disabled: false,
                focus() {},
                dataset: { navMove: direction },
                closest(selector) {
                    if (selector === "[data-nav-move]") return button;
                    if (selector === "[data-nav-item]") return row;
                    return null;
                }
            };
            return button;
        };
        const buttons = { up: makeButton("up"), down: makeButton("down") };
        row.previousElementSibling = null;
        Object.defineProperties(row, {
            previousElementSibling: { get: () => list.children[list.children.indexOf(row) - 1] || null },
            nextElementSibling: { get: () => list.children[list.children.indexOf(row) + 1] || null },
            nextSibling: { get: () => list.children[list.children.indexOf(row) + 1] || null }
        });
        row.buttons = buttons;
        return row;
    };
    list.children = rowOrder.map(makeRow);
    let saveHandler;
    const saveButton = {
        addEventListener(type, callback) { if (type === "click") saveHandler = callback; },
        click() { saveHandler?.(); }
    };
    let resetHandler;
    const resetButton = {
        addEventListener(type, callback) { if (type === "click") resetHandler = callback; },
        click() { resetHandler?.(); }
    };
    const modal = {
        className: "", id: "", innerHTML: "",
        setAttribute() {}, addEventListener() {}, remove() {},
        querySelector: selector => selector === "[data-nav-save]" ? saveButton : selector === "[data-nav-reset]" ? resetButton : selector === ".nav-preferences-list" ? list : selector === "[data-home-upcoming-settings]" ? {} : { addEventListener() {} },
        querySelectorAll: selector => selector === "input[type='checkbox']:checked" ? checkboxes.filter(checkbox => checkbox.checked) : checkboxes
    };
    const localStorage = {
        getItem: key => values[key] || null,
        setItem: (key, value) => { values[key] = value; },
        removeItem: key => { delete values[key]; }
    };
    const context = vm.createContext({
        window: {
            GTScoutAuth: { getState: () => ({ role, signedIn: Boolean(karId), karId }), canReadScouts: () => canReadScouts },
            GTScoutHomeSettings: {
                renderUpcomingSettings: container => dialogTest?.onHomeRender?.(container),
                resetUpcomingSettings: modal => dialogTest?.onHomeReset?.(modal),
                saveUpcomingSettings: modal => dialogTest?.onHomeSave?.(modal)
            },
            matchMedia: query => ({ matches: query === "(max-width: 600px)" && narrowScreen, addEventListener() {} }),
            location: { reload: () => dialogTest?.onReload?.(values) }
        },
        document: {
            querySelectorAll: selector => {
                if (selector === "[data-nav-page]") return [...navLinks, ...menus.flatMap(menu => menu.navigation.querySelectorAll("[data-nav-page]"))];
                if (selector === ".main-nav [data-nav-page]") return navLinks;
                if (selector === ".site-menu-dropdown, .planning-actions-dropdown") return menus;
                return [];
            },
            getElementById: () => null,
            createElement: tag => tag === "div" && dialogTest ? modal : makeMenuElement(tag),
            body: { append() {} },
            addEventListener() {},
            removeEventListener() {}
        },
        localStorage,
        console
    });
    vm.runInContext(source, context);
    const nav = context.window.GTScoutNavPreferences;
    return dialogTest ? {
        nav,
        save: () => saveButton.click(),
        reset: () => resetButton.click(),
        checkboxes,
        modal,
        list,
        values,
        moveUp(id) {
            const row = list.children.find(item => item.dataset.navItem === id);
            list.listeners.click({ target: row.buttons.up });
        }
    } : nav;
}

// Objekt från vm-kontexten har annan Object-prototyp – serialisera före deepEqual.
const roundTrip = value => JSON.parse(JSON.stringify(value));

function makeMenuElement(tag, id, classes = []) {
    const classNames = new Set(classes);
    const element = {
        tag, dataset: id ? { navPage: id } : {}, children: [], parentElement: null, attributes: {},
        setAttribute(name, value) { this.attributes[name] = value; },
        classList: {
            add: name => classNames.add(name),
            remove: name => classNames.delete(name),
            contains: name => classNames.has(name),
            toggle(name, force) {
                if (force) classNames.add(name);
                else classNames.delete(name);
            }
        },
        appendChild(child) { return this.insertBefore(child, null); },
        insertBefore(child, reference) {
            if (child.parentElement) {
                const siblings = child.parentElement.children;
                siblings.splice(siblings.indexOf(child), 1);
            }
            const index = this.children.indexOf(reference);
            this.children.splice(index < 0 ? this.children.length : index, 0, child);
            child.parentElement = this;
            return child;
        },
        querySelectorAll(selector) {
            const descendants = this.children.flatMap(child => [child, ...child.querySelectorAll("*")]);
            if (selector === "*") return descendants;
            if (selector === "summary") return descendants.filter(child => child.tag === "summary");
            if (selector === "[data-nav-page]") return descendants.filter(child => child.dataset.navPage);
            if (selector === ".site-menu-other-pages") return descendants.filter(child => child.className === "site-menu-other-pages");
            return [];
        },
        querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    };
    return element;
}

function makeMenu(ids) {
    const navigation = makeMenuElement("details");
    navigation.appendChild(makeMenuElement("summary"));
    ids.forEach(id => navigation.appendChild(makeMenuElement("a", id)));
    const menu = makeMenuElement("menu");
    menu.navigation = navigation;
    menu.appendChild(navigation);
    const querySelector = menu.querySelector.bind(menu);
    menu.querySelector = selector => selector === ".site-menu-section" ? navigation : querySelector(selector);
    return menu;
}

test("default pages for guest show the primary navigation", () => {
    const nav = loadNavPreferences(null, "gast");
    assert.deepEqual(roundTrip(nav.getDefaultPages("gast")), ["index", "aktiviteter", "marken", "lagerbal"]);
});

test("guests with a kår get leader pages in their allowed and default pages", () => {
    const nav = loadNavPreferences(null, "gast", false, true, null, null, [], [], false, "kar-1");
    const allowed = nav.getAllowedPages("gast");
    const defaults = nav.getDefaultPages("gast");
    for (const id of ["planering", "arrangemang", "arshjul", "ledardokument"]) {
        assert.ok(allowed.includes(id), `${id} should be available to guests with a kår`);
        assert.ok(defaults.includes(id), `${id} should be a default for guests with a kår`);
        assert.ok(nav.getVisiblePages("gast").includes(id), `${id} should appear in the overview`);
    }
    assert.equal(allowed.includes("admin"), false);
    assert.equal(allowed.includes("scouter"), false);
});

test("guests without a kår cannot see leader documents", () => {
    const nav = loadNavPreferences(JSON.stringify(["index", "planering", "arrangemang", "arshjul", "ledardokument"]), "gast");
    for (const id of ["planering", "arrangemang", "arshjul", "ledardokument"]) {
        assert.equal(nav.getAllowedPages("gast").includes(id), false);
        assert.equal(nav.getVisiblePages("gast").includes(id), false);
    }
});

test("stored guest preferences gain kår pages once when kår access is assigned", () => {
    const nav = loadNavPreferences(
        JSON.stringify(["index", "aktiviteter", "marken"]),
        "gast",
        true,
        true,
        null,
        null,
        [],
        [],
        false,
        "kar-1"
    );
    for (const id of ["planering", "arrangemang", "arshjul", "ledardokument"]) {
        assert.ok(nav.getVisiblePages("gast").includes(id));
    }
});

test("guests with a kår see planning and leader-support tabs and menu links", () => {
    const tabIds = ["planering", "arrangemang", "arshjul", "ledardokument"];
    const tabs = tabIds.map(id => makeMenuElement("a", id));
    const menu = makeMenu(["index", ...tabIds]);
    const nav = loadNavPreferences(null, "gast", false, true, null, null, tabs, [menu], false, "kar-1");
    nav.applyNavVisibility("gast");
    const leaderSupport = menu.navigation.children.find(child => child.dataset.navCategory === "leader-support");
    const planning = menu.navigation.children.find(child => child.dataset.navCategory === "planning");

    tabs.forEach(tab => assert.equal(tab.classList.contains("hidden"), false));
    assert.equal(leaderSupport.classList.contains("hidden"), false);
    assert.equal(planning.classList.contains("hidden"), false);
    assert.deepEqual(planning.querySelectorAll("[data-nav-page]").filter(link => !link.classList.contains("hidden")).map(link => link.dataset.navPage).sort(), ["arrangemang", "arshjul", "planering"]);
    assert.equal(leaderSupport.querySelectorAll("[data-nav-page]")[0].classList.contains("hidden"), false);
});

test("default pages for leader include the leader document library", () => {
    const nav = loadNavPreferences(null, "ledare");
    assert.deepEqual(roundTrip(nav.getDefaultPages("ledare")), ["index", "planering", "aktiviteter", "marken", "ledardokument"]);
});

test("default pages for admin include the leader document library", () => {
    const nav = loadNavPreferences(null, "admin");
    assert.deepEqual(roundTrip(nav.getDefaultPages("admin")), ["index", "planering", "aktiviteter", "marken", "ledardokument"]);
});

test("stored pages override defaults", () => {
    const nav = loadNavPreferences(JSON.stringify(["index", "planering"]), "admin");
    assert.deepEqual(roundTrip(nav.getVisiblePages("admin")), ["index", "planering"]);
});

test("stored page order is used for visible pages", () => {
    const nav = loadNavPreferences(
        JSON.stringify(["index", "marken", "planering"]),
        "admin",
        true,
        true,
        null,
        JSON.stringify(["planering", "index", "marken"])
    );
    assert.deepEqual(roundTrip(nav.getVisiblePages("admin")), ["index", "planering", "marken"]);
});

test("Start stays visible and first regardless of saved visibility and order", () => {
    const nav = loadNavPreferences(
        JSON.stringify(["planering", "marken"]),
        "admin",
        true,
        true,
        null,
        JSON.stringify(["planering", "marken", "index"])
    );
    assert.deepEqual(roundTrip(nav.getVisiblePages("admin")), ["index", "planering", "marken"]);
});

test("applying preferences reorders each navigation link group", () => {
    const parent = {
        children: [],
        appendChild(link) {
            const index = this.children.indexOf(link);
            if (index >= 0) this.children.splice(index, 1);
            this.children.push(link);
        }
    };
    const links = ["index", "marken", "planering"].map(id => {
        const classes = new Set();
        return {
            dataset: { navPage: id },
            parentElement: parent,
            classList: {
                add: name => classes.add(name),
                remove: name => classes.delete(name),
                contains: name => classes.has(name)
            }
        };
    });
    parent.children = [...links];
    const nav = loadNavPreferences(
        JSON.stringify(["index", "marken", "planering"]),
        "admin",
        true,
        true,
        null,
        JSON.stringify(["planering", "index", "marken"]),
        links
    );
    nav.applyNavVisibility("admin");
    assert.deepEqual(parent.children.map(link => link.dataset.navPage), ["index", "planering", "marken"]);
});

test("navigation group is closed by default on narrow screens", () => {
    const menu = makeMenu(["index", "marken", "aktiviteter"]);
    const nav = loadNavPreferences(
        JSON.stringify(["index", "marken", "aktiviteter"]),
        "admin",
        true,
        true,
        null,
        null,
        [],
        [menu],
        true
    );
    nav.applyNavVisibility("admin");

    assert.equal(menu.navigation.open, false);
});

test("navigation group stays open by default on wide screens", () => {
    const menu = makeMenu(["index", "marken", "aktiviteter"]);
    const nav = loadNavPreferences(
        JSON.stringify(["index", "marken", "aktiviteter"]),
        "admin",
        true,
        true,
        null,
        null,
        [],
        [menu],
        false
    );
    nav.applyNavVisibility("admin");

    assert.equal(menu.navigation.open, true);
});

test("menu groups show every allowed page independently of the visible tabs", () => {
    const menu = makeMenu(["index", "marken", "aktiviteter", "planering", "scouter", "admin"]);
    const tab = makeMenuElement("a", "marken", ["active"]);
    const nav = loadNavPreferences(
        JSON.stringify(["index", "aktiviteter"]),
        "ledare",
        false,
        true,
        null,
        JSON.stringify(["planering", "marken", "aktiviteter"]),
        [tab],
        [menu]
    );
    nav.applyNavVisibility("ledare");

    assert.equal(menu.navigation.querySelector(".site-menu-other-pages"), null);
    assert.equal(menu.navigation.tag, "details");
    assert.equal(menu.navigation.open, true);
    assert.equal(menu.navigation.children[0].textContent, "Navigering");
    assert.deepEqual(menu.children.filter(child => child.dataset.navPage).map(link => link.dataset.navPage), ["index"]);
    assert.equal(menu.children[0].dataset.navPage, "index");
    assert.equal(menu.children[1], menu.navigation);
    assert.equal(menu.children[0].classList.contains("hidden"), false);
    const planning = menu.navigation.children.find(child => child.dataset.navCategory === "planning");
    assert.equal(planning.tag, "div");
    assert.equal(planning.children[0].attributes.role, "separator");
    assert.deepEqual(planning.querySelectorAll("[data-nav-page]").map(link => link.dataset.navPage), ["planering"]);
    const materials = menu.navigation.children.find(child => child.dataset.navCategory === "materials");
    assert.deepEqual(materials.querySelectorAll("[data-nav-page]").map(link => link.dataset.navPage), ["marken", "aktiviteter"]);
    const scouts = menu.navigation.children.find(child => child.dataset.navCategory === "scouts");
    assert.equal(scouts.querySelectorAll("[data-nav-page]").find(link => link.dataset.navPage === "scouter").classList.contains("hidden"), true);
    const admin = menu.navigation.children.find(child => child.dataset.navCategory === "admin");
    assert.equal(admin.querySelectorAll("[data-nav-page]").find(link => link.dataset.navPage === "admin").classList.contains("hidden"), true);
    const leaderSupport = menu.navigation.children.find(child => child.dataset.navCategory === "leader-support");
    assert.equal(leaderSupport.querySelectorAll("[data-nav-page]").find(link => link.dataset.navPage === "ledardokument").classList.contains("hidden"), false);
    assert.equal(tab.classList.contains("hidden"), true);
    assert.deepEqual(roundTrip(nav.getVisiblePages("ledare")), ["index", "aktiviteter"]);

    nav.applyNavVisibility("gast");
    assert.equal(planning.classList.contains("hidden"), true);
    assert.equal(menu.navigation.children.filter(child => child.dataset.navCategory === "planning").length, 1);
    assert.deepEqual(materials.querySelectorAll("[data-nav-page]").filter(link => !link.classList.contains("hidden")).map(link => link.dataset.navPage), ["marken", "aktiviteter"]);
});

test("selected pages are grouped by planning, scout materials, and role", () => {
    const menu = makeMenu(["index", "planering", "arrangemang", "arshjul", "marken", "aktiviteter", "lagerbal", "kokbok", "utvecklingstrappa", "scouter", "admin"]);
    const selected = ["index", "planering", "arrangemang", "arshjul", "marken", "aktiviteter", "lagerbal", "kokbok", "utvecklingstrappa", "scouter", "admin"];
    const nav = loadNavPreferences(JSON.stringify(selected), "admin", true, true, null, null, [], [menu]);
    nav.applyNavVisibility("admin");

    const categories = new Map(menu.navigation.children.filter(child => child.dataset.navCategory).map(group => [group.dataset.navCategory, group]));
    assert.ok([...categories.values()].every(group => group.tag === "div" && group.children[0].attributes.role === "separator"));
    assert.deepEqual(categories.get("planning").querySelectorAll("[data-nav-page]").map(link => link.dataset.navPage), ["planering", "arrangemang", "arshjul"]);
    assert.deepEqual(categories.get("materials").querySelectorAll("[data-nav-page]").map(link => link.dataset.navPage), ["aktiviteter", "marken", "lagerbal", "kokbok", "utvecklingstrappa"]);
    assert.deepEqual(categories.get("scouts").querySelectorAll("[data-nav-page]").map(link => link.dataset.navPage), ["scouter"]);
    assert.deepEqual(categories.get("leader-support").querySelectorAll("[data-nav-page]").map(link => link.dataset.navPage), ["ledardokument"]);
    assert.deepEqual(categories.get("admin").querySelectorAll("[data-nav-page]").map(link => link.dataset.navPage), ["admin"]);
});

test("menu categories hide pages the role cannot access", () => {
    const menu = makeMenu(["index", "marken", "aktiviteter", "lagerbal", "kokbok", "admin"]);
    const nav = loadNavPreferences(null, "gast", true, true, null, null, [], [menu]);
    nav.applyNavVisibility("gast");
    assert.equal(menu.navigation.querySelector(".site-menu-other-pages"), null);
    assert.equal(menu.navigation.children.find(child => child.dataset.navCategory === "materials").classList.contains("hidden"), false);
    assert.equal(menu.navigation.children.find(child => child.dataset.navCategory === "planning").classList.contains("hidden"), true);
    assert.equal(menu.navigation.children.find(child => child.dataset.navCategory === "admin").classList.contains("hidden"), true);
});

test("invalid stored pages fall back to defaults", () => {
    const nav = loadNavPreferences(JSON.stringify(["invalid", "pages"]), "ledare");
    assert.deepEqual(roundTrip(nav.getVisiblePages("ledare")), ["index", "planering", "aktiviteter", "marken", "ledardokument"]);
});

test("corrupt stored pages fall back to defaults", () => {
    const nav = loadNavPreferences("not json", "gast");
    assert.deepEqual(roundTrip(nav.getVisiblePages("gast")), ["index", "aktiviteter", "marken", "lagerbal"]);
});

test("stored pages are limited to what the role may see", () => {
    const allPages = ["index", "marken", "aktiviteter", "lagerbal", "kokbok", "planering", "arrangemang", "arshjul", "scouter", "ledardokument", "admin", "utvecklingstrappa"];
    const nav = loadNavPreferences(JSON.stringify(allPages), "gast");
    assert.deepEqual(roundTrip(nav.getVisiblePages("gast")), ["index", "aktiviteter", "marken", "lagerbal", "kokbok"]);
});

test("leader without scout access does not get scouter", () => {
    const nav = loadNavPreferences(null, "ledare", false);
    assert.deepEqual(roundTrip(nav.getVisiblePages("ledare")), ["index", "planering", "aktiviteter", "marken", "ledardokument"]);
});

test("stored scouter is hidden for leader without scout access", () => {
    const nav = loadNavPreferences(JSON.stringify(["marken", "scouter"]), "ledare", false);
    assert.deepEqual(roundTrip(nav.getVisiblePages("ledare")), ["index", "marken"]);
});

test("empty selection after role filter falls back to defaults", () => {
    const nav = loadNavPreferences(JSON.stringify(["planering"]), "gast");
    assert.deepEqual(roundTrip(nav.getVisiblePages("gast")), ["index", "aktiviteter", "marken", "lagerbal"]);
});

test("old stored index is migrated to both Start and Märken", () => {
    const nav = loadNavPreferences(JSON.stringify(["index", "aktiviteter"]), "gast", true, false);
    assert.deepEqual(roundTrip(nav.getVisiblePages("gast")), ["index", "aktiviteter", "marken", "lagerbal"]);
});

test("users can hide Märken while keeping Start selected", () => {
    const nav = loadNavPreferences(JSON.stringify(["index", "aktiviteter"]), "gast");
    assert.deepEqual(roundTrip(nav.getVisiblePages("gast")), ["index", "aktiviteter"]);
    assert.deepEqual(roundTrip(nav.getVisiblePages("gast")), ["index", "aktiviteter"]);
});

test("saving menu preferences reloads after persisting the selection", () => {
    let reloadCount = 0;
    let homeSaveCount = 0;
    const selectedPages = ["aktiviteter"];
    const { nav, save } = loadNavPreferences(null, "gast", true, true, {
        selectedPages,
        onHomeSave: () => { homeSaveCount++; },
        onReload: values => {
            reloadCount++;
            assert.equal(values.gtscout_nav_preferences, JSON.stringify(["index", ...selectedPages]));
        }
    });
    nav.openPreferencesDialog();
    save();
    assert.equal(reloadCount, 1);
    assert.equal(homeSaveCount, 1);
});

test("the Start settings dialog includes both settings sections", () => {
    let rendered = false;
    const { nav, modal } = loadNavPreferences(null, "ledare", true, true, {
        onHomeRender: () => { rendered = true; }
    });
    nav.openPreferencesDialog("upcoming");
    assert.equal(rendered, true);
    assert.match(modal.innerHTML, /Anpassa Start…/);
    assert.match(modal.innerHTML, /id="homeSettingsPages"/);
    assert.match(modal.innerHTML, /id="homeSettingsUpcoming"/);
    assert.match(modal.innerHTML, /data-home-upcoming-settings/);
    assert.match(modal.innerHTML, /data-nav-cancel/);
});

test("resetting menu preferences restores the compact role defaults", () => {
    let homeResetCount = 0;
    const { nav, reset, checkboxes } = loadNavPreferences(null, "ledare", true, true, {
        selectedPages: ["marken", "aktiviteter", "lagerbal", "kokbok", "utvecklingstrappa", "planering", "arrangemang", "arshjul", "scouter"],
        onHomeReset: () => { homeResetCount++; }
    });
    nav.openPreferencesDialog();
    reset();
    assert.deepEqual(checkboxes.filter(checkbox => checkbox.checked).map(checkbox => checkbox.value).sort(), ["aktiviteter", "ledardokument", "marken", "planering"]);
    assert.equal(homeResetCount, 1);
});

test("menu rows can be moved accessibly and the new order is saved", () => {
    const { nav, save, moveUp, list, modal, values } = loadNavPreferences(null, "gast", true, true, {
        selectedPages: ["aktiviteter"]
    });
    nav.openPreferencesDialog();
    assert.match(modal.innerHTML, /data-nav-drag-handle/);
    assert.match(modal.innerHTML, /data-nav-move="up"/);
    assert.doesNotMatch(modal.innerHTML, /data-nav-item="index"|type="checkbox" value="index"/);
    moveUp("aktiviteter");
    assert.equal(list.children[0].dataset.navItem, "aktiviteter");
    save();
    const savedOrder = JSON.parse(values.gtscout_nav_order);
    assert.deepEqual(savedOrder.filter(id => ["index", "aktiviteter", "marken", "lagerbal", "kokbok"].includes(id)), ["index", "aktiviteter", "marken", "lagerbal", "kokbok"]);
});

test("legacy preferences gain Lägerbål once without changing other choices", () => {
    const nav = loadNavPreferences(JSON.stringify(["marken", "planering"]), "ledare", true, false);
    assert.deepEqual(roundTrip(nav.getVisiblePages("ledare")), ["index", "planering", "marken", "lagerbal"]);
    assert.deepEqual(roundTrip(nav.getVisiblePages("gast")), ["index", "marken", "lagerbal"]);
});

test("users can hide Lägerbål after migration", () => {
    const nav = loadNavPreferences(JSON.stringify(["marken", "planering"]), "ledare");
    assert.deepEqual(roundTrip(nav.getVisiblePages("ledare")), ["index", "planering", "marken"]);
});
