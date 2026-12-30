const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const read = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const context = vm.createContext({ window: {} });
vm.runInContext(read("js/materialmallar-model.js"), context);
const model = context.window.GTScoutMaterialmallarModel;

test("mallar retain groups and package descriptions and calculate known weight", () => {
    const result = model.normalize(" Kök ", [
        { group: " Grönt skåp ", name: " Låda 1 ", description: " Bestick ", components: "Häll\nBrännare\n Ben ", quantity: "1", weight: "4,6" },
        { group: "Kök", name: "Kastrull", quantity: "3", weight: "1,2" },
        { name: "Diskmedel", quantity: "1", weight: "" }
    ]);
    assert.equal(result.title, "Kök");
    assert.equal(result.items[0].group, "Grönt skåp");
    assert.equal(result.items[0].description, "Bestick");
    assert.deepEqual(JSON.parse(JSON.stringify(result.items[0].components)), ["Häll", "Brännare", "Ben"]);
    assert.deepEqual(JSON.parse(JSON.stringify(result.items[1].components)), []);
    assert.equal(result.items[2].weight, null);
    assert.equal(model.totals(result.items).known, 8.2);
    assert.equal(model.totals(result.items).missing, 1);
    assert.equal(model.totals(model.normalize("Test", [{ name: "Tält", quantity: "3", weight: "1,001" }]).items).known, 3.003);
});

test("mallar reject invalid quantities and weights instead of silently treating them as zero", () => {
    for (const quantity of ["", "0", "-1", "1,5", "10001"]) {
        assert.throws(() => model.normalize("Test", [{ name: "Rep", quantity, weight: "" }]), /antal/);
    }
    for (const weight of ["-1", "1,2345", "1kg", "Infinity", "10001"]) {
        assert.throws(() => model.normalize("Test", [{ name: "Rep", quantity: "1", weight }]), /vikt/);
    }
    assert.equal(model.normalize("Test", [{ name: "Rep", quantity: "1", weight: "0" }]).items[0].weight, 0);
    assert.throws(() => model.normalize("Test", []), /materialrader/);
    assert.throws(() => model.normalize("Test", [{ name: "Kit", quantity: 1, weight: "", components: ["x".repeat(121)] }]), /innehållsdelar/);
});

test("mallar are kår-scoped and use version checks for updates and deletes", () => {
    const sql = read("db/materialmallar.sql");
    assert.match(sql, /enable row level security/i);
    assert.match(sql, /current_user_is_leader\(\)/);
    assert.match(sql, /kar_id = public\.current_user_kar_id\(\)/);
    assert.match(sql, /new\.version := old\.version \+ 1/);
    assert.match(sql, /materialmallar_prevent_kit_downgrade/);
    assert.match(sql, /old_entry\.item->>'kit_format'/);
    const source = read("js/materialmallar.js");
    assert.match(source, /\.eq\("version", editing\.version\)/);
    assert.match(source, /\.eq\("version", template\.version\)/);
    const arrangementSql = read("db/arrangemang.sql");
    assert.match(arrangementSql, /old\.data #> '\{equipment,material_format\}' = '1'::jsonb/);
    assert.match(arrangementSql, /old\.data #> '\{equipment,material_format\}' = '2'::jsonb/);
    assert.match(arrangementSql, /old\.data #> '\{equipment,material_format\}' = '3'::jsonb/);
    assert.match(arrangementSql, /old\.data #> '\{equipment,material_format\}' = '4'::jsonb/);
    assert.match(arrangementSql, /new\.data #> '\{equipment,material_format\}' is distinct from '2'::jsonb/);
    assert.match(arrangementSql, /new\.data #> '\{equipment,material_format\}' is distinct from '3'::jsonb/);
    assert.match(arrangementSql, /new\.data #> '\{equipment,material_format\}' is distinct from '4'::jsonb/);
});
