(function () {
    const DEPARTMENTS = ["Familjescouter", "Spårare", "Upptäckare", "Äventyrare", "Utmanare", "Rover", "Ledare", "Funktionär", "Förälder", "Gäst"];
    const STATUSES = ["planned", "registered", "declined", "uncertain"];
    let arrangements = [];
    let attendanceByArrangement = new Map();
    let onChange = null;
    let requestedKey = "";
    let loadRevision = 0;
    let loadError = "";
    let loading = false;
    let initialized = false;

    const auth = () => window.GTScoutAuth;
    const client = () => auth()?.getClient?.() || null;
    const karId = () => auth()?.getState?.().karId || null;
    const userId = () => auth()?.getUser?.()?.id || null;
    const isSharedView = () => Boolean(document.body?.classList.contains("shared-arrangement-view"));
    const canRead = () => Boolean(!isSharedView() && client() && auth()?.isSignedIn?.() && karId());
    const canWrite = () => Boolean(canRead() && window.GTScoutArrangements?.canWrite?.());

    function emptyData() {
        return { attendees: [], agenda_overrides: {} };
    }

    function normalizePerson(person) {
        if (!person || typeof person !== "object") return null;
        const id = String(person.id || "").trim();
        const name = String(person.name || "").trim().slice(0, 120);
        const scope = person.scope === "agenda" ? "agenda" : "arrangement";
        const agendaId = scope === "agenda" ? String(person.agenda_id || "").trim() : "";
        if (!id || !name || (scope === "agenda" && !agendaId)) return null;
        const attendanceDates = person.attendance_dates == null
            ? null
            : [...new Set((Array.isArray(person.attendance_dates) ? person.attendance_dates : [])
                .filter(date => typeof date === "string"
                    && /^\d{4}-\d{2}-\d{2}$/.test(date)
                    && Number.isFinite(Date.parse(`${date}T00:00:00Z`))
                    && new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date))].sort();
        return {
            id,
            scout_id: typeof person.scout_id === "string" && person.scout_id ? person.scout_id : null,
            name,
            department: DEPARTMENTS.includes(person.department) ? person.department : "Gäst",
            status: STATUSES.includes(person.status) ? person.status : "planned",
            comment: String(person.comment || "").trim().slice(0, 2000),
            has_allergy: person.has_allergy === true,
            allergy_details: person.has_allergy === true ? String(person.allergy_details || "").trim().slice(0, 500) : "",
            attendance_dates: attendanceDates,
            scope,
            agenda_id: agendaId
        };
    }

    function uniqueStrings(value, allowedIds) {
        if (!Array.isArray(value)) return [];
        return [...new Set(value.map(item => String(item || "").trim()).filter(id => id && allowedIds.has(id)))];
    }

    function normalizeData(value) {
        if (!value || typeof value !== "object" || Array.isArray(value)) return emptyData();
        const attendees = [];
        const attendeeIds = new Set();
        const scoutIds = new Set();
        (Array.isArray(value.attendees) ? value.attendees : []).forEach(person => {
            const normalized = normalizePerson(person);
            if (!normalized || attendeeIds.has(normalized.id) || (normalized.scout_id && scoutIds.has(normalized.scout_id))) return;
            attendeeIds.add(normalized.id);
            if (normalized.scout_id) scoutIds.add(normalized.scout_id);
            attendees.push(normalized);
        });
        const agendaOverrides = {};
        if (value.agenda_overrides && typeof value.agenda_overrides === "object" && !Array.isArray(value.agenda_overrides)) {
            Object.entries(value.agenda_overrides).forEach(([agendaId, override]) => {
                if (!agendaId || !override || typeof override !== "object") return;
                agendaOverrides[agendaId] = {
                    included_ids: uniqueStrings(override.included_ids, attendeeIds),
                    excluded_ids: uniqueStrings(override.excluded_ids, attendeeIds)
                };
            });
        }
        return { attendees, agenda_overrides: agendaOverrides };
    }

    function cloneData(value) {
        return JSON.parse(JSON.stringify(value));
    }

    function arrangementIds() {
        return [...new Set(arrangements
            .filter(item => item && !item.archived_at && !item.local_only && typeof item.id === "string")
            .map(item => item.id))].sort();
    }

    function currentRequestKey() {
        if (!canRead()) return "";
        return `${karId()}:${userId()}:${arrangementIds().join(",")}`;
    }

    function notify() {
        onChange?.();
    }

    async function load(force = false) {
        const key = currentRequestKey();
        if (!force && key === requestedKey) return;
        requestedKey = key;
        const revision = ++loadRevision;
        attendanceByArrangement = new Map();
        loadError = "";
        if (!key) {
            loading = false;
            notify();
            return;
        }
        const ids = arrangementIds();
        if (!ids.length) {
            loading = false;
            notify();
            return;
        }
        loading = true;
        notify();
        try {
            const { data, error } = await client()
                .from("arrangemang_attendance")
                .select("arrangemang_id, data")
                .eq("kar_id", karId())
                .in("arrangemang_id", ids);
            if (revision !== loadRevision || key !== currentRequestKey()) return;
            if (error) throw error;
            (data || []).forEach(row => {
                if (ids.includes(row.arrangemang_id)) attendanceByArrangement.set(row.arrangemang_id, normalizeData(row.data));
            });
        } catch (error) {
            if (revision !== loadRevision || key !== currentRequestKey()) return;
            loadError = error?.message || "Okänt databasfel.";
            console.error("Kunde inte hämta namngivna deltagare", error);
        }
        if (revision !== loadRevision || key !== currentRequestKey()) return;
        loading = false;
        notify();
    }

    function setArrangements(nextArrangements) {
        arrangements = Array.isArray(nextArrangements) ? nextArrangements : [];
        if (!canRead()) {
            if (requestedKey) {
                requestedKey = "";
                loadRevision++;
                attendanceByArrangement = new Map();
                loadError = "";
                loading = false;
                notify();
            }
            return;
        }
        load();
    }

    function get(arrangementId) {
        return cloneData(attendanceByArrangement.get(arrangementId) || emptyData());
    }

    function getEffectiveAttendees(arrangementId, agendaId) {
        const data = attendanceByArrangement.get(arrangementId) || emptyData();
        const override = data.agenda_overrides?.[agendaId] || { included_ids: [], excluded_ids: [] };
        const included = new Set(override.included_ids || []);
        const excluded = new Set(override.excluded_ids || []);
        const arrangementAttendees = data.attendees.filter(person => person.scope !== "agenda")
            .filter(person => included.has(person.id) || (!excluded.has(person.id) && person.status !== "declined"));
        const agendaAttendees = data.attendees.filter(person => person.scope === "agenda" && person.agenda_id === agendaId && person.status !== "declined");
        return cloneData([...arrangementAttendees, ...agendaAttendees]);
    }

    async function save(arrangementId, input) {
        if (!canWrite()) throw new Error("Endast inloggade ledare kan ändra namngivna deltagare.");
        if (loading) throw new Error("Deltagarlistan laddas fortfarande. Försök igen om en liten stund.");
        if (loadError) throw new Error("Deltagarlistan kunde inte läsas och ändras därför inte.");
        const expectedKarId = karId();
        const expectedUserId = userId();
        const expectedKey = currentRequestKey();
        const data = normalizeData(input);
        const guard = () => canWrite()
            && karId() === expectedKarId
            && userId() === expectedUserId
            && expectedKey === currentRequestKey();
        await window.GTScoutSyncRetry.withRetry(async () => {
            const { error } = await client().from("arrangemang_attendance").upsert({
                arrangemang_id: arrangementId,
                kar_id: expectedKarId,
                data
            }, { onConflict: "arrangemang_id" });
            if (error) throw error;
        }, guard);
        if (!guard()) throw new Error("Inloggning eller kår ändrades innan deltagarlistan hann sparas.");
        loadRevision++;
        requestedKey = expectedKey;
        loading = false;
        attendanceByArrangement.set(arrangementId, data);
        loadError = "";
        notify();
        return cloneData(data);
    }

    async function searchScouts(query) {
        const search = String(query || "").trim();
        if (!canWrite() || !auth()?.canReadScouts?.() || search.length < 2) return [];
        const expectedKarId = karId();
        const expectedUserId = userId();
        const { data, error } = await client()
            .from("scouts")
            .select("id, namn, fodelsear")
            .eq("kar_id", expectedKarId)
            .eq("aktiv", true)
            .ilike("namn", `%${search}%`)
            .order("namn")
            .limit(15);
        if (error) throw error;
        if (!canWrite() || karId() !== expectedKarId || userId() !== expectedUserId) return [];
        return (data || []).map(scout => ({
            id: String(scout.id),
            name: String(scout.namn || "").trim(),
            birthYear: Number(scout.fodelsear) || null
        })).filter(scout => scout.id && scout.name);
    }

    function refresh() {
        requestedKey = "";
        load(true);
    }

    window.GTScoutArrangementAttendance = {
        init(config = {}) {
            onChange = config.onChange || null;
            if (initialized) return;
            initialized = true;
            auth()?.onChange?.(refresh);
            window.addEventListener("online", refresh);
        },
        canRead,
        canWrite,
        get,
        getEffectiveAttendees,
        getError: () => loadError,
        isLoading: () => loading,
        setArrangements,
        save,
        searchScouts
    };
})();
