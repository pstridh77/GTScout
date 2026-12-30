(function () {
    const STORAGE_KEY = "gtscout_arrangemang";
    let arrangements = [];
    let onChange = null;
    let loadedForKarId = null;
    let loadedForUserId = null;
    let loadRevision = 0;
    let loading = false;
    let loadError = false;
    let sharedToken = null;
    const DEPARTMENTS = ["Familjescouter", "Spårare", "Upptäckare", "Äventyrare", "Utmanare", "Rover", "Ledare"];
    const TENT_TYPES = ["3-manna", "4-manna", "Y-Tält", "Militärtält", "Hängmatta"];

    const auth = () => window.GTScoutAuth;
    const client = () => auth()?.getClient?.() || null;
    const karId = () => auth()?.getState?.().karId || null;
    const canRead = () => Boolean(client() && auth()?.isSignedIn?.() && karId());
    const canWrite = () => Boolean(canRead() && auth()?.isLeader?.());
    const canArchive = () => Boolean(canRead() && auth()?.isAdmin?.());

    function normalizeParticipantCount(value) {
        if (value === null || value === undefined || value === "" || typeof value === "boolean") return null;
        const count = Number(value);
        return Number.isSafeInteger(count) && count >= 0 ? count : null;
    }

    function normalize(item) {
        if (!item || typeof item !== "object") return null;
        const id = String(item.id || crypto.randomUUID());
        const startDate = String(item.start_date || "");
        const endDate = String(item.end_date || startDate);
        if (!String(item.title || "").trim() || !/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate) || endDate < startDate) return null;
        const departments = Array.isArray(item.departments)
            ? [...new Set(item.departments.filter(department => DEPARTMENTS.includes(department)))]
            : [...DEPARTMENTS];
        const participants = {
            departments: Object.fromEntries(departments.map(department => [department, {
                scouts: department === "Ledare" ? null : normalizeParticipantCount(item.participants?.departments?.[department]?.scouts),
                leaders: normalizeParticipantCount(item.participants?.departments?.[department]?.leaders),
                parents: department === "Ledare" ? null : normalizeParticipantCount(item.participants?.departments?.[department]?.parents === undefined ? 0 : item.participants.departments[department].parents)
            }])),
            officials: normalizeParticipantCount(item.participants?.officials)
        };
        const days = new Set();
        for (let date = new Date(`${startDate}T12:00:00`); date <= new Date(`${endDate}T12:00:00`); date.setDate(date.getDate() + 1)) {
            days.add(date.toISOString().slice(0, 10));
        }
        const participantDays = Object.fromEntries(Object.entries(item.participant_days || {}).filter(([date]) => days.has(date))
            .map(([date, counts]) => [date, window.GTScoutParticipants.normalizeOverride(counts, departments)]).filter(([, counts]) => counts));
        const agenda = Array.isArray(item.agenda) ? item.agenda.map(entry => {
            if (!entry || typeof entry !== "object" || !days.has(String(entry.date || ""))) return null;
            const kind = ["meal", "activity", "program", "campfire"].includes(entry.kind) ? entry.kind : "program";
            const recipeIds = Array.isArray(entry.recipe_ids)
                ? [...new Set(entry.recipe_ids.map(String))]
                : kind === "meal" && entry.source_type === "recipe" && entry.source_id ? [String(entry.source_id)] : [];
            return {
                id: String(entry.id || crypto.randomUUID()),
                date: String(entry.date),
                time: String(entry.time || ""),
                end_time: String(entry.end_time || ""),
                kind,
                participants_override: window.GTScoutParticipants.normalizeOverride(entry.participants_override, departments),
                leaders_only: kind !== "meal" && Boolean(entry.leaders_only),
                meal_type: kind === "meal" ? String(entry.meal_type || "") : "",
                source_type: ["recipe", "activity"].includes(entry.source_type) ? entry.source_type : "",
                source_id: String(entry.source_id || ""),
                recipe_ids: recipeIds,
                campfire_items: kind === "campfire" && Array.isArray(entry.campfire_items)
                    ? entry.campfire_items.filter(song => typeof song?.id === "string" && song.id.trim()
                        && typeof song.title === "string" && song.title.trim())
                        .filter((song, index, list) => list.findIndex(other => other.id === song.id) === index)
                        .map(song => ({ id: song.id, title: song.title.trim() }))
                    : [],
                recipe_aliases: Object.fromEntries(Object.entries(entry.recipe_aliases || {})
                    .map(([id, name]) => [String(id), String(name || "").trim()])
                    .filter(([id, name]) => recipeIds.includes(id) && name)),
                shared: entry.shared !== false,
                departments: Array.isArray(entry.departments) ? [...new Set(entry.departments.filter(department => DEPARTMENTS.includes(department)))] : [],
                excluded_departments: Array.isArray(entry.excluded_departments) ? [...new Set(entry.excluded_departments.filter(department => DEPARTMENTS.includes(department)))] : [],
                title: String(entry.title || "").trim(),
                responsible: String(entry.responsible || "").trim(),
                notes: String(entry.notes || "").trim(),
                materials: Array.isArray(entry.materials) ? [...new Set(entry.materials.map(name => String(name || "").trim()).filter(Boolean))] : []
            };
        }).filter(entry => entry?.title) : [];
        const checklist = Array.isArray(item.checklist) ? item.checklist.map(task => ({
            id: String(task?.id || crypto.randomUUID()),
            text: String(task?.text || "").trim(),
            done: Boolean(task?.done)
        })).filter(task => task.text) : [];
        const responsibilities = Array.isArray(item.responsibilities) ? item.responsibilities.map(entry => {
            const responsibility = {
                id: String(entry?.id || crypto.randomUUID()),
                person: String(entry?.person || "").trim(),
                role: String(entry?.role || "").trim(),
                role_description: String(entry?.role_description || "").trim(),
                description: String(entry?.description || "").trim()
            };
            return responsibility;
        }).filter(entry => entry.person || entry.role || entry.description) : [];
        const equipment = item.equipment && typeof item.equipment === "object" ? item.equipment : {};
        const materialFormat = equipment.material_format === 1 || equipment.material_format === 2 || equipment.material_format === 3 || equipment.material_format === 4;
        const componentFormat = equipment.material_format === 2 || equipment.material_format === 3 || equipment.material_format === 4;
        const allocationFormat = equipment.material_format === 3 || equipment.material_format === 4;
        const packingFormat = equipment.material_format === 4;
        const equipmentItems = Array.isArray(equipment.items) ? equipment.items.map(entry => {
            const scope = ["general", "kitchen", "department", "agenda"].includes(entry?.scope) ? entry.scope : "general";
            const normalized = {
                id: String(entry?.id || crypto.randomUUID()),
                name: String(entry?.name || "").trim(),
                scope,
                department: DEPARTMENTS.includes(entry?.department) ? entry.department : "",
                agenda_id: String(entry?.agenda_id || "")
            };
            if (materialFormat) {
                const quantity = entry?.quantity === null || entry?.quantity === undefined ? null : Number(entry.quantity);
                const unitWeight = entry?.unit_weight === null || entry?.unit_weight === undefined ? null : Number(entry.unit_weight);
                return {
                    ...normalized,
                    group: String(entry?.group || "").trim().slice(0, 120),
                    description: String(entry?.description || "").trim().slice(0, 1000),
                    quantity: Number.isSafeInteger(quantity) && quantity > 0 && quantity <= 10000 ? quantity : null,
                    unit_weight: Number.isFinite(unitWeight) && unitWeight >= 0 && unitWeight <= 10000
                        && Math.abs(unitWeight * 1000 - Math.round(unitWeight * 1000)) < 1e-8 ? Math.round(unitWeight * 1000) / 1000 : null,
                    source_template_id: typeof entry?.source_template_id === "string" ? entry.source_template_id : "",
                    ...(componentFormat ? {
                        components: Array.isArray(entry?.components)
                            ? entry.components.map(component => String(component || "").trim().slice(0, 120)).filter(Boolean).slice(0, 50)
                            : []
                    } : {}),
                    ...(allocationFormat ? {
                        trailer_allocations: Array.isArray(entry?.trailer_allocations)
                            ? entry.trailer_allocations.slice(0, 50).map(allocation => ({
                                trailer_id: typeof allocation?.trailer_id === "string" ? allocation.trailer_id.trim().slice(0, 120) : "",
                                quantity: allocation?.quantity === null || allocation?.quantity === undefined
                                    ? null
                                    : Number.isSafeInteger(Number(allocation.quantity)) && Number(allocation.quantity) > 0 && Number(allocation.quantity) <= 10000
                                        ? Number(allocation.quantity) : null,
                                ...(packingFormat ? { packed: allocation?.packed === true } : {})
                            }))
                            : []
                    } : {}),
                    ...(typeof entry?.trailer_id === "string" && entry.trailer_id.trim()
                        ? { trailer_id: entry.trailer_id.trim().slice(0, 120) } : {})
                };
            }
            return normalized;
        }).filter(entry => entry.name && (entry.scope !== "department" || entry.department) && (entry.scope !== "agenda" || agenda.some(point => point.id === entry.agenda_id))) : [];
        const agendaWithMaterials = agenda.map(entry => ({
            ...entry,
            materials: [...new Set([
                ...entry.materials,
                ...equipmentItems.filter(material => material.scope === "agenda" && material.agenda_id === entry.id).map(material => material.name)
            ])]
        }));
        const nonAgendaEquipmentItems = equipmentItems.filter(entry => entry.scope !== "agenda");
        const excludedActivityMaterials = Array.isArray(equipment.excluded_activity_materials)
            ? equipment.excluded_activity_materials.map(entry => ({ agenda_id: String(entry?.agenda_id || ""), index: Number(entry?.index) }))
                .filter(entry => agenda.some(point => point.id === entry.agenda_id) && Number.isSafeInteger(entry.index) && entry.index >= 0)
            : [];
        const tentsByDepartment = Object.fromEntries(
            Object.entries(equipment.tents_by_department || {})
                .filter(([department]) => departments.includes(department))
                .map(([department, tents]) => [
                    department,
                    Object.fromEntries(TENT_TYPES.map(type => {
                        const rawCount = Array.isArray(tents) ? (tents.includes(type) ? 1 : 0) : tents?.[type];
                        const count = Number(rawCount);
                        return [type, Number.isSafeInteger(count) && count > 0 ? count : 0];
                    }).filter(([, count]) => count))
                ])
                .filter(([, tents]) => Object.keys(tents).length)
        );
        const latitude = normalizeCoordinate(item.latitude, 90);
        const longitude = normalizeCoordinate(item.longitude, 180);
        const hasCoordinates = latitude !== null && longitude !== null;
        return {
            id,
            title: String(item.title).trim(),
            description: String(item.description || "").trim(),
            type: String(item.type || "Övrigt"),
            start_date: startDate,
            end_date: endDate,
            start_time: String(item.start_time || ""),
            end_time: String(item.end_time || ""),
            location: String(item.location || "").trim(),
            latitude: hasCoordinates ? latitude : null,
            longitude: hasCoordinates ? longitude : null,
            status: ["planned", "completed", "cancelled"].includes(item.status) ? item.status : "planned",
            departments,
            participants,
            participant_days: participantDays,
            agenda: agendaWithMaterials,
            checklist,
            responsibilities,
            equipment: {
                ...(materialFormat ? { material_format: equipment.material_format } : {}),
                items: nonAgendaEquipmentItems, tents_by_department: tentsByDepartment, excluded_activity_materials: excludedActivityMaterials
            },
            notes: String(item.notes || "").trim(),
            experience: String(item.experience || item.after_notes || "").trim(),
            created_by: item.created_by || null,
            share_token: item.share_token || null,
            archived_at: item.archived_at || null,
            local_only: Boolean(item.local_only),
            updated_at: String(item.updated_at || new Date().toISOString())
        };
    }

    function normalizeCoordinate(value, maxAbs) {
        if (value === null || value === undefined || value === "") return null;
        const number = Number(value);
        return Number.isFinite(number) && Math.abs(number) <= maxAbs ? number : null;
    }

    function readLocal() {
        try {
            const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
            return Array.isArray(parsed) ? parsed.map(normalize).filter(Boolean) : [];
        } catch {
            return [];
        }
    }

    function writeLocal() {
        arrangements.sort((left, right) => left.start_date.localeCompare(right.start_date) || left.title.localeCompare(right.title, "sv"));
        localStorage.setItem(STORAGE_KEY, JSON.stringify(arrangements));
        onChange?.(getAll());
    }

    function getAll() {
        return arrangements.map(item => ({
            ...item,
            departments: [...item.departments],
            participants: {
                departments: Object.fromEntries(Object.entries(item.participants.departments).map(([department, counts]) => [department, { ...counts }])),
                officials: item.participants.officials
            },
            participant_days: Object.fromEntries(Object.entries(item.participant_days).map(([date, counts]) => [date, window.GTScoutParticipants.normalizeOverride(counts, item.departments)])),
            agenda: item.agenda.map(entry => ({ ...entry, participants_override: window.GTScoutParticipants.normalizeOverride(entry.participants_override, item.departments), recipe_ids: [...entry.recipe_ids], campfire_items: entry.campfire_items.map(song => ({ ...song })), recipe_aliases: { ...entry.recipe_aliases }, departments: [...entry.departments], excluded_departments: [...entry.excluded_departments], materials: [...entry.materials] })),
            checklist: item.checklist.map(task => ({ ...task })),
            responsibilities: item.responsibilities.map(entry => ({ ...entry })),
            equipment: {
                ...(item.equipment.material_format === 1 || item.equipment.material_format === 2 || item.equipment.material_format === 3 || item.equipment.material_format === 4
                    ? { material_format: item.equipment.material_format } : {}),
                items: item.equipment.items.map(entry => ({ ...entry })),
                tents_by_department: Object.fromEntries(Object.entries(item.equipment.tents_by_department).map(([department, tents]) => [department, { ...tents }])),
                excluded_activity_materials: item.equipment.excluded_activity_materials.map(entry => ({ ...entry }))
            },
        }));
    }

    async function reload() {
        const revision = ++loadRevision;
        loading = canRead();
        loadError = false;
        const local = readLocal();
        arrangements = local;
        if (!canRead()) {
            loadedForKarId = null;
            loadedForUserId = null;
            writeLocal();
            return getAll();
        }

        const currentKarId = karId();
        const currentUserId = auth().getUser()?.id || null;
        loadedForKarId = currentKarId;
        loadedForUserId = currentUserId;
        onChange?.(getAll());
        try {
            const { data, error } = await client().from("arrangemang").select("id, kar_id, created_by, data, updated_at, share_token").eq("kar_id", currentKarId);
            if (revision !== loadRevision || !canRead()) return getAll();
            if (error) throw error;
            const remote = (data || []).map(row => normalize({ ...row.data, id: row.id, created_by: row.created_by, updated_at: row.updated_at, share_token: row.share_token || row.data?.share_token, local_only: false })).filter(Boolean);
            const remoteIds = new Set(remote.map(item => item.id));
            const archivedRemoteIds = new Set(remote.filter(item => item.archived_at).map(item => item.id));
            const pendingById = new Map(local.filter(item => item.local_only).map(item => [item.id, item]));
            arrangements = remote.map(item => item.archived_at ? item : pendingById.get(item.id) || item);
            arrangements.push(...local.filter(item => item.local_only && !remoteIds.has(item.id)));
            if (canWrite()) {
                const newLocal = [...pendingById.values()].filter(item => !remoteIds.has(item.id));
                let action = "cancel";
                if (newLocal.length) {
                    action = await window.GTScoutLocalChanges.confirm({
                        kind: "arrangemang",
                        localData: newLocal,
                        isCurrent: () => revision === loadRevision && canWrite(),
                        items: newLocal.map(item => ({
                            title: item.title,
                            detail: item.end_date && item.end_date !== item.start_date
                                ? `${item.start_date} – ${item.end_date}` : item.start_date
                        }))
                    });
                    if (revision !== loadRevision || !canRead()) return getAll();
                }
                if (action === "delete") {
                    arrangements = arrangements.filter(item => !newLocal.some(pending => pending.id === item.id));
                    writeLocal();
                } else {
                    for (const pending of [...pendingById.values()]) {
                        if (archivedRemoteIds.has(pending.id)) continue;
                        if (action !== "upload" && !remoteIds.has(pending.id)) continue;
                        await save(pending);
                        if (revision !== loadRevision || !canRead()) return getAll();
                    }
                }
            }
        } catch (error) {
            if (revision !== loadRevision || !canRead()) return getAll();
            loadError = true;
            console.error("Kunde inte hämta arrangemang", error);
        }
        loading = false;
        writeLocal();
        return getAll();
    }

    async function loadShared() {
        const status = document.getElementById("arrangementSyncStatus");
        arrangements = [];
        onChange?.([]);
        if (status) status.textContent = "Hämtar delat arrangemang...";
        if (!client()) {
            if (status) status.textContent = "Delningslänken kräver en databaskoppling.";
            return;
        }
        try {
            const { data, error } = await client().rpc("get_shared_arrangement", { requested_token: sharedToken });
            if (error) throw error;
            const row = Array.isArray(data) ? data[0] : data;
            const sharedData = row?.data && typeof row.data === "object" ? sanitizeSharedData(row.data) : null;
            const item = sharedData
                ? normalize({ ...sharedData, id: row.id, share_token: null, local_only: false, read_only: true })
                : null;
            if (!item) throw new Error("Arrangemanget kunde inte hittas.");
            arrangements = [item];
            onChange?.(getAll());
            if (status) status.textContent = "Delat arrangemang · skrivskyddad visning";
        } catch (error) {
            console.error("Kunde inte hämta delat arrangemang", error);
            if (status) status.textContent = "Det delade arrangemanget kunde inte hittas eller är inte längre delat.";
        }
    }

    function sanitizeSharedData(data) {
        const privateKeys = ["participants", "participant_days", "participants_override", "attendees", "attendance", "attendee_comments", "attendee_ids"];
        const sanitized = { ...data };
        privateKeys.forEach(key => { delete sanitized[key]; });
        if (Array.isArray(data.agenda)) {
            sanitized.agenda = data.agenda.map(entry => {
                if (!entry || typeof entry !== "object" || Array.isArray(entry)) return entry;
                const publicEntry = { ...entry };
                privateKeys.forEach(key => { delete publicEntry[key]; });
                return publicEntry;
            });
        }
        return sanitized;
    }

    async function save(input) {
        const revision = loadRevision;
        const existing = arrangements.find(item => item.id === input?.id);
        if (existing?.archived_at) throw new Error("Arkiverade arrangemang kan inte ändras.");
        const item = normalize({ ...input, updated_at: new Date().toISOString() });
        if (!item) throw new Error("Kontrollera titel och datumintervall.");
        item.created_by = item.created_by || auth()?.getUser?.()?.id || null;
        item.local_only = true;
        const index = arrangements.findIndex(existing => existing.id === item.id);
        if (index < 0) arrangements.push(item); else arrangements[index] = item;
        writeLocal();
        if (!canWrite()) return { item, localOnly: true };

        const row = {
            id: item.id,
            kar_id: karId(),
            created_by: item.created_by,
            title: item.title,
            start_date: item.start_date,
            end_date: item.end_date,
            status: item.status,
            share_token: item.share_token || null,
            data: item
        };
        try {
            await window.GTScoutSyncRetry.withRetry(async () => {
                const { error } = await client().from("arrangemang").upsert(row, { onConflict: "id" });
                if (error) throw error;
            }, () => revision === loadRevision);
            if (revision !== loadRevision) return { item, localOnly: false };
            item.local_only = false;
            const savedIndex = arrangements.findIndex(existing => existing.id === item.id);
            if (savedIndex >= 0) arrangements[savedIndex] = item;
            writeLocal();
            return { item, localOnly: false };
        } catch (error) {
            if (revision !== loadRevision) return { item, localOnly: true, error };
            item.local_only = true;
            const savedIndex = arrangements.findIndex(existing => existing.id === item.id);
            if (savedIndex >= 0) arrangements[savedIndex] = item;
            writeLocal();
            return { item, localOnly: true, error };
        }
    }

    async function remove(id) {
        const existing = arrangements.find(item => item.id === id);
        if (existing?.archived_at) {
            throw new Error("Arkiverade arrangemang kan bara raderas permanent av en kåradministratör.");
        }
        arrangements = arrangements.filter(item => item.id !== id);
        writeLocal();
        if (!existing || existing.local_only || !canWrite()) return { localOnly: true };
        const currentKarId = karId();
        const currentUserId = auth()?.getUser?.()?.id || null;
        try {
            await window.GTScoutSyncRetry.withRetry(async () => {
                const { error } = await client().from("arrangemang").delete().eq("id", id).eq("kar_id", currentKarId);
                if (error) throw error;
            }, () => canWrite() && karId() === currentKarId && (auth()?.getUser?.()?.id || null) === currentUserId);
        } catch (error) {
            arrangements.push(existing);
            writeLocal();
            throw error;
        }
        return { localOnly: false };
    }

    async function deleteArchived(id) {
        const existing = arrangements.find(item => item.id === id);
        if (!existing?.archived_at || existing.local_only) {
            throw new Error("Endast sparade, arkiverade arrangemang kan raderas permanent.");
        }
        if (!canArchive()) throw new Error("Endast en kåradministratör kan radera arkiverade arrangemang.");

        const expectedKarId = karId();
        const expectedUserId = auth()?.getUser?.()?.id || null;
        const expectedRevision = loadRevision;
        const guard = () => canArchive()
            && karId() === expectedKarId
            && (auth()?.getUser?.()?.id || null) === expectedUserId
            && loadRevision === expectedRevision;
        let result;
        await window.GTScoutSyncRetry.withRetry(async () => {
            const { data, error } = await client().rpc("delete_archived_arrangement", {
                requested_arrangement_id: id
            });
            if (error) throw error;
            result = Array.isArray(data) ? data[0] : data;
            if (!result?.deleted || result.id !== id) {
                throw new Error("Databasen bekräftade inte att arrangemanget har raderats.");
            }
        }, guard);
        if (!guard()) {
            throw new Error("Arrangemanget raderades, men inloggning eller kår ändrades innan vyn kunde uppdateras.");
        }

        const index = arrangements.findIndex(item => item.id === id);
        if (index < 0 || !arrangements[index].archived_at) {
            throw new Error("Arrangemanget finns inte längre i den aktuella vyn.");
        }
        arrangements.splice(index, 1);
        writeLocal();
        return { localOnly: false };
    }

    async function archive(id) {
        const existing = arrangements.find(item => item.id === id);
        if (!existing || existing.local_only) throw new Error("Endast sparade arrangemang kan arkiveras.");
        if (!canArchive()) throw new Error("Endast en kåradministratör kan arkivera arrangemang.");
        if (existing.archived_at) return { item: existing, localOnly: false };

        const expectedKarId = karId();
        const expectedUserId = auth()?.getUser?.()?.id || null;
        const expectedRevision = loadRevision;
        const guard = () => canArchive()
            && karId() === expectedKarId
            && (auth()?.getUser?.()?.id || null) === expectedUserId
            && loadRevision === expectedRevision;
        let result;
        await window.GTScoutSyncRetry.withRetry(async () => {
            const { data, error } = await client().rpc("archive_arrangement", {
                requested_arrangement_id: id
            });
            if (error) throw error;
            result = Array.isArray(data) ? data[0] : data;
            if (!result?.data || !result.archived_at) {
                throw new Error("Databasen returnerade ingen arkiverad version av arrangemanget.");
            }
        }, guard);
        if (!guard()) {
            throw new Error("Arrangemanget arkiverades, men inloggning eller kår ändrades innan vyn kunde uppdateras.");
        }

        const archived = normalize({
            ...result.data,
            id: result.id,
            created_by: result.created_by,
            updated_at: result.updated_at,
            share_token: null,
            archived_at: result.archived_at,
            local_only: false
        });
        if (!archived) throw new Error("Det arkiverade arrangemanget kunde inte läsas in.");
        const index = arrangements.findIndex(item => item.id === id);
        if (index < 0) throw new Error("Arrangemanget finns inte längre i den aktuella vyn.");
        arrangements[index] = archived;
        writeLocal();
        return { item: archived, localOnly: false };
    }

    function onAuthChange() {
        if (sharedToken !== null) {
            loadShared();
            return;
        }
        const currentKarId = canRead() ? karId() : null;
        const currentUserId = canRead() ? auth().getUser()?.id || null : null;
        if (!canRead()) {
            loading = false;
            loadError = false;
            loadRevision++;
            if (loadedForKarId !== null || loadedForUserId !== null) {
                loadedForKarId = null;
                loadedForUserId = null;
                arrangements = [];
                onChange?.([]);
                return;
            }
        }
        if (loadedForKarId === currentKarId && loadedForUserId === currentUserId) {
            onChange?.(getAll());
            return;
        }
        reload();
    }

    window.addEventListener("online", () => {
        loadedForKarId = null;
        onAuthChange();
    });

    window.GTScoutArrangements = {
        init(config) {
            onChange = config?.onChange || null;
            const params = new URLSearchParams(window.location.search);
            const isArrangementPage = window.location.pathname?.endsWith("/arrangemang.html");
            sharedToken = isArrangementPage && params.has("share") ? params.get("share") : null;
            if (sharedToken !== null) {
                document.body.classList.add("shared-arrangement-view");
                auth()?.onChange?.(onAuthChange);
                return;
            }
            arrangements = readLocal();
            onChange?.(getAll());
            auth()?.onChange?.(onAuthChange);
            onAuthChange();
        },
        getAll,
        getSyncState: () => ({ loading, error: loadError }),
        canRead,
        canWrite,
        canArchive,
        reload,
        save,
        remove,
        deleteArchived,
        archive
    };
})();
