const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "js", "shirt-guide-sync.js"), "utf8");

test("shirt guide is shared per kår and management is admin-only", async () => {
    let currentKarId = "kar-1";
    let role = "admin";
    const manageButton = { classList: { toggle() {} } };
    const client = {
        from(table) {
            assert.equal(table, "kar_shirt_guides");
            const query = {
                select() { return this; },
                eq(column, value) {
                    assert.equal(column, "kar_id");
                    assert.equal(value, currentKarId);
                    return this;
                },
                then(resolve, reject) {
                    const data = currentKarId === "kar-1"
                        ? [{ image_path: "kar-1/guide.png", updated_at: "2026-01-01T00:00:00Z" }]
                        : [];
                    return Promise.resolve({ data, error: null }).then(resolve, reject);
                }
            };
            return query;
        }
    };
    const context = vm.createContext({
        console: { error() {} },
        document: { getElementById: id => id === "manageShirtGuideBtn" ? manageButton : null },
        window: {
            GTScoutAuth: {
                getClient: () => client,
                getState: () => ({ karId: currentKarId }),
                getUser: () => ({ id: "user-1" }),
                isSignedIn: () => true,
                isAdmin: () => role === "admin",
                onChange() {}
            }
        }
    });

    vm.runInContext(source, context);
    const guide = context.window.GTScoutShirtGuide;
    await guide.reload();
    assert.equal(guide.hasGuide(), true);
    assert.equal(guide.canManage(), true);

    role = "leader";
    assert.equal(guide.canManage(), false);
    currentKarId = "kar-2";
    await guide.reload();
    assert.equal(guide.hasGuide(), false);
});

test("the placement button is available to signed-in kår members and opens the shared guide", async () => {
    let currentKarId = "kar-1";
    let signedIn = true;
    let role = "gast";
    let hasImage = true;
    const alerts = [];
    const button = {
        hidden: true, disabled: false, handlers: {},
        classList: { toggle(name, value) { assert.equal(name, "hidden"); button.hidden = value; } },
        addEventListener(name, handler) { this.handlers[name] = handler; }
    };
    const dialog = {
        open: false, addEventListener() {},
        showModal() { this.open = true; }
    };
    const image = {};
    const status = {};
    const elements = {
        showKarShirtGuideBtn: button,
        shirtGuideDialog: dialog,
        shirtGuideDialogImage: image,
        shirtGuideDialogStatus: status
    };
    const client = {
        from() {
            return { select: () => ({ eq: async () => ({
                data: hasImage ? [{ image_path: `${currentKarId}/guide.png` }] : [], error: null
            }) }) };
        },
        storage: { from: () => ({
            createSignedUrl: async path => ({ data: { signedUrl: `https://example.invalid/${path}` }, error: null })
        }) }
    };
    const window = {
        alert: message => alerts.push(message),
        GTScoutAuth: {
            getClient: () => client,
            getState: () => ({ karId: currentKarId }),
            getUser: () => signedIn ? { id: "user-1" } : null,
            isSignedIn: () => signedIn,
            isAdmin: () => role === "admin",
            onChange() {}
        }
    };
    const context = vm.createContext({ window, document: { getElementById: id => elements[id] || null }, console });
    vm.runInContext(source, context);
    const guide = window.GTScoutShirtGuide;
    guide.init();
    await guide.reload();

    assert.equal(button.hidden, false);
    await button.handlers.click();
    assert.equal(dialog.open, true);
    assert.equal(image.src, "https://example.invalid/kar-1/guide.png");
    assert.equal(button.disabled, false);

    role = "ledare";
    await guide.reload();
    assert.equal(button.hidden, false);
    role = "admin";
    await guide.reload();
    assert.equal(button.hidden, false);

    hasImage = false;
    await guide.reload();
    assert.equal(button.hidden, false);
    await button.handlers.click();
    assert.match(alerts.pop(), /inte lagt till någon skjortbild/);

    signedIn = false;
    await guide.reload();
    assert.equal(button.hidden, true);
    signedIn = true;
    currentKarId = null;
    await guide.reload();
    assert.equal(button.hidden, true);
});
