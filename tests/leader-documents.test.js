const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function createPage(records = [], signCover = async path => ({
    data: { signedUrl: `https://storage.example.test/${path}?token=temporary` },
    error: null
}), order = null) {
    const elements = new Map();
    const listeners = new Map();
    const ids = [
        "leaderDocumentsPage",
        "leaderDocumentsAccess",
        "leaderDocumentsAccessMessage",
        "leaderDocumentsLogin",
        "leaderDocumentsStatus",
        "leaderDocumentsBooks",
        "leaderDocumentsCollapseAll",
        "leaderDocumentsCollapseAllMenu"
    ];
    for (const id of ids) {
        const classes = new Set(["hidden"]);
        elements.set(id, {
            textContent: "",
            innerHTML: "",
            classList: {
                add: name => classes.add(name),
                remove: name => classes.delete(name),
                contains: name => classes.has(name),
                toggle(name, force) {
                    if (force) classes.add(name);
                    else classes.delete(name);
                }
            },
            groups: [],
            attributes: {},
            addEventListener(type, callback) { listeners.set(`${id}:${type}`, callback); },
            querySelectorAll() { return this.groups; },
            setAttribute(name, value) { this.attributes[name] = value; }
        });
    }

    let onChange;
    let queryKarId = "";
    let queryCount = 0;
    const query = {
        eq(column, value) {
            assert.equal(column, "kar_id");
            queryKarId = value;
            return this;
        },
        order() { return this; },
        then(resolve, reject) {
            queryCount++;
            return Promise.resolve({ data: records, error: null }).then(resolve, reject);
        }
    };
    const client = {
        from(table) {
            if (table === "leader_document_order") {
                return { select: () => ({ eq: (column, value) => {
                    assert.equal(column, "kar_id");
                    assert.equal(value, "kar-1");
                    return { maybeSingle: async () => ({ data: order, error: null }) };
                } }) };
            }
            assert.equal(table, "leader_documents");
            return { select: () => query };
        },
        storage: {
            from(bucket) {
                assert.equal(bucket, "leader-document-covers");
                return { createSignedUrl: signCover };
            }
        }
    };
    const context = vm.createContext({
        URL,
        window: {
            GTScoutAuth: {
                onChange(callback) { onChange = callback; },
                getClient: () => client,
                openLogin() {}
            }
        },
        document: {
            readyState: "complete",
            getElementById: id => elements.get(id),
            addEventListener() {}
        }
    });
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "leader-documents-order.js"), "utf8"), context);
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "leader-documents.js"), "utf8"), context);
    return { elements, listeners, onChange: state => onChange(state), get queryKarId() { return queryKarId; }, get queryCount() { return queryCount; } };
}

test("signed-in guests cannot read leader document links", async () => {
    const page = createPage();
    await page.onChange({ loading: false, signedIn: true, role: "gast", karId: "kar-1" });
    assert.equal(page.queryCount, 0);
    assert.equal(page.elements.get("leaderDocumentsPage").classList.contains("hidden"), true);
    assert.equal(page.elements.get("leaderDocumentsAccess").classList.contains("hidden"), false);
    assert.equal(page.elements.get("leaderDocumentsLogin").classList.contains("hidden"), true);
});

test("signed-out visitors are prompted to log in", async () => {
    const page = createPage();
    await page.onChange({ loading: false, signedIn: false, role: "gast", karId: null });
    assert.equal(page.queryCount, 0);
    assert.equal(page.elements.get("leaderDocumentsPage").classList.contains("hidden"), true);
    assert.equal(page.elements.get("leaderDocumentsAccess").classList.contains("hidden"), false);
    assert.equal(page.elements.get("leaderDocumentsLogin").classList.contains("hidden"), false);
});

test("leaders load only their own kår's links and see the book shelf", async () => {
    const page = createPage([
        { id: "welcome-1", kind: "welcome", title: "Välkomstbrev", description: "", url: "https://teams.example.test/welcome" },
        { id: "appendix-1", kind: "appendix", title: "Resepolicy", description: "Resor med scouter", url: "https://teams.example.test/travel" }
    ]);
    await page.onChange({ loading: false, signedIn: true, role: "ledare", karId: "kar-1" });
    assert.equal(page.queryCount, 1);
    assert.equal(page.queryKarId, "kar-1");
    assert.equal(page.elements.get("leaderDocumentsPage").classList.contains("hidden"), false);
    assert.match(page.elements.get("leaderDocumentsBooks").innerHTML, /Välkomstbrev/);
    assert.match(page.elements.get("leaderDocumentsBooks").innerHTML, /Länk läggs till av admin/);
    assert.match(page.elements.get("leaderDocumentsBooks").innerHTML, /Resepolicy/);
    assert.match(page.elements.get("leaderDocumentsBooks").innerHTML, /Bilagor &amp; småskrifter/);
});

