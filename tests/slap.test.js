const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "js", "slap.js"), "utf8");

function harness() {
    const handlers = {};
    const element = id => ({
        hidden: id === "slapEditor",
        textContent: "",
        disabled: false,
        addEventListener(type, fn) { handlers[`${id}:${type}`] = fn; },
        querySelectorAll() { return []; },
        reset() {},
        scrollIntoView() {}
    });
    const elements = Object.fromEntries(["slapStatus", "slapList", "slapEditor", "slapEditorTitle", "slapForm", "slapFormStatus", "newSlap", "cancelSlapEdit"].map(id => [id, element(id)]));
    elements.slapForm.elements = {
        name: { value: "", focus() {} },
        payload: { value: "" }
    };
    const writes = [];
    let response = { data: [], error: null };
    const client = {
        from() {
            const query = {
                select() { return query; },
                eq() { return query; },
                order() { return Promise.resolve({ data: [], error: null }); },
                insert(payload) { writes.push(payload); return query; },
                update(payload) { writes.push(payload); return query; },
                maybeSingle() { return Promise.resolve(response); }
            };
            return query;
        }
    };
    const auth = {
        getState: () => ({ signedIn: true, karId: "kar" }),
        getUser: () => ({ id: "user" }),
        isLeader: () => true,
        getClient: () => client,
        onChange(fn) { handlers.auth = fn; }
    };
    vm.runInNewContext(source, {
        window: { GTScoutAuth: auth, addEventListener() {}, confirm: () => true },
        document: { getElementById: id => elements[id] },
        crypto: { randomUUID: () => "new-id" },
        console, Intl
    });
    return { handlers, elements, writes, setResponse(value) { response = value; } };
}

test("släp validates input, preserves unknown weight and saves decimal kilograms", async () => {
    const app = harness();
    app.handlers.auth({ loading: false });
    await new Promise(resolve => setImmediate(resolve));
    app.handlers["newSlap:click"]();
    const fields = app.elements.slapForm.elements;
    fields.name.value = "Kårsläpet";
    fields.payload.value = "-1";
    await app.handlers["slapForm:submit"]({ preventDefault() {} });
    assert.match(app.elements.slapFormStatus.textContent, /lastvikt/);
    assert.equal(app.writes.length, 0);

    fields.payload.value = "";
    app.setResponse({ data: { id: "new-id", name: "Kårsläpet", payload_kg: null, version: 1 }, error: null });
    await app.handlers["slapForm:submit"]({ preventDefault() {} });
    assert.equal(app.writes[0].payload_kg, null);
    assert.equal(app.writes[0].kar_id, "kar");

    app.handlers["newSlap:click"]();
    fields.name.value = "Annat släp";
    fields.payload.value = "450,125";
    app.setResponse({ data: { id: "second-id", name: "Annat släp", payload_kg: 450.125, version: 1 }, error: null });
    await app.handlers["slapForm:submit"]({ preventDefault() {} });
    assert.equal(app.writes[1].payload_kg, 450.125);
});

test("failed släp writes remain visible instead of reporting success", async () => {
    const app = harness();
    app.handlers.auth({ loading: false });
    await new Promise(resolve => setImmediate(resolve));
    app.handlers["newSlap:click"]();
    app.elements.slapForm.elements.name.value = "Släp";
    app.setResponse({ data: null, error: { message: "databasfel" } });
    await app.handlers["slapForm:submit"]({ preventDefault() {} });
    assert.equal(app.elements.slapEditor.hidden, false);
    assert.match(app.elements.slapFormStatus.textContent, /databasfel/);
});
