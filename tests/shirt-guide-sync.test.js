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
        "printShirtGuideBtn", "shirtGuideBadgeControls", "shirtGuideShowBadgeExamples", "shirtGuideBadgeTargetGroup", "shirtGuideBadgeExamples",
        "shirtGuideFile", "shirtGuideDescription", "shirtGuidePreview", "shirtGuideForm", "shirtGuideManageStatus",
        "saveShirtGuideBtn", "removeShirtGuideBtn", "closeShirtGuideDialog", "closeManageShirtGuideDialog"
    ]) {
        const element = {
            handlers: {}, hidden: false, disabled: false, open: false,
            value: id === "shirtGuideBadgeTargetGroup" ? "Spårare" : "",
            checked: id === "shirtGuideShowBadgeExamples", files: [], textContent: "",
            addEventListener(name, handler) { this.handlers[name] = handler; },
            showModal() { this.open = true; },
            close() { this.open = false; },
            removeAttribute(name) { delete this[name]; },
            focus() { document.activeElement = this; }
        };
        const classNames = new Set(["shirtGuideBadgeControls", "shirtGuideBadgeExamples"].includes(id) ? ["hidden"] : []);
        element.classList = {
            toggle(name, value) {
                if (value) classNames.add(name);
                else classNames.delete(name);
                if (name === "hidden") element.hidden = value;
            },
            add(name) { classNames.add(name); if (name === "hidden") element.hidden = true; },
            remove(name) { classNames.delete(name); if (name === "hidden") element.hidden = false; },
            contains(name) { return classNames.has(name); }
        };
        elements[id] = element;
    }
    const createdNodes = [];
    const documentHandlers = {};
    const printImage = {
        complete: true, naturalWidth: 10, handlers: {},
        addEventListener(name, handler) { this.handlers[name] = handler; }
    };
    const printImageStatus = { textContent: "" };
    const previewCloseButton = {
        handlers: {},
        addEventListener(name, handler) { this.handlers[name] = handler; },
        focus() { document.activeElement = this; }
    };
    const previewPrintButton = {
        handlers: {}, disabled: true,
        addEventListener(name, handler) { this.handlers[name] = handler; }
    };
    const previewExamplesToggle = {
        handlers: {}, checked: false,
        addEventListener(name, handler) { this.handlers[name] = handler; }
    };
    const preview = {
        id: "", className: "", attributes: {}, children: [], removed: false, open: false, handlers: {}, _innerHTML: "",
        set innerHTML(markup) {
            this._innerHTML = markup;
            previewExamplesToggle.checked = /data-include-badge-examples checked/.test(markup);
        },
        get innerHTML() { return this._innerHTML; },
        setAttribute(name, value) { this.attributes[name] = value; },
        showModal() { this.open = true; },
        close() { this.open = false; },
        addEventListener(name, handler) { this.handlers[name] = handler; },
        querySelector(selector) {
            if (selector === "[data-close-print-preview]") return previewCloseButton;
            if (selector === "[data-print-preview]") return previewPrintButton;
            if (selector === "[data-include-badge-examples]") return previewExamplesToggle;
            return null;
        },
        querySelectorAll() { return [previewCloseButton, previewPrintButton]; },
        append(node) { this.children.push(node); },
        remove() { this.removed = true; }
    };
    const frameDocument = {
        documentElement: { clientWidth: 800, style: { setProperty() {} } },
        querySelector(selector) {
            if (selector === ".guide-image") return printImage;
            if (selector === "[data-image-status]") return printImageStatus;
            return null;
        },
        querySelectorAll(selector) {
            return selector === ".badge-example-image" && frame.srcdoc.includes("badge-example-image") ? [badgePrintImage] : [];
        },
        addEventListener() {}
    };
    const badgePrintImage = {
        complete: true, naturalWidth: 10, handlers: {},
        addEventListener(name, handler) { this.handlers[name] = handler; }
    };
    const frame = {
        handlers: {}, contentDocument: frameDocument,
        contentWindow: { focus() {}, print() { frame.printCalled = true; } },
        addEventListener(name, handler) { this.handlers[name] = handler; }
    };
    const bodyClasses = new Set();
    const document = {
        activeElement: null,
        getElementById: id => elements[id] || null,
        createElement(tagName) {
            const node = tagName === "iframe" ? frame : preview;
            node.tagName = tagName;
            createdNodes.push(node);
            return node;
        },
        body: {
            classList: {
                add(name) { bodyClasses.add(name); },
                remove(name) { bodyClasses.delete(name); }
            },
            append(node) { node.appended = true; }
        },
        addEventListener(name, handler) { documentHandlers[name] = handler; },
        removeEventListener(name) { delete documentHandlers[name]; }
    };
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
    let badgeExamples = [];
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
        window, document,
        ResizeObserver: class { observe() {} disconnect() {} },
        console: { error() {} }, crypto: { randomUUID: () => "new-image" },
        URL: { createObjectURL: () => "blob:test", revokeObjectURL() {} }
    });
    vm.runInContext(source, context);
    window.GTScoutShirtGuide.init({
        getBadgeExamples: () => badgeExamples,
        getBadgeTargetGroups: badge => badge.malgrupp || []
    });
    return {
        elements, alerts, uploads, writes, guide: window.GTScoutShirtGuide, createdNodes, frame, preview, documentHandlers,
        printImage, printImageStatus, badgePrintImage, previewCloseButton, previewPrintButton, previewExamplesToggle, bodyClasses,
        setAuth(nextSignedIn, nextKarId, nextRole) { signedIn = nextSignedIn; karId = nextKarId; role = nextRole; },
        setRow(value) { row = value; },
        setBadgeExamples(value) { badgeExamples = value; },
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
    assert.equal(e.shirtGuideBadgeControls.hidden, true);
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

test("the print preview contains only the escaped guide content and prints after its image loads", async () => {
    const app = harness();
    app.setBadgeExamples([{ Typ: "Intressemärke", namn: "Värme", bild: "images/marken/varme.png" }]);
    const { elements: e } = app;
    app.setRow({ image_path: "kar-1/guide.png", description: "Rad <script>& text", updated_at: "2026-01-01" });
    await app.guide.reload();
    await e.showKarShirtGuideBtn.handlers.click();
    e.shirtGuideShowBadgeExamples.checked = false;
    e.shirtGuideShowBadgeExamples.handlers.change();
    e.shirtGuideDialogImage.complete = true;
    e.shirtGuideDialogImage.naturalWidth = 10;
    e.shirtGuideDialogImage.onload();

    assert.equal(e.printShirtGuideBtn.disabled, false);
    e.printShirtGuideBtn.handlers.click();
    assert.equal(app.bodyClasses.has("shirt-guide-print-preview-open"), true);
    assert.equal(app.preview.tagName, "dialog");
    assert.equal(app.preview.open, true);
    assert.match(app.preview.className, /shirt-guide-print-preview/);
    assert.match(app.frame.srcdoc, /Rad &lt;script&gt;&amp; text/);
    assert.match(app.frame.srcdoc, /images\/icons\/GTorp_250px\.png/);
    assert.match(app.frame.srcdoc, /src="https:\/\/example\.invalid\/kar-1\/guide\.png"/);
    assert.match(app.frame.srcdoc, /@page\{size:A4 portrait/);
    assert.doesNotMatch(app.frame.srcdoc, /<section class="badge-examples"/);
    assert.match(app.preview.innerHTML, /data-include-badge-examples/);

    app.frame.handlers.load();
    assert.equal(app.previewPrintButton.disabled, false);
    app.previewPrintButton.handlers.click();
    assert.equal(app.frame.printCalled, true);
    app.previewCloseButton.handlers.click();
    assert.equal(app.preview.removed, true);
    assert.equal(app.bodyClasses.has("shirt-guide-print-preview-open"), false);
    assert.equal("keydown" in app.documentHandlers, false);
});

test("badge examples are optional, unique per type and included on the same A4 page", async () => {
    const app = harness();
    app.setBadgeExamples([
        { Typ: "Intressemärke", namn: "Värme", bild: "images/marken/varme.png", malgrupp: ["Spårare"], inledning: "Ett **eldmärke** för Spårare." },
        { Typ: "Intressemärke", namn: "Tända", bild: "images/marken/tanda.png", malgrupp: ["Upptäckare"], inledning: "En annan beskrivning." },
        { Typ: "Bevismärke <test>", namn: "Kniv & yxa", bild: "images/marken/kniv.png", malgrupp: ["Spårare"], inledning: "Öva på kniv och yxa." },
        { Typ: "Deltagandemärke", namn: "Familjescout Blå", bild: "images/marken/familjescout_bla.png", malgrupp: ["Familjescouter"], inledning: "Delta i aktiviteter." },
        { Typ: "Förtjänstmärke", namn: "Goda gärningar", bild: "images/marken/goda_garningar.png", malgrupp: ["Utmanare"], inledning: "Hjälp andra." },
        { Typ: "Specialmärke", namn: "Special", bild: "images/marken/specialistmarken.png", malgrupp: ["Rover"], inledning: "Ett specialmärke." },
        { Typ: "Tillhörighetsmärke", namn: "Halland", bild: "images/marken/halland.png", malgrupp: ["Äventyrare"], inledning: "Tillhör ett distrikt." },
        { Typ: "Utbildningsmärke", namn: "Kniv", bild: "images/marken/kniv.png", malgrupp: ["Spårare"], inledning: "En utbildning." },
        { Typ: "Behörighetsmärke", namn: "Säker på nätet", bild: "images/marken/saker_pa_natet.png", malgrupp: ["Spårare"], inledning: "**Var trygg** på nätet." }
    ]);
    await app.guide.reload();
    await app.elements.showKarShirtGuideBtn.handlers.click();
    assert.equal(app.elements.shirtGuideBadgeControls.hidden, false);
    assert.match(app.elements.shirtGuideBadgeTargetGroup.innerHTML, /Spårare/);
    assert.equal(app.elements.shirtGuideBadgeTargetGroup.value, "Spårare");
    const targetGroups = [...app.elements.shirtGuideBadgeTargetGroup.innerHTML.matchAll(/<option value="([^"]*)">([^<]+)<\/option>/g)]
        .map(([, value]) => value);
    assert.deepEqual(targetGroups, ["", "Familjescouter", "Spårare", "Upptäckare", "Äventyrare", "Utmanare", "Rover"]);
    assert.equal(app.elements.shirtGuideShowBadgeExamples.checked, true);
    assert.equal(app.elements.shirtGuideBadgeExamples.hidden, false);
    assert.equal(app.elements.shirtGuideBadgeExamples.classList.contains("hidden"), false);
    assert.equal((app.elements.shirtGuideBadgeExamples.innerHTML.match(/class="badge-example"/g) || []).length, 4);
    assert.match(app.elements.shirtGuideBadgeExamples.innerHTML, /Bevismärke &lt;test&gt;/);
    assert.match(app.elements.shirtGuideBadgeExamples.innerHTML, /Säker på nätet/);
    assert.doesNotMatch(app.elements.shirtGuideBadgeExamples.innerHTML, /Var trygg|Målgrupp:|Exempel på märken i appen/);

    app.elements.shirtGuideBadgeTargetGroup.value = "Upptäckare";
    app.elements.shirtGuideBadgeTargetGroup.handlers.change();
    assert.equal((app.elements.shirtGuideBadgeExamples.innerHTML.match(/class="badge-example"/g) || []).length, 1);
    assert.match(app.elements.shirtGuideBadgeExamples.innerHTML, /Tända/);
    assert.doesNotMatch(app.elements.shirtGuideBadgeExamples.innerHTML, /Värme/);

    app.elements.shirtGuideDialogImage.complete = true;
    app.elements.shirtGuideDialogImage.naturalWidth = 10;
    app.elements.shirtGuideDialogImage.onload();
    app.elements.printShirtGuideBtn.handlers.click();

    assert.match(app.preview.innerHTML, /data-include-badge-examples checked/);
    assert.match(app.frame.srcdoc, /<section class="badge-examples"/);
    assert.equal((app.frame.srcdoc.match(/class="badge-example"/g) || []).length, 1);
    assert.match(app.frame.srcdoc, /Tända/);
    assert.equal(app.elements.shirtGuideShowBadgeExamples.checked, true);
    assert.equal(app.elements.shirtGuideBadgeExamples.hidden, false);
    assert.equal((app.elements.shirtGuideBadgeExamples.innerHTML.match(/class="badge-example"/g) || []).length, 1);
    assert.match(app.frame.srcdoc, /sheet--with-badge-examples/);
    assert.match(app.frame.srcdoc, /Exempel på märkestyper/);
    assert.doesNotMatch(app.frame.srcdoc, /Exempel på märken i appen – inte en placeringsregel/);
    assert.match(app.frame.srcdoc, /\.sheet--with-badge-examples \.guide-image\{max-height:140mm/);
    assert.equal((app.frame.srcdoc.match(/class="badge-example"/g) || []).length, 1);
    assert.match(app.frame.srcdoc, /Tända/);
    assert.doesNotMatch(app.frame.srcdoc, /Värme/);
    assert.match(app.preview.innerHTML, /Ta med exemplen i utskriften/);
    assert.doesNotMatch(app.preview.innerHTML, /data-badge-target-group/);
    assert.doesNotMatch(app.frame.srcdoc, /Målgrupp:|beskrivning/i);
    app.frame.handlers.load();
    assert.equal(app.previewPrintButton.disabled, false);
    app.previewExamplesToggle.checked = false;
    app.previewExamplesToggle.handlers.change();
    assert.equal(app.elements.shirtGuideShowBadgeExamples.checked, false);
    assert.equal(app.elements.shirtGuideBadgeExamples.hidden, true);
    assert.doesNotMatch(app.frame.srcdoc, /<section class="badge-examples"/);
    app.previewExamplesToggle.checked = true;
    app.previewExamplesToggle.handlers.change();
    assert.equal(app.elements.shirtGuideShowBadgeExamples.checked, true);
    assert.equal(app.elements.shirtGuideBadgeExamples.hidden, false);
    assert.equal((app.elements.shirtGuideBadgeExamples.innerHTML.match(/class="badge-example"/g) || []).length, 1);
});

test("the print preview keeps printing disabled and reports a failed image load", async () => {
    const app = harness();
    const { elements: e } = app;
    await app.guide.reload();
    await e.showKarShirtGuideBtn.handlers.click();
    e.shirtGuideDialogImage.complete = true;
    e.shirtGuideDialogImage.naturalWidth = 10;
    e.shirtGuideDialogImage.onload();
    e.printShirtGuideBtn.handlers.click();

    app.printImage.complete = true;
    app.printImage.naturalWidth = 0;
    app.frame.handlers.load();
    assert.equal(app.previewPrintButton.disabled, true);
    assert.match(app.printImageStatus.textContent, /bilder kunde inte laddas/);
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
