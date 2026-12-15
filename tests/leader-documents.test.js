const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function createPage(records = []) {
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
