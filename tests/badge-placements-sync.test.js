const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "js", "badge-placements-sync.js"), "utf8");

test("badge placements are shared per kår and writable only by leaders", async () => {
    const records = new Map([["badge-1", "Vänster ärm"]]);
    const calls = [];
    let role = "leader";

    function createQuery(table) {
        let operation = "select";
        const filters = {};
        let values = null;
        const query = {
            select() {
                operation = "select";
                return this;
            },
            upsert(rows) {
                operation = "upsert";
                values = rows;
                return this;
            },
            delete() {
                operation = "delete";
                return this;
            },
            eq(column, value) {
                filters[column] = value;
                return this;
            },
            then(resolve, reject) {
                const result = Promise.resolve().then(() => {
                    calls.push({ table, operation, filters: { ...filters }, values });
                    if (operation === "select") {
                        return {
                            data: [...records.entries()].map(([badge_id, placement]) => ({ badge_id, placement })),
                            error: null
                        };
                    }
                    if (operation === "upsert") {
                        records.set(values.badge_id, values.placement);
                    } else if (operation === "delete") {
                        records.delete(filters.badge_id);
                    }
                    return { error: null };
                });
                return result.then(resolve, reject);
            }
        };
        return query;
    }

    const client = { from: table => createQuery(table) };
    const context = vm.createContext({
        console: { error() {} },
        window: {
            GTScoutAuth: {
                getClient: () => client,
                getState: () => ({ karId: "kar-1" }),
                getUser: () => ({ id: "user-1" }),
                isSignedIn: () => true,
                isLeader: () => role === "leader" || role === "admin",
                onChange() {}
            },
            GTScoutSyncRetry: { withRetry: operation => operation() }
        }
    });

    vm.runInContext(source, context);
    const api = context.window.GTScoutBadgePlacements;
    await api.reload();
    assert.equal(api.getPlacement("badge-1"), "Vänster ärm");

    await api.savePlacement("badge-2", "Höger bröstficka");
    assert.equal(records.get("badge-2"), "Höger bröstficka");
    assert.equal(calls[calls.length - 1].table, "badge_placements");
    assert.equal(calls[calls.length - 1].operation, "upsert");

    await api.savePlacement("badge-2", "");
    assert.equal(records.has("badge-2"), false);
    assert.equal(calls[calls.length - 1].operation, "delete");

    role = "scout";
    await assert.rejects(api.savePlacement("badge-1", "Höger ärm"), /Endast ledare och administratörer/);
});
