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
        "leaderDocumentsCollapseAllMenu",
        "leaderDocumentsAdminActions",
        "leaderDocumentKar"
    ];
    for (const id of ids) {
        const classes = new Set(["hidden"]);
        elements.set(id, {
            value: "",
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
    return { elements, listeners, window: context.window, onChange: state => onChange(state), get queryKarId() { return queryKarId; }, get queryCount() { return queryCount; } };
}

test("only admins see editing controls for documents and appendices", async () => {
    const page = createPage([
        { id: "doc", kind: "dokument", title: "Handbok", url: "https://teams.example.test/doc" },
        { id: "a1", kind: "bilaga", parent_document_id: "doc", title: "Bilaga", url: "https://teams.example.test/a1" },
        { id: "orphan", kind: "bilaga", title: "Fristående", url: "https://teams.example.test/orphan" }
    ]);
    await page.onChange({ loading: false, signedIn: true, role: "admin", karId: "kar-1" });
    const html = page.elements.get("leaderDocumentsBooks").innerHTML;
    for (const id of ["doc", "a1", "orphan"]) assert.match(html, new RegExp(`data-edit-leader-document="${id}"`));
    for (const link of html.match(/<a\b[^>]*>[\s\S]*?<\/a>/g)) {
        assert.doesNotMatch(link, /<button/);
    }
    assert.equal(page.elements.get("leaderDocumentsAdminActions").classList.contains("hidden"), false);
    let editedId;
    page.window.GTScoutLeaderDocumentsAdmin = { openEdit: id => { editedId = id; } };
    page.listeners.get("leaderDocumentsBooks:click")({ target: { closest: () => ({ dataset: { editLeaderDocument: "a1" } }) } });
    assert.equal(editedId, "a1");

    await page.onChange({ loading: false, signedIn: true, role: "ledare", karId: "kar-1" });
    assert.equal(page.elements.get("leaderDocumentsAdminActions").classList.contains("hidden"), true);
    assert.doesNotMatch(page.elements.get("leaderDocumentsBooks").innerHTML, /data-edit-leader-document/);
});

test("categorized web links open safely and preserve reader permissions", async () => {
    const page = createPage([
        { id: "booking", kind: "lank", title: "Bokning", group_name: "Praktiskt", url: "https://booking.example.test/calendar" },
        { id: "calendar", kind: "lank", title: "Kalender", group_name: "Praktiskt", url: "https://calendar.example.test/" },
        { id: "unsafe", kind: "lank", title: "Osäker", group_name: "Praktiskt", url: "javascript:alert(1)" }
    ], undefined, { revision: "order", groups: ["Praktiskt"], documents: ["document:calendar", "document:booking"] });
    await page.onChange({ loading: false, signedIn: true, role: "ledare", karId: "kar-1" });
    const html = page.elements.get("leaderDocumentsBooks").innerHTML;
    assert.match(html, /data-document-group="Praktiskt"/);
    assert.match(html, /href="https:\/\/booking\.example\.test\/calendar" target="_blank" rel="noopener noreferrer"/);
    assert.match(html, /Webblänk/);
    assert.match(html, /Öppna webbsida/);
    assert.ok(html.indexOf("Kalender") < html.indexOf("Bokning"));
    assert.doesNotMatch(html, /href="javascript:/);
    assert.doesNotMatch(html, /data-edit-leader-document/);
    await page.onChange({ loading: false, signedIn: true, role: "admin", karId: "kar-1" });
    assert.match(page.elements.get("leaderDocumentsBooks").innerHTML, /data-edit-leader-document="booking"/);
});

test("system admin loads the selected kår and clears documents when switching", async () => {
    const page = createPage([{ id: "doc", kind: "dokument", title: "Handbok", url: "https://teams.example.test/doc" }]);
    const state = { loading: false, signedIn: true, role: "admin", karId: null };
    await page.onChange(state);
    assert.equal(page.queryCount, 0);
    assert.equal(page.elements.get("leaderDocumentsPage").classList.contains("hidden"), false);
    assert.match(page.elements.get("leaderDocumentsStatus").textContent, /Välj en kår/);
    page.elements.get("leaderDocumentKar").value = "kar-2";
    await page.listeners.get("leaderDocumentKar:change")();
    assert.equal(page.queryKarId, "kar-2");
    assert.match(page.elements.get("leaderDocumentsBooks").innerHTML, /Handbok/);
    page.elements.get("leaderDocumentKar").value = "";
    await page.listeners.get("leaderDocumentKar:change")();
    assert.equal(page.elements.get("leaderDocumentsBooks").innerHTML, "");
});

test("a delayed kår load cannot replace the newly selected kår", async () => {
    let resolveOldCover;
    let requests = 0;
    const page = createPage(
        [{ id: "doc", kind: "dokument", title: "Handbok", cover_path: "cover.png", url: "https://teams.example.test/doc" }],
        () => ++requests === 1
            ? new Promise(resolve => { resolveOldCover = resolve; })
            : Promise.resolve({ data: { signedUrl: "https://storage.example.test/new" }, error: null })
    );
    const state = { loading: false, signedIn: true, role: "admin", karId: null };
    page.elements.get("leaderDocumentKar").value = "kar-1";
    const oldLoad = page.onChange(state);
    while (!resolveOldCover) await new Promise(resolve => setImmediate(resolve));
    page.elements.get("leaderDocumentKar").value = "kar-2";
    await page.listeners.get("leaderDocumentKar:change")();
    resolveOldCover({ data: { signedUrl: "https://storage.example.test/old" }, error: null });
    await oldLoad;
    assert.match(page.elements.get("leaderDocumentsBooks").innerHTML, /storage\.example\.test\/new/);
    assert.doesNotMatch(page.elements.get("leaderDocumentsBooks").innerHTML, /storage\.example\.test\/old/);
});

test("guests with a kår can read leader documents without editing controls", async () => {
    const page = createPage([
        { id: "doc", kind: "dokument", title: "Handbok", url: "https://teams.example.test/doc" }
    ]);
    await page.onChange({ loading: false, signedIn: true, role: "gast", karId: "kar-1" });
    assert.equal(page.queryCount, 1);
    assert.equal(page.queryKarId, "kar-1");
    assert.equal(page.elements.get("leaderDocumentsPage").classList.contains("hidden"), false);
    assert.equal(page.elements.get("leaderDocumentsAccess").classList.contains("hidden"), true);
    assert.equal(page.elements.get("leaderDocumentsLogin").classList.contains("hidden"), true);
    assert.match(page.elements.get("leaderDocumentsBooks").innerHTML, /Handbok/);
    assert.doesNotMatch(page.elements.get("leaderDocumentsBooks").innerHTML, /data-edit-leader-document/);
    assert.equal(page.elements.get("leaderDocumentsAdminActions").classList.contains("hidden"), true);
});

test("signed-in guests without a kår cannot read leader document links", async () => {
    const page = createPage();
    await page.onChange({ loading: false, signedIn: true, role: "gast", karId: null });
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
    assert.match(page.elements.get("leaderDocumentsBooks").innerHTML, /Resepolicy/);
    assert.match(page.elements.get("leaderDocumentsBooks").innerHTML, /Ledardokument/);
});

test("documents and their appendices share the document's escaped group", async () => {
    const page = createPage([
        { id: "doc-1", kind: "dokument", title: "Handbok", group_name: ' Ledare & "stöd" ', url: "https://teams.example.test/welcome" },
        { id: "appendix-1", kind: "bilaga", parent_document_id: "doc-1", title: "Resepolicy", group_name: "Annat", url: "https://teams.example.test/travel" }
    ]);
    await page.onChange({ loading: false, signedIn: true, role: "ledare", karId: "kar-1" });
    const html = page.elements.get("leaderDocumentsBooks").innerHTML;
    const group = html.match(/<details[^>]*data-document-group="Ledare &amp; &quot;stöd&quot;"[\s\S]*?<\/details>/);
    assert.ok(group);
    assert.match(group[0], /Handbok/);
    assert.match(group[0], /Resepolicy/);
    assert.match(group[0], /2 st\./);
    assert.match(group[0], /Bilagor till Handbok/);
});

test("saved order controls groups and linked documents", async () => {
    const records = [
        { id: "welcome-1", kind: "brev", title: "Välkomstbrev", group_name: "Ledare", url: "https://teams.example.test/welcome" },
        { id: "appendix-1", kind: "bilaga", parent_document_id: "guide-1", title: "Resepolicy", group_name: "Ledare", url: "https://teams.example.test/travel" },
        { id: "guide-1", kind: "dokument", title: "Ledarhandbok", group_name: "Stöd", url: "https://teams.example.test/guide" }
    ];
    const order = { revision: "rev", groups: ["Stöd", "Ledare"], documents: ["document:appendix-1", "document:welcome-1", "document:guide-1"] };
    const page = createPage(records, undefined, order);
    await page.onChange({ loading: false, signedIn: true, role: "ledare", karId: "kar-1" });
    const html = page.elements.get("leaderDocumentsBooks").innerHTML;
    assert.ok(html.indexOf('data-document-group="Stöd"') < html.indexOf('data-document-group="Ledare"'));
    assert.ok(html.indexOf("Ledarhandbok") < html.indexOf("Resepolicy"));
    assert.match(html, /leader-book-eyebrow">Brev</);
    assert.match(html, /leader-book-eyebrow">Dokument</);
    assert.match(html, /leader-book-eyebrow">Bilaga</);
    assert.doesNotMatch(html, /Länk läggs till av admin/);
});

test("orphaned appendices remain visible separately and attached appendices follow their document", async () => {
    const records = [
        { id: "doc-1", kind: "dokument", title: "Handbok", group_name: "Stöd", url: "https://teams.example.test/doc" },
        { id: "a1", kind: "bilaga", parent_document_id: "doc-1", title: "Bilaga ett", url: "https://teams.example.test/a1" },
        { id: "a2", kind: "bilaga", parent_document_id: "doc-1", title: "Bilaga två", url: "https://teams.example.test/a2" },
        { id: "orphan", kind: "bilaga", title: "Fristående", url: "https://teams.example.test/orphan" }
    ];
    const order = { revision: "rev", groups: [], documents: ["document:a2", "document:a1"] };
    const page = createPage(records, undefined, order);
    await page.onChange({ loading: false, signedIn: true, role: "ledare", karId: "kar-1" });
    const html = page.elements.get("leaderDocumentsBooks").innerHTML;
    const group = html.match(/data-document-group="Stöd"[\s\S]*?<\/details>/)[0];
    assert.match(group, /3 st\./);
    assert.ok(group.indexOf("Handbok") < group.indexOf("Bilaga två"));
    assert.ok(group.indexOf("Bilaga två") < group.indexOf("Bilaga ett"));
    assert.match(html, /data-document-group="Bilagor utan dokument"[\s\S]*Fristående/);
});

test("attachment lists start collapsed, retain their state on refresh and reset on sign-out", async () => {
    const page = createPage([
        { id: "doc", kind: "dokument", title: "Handbok", group_name: "Stöd", url: "https://teams.example.test/doc" },
        { id: "a1", kind: "bilaga", parent_document_id: "doc", title: "Policy", url: "https://teams.example.test/a1" },
        { id: "a2", kind: "bilaga", parent_document_id: "doc", title: "Checklista", url: "https://teams.example.test/a2", cover_path: "kar-1/a2/cover.png" },
        { id: "a3", kind: "bilaga", title: "Fristående", url: "https://teams.example.test/a3" }
    ]);
    const state = { loading: false, signedIn: true, role: "ledare", karId: "kar-1" };
    await page.onChange(state);
    const books = page.elements.get("leaderDocumentsBooks");
    assert.match(books.innerHTML, /data-document-attachments="doc">/);
    assert.match(books.innerHTML, /Bilagor till Handbok, 2 st\./);
    assert.match(books.innerHTML, /Bilagor \(2\)/);
    assert.match(books.innerHTML, /leader-book-art--attachment/);
    assert.match(books.innerHTML, /https:\/\/storage\.example\.test\/kar-1\/a2\/cover\.png\?token=temporary/);
    page.listeners.get("leaderDocumentsBooks:toggle")({
        target: { open: true, dataset: { documentAttachments: "doc" }, matches: selector => selector === "[data-document-attachments]" }
    });
    await page.onChange(state);
    assert.match(books.innerHTML, /data-document-attachments="doc" open>/);
    await page.onChange({ loading: false, signedIn: false, role: "gast", karId: null });
    await page.onChange(state);
    assert.match(books.innerHTML, /data-document-attachments="doc">/);
});

test("collapsed attachment summary shows every name in saved order and escapes markup", async () => {
    const page = createPage([
        { id: "doc", kind: "dokument", title: "Handbok", group_name: "Stöd", url: "https://teams.example.test/doc" },
        { id: "a1", kind: "bilaga", parent_document_id: "doc", title: "Policy & regler", url: "https://teams.example.test/a1" },
        { id: "a2", kind: "bilaga", parent_document_id: "doc", title: '<Packlista "A">', url: "https://teams.example.test/a2" }
    ], undefined, { revision: "rev", groups: [], documents: ["document:a2", "document:a1"] });
    await page.onChange({ loading: false, signedIn: true, role: "ledare", karId: "kar-1" });
    const html = page.elements.get("leaderDocumentsBooks").innerHTML;
    const summary = html.match(/<summary aria-label="Bilagor till Handbok[^>]*>[\s\S]*?<\/summary>/)[0];
    assert.match(html, /data-document-attachments="doc">/);
    assert.match(summary, /leader-document-attachments-names"><span>&lt;Packlista &quot;A&quot;&gt;<\/span><span>Policy &amp; regler<\/span>/);
    assert.match(summary, /aria-label="Bilagor till Handbok, 2 st\.: &lt;Packlista &quot;A&quot;&gt; · Policy &amp; regler"/);
});

test("group collapse state survives a refresh and collapse-all toggles groups", async () => {
    const page = createPage([{ id: "welcome-1", kind: "brev", title: "Välkomstbrev", group_name: "Ledardokument", url: "https://teams.example.test/welcome" }]);
    const state = { loading: false, signedIn: true, role: "ledare", karId: "kar-1" };
    await page.onChange(state);
    const books = page.elements.get("leaderDocumentsBooks");
    const group = { open: false, dataset: { documentGroup: "Ledardokument" }, matches: selector => selector === "[data-document-group]" };
    books.groups = [group];
    page.listeners.get("leaderDocumentsBooks:toggle")({ target: group });
    assert.equal(page.elements.get("leaderDocumentsCollapseAll").textContent, "Visa alla dokumentgrupper");
    assert.equal(page.elements.get("leaderDocumentsCollapseAllMenu").textContent, "Visa alla dokumentgrupper");
    await page.onChange(state);
    assert.match(books.innerHTML, /data-document-group="Ledardokument">/);
    page.listeners.get("leaderDocumentsCollapseAllMenu:click")();
    assert.equal(group.open, true);
    assert.equal(page.elements.get("leaderDocumentsCollapseAll").attributes["aria-expanded"], "true");
    page.listeners.get("leaderDocumentsCollapseAll:click")();
    assert.equal(group.open, false);
});

test("the welcome letter fallback uses an envelope icon", async () => {
    const page = createPage([{ id: "welcome-1", kind: "brev", title: "Välkomstbrev", url: "https://teams.example.test/welcome" }]);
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
