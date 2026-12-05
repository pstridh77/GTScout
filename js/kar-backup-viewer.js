(function () {
    const TYPES = [
        ["aktiviteter", "Aktiviteter", true],
        ["kokbok_recept", "Recept", true],
        ["planerade_lagerbal", "Lägerbålslistor", true],
        ["custom_badges", "Egna märken", false],
        ["badge_notes", "Märkesanteckningar", false],
        ["badge_activities", "Märkes- och aktivitetskopplingar", false],
        ["scouts", "Scouter", false],
        ["scout_badges", "Scouternas märkesstatus", false],
        ["arrangemang", "Arrangemang", false],
        ["arshjul", "Årshjul", true],
        ["planeringar", "Planeringar", false],
        ["kar_arshjul_settings", "Årshjulsinställningar", false],
        ["kokbok_recept_kategorier", "Receptkategorier", false]
    ];
    const IMPORTABLE = TYPES.filter(type => type[2]).map(type => type[0]);
    const FIELD_LABELS = {
        namn: "Namn", kategori: "Kategori", malgrupp: "Målgrupper", beskrivning: "Beskrivning",
        tid: "Tid", material: "Material", genomforande: "Genomförande", ingredienser: "Ingredienser",
        ingredienser_skalningar: "Ingrediensmängder", instruktioner: "Instruktioner", portioner: "Portioner",
        svarighet: "Svårighet", data: "Lägerbålsinnehåll", "data.title": "Titel",
        "data.description": "Beskrivning", "data.items": "Sånger och inslag",
        "data.rings": "Ringar", "data.events": "Händelser", "data.start_month": "Verksamhetsårets startmånad"
    };
    const key = (table, index) => `${table}:${index}`;
    const name = (row, table) => String(row.namn || row.name || row.title || row.data?.title || row.data?.name
        || row.badge_id || row.kategori || row.id || table);
    const importName = (row, table) => table === "arshjul" ? row.name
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
        const result = { aktiviteter: [], kokbok_recept: [], kokbok_recept_kategorier: [], planerade_lagerbal: [], arshjul: [] };
        const recipes = new Map();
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
                copy.id = (table === "aktiviteter" ? "egen-" : "") + crypto.randomUUID();
                if (table === "arshjul") prepareWheel(row, copy);
                const markedName = window.GTScoutKarBackupDiff.copyName(importName(row, table), table).name;
                if (table === "arshjul") {
                    copy.name = markedName;
                    copy.data.name = markedName;
                } else if (table === "planerade_lagerbal") {
                    copy.data.title = markedName;
                } else {
                    copy.namn = markedName;
                }
                if (table === "kokbok_recept") recipes.set(row.id, copy.id);
                result[table].push(copy);
            });
        }
        source.data.tables.kokbok_recept_kategorier.forEach(row => {
            if (!recipes.has(row.recept_id)) return;
            result.kokbok_recept_kategorier.push({ ...clone(row), recept_id: recipes.get(row.recept_id) });
        });
        if (!result.arshjul.length) delete result.arshjul;
        const noteRows = source.data.tables.badge_notes;
        const targets = new Set();
        const notes = [];
        noteRows.forEach((row, index) => {
            if (!selection.has(key("badge_notes", index))) return;
            const target = noteTarget(row, index);
            if (!noteEligible(row, target)) throw new Error("En vald märkesanteckning kan inte importeras. Uppdatera jämförelsen och kontrollera målmärket.");
            if (targets.has(target)) throw new Error("Flera valda anteckningar har samma målmärke.");
            targets.add(target);
            notes.push({ badge_id: target, note: markedNote(row) });
        });
        if (notes.length) result.badge_notes = notes;
        return result;
    }

    function markedNote(row) {
        const source = String(payload.data.kar.namn || payload.data.kar.id).replace(/[\r\n]+/g, " ");
        const date = typeof payload.exported_at === "string" && /^\d{4}-\d{2}-\d{2}/.test(payload.exported_at)
            ? payload.exported_at.slice(0, 10) : "okänt datum";
        return `[Från säkerhetskopia: ${source}, ${date}]\n\n${row.note}`;
    }

    function noteTarget(row, index) {
        if (noteTargets.has(index)) return noteTargets.get(index);
        return comparison?.notes?.standard.has(row.badge_id) ? row.badge_id : "";
    }

    function noteEligible(row, target) {
        return Boolean(comparison?.notes && comparison.notes.badges.has(target)
            && typeof row.note === "string" && row.note.trim()
            && !comparison.notes.existing.has(target));
    }

    function renderNote(card, row, index) {
        const noteData = comparison?.notes;
        const target = noteTarget(row, index);
        const label = document.createElement("label");
        label.textContent = "Målmärke: ";
        const select = document.createElement("select");
        const empty = document.createElement("option");
        empty.value = "";
        empty.textContent = noteData ? "Välj befintligt märke" : "Jämförelsen krävs";
        select.appendChild(empty);
        if (noteData) {
            [...noteData.badges.values()].sort((a, b) => a.namn.localeCompare(b.namn, "sv")).forEach(badge => {
                const option = document.createElement("option");
                option.value = badge.id;
                option.textContent = `${badge.namn} (${badge.id})`;
                select.appendChild(option);
            });
        }
        select.value = target;
        select.disabled = busy || Boolean(pending) || !noteData;
        select.addEventListener("change", () => {
            noteTargets.set(index, select.value);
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
        } else if (noteData && !target) {
            state = "uncertain";
            message = "Välj ett målmärke";
            const original = payload.data.tables.custom_badges.find(badge => badge.id === row.badge_id);
            const suggestions = typeof original?.namn === "string" && [...noteData.badges.values()].filter(badge =>
                badge.namn.trim().toLocaleLowerCase("sv") === original.namn.trim().toLocaleLowerCase("sv"));
            if (suggestions?.length) message += ` · namnförslag: ${suggestions.map(badge => badge.namn).join(", ")}`;
        } else if (noteData && !noteData.badges.has(target)) {
            state = "error";
            message = "Målmärket saknas eller är inaktivt";
        } else if (noteData && existing) {
            const same = existing.note === row.note || existing.note === markedNote(row);
            state = same ? "same" : "different";
            message = same ? "Samma text – importeras inte" : "Annan text – importeras inte";
        } else if (noteData && target) {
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
        tables.badge_activities.forEach(link => {
            if (activities.has(link.activity_id)) {
                messages.push(`Aktiviteten "${activities.get(link.activity_id)}": kopplingen till märket ${link.badge_id} följer inte med.`);
            }
        });
        tables.planeringar.forEach(row => {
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
        tables.arrangemang.forEach(row => {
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
        elements.import.textContent = pending ? "Försök bekräfta importen igen" : "Importera valda kopior";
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
            if (payload.data.tables.badge_notes.length) {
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
        elements.groups.replaceChildren();
        const search = elements.search.value.trim().toLocaleLowerCase("sv");
        for (const [table, label, importable] of TYPES) {
            const rows = payload.data.tables[table];
            const isNotes = table === "badge_notes";
            const selectable = importable || isNotes;
            const group = document.createElement("details");
            group.className = "backup-viewer-group";
            group.open = selectable;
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
                    input.checked = selected.has(key(table, index));
                    if (isNotes) input.noteEligible = noteEligible(row, noteTarget(row, index));
                    input.addEventListener("change", () => {
                        if (input.checked) selected.add(key(table, index));
                        else selected.delete(key(table, index));
                        renderWarnings();
                        updateControls();
                    });
                    labelElement.appendChild(input);
                }
                const title = document.createElement("span");
                const sourceBadge = isNotes && (payload.data.tables.custom_badges.find(badge => badge.id === row.badge_id)
                    || comparison?.notes?.badges.get(row.badge_id));
                title.textContent = sourceBadge?.namn ? `${sourceBadge.namn} (${row.badge_id})` : name(row, table);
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
                if (table === "arshjul" && row.data && typeof row.data === "object") {
                    const counts = document.createElement("p");
                    counts.className = "auth-note";
                    counts.textContent = `${Array.isArray(row.data.rings) ? row.data.rings.length : 0} ringar · ${Array.isArray(row.data.events) ? row.data.events.length : 0} sparade händelser`;
                    card.appendChild(counts);
                }
                if (isNotes) renderNote(card, row, index);
                else if (importable) renderComparison(card, row, table);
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
                const count = IMPORTABLE.reduce((total, table) => total + (items[table]?.length || 0), noteCount);
                const warningCount = warnings().length;
                if (!window.confirm(`Importera ${count} valda poster som nya kopior till ${window.GTScoutAuth.getState().karName || saved.karId}?\n\n${warningCount ? `Granska de ${warningCount} varningarna på sidan. ` : ""}Befintliga poster ändras inte.`)) {
                    status("Importen avbröts.");
                    return;
                }
                requireCurrent(saved);
                const wheels = chosen("arshjul");
                pending = { items, operationId: crypto.randomUUID(), count, noteCount, saved,
                    wheelNames: (items.arshjul || []).map(row => row.name), wheelWarnings: wheelWarnings(wheels) };
            }
            requireCurrent(pending.saved);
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
            if (pending.noteCount ? !noteResult || Number(noteResult[1]) + Number(noteResult[2]) !== pending.noteCount
                : !["imported", "already_imported"].includes(result)) throw new Error("Databasen gav ett oväntat svar.");
            const count = pending.count;
            const noteCount = pending.noteCount;
            const report = pending.wheelWarnings;
            const wheelNames = pending.wheelNames;
            pending = null;
            selected.clear();
            render();
            const copyReport = count > noteCount ? `${count - noteCount} kopior har importerats. ` : "";
            status(`${copyReport}${noteCount ? `Märkesanteckningar: ${noteResult[1]} importerade, ${noteResult[2]} överhoppade eftersom en anteckning redan fanns. ` : ""}${wheelNames.length ? `Årshjul: ${wheelNames.join(", ")}. ` : ""}Ladda om andra flikar för att se de nya posterna.${report.length ? ` ${report.join(" ")}` : ""}`);
        } catch (error) {
            console.error("Kunde inte bekräfta importen av kopior", error);
            const advice = started
                ? " Resultatet kan vara okänt. Försök bekräfta samma import igen; stäng inte fliken innan du kontrollerat resultatet."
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
            render();
        });
        elements.clear.addEventListener("click", () => { selected.clear(); render(); });
        elements.import.addEventListener("click", importCopies);
        elements.abandon.addEventListener("click", () => {
            if (!window.confirm("Importens resultat kan vara okänt. Kontrollera kåren innan du påbörjar en ny import. Avbryt det väntande försöket?")) return;
            pending = null;
            status("Det väntande försöket avbröts. Kontrollera kåren innan du importerar igen.", true);
            updateControls();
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
