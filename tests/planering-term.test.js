const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

test("new planning term field offers VT, HT and Övrig", () => {
    const html = fs.readFileSync(path.join(__dirname, "..", "planering.html"), "utf8");

    assert.doesNotMatch(html, /id="groupTerm"\s+type=/);
    assert.match(html, /<select id="groupTerm">[\s\S]*?<option value="VT">VT<\/option>[\s\S]*?<option value="HT">HT<\/option>[\s\S]*?<option value="Övrig">Övrig<\/option>[\s\S]*?<\/select>/);
});

test("planning term values are normalized to the three dropdown choices", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "planering.js"), "utf8");

    assert.match(source, /normalizePlanningTerm\(value\)[\s\S]*?if \(\/\^vt\$\/i\.test\(normalized\)\) return "VT"/);
    assert.match(source, /if \(\/\^ht\$\/i\.test\(normalized\)\) return "HT"/);
    assert.match(source, /if \(\/\^övrig\$\/i\.test\(normalized\)\) return "Övrig"/);
    assert.match(source, /return "Övrig";/);
});
