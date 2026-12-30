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
        rows: 1, knownKg: 8, missingRows: 0, invalidRows: 0,
        items: [{ item: { name: "Tält", quantity: 2, unit_weight: 4, trailer_id: "", packed: false }, knownKg: 8 }]
    });
    assert.deepEqual(JSON.parse(JSON.stringify(result.trailers[0].items.map(({ item }) => item.name))), ["Kastrull", "Vatten"]);
});

test("packplan splits a material row by allocated quantities and leaves the remainder unassigned", () => {
    const result = summarize([
        {
            id: "stove", name: "Stormkök", quantity: 5, unit_weight: 2,
            trailer_allocations: [
                { trailer_id: "trailer-a", quantity: 2 },
                { trailer_id: "trailer-b", quantity: 1 }
            ]
        }
    ], [
        { id: "trailer-a", name: "Lilla släpet" },
        { id: "trailer-b", name: "Stora släpet" }
    ]);

    assert.deepEqual(JSON.parse(JSON.stringify(result.trailers.map(load => [load.trailer.name, load.knownKg, load.items[0].item.quantity]))), [
        ["Lilla släpet", 4, 2],
        ["Stora släpet", 2, 1]
    ]);
    assert.deepEqual(JSON.parse(JSON.stringify(result.unassigned.items.map(({ item, knownKg }) => [item.quantity, knownKg]))), [[2, 4]]);
    assert.equal(result.unassigned.knownKg + result.trailers.reduce((total, load) => total + load.knownKg, 0), 10);
});

test("packplan does not over-allocate a row with an invalid trailer split", () => {
    const result = summarize([{
        name: "Stormkök", quantity: 2, unit_weight: 3,
        trailer_allocations: [
            { trailer_id: "trailer-a", quantity: 2 },
            { trailer_id: "trailer-b", quantity: 1 }
        ]
    }], [{ id: "trailer-a" }, { id: "trailer-b" }]);

    assert.equal(result.trailers.length, 0);
    assert.equal(result.unassigned.invalidRows, 1);
    assert.equal(result.unassigned.items[0].item.quantity, 2);
    assert.equal(result.unassigned.knownKg, 6);
});

test("packplan can place an item with unknown quantity as a whole but never split it", () => {
    const assigned = summarize([{
        name: "Vatten", quantity: null, unit_weight: 1,
        trailer_allocations: [{ trailer_id: "trailer-a", quantity: null }]
    }], [{ id: "trailer-a" }]);
    assert.equal(assigned.trailers[0].missingRows, 1);
    assert.equal(assigned.unassigned.rows, 0);

    const split = summarize([{
        name: "Vatten", quantity: null, unit_weight: 1,
        trailer_allocations: [
            { trailer_id: "trailer-a", quantity: null },
            { trailer_id: "trailer-b", quantity: null }
        ]
    }], [{ id: "trailer-a" }, { id: "trailer-b" }]);
    assert.equal(split.trailers.length, 0);
    assert.equal(split.unassigned.invalidRows, 1);
});
