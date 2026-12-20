const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "js", "shirt-guide-sync.js"), "utf8");

function harness() {
    let signedIn = true;
    let karId = "kar-1";
    let role = "gast";
    let row = { image_path: "kar-1/guide.png", description: "Kårens text", updated_at: "2026-01-01" };
    let readError = null;
    const uploads = [];
    const writes = [];
    const elements = {};
    for (const id of [
        "showKarShirtGuideBtn", "manageShirtGuideBtn", "shirtGuideDialog", "manageShirtGuideDialog",
        "shirtGuideDialogTitle", "shirtGuideDialogDescription", "shirtGuideDialogContext", "shirtGuideDialogImage", "shirtGuideDialogStatus",
        "shirtGuideFile", "shirtGuideDescription", "shirtGuidePreview", "shirtGuideForm", "shirtGuideManageStatus",
        "saveShirtGuideBtn", "removeShirtGuideBtn", "closeShirtGuideDialog", "closeManageShirtGuideDialog"
    ]) {
        const element = {
            handlers: {}, hidden: false, disabled: false, open: false, value: "", files: [], textContent: "",
            addEventListener(name, handler) { this.handlers[name] = handler; },
            showModal() { this.open = true; },
            close() { this.open = false; },
            removeAttribute(name) { delete this[name]; },
            focus() {}
        };
        element.classList = { toggle(name, value) { if (name === "hidden") element.hidden = value; }, add(name) { if (name === "hidden") element.hidden = true; }, remove(name) { if (name === "hidden") element.hidden = false; } };
        elements[id] = element;
    }
    const client = {
        from() {
            return {
                select: () => ({ eq: async () => ({ data: row ? [row] : [], error: readError }) }),
                upsert: async value => { writes.push(value); row = value; return { error: null }; },
                delete: () => ({ eq: async () => { row = null; return { error: null }; } })
            };
        },
        storage: { from: () => ({
            createSignedUrl: async imagePath => ({ data: { signedUrl: `https://example.invalid/${imagePath}` }, error: null }),
            upload: async imagePath => { uploads.push(imagePath); return { error: null }; },
            remove: async () => ({ error: null })
        }) }
    };
    const alerts = [];
    const window = {
        alert: message => alerts.push(message),
        GTScoutAuth: {
            getClient: () => client,
            getState: () => ({ karId }),
            getUser: () => signedIn ? { id: "user-1" } : null,
            isSignedIn: () => signedIn,
            isAdmin: () => role === "admin",
            onChange() {}
        },
        GTScoutSyncRetry: { withRetry: operation => operation() },
        createImageBitmap: async () => ({ width: 10, height: 10, close() {} })
    };
    const context = vm.createContext({
        window, document: { getElementById: id => elements[id] || null },
        console: { error() {} }, crypto: { randomUUID: () => "new-image" },
        URL: { createObjectURL: () => "blob:test", revokeObjectURL() {} }
    });
    vm.runInContext(source, context);
    window.GTScoutShirtGuide.init();
    return {
        elements, alerts, uploads, writes, guide: window.GTScoutShirtGuide,
        setAuth(nextSignedIn, nextKarId, nextRole) { signedIn = nextSignedIn; karId = nextKarId; role = nextRole; },
        setRow(value) { row = value; },
        setReadError(value) { readError = value; }
    };
}

test("guests, leaders and admins see the kår guide or Scouternas recommendation", async () => {
    const app = harness();
    const { elements: e, guide } = app;
    await guide.reload();
    await e.showKarShirtGuideBtn.handlers.click();
    assert.equal(e.shirtGuideDialog.open, true);
    assert.equal(e.shirtGuideDialogImage.src, "https://example.invalid/kar-1/guide.png");
    assert.match(e.shirtGuideDialogImage.alt, /Kårens/);
    assert.equal(e.shirtGuideDialogDescription.textContent, "Kårens text");
    assert.equal(e.shirtGuideDialogContext.textContent, "");
    assert.equal(e.manageShirtGuideBtn.hidden, true);

    for (const role of ["ledare", "admin"]) {
        app.setAuth(true, "kar-1", role);
        await guide.reload();
        await e.showKarShirtGuideBtn.handlers.click();
        assert.equal(e.manageShirtGuideBtn.hidden, role !== "admin");
    }
    app.setRow(null);
    await guide.reload();
    await e.showKarShirtGuideBtn.handlers.click();
    assert.equal(e.shirtGuideDialogImage.hidden, false);
    assert.equal(e.shirtGuideDialogImage.src, "images/Scouterna_Standard.png");
    assert.match(e.shirtGuideDialogImage.alt, /Scouternas/);
    assert.equal(e.shirtGuideDialogDescription.textContent, "");
    assert.match(e.shirtGuideDialogContext.textContent, /inte lagt till en egen bild eller beskrivning/);
    assert.equal(e.manageShirtGuideBtn.hidden, false);

    for (const role of ["gast", "ledare"]) {
        app.setAuth(true, "kar-1", role);
        await guide.reload();
        await e.showKarShirtGuideBtn.handlers.click();
        assert.equal(e.shirtGuideDialogImage.src, "images/Scouterna_Standard.png");
        assert.equal(e.manageShirtGuideBtn.hidden, true);
    }

    for (const [signedIn, karId] of [[false, null], [true, null]]) {
        app.setAuth(signedIn, karId, "gast");
        await guide.reload();
        await e.showKarShirtGuideBtn.handlers.click();
        assert.equal(e.showKarShirtGuideBtn.hidden, false);
        assert.equal(e.shirtGuideDialog.open, true);
        assert.equal(e.shirtGuideDialogImage.hidden, false);
        assert.equal(e.shirtGuideDialogImage.src, "images/Scouterna_Standard.png");
        assert.equal(e.manageShirtGuideBtn.hidden, true);
        assert.match(e.shirtGuideDialogContext.textContent, /Scouternas standardguide/);
    }
    assert.deepEqual(app.alerts, []);
});

