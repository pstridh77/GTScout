const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "js", "planering.js"), "utf8");
const section = (start, end) => {
    const from = source.indexOf(start);
    const to = source.indexOf(end, from);
    assert.ok(from >= 0 && to > from);
    return source.slice(from, to);
};

function setup() {
    const elements = new Map();
    const byId = id => {
        if (!elements.has(id)) {
            const classes = new Set();
            elements.set(id, {
                value: "", dataset: {}, textContent: "", listeners: {},
                classList: {
                    add: name => classes.add(name),
                    remove: name => classes.delete(name),
                    contains: name => classes.has(name),
                    toggle(name, force) { if (force) classes.add(name); else classes.delete(name); }
                },
                addEventListener(type, callback) { this.listeners[type] = callback; },
                focus() {}
            });
        }
        return elements.get(id);
    };
    const values = {
        groupSource: "template", groupLevel: "Spårare",
        groupTemplateScope: "single", groupTemplatePlan: "0", groupTemplateYear: "1",
        groupYear: "2026", groupTerm: "HT", groupName: "Eget namn",
        groupNote: "Egen anteckning", groupVisibility: "private"
    };
    Object.entries(values).forEach(([id, value]) => { byId(id).value = value; });
    const groupModal = { dataset: {}, classList: byId("modal").classList };
    const groups = [];
    const plans = [
        { name: "Läsår 1 HT", note: "Mallanteckning", badges: ["b", "b"], activities: ["a"] },
        { name: "Läsår 1 VT", badges: [], activities: [] },
        { name: "Läsår 2 HT", badges: [], activities: [] }
    ];
    let saves = 0;
    const context = vm.createContext({
        document: { getElementById: byId }, groupModal, groups,
        defaultPlanningTemplates: [{ name: "Mall", plannings: [{ level: "Spårare", plans }] }],
        defaultPlanningLoadStatus: "ready",
        planningKarTemplateName: "Mall", planningKarTemplateStatus: "ready",
        planningKarTemplateError: "", planningKarTemplateContext: "test",
        getPlanningTemplateContext: () => "test",
        allMarken: [{ id: "b", namn: "Märke" }],
        allAktiviteter: [{ id: "a", namn: "Aktivitet" }],
        window: { GTScoutAuth: { getUser: () => ({ id: "user" }), getProfile: () => ({ full_name: "Ledare" }) } },
        crypto: { randomUUID: () => `id-${groups.length}` },
        canEditPlannings: () => true,
        canEditGroup: () => true,
        canChangeGroupVisibility: () => true,
        getPlanningUpdaterName: () => "Ledare",
        saveGroups: () => { saves++; },
        renderPlanning() {},
        resetGroupModalState() { groupModal.dataset.editingGroupId = ""; }
    });
    vm.runInContext([
        section("function normalizePlanningTerm(", "\nfunction stripPlanningYearPrefix("),
        section("function getDefaultPlanningYear(", "\nconst groupModal ="),
        section("function addPlanningGroups(", "\nfunction copyGroup("),
        section("function getGroupTemplate(", "\nfunction updateNewGroupName("),
        section('document.getElementById("saveGroupBtn").addEventListener', '\ndocument.getElementById("groupName").addEventListener("keydown"')
    ].join("\n"), context);
    return { byId, context, groups, plans, groupModal, saves: () => saves };
}

test("empty creation uses chosen visibility without a template", () => {
    const { byId, groups, saves } = setup();
    byId("groupSource").value = "empty";
    byId("saveGroupBtn").listeners.click();
    assert.equal(saves(), 1);
    assert.equal(groups[0].name, "Eget namn");
    assert.equal(groups[0].visibility, "private");
    assert.deepEqual(Array.from(groups[0].badges), []);
    assert.equal(groups[0].standard_planning_source, undefined);
});

test("single template uses the chosen name and calendar term, and copies contents", () => {
    const { byId, context, groups, plans } = setup();
    byId("groupYear").value = "2029";
    byId("groupTerm").value = "VT";
    vm.runInContext("updateGroupTemplateView()", context);
    assert.match(byId("groupTemplatePreview").textContent, /Eget namn – Läsår 1 HT/);
    assert.match(byId("groupTemplatePreview").textContent, /Märken: Märke/);
    assert.match(byId("groupTemplatePreview").textContent, /Aktiviteter: Aktivitet/);
    byId("saveGroupBtn").listeners.click();
    assert.equal(groups[0].year, 2029);
    assert.equal(groups[0].term, "VT");
    assert.equal(groups[0].note, "Mallanteckning\n\nEgen anteckning");
    assert.deepEqual(Array.from(groups[0].badges), ["b"]);
    assert.deepEqual(Array.from(groups[0].activities), ["a"]);
    assert.deepEqual(Array.from(groups[0].template_badge_ids), ["b"]);
    assert.equal(groups[0].standard_planning_source.planName, "Läsår 1 HT");
    assert.equal(groups[0].standard_planning_source.templateName, "Mall");
    assert.equal(groups[0].visibility, "private");
    assert.equal(plans[0].badges.length, 2);
});

