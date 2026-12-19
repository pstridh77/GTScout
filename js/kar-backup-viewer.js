(function () {
    const TYPES = [
        ["aktiviteter", "Aktiviteter", true],
        ["kokbok_recept", "Recept", true],
        ["planerade_lagerbal", "Lägerbålslistor", true],
        ["custom_badges", "Egna märken", true],
        ["badge_notes", "Märkesanteckningar", false],
        ["badge_activities", "Märkes- och aktivitetskopplingar", false],
        ["arrangemang", "Arrangemang", true],
        ["arshjul", "Årshjul", true],
        ["planeringar", "Planeringar", true],
        ["scouts", "Scouter", false],
        ["scout_badges", "Scouternas märkesstatus", false],
        ["kar_arshjul_settings", "Årshjulsinställningar", false],
        ["kokbok_recept_kategorier", "Receptkategorier", false],
        ["badge_placements", "Kårspecifika märkesplaceringar", false],
        ["kar_shirt_guides", "Kårens skjortbild", false]
    ];
    const IMPORTABLE = TYPES.filter(type => type[2]).map(type => type[0]);
    const FIELD_LABELS = {
        namn: "Namn", kategori: "Kategori", typ: "Märkestyp", malgrupp: "Målgrupper", beskrivning: "Beskrivning",
        tid: "Tid", material: "Material", genomforande: "Genomförande", ingredienser: "Ingredienser",
        ingredienser_skalningar: "Ingrediensmängder", instruktioner: "Instruktioner", portioner: "Portioner",
        svarighet: "Svårighet", data: "Lägerbålsinnehåll", "data.title": "Titel",
        "data.description": "Beskrivning", "data.items": "Sånger och inslag",
        "data.rings": "Ringar", "data.events": "Händelser", "data.start_month": "Verksamhetsårets startmånad"
    };
    const key = (table, index) => `${table}:${index}`;
    const name = (row, table) => String(row.namn || row.name || row.title || row.data?.title || row.data?.name
        || row.badge_id || row.kategori || row.id || table);
    const importName = (row, table) => table === "arrangemang" ? row.title : ["arshjul", "planeringar"].includes(table) ? row.name
        : table === "planerade_lagerbal" ? row.data?.title : row.namn;
    const clone = row => JSON.parse(JSON.stringify(row));
    const backup = () => window.GTScoutKarBackup;

    let payload = null;
    let savedContext = null;
    let selected = new Set();
    let songs = null;
    let songError = null;
    let pending = null;
    let busy = false;
    let fileRevision = 0;
    let comparisonRevision = 0;
    let comparison = null;
    let comparing = false;
    let comparisonState = "idle";
    let noteTargets = new Map();
    let linkBadgeTargets = new Map();
    let linkActivityTargets = new Map();
    let planningBadgeTargets = new Map();
    let planningActivityTargets = new Map();
    let elements;

    function current(saved) {
        return Boolean(saved && backup().guard(saved));
    }

    function requireCurrent(saved) {
        if (!current(saved)) throw new Error("Inloggningen eller kåren ändrades. Åtgärden avbröts.");
    }

    function status(message, error = false) {
        elements.status.textContent = message;
        elements.status.classList.toggle("hidden", !message);
        elements.status.classList.toggle("auth-message--error", error);
    }

    function chosen(table) {
        return payload.data.tables[table].filter((row, index) => selected.has(key(table, index)));
    }

    function selectedBadge(id) {
        return payload.data.tables.custom_badges.find((row, index) =>
            row.id === id && row.is_active === true && selected.has(key("custom_badges", index)));
    }

    function wheelWarnings(rows) {
        return rows.flatMap(row => {
            const data = row.data || {};
            const rings = Array.isArray(data.rings) ? data.rings : [];
            const events = Array.isArray(data.events) ? data.events : [];
            const sources = [];
            if (rings.some(ring => ring?.sync_arrangements === true
                || typeof ring?.sync_arrangements !== "boolean" && String(ring?.name || "").trim().toLocaleLowerCase("sv") === "arrangemang")
                || events.some(event => event?.source_arrangement_id)) sources.push("arrangemang");
            if (rings.some(ring => ring?.sync_meetings_from_department || ring?.sync_excluded_planning_ids?.length)
                || events.some(event => event?.source_planning_id || event?.source_meeting_id)) sources.push("planeringar och möten");
            if (rings.some(ring => ring?.sync_from_wheel)
                || events.some(event => event?.source_wheel_id || event?.source_wheel_event_id || event?.source_wheel_ring_id)) sources.push("andra årshjul");
            const messages = [];
            if (sources.length) messages.push(`Årshjulet "${name(row, "årshjul")}": synkning och kopplingar till ${sources.join(", ")} följer inte med. Sparade händelser blir fristående.`);
            const ids = new Set(events.map(event => event?.id));
            if (events.some(event => event?.copied_from_id && !ids.has(event.copied_from_id))) {
                messages.push(`Årshjulet "${name(row, "årshjul")}": kopieringsreferenser till saknade händelser följer inte med.`);
            }
            return messages;
        });
    }

    function prepareWheel(row, copy) {
        const data = copy.data;
        const fail = detail => { throw new Error(`Årshjulet "${name(row, "årshjul")}" kan inte kopieras: ${detail}`); };
        const object = value => value && typeof value === "object" && !Array.isArray(value);
        const allowed = (value, fields, label) => {
            if (!object(value)) fail(`${label} har ett ogiltigt format.`);
            const unknown = Object.keys(value).find(field => !fields.includes(field));
            if (unknown) fail(`${label} innehåller det okända fältet ${unknown}.`);
        };
        const text = (value, limit) => typeof value === "string" && value.trim() === value && value.length <= limit;
        const date = value => {
            if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
            const parsed = new Date(`${value}T12:00:00Z`);
            return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
        };
        allowed(data, ["id", "name", "start_month", "rings", "events", "share_token", "schema_version",
            "recurrence_format", "created_by", "local_kar_id", "updated_at", "local_only", "keep_local"], "Innehållet");
        if (!text(row.name, 100) || !row.name || data.id && data.id !== row.id || data.name && data.name !== row.name) {
            fail("namn eller ID stämmer inte med databasraden.");
        }
        for (const [field, max] of [["schema_version", 7], ["recurrence_format", 2]]) {
            if (data[field] != null && (!Number.isInteger(data[field]) || data[field] < 0 || data[field] > max)) {
                fail("dataformatet stöds inte.");
            }
        }
        if (data.start_month != null && (!Number.isInteger(data.start_month) || data.start_month < 1 || data.start_month > 12)) {
            fail("verksamhetsårets startmånad är ogiltig.");
        }
        if (!Array.isArray(data.rings) || !Array.isArray(data.events)) fail("ringar eller händelser saknas.");
        const rings = new Map();
        for (const ring of data.rings) {
            allowed(ring, ["id", "name", "color", "color_variant", "parent_id", "children_display", "sync_arrangements",
                "sync_meetings_from_department", "sync_meetings_department", "sync_excluded_planning_ids", "sync_from_wheel"], "En ring");
            if (typeof ring.id !== "string" || !ring.id || rings.has(ring.id) || !text(ring.name, 60) || !ring.name) {
                fail("en ring saknar ett unikt ID eller giltigt namn.");
            }
            if (ring.color != null && !/^#[0-9a-f]{6}$/i.test(ring.color)
                || ring.color_variant != null && !["standard", "light", "custom"].includes(ring.color_variant)
                || ring.children_display != null && !["individual", "grouped"].includes(ring.children_display)
                || ring.parent_id != null && typeof ring.parent_id !== "string") {
                fail(`ringen "${ring.name}" har ogiltiga inställningar.`);
            }
            rings.set(ring.id, ring);
        }
        for (const ring of data.rings) {
            if (ring.parent_id && (!rings.has(ring.parent_id) || ring.parent_id === ring.id || rings.get(ring.parent_id).parent_id)) {
                fail(`ringen "${ring.name}" har en ogiltig överordnad ring.`);
            }
        }
        const eventIds = new Set();
        const recurrence = window.GTScoutYearWheelRecurrence;
        let hasChecklist = false;
        for (const event of data.events) {
            allowed(event, ["id", "ring_id", "title", "start_date", "end_date", "color_variant", "color",
                "responsible", "location", "notes", "recurrence", "exceptions", "checklist", "occurrence_checklists",
                "copied_from_id", "needs_review", "source_arrangement_id", "source_arrangement_fields",
                "source_planning_id", "source_planning_fields", "source_meeting_id", "source_wheel_id",
                "source_wheel_event_id", "source_wheel_ring_id", "source_wheel_name", "source_wheel_ring_name"], "En händelse");
            if (typeof event.id !== "string" || !event.id || eventIds.has(event.id) || !rings.has(event.ring_id)
                || !text(event.title, 120) || !event.title || !date(event.start_date)
                || !date(event.end_date || event.start_date) || (event.end_date || event.start_date) < event.start_date) {
                fail("en händelse har ett ogiltigt ID, ring, namn eller datum.");
            }
            for (const [field, limit] of [["responsible", 100], ["location", 120], ["notes", 2000]]) {
                if (event[field] != null && !text(event[field], limit)) fail(`händelsen "${event.title}" har ett ogiltigt fält: ${field}.`);
            }
            if (event.color != null && event.color !== "" && !/^#[0-9a-f]{6}$/i.test(event.color)
                || event.color_variant != null && !["ring", "light", "dark", "custom"].includes(event.color_variant)
                || event.copied_from_id != null && typeof event.copied_from_id !== "string"
                || event.needs_review != null && typeof event.needs_review !== "boolean") {
                fail(`händelsen "${event.title}" har ogiltiga inställningar.`);
            }
            eventIds.add(event.id);
            let rule;
            try {
                rule = recurrence.normalizeRule(event.recurrence);
                recurrence.normalizeExceptions(event.exceptions);
                recurrence.normalizeChecklist(event.checklist, Boolean(event.recurrence));
                recurrence.normalizeOccurrenceChecklists(event.occurrence_checklists);
            } catch (error) {
                fail(`händelsen "${event.title}": ${error.message}`);
            }
            if (event.recurrence) allowed(event.recurrence, Object.keys(rule), "Upprepningen");
            for (const exception of Object.values(event.exceptions || {})) {
                allowed(exception, ["cancelled", "start_date", "end_date", "title", "responsible", "location", "notes"], "Ett undantag");
                if (exception.cancelled === true && Object.keys(exception).some(field => field !== "cancelled")) {
                    fail("ett inställt tillfälle innehåller uppgifter som inte kan bevaras.");
                }
                for (const [field, limit] of [["title", 120], ["responsible", 100], ["location", 120], ["notes", 2000]]) {
                    if (exception[field] !== undefined && (!text(exception[field], limit) || field === "title" && !exception[field])) {
                        fail(`ett undantag har ett ogiltigt fält: ${field}.`);
                    }
                }
            }
            const lists = [event.checklist, ...Object.values(event.occurrence_checklists || {})];
            if (Object.keys(event.occurrence_checklists || {}).length) hasChecklist = true;
            for (const list of lists) {
                if (list == null) continue;
                hasChecklist = true;
                for (const task of list) {
                    allowed(task, ["id", "text", "responsible", "done"], "En uppgift");
                    if (!text(task.text, 160) || task.responsible != null && !text(task.responsible, 100)
                        || event.recurrence && list === event.checklist && task.done === true) {
                        fail(`händelsen "${event.title}" har en uppgift som inte kan bevaras.`);
                    }
                }
            }
        }
        for (const ring of data.rings) {
            ring.sync_arrangements = false;
            ring.sync_meetings_from_department = false;
            ring.sync_excluded_planning_ids = [];
            ring.sync_from_wheel = null;
        }
        for (const event of data.events) {
            for (const field of ["source_arrangement_id", "source_planning_id", "source_meeting_id", "source_wheel_id",
                "source_wheel_event_id", "source_wheel_ring_id", "source_wheel_name", "source_wheel_ring_name"]) event[field] = "";
            event.source_arrangement_fields = {};
            event.source_planning_fields = {};
            if (event.copied_from_id && !eventIds.has(event.copied_from_id)) event.copied_from_id = "";
        }
        data.id = copy.id;
        data.name = row.name;
        data.share_token = null;
        for (const field of ["created_by", "local_kar_id", "updated_at", "local_only", "keep_local"]) delete data[field];
        data.schema_version = Math.max(data.schema_version || 0, hasChecklist ? 7 : data.events.some(event => event.recurrence) ? 6 : 5);
        data.recurrence_format = Math.max(data.recurrence_format || 0, hasChecklist ? 2 : 1);
        copy.share_token = null;
    }

    function prepareCopies(source, selection) {
        const result = { aktiviteter: [], kokbok_recept: [], kokbok_recept_kategorier: [], planerade_lagerbal: [], arshjul: [], arrangemang: [], planeringar: [], custom_badges: [] };
        const recipes = new Map();
        const activities = new Map();
        const arrangements = new Map();
        const badges = new Map();
        const badgeNames = new Set();
        for (const badge of chosen("custom_badges")) {
            if (!comparison?.target?.tables.custom_badges) throw new Error("Uppdatera jämförelsen innan egna märken importeras.");
            const copyName = window.GTScoutKarBackupDiff.copyName(badge.namn, "custom_badges").name;
            if (badgeNames.has(copyName) || [...comparison.target.tables.custom_badges.byId.values()].some(row => row.namn === copyName)) {
                throw new Error(`Det finns redan ett aktivt eller inaktivt märke med namnet "${copyName}".`);
            }
            if (typeof badge.is_active !== "boolean") throw new Error(`Märket "${badge.namn}" saknar giltig aktiv status.`);
            badgeNames.add(copyName);
            badges.set(badge.id, `egen-${crypto.randomUUID()}`);
        }
        for (const table of IMPORTABLE) {
            const ids = new Set();
            source.data.tables[table].forEach((row, index) => {
                if (!selection.has(key(table, index))) return;
                if (typeof row.id !== "string" || !row.id || ids.has(row.id)) {
                    throw new Error(`En vald post i ${table} saknar ett unikt ID.`);
                }
                ids.add(row.id);
                const copy = clone(row);
                if (table === "planerade_lagerbal") {
                    const data = copy.data;
                    const itemIds = new Set();
                    if (!data || typeof data.title !== "string" || !data.title.trim() || !Array.isArray(data.items)
                        || data.items.some(item => {
                            if (typeof item?.id !== "string" || !item.id.trim() || typeof item.title !== "string"
                                || !item.title.trim() || itemIds.has(item.id)) return true;
                            itemIds.add(item.id);
                            return false;
                        })) {
                        throw new Error(`Lägerbålslistan "${name(row, table)}" har ett ogiltigt innehåll och kan inte kopieras.`);
                    }
                }
                copy.id = table === "custom_badges" ? badges.get(row.id)
                    : (table === "aktiviteter" ? "egen-" : "") + crypto.randomUUID();
                if (table === "arshjul") prepareWheel(row, copy);
                const markedName = window.GTScoutKarBackupDiff.copyName(importName(row, table), table).name;
                if (table === "arshjul") {
                    copy.name = markedName;
                    copy.data.name = markedName;
                } else if (table === "planerade_lagerbal") {
                    copy.data.title = markedName;
                } else if (table === "arrangemang") {
                    prepareArrangement(row, copy, markedName, activities, recipes, source);
                    arrangements.set(row.id, copy.id);
                } else if (table === "planeringar") {
                    preparePlanning(row, copy, markedName, activities, arrangements, badges, source);
                } else {
                    copy.namn = markedName;
                }
                if (table === "aktiviteter") activities.set(row.id, copy.id);
                if (table === "kokbok_recept") recipes.set(row.id, copy.id);
                result[table].push(copy);
            });
        }
        source.data.tables.kokbok_recept_kategorier.forEach(row => {
            if (!recipes.has(row.recept_id)) return;
            result.kokbok_recept_kategorier.push({ ...clone(row), recept_id: recipes.get(row.recept_id) });
        });
        if (!result.arshjul.length) delete result.arshjul;
        if (!result.arrangemang.length) delete result.arrangemang;
        if (!result.planeringar.length) delete result.planeringar;
        if (!result.custom_badges.length) delete result.custom_badges;
        const noteRows = source.data.tables.badge_notes;
        const targets = new Set();
        const notes = [];
        noteRows.forEach((row, index) => {
            if (!selection.has(key("badge_notes", index))) return;
            const selectedTarget = noteTarget(row, index);
            const target = selectedTarget === null ? badges.get(row.badge_id) : selectedTarget;
            if (!noteEligible(row, selectedTarget) || !target) throw new Error("En vald märkesanteckning kan inte importeras. Uppdatera jämförelsen och kontrollera målmärket.");
            if (targets.has(target)) throw new Error("Flera valda anteckningar har samma målmärke.");
            targets.add(target);
            notes.push({ badge_id: target, note: markedNote(row) });
        });
        if (notes.length) result.badge_notes = notes;
        const links = [];
        source.data.tables.badge_activities.forEach((row, index) => {
            if (!selection.has(key("badge_activities", index))) return;
            const resolved = linkResolution(row, index);
            if (resolved.reason) return;
            const copied = resolved.activity === null;
            links.push({
                badge_id: resolved.badge === null ? badges.get(row.badge_id) : resolved.badge,
                activity_id: copied ? activities.get(row.activity_id) : resolved.activity,
                expected_activity: copied ? null : clone(comparison.linkActivities.get(resolved.activity)),
                source_badge_id: row.badge_id,
                source_activity_id: row.activity_id
            });
        });
        if (links.length) result.badge_activities = links;
        return result;
    }

    function sameReference(original, target) {
        if (!original || !target) return false;
        const strip = row => Object.fromEntries(Object.entries(row)
            .filter(([field]) => !["id", "kar_id", "created_by", "updated_by", "created_at", "updated_at"].includes(field)));
        const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === "object"
            ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
        return JSON.stringify(canonical(strip(original))) === JSON.stringify(canonical(strip(target)));
    }

    function referenceState(table, id, source = payload) {
        const selectedRows = source.data.tables[table];
        if (selectedRows.some((row, index) => row.id === id && selected.has(key(table, index)))) return "copy";
        const original = selectedRows.find(row => row.id === id);
        const target = comparison?.target.tables[table].byId.get(id);
        return sameReference(original, target) ? "existing" : "unresolved";
    }

    function planningReferences(row) {
        const data = row.data || {};
        const badges = new Set();
        const activities = new Set();
        const add = (set, values) => {
            if (!Array.isArray(values)) return;
            values.forEach(value => {
                if (typeof value === "string") value.split(",").map(id => id.trim()).filter(Boolean).forEach(id => set.add(id));
            });
        };
        add(badges, data.badges);
        add(badges, data.template_badge_ids);
        add(activities, data.activities);
        for (const meeting of Array.isArray(data.meetings) ? data.meetings : []) {
            for (const field of ["badgeIds", "markeIds"]) add(badges, meeting?.[field]);
            add(badges, [meeting?.badgeId, meeting?.markeId]);
            for (const field of ["activities", "games"]) add(activities, meeting?.[field]);
            for (const field of ["activityResponsible", "gameResponsible"]) {
                if (meeting?.[field] && typeof meeting[field] === "object" && !Array.isArray(meeting[field])) {
                    add(activities, Object.keys(meeting[field]));
                }
            }
        }
        const arrangements = new Set((Array.isArray(data.arrangements) ? data.arrangements : [])
            .map(item => typeof item === "string" ? item : item?.id).filter(id => typeof id === "string" && id));
        return { badges, activities, arrangements };
    }

    function planningBadgeTarget(id) {
        const target = planningBadgeTargets.has(id) ? planningBadgeTargets.get(id)
            : selectedBadge(id) ? null : comparison?.notes?.standard.has(id) ? id : "";
        if (target === null) return selectedBadge(id) ? null : "";
        return comparison?.notes?.badges.has(target) ? target : "";
    }

    function planningActivityTarget(id) {
        if (planningActivityTargets.has(id)) {
            const target = planningActivityTargets.get(id);
            if (target === null) return referenceState("aktiviteter", id) === "copy" ? null : "";
            return comparison?.linkActivities?.has(target) ? target : "";
        }
        const state = referenceState("aktiviteter", id);
        if (state === "copy") return null;
        const original = payload.data.tables.aktiviteter.find(item => item.id === id);
        const target = comparison?.linkActivities?.get(id);
        return state === "existing" && target
            && target.kar_id === comparison?.target.tables.aktiviteter.byId.get(id)?.kar_id
            && sameReference(original, target) ? id : "";
    }

    function preparePlanning(row, copy, markedName, activities, arrangements, badges, source) {
        const data = copy.data;
        const fail = detail => { throw new Error(`Planeringen "${name(row, "planering")}" kan inte kopieras: ${detail}`); };
        const object = value => value && typeof value === "object" && !Array.isArray(value);
        const list = (value, label) => {
            if (value == null) return [];
            if (!Array.isArray(value) || value.some(id => typeof id !== "string" || !id.trim() || id.trim() !== id)) {
                fail(`${label} har ett ogiltigt format.`);
            }
            return value;
        };
        if (!object(data) || data.id && data.id !== row.id || data.name && data.name !== row.name
            || !["private", "kar_view", "kar_edit"].includes(row.visibility)
            || data.visibility && data.visibility !== row.visibility) fail("namn, ID eller synlighet stämmer inte med databasraden.");
        for (const field of ["level", "year", "term"]) {
            const sourceValue = data[field] == null ? "" : String(data[field]);
            const rowValue = row[field] == null ? "" : String(row[field]);
            if (sourceValue && sourceValue !== rowValue) fail(`${field} stämmer inte med databasraden.`);
        }
        if (data.note != null && typeof data.note !== "string" || data.archived != null && typeof data.archived !== "boolean") {
            fail("anteckning eller arkivstatus har ett ogiltigt format.");
        }
        if (data.standard_planning_source != null && (!object(data.standard_planning_source)
            || Object.keys(data.standard_planning_source).some(field => !["templateName", "planName", "level"].includes(field))
            || ["templateName", "planName", "level"].some(field => typeof data.standard_planning_source[field] !== "string"))) {
            fail("standardplaneringens ursprung har ett format som inte kan bevaras.");
        }
        const missing = [];
        const checks = new Map();
        const resolve = (kind, id, context) => {
            let target;
            if (kind === "märke") {
                target = planningBadgeTarget(id);
                if (target === null) target = badges.get(id) || "";
            } else if (kind === "aktivitet") {
                target = planningActivityTarget(id);
                if (target === null) target = activities.get(id) || "";
                else if (target) checks.set(`aktiviteter:${target}`, { table: "aktiviteter", row: clone(comparison.linkActivities.get(target)) });
            } else {
                target = arrangements.get(id) || "";
                if (!target && referenceState("arrangemang", id, source) === "existing") {
                    target = id;
                    checks.set(`arrangemang:${id}`, { table: "arrangemang", row: clone(comparison.target.tables.arrangemang.byId.get(id)) });
                }
            }
            if (!target) missing.push(`${context}: ${kind} ${id}`);
            return target;
        };
        const remap = (values, kind, context) => {
            const result = [];
            for (const id of list(values, context)) {
                const target = resolve(kind, id, context);
                if (target && !result.includes(target)) result.push(target);
                else if (target) missing.push(`${context}: ${kind} ${id} har samma mål som en annan koppling`);
            }
            return result;
        };
        data.badges = remap(data.badges, "märke", "Planeringen");
        data.template_badge_ids = remap(data.template_badge_ids, "märke", "Standardplaneringens märken");
        data.activities = remap(data.activities, "aktivitet", "Planeringen");
        if (data.arrangements != null && !Array.isArray(data.arrangements)) fail("arrangemangen har ett ogiltigt format.");
        const arrangementTargets = new Set();
        data.arrangements = (data.arrangements || []).flatMap(link => {
            if (typeof link !== "string" && (!object(link) || typeof link.id !== "string")) fail("ett arrangemang har ett ogiltigt format.");
            if (object(link) && Object.keys(link).some(field => !["id", "title", "start_date", "end_date", "location", "responsible", "status", "departments"].includes(field))) {
                fail("ett arrangemang innehåller uppgifter som inte kan bevaras.");
            }
            if (object(link) && (["title", "start_date", "end_date", "location", "responsible", "status"]
                .some(field => link[field] != null && typeof link[field] !== "string")
                || link.status && !["planned", "completed", "cancelled"].includes(link.status)
                || link.departments != null && (!Array.isArray(link.departments)
                    || link.departments.some(value => !["Familjescouter", "Spårare", "Upptäckare", "Äventyrare", "Utmanare", "Rover", "Ledare"].includes(value))))) {
                fail("ett arrangemang har uppgifter som inte kan bevaras.");
            }
            const id = typeof link === "string" ? link : link.id;
            if (!id || id.trim() !== id) fail("ett arrangemang saknar giltigt ID.");
            const target = resolve("arrangemang", id, "Planeringen");
            if (!target || arrangementTargets.has(target)) {
                if (target) missing.push(`Planeringen: arrangemang ${id} har samma mål som en annan koppling`);
                if (object(link)) missing.push(`Arrangemangets sparade uppgifter: ${JSON.stringify(link)}`);
                return [];
            }
            arrangementTargets.add(target);
            return [{ ...(typeof link === "string" ? {} : link), id: target }];
        });
        if (data.meetings != null && !Array.isArray(data.meetings)) fail("mötena har ett ogiltigt format.");
        data.meetings = (data.meetings || []).map((meeting, index) => {
            if (!object(meeting)) fail("ett möte har ett ogiltigt format.");
            const allowed = ["id", "week", "vecka", "date", "responsible", "ansvarig", "location", "plats",
                "gameResponsible", "badgeIds", "badgeId", "markeIds", "markeId", "games", "activities", "activityResponsible", "notes", "note"];
            const unknown = Object.keys(meeting).find(field => !allowed.includes(field));
            if (unknown) fail(`möte ${index + 1} innehåller det okända fältet ${unknown}.`);
            for (const field of ["id", "week", "date", "responsible", "ansvarig", "location", "plats", "badgeId", "markeId", "notes", "note"]) {
                if (meeting[field] != null && typeof meeting[field] !== "string") fail(`möte ${index + 1}: ${field} har ett ogiltigt format.`);
            }
            if (meeting.vecka != null && typeof meeting.vecka !== "number") fail(`möte ${index + 1}: vecka har ett ogiltigt format.`);
            if (meeting.week && meeting.vecka != null && meeting.week !== String(meeting.vecka)) {
                fail(`möte ${index + 1} har motstridiga veckonummer.`);
            }
            for (const [current, legacy] of [["responsible", "ansvarig"], ["location", "plats"], ["notes", "note"]]) {
                if (meeting[current] != null && meeting[legacy] != null && meeting[current] !== meeting[legacy]) {
                    fail(`möte ${index + 1} har motstridiga fält för ${current}.`);
                }
            }
            const label = `Möte ${meeting.week || meeting.vecka || meeting.date || index + 1}`;
            const badgeIds = [...new Set([...list(meeting.badgeIds, label), ...list(meeting.markeIds, label),
                ...[meeting.badgeId, meeting.markeId].filter(Boolean)].flatMap(id => id.split(",").map(value => value.trim()).filter(Boolean)))];
            const mappedBadges = remap(badgeIds, "märke", label);
            const mapActivities = (field, responsibleField) => {
                const ids = list(meeting[field], label);
                let responsible = meeting[responsibleField];
                if (responsibleField === "gameResponsible" && typeof responsible === "string") {
                    if (responsible && !ids.length) missing.push(`${label}: ansvarig för saknad lek: ${responsible}`);
                    responsible = Object.fromEntries(ids.map(id => [id, responsible]));
                }
                if (responsible != null && (!object(responsible) || Object.values(responsible).some(value => typeof value !== "string"))) {
                    fail(`${label}: ansvariga har ett ogiltigt format.`);
                }
                const mapped = [];
                const mappedResponsible = {};
                for (const id of ids) {
                    const target = resolve("aktivitet", id, label);
                    if (target && !mapped.includes(target)) {
                        mapped.push(target);
                        if (responsible?.[id]) mappedResponsible[target] = responsible[id];
                    } else {
                        if (target) missing.push(`${label}: aktivitet ${id} har samma mål som en annan koppling`);
                        if (responsible?.[id]) missing.push(`${label}: ansvarig för ${id}: ${responsible[id]}`);
                    }
                }
                for (const [id, value] of Object.entries(responsible || {})) {
                    if (!ids.includes(id) && value) missing.push(`${label}: ansvarig för saknad koppling ${id}: ${value}`);
                }
                return [mapped, mappedResponsible];
            };
            const [games, gameResponsible] = mapActivities("games", "gameResponsible");
            const [meetingActivities, activityResponsible] = mapActivities("activities", "activityResponsible");
            return {
                id: crypto.randomUUID(), week: meeting.week || (meeting.vecka != null ? String(meeting.vecka) : ""),
                date: meeting.date || "", responsible: meeting.responsible ?? meeting.ansvarig ?? "",
                location: meeting.location ?? meeting.plats ?? "", gameResponsible,
                badgeIds: mappedBadges, badgeId: mappedBadges[0] || "", games, activities: meetingActivities,
                activityResponsible, notes: meeting.notes ?? meeting.note ?? ""
            };
        });
        if (missing.length) data.note = `${data.note ? `${data.note}\n\n` : ""}Olösta kopplingar från säkerhetskopian:\n${[...new Set(missing)].map(item => `- ${item}`).join("\n")}`;
        data.id = copy.id;
        data.name = markedName;
        data.visibility = row.visibility;
        data.share_token = null;
        for (const field of ["created_by", "created_by_name", "updated_by_name", "local_kar_id", "local_only", "keep_local", "updated_at"]) delete data[field];
        data._backup_reference_checks = [...checks.values()];
        copy.name = markedName;
        copy.share_token = null;
    }

    function arrangementReferences(row) {
        const references = [];
        for (const entry of Array.isArray(row.data?.agenda) ? row.data.agenda : []) {
            if (entry?.source_type === "activity" && entry.source_id) references.push({ table: "aktiviteter", id: entry.source_id, entry });
            if (entry?.source_type === "recipe" && entry.source_id) references.push({ table: "kokbok_recept", id: entry.source_id, entry });
            if (Array.isArray(entry?.recipe_ids)) entry.recipe_ids.forEach(id => references.push({ table: "kokbok_recept", id, entry }));
        }
        return references;
    }

    function prepareArrangement(row, copy, markedName, activities, recipes, source) {
        const data = copy.data;
        const fail = message => { throw new Error(`Arrangemanget "${name(row, "arrangemang")}" kan inte kopieras: ${message}`); };
        const object = value => value && typeof value === "object" && !Array.isArray(value);
        const allowed = (value, fields, label) => {
            if (!object(value)) fail(`${label} har ett ogiltigt format.`);
            const unknown = Object.keys(value).find(field => !fields.includes(field));
            if (unknown) fail(`${label} innehåller det okända fältet ${unknown}.`);
        };
        const date = value => {
            if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
            const parsed = new Date(`${value}T12:00:00Z`);
            return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
        };
        const departments = ["Familjescouter", "Spårare", "Upptäckare", "Äventyrare", "Utmanare", "Rover", "Ledare"];
        const list = (value, label, valid = () => true) => {
            if (value == null) return;
            if (!Array.isArray(value) || value.some(item => !valid(item)) || new Set(value).size !== value.length) {
                fail(`${label} har ett ogiltigt format.`);
            }
        };
        const text = value => typeof value === "string" && value.trim() === value;
        const count = value => value == null || Number.isSafeInteger(value) && value >= 0;
        const validateParticipants = (value, label) => {
            if (value == null) return;
            allowed(value, ["departments", "officials"], label);
            if (!count(value.officials)) fail(`${label} har ett ogiltigt antal.`);
            if (value.departments != null) {
                if (!object(value.departments)) fail(`${label} har ett ogiltigt format.`);
                for (const [department, counts] of Object.entries(value.departments)) {
                    if (!departments.includes(department) || !(data.departments ?? departments).includes(department)) fail(`${label} innehåller en okänd avdelning.`);
                    allowed(counts, ["scouts", "leaders", "parents"], label);
                    if (Object.values(counts).some(value => !count(value))
                        || department === "Ledare" && (counts.scouts != null || counts.parents != null)) fail(`${label} har ett ogiltigt antal.`);
                }
            }
        };
        allowed(data, ["id", "title", "description", "type", "start_date", "end_date", "start_time", "end_time",
            "location", "latitude", "longitude", "status", "departments", "participants", "participant_days",
            "agenda", "checklist", "responsibilities", "equipment", "notes", "experience", "after_notes",
            "created_by", "created_by_name", "updated_by_name", "share_token", "local_only", "local_kar_id", "keep_local", "updated_at"], "Innehållet");
        if (data.id && data.id !== row.id || data.title !== row.title || data.start_date !== row.start_date
            || data.end_date !== row.end_date || data.status !== row.status || !Array.isArray(data.agenda)
            || !date(row.start_date) || !date(row.end_date) || row.end_date < row.start_date
            || !["planned", "completed", "cancelled"].includes(row.status)) {
            fail("titel, datum, status eller schema stämmer inte med databasraden.");
        }
        for (const field of ["title", "description", "type", "location", "notes", "experience", "after_notes"]) {
            if (data[field] != null && !text(data[field])) fail(`fältet ${field} har ett ogiltigt format.`);
        }
        for (const field of ["start_time", "end_time"]) {
            if (data[field] != null && typeof data[field] !== "string") fail(`fältet ${field} har ett ogiltigt format.`);
        }
        if ((data.latitude == null) !== (data.longitude == null)
            || data.latitude != null && (typeof data.latitude !== "number" || !Number.isFinite(data.latitude) || Math.abs(data.latitude) > 90)
            || data.longitude != null && (typeof data.longitude !== "number" || !Number.isFinite(data.longitude) || Math.abs(data.longitude) > 180)) {
            fail("koordinaterna har ett ogiltigt format.");
        }
        if (data.experience && data.after_notes && data.experience !== data.after_notes) fail("erfarenheter i äldre och nyare format skiljer sig.");
        list(data.departments, "Avdelningarna", value => departments.includes(value));
        validateParticipants(data.participants, "Deltagarantalet");
        if (data.participant_days != null) {
            if (!object(data.participant_days)) fail("Deltagarantal per dag har ett ogiltigt format.");
            for (const [day, participants] of Object.entries(data.participant_days)) {
                if (!date(day) || day < row.start_date || day > row.end_date) fail("ett deltagarantal ligger utanför datumintervallet.");
                validateParticipants(participants, "Deltagarantalet per dag");
            }
        }
        const ids = new Set();
        const missing = [];
        const checks = new Map();
        const detached = new Set();
        const resolve = (table, id, entry, alias = "") => {
            if (typeof id !== "string" || !id) fail("en koppling saknar giltigt ID.");
            const mapping = table === "aktiviteter" ? activities : recipes;
            if (mapping.has(id)) return mapping.get(id);
            if (referenceState(table, id, source) === "existing") {
                checks.set(`${table}:${id}`, { table, row: source.data.tables[table].find(item => item.id === id) });
                return id;
            }
            const label = table === "aktiviteter" ? "aktivitet" : "recept";
            missing.push(`${entry.title || "Programpunkt"}: ${label} ${id}${alias ? ` (${alias})` : ""}`);
            if (table === "aktiviteter") detached.add(entry.id);
            return "";
        };
        for (const entry of data.agenda) {
            allowed(entry, ["id", "date", "time", "end_time", "kind", "participants_override", "leaders_only", "meal_type",
                "source_type", "source_id", "recipe_ids", "campfire_items", "recipe_aliases", "shared", "departments",
                "excluded_departments", "title", "responsible", "notes", "materials"], "En programpunkt");
            if (typeof entry.id !== "string" || !entry.id || ids.has(entry.id) || typeof entry.title !== "string" || !entry.title.trim()
                || !date(entry.date) || entry.date < row.start_date || entry.date > row.end_date
                || !["meal", "activity", "program", "campfire"].includes(entry.kind)
                || entry.recipe_ids != null && !Array.isArray(entry.recipe_ids)
                || entry.recipe_aliases != null && !object(entry.recipe_aliases)) fail("en programpunkt har ett ogiltigt format.");
            for (const field of ["title", "responsible", "notes", "meal_type"]) {
                if (entry[field] != null && !text(entry[field])) fail(`en programpunkt har ett ogiltigt fält: ${field}.`);
            }
            for (const field of ["time", "end_time", "source_type", "source_id"]) {
                if (entry[field] != null && typeof entry[field] !== "string") fail(`en programpunkt har ett ogiltigt fält: ${field}.`);
            }
            if (entry.shared != null && typeof entry.shared !== "boolean" || entry.leaders_only != null && typeof entry.leaders_only !== "boolean") {
                fail("en programpunkt har ogiltiga inställningar.");
            }
            if (entry.kind === "meal" && entry.leaders_only || entry.kind !== "meal" && entry.meal_type) {
                fail("en programpunkt har inställningar som inte stöds för dess typ.");
            }
            list(entry.departments, "Programpunktens avdelningar", value => departments.includes(value));
            list(entry.excluded_departments, "Programpunktens undantagna avdelningar", value => departments.includes(value));
            list(entry.materials, "Programpunktens material", value => text(value) && Boolean(value));
            if (entry.kind !== "meal" && entry.participants_override != null) fail("en deltagaravvikelse gäller inte en måltid.");
            validateParticipants(entry.participants_override, "Måltidens deltagarantal");
            ids.add(entry.id);
            const aliases = entry.recipe_aliases || {};
            const originalIds = entry.recipe_ids || (entry.kind === "meal" && entry.source_type === "recipe" && entry.source_id ? [entry.source_id] : []);
            if (new Set(originalIds).size !== originalIds.length || Object.entries(aliases).some(([id, value]) => !originalIds.includes(id) || !text(value) || !value)) {
                fail("receptkopplingarna är ogiltiga.");
            }
            const remapped = new Map();
            for (const id of originalIds) {
                const mapped = resolve("kokbok_recept", id, entry, aliases[id] || "");
                if (mapped) remapped.set(id, mapped);
            }
            entry.recipe_ids = [...remapped.values()];
            entry.recipe_aliases = Object.fromEntries(Object.entries(aliases).filter(([id]) => remapped.has(id)).map(([id, value]) => [remapped.get(id), value]));
            if (entry.source_id) {
                if (!["activity", "recipe"].includes(entry.source_type)) fail("en koppling har okänd typ.");
                const mapped = entry.source_type === "recipe" && remapped.has(entry.source_id)
                    ? remapped.get(entry.source_id) : resolve(entry.source_type === "recipe" ? "kokbok_recept" : "aktiviteter", entry.source_id, entry);
                entry.source_id = mapped;
                if (!mapped) entry.source_type = "";
            } else if (entry.source_type) {
                fail("en koppling saknar ID.");
            }
            if (entry.campfire_items != null) {
                if (!Array.isArray(entry.campfire_items) || entry.kind !== "campfire" && entry.campfire_items.length) fail("lägerbålets innehåll har ett ogiltigt format.");
                const songIds = new Set();
                entry.campfire_items.forEach(song => {
                    allowed(song, ["id", "title"], "En lägerbålspost");
                    if (!text(song.id) || !song.id || !text(song.title) || !song.title || songIds.has(song.id)) fail("lägerbålet innehåller en ogiltig eller dubbel post.");
                    songIds.add(song.id);
                });
            }
        }
        if (data.equipment != null) {
            allowed(data.equipment, ["items", "tents_by_department", "excluded_activity_materials"], "Utrustningen");
            if (data.equipment.items != null && !Array.isArray(data.equipment.items)) fail("utrustningen har ett ogiltigt format.");
            if (Array.isArray(data.equipment.items)) data.equipment.items.forEach(item => {
                allowed(item, ["id", "name", "scope", "department", "agenda_id"], "En utrustningspost");
                if (!text(item.name) || !item.name || !["general", "kitchen", "department", "agenda"].includes(item.scope)
                    || item.scope === "department" && !departments.includes(item.department)
                    || item.scope === "agenda" && !ids.has(item.agenda_id)
                    || item.agenda_id && !ids.has(item.agenda_id)) fail("en utrustningspost har ett ogiltigt format.");
            });
            if (data.equipment.tents_by_department != null) {
                if (!object(data.equipment.tents_by_department)) fail("tältfördelningen har ett ogiltigt format.");
                for (const [department, tents] of Object.entries(data.equipment.tents_by_department)) {
                    if (!departments.includes(department) || !(data.departments ?? departments).includes(department)) fail("tältfördelningen har ett ogiltigt format.");
                    if (Array.isArray(tents)) {
                        list(tents, "En tältfördelning", value => ["3-manna", "4-manna", "Y-Tält", "Militärtält"].includes(value));
                        continue;
                    }
                    allowed(tents, ["3-manna", "4-manna", "Y-Tält", "Militärtält"], "En tältfördelning");
                    if (Object.values(tents).some(value => !Number.isSafeInteger(value) || value <= 0)) fail("en tältfördelning har ett ogiltigt antal.");
                }
            }
            if (data.equipment.excluded_activity_materials != null && !Array.isArray(data.equipment.excluded_activity_materials)) fail("materialundantagen har ett ogiltigt format.");
            if (Array.isArray(data.equipment.excluded_activity_materials)) {
                data.equipment.excluded_activity_materials = data.equipment.excluded_activity_materials.filter(item => {
                    allowed(item, ["agenda_id", "index"], "Ett materialundantag");
                    if (!ids.has(item.agenda_id) || !Number.isSafeInteger(item.index) || item.index < 0) fail("ett materialundantag saknar giltig programpunkt eller index.");
                    if (!detached.has(item.agenda_id)) return true;
                    missing.push(`Materialundantag för programpunkt ${item.agenda_id}: index ${item.index}`);
                    return false;
                });
            }
        }
        if (data.checklist != null && !Array.isArray(data.checklist)) fail("checklistan har ett ogiltigt format.");
        if (Array.isArray(data.checklist)) data.checklist.forEach(item => {
            allowed(item, ["id", "text", "done"], "En uppgift");
            if (!text(item.text) || !item.text || typeof item.done !== "boolean") fail("en uppgift har ett ogiltigt format.");
        });
        if (data.responsibilities != null && !Array.isArray(data.responsibilities)) fail("ansvarsposterna har ett ogiltigt format.");
        if (Array.isArray(data.responsibilities)) data.responsibilities.forEach(item => {
            allowed(item, ["id", "person", "role", "role_description", "description"], "En ansvarspost");
            if (["person", "role", "role_description", "description"].some(field => item[field] != null && !text(item[field]))
                || !item.person && !item.role && !item.description) fail("en ansvarspost har ett ogiltigt format.");
        });
        const agendaIds = new Map(data.agenda.map(entry => [entry.id, crypto.randomUUID()]));
        data.agenda.forEach(entry => { entry.id = agendaIds.get(entry.id); });
        (data.equipment?.items || []).forEach(item => {
            item.id = crypto.randomUUID();
            if (item.agenda_id) item.agenda_id = agendaIds.get(item.agenda_id);
        });
        (data.equipment?.excluded_activity_materials || []).forEach(item => { item.agenda_id = agendaIds.get(item.agenda_id); });
        (data.checklist || []).forEach(item => { item.id = crypto.randomUUID(); });
        (data.responsibilities || []).forEach(item => { item.id = crypto.randomUUID(); });
        if (missing.length) data.notes = `${typeof data.notes === "string" && data.notes ? `${data.notes}\n\n` : ""}Olösta kopplingar från säkerhetskopian:\n${[...new Set(missing)].map(item => `- ${item}`).join("\n")}`;
        data.id = copy.id;
        data.title = markedName;
        data.share_token = null;
        for (const field of ["created_by", "created_by_name", "updated_by_name", "local_kar_id", "local_only", "keep_local", "updated_at"]) delete data[field];
        data._backup_reference_checks = [...checks.values()];
        copy.title = markedName;
        copy.share_token = null;
    }

    function markedNote(row) {
        const source = String(payload.data.kar.namn || payload.data.kar.id).replace(/[\r\n]+/g, " ");
        const date = typeof payload.exported_at === "string" && /^\d{4}-\d{2}-\d{2}/.test(payload.exported_at)
            ? payload.exported_at.slice(0, 10) : "okänt datum";
        return `[Från säkerhetskopia: ${source}, ${date}]\n\n${row.note}`;
    }

    function noteTarget(row, index) {
        const target = noteTargets.has(index) ? noteTargets.get(index)
            : selectedBadge(row.badge_id) ? null : comparison?.notes?.standard.has(row.badge_id) ? row.badge_id : "";
        return target === null && !selectedBadge(row.badge_id) ? "" : target;
    }

    function noteEligible(row, target) {
        return Boolean(comparison?.notes && (target === null ? selectedBadge(row.badge_id) : comparison.notes.badges.has(target))
            && typeof row.note === "string" && row.note.trim()
            && (target === null || !comparison.notes.existing.has(target)));
    }

    function linkResolution(row, index) {
        const badgeData = comparison?.notes;
        const badge = linkBadgeTargets.has(index) ? linkBadgeTargets.get(index)
            : selectedBadge(row.badge_id) ? null : badgeData?.standard.has(row.badge_id) ? row.badge_id : "";
        let activity = linkActivityTargets.get(index);
        if (activity === undefined) {
            const state = referenceState("aktiviteter", row.activity_id);
            const original = payload.data.tables.aktiviteter.find(item => item.id === row.activity_id);
            const current = comparison?.linkActivities?.get(row.activity_id);
            activity = state === "copy" ? null : state === "existing"
                && current?.kar_id === comparison?.target.tables.aktiviteter.byId.get(row.activity_id)?.kar_id
                && sameReference(original, current) ? row.activity_id : "";
        }
        let reason = "";
        if (typeof row.badge_id !== "string" || !row.badge_id || typeof row.activity_id !== "string" || !row.activity_id) {
            reason = "kopplingen saknar giltiga ID:n";
        } else if (!badgeData) {
            reason = "märkena kunde inte jämföras";
        } else if (badge === null ? !selectedBadge(row.badge_id) : !badge || !badgeData.badges.has(badge)) {
            reason = "välj ett aktivt målmärke";
        } else if (activity === null && referenceState("aktiviteter", row.activity_id) !== "copy") {
            reason = "aktiviteten är inte längre vald för kopiering";
        } else if (activity !== null && (!activity || !comparison?.linkActivities?.has(activity))) {
            reason = comparison?.linkActivityError ? "målaktiviteten kunde inte kontrolleras" : "välj en befintlig målaktivitet";
        }
        const existing = !reason && badge !== null && activity !== null
            && comparison.linkPairs.has(JSON.stringify([badge, activity]));
        return { badge, activity, reason, existing };
    }

    function linkDescription(row) {
        const badge = payload.data.tables.custom_badges.find(item => item.id === row.badge_id)
            || comparison?.notes?.badges.get(row.badge_id);
        const activity = payload.data.tables.aktiviteter.find(item => item.id === row.activity_id)
            || comparison?.linkActivities?.get(row.activity_id);
        return `${badge?.namn || row.badge_id} (${row.badge_id}) – ${activity?.namn || row.activity_id} (${row.activity_id})`;
    }

    function appendTargetOptions(select, targets, kind, prefix, selectedId) {
        const shorten = (value, limit) => {
            const characters = Array.from(value);
            return characters.length > limit ? `${characters.slice(0, limit).join("")}…` : value;
        };
        const shortId = id => id.length > 18 ? `${id.slice(0, 9)}…${id.slice(-6)}` : id;
        const labels = new Map();
        [...(targets?.values() || [])].sort((a, b) => a.namn.localeCompare(b.namn, "sv")).forEach(target => {
            const option = document.createElement("option");
            option.value = `${prefix}${target.id}`;
            option.title = `${target.namn} (${target.id}${kind === "aktivitet" ? `, kår ${target.kar_id}` : ""})`;
            option.ariaLabel = option.title;
            const base = `${shorten(target.namn, 36)} (${shortId(target.id)}${kind === "aktivitet" ? `, kår ${shortId(target.kar_id)}` : ""})`;
            const count = (labels.get(base) || 0) + 1;
            labels.set(base, count);
            option.textContent = count > 1 ? `${base} [${count}]` : base;
            if (target.id === selectedId) select.title = option.title;
            select.appendChild(option);
        });
    }

    function renderLink(card, row, index) {
        const resolved = linkResolution(row, index);
        const badgeLabel = document.createElement("label");
        badgeLabel.className = "backup-viewer-target";
        badgeLabel.textContent = "Målmärke: ";
        const badgeSelect = document.createElement("select");
        badgeSelect.id = `backupLinkBadge${index}`;
        const badgeEmpty = document.createElement("option");
        badgeEmpty.value = "";
        badgeEmpty.textContent = "Välj befintligt märke";
        badgeSelect.appendChild(badgeEmpty);
        if (selectedBadge(row.badge_id)) {
            const option = document.createElement("option");
            option.value = "copy";
            option.textContent = "Ny kopia av valt märke";
            badgeSelect.appendChild(option);
        }
        appendTargetOptions(badgeSelect, comparison?.notes?.badges, "märke", "", resolved.badge);
        badgeSelect.value = resolved.badge === null ? "copy" : resolved.badge;
        badgeSelect.disabled = busy || Boolean(pending) || !comparison?.notes;
        badgeSelect.addEventListener("change", () => {
            linkBadgeTargets.set(index, badgeSelect.value === "copy" ? null : badgeSelect.value);
            render();
            document.getElementById(`backupLinkBadge${index}`)?.focus();
        });
        badgeLabel.appendChild(badgeSelect);
        card.appendChild(badgeLabel);

        const activityLabel = document.createElement("label");
        activityLabel.className = "backup-viewer-target";
        activityLabel.textContent = "Målaktivitet: ";
        const activitySelect = document.createElement("select");
        activitySelect.id = `backupLinkActivity${index}`;
        const empty = document.createElement("option");
        empty.value = "";
        empty.textContent = "Välj befintlig aktivitet";
        activitySelect.appendChild(empty);
        if (referenceState("aktiviteter", row.activity_id) === "copy") {
            const option = document.createElement("option");
            option.value = "copy";
            option.textContent = "Ny kopia av vald aktivitet";
            activitySelect.appendChild(option);
        }
        appendTargetOptions(activitySelect, comparison?.linkActivities, "aktivitet", "id:", resolved.activity);
        activitySelect.value = resolved.activity === null ? "copy" : resolved.activity ? `id:${resolved.activity}` : "";
        activitySelect.disabled = busy || Boolean(pending) || !comparison;
        activitySelect.addEventListener("change", () => {
            linkActivityTargets.set(index, activitySelect.value === "copy" ? null : activitySelect.value.slice(3));
            render();
            document.getElementById(`backupLinkActivity${index}`)?.focus();
        });
        activityLabel.appendChild(activitySelect);
        card.appendChild(activityLabel);

        const match = document.createElement("p");
        match.className = "backup-viewer-match";
        const label = document.createElement("span");
        const state = resolved.reason ? "uncertain" : resolved.existing ? "same" : "missing";
        label.className = `backup-viewer-match-label backup-viewer-match-label--${state}`;
        label.textContent = resolved.reason ? `Olöst – ${resolved.reason}` : resolved.existing
            ? "Finns redan i kåren – hoppas över" : "Kan importeras";
        match.appendChild(label);
        card.appendChild(match);
    }

    function renderPlanningTargets(card, row) {
        const refs = planningReferences(row);
        for (const [kind, ids] of [["märke", refs.badges], ["aktivitet", refs.activities]]) {
            for (const id of ids) {
                const label = document.createElement("label");
                label.className = "backup-viewer-target";
                const original = kind === "märke"
                    ? payload.data.tables.custom_badges.find(item => item.id === id) || comparison?.notes?.badges.get(id)
                    : payload.data.tables.aktiviteter.find(item => item.id === id) || comparison?.linkActivities?.get(id);
                label.textContent = `${kind === "märke" ? "Målmärke" : "Målaktivitet"} för ${original?.namn ? `${original.namn} (${id})` : id}: `;
                const select = document.createElement("select");
                const empty = document.createElement("option");
                empty.value = "";
                empty.textContent = "Lämna olöst";
                select.appendChild(empty);
                if (kind === "aktivitet" && referenceState("aktiviteter", id) === "copy" || kind === "märke" && selectedBadge(id)) {
                    const option = document.createElement("option");
                    option.value = "copy";
                    option.textContent = kind === "märke" ? "Ny kopia av valt märke" : "Ny kopia av vald aktivitet";
                    select.appendChild(option);
                }
                const targets = kind === "märke" ? comparison?.notes?.badges : comparison?.linkActivities;
                const value = kind === "märke" ? planningBadgeTarget(id) : planningActivityTarget(id);
                appendTargetOptions(select, targets, kind, "id:", value);
                select.value = value === null ? "copy" : value ? `id:${value}` : "";
                select.disabled = busy || Boolean(pending) || !targets;
                select.addEventListener("change", () => {
                    const target = select.value === "copy" ? null : select.value ? select.value.slice(3) : "";
                    (kind === "märke" ? planningBadgeTargets : planningActivityTargets).set(id, target);
                    render();
                });
                label.appendChild(select);
                card.appendChild(label);
            }
        }
    }

    function renderNote(card, row, index) {
        const noteData = comparison?.notes;
        const target = noteTarget(row, index);
        const label = document.createElement("label");
        label.className = "backup-viewer-target";
        label.textContent = "Målmärke: ";
        const select = document.createElement("select");
        const empty = document.createElement("option");
        empty.value = "";
        empty.textContent = noteData ? "Välj befintligt märke" : "Jämförelsen krävs";
        select.appendChild(empty);
        if (selectedBadge(row.badge_id)) {
            const option = document.createElement("option");
            option.value = "copy";
            option.textContent = "Ny kopia av valt märke";
            select.appendChild(option);
        }
        appendTargetOptions(select, noteData?.badges, "märke", "", target);
        select.value = target === null ? "copy" : target;
        select.disabled = busy || Boolean(pending) || !noteData;
        select.addEventListener("change", () => {
            noteTargets.set(index, select.value === "copy" ? null : select.value);
            selected.delete(key("badge_notes", index));
            render();
        });
        label.appendChild(select);
        card.appendChild(label);

        const match = document.createElement("p");
        match.className = "backup-viewer-match";
        const statusLabel = document.createElement("span");
        let state = "pending";
        let message = "Jämförelsen krävs";
        const existing = noteData?.existing.get(target);
        if (typeof row.note !== "string" || !row.note.trim()) {
            state = "error";
            message = "Anteckningen saknar giltig text och kan inte importeras";
        } else if (noteData && target === "") {
            state = "uncertain";
            message = "Välj ett målmärke";
            const original = payload.data.tables.custom_badges.find(badge => badge.id === row.badge_id);
            const suggestions = typeof original?.namn === "string" && [...noteData.badges.values()].filter(badge =>
                badge.namn.trim().toLocaleLowerCase("sv") === original.namn.trim().toLocaleLowerCase("sv"));
            if (suggestions?.length) message += ` · namnförslag: ${suggestions.map(badge => badge.namn).join(", ")}`;
        } else if (noteData && target !== null && !noteData.badges.has(target)) {
            state = "error";
            message = "Målmärket saknas eller är inaktivt";
        } else if (noteData && existing) {
            const same = existing.note === row.note || existing.note === markedNote(row);
            state = same ? "same" : "different";
            message = same ? "Samma text – importeras inte" : "Annan text – importeras inte";
        } else if (noteData && (target === null || target)) {
            state = "missing";
            message = "Anteckning saknas – kan importeras";
        } else if (comparison?.noteError) {
            state = "error";
            message = "Märkesanteckningarna kunde inte jämföras";
        }
        statusLabel.className = `backup-viewer-match-label backup-viewer-match-label--${state}`;
        statusLabel.textContent = message;
        match.appendChild(statusLabel);
        card.appendChild(match);
        const provenance = document.createElement("p");
        provenance.className = "auth-note";
        provenance.textContent = `Vid import märks texten: ${markedNote({ note: "" }).trim()}`;
        card.appendChild(provenance);
        if (existing) {
            const diff = document.createElement("div");
            diff.className = "backup-viewer-diff";
            const table = document.createElement("table");
            const head = document.createElement("tr");
            const values = document.createElement("tr");
            for (const [heading, value] of [["Säkerhetskopia", row.note], ["Kåren", existing.note]]) {
                const th = document.createElement("th");
                th.scope = "col";
                th.textContent = heading;
                head.appendChild(th);
                const td = document.createElement("td");
                const pre = document.createElement("pre");
                pre.textContent = typeof value === "string" ? value : "(ogiltig text)";
                td.appendChild(pre);
                values.appendChild(td);
            }
            table.appendChild(head);
            table.appendChild(values);
            diff.appendChild(table);
            card.appendChild(diff);
        }
    }

    function warnings() {
        const messages = [];
        const tables = payload.data.tables;
        const activities = new Map(chosen("aktiviteter").map(row => [row.id, name(row, "aktivitet")]));
        const recipes = new Map(chosen("kokbok_recept").map(row => [row.id, name(row, "recept")]));
        const badges = new Map(chosen("custom_badges").map(row => [row.id, row]));
        for (const badge of badges.values()) {
            if (typeof badge.namn !== "string" || !badge.namn.trim()) {
                messages.push("Ett valt märke saknar giltigt namn och kan inte importeras.");
                continue;
            }
            const copyName = window.GTScoutKarBackupDiff.copyName(badge.namn, "custom_badges").name;
            const conflict = [...badges.values()].filter(row => typeof row.namn === "string" && row.namn.trim()
                && window.GTScoutKarBackupDiff.copyName(row.namn, "custom_badges").name === copyName).length > 1
                || [...(comparison?.target?.tables.custom_badges.byId.values() || [])].some(row => row.namn === copyName);
            if (conflict) messages.push(`Märket "${badge.namn}": namnet "${copyName}" används redan av ett aktivt eller inaktivt märke. Importen kan inte genomföras.`);
            if (badge.is_active === false) messages.push(`Märket "${badge.namn}" är inaktivt och kopieras som inaktivt. Kopplingar kan inte riktas till den inaktiva kopian.`);
            if (tables.scout_badges.some(row => row.badge_id === badge.id)) {
                messages.push(`Märket "${badge.namn}": scouternas märkesstatus följer inte med.`);
            }
        }
        tables.badge_notes.forEach((row, index) => {
            if (badges.has(row.badge_id) && !selected.has(key("badge_notes", index))) {
                messages.push(`Märket "${badges.get(row.badge_id).namn}": märkesanteckningen följer inte med om den inte väljs.`);
            }
        });
        tables.badge_activities.forEach((link, index) => {
            if (selected.has(key("badge_activities", index))) {
                const resolved = linkResolution(link, index);
                if (resolved.reason) messages.push(`Märkes- och aktivitetskopplingen ${linkDescription(link)} hoppas över: ${resolved.reason}.`);
            } else if (activities.has(link.activity_id)) {
                messages.push(`Aktiviteten "${activities.get(link.activity_id)}": kopplingen till märket ${link.badge_id} följer inte med.`);
            } else if (badges.has(link.badge_id)) {
                messages.push(`Märket "${badges.get(link.badge_id).namn}": kopplingen till aktiviteten ${link.activity_id} följer inte med.`);
            }
        });
        tables.planeringar.forEach((row, index) => {
            if (selected.has(key("planeringar", index))) return;
            planningReferences(row).badges.forEach(id => {
                if (badges.has(id)) messages.push(`Märket "${badges.get(id).namn}": kopplingen i planeringen "${name(row, "planering")}" följer inte med.`);
            });
            const data = row.data || {};
            const refs = new Set(Array.isArray(data.activities) ? data.activities : []);
            (Array.isArray(data.meetings) ? data.meetings : []).forEach(meeting => {
                for (const field of ["activities", "games"]) {
                    (Array.isArray(meeting?.[field]) ? meeting[field] : []).forEach(id => refs.add(id));
                }
            });
            refs.forEach(id => {
                if (activities.has(id)) messages.push(`Aktiviteten "${activities.get(id)}": kopplingen i planeringen "${name(row, "planering")}" följer inte med.`);
            });
        });
        const plannings = chosen("planeringar");
        if (plannings.length) {
            messages.push("Importerande administratör blir ägare. Delningslänkar och lokala avprickningar följer inte med. Möten kan skapa nya händelser i synkade årshjul.");
            messages.push("Stäng eller ladda om gamla planeringsflikar före importen. En gammal flik som sparar kan annars radera nya planeringar (bugg #116).");
            plannings.forEach(row => {
                const refs = planningReferences(row);
                const unresolved = [
                    ...[...refs.badges].filter(id => planningBadgeTarget(id) === "").map(id => `märke ${id}`),
                    ...[...refs.activities].filter(id => planningActivityTarget(id) === "").map(id => `aktivitet ${id}`),
                    ...[...refs.arrangements].filter(id => referenceState("arrangemang", id) === "unresolved").map(id => `arrangemang ${id}`)
                ];
                if (unresolved.length) messages.push(`Planeringen "${name(row, "planering")}": ${unresolved.join(", ")} kan inte kopplas säkert. Uppgifterna sparas i planeringens anteckningar.`);
                const meetings = Array.isArray(row.data?.meetings) ? row.data.meetings : [];
                if (meetings.some(meeting => [["activities", "activityResponsible"], ["games", "gameResponsible"]].some(([field, responsible]) => {
                    const ids = Array.isArray(meeting?.[field]) ? meeting[field] : [];
                    const values = meeting?.[responsible];
                    return typeof values === "string" ? Boolean(values && !ids.length)
                        : values && typeof values === "object" && !Array.isArray(values)
                            && Object.keys(values).some(id => !ids.includes(id) && values[id]);
                }))) {
                    messages.push(`Planeringen "${name(row, "planering")}": ansvariga utan kopplad aktivitet eller lek sparas i planeringens anteckningar.`);
                }
                for (const [kind, ids, targetFor] of [
                    ["märken", refs.badges, planningBadgeTarget], ["aktiviteter", refs.activities, planningActivityTarget]
                ]) {
                    const targets = new Set();
                    const duplicate = [...ids].some(id => {
                        const target = targetFor(id);
                        const value = target === null ? `copy:${id}` : target;
                        if (!value) return false;
                        if (targets.has(value)) return true;
                        targets.add(value);
                        return false;
                    });
                    if (duplicate) messages.push(`Planeringen "${name(row, "planering")}": flera ${kind} har samma mål. Kopplingar som kolliderar beskrivs i planeringens anteckningar.`);
                }
            });
        }
        tables.arrangemang.forEach((row, index) => {
            if (selected.has(key("arrangemang", index))) return;
            const refs = new Set();
            (Array.isArray(row.data?.agenda) ? row.data.agenda : []).forEach(entry => {
                if (entry?.source_type === "activity" && activities.has(entry.source_id)) refs.add(`aktiviteten "${activities.get(entry.source_id)}"`);
                if (entry?.source_type === "recipe" && recipes.has(entry.source_id)) refs.add(`receptet "${recipes.get(entry.source_id)}"`);
                (Array.isArray(entry?.recipe_ids) ? entry.recipe_ids : []).forEach(id => {
                    if (recipes.has(id)) refs.add(`receptet "${recipes.get(id)}"`);
                });
            });
            refs.forEach(ref => messages.push(`Kopplingen mellan ${ref} och arrangemanget "${name(row, "arrangemang")}" följer inte med.`));
        });
        const arrangements = chosen("arrangemang");
        if (arrangements.length) {
            messages.push("Importerade arrangemang kan automatiskt skapa nya händelser i årshjul som synkar arrangemang.");
            arrangements.forEach(row => {
                const unresolved = new Set(arrangementReferences(row)
                    .filter(ref => referenceState(ref.table, ref.id) === "unresolved")
                    .map(ref => `${ref.table === "aktiviteter" ? "aktivitet" : "recept"} ${ref.id}`));
                if (unresolved.size) messages.push(`Arrangemanget "${name(row, "arrangemang")}": ${[...unresolved].join(", ")} kan inte kopplas säkert. Information om de olösta kopplingarna sparas i arrangemangets anteckningar.`);
                const songIds = new Set((songs || []).map(song => song.id));
                for (const entry of Array.isArray(row.data?.agenda) ? row.data.agenda : []) {
                    for (const song of Array.isArray(entry?.campfire_items) ? entry.campfire_items : []) {
                        if (song?.id && !window.GTScoutSongCatalog.isCustomId(song.id) && (songError || !songIds.has(song.id))) {
                            messages.push(`Arrangemanget "${name(row, "arrangemang")}": sången "${song.title || song.id}" kunde inte verifieras; den sparade titeln behålls.`);
                        }
                    }
                }
            });
        }
        const campfires = chosen("planerade_lagerbal");
        if (campfires.length) {
            messages.push("Sångbibliotekets innehåll ingår inte i säkerhetskopian. Listornas titlar och egna inslag kopieras.");
            if (songError) {
                messages.push("Sångbiblioteket kunde inte kontrolleras. Kontrollera listornas sånger efter importen.");
            } else if (songs) {
                const ids = new Set(songs.map(song => song.id));
                campfires.forEach(row => {
                    (Array.isArray(row.data?.items) ? row.data.items : []).forEach(item => {
                        if (item?.id && !window.GTScoutSongCatalog.isCustomId(item.id) && !ids.has(item.id)) {
                            messages.push(`Lägerbålet "${name(row, "lägerbål")}": sången "${item.title || item.id}" saknas i biblioteket; bara titeln och referensen kopieras.`);
                        }
                    });
                });
            }
        }
        const wheels = chosen("arshjul");
        if (wheels.length) {
            messages.push(...wheelWarnings(wheels));
            messages.push("Kårens standardårshjul ändras inte. Om inget standardhjul är valt kan ett nytt hjul bli det första alfabetiskt.");
        }
        return messages;
    }

    function renderWarnings() {
        const messages = warnings();
        elements.warningList.replaceChildren();
        messages.forEach(message => {
            const item = document.createElement("li");
            item.textContent = message;
            elements.warningList.appendChild(item);
        });
        elements.warnings.hidden = !messages.length;
    }

    function updateControls() {
        const locked = busy || Boolean(pending);
        elements.file.disabled = locked;
        elements.compare.disabled = busy || comparing || !payload;
        elements.selectAll.disabled = locked || !payload;
        elements.clear.disabled = locked || !selected.size;
        elements.import.disabled = busy || (!pending && !selected.size);
        elements.import.textContent = pending ? "Försök bekräfta importen igen" : "Importera valda poster";
        elements.abandon.hidden = !pending;
        elements.abandon.disabled = busy;
        elements.groups.querySelectorAll("input[type=checkbox]").forEach(input => { input.disabled = locked || input.noteEligible === false; });
        elements.count.textContent = `${selected.size} poster valda. Receptkategorier följer automatiskt med sina recept.`;
    }

    function renderComparison(card, row, table) {
        const container = document.createElement("p");
        container.className = "backup-viewer-match";
        const text = document.createElement("span");
        let state;
        if (!comparison) {
            text.textContent = comparisonState === "error" ? "Kunde inte jämföras" : "Inte jämförd";
            state = comparisonState === "error" ? "error" : "pending";
            text.className = `backup-viewer-match-label backup-viewer-match-label--${state}`;
            container.appendChild(text);
            card.appendChild(container);
            return;
        }
        const result = window.GTScoutKarBackupDiff.compare(row, table, comparison.sourceCategories, comparison.target);
        if (result.match === "none") {
            text.textContent = "Ingen match hittad";
            state = "missing";
        } else if (result.match === "unknown") {
            text.textContent = "Osäker match – namn saknas";
            state = "uncertain";
        } else if (result.match === "multiple") {
            text.textContent = `Osäker match – ${result.candidates.length} poster med samma namn`;
            state = "uncertain";
        } else {
            const different = result.candidates[0].differences.length > 0;
            text.textContent = `${different ? "Skillnader" : "Samma innehåll"} · ${result.match === "id" ? "samma ID" : "möjlig match på namn"}`;
            state = result.match === "name" ? "uncertain" : different ? "different" : "same";
        }
        text.className = `backup-viewer-match-label backup-viewer-match-label--${state}`;
        container.appendChild(text);
        card.appendChild(container);
        result.candidates.forEach(candidate => {
            const detail = document.createElement("details");
            const summary = document.createElement("summary");
            summary.textContent = `Jämför med ${name(candidate.row, table)} (ID: ${candidate.row.id})`;
            detail.appendChild(summary);
            let rendered = false;
            detail.addEventListener("toggle", () => {
                if (!detail.open || rendered) return;
                rendered = true;
                if (!candidate.differences.length) {
                    const message = document.createElement("p");
                    message.textContent = "Inga skillnader i de jämförda fälten.";
                    detail.appendChild(message);
                    return;
                }
                const wrapper = document.createElement("div");
                wrapper.className = "backup-viewer-diff";
                const tableElement = document.createElement("table");
                const header = document.createElement("tr");
                ["Fält", "Säkerhetskopia", "Kåren"].forEach(value => {
                    const th = document.createElement("th");
                    th.scope = "col";
                    th.textContent = value;
                    header.appendChild(th);
                });
                const head = document.createElement("thead");
                head.appendChild(header);
                tableElement.appendChild(head);
                const body = document.createElement("tbody");
                candidate.differences.forEach(difference => {
                    const tr = document.createElement("tr");
                    const field = document.createElement("th");
                    field.scope = "row";
                    field.textContent = Object.prototype.hasOwnProperty.call(FIELD_LABELS, difference.field)
                        ? FIELD_LABELS[difference.field] : difference.field;
                    tr.appendChild(field);
                    for (const value of [difference.source, difference.target]) {
                        const cell = document.createElement("td");
                        const pre = document.createElement("pre");
                        pre.textContent = value === undefined ? "(fältet saknas)"
                            : value === null ? "(null)"
                            : typeof value === "string" ? value || "(tom text)"
                            : JSON.stringify(value, null, 2);
                        cell.appendChild(pre);
                        tr.appendChild(cell);
                    }
                    body.appendChild(tr);
                });
                tableElement.appendChild(body);
                wrapper.appendChild(tableElement);
                detail.appendChild(wrapper);
            });
            card.appendChild(detail);
        });
    }

    async function refreshComparison() {
        if (!payload || !savedContext || comparing || busy) return;
        const saved = savedContext;
        const revision = ++comparisonRevision;
        comparison = null;
        comparing = true;
        comparisonState = "loading";
        elements.compareStatus.textContent = "Hämtar kårens sparade uppgifter...";
        render();
        try {
            const source = window.GTScoutKarBackupDiff.index(payload.data, payload.data.kar.id);
            const { data, error } = await saved.client.rpc("export_kar_backup");
            if (revision !== comparisonRevision) return;
            requireCurrent(saved);
            if (error) {
                if (error.code === "PGRST202") throw new Error("Backupfunktionen saknas i databasen. Kör db/kar-backup.sql.");
                throw error;
            }
            comparison = { sourceCategories: source.categories, target: window.GTScoutKarBackupDiff.index(data, saved.karId) };
            if (payload.data.tables.badge_notes.length || payload.data.tables.badge_activities.length || payload.data.tables.planeringar.length) {
                try {
                    const response = await fetch("data/marken.json");
                    if (!response.ok) throw new Error("Märkeskatalogen kunde inte hämtas.");
                    const standardRows = await response.json();
                    requireCurrent(saved);
                    if (revision !== comparisonRevision) return;
                    if (!Array.isArray(standardRows) || !Array.isArray(data.tables.custom_badges)
                        || !Array.isArray(data.tables.badge_notes)) throw new Error("Märken eller anteckningar saknas i svaret.");
                    const standard = new Set();
                    const badges = new Map();
                    for (const badge of standardRows) {
                        if (typeof badge?.id !== "string" || !badge.id || typeof badge.namn !== "string" || badges.has(badge.id)) {
                            throw new Error("Märkeskatalogen har ett ogiltigt format.");
                        }
                        standard.add(badge.id);
                        badges.set(badge.id, badge);
                    }
                    for (const badge of data.tables.custom_badges) {
                        if (badge?.kar_id !== saved.karId || typeof badge.id !== "string" || !badge.id
                            || typeof badge.namn !== "string" || typeof badge.is_active !== "boolean" || badges.has(badge.id)) {
                            throw new Error("Kårens märken har ett ogiltigt format.");
                        }
                        if (badge.is_active) badges.set(badge.id, badge);
                    }
                    const existing = new Map();
                    for (const row of data.tables.badge_notes) {
                        if (row?.kar_id !== saved.karId || typeof row.badge_id !== "string"
                            || typeof row.note !== "string" || existing.has(row.badge_id)) {
                            throw new Error("Kårens anteckningar har ett ogiltigt format.");
                        }
                        existing.set(row.badge_id, row);
                    }
                    comparison.notes = { standard, badges, existing };
                } catch (error) {
                    if (revision !== comparisonRevision || !current(saved)) return;
                    console.error("Kunde inte jämföra märkesanteckningar", error);
                    comparison.noteError = error;
                }
            }
            if (payload.data.tables.badge_activities.length || payload.data.tables.planeringar.length) {
                try {
                    if (!Array.isArray(data.tables.badge_activities)) throw new Error("Kårens aktivitetskopplingar saknas i svaret.");
                    comparison.linkPairs = new Set();
                    for (const link of data.tables.badge_activities) {
                        if (link?.kar_id !== saved.karId || typeof link.badge_id !== "string" || typeof link.activity_id !== "string") {
                            throw new Error("Kårens aktivitetskopplingar har ett ogiltigt format.");
                        }
                        comparison.linkPairs.add(JSON.stringify([link.badge_id, link.activity_id]));
                    }
                    comparison.linkActivities = new Map();
                    const pageSize = 100;
                    for (let offset = 0; ; offset += pageSize) {
                        const response = await saved.client.from("aktiviteter").select("*")
                            .order("id").range(offset, offset + pageSize - 1);
                        requireCurrent(saved);
                        if (revision !== comparisonRevision) return;
                        if (response.error) throw response.error;
                        if (!Array.isArray(response.data)) throw new Error("Aktivitetsbanken returnerade ett ogiltigt svar.");
                        for (const activity of response.data) {
                            if (typeof activity?.id !== "string" || !activity.id || typeof activity.namn !== "string"
                                || typeof activity.kar_id !== "string" || comparison.linkActivities.has(activity.id)) {
                                throw new Error("Aktivitetsbanken returnerade en ogiltig aktivitet.");
                            }
                            comparison.linkActivities.set(activity.id, activity);
                        }
                        if (response.data.length < pageSize) break;
                    }
                } catch (error) {
                    if (revision !== comparisonRevision || !current(saved)) return;
                    console.error("Kunde inte jämföra aktivitetskopplingar", error);
                    comparison.linkActivityError = error;
                    comparison.linkPairs = new Set();
                    comparison.linkActivities = new Map();
                }
            }
            comparisonState = "ready";
            let removedNotes = 0;
            if (comparison.notes && !pending) {
                payload.data.tables.badge_notes.forEach((row, index) => {
                    if (selected.has(key("badge_notes", index)) && !noteEligible(row, noteTarget(row, index))) {
                        selected.delete(key("badge_notes", index));
                        removedNotes++;
                    }
                });
            }
            elements.compareStatus.textContent = comparison.noteError
                ? `Märkesanteckningarna kunde inte jämföras: ${comparison.noteError.message}. Övriga jämförelser visas.`
                : comparison.linkActivityError
                    ? `Aktivitetskopplingarna kunde inte jämföras: ${comparison.linkActivityError.message}. Övriga jämförelser visas.`
                    : `Jämförelsen är en ögonblicksbild. Uppdatera den för att se senare ändringar.${removedNotes ? ` ${removedNotes} valda anteckningar avmarkerades eftersom de inte längre kan importeras.` : ""}`;
        } catch (error) {
            if (revision !== comparisonRevision || !current(saved)) return;
            console.error("Kunde inte jämföra med kårens uppgifter", error);
            comparisonState = "error";
            elements.compareStatus.textContent = `Jämförelsen kunde inte genomföras: ${error.message || "okänt fel"}. Försök igen.`;
        } finally {
            if (revision === comparisonRevision) {
                comparing = false;
                if (payload && current(saved)) render();
                else updateControls();
            }
        }
    }

    function render() {
        const openGroups = new Set(Array.from(elements.groups.children)
            .filter(group => group.open).map(group => group.backupTable));
        elements.groups.replaceChildren();
        const search = elements.search.value.trim().toLocaleLowerCase("sv");
        for (const [table, label, importable] of TYPES) {
            const rows = payload.data.tables[table];
            const isNotes = table === "badge_notes";
            const isLinks = table === "badge_activities";
            const selectable = importable || isNotes || isLinks;
            const group = document.createElement("details");
            group.className = "backup-viewer-group";
            group.backupTable = table;
            group.open = openGroups.has(table);
            const heading = document.createElement("summary");
            heading.textContent = `${label} (${rows.length})${selectable ? "" : " – endast visning"}`;
            group.appendChild(heading);
            rows.forEach((row, index) => {
                if (search && !JSON.stringify(row).toLocaleLowerCase("sv").includes(search)) return;
                const card = document.createElement("div");
                card.className = "backup-viewer-row";
                const labelElement = document.createElement(selectable ? "label" : "strong");
                if (selectable) {
                    const input = document.createElement("input");
                    input.type = "checkbox";
                    input.value = key(table, index);
                    input.checked = selected.has(key(table, index));
                    if (isNotes) input.noteEligible = noteEligible(row, noteTarget(row, index));
                    input.addEventListener("change", () => {
                        if (input.checked) selected.add(key(table, index));
                        else selected.delete(key(table, index));
                        if (table === "aktiviteter" || table === "arrangemang" || table === "custom_badges") {
                            if (table === "custom_badges") {
                                payload.data.tables.badge_notes.forEach((note, noteIndex) => {
                                    if (!noteEligible(note, noteTarget(note, noteIndex))) selected.delete(key("badge_notes", noteIndex));
                                });
                            }
                            render();
                            [...elements.groups.querySelectorAll("input[type=checkbox]")]
                                .find(item => item.value === key(table, index))?.focus();
                        } else {
                            renderWarnings();
                            updateControls();
                        }
                    });
                    labelElement.appendChild(input);
                }
                const title = document.createElement("span");
                const sourceBadge = isNotes && (payload.data.tables.custom_badges.find(badge => badge.id === row.badge_id)
                    || comparison?.notes?.badges.get(row.badge_id));
                title.textContent = isLinks ? linkDescription(row)
                    : sourceBadge?.namn ? `${sourceBadge.namn} (${row.badge_id})` : name(row, table);
                labelElement.appendChild(title);
                card.appendChild(labelElement);
                const sourceName = importable && importName(row, table);
                if (typeof sourceName === "string" && sourceName.trim()) {
                    const markedName = window.GTScoutKarBackupDiff.copyName(sourceName, table);
                    const preview = document.createElement("p");
                    preview.className = "auth-note";
                    preview.textContent = `Importeras som: ${markedName.name}${markedName.shortened ? " (namnet förkortas)" : ""}`;
                    card.appendChild(preview);
                }
                if (table === "custom_badges" && row.is_active === false) {
                    const inactive = document.createElement("p");
                    inactive.className = "auth-note";
                    inactive.textContent = "Inaktivt märke – kopieras som inaktivt.";
                    card.appendChild(inactive);
                }
                if (table === "arshjul" && row.data && typeof row.data === "object") {
                    const counts = document.createElement("p");
                    counts.className = "auth-note";
                    counts.textContent = `${Array.isArray(row.data.rings) ? row.data.rings.length : 0} ringar · ${Array.isArray(row.data.events) ? row.data.events.length : 0} sparade händelser`;
                    card.appendChild(counts);
                }
                if (isNotes) renderNote(card, row, index);
                else if (isLinks) renderLink(card, row, index);
                else if (importable || table === "arrangemang") renderComparison(card, row, table);
                if (table === "planeringar") renderPlanningTargets(card, row);
                const detail = document.createElement("details");
                const summary = document.createElement("summary");
                summary.textContent = "Visa innehåll";
                detail.appendChild(summary);
                const pre = document.createElement("pre");
                detail.addEventListener("toggle", () => {
                    if (detail.open && !pre.textContent) pre.textContent = JSON.stringify(row, null, 2);
                });
                detail.appendChild(pre);
                card.appendChild(detail);
                group.appendChild(card);
            });
            elements.groups.appendChild(group);
        }
        renderWarnings();
        updateControls();
    }

    function clearData(clearFile = true) {
        fileRevision++;
        comparisonRevision++;
        payload = null;
        savedContext = null;
        selected = new Set();
        noteTargets = new Map();
        linkBadgeTargets = new Map();
        linkActivityTargets = new Map();
        planningBadgeTargets = new Map();
        planningActivityTargets = new Map();
        pending = null;
        songs = null;
        songError = null;
        comparison = null;
        comparing = false;
        comparisonState = "idle";
        if (clearFile) elements.file.value = "";
        elements.search.value = "";
        elements.source.textContent = "";
        elements.compareStatus.textContent = "";
        elements.karInfo.textContent = "";
        elements.groups.replaceChildren();
        elements.warningList.replaceChildren();
        elements.selection.hidden = true;
        status("");
        updateControls();
    }

    async function readFile() {
        const file = elements.file.files[0];
        clearData(false);
        if (!file) return;
        const revision = ++fileRevision;
        try {
            const saved = backup().context();
            status("Kontrollerar säkerhetskopian...");
            const archive = await backup().readBackup(file);
            requireCurrent(saved);
            if (revision !== fileRevision) return;
            let catalog = null;
            let catalogError = null;
            try {
                catalog = await window.GTScoutSongCatalog.load();
            } catch (error) {
                console.error("Kunde inte kontrollera sångbiblioteket", error);
                catalogError = error;
            }
            requireCurrent(saved);
            if (revision !== fileRevision) return;
            payload = archive;
            savedContext = saved;
            songs = catalog;
            songError = catalogError;
            elements.source.textContent = `Källa: ${archive.data.kar.namn || archive.data.kar.id}. Mål: ${window.GTScoutAuth.getState().karName || saved.karId}.`;
            elements.karInfo.textContent = JSON.stringify(archive.data.kar, null, 2);
            elements.selection.hidden = false;
            render();
            status("Filen är kontrollerad. Välj poster att importera som nya kopior.");
            await refreshComparison();
        } catch (error) {
            if (revision !== fileRevision) return;
            console.error("Kunde inte läsa säkerhetskopian", error);
            status(`Filen kunde inte läsas: ${error.message || "okänt fel"}`, true);
        }
    }

    async function importCopies() {
        if (busy || !payload || (!pending && !selected.size)) return;
        busy = true;
        updateControls();
        let started = false;
        try {
            const saved = backup().context();
            requireCurrent(savedContext);
            if (!pending) {
                const items = prepareCopies(payload, selected);
                const noteCount = items.badge_notes?.length || 0;
                const linkCount = items.badge_activities?.length || 0;
                const linksSkipped = chosen("badge_activities").length - linkCount;
                const count = IMPORTABLE.reduce((total, table) => total + (items[table]?.length || 0), noteCount + linkCount);
                const linkWarnings = warnings().filter(message => message.startsWith("Märkes- och aktivitetskopplingen "));
                if (!count) {
                    status(`Inga valda poster kan importeras. ${linkWarnings.join(" ")}`, true);
                    return;
                }
                const warningCount = warnings().length;
                if (!window.confirm(`Importera ${count} valda poster och kopplingar till ${window.GTScoutAuth.getState().karName || saved.karId}?\n\n${warningCount ? `Granska de ${warningCount} varningarna på sidan. ` : ""}Befintliga poster ändras inte.`)) {
                    status("Importen avbröts.");
                    return;
                }
                requireCurrent(saved);
                const wheels = chosen("arshjul");
                const arrangementWarnings = warnings().filter(message => message.startsWith("Arrangemanget ") || message.startsWith("Importerade arrangemang"));
                const planningWarnings = warnings().filter(message => message.startsWith("Planeringen ")
                    || message.startsWith("Importerande administratör") || message.startsWith("Stäng eller ladda om"));
                const badgeWarnings = warnings().filter(message => message.startsWith("Märket ") || message.startsWith("Kopplingen "));
                const imageUploads = (items.custom_badges || []).map((badge, index) => {
                    const source = chosen("custom_badges")[index];
                    if (source.bild !== `backup-image:${source.id}`) return null;
                    const image = payload.images?.[source.id];
                    if (!image) throw new Error(`Bilden för märket "${source.namn}" saknas i backupen.`);
                    return { badge, image };
                }).filter(Boolean);
                pending = { items, operationId: crypto.randomUUID(), count, noteCount, linkCount, linksSkipped, saved,
                    imageUploads, uploadAttempted: false,
                    wheelNames: (items.arshjul || []).map(row => row.name),
                    wheelWarnings: [...wheelWarnings(wheels), ...arrangementWarnings, ...planningWarnings, ...linkWarnings, ...badgeWarnings] };
                render();
            }
            requireCurrent(pending.saved);
            const operation = pending;
            for (const upload of operation.imageUploads) {
                if (!upload.badge.bild.startsWith("backup-image:")) continue;
                operation.uploadAttempted = true;
                status("Laddar upp valda märkesbilder...");
                const url = await backup().uploadCopyImage(operation.saved, upload.badge.id, operation.operationId, upload.image);
                requireCurrent(operation.saved);
                if (pending !== operation) throw new Error("Importen avbröts.");
                upload.badge.bild = url;
            }
            status("Importerar valda kopior...");
            started = true;
            comparisonRevision++;
            comparing = false;
            comparison = null;
            comparisonState = "idle";
            elements.compareStatus.textContent = "Jämförelsen uppdateras efter importförsöket.";
            render();
            const result = await window.GTScoutSyncRetry.withRetry(async () => {
                const response = await pending.saved.client.rpc("copy_kar_backup_items", {
                    items: pending.items, operation_id: pending.operationId
                });
                if (response.error) {
                    if (response.error.code === "PGRST202") throw new Error("Importfunktionen saknas i databasen. Kör db/kar-backup-copy.sql.");
                    throw response.error;
                }
                return response.data;
            }, () => Boolean(pending && current(pending.saved)));
            requireCurrent(saved);
            const noteResult = typeof result === "string" && /^imported_notes:(\d+):(\d+)$/.exec(result);
            let linkResult = null;
            if (pending.linkCount) {
                try { linkResult = JSON.parse(result); } catch { throw new Error("Databasen gav ett ogiltigt importsvar."); }
                if (linkResult?.result !== "imported_links"
                    || !["notes_inserted", "notes_skipped", "links_inserted", "links_existing"].every(field =>
                        Number.isSafeInteger(linkResult[field]) && linkResult[field] >= 0)
                    || !Array.isArray(linkResult.links_unresolved)
                    || linkResult.links_unresolved.some(row => typeof row?.badge_id !== "string"
                        || typeof row.activity_id !== "string" || typeof row.target_badge_id !== "string"
                        || typeof row.target_activity_id !== "string" || typeof row.reason !== "string")
                    || linkResult.notes_inserted + linkResult.notes_skipped !== pending.noteCount
                    || linkResult.links_inserted + linkResult.links_existing + linkResult.links_unresolved.length !== pending.linkCount) {
                    throw new Error("Databasen gav ett oväntat importsvar.");
                }
            } else if (pending.noteCount ? !noteResult || Number(noteResult[1]) + Number(noteResult[2]) !== pending.noteCount
                : !["imported", "already_imported"].includes(result)) throw new Error("Databasen gav ett oväntat svar.");
            const count = pending.count;
            const noteCount = pending.noteCount;
            const linkCount = pending.linkCount;
            const linksSkipped = pending.linksSkipped;
            const report = pending.wheelWarnings;
            const wheelNames = pending.wheelNames;
            pending = null;
            selected.clear();
            render();
            const copyReport = count > noteCount + linkCount ? `${count - noteCount - linkCount} kopior har importerats. ` : "";
            const noteReport = noteCount ? `Märkesanteckningar: ${linkResult ? linkResult.notes_inserted : noteResult[1]} importerade, ${linkResult ? linkResult.notes_skipped : noteResult[2]} överhoppade eftersom en anteckning redan fanns. ` : "";
            const linkReport = linkCount || linksSkipped ? `Märkes- och aktivitetskopplingar: ${linkResult?.links_inserted || 0} importerade, ${linkResult?.links_existing || 0} fanns redan, ${linksSkipped + (linkResult?.links_unresolved.length || 0)} kunde inte lösas. ${linkResult ? linkResult.links_unresolved.map(row => `Kopplingen ${row.badge_id} – ${row.activity_id} hoppades över (mål: ${row.target_badge_id} – ${row.target_activity_id}): ${row.reason}.`).join(" ") : ""} ` : "";
            status(`${copyReport}${noteReport}${linkReport}${wheelNames.length ? `Årshjul: ${wheelNames.join(", ")}. ` : ""}Ladda om andra flikar för att se de nya posterna.${report.length ? ` ${report.join(" ")}` : ""}`);
        } catch (error) {
            console.error("Kunde inte bekräfta importen av kopior", error);
            const advice = started
                ? ` Resultatet kan vara okänt. Försök bekräfta samma import igen; stäng inte fliken innan du kontrollerat resultatet.${pending?.uploadAttempted ? " Uppladdade bilder kan finnas kvar om importen misslyckades." : ""}`
                : pending?.uploadAttempted
                    ? " Bilder kan ha laddats upp. Försök igen i samma flik; övergivna bilder kan finnas kvar i lagringen."
                    : "";
            status(`Importen kunde inte slutföras: ${error.message || "okänt fel"}.${advice}`, true);
        } finally {
            busy = false;
            updateControls();
            if (started && payload && current(savedContext)) await refreshComparison();
        }
    }

    function init() {
        const get = id => document.getElementById(`backupViewer${id}`);
        elements = {
            access: get("Access"), content: get("Content"), file: get("File"), source: get("Source"), karInfo: get("KarInfo"),
            selection: get("Selection"), search: get("Search"), selectAll: get("SelectAll"), clear: get("Clear"),
            compare: get("Compare"), compareStatus: get("CompareStatus"),
            count: get("Count"), groups: get("Groups"), warnings: get("Warnings"), warningList: get("WarningList"),
            import: get("Import"), abandon: get("Abandon"), status: get("Status")
        };
        elements.file.addEventListener("change", readFile);
        elements.search.addEventListener("input", () => { if (payload) render(); });
        elements.compare.addEventListener("click", refreshComparison);
        elements.selectAll.addEventListener("click", () => {
            IMPORTABLE.forEach(table => payload.data.tables[table].forEach((row, index) => selected.add(key(table, index))));
            payload.data.tables.badge_notes.forEach((row, index) => {
                if (noteEligible(row, noteTarget(row, index))) selected.add(key("badge_notes", index));
            });
            payload.data.tables.badge_activities.forEach((row, index) => selected.add(key("badge_activities", index)));
            render();
        });
        elements.clear.addEventListener("click", () => { selected.clear(); render(); });
        elements.import.addEventListener("click", importCopies);
        elements.abandon.addEventListener("click", () => {
            if (!window.confirm(`Importens resultat kan vara okänt. Kontrollera kåren innan du påbörjar en ny import.${pending?.uploadAttempted ? " Uppladdade bilder kan finnas kvar i lagringen." : ""} Avbryt det väntande försöket?`)) return;
            const uploaded = pending?.uploadAttempted;
            pending = null;
            status(`Det väntande försöket avbröts. Kontrollera kåren innan du importerar igen.${uploaded ? " Uppladdade bilder kan finnas kvar i lagringen." : ""}`, true);
            if (payload) render();
            else updateControls();
        });
        window.addEventListener("beforeunload", event => {
            if (pending) { event.preventDefault(); event.returnValue = ""; }
        });
        window.GTScoutAuth.onChange(state => {
            if (state.loading) return;
            const allowed = state.signedIn && state.role === "admin" && Boolean(state.karId);
            if (!allowed || (savedContext && !current(savedContext))) {
                const uncertain = Boolean(pending);
                clearData();
                if (uncertain) status("Inloggningen ändrades under importen. Kontrollera kåren innan du försöker igen.", true);
            }
            elements.content.hidden = !allowed;
            elements.access.hidden = allowed;
            elements.access.textContent = allowed ? "" : "Logga in som administratör med kårtillhörighet för att visa säkerhetskopian.";
        });
    }

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
    else init();
})();
