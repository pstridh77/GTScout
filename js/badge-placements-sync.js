/**
 * Synkar kårens rekommenderade märkesplaceringar mot Supabase.
 */
(function () {
    const MAX_PLACEMENT_LENGTH = 200;

    let placements = new Map();
    let loadedForKarId = null;
    let loadError = null;
    let loadRevision = 0;
    let initialized = false;
    let onChange = null;

    const auth = () => window.GTScoutAuth;
    const client = () => auth()?.getClient() || null;
    const karId = () => auth()?.getState().karId || null;
    const userId = () => auth()?.getUser()?.id || null;

    function canRead() {
        return Boolean(client() && auth()?.isSignedIn() && karId());
    }

    function canWrite() {
        return canRead() && auth()?.isLeader();
    }

    function notify() {
        onChange?.();
    }

    async function reload() {
        const currentKarId = karId();
        const revision = ++loadRevision;
        if (!canRead()) {
            placements = new Map();
            loadedForKarId = null;
            loadError = null;
            notify();
            return;
        }
        if (loadedForKarId !== currentKarId) {
            placements = new Map();
            loadedForKarId = null;
            loadError = null;
            notify();
        }

        try {
            const { data, error } = await client()
                .from("badge_placements")
                .select("badge_id, placement")
                .eq("kar_id", currentKarId);
            if (error) throw error;
            if (revision !== loadRevision || !canRead() || karId() !== currentKarId) return;

            placements = new Map((data || []).map(row => [String(row.badge_id), String(row.placement)]));
            loadedForKarId = currentKarId;
            loadError = null;
        } catch (error) {
            if (revision !== loadRevision || !canRead() || karId() !== currentKarId) return;
            loadedForKarId = currentKarId;
            loadError = error.message || "Okänt fel.";
            console.error("Kunde inte hämta kårens märkesplaceringar", error);
        } finally {
            if (revision === loadRevision) notify();
        }
    }

    async function ensureLoaded() {
        if (!canRead()) return;
        const currentKarId = karId();
        if (loadedForKarId === currentKarId) {
            if (loadError) throw new Error(`Kårens märkesplaceringar kunde inte hämtas: ${loadError}`);
            return;
        }
        await reload();
        if (loadError) throw new Error(`Kårens märkesplaceringar kunde inte hämtas: ${loadError}`);
    }

    async function savePlacement(badgeId, value) {
        if (!canWrite()) throw new Error("Endast ledare och administratörer kan ändra kårens märkesplacering.");
        const id = String(badgeId || "").trim();
        const placement = String(value ?? "").trim();
        if (!id) throw new Error("Märket saknar ett giltigt ID.");
        if (placement.length > MAX_PLACEMENT_LENGTH) {
            throw new Error(`Placeringen får vara högst ${MAX_PLACEMENT_LENGTH} tecken.`);
        }

        const currentKarId = karId();
        const currentUserId = userId();
        const writeGuard = () => canWrite()
            && karId() === currentKarId
            && userId() === currentUserId;
        const operation = async () => {
            const query = placement
                ? client().from("badge_placements").upsert({
                    kar_id: currentKarId,
                    badge_id: id,
                    placement,
                    updated_by: currentUserId
                }, { onConflict: "kar_id,badge_id" })
                : client().from("badge_placements").delete()
                    .eq("kar_id", currentKarId)
                    .eq("badge_id", id);
            const { error } = await query;
            if (error) throw error;
        };

        try {
            await window.GTScoutSyncRetry.withRetry(operation, writeGuard);
        } catch (error) {
            console.error("Kunde inte spara kårens märkesplacering", error);
            throw new Error(`Kårens märkesplacering kunde inte sparas: ${error.message || "Okänt fel."}`);
        }

        if (!writeGuard()) return;
        if (placement) placements.set(id, placement);
        else placements.delete(id);
        loadedForKarId = currentKarId;
        loadError = null;
        notify();
    }

    function handleAuthChange() {
        reload();
    }

    window.GTScoutBadgePlacements = {
        init(config = {}) {
            onChange = typeof config.onChange === "function" ? config.onChange : null;
            if (initialized) return;
            initialized = true;
            auth()?.onChange(handleAuthChange);
            reload();
        },
        canWrite,
        ensureLoaded,
        isLoaded() {
            return Boolean(karId() && loadedForKarId === karId() && !loadError);
        },
        getPlacement(badgeId) {
            return placements.get(String(badgeId || "")) || "";
        },
        getLoadError() {
            return loadError;
        },
        reload,
        savePlacement
    };
})();
