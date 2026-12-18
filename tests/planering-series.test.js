const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "js", "planering.js"), "utf8");
const datesStart = source.indexOf("function formatMeetingSeriesDate(");
const datesEnd = source.indexOf("\nfunction getMeetingSeriesValues()", datesStart);
assert.ok(datesStart >= 0 && datesEnd > datesStart);
const dateFunctions = source.slice(datesStart, datesEnd);
const getDates = vm.runInNewContext(`${dateFunctions}\ngetMeetingSeriesDates`);
const options = overrides => ({
    startDate: "2026-01-08", frequency: "weekly", interval: "1", weekday: "",
    ordinal: "1", endMode: "count", count: "3", endDate: "", ...overrides
});
const dateStrings = result => Array.from(result.dates, date =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`);

test("meeting series dialog supports interval and Outlook-style end choices", () => {
    const html = fs.readFileSync(path.join(__dirname, "..", "planering.html"), "utf8");

    assert.match(html, /id="meetingSeriesStartDate"/);
    assert.match(html, /id="meetingSeriesInterval"/);
    assert.match(html, /id="meetingSeriesFrequency"/);
    assert.match(html, /id="meetingSeriesWeekday"/);
    assert.match(html, /id="meetingSeriesOrdinal"/);
    assert.match(html, /name="meetingSeriesEndMode" value="count"/);
    assert.match(html, /name="meetingSeriesEndMode" value="date"/);
    assert.doesNotMatch(html, /name="meetingSeriesEndMode" value="never"/);
    assert.match(html, /id="meetingSeriesCount"[^>]*max="30"/);
    assert.match(html, /id="meetingSeriesPreview"/);
});

test("meeting series requires an end choice and still supports count or end date", () => {
    assert.equal(getDates(options({})).dates.length, 3);
    assert.equal(getDates(options({ endMode: "date", endDate: "2026-01-22" })).dates.length, 3);
    assert.match(getDates(options({ endMode: "never" })).error, /Välj hur/);
});

test("weekly meetings start on the selected weekday on or after the start date", () => {
    assert.deepEqual(dateStrings(getDates(options({ startDate: "2026-01-06", weekday: "1", interval: "2" }))),
        ["2026-01-12", "2026-01-26", "2026-02-09"]);
    assert.deepEqual(dateStrings(getDates(options({ startDate: "2026-01-05", weekday: "1", count: "2" }))),
        ["2026-01-05", "2026-01-12"]);
    assert.deepEqual(dateStrings(getDates(options({ startDate: "2026-03-25", count: "2" }))),
        ["2026-03-25", "2026-04-01"]);
});

test("monthly meetings use the selected weekday and ordinal across months", () => {
    assert.deepEqual(dateStrings(getDates(options({ startDate: "2026-01-03", frequency: "monthly", weekday: "6", ordinal: "1", count: "2" }))),
        ["2026-01-03", "2026-02-07"]);
    assert.deepEqual(dateStrings(getDates(options({ startDate: "2026-01-04", frequency: "monthly", weekday: "6", ordinal: "1" }))),
        ["2026-02-07", "2026-03-07", "2026-04-04"]);
    assert.deepEqual(dateStrings(getDates(options({ startDate: "2026-01-01", frequency: "monthly", weekday: "6", ordinal: "last" }))),
        ["2026-01-31", "2026-02-28", "2026-03-28"]);
    assert.deepEqual(dateStrings(getDates(options({ startDate: "2026-12-01", frequency: "monthly", weekday: "1", ordinal: "4" }))),
        ["2026-12-28", "2027-01-25", "2027-02-22"]);
});

test("date and count endings enforce the 30 meeting limit and inclusive end date", () => {
    const monthly = { startDate: "2026-01-01", frequency: "monthly", weekday: "6", ordinal: "1" };
    assert.equal(getDates(options({ ...monthly, count: "30" })).dates.length, 30);
    assert.match(getDates(options({ ...monthly, count: "31" })).error, /30 möten/);
    assert.equal(getDates(options({ ...monthly, endMode: "date", endDate: "2028-06-03" })).dates.length, 30);
    assert.match(getDates(options({ ...monthly, endMode: "date", endDate: "2028-07-01" })).error, /30 möten/);
    assert.match(getDates(options({ ...monthly, endMode: "date", endDate: "2026-01-02" })).error, /Inga möten/);
    assert.match(getDates(options({ interval: "0" })).error, /veckointervall/);
});

test("preview summarizes monthly meetings without listing individual dates", () => {
    const start = source.indexOf("function updateMeetingSeriesPreview()");
    const end = source.indexOf("\nfunction generateMeetingSeries(", start);
    assert.ok(start >= 0 && end > start);
    const preview = { textContent: "" };
    const context = vm.createContext({
        document: { getElementById: () => preview },
        getMeetingSeriesPlan: () => ({
            dates: [new Date(2026, 0, 3, 12), new Date(2026, 1, 7, 12), new Date(2026, 2, 7, 12)],
            frequency: "monthly", ordinal: "1"
        })
    });
    vm.runInContext(dateFunctions + "\n" + source.slice(start, end) + "\nupdateMeetingSeriesPreview();", context);
    assert.equal(preview.textContent, "Första lördagen varje månad, 3 möten från 2026-01-03 till 2026-03-07.");
});

test("meeting overview displays the weekday alongside the date and other details", () => {
    const weekdayStart = source.indexOf("function getWeekdaySv(");
    const weekdayEnd = source.indexOf("\nfunction generatePlanningPdf(", weekdayStart);
    const renderStart = source.indexOf("function renderGroupBadges(");
    const renderEnd = source.indexOf("\n// ── Groups CRUD", renderStart);
    assert.ok(weekdayStart >= 0 && weekdayEnd > weekdayStart && renderStart >= 0 && renderEnd > renderStart);
    const group = {
        id: "group", badges: [], meetings: [
            { id: "one", week: "Vecka 5", date: "2027-02-06", location: "Stugan" },
            { id: "two", week: "2", date: "" },
            { id: "three", week: "3", date: "ogiltigt" }
        ]
    };
    const context = vm.createContext({
        allMarken: [], allAktiviteter: [], showPlanningActivities: false, showPlanningMeetings: true,
        SUNSET_ICON_SVG: "",
        normalizeMeetingList: meetings => meetings,
        normalizePlanningArrangementLinks: () => [],
        canEditGroup: () => true,
        getMeetingBadgeIds: () => [],
        sortBadgesForDisplay: badges => badges,
        renderPlanningArrangementSection: () => "",
        escapeHtml: value => String(value),
        calculateSunsetTime: date => date === "2027-02-06" ? "16:50" : ""
    });
    vm.runInContext(source.slice(weekdayStart, weekdayEnd) + "\n" + source.slice(renderStart, renderEnd), context);
    const html = context.renderGroupBadges(group);
    assert.match(html, /2027-02-06 &middot; lördag &middot; Stugan &middot; <span class="meeting-sunset-hint">16:50/);
    assert.match(html, /<small>ogiltigt<\/small>/);
    assert.doesNotMatch(html, /undefined|null/);
    assert.equal(context.getShortWeekdaySv("2027-02-06"), "Lö");
});

test("end date defaults to the next occurrence without overriding a user selection", () => {
    const start = source.indexOf("function bindMeetingModalActions()");
    const end = source.indexOf("\nbindMeetingModalActions();", start);
    assert.ok(start >= 0 && end > start);
    const element = () => {
        const classes = new Set();
        return {
            value: "", dataset: {}, listeners: {},
            classList: {
                toggle(name, force) { if (force) classes.add(name); else classes.delete(name); },
                contains: name => classes.has(name)
            },
            addEventListener(type, callback) { (this.listeners[type] ||= []).push(callback); },
            dispatch(type) { (this.listeners[type] || []).forEach(callback => callback({ target: this })); }
        };
    };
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
    const valuesEnd = source.indexOf("\nfunction getMeetingSeriesPlan()", datesEnd);
    assert.ok(valuesEnd > datesEnd);
    vm.runInContext(source.slice(datesStart, valuesEnd) + "\n" + source.slice(start, end) + "\nbindMeetingModalActions();", context);

    const startDate = byId("meetingSeriesStartDate");
    const endDate = byId("meetingSeriesEndDate");
    const interval = byId("meetingSeriesInterval");
    const frequency = byId("meetingSeriesFrequency");
    const weekday = byId("meetingSeriesWeekday");
    const ordinal = byId("meetingSeriesOrdinal");
    frequency.value = "weekly";
    ordinal.value = "1";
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

    frequency.value = "monthly";
    weekday.value = "6";
    frequency.dispatch("change");
    assert.equal(endDate.value, "2026-05-02");
    assert.equal(byId("meetingSeriesIntervalField").classList.contains("hidden"), true);
    assert.equal(byId("meetingSeriesOrdinalField").classList.contains("hidden"), false);
    ordinal.value = "last";
    ordinal.dispatch("change");
    assert.equal(endDate.value, "2026-04-25");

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
    frequency.value = "weekly";
    frequency.dispatch("change");
    assert.equal(byId("meetingSeriesIntervalField").classList.contains("hidden"), false);
    assert.equal(byId("meetingSeriesOrdinalField").classList.contains("hidden"), true);
    assert.equal(endDate.value, "2027-05-01");
});

test("generated meetings are named with the ISO week across a year boundary", () => {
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
    assert.deepEqual(Array.from(group.meetings.slice(1), meeting => meeting.date), ["2026-12-28", "2027-01-04"]);
});