test("admin can save just the text or replace the picture, and other roles cannot edit", async () => {
    const app = harness();
    const { elements: e, guide } = app;
    app.setAuth(true, "kar-1", "admin");
    await guide.reload();
    await e.showKarShirtGuideBtn.handlers.click();
    await e.manageShirtGuideBtn.handlers.click();
    assert.equal(e.shirtGuideDescription.value, "Kårens text");
    e.shirtGuideDescription.value = "Ny text";
    await e.shirtGuideForm.handlers.submit({ preventDefault() {} });
    assert.equal(app.writes[0].description, "Ny text");
    assert.equal(app.writes[0].image_path, "kar-1/guide.png");
    assert.equal(app.uploads.length, 0);
    assert.equal(e.shirtGuideDialogDescription.textContent, "Ny text");
    assert.equal(e.manageShirtGuideDialog.open, false);

    await e.manageShirtGuideBtn.handlers.click();
    e.shirtGuideDescription.value = "";
    e.shirtGuideFile.files = [{ type: "image/png", size: 10 }];
    await e.shirtGuideForm.handlers.submit({ preventDefault() {} });
    assert.equal(app.writes[1].description, "");
    assert.equal(app.writes[1].image_path, "kar-1/new-image.png");
    assert.equal(e.shirtGuideDialogDescription.textContent, "");
    assert.equal(e.manageShirtGuideDialog.open, false);

    await e.manageShirtGuideBtn.handlers.click();
    app.setAuth(true, "kar-1", "ledare");
    await guide.reload();
    assert.equal(e.manageShirtGuideDialog.open, false);
    await e.shirtGuideForm.handlers.submit({ preventDefault() {} });
    assert.equal(app.writes.length, 2);
    assert.match(e.shirtGuideManageStatus.textContent, /Endast kårens administratör/);
});

test("load errors are reported rather than silently showing the fallback", async () => {
    const app = harness();
    app.setReadError({ message: "offline" });
    await app.guide.reload();
    await app.elements.showKarShirtGuideBtn.handlers.click();
    assert.match(app.alerts[0], /offline/);
    assert.equal(app.elements.shirtGuideDialog.open, false);
});

test("admin can add the first guide and removing it returns to Scouternas recommendation", async () => {
    const app = harness();
    const { elements: e } = app;
    app.setAuth(true, "kar-1", "admin");
    app.setRow(null);
    await app.guide.reload();
    await e.showKarShirtGuideBtn.handlers.click();
    await e.manageShirtGuideBtn.handlers.click();
    e.shirtGuideDescription.value = "Egen rekommendation";
    await e.shirtGuideForm.handlers.submit({ preventDefault() {} });
    assert.match(e.shirtGuideManageStatus.textContent, /Välj en bild/);
    assert.equal(app.writes.length, 0);
    assert.equal(e.manageShirtGuideDialog.open, true);

    e.shirtGuideFile.files = [{ type: "image/png", size: 10 }];
    await e.shirtGuideForm.handlers.submit({ preventDefault() {} });
    assert.equal(app.writes[0].description, "Egen rekommendation");
    assert.equal(e.shirtGuideDialogImage.hidden, false);
    assert.equal(e.manageShirtGuideDialog.open, false);
    await e.manageShirtGuideBtn.handlers.click();
    await e.removeShirtGuideBtn.handlers.click({ currentTarget: e.removeShirtGuideBtn });
    assert.equal(e.shirtGuideDialogImage.hidden, false);
    assert.equal(e.shirtGuideDialogImage.src, "images/Scouterna_Standard.png");
    assert.equal(e.shirtGuideDialogDescription.textContent, "");
});
