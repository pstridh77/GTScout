(function () {
    const COVER_BUCKET = "leader-document-covers";
    const MAX_COVER_SIZE = 5 * 1024 * 1024;
    const COVER_TYPES = {
        "image/jpeg": "jpg",
        "image/png": "png",
        "image/webp": "webp"
    };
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
    let order = window.GTScoutLeaderDocumentOrder.parse(null);
    let orderBusy = false;
    let orderReady = false;
    let editingId = "";
    let editingKarId = "";
    let coverPreviewRevision = 0;
    let localCoverPreviewUrl = "";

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

    function clearLocalCoverPreview() {
        if (localCoverPreviewUrl) URL.revokeObjectURL(localCoverPreviewUrl);
        localCoverPreviewUrl = "";
    }

    function showCoverPreview(url, name) {
        document.getElementById("leaderDocumentCoverPreviewImage").src = url;
        document.getElementById("leaderDocumentCoverPreviewName").textContent = name || "";
        document.getElementById("leaderDocumentCoverPreview").classList.remove("hidden");
    }

    function hideCoverPreview() {
        document.getElementById("leaderDocumentCoverPreview").classList.add("hidden");
    }

    async function loadExistingCoverPreview(record) {
        const revision = ++coverPreviewRevision;
        const removeField = document.getElementById("leaderDocumentCoverRemoveField");
        removeField.classList.toggle("hidden", !record.cover_path);
        if (!record.cover_path) {
            hideCoverPreview();
            return;
        }

        status("Hämtar befintlig omslagsbild …");
        try {
            const { data, error } = await client().storage
                .from(COVER_BUCKET)
                .createSignedUrl(record.cover_path, 300);
            if (error) throw error;
            if (revision !== coverPreviewRevision || editingId !== record.id) return;
            if (!data?.signedUrl) throw new Error("Ingen tillfällig bildlänk kunde skapas.");
            showCoverPreview(data.signedUrl, "Befintlig omslagsbild");
            status("");
        } catch (error) {
            if (revision !== coverPreviewRevision || editingId !== record.id) return;
            hideCoverPreview();
            status(`Kunde inte visa befintlig omslagsbild: ${error.message || "okänt fel"}`, true);
        }
    }

    function onCoverChange() {
        const file = document.getElementById("leaderDocumentCover").files[0];
        if (!file) return;
        coverPreviewRevision++;
        clearLocalCoverPreview();
        localCoverPreviewUrl = URL.createObjectURL(file);
        document.getElementById("leaderDocumentCoverRemove").checked = false;
        document.getElementById("leaderDocumentCoverRemoveField").classList.add("hidden");
        showCoverPreview(localCoverPreviewUrl, file.name);
    }

    function onCoverRemoveChange() {
        const remove = document.getElementById("leaderDocumentCoverRemove").checked;
        coverPreviewRevision++;
        if (remove) {
            hideCoverPreview();
            return;
        }
        const record = records.find(item => item.id === editingId);
        if (record?.cover_path) loadExistingCoverPreview(record);
    }

    function renderRecords() {
        const list = document.getElementById("leaderDocumentAdminList");
        const groupNames = new Set(["Kårens dokument", "Bilagor & småskrifter"]);
        records.forEach(record => {
            if (record.group_name?.trim()) groupNames.add(record.group_name.trim());
        });
        document.getElementById("leaderDocumentGroups").innerHTML = [...groupNames]
            .sort((left, right) => left.localeCompare(right, "sv"))
            .map(name => `<option value="${escapeHtml(name)}"></option>`).join("");
        if (!orderReady) {
            list.innerHTML = '<p class="auth-note">Dokumentens sortering är inte tillgänglig.</p>';
            return;
        }
        const groups = window.GTScoutLeaderDocumentOrder.build(records, order);
        function arrow(action, direction, name, key, disabled) {
            const label = `Flytta ${name} ${direction === -1 ? "uppåt" : "nedåt"}`;
            return `<button class="year-wheel-ring-order-button" type="button" data-document-action="${action}" data-group="${escapeHtml(key.group)}" data-key="${escapeHtml(key.item || "")}" data-direction="${direction}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}"${disabled || orderBusy ? " disabled" : ""}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${direction === -1 ? "m6 14 6-6 6 6" : "m6 10 6 6 6-6"}"/></svg></button>`;
        }
        list.innerHTML = groups.map((group, groupIndex) => `
            <section class="leader-document-admin-group">
                <div class="leader-document-admin-group-heading">
                    <strong>${escapeHtml(group.name)}</strong>
                    <div class="admin-row-actions">
                        ${arrow("move-group", -1, `gruppen ${group.name}`, { group: group.name }, groupIndex === 0)}
                        ${arrow("move-group", 1, `gruppen ${group.name}`, { group: group.name }, groupIndex === groups.length - 1)}
                    </div>
                </div>
                ${group.items.map((item, index) => {
                    const record = item.record;
                    const title = record ? titleFor(record) : item.type.title;
                    return `<div class="admin-row leader-document-admin-row">
                <div class="leader-document-admin-copy">
                    <strong>${escapeHtml(title)}</strong>
                    <small>${record ? `${escapeHtml(TYPE_LABELS[record.kind] || record.kind)} · ${escapeHtml(record.url)}` : "Länk läggs till av admin"}</small>
                </div>
                <div class="admin-row-actions">
                    ${arrow("move-document", -1, title, { group: group.name, item: item.key }, index === 0)}
                    ${arrow("move-document", 1, title, { group: group.name, item: item.key }, index === group.items.length - 1)}
                    ${record ? `<button class="btn-secondary" type="button" data-document-action="edit" data-document-id="${escapeHtml(record.id)}">Redigera</button>
                    <button class="btn-secondary" type="button" data-document-action="delete" data-document-id="${escapeHtml(record.id)}">Ta bort</button>` : ""}
                </div>
            </div>`;
                }).join("")}
            </section>`).join("");
    }

    async function loadRecords() {
        const revision = ++loadRevision;
        const karId = selectedKarId();
        orderReady = false;
        renderRecords();
        if (!karId) {
            records = [];
            renderRecords();
            status("Välj en kår för att hantera dess dokumentlänkar.");
            return false;
        }

        status("Hämtar dokumentlänkar …");
        try {
            const [documentsResult, orderResult] = await Promise.all([
                client().from("leader_documents")
                    .select("id, kar_id, kind, title, description, url, sort_order, cover_path, group_name")
                    .eq("kar_id", karId).order("sort_order").order("title"),
                client().from("leader_document_order")
                    .select("revision, groups, documents").eq("kar_id", karId).maybeSingle()
            ]);
            if (documentsResult.error) throw documentsResult.error;
            if (orderResult.error) throw orderResult.error;
            const loadedOrder = window.GTScoutLeaderDocumentOrder.parse(orderResult.data);
            if (revision !== loadRevision) return;
            records = documentsResult.data || [];
            order = loadedOrder;
            orderReady = true;
            renderRecords();
            status("");
            updateKindOptions();
            return true;
        } catch (error) {
            if (revision !== loadRevision) return;
            records = [];
            order = window.GTScoutLeaderDocumentOrder.parse(null);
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
        coverPreviewRevision++;
        clearLocalCoverPreview();
        const form = document.getElementById("leaderDocumentForm");
        form.reset();
        document.getElementById("leaderDocumentCoverPreviewImage").removeAttribute("src");
        document.getElementById("leaderDocumentCoverPreviewName").textContent = "";
        hideCoverPreview();
        document.getElementById("leaderDocumentCoverRemoveField").classList.add("hidden");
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
        resetForm();
        editingId = record.id;
        editingKarId = record.kar_id;
        document.getElementById("leaderDocumentId").value = record.id;
        document.getElementById("leaderDocumentKind").value = record.kind;
        document.getElementById("leaderDocumentTitle").value = record.kind === "appendix" ? record.title : "";
        document.getElementById("leaderDocumentUrl").value = record.url;
        document.getElementById("leaderDocumentDescription").value = record.description || "";
        document.getElementById("leaderDocumentGroup").value = record.group_name || "";
        document.getElementById("leaderDocumentSubmit").textContent = "Spara ändringar";
        document.getElementById("leaderDocumentCancel").classList.remove("hidden");
        updateKindOptions();
        loadExistingCoverPreview(record);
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

    async function moveItem(action, groupName, key, direction) {
        const karId = selectedKarId();
        if (orderBusy) return;
        if (!orderReady || !client() || !isWriteAllowed(karId)) {
            status("Sorteringen är inte tillgänglig eller du saknar behörighet att ändra den.", true);
            return;
        }
        const layout = window.GTScoutLeaderDocumentOrder.build(records, order);
        const groupIndex = layout.findIndex(group => group.name === groupName);
        if (groupIndex < 0 || ![-1, 1].includes(direction)) return;
        const items = action === "move-group" ? layout : layout[groupIndex].items;
        const index = action === "move-group" ? groupIndex : items.findIndex(item => item.key === key);
        const nextIndex = index + direction;
        if (index < 0 || nextIndex < 0 || nextIndex >= items.length) return;
        [items[index], items[nextIndex]] = [items[nextIndex], items[index]];

        const db = client();
        const userId = auth()?.getUser?.()?.id;
        const payload = {
            kar_id: karId,
            revision: crypto.randomUUID(),
            groups: layout.map(group => group.name),
            documents: layout.flatMap(group => group.items.map(item => item.key))
        };
        const expectedRevision = order.revision;
        const activeButton = document.activeElement;
        const restoreFocus = activeButton?.dataset.documentAction === action
            && activeButton.dataset.group === groupName
            && (action === "move-group" || activeButton.dataset.key === key);
        orderBusy = true;
        renderRecords();
        status("Sparar sorteringsordningen …");
        try {
            await window.GTScoutSyncRetry.withRetry(async () => {
                if (expectedRevision === null) {
                    const result = await db.from("leader_document_order").insert(payload);
                    if (!result.error) return;
                    if (result.error.code !== "23505") throw result.error;
                } else {
                    const result = await db.from("leader_document_order").update(payload)
                        .eq("kar_id", karId).eq("revision", expectedRevision).select("revision").maybeSingle();
                    if (result.error) throw result.error;
                    if (result.data) return;
                }
                const current = await db.from("leader_document_order")
                    .select("revision").eq("kar_id", karId).maybeSingle();
                if (current.error) throw current.error;
                if (current.data?.revision === payload.revision) return;
                const error = new Error("Sorteringsordningen har ändrats av någon annan. Ladda om sidan och försök igen.");
                error.code = "ORDER_CONFLICT";
                throw error;
            }, () => retryGuard(userId, karId));
            if (!retryGuard(userId, karId)) return;
            order = window.GTScoutLeaderDocumentOrder.parse(payload);
            status("Sorteringsordningen sparades.");
        } catch (error) {
            if (!retryGuard(userId, karId)) return;
            status(`Kunde inte spara sorteringsordningen: ${error.message || "okänt fel"}`, true);
        } finally {
            orderBusy = false;
            if (currentState?.role === "admin") {
                renderRecords();
                if (restoreFocus && retryGuard(userId, karId) && document.activeElement === document.body) {
                    const buttons = [...document.getElementById("leaderDocumentAdminList").querySelectorAll("[data-document-action]")]
                        .filter(button => button.dataset.documentAction === action && button.dataset.group === groupName
                            && (action === "move-group" || button.dataset.key === key) && !button.disabled);
                    (buttons.find(button => Number(button.dataset.direction) === direction) || buttons[0])?.focus();
                }
            }
        }
    }

    async function uploadCover(db, path, file, userId, karId) {
        await window.GTScoutSyncRetry.withRetry(async () => {
            const { error } = await db.storage.from(COVER_BUCKET).upload(path, file, {
                cacheControl: "300",
                contentType: file.type,
                upsert: true
            });
            if (error) throw error;
        }, () => retryGuard(userId, karId));
    }

    async function removeCover(db, path, userId, karId) {
        await window.GTScoutSyncRetry.withRetry(async () => {
            const { error } = await db.storage.from(COVER_BUCKET).remove([path]);
            if (error) throw error;
        }, () => retryGuard(userId, karId));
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

        const coverInput = document.getElementById("leaderDocumentCover");
        const coverFile = coverInput.files[0] || null;
        const removeExistingCover = document.getElementById("leaderDocumentCoverRemove").checked;
        const editingRecord = records.find(record => record.id === editingId);
        const oldCoverPath = editingRecord?.cover_path || null;
        if (coverFile && !Object.prototype.hasOwnProperty.call(COVER_TYPES, coverFile.type)) {
            status("Omslagsbilden måste vara JPEG, PNG eller WebP.", true);
            return;
        }
        if (coverFile && coverFile.size > MAX_COVER_SIZE) {
            status("Omslagsbilden får vara högst 5 MB.", true);
            return;
        }
        if (coverFile && removeExistingCover) {
            status("Välj antingen en ny omslagsbild eller att ta bort den befintliga.", true);
            return;
        }

        const userId = auth()?.getUser?.()?.id;
        const wasEditing = Boolean(editingId);
        const documentId = editingId || crypto.randomUUID();
        const coverPath = coverFile
            ? `${karId}/${documentId}/${crypto.randomUUID()}.${COVER_TYPES[coverFile.type]}`
            : (removeExistingCover ? null : oldCoverPath);
        const payload = {
            id: documentId,
            kar_id: karId,
            kind,
            title,
            description: document.getElementById("leaderDocumentDescription").value.trim() || null,
            group_name: document.getElementById("leaderDocumentGroup").value.trim() || null,
            url: url.href,
            sort_order: editingRecord?.sort_order ?? (kind === "appendix" ? records.filter(item => item.kind === "appendix").length : 0),
            cover_path: coverPath
        };
        const submit = document.getElementById("leaderDocumentSubmit");
        submit.disabled = true;
        status(editingId ? "Sparar ändringar …" : "Lägger till länk …");
        let uploadedCoverPath = "";
        let saved = false;
        try {
            if (coverFile) {
                uploadedCoverPath = coverPath;
                await uploadCover(db, coverPath, coverFile, userId, karId);
            }
            await window.GTScoutSyncRetry.withRetry(async () => {
                const result = editingId
                    ? await db.from("leader_documents").update(payload).eq("id", editingId).eq("kar_id", karId)
                    : await db.from("leader_documents").upsert(payload, { onConflict: "id" });
                if (result.error) throw result.error;
            }, () => retryGuard(userId, karId));
            saved = true;
            let cleanupError = null;
            if (oldCoverPath && oldCoverPath !== coverPath) {
                try {
                    await removeCover(db, oldCoverPath, userId, karId);
                } catch (error) {
                    cleanupError = error;
                }
            }
            resetForm();
            const loaded = await loadRecords();
            if (loaded) {
                const message = wasEditing ? "Länken uppdaterades." : "Länken lades till.";
                status(cleanupError
                    ? `${message} Den gamla omslagsbilden kunde inte rensas: ${cleanupError.message || "okänt fel"}`
                    : message, Boolean(cleanupError));
            }
        } catch (error) {
            let cleanupMessage = "";
            if (uploadedCoverPath && !saved) {
                try {
                    await removeCover(db, uploadedCoverPath, userId, karId);
                } catch (cleanupError) {
                    cleanupMessage = ` Omslagsbilden kunde inte rensas efter felet: ${cleanupError.message || "okänt fel"}.`;
                }
            }
            status(`Kunde inte spara länken: ${error.message || "okänt fel"}.${cleanupMessage}`, true);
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
            const db = client();
            await window.GTScoutSyncRetry.withRetry(async () => {
                const { error } = await db.from("leader_documents").delete().eq("id", id).eq("kar_id", record.kar_id);
                if (error) throw error;
            }, () => retryGuard(userId, record.kar_id));
            let cleanupError = null;
            if (record.cover_path) {
                try {
                    await removeCover(db, record.cover_path, userId, record.kar_id);
                } catch (error) {
                    cleanupError = error;
                }
            }
            if (editingId === id) resetForm();
            const loaded = await loadRecords();
            if (loaded) status(cleanupError
                ? `Länken togs bort, men omslagsbilden kunde inte rensas: ${cleanupError.message || "okänt fel"}`
                : "Länken togs bort.", Boolean(cleanupError));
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
        if (!isAdmin) {
            orderReady = false;
            records = [];
            order = window.GTScoutLeaderDocumentOrder.parse(null);
            return;
        }
        orderReady = false;
        renderRecords();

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
        document.getElementById("leaderDocumentCover").addEventListener("change", onCoverChange);
        document.getElementById("leaderDocumentCoverRemove").addEventListener("change", onCoverRemoveChange);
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
            if (button.dataset.documentAction === "move-group" || button.dataset.documentAction === "move-document") {
                return moveItem(button.dataset.documentAction, button.dataset.group, button.dataset.key, Number(button.dataset.direction));
            }
        });
        auth()?.onChange?.(syncVisibility);
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})();
