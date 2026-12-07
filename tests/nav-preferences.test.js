const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function loadNavPreferences(stored = null, role = "gast", canReadScouts = true, migrated = true, dialogTest = null, savedOrder = null, navLinks = [], menus = []) {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "nav-preferences.js"), "utf8");
    const values = {
        gtscout_nav_preferences: stored,
        gtscout_nav_order: savedOrder,
        gtscout_nav_lagerbal_added: migrated ? "1" : null
    };
    const checkboxes = (dialogTest?.selectedPages || []).map(value => ({ value, checked: true }));
    const rowOrder = dialogTest?.orderedPages || ["marken", "aktiviteter", "lagerbal", "kokbok", "utvecklingstrappa", "planering", "arrangemang", "arshjul", "scouter", "admin"];
    const list = {
        children: [],
        listeners: {},
        addEventListener(type, callback) { this.listeners[type] = callback; },
        querySelectorAll(selector) { return selector === "[data-nav-item]" ? this.children : []; },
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
    const modal = {
        className: "", id: "", innerHTML: "",
        setAttribute() {}, addEventListener() {}, remove() {},
        querySelector: selector => selector === "[data-nav-save]" ? saveButton : selector === ".nav-preferences-list" ? list : { addEventListener() {} },
        querySelectorAll: selector => selector === "input[type='checkbox']:checked" ? checkboxes.filter(checkbox => checkbox.checked) : checkboxes
    };
    const localStorage = {
        getItem: key => values[key] || null,
        setItem: (key, value) => { values[key] = value; },
        removeItem: key => { delete values[key]; }
    };
    const context = vm.createContext({
        window: {
            GTScoutAuth: { getState: () => ({ role }), canReadScouts: () => canReadScouts },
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
            createElement: tag => tag === "div" ? modal : makeMenuElement(tag),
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
        tag, dataset: id ? { navPage: id } : {}, children: [], parentElement: null,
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
    return {
        navigation,
        querySelector: selector => selector === ".site-menu-section" ? navigation : null
    };
}

test("default pages for guest", () => {
    const nav = loadNavPreferences(null, "gast");
    assert.deepEqual(roundTrip(nav.getDefaultPages("gast")), ["index", "marken", "aktiviteter", "lagerbal", "kokbok"]);
});

test("default pages for leader", () => {
    const nav = loadNavPreferences(null, "ledare");
    assert.deepEqual(roundTrip(nav.getDefaultPages("ledare")), ["index", "marken", "aktiviteter", "lagerbal", "kokbok", "utvecklingstrappa", "planering", "arrangemang", "arshjul", "scouter"]);
});

test("default pages for admin", () => {
    const nav = loadNavPreferences(null, "admin");
    assert.deepEqual(roundTrip(nav.getDefaultPages("admin")), ["index", "marken", "aktiviteter", "lagerbal", "kokbok", "utvecklingstrappa", "planering", "arrangemang", "arshjul", "scouter", "admin"]);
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

test("Hem stays visible and first regardless of saved visibility and order", () => {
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

test("unselected allowed pages move into the collapsed menu without appearing as tabs", () => {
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

    const other = menu.navigation.querySelector(".site-menu-other-pages");
    assert.ok(other);
    assert.notEqual(other.open, true);
    assert.equal(other.classList.contains("hidden"), false);
    assert.deepEqual(menu.navigation.children.filter(child => child.dataset.navPage).map(link => link.dataset.navPage), ["index", "aktiviteter"]);
    assert.deepEqual(other.querySelectorAll("[data-nav-page]").filter(link => !link.classList.contains("hidden")).map(link => link.dataset.navPage), ["planering", "marken"]);
    assert.equal(other.querySelectorAll("[data-nav-page]").find(link => link.dataset.navPage === "scouter").classList.contains("hidden"), true);
    assert.equal(other.querySelectorAll("[data-nav-page]").find(link => link.dataset.navPage === "admin").classList.contains("hidden"), true);
    assert.equal(tab.classList.contains("hidden"), true);
    assert.deepEqual(roundTrip(nav.getVisiblePages("ledare")), ["index", "aktiviteter"]);

    nav.applyNavVisibility("gast");
    assert.deepEqual(other.querySelectorAll("[data-nav-page]").filter(link => !link.classList.contains("hidden")).map(link => link.dataset.navPage), ["marken"]);
    assert.equal(menu.navigation.querySelectorAll(".site-menu-other-pages").length, 1);
});

test("the other pages section is hidden when no permitted pages are unselected", () => {
    const menu = makeMenu(["index", "marken", "aktiviteter", "lagerbal", "kokbok", "admin"]);
    const nav = loadNavPreferences(null, "gast", true, true, null, null, [], [menu]);
    nav.applyNavVisibility("gast");
    assert.equal(menu.navigation.querySelector(".site-menu-other-pages").classList.contains("hidden"), true);
});

test("invalid stored pages fall back to defaults", () => {
    const nav = loadNavPreferences(JSON.stringify(["invalid", "pages"]), "ledare");
    assert.deepEqual(roundTrip(nav.getVisiblePages("ledare")), ["index", "marken", "aktiviteter", "lagerbal", "kokbok", "utvecklingstrappa", "planering", "arrangemang", "arshjul", "scouter"]);
});

test("corrupt stored pages fall back to defaults", () => {
    const nav = loadNavPreferences("not json", "gast");
    assert.deepEqual(roundTrip(nav.getVisiblePages("gast")), ["index", "marken", "aktiviteter", "lagerbal", "kokbok"]);
});

test("stored pages are limited to what the role may see", () => {
    const allPages = ["index", "marken", "aktiviteter", "lagerbal", "kokbok", "planering", "arrangemang", "arshjul", "scouter", "admin", "utvecklingstrappa"];
    const nav = loadNavPreferences(JSON.stringify(allPages), "gast");
    assert.deepEqual(roundTrip(nav.getVisiblePages("gast")), ["index", "marken", "aktiviteter", "lagerbal", "kokbok"]);
});

test("leader without scout access does not get scouter", () => {
    const nav = loadNavPreferences(null, "ledare", false);
    assert.deepEqual(roundTrip(nav.getVisiblePages("ledare")), ["index", "marken", "aktiviteter", "lagerbal", "kokbok", "utvecklingstrappa", "planering", "arrangemang", "arshjul"]);
});

test("stored scouter is hidden for leader without scout access", () => {
    const nav = loadNavPreferences(JSON.stringify(["marken", "scouter"]), "ledare", false);
    assert.deepEqual(roundTrip(nav.getVisiblePages("ledare")), ["index", "marken"]);
});

test("empty selection after role filter falls back to defaults", () => {
    const nav = loadNavPreferences(JSON.stringify(["planering"]), "gast");
    assert.deepEqual(roundTrip(nav.getVisiblePages("gast")), ["index", "marken", "aktiviteter", "lagerbal", "kokbok"]);
});

test("old stored index is migrated to both hem and marken", () => {
    const nav = loadNavPreferences(JSON.stringify(["index", "aktiviteter"]), "gast", true, false);
    assert.deepEqual(roundTrip(nav.getVisiblePages("gast")), ["index", "marken", "aktiviteter", "lagerbal"]);
});

test("users can hide Märken while keeping Hem selected", () => {
    const nav = loadNavPreferences(JSON.stringify(["index", "aktiviteter"]), "gast");
    assert.deepEqual(roundTrip(nav.getVisiblePages("gast")), ["index", "aktiviteter"]);
    assert.deepEqual(roundTrip(nav.getVisiblePages("gast")), ["index", "aktiviteter"]);
});

test("saving menu preferences reloads after persisting the selection", () => {
    let reloadCount = 0;
    const selectedPages = ["aktiviteter"];
    const { nav, save } = loadNavPreferences(null, "gast", true, true, {
        selectedPages,
        onReload: values => {
            reloadCount++;
            assert.equal(values.gtscout_nav_preferences, JSON.stringify(["index", ...selectedPages]));
        }
    });
    nav.openPreferencesDialog();
    save();
    assert.equal(reloadCount, 1);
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
    assert.deepEqual(savedOrder.slice(0, 5), ["index", "aktiviteter", "marken", "lagerbal", "kokbok"]);
});

test("legacy preferences gain Lägerbål once without changing other choices", () => {
    const nav = loadNavPreferences(JSON.stringify(["marken", "planering"]), "ledare", true, false);
    assert.deepEqual(roundTrip(nav.getVisiblePages("ledare")), ["index", "marken", "lagerbal", "planering"]);
    assert.deepEqual(roundTrip(nav.getVisiblePages("gast")), ["index", "marken", "lagerbal"]);
});

test("users can hide Lägerbål after migration", () => {
    const nav = loadNavPreferences(JSON.stringify(["marken", "planering"]), "ledare");
    assert.deepEqual(roundTrip(nav.getVisiblePages("ledare")), ["index", "marken", "planering"]);
});