test("batch creates chronological calendar terms with unique names and a matching preview", () => {
    const { byId, context, groups, saves } = setup();
    groups.push({ level: "Spårare", name: "2026 HT" });
    byId("groupTemplateScope").value = "all";
    vm.runInContext("updateGroupTemplateView()", context);
    assert.equal(byId("groupNameField").classList.contains("hidden"), true);
    assert.match(byId("groupTemplatePreview").textContent, /2026 HT \(2\) – Läsår 1 HT/);
    assert.match(byId("groupTemplatePreview").textContent, /2027 VT – Läsår 1 VT/);
    byId("saveGroupBtn").listeners.click();
    assert.equal(saves(), 1);
    assert.deepEqual(groups.slice(1).map(group => [group.name, group.year, group.term]), [
        ["2026 HT (2)", 2026, "HT"], ["2027 VT", 2027, "VT"], ["2027 HT", 2027, "HT"]
    ]);
});

test("one template year uses the first matching term on or after the selected start", () => {
    const { byId, groups } = setup();
    byId("groupTemplateScope").value = "year";
    byId("groupTerm").value = "VT";
    byId("saveGroupBtn").listeners.click();
    assert.deepEqual(groups.map(group => [group.name, group.standard_planning_source.planName]), [
        ["2026 HT", "Läsår 1 HT"], ["2027 VT", "Läsår 1 VT"]
    ]);
});

test("invalid or still-loading template selections do not save", () => {
    const { byId, context, groups, plans, saves, groupModal } = setup();
    vm.runInContext('defaultPlanningLoadStatus = "loading"', context);
    byId("saveGroupBtn").listeners.click();
    assert.match(byId("groupCreationError").textContent, /hämtas fortfarande/);
    vm.runInContext('defaultPlanningLoadStatus = "ready"', context);
    byId("groupTemplateScope").value = "all";
    byId("groupYear").value = "2100";
    byId("saveGroupBtn").listeners.click();
    assert.match(byId("groupCreationError").textContent, /efter år 2100/);
    byId("groupYear").value = "2026";
    byId("groupTerm").value = "Övrig";
    byId("saveGroupBtn").listeners.click();
    assert.match(byId("groupCreationError").textContent, /VT eller HT/);
    byId("groupTerm").value = "HT";
    plans[1].name = "Okänd termin";
    byId("saveGroupBtn").listeners.click();
    assert.match(byId("groupCreationError").textContent, /mallterminer/);
    assert.equal(groups.length, 0);
    assert.equal(saves(), 0);
    assert.equal(groupModal.classList.contains("hidden"), false);
});

test("the configured troop template is used and a missing template blocks saving", () => {
    const { byId, context, groups } = setup();
    vm.runInContext('defaultPlanningTemplates.unshift({ name: "Annan", plannings: [] })', context);
    byId("saveGroupBtn").listeners.click();
    assert.equal(groups[0].standard_planning_source.templateName, "Mall");
    vm.runInContext('planningKarTemplateName = "Borttagen"', context);
    byId("saveGroupBtn").listeners.click();
    assert.equal(groups.length, 1);
    assert.match(byId("groupCreationError").textContent, /Borttagen.*administratör/);
});

test("a troop settings error blocks template creation but not empty creation", () => {
    const { byId, context, groups } = setup();
    vm.runInContext('planningKarTemplateStatus = "error"; planningKarTemplateError = "Inställningen kunde inte hämtas."', context);
    byId("saveGroupBtn").listeners.click();
    assert.match(byId("groupCreationError").textContent, /kunde inte hämtas/);
    assert.equal(groups.length, 0);
    byId("groupSource").value = "empty";
    byId("saveGroupBtn").listeners.click();
    assert.equal(groups.length, 1);
});

test("editing a planning preserves its content even if the template fields have stale values", () => {
    const { byId, groups, groupModal } = setup();
    groups.push({ id: "existing", badges: ["old"], activities: ["activity"], standard_planning_source: { planName: "Original" } });
    groupModal.dataset.editingGroupId = "existing";
    byId("groupTemplateScope").value = "all";
    byId("saveGroupBtn").listeners.click();
    assert.equal(groups.length, 1);
    assert.equal(groups[0].name, "Eget namn");
    assert.deepEqual(groups[0].badges, ["old"]);
    assert.deepEqual(groups[0].activities, ["activity"]);
    assert.equal(groups[0].standard_planning_source.planName, "Original");
});
