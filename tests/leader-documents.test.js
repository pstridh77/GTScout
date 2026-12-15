const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function createPage(records = [], signCover = async path => ({
    data: { signedUrl: `https://storage.example.test/${path}?token=temporary` },
    error: null
})) {
    const elements = new Map();
    const ids = [
        "leaderDocumentsPage",
        "leaderDocumentsAccess",
        "leaderDocumentsAccessMessage",
        "leaderDocumentsLogin",
        "leaderDocumentsStatus",
        "leaderDocumentsBooks",
        "leaderDocumentsAppendicesSection",
        "leaderDocumentsAppendices"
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
            addEventListener() {}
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
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "leader-documents.js"), "utf8"), context);
    return { elements, onChange: state => onChange(state), get queryKarId() { return queryKarId; }, get queryCount() { return queryCount; } };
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
    assert.match(page.elements.get("leaderDocumentsAppendices").innerHTML, /Resepolicy/);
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
