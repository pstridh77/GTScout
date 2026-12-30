const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const context = vm.createContext({ window: {} });
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "slap-packplan.js"), "utf8"), context);
const { summarize } = context.window.GTScoutTrailerPackplan;

test("packplan sums only known quantities and flags unknown and unassigned material", () => {
    const result = summarize([
        { name: "Kastrull", quantity: 3, unit_weight: 1.2, trailer_id: "trailer-a" },
        { name: "Vatten", quantity: 1, unit_weight: null, trailer_id: "trailer-a" },
        { name: "Tält", quantity: 2, unit_weight: 4, trailer_id: "" },
        { name: "Låda", quantity: null, unit_weight: 5, trailer_id: "removed-trailer" }
    ], [{ id: "trailer-a", name: "Lilla släpet", payload_kg: 3 }]);

    assert.equal(result.trailers.length, 2);
    assert.equal(result.trailers[0].knownKg, 3.6);
    assert.equal(result.trailers[0].missingRows, 1);
    assert.equal(result.trailers[0].trailer.name, "Lilla släpet");
    assert.equal(result.trailers[1].trailer, null);
    assert.equal(result.trailers[1].missingRows, 1);
    assert.deepEqual(JSON.parse(JSON.stringify(result.unassigned)), {
        rows: 1, knownKg: 8, missingRows: 0,
        items: [{ item: { name: "Tält", quantity: 2, unit_weight: 4, trailer_id: "" }, knownKg: 8 }]
    });
    assert.deepEqual(JSON.parse(JSON.stringify(result.trailers[0].items.map(({ item }) => item.name))), ["Kastrull", "Vatten"]);
});
