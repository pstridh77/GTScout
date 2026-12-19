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
