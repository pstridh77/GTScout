const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

test("meeting series dialog supports interval and Outlook-style end choices", () => {
    const html = fs.readFileSync(path.join(__dirname, "..", "planering.html"), "utf8");

    assert.match(html, /id="meetingSeriesStartDate"/);
    assert.match(html, /id="meetingSeriesInterval"/);
    assert.match(html, /name="meetingSeriesEndMode" value="count"/);
    assert.match(html, /name="meetingSeriesEndMode" value="date"/);
    assert.doesNotMatch(html, /name="meetingSeriesEndMode" value="never"/);
    assert.match(html, /id="meetingSeriesCount"[^>]*max="30"/);
    assert.match(html, /id="meetingSeriesPreview"/);
});

test("meeting series generation uses 30-meeting limit and ISO week numbers", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "planering.js"), "utf8");

    assert.match(source, /if \(count > 30\)/);
    assert.match(source, /Max 30 möten får genereras åt gången/);
    assert.match(source, /dates\.length < 30/);
});

test("meeting series requires an end choice and still supports count or end date", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "planering.js"), "utf8");
    const start = source.indexOf("function getMeetingSeriesDates(");
    const end = source.indexOf("\nfunction getMeetingSeriesPlan()", start);
    assert.ok(start >= 0 && end > start);
    const getDates = vm.runInNewContext(`(${source.slice(start, end)})`);

    assert.equal(getDates("2026-01-08", "1", "count", "3", "").dates.length, 3);
    assert.equal(getDates("2026-01-08", "1", "date", "", "2026-01-22").dates.length, 3);
    assert.match(getDates("2026-01-08", "1", "never", "", "").error, /Välj hur/);
});

test("end date defaults to the next occurrence without overriding a user selection", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "planering.js"), "utf8");
    const start = source.indexOf("function bindMeetingModalActions()");
    const end = source.indexOf("\nbindMeetingModalActions();", start);
    assert.ok(start >= 0 && end > start);
    const element = () => ({
        value: "", dataset: {}, listeners: {},
        addEventListener(type, callback) { (this.listeners[type] ||= []).push(callback); },
        dispatch(type) { (this.listeners[type] || []).forEach(callback => callback({ target: this })); }
    });
    const elements = new Map();
    const byId = id => {
        if (!elements.has(id)) elements.set(id, element());
        return elements.get(id);
    };
    const modes = [element(), element()];
    modes[0].value = "count";
    modes[1].value = "date";
    let selectedMode = modes[0];
    const context = vm.createContext({
        document: {
            getElementById: byId,
            querySelector: () => selectedMode,
            querySelectorAll: () => modes
        },
        updateMeetingSeriesPreview() {},
        saveMeetingFromModal() {}
    });
    const datesStart = source.indexOf("function getMeetingSeriesDates(");
    const datesEnd = source.indexOf("\nfunction getMeetingSeriesPlan()", datesStart);
    assert.ok(datesStart >= 0 && datesEnd > datesStart);
    vm.runInContext(source.slice(datesStart, datesEnd) + "\n" + source.slice(start, end) + "\nbindMeetingModalActions();", context);

    const startDate = byId("meetingSeriesStartDate");
    const endDate = byId("meetingSeriesEndDate");
    const interval = byId("meetingSeriesInterval");
    startDate.value = "2027-02-10";
    interval.value = "1";
    selectedMode = modes[1];
    selectedMode.dispatch("change");
    assert.equal(endDate.value, "2027-02-17");

    startDate.value = "2027-02-17";
    startDate.dispatch("change");
    assert.equal(endDate.value, "2027-02-24");

    interval.value = "2";
    interval.dispatch("change");
    assert.equal(endDate.value, "2027-03-03");

    startDate.value = "2026-03-25";
    interval.value = "1";
    interval.dispatch("change");
    assert.equal(endDate.value, "2026-04-01");

    endDate.value = "2027-05-01";
    endDate.dispatch("input");
    startDate.value = "2027-02-24";
    startDate.dispatch("change");
    interval.value = "3";
    interval.dispatch("change");
    selectedMode = modes[0];
    selectedMode.dispatch("change");
    selectedMode = modes[1];
    selectedMode.dispatch("change");
    assert.equal(endDate.value, "2027-05-01");
});

test("generated meetings are named with the ISO week across a year boundary", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "js", "planering.js"), "utf8");
    const weekStart = source.indexOf("function getIsoWeek(");
    const weekEnd = source.indexOf("\nfunction getMeetingSeriesDates(", weekStart);
    const seriesStart = source.indexOf("function generateMeetingSeries(");
    const seriesEnd = source.indexOf("\nfunction toggleBadgeInGroup(", seriesStart);
    assert.ok(weekStart >= 0 && weekEnd > weekStart && seriesStart >= 0 && seriesEnd > seriesStart);
    const group = { id: "group", meetings: [{ id: "existing", week: "Tidigare" }] };
    const context = vm.createContext({
        groups: [group],
        crypto: { randomUUID: () => "new" },
        normalizeMeetingBadgeIds: () => [],
        normalizeMeetingList: meetings => meetings,
        saveGroups() {},
        renderPlanning() {}
    });
    vm.runInContext(source.slice(weekStart, weekEnd) + "\n" + source.slice(seriesStart, seriesEnd), context);
    context.generateMeetingSeries("group", { dates: [
        new Date(2026, 11, 28, 12),
        new Date(2027, 0, 4, 12)
    ] });

    assert.deepEqual(Array.from(group.meetings, meeting => meeting.week), ["Tidigare", "Vecka 53", "Vecka 1"]);
});
