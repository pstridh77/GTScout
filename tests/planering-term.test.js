const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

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

test("year and term precede the name in the planning dialog", () => {
    const html = fs.readFileSync(path.join(__dirname, "..", "planering.html"), "utf8");
    const modal = html.slice(html.indexOf('id="groupModal"'), html.indexOf('id="groupLevel"'));
    assert.ok(modal.indexOf('id="groupYear"') >= 0);
    assert.ok(modal.indexOf('id="groupYear"') < modal.indexOf('id="groupTerm"'));
    assert.ok(modal.indexOf('id="groupTerm"') < modal.indexOf('id="groupName"'));
});

test("new planning name follows year and term without overwriting a custom or existing name", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "planering.js"), "utf8");
    const helperStart = source.indexOf("function normalizePlanningTerm(");
    const helperEnd = source.indexOf("\nfunction stripPlanningYearPrefix(", helperStart);
    const bindStart = source.indexOf("function updateNewGroupName()");
    const bindEnd = source.indexOf('\ndocument.getElementById("closeGroupModal")', bindStart);
    assert.ok(helperStart >= 0 && helperEnd > helperStart && bindStart >= 0 && bindEnd > bindStart);
    const elements = new Map();
    const byId = id => {
        if (!elements.has(id)) elements.set(id, {
            value: "", dataset: {}, listeners: {}, classList: { toggle() {}, remove() {} },
            addEventListener(type, callback) { (this.listeners[type] ||= []).push(callback); },
            dispatch(type) { (this.listeners[type] || []).forEach(callback => callback({ target: this })); },
            focus() { this.focused = true; }
        });
        return elements.get(id);
    };
    const modal = { dataset: {}, classList: { remove() {} } };
    const context = vm.createContext({
        document: { getElementById: byId }, groupModal: modal, window: {},
        canEditPlannings: () => true,
        loadKarPlanningTemplate() {},
        updateGroupTemplateView() {},
        populateGroupTemplatePlans() {},
        resetGroupModalState() { modal.dataset.editingGroupId = ""; }
    });
    vm.runInContext(source.slice(helperStart, helperEnd) + "\n" + source.slice(bindStart, bindEnd), context);
    const name = byId("groupName");
    const year = byId("groupYear");
    const term = byId("groupTerm");
    byId("addGroupBtn").dispatch("click");
    assert.equal(name.value, `${new Date().getFullYear()} HT`);
    assert.equal(year.focused, true);

    year.value = "2027";
    year.dispatch("input");
    assert.equal(name.value, "2027 HT");
    term.value = "VT";
    term.dispatch("change");
    assert.equal(name.value, "2027 VT");
    term.value = "Övrig";
    term.dispatch("change");
    assert.equal(name.value, "2027 Övrig");

    name.value = "Egen planering";
    year.value = "2028";
    year.dispatch("change");
    assert.equal(name.value, "Egen planering");

    modal.dataset.editingGroupId = "existing";
    name.value = "Befintligt namn";
    term.value = "HT";
    term.dispatch("change");
    assert.equal(name.value, "Befintligt namn");

    byId("addGroupBtn").dispatch("click");
    assert.equal(name.value, `${new Date().getFullYear()} HT`);
});
