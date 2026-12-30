(function () {
    const COVER_BUCKET = "leader-document-covers";
    const MAX_COVER_SIZE = 5 * 1024 * 1024;
    const COVER_TYPES = {
        "image/jpeg": "jpg",
        "image/png": "png",
        "image/webp": "webp"
    };
    const TYPE_LABELS = {
        brev: "Brev",
        dokument: "Dokument",
        bilaga: "Bilaga",
        lank: "Webblänk"
    };

    let pageInitialized = false;
    let loadRevision = 0;
    let currentState = null;
    let currentUserId = null;
    let records = [];
    let order = window.GTScoutLeaderDocumentOrder.parse(null);
    let orderBusy = false;
    let writeBusy = false;
    let orderReady = false;
    let editingId = "";
    let editingKarId = "";
    let coverPreviewRevision = 0;
    let localCoverPreviewUrl = "";
    let modalTrigger = null;

    const auth = () => window.GTScoutAuth;
    const client = () => auth()?.getClient?.() || null;

    function escapeHtml(value) {
        return String(value ?? "").replace(/[&<>"']/g, char => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
        }[char]));
    }

    function status(message, isError = false) {
        ["leaderDocumentAdminStatus", "leaderDocumentFormStatus", "leaderDocumentSortStatus"].forEach(id => {
            const element = document.getElementById(id);
            element.textContent = message || "";
            element.classList.toggle("hidden", !message);
            element.classList.toggle("auth-message--error", isError);
        });
    }

    function selectedKarId() {
        return document.getElementById("leaderDocumentKar").value;
    }

    function titleFor(record) {
        if (record.kind === "welcome") return "Välkomstbrev";
        if (record.kind === "guide") return "Ledar Guide";
        if (record.kind === "handbook") return "Kårhandbok";
        if (record.kind === "safety") return "Säker scout";
        if (record.kind === "crisis") return "Krisplan";
        return record.title || TYPE_LABELS[record.kind] || "Dokument";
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
        const groupNames = new Set(["Ledardokument"]);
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
        function row(item, index, siblings, group, action) {
            const record = item.record;
            const title = titleFor(record);
            return `<div class="admin-row leader-document-admin-row">
                <div class="leader-document-admin-copy">
                    <strong>${escapeHtml(title)}</strong>
                    <small>${escapeHtml(TYPE_LABELS[record.kind] || record.kind)}</small>
                </div>
                <div class="admin-row-actions">
                    ${arrow(action, -1, title, { group, item: item.key }, index === 0)}
                    ${arrow(action, 1, title, { group, item: item.key }, index === siblings.length - 1)}
                </div>
            </div>`;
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
                ${group.items.map((item, index) => `
                    ${row(item, index, group.items, group.name, "move-document")}
                    ${item.attachments.length ? `<div class="leader-document-admin-attachments">
                        <strong>Bilagor till ${escapeHtml(titleFor(item.record))}</strong>
                        ${item.attachments.map((attachment, attachmentIndex) => row(attachment, attachmentIndex, item.attachments, group.name, "move-attachment")).join("")}
                    </div>` : ""}
                `).join("")}
            </section>`).join("");
    }

    async function loadRecords() {
        const revision = ++loadRevision;
        const karId = selectedKarId();
        orderReady = false;
        records = [];
        order = window.GTScoutLeaderDocumentOrder.parse(null);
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
                    .select("id, kar_id, kind, title, description, url, sort_order, cover_path, group_name, parent_document_id")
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
        const isAttachment = document.getElementById("leaderDocumentKind").value === "bilaga";
        const select = document.getElementById("leaderDocumentParent");
        const previous = select.value;
        const parents = records.filter(record => record.kar_id === selectedKarId() && record.kind === "dokument" && record.id !== editingId);
        select.innerHTML = '<option value="">Välj dokument</option>' + parents
            .map(record => `<option value="${escapeHtml(record.id)}">${escapeHtml(titleFor(record))} · ${escapeHtml(record.group_name || "Ledardokument")}</option>`)
            .join("");
        select.value = parents.some(record => record.id === previous) ? previous : "";
        select.required = isAttachment;
        select.disabled = !isAttachment;
        document.getElementById("leaderDocumentParentField").classList.toggle("hidden", !isAttachment);
        const category = document.getElementById("leaderDocumentGroup");
        category.required = !isAttachment;
        category.disabled = isAttachment;
        document.getElementById("leaderDocumentGroupField").classList.toggle("hidden", isAttachment);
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
        document.getElementById("leaderDocumentFormTitle").textContent = "Lägg till dokument eller länk";
        document.getElementById("leaderDocumentDelete").classList.add("hidden");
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
        document.getElementById("leaderDocumentTitle").value = record.title || "";
        document.getElementById("leaderDocumentUrl").value = record.url;
        document.getElementById("leaderDocumentDescription").value = record.description || "";
        document.getElementById("leaderDocumentGroup").value = record.group_name || "";
        document.getElementById("leaderDocumentSubmit").textContent = "Spara ändringar";
        document.getElementById("leaderDocumentFormTitle").textContent = record.kind === "lank" ? "Redigera webblänk" : "Redigera dokument";
        document.getElementById("leaderDocumentDelete").classList.remove("hidden");
        updateKindOptions();
        document.getElementById("leaderDocumentParent").value = record.parent_document_id || "";
        loadExistingCoverPreview(record);
    }

    function closeModals(restoreFocus = true, force = false) {
        if (writeBusy && !force) return;
        document.getElementById("leaderDocumentFormModal").classList.add("hidden");
        document.getElementById("leaderDocumentSortModal").classList.add("hidden");
        resetForm();
        if (restoreFocus && modalTrigger?.isConnected) modalTrigger.focus();
        modalTrigger = null;
    }

    function openModal(id) {
        if (writeBusy || !orderReady || !isWriteAllowed(selectedKarId())) {
            status("Dokumenthanteringen är inte tillgänglig eller du saknar behörighet.", true);
            return false;
        }
        modalTrigger = document.activeElement;
        status("");
        document.getElementById(id).classList.remove("hidden");
        return true;
    }

    function openAdd() {
        if (!openModal("leaderDocumentFormModal")) return;
        resetForm();
        document.getElementById("leaderDocumentKind").focus();
    }

    function openEdit(id) {
        if (!orderReady || !records.some(record => record.id === id && record.kar_id === selectedKarId())) {
            status("Dokumentet är inte tillgängligt. Försök igen när listan har laddats.", true);
            return;
        }
        if (!openModal("leaderDocumentFormModal")) return;
        editRecord(id);
        document.getElementById("leaderDocumentTitle").focus();
    }

    function openSort() {
        if (!openModal("leaderDocumentSortModal")) return;
        document.getElementById("leaderDocumentSortClose").focus();
    }

    function isWriteAllowed(karId) {
        const profile = auth()?.getProfile?.();
        return currentState?.role === "admin"
            && Boolean(karId)
            && selectedKarId() === karId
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
        const groupItems = layout[groupIndex].items;
        const items = action === "move-group" ? layout
            : action === "move-attachment" ? groupItems.find(item => item.attachments.some(attachment => attachment.key === key))?.attachments
            : groupItems;
        if (!items) return;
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
            documents: layout.flatMap(group => group.items.flatMap(item => [item.key, ...item.attachments.map(attachment => attachment.key)]))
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
            window.GTScoutLeaderDocuments?.refresh();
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
        if (writeBusy) return;
        const db = client();
        const karId = editingId ? editingKarId : selectedKarId();
        if (!db || !orderReady || !isWriteAllowed(karId)) {
            status("Dokumenthanteringen är inte tillgänglig eller du saknar behörighet.", true);
            return;
        }

        const kind = document.getElementById("leaderDocumentKind").value;
        const title = document.getElementById("leaderDocumentTitle").value.trim();
        const parentId = kind === "bilaga" ? document.getElementById("leaderDocumentParent").value : null;
        const parent = records.find(record => record.id === parentId && record.id !== editingId && record.kind === "dokument" && record.kar_id === karId);
        const category = kind === "bilaga"
            ? parent?.group_name?.trim() || "Ledardokument"
            : document.getElementById("leaderDocumentGroup").value.trim();
        if (!["brev", "dokument", "bilaga", "lank"].includes(kind)) {
            status("Välj en giltig dokumenttyp.", true);
            return;
        }
        if (!title) {
            status("Ange ett namn.", true);
            return;
        }
        if (!category) {
            status("Välj eller ange en kategori.", true);
            return;
        }
        if (kind === "bilaga" && !parent) {
            status("Välj ett dokument i kåren som bilagan hör till.", true);
            return;
        }
        if (kind !== "dokument" && records.some(record => record.parent_document_id === editingId)) {
            status("Flytta dokumentets bilagor innan du ändrar dess typ.", true);
            return;
        }
        const urlValue = document.getElementById("leaderDocumentUrl").value.trim();
        let url;
        try {
            url = new URL(urlValue);
        } catch {
            status("Ange en giltig webbadress.", true);
            return;
        }
        if (url.protocol !== "https:") {
            status("Länkar måste börja med https://.", true);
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
            group_name: category,
            parent_document_id: parentId,
            url: url.href,
            sort_order: editingRecord?.sort_order ?? records.length,
            cover_path: coverPath
        };
        const submit = document.getElementById("leaderDocumentSubmit");
        writeBusy = true;
        submit.disabled = true;
        status(editingId ? "Sparar ändringar …" : "Lägger till länk …");
        let uploadedCoverPath = "";
        let saved = false;
        try {
            if (coverFile) {
                uploadedCoverPath = coverPath;
                await uploadCover(db, coverPath, coverFile, userId, karId);
            }
            if (!retryGuard(userId, karId)) return;
            await window.GTScoutSyncRetry.withRetry(async () => {
                const result = wasEditing
                    ? await db.from("leader_documents").update(payload).eq("id", documentId).eq("kar_id", karId)
                    : await db.from("leader_documents").upsert(payload, { onConflict: "id" });
                if (result.error) throw result.error;
            }, () => retryGuard(userId, karId));
            saved = true;
            if (!retryGuard(userId, karId)) return;
            let cleanupError = null;
            if (oldCoverPath && oldCoverPath !== coverPath) {
                try {
                    await removeCover(db, oldCoverPath, userId, karId);
                } catch (error) {
                    cleanupError = error;
                }
            }
            if (!retryGuard(userId, karId)) return;
            closeModals(true, true);
            window.GTScoutLeaderDocuments?.refresh();
            const loaded = await loadRecords();
            if (loaded) {
                const message = wasEditing ? "Länken uppdaterades." : "Länken lades till.";
                status(cleanupError
                    ? `${message} Den gamla omslagsbilden kunde inte rensas: ${cleanupError.message || "okänt fel"}`
                    : message, Boolean(cleanupError));
            }
        } catch (error) {
            if (!retryGuard(userId, karId)) return;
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
            writeBusy = false;
            submit.disabled = false;
        }
    }

    async function deleteRecord(id) {
        if (writeBusy) return;
        const record = records.find(item => item.id === id);
        if (!orderReady || !record || !isWriteAllowed(record.kar_id)) {
            status("Du saknar behörighet att ta bort länken.", true);
            return;
        }
        const hasAttachments = records.some(item => item.parent_document_id === id);
        if (!window.confirm(`Ta bort länken till ${titleFor(record)}?${hasAttachments ? " Bilagorna behålls utan koppling till något dokument." : ""}`)) return;

        const userId = auth()?.getUser?.()?.id;
        writeBusy = true;
        document.getElementById("leaderDocumentDelete").disabled = true;
        status("Tar bort länk …");
        try {
            const db = client();
            await window.GTScoutSyncRetry.withRetry(async () => {
                const { error } = await db.from("leader_documents").delete().eq("id", id).eq("kar_id", record.kar_id);
                if (error) throw error;
            }, () => retryGuard(userId, record.kar_id));
            if (!retryGuard(userId, record.kar_id)) return;
            let cleanupError = null;
            if (record.cover_path) {
                try {
                    await removeCover(db, record.cover_path, userId, record.kar_id);
                } catch (error) {
                    cleanupError = error;
                }
            }
            if (!retryGuard(userId, record.kar_id)) return;
            closeModals(true, true);
            window.GTScoutLeaderDocuments?.refresh();
            const loaded = await loadRecords();
            if (loaded) {
                status(cleanupError
                    ? `Länken togs bort, men omslagsbilden kunde inte rensas: ${cleanupError.message || "okänt fel"}`
                    : "Länken togs bort.", Boolean(cleanupError));
            }
        } catch (error) {
            if (!retryGuard(userId, record.kar_id)) return;
            status(`Kunde inte ta bort länken: ${error.message || "okänt fel"}`, true);
        } finally {
            writeBusy = false;
            document.getElementById("leaderDocumentDelete").disabled = false;
        }
    }

    async function syncVisibility(state) {
        const revision = ++loadRevision;
        const userId = auth()?.getUser?.()?.id || null;
        if (currentState && (currentState.karId !== state.karId || currentUserId !== userId)) {
            closeModals(false, true);
        }
        currentState = state;
        currentUserId = userId;
        const section = document.getElementById("leaderDocumentsAdminSection");
        if (!section) return;
        const isAdmin = !state.loading && state.role === "admin";
        section.classList.toggle("hidden", !isAdmin);
        if (!isAdmin) {
            orderReady = false;
            records = [];
            order = window.GTScoutLeaderDocumentOrder.parse(null);
            closeModals(false, true);
            document.getElementById("leaderDocumentKar").value = "";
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
            window.GTScoutLeaderDocuments?.refresh();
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
        document.getElementById("leaderDocumentKind").addEventListener("change", updateKindOptions);
        document.getElementById("leaderDocumentCover").addEventListener("change", onCoverChange);
        document.getElementById("leaderDocumentCoverRemove").addEventListener("change", onCoverRemoveChange);
        document.getElementById("leaderDocumentKar").addEventListener("change", () => {
            closeModals(false, true);
            return loadRecords();
        });
        document.getElementById("leaderDocumentsAdd").addEventListener("click", openAdd);
        document.getElementById("leaderDocumentsSort").addEventListener("click", openSort);
        document.getElementById("leaderDocumentCancel").addEventListener("click", () => closeModals());
        document.getElementById("leaderDocumentFormClose").addEventListener("click", () => closeModals());
        document.getElementById("leaderDocumentSortClose").addEventListener("click", () => closeModals());
        document.getElementById("leaderDocumentDelete").addEventListener("click", () => deleteRecord(editingId));
        ["leaderDocumentFormModal", "leaderDocumentSortModal"].forEach(id => {
            const modal = document.getElementById(id);
            modal.addEventListener("click", event => {
                if (event.target === modal) closeModals();
            });
            modal.addEventListener("keydown", event => {
                if (event.key === "Escape") {
                    event.preventDefault();
                    closeModals();
                } else if (event.key === "Tab") {
                    const focusable = [...modal.querySelectorAll("button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled])")]
                        .filter(element => element.getClientRects().length);
                    if (!focusable.length) return;
                    const index = focusable.indexOf(document.activeElement);
                    if (event.shiftKey && index <= 0) {
                        event.preventDefault();
                        focusable[focusable.length - 1].focus();
                    } else if (!event.shiftKey && (index < 0 || index === focusable.length - 1)) {
                        event.preventDefault();
                        focusable[0].focus();
                    }
                }
            });
        });
        document.getElementById("leaderDocumentAdminList").addEventListener("click", event => {
            const button = event.target.closest("[data-document-action]");
            if (!button) return;
            if (["move-group", "move-document", "move-attachment"].includes(button.dataset.documentAction)) {
                return moveItem(button.dataset.documentAction, button.dataset.group, button.dataset.key, Number(button.dataset.direction));
            }
        });
        auth()?.onChange?.(syncVisibility);
    }

    window.GTScoutLeaderDocumentsAdmin = { openEdit };

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})();
