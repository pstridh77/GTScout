(function () {
    const TYPE_LABELS = {
        welcome: "Välkomstbrev",
        guide: "Ledar Guide",
        handbook: "Kårhandbok",
        safety: "Säker scout",
        crisis: "Krisplan",
        appendix: "Bilaga till kårhandboken"
    };
    const PRIMARY_TITLES = {
        welcome: "Välkomstbrev",
        guide: "Ledar Guide",
        handbook: "Kårhandbok",
        safety: "Säker scout",
        crisis: "Krisplan"
    };

    let pageInitialized = false;
    let loadRevision = 0;
    let currentState = null;
    let records = [];
    let editingId = "";
    let editingKarId = "";

    const auth = () => window.GTScoutAuth;
    const client = () => auth()?.getClient?.() || null;

    function escapeHtml(value) {
        return String(value ?? "").replace(/[&<>"']/g, char => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
        }[char]));
    }

    function status(message, isError = false) {
        const element = document.getElementById("leaderDocumentAdminStatus");
        element.textContent = message || "";
        element.classList.toggle("hidden", !message);
        element.classList.toggle("auth-message--error", isError);
    }

    function selectedKarId() {
        return document.getElementById("leaderDocumentKar").value;
    }

    function titleFor(record) {
        return record.kind === "appendix" ? record.title : PRIMARY_TITLES[record.kind] || record.title;
    }

    function renderRecords() {
        const list = document.getElementById("leaderDocumentAdminList");
        if (!records.length) {
            list.innerHTML = '<p class="auth-note">Inga dokumentlänkar har lagts till för den här kåren ännu.</p>';
            return;
        }
        list.innerHTML = records.map(record => `
            <div class="admin-row leader-document-admin-row">
                <div class="leader-document-admin-copy">
                    <strong>${escapeHtml(titleFor(record))}</strong>
                    <small>${escapeHtml(TYPE_LABELS[record.kind] || record.kind)} · ${escapeHtml(record.url)}</small>
                </div>
                <div class="admin-row-actions">
                    <button class="btn-secondary" type="button" data-document-action="edit" data-document-id="${escapeHtml(record.id)}">Redigera</button>
                    <button class="btn-secondary" type="button" data-document-action="delete" data-document-id="${escapeHtml(record.id)}">Ta bort</button>
                </div>
            </div>`).join("");
    }

    async function loadRecords() {
        const revision = ++loadRevision;
        const karId = selectedKarId();
        if (!karId) {
            records = [];
            renderRecords();
            status("Välj en kår för att hantera dess dokumentlänkar.");
            return false;
        }

        status("Hämtar dokumentlänkar …");
        try {
            const { data, error } = await client()
                .from("leader_documents")
                .select("id, kar_id, kind, title, description, url, sort_order")
                .eq("kar_id", karId)
                .order("sort_order")
                .order("title");
            if (error) throw error;
            if (revision !== loadRevision) return;
            records = data || [];
            renderRecords();
            status("");
            updateKindOptions();
            return true;
        } catch (error) {
            if (revision !== loadRevision) return;
            records = [];
            renderRecords();
            status(`Kunde inte hämta dokumentlänkar: ${error.message || "okänt fel"}`, true);
            return false;
        }
    }

    function updateKindOptions() {
        const select = document.getElementById("leaderDocumentKind");
        const currentValue = select.value;
        [...select.options].forEach(option => {
            if (option.value === "appendix") {
                option.disabled = false;
                return;
            }
            const duplicate = records.find(record => record.kind === option.value && record.id !== editingId);
            option.disabled = Boolean(duplicate);
        });
        if (!editingId && select.selectedOptions[0]?.disabled) {
            const available = [...select.options].find(option => !option.disabled);
            if (available) select.value = available.value;
        } else {
            select.value = currentValue;
        }
        updateTitleField();
    }

    function updateTitleField() {
        const isAppendix = document.getElementById("leaderDocumentKind").value === "appendix";
        const titleField = document.getElementById("leaderDocumentTitleField");
        titleField.classList.toggle("hidden", !isAppendix);
        document.getElementById("leaderDocumentTitle").required = isAppendix;
    }

    function resetForm() {
        const form = document.getElementById("leaderDocumentForm");
        form.reset();
        document.getElementById("leaderDocumentId").value = "";
        document.getElementById("leaderDocumentSubmit").textContent = "Lägg till länk";
        document.getElementById("leaderDocumentCancel").classList.add("hidden");
        editingId = "";
        editingKarId = "";
        updateKindOptions();
    }

    function editRecord(id) {
        const record = records.find(item => item.id === id);
        if (!record) return;
        editingId = record.id;
        editingKarId = record.kar_id;
        document.getElementById("leaderDocumentId").value = record.id;
        document.getElementById("leaderDocumentKind").value = record.kind;
        document.getElementById("leaderDocumentTitle").value = record.kind === "appendix" ? record.title : "";
        document.getElementById("leaderDocumentUrl").value = record.url;
        document.getElementById("leaderDocumentDescription").value = record.description || "";
        document.getElementById("leaderDocumentSubmit").textContent = "Spara ändringar";
        document.getElementById("leaderDocumentCancel").classList.remove("hidden");
        updateKindOptions();
        document.getElementById("leaderDocumentForm").scrollIntoView({ behavior: "smooth", block: "center" });
    }

    function isWriteAllowed(karId) {
        const profile = auth()?.getProfile?.();
        return currentState?.role === "admin"
            && Boolean(karId)
            && (profile?.kar_id === karId || (!profile?.kar_id && profile?.role === "admin"));
    }

    function retryGuard(userId, karId) {
        const profile = auth()?.getProfile?.();
        return auth()?.getUser?.()?.id === userId
            && auth()?.getRole?.() === "admin"
            && selectedKarId() === karId
            && (profile?.kar_id === karId || (!profile?.kar_id && profile?.role === "admin"));
    }

    async function onSubmit(event) {
        event.preventDefault();
        const db = client();
        const karId = editingId ? editingKarId : selectedKarId();
        if (!db || !isWriteAllowed(karId)) {
            status("Du saknar behörighet att ändra länkar för den här kåren.", true);
            return;
        }

        const kind = document.getElementById("leaderDocumentKind").value;
        const title = kind === "appendix"
            ? document.getElementById("leaderDocumentTitle").value.trim()
            : PRIMARY_TITLES[kind];
        const urlValue = document.getElementById("leaderDocumentUrl").value.trim();
        let url;
        try {
            url = new URL(urlValue);
        } catch {
            status("Ange en giltig Teams-länk.", true);
            return;
        }
        if (url.protocol !== "https:") {
            status("Teams-länkar måste börja med https://.", true);
            return;
        }

        const existing = records.find(record => record.kind === kind && record.id !== editingId);
        if (kind !== "appendix" && existing) {
            status(`${PRIMARY_TITLES[kind]} har redan en länk. Redigera den befintliga posten i stället.`, true);
            return;
        }

        const userId = auth()?.getUser?.()?.id;
        const wasEditing = Boolean(editingId);
        const payload = {
            id: editingId || crypto.randomUUID(),
            kar_id: karId,
            kind,
            title,
            description: document.getElementById("leaderDocumentDescription").value.trim() || null,
            url: url.href,
            sort_order: kind === "appendix" ? records.filter(item => item.kind === "appendix").length : 0
        };
        const submit = document.getElementById("leaderDocumentSubmit");
        submit.disabled = true;
        status(editingId ? "Sparar ändringar …" : "Lägger till länk …");
        try {
            await window.GTScoutSyncRetry.withRetry(async () => {
                const result = editingId
                    ? await db.from("leader_documents").update(payload).eq("id", editingId).eq("kar_id", karId)
                    : await db.from("leader_documents").upsert(payload, { onConflict: "id" });
                if (result.error) throw result.error;
            }, () => retryGuard(userId, karId));
            resetForm();
            const loaded = await loadRecords();
            if (loaded) status(wasEditing ? "Länken uppdaterades." : "Länken lades till.");
        } catch (error) {
            status(`Kunde inte spara länken: ${error.message || "okänt fel"}`, true);
        } finally {
            submit.disabled = false;
        }
    }

    async function deleteRecord(id) {
        const record = records.find(item => item.id === id);
        if (!record || !isWriteAllowed(record.kar_id)) {
            status("Du saknar behörighet att ta bort länken.", true);
            return;
        }
        if (!window.confirm(`Ta bort länken till ${titleFor(record)}?`)) return;

        const userId = auth()?.getUser?.()?.id;
        status("Tar bort länk …");
        try {
            await window.GTScoutSyncRetry.withRetry(async () => {
                const { error } = await client().from("leader_documents").delete().eq("id", id).eq("kar_id", record.kar_id);
                if (error) throw error;
            }, () => retryGuard(userId, record.kar_id));
            if (editingId === id) resetForm();
            const loaded = await loadRecords();
            if (loaded) status("Länken togs bort.");
        } catch (error) {
            status(`Kunde inte ta bort länken: ${error.message || "okänt fel"}`, true);
        }
    }

    async function syncVisibility(state) {
        const revision = ++loadRevision;
        currentState = state;
        const section = document.getElementById("leaderDocumentsAdminSection");
        if (!section) return;
        const isAdmin = !state.loading && state.role === "admin";
        section.classList.toggle("hidden", !isAdmin);
        if (!isAdmin) return;

        const db = client();
        if (!db) {
            status("Supabase är inte tillgängligt. Kontrollera anslutningen och försök igen.", true);
            return;
        }

        status("Hämtar kårer …");
        try {
            const { data, error } = await db.from("kar").select("id, namn").order("namn");
            if (error) throw error;
            if (revision !== loadRevision) return;
            const profileKarId = state.karId;
            const karer = profileKarId ? (data || []).filter(kar => kar.id === profileKarId) : (data || []);
            const select = document.getElementById("leaderDocumentKar");
            const previous = select.value;
            select.innerHTML = karer.map(kar => `<option value="${escapeHtml(kar.id)}">${escapeHtml(kar.namn)}</option>`).join("");
            if (karer.some(kar => kar.id === previous)) select.value = previous;
            else if (profileKarId && karer.some(kar => kar.id === profileKarId)) select.value = profileKarId;
            document.getElementById("leaderDocumentKarField").classList.toggle("hidden", Boolean(profileKarId));
            select.disabled = Boolean(profileKarId);
            if (!karer.length) {
                records = [];
                renderRecords();
                status("Det finns ingen kår att hantera.");
                return;
            }
            await loadRecords();
        } catch (error) {
            if (revision !== loadRevision) return;
            status(`Kunde inte hämta kårer: ${error.message || "okänt fel"}`, true);
        }
    }

    function init() {
        if (pageInitialized) return;
        pageInitialized = true;
        document.getElementById("leaderDocumentForm").addEventListener("submit", onSubmit);
        document.getElementById("leaderDocumentKind").addEventListener("change", updateTitleField);
        document.getElementById("leaderDocumentKar").addEventListener("change", () => {
            resetForm();
            loadRecords();
        });
        document.getElementById("leaderDocumentCancel").addEventListener("click", resetForm);
        document.getElementById("leaderDocumentAdminList").addEventListener("click", event => {
            const button = event.target.closest("[data-document-action]");
            if (!button) return;
            if (button.dataset.documentAction === "edit") editRecord(button.dataset.documentId);
            if (button.dataset.documentAction === "delete") deleteRecord(button.dataset.documentId);
        });
        auth()?.onChange?.(syncVisibility);
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})();