test("documents and appendices can share a named group and group names are escaped", async () => {
    const page = createPage([
        { kind: "welcome", title: "Välkomstbrev", group_name: ' Ledare & "stöd" ', url: "https://teams.example.test/welcome" },
        { id: "appendix-1", kind: "appendix", title: "Resepolicy", group_name: 'Ledare & "stöd"', url: "https://teams.example.test/travel" }
    ]);
    await page.onChange({ loading: false, signedIn: true, role: "ledare", karId: "kar-1" });
    const html = page.elements.get("leaderDocumentsBooks").innerHTML;
    const group = html.match(/<details[^>]*data-document-group="Ledare &amp; &quot;stöd&quot;"[\s\S]*?<\/details>/);
    assert.ok(group);
    assert.match(group[0], /Välkomstbrev/);
    assert.match(group[0], /Resepolicy/);
    assert.match(group[0], /2 st\./);
    assert.match(html, /data-document-group="Kårens dokument"/);
});

test("saved order controls groups, linked documents and empty document slots", async () => {
    const records = [
        { id: "welcome-1", kind: "welcome", group_name: "Ledare", url: "https://teams.example.test/welcome" },
        { id: "appendix-1", kind: "appendix", title: "Resepolicy", group_name: "Ledare", url: "https://teams.example.test/travel" }
    ];
    const order = { revision: "rev", groups: ["Ledare", "Kårens dokument"], documents: ["appendix:appendix-1", "welcome", "crisis", "guide"] };
    const page = createPage(records, undefined, order);
    await page.onChange({ loading: false, signedIn: true, role: "ledare", karId: "kar-1" });
    const html = page.elements.get("leaderDocumentsBooks").innerHTML;
    assert.ok(html.indexOf('data-document-group="Ledare"') < html.indexOf('data-document-group="Kårens dokument"'));
    assert.ok(html.indexOf("Resepolicy") < html.indexOf("Välkomstbrev"));
    assert.ok(html.indexOf("Krisplan") < html.indexOf("Ledar Guide"));
});

test("group collapse state survives a refresh and collapse-all toggles groups", async () => {
    const page = createPage();
    const state = { loading: false, signedIn: true, role: "ledare", karId: "kar-1" };
    await page.onChange(state);
    const books = page.elements.get("leaderDocumentsBooks");
    const group = { open: false, dataset: { documentGroup: "Kårens dokument" }, matches: () => true };
    books.groups = [group];
    page.listeners.get("leaderDocumentsBooks:toggle")({ target: group });
    assert.equal(page.elements.get("leaderDocumentsCollapseAll").textContent, "Visa alla dokumentgrupper");
    assert.equal(page.elements.get("leaderDocumentsCollapseAllMenu").textContent, "Visa alla dokumentgrupper");
    await page.onChange(state);
    assert.match(books.innerHTML, /data-document-group="Kårens dokument">/);
    page.listeners.get("leaderDocumentsCollapseAllMenu:click")();
    assert.equal(group.open, true);
    assert.equal(page.elements.get("leaderDocumentsCollapseAll").attributes["aria-expanded"], "true");
    page.listeners.get("leaderDocumentsCollapseAll:click")();
    assert.equal(group.open, false);
});

test("the welcome letter fallback uses an envelope icon", async () => {
    const page = createPage();
    await page.onChange({ loading: false, signedIn: true, role: "ledare", karId: "kar-1" });
    const html = page.elements.get("leaderDocumentsBooks").innerHTML;
    assert.match(html, /leader-book-art--welcome/);
    assert.match(html, /<svg viewBox="0 0 64 48">/);
});

test("leaders see a private signed cover image on its document card", async () => {
    const page = createPage([
        {
            id: "welcome-1",
            kind: "welcome",
            title: "Välkomstbrev",
            description: "",
            url: "https://teams.example.test/welcome",
            cover_path: "kar-1/welcome-1/cover.jpg"
        }
    ]);
    await page.onChange({ loading: false, signedIn: true, role: "ledare", karId: "kar-1" });
    assert.match(page.elements.get("leaderDocumentsBooks").innerHTML, /leader-book-art--image/);
    assert.match(page.elements.get("leaderDocumentsBooks").innerHTML, /https:\/\/storage\.example\.test\/kar-1\/welcome-1\/cover\.jpg\?token=temporary/);
});

test("document links remain available when signing a cover image fails", async () => {
    const page = createPage([
        {
            id: "welcome-1",
            kind: "welcome",
            title: "Välkomstbrev",
            description: "",
            url: "https://teams.example.test/welcome",
            cover_path: "kar-1/welcome-1/cover.jpg"
        }
    ], async () => ({ data: null, error: new Error("storage unavailable") }));
    await page.onChange({ loading: false, signedIn: true, role: "ledare", karId: "kar-1" });
    assert.match(page.elements.get("leaderDocumentsBooks").innerHTML, /Välkomstbrev/);
    assert.doesNotMatch(page.elements.get("leaderDocumentsBooks").innerHTML, /leader-book-art--image/);
    assert.match(page.elements.get("leaderDocumentsStatus").textContent, /omslagsbilder kunde inte hämtas/);
});

test("the leader documents page includes the admin tab and menu item", () => {
    const html = fs.readFileSync(path.join(__dirname, "..", "ledardokument.html"), "utf8");
    assert.match(html, /href="admin\.html" class="nav-link hidden" data-nav-page="admin" data-admin-panel>Administration/);
    assert.match(html, /href="admin\.html" class="site-menu-item" data-nav-page="admin" role="menuitem" data-admin-panel>Administration/);
});
