(function () {
    const COVER_BUCKET = "leader-document-covers";
    let revision = 0;
    let activeKarId = null;
    let currentState = null;
    const collapsedGroups = new Set();
    const expandedDocuments = new Set();
    const auth = () => window.GTScoutAuth;
    const paperclip = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11 12 19a5 5 0 0 1-7-7l8-8a3.5 3.5 0 0 1 5 5l-8 8a2 2 0 0 1-3-3l7-7"></path></svg>`;

    function escapeHtml(value) {
        return String(value ?? "").replace(/[&<>"']/g, char => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
        }[char]));
    }

    function safeUrl(value) {
        try {
            const url = new URL(value);
            return ["http:", "https:"].includes(url.protocol) ? url.href : "";
        } catch {
            return "";
        }
    }

    function bookArt(type, entry) {
        const coverUrl = entry?.coverUrl ? safeUrl(entry.coverUrl) : "";
        if (coverUrl) {
            return `<span class="leader-book-art leader-book-art--image" aria-hidden="true"><img class="leader-book-cover" src="${escapeHtml(coverUrl)}" alt=""></span>`;
        }
        if (type.className === "welcome") {
            return `<span class="leader-book-art leader-book-art--welcome" aria-hidden="true">
                <svg viewBox="0 0 64 48"><rect x="4" y="5" width="56" height="38" rx="4"></rect><path d="m6 8 26 21L58 8M6 41l18-16m34 16L40 25"></path></svg>
            </span>`;
        }
        if (type.kind === "bilaga") {
            return `<span class="leader-book-art leader-book-art--attachment" aria-hidden="true">${paperclip}</span>`;
        }
        if (type.kind === "lank") {
            return `<span class="leader-book-art leader-book-art--link" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"></circle><path d="M3 12h18M12 3c-3 3-3 15 0 18M12 3c3 3 3 15 0 18"></path></svg></span>`;
        }
        return `<span class="leader-book-art" aria-hidden="true">
            <span class="leader-book-art-mark">${type.className === "safety" ? "✦" : "✧"}</span>
            <span class="leader-book-art-rule"></span>
        </span>`;
    }

    function documentCard(type, entry, canEdit) {
        const title = entry?.title || type.title;
        const description = entry?.description || "";
        const eyebrow = type.title;
        const content = `
            ${bookArt(type, entry)}
            <span class="leader-book-copy">
                <span class="leader-book-eyebrow">${escapeHtml(eyebrow)}</span>
                <span class="leader-book-title">${escapeHtml(title)}</span>
                <span class="leader-book-description">${escapeHtml(description)}</span>
                <span class="leader-book-action">${entry ? (type.kind === "lank" ? "Öppna webbsida" : "Öppna dokument") : "Länk läggs till av admin"} <span aria-hidden="true">→</span></span>
            </span>`;
        const url = entry ? safeUrl(entry.url) : "";
        const card = url
            ? `<a class="leader-book leader-book--${type.className}" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${content}</a>`
            : `<article class="leader-book leader-book--${type.className} leader-book--unavailable" aria-disabled="true">${content}</article>`;
        if (!canEdit || !entry) return card;
        return `<div class="leader-book-frame">${card}
            <button class="leader-book-edit" type="button" data-edit-leader-document="${escapeHtml(entry.id)}" aria-label="Redigera ${escapeHtml(title)}" title="Redigera ${escapeHtml(title)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 5 5 5M4 20l4.2-.8L19 8.4 15.6 5 4.8 15.8 4 20Z"/></svg></button>
        </div>`;
    }

    function render(records, order, canEdit = false) {
        const books = document.getElementById("leaderDocumentsBooks");
        const groups = window.GTScoutLeaderDocumentOrder.build(records, order);
        books.innerHTML = groups
            .map(({ name, items }) => `<details class="recipe-meal-group" data-document-group="${escapeHtml(name)}"${collapsedGroups.has(name) ? "" : " open"}>
                <summary class="recipe-meal-summary"><strong>${escapeHtml(name)}</strong><span>${items.reduce((count, item) => count + 1 + item.attachments.length, 0)} st.</span></summary>
                <div class="leader-documents-books">${items.map(item => {
                    const attachmentNames = item.attachments.map(attachment => attachment.record.title).join(" · ");
                    return `<div class="leader-document-item">
                    ${documentCard(item.type, item.record, canEdit)}
                    ${item.attachments.length ? `<details class="leader-document-attachments" data-document-attachments="${escapeHtml(item.record.id)}"${expandedDocuments.has(item.record.id) ? " open" : ""}>
                        <summary aria-label="Bilagor till ${escapeHtml(item.record.title)}, ${item.attachments.length} st.: ${escapeHtml(attachmentNames)}">${paperclip}<span class="leader-document-attachments-summary"><span>Bilagor (${item.attachments.length})</span><span class="leader-document-attachments-names">${item.attachments.map(attachment => `<span>${escapeHtml(attachment.record.title)}</span>`).join("")}</span></span></summary>
                        <div class="leader-document-attachments-list">
                            ${item.attachments.map(attachment => documentCard(attachment.type, attachment.record, canEdit)).join("")}
                        </div>
                    </details>` : ""}
                </div>`;
                }).join("")}</div>
            </details>`).join("");
        updateCollapseAll();
    }

    function updateCollapseAll() {
        const groups = [...document.getElementById("leaderDocumentsBooks").querySelectorAll("[data-document-group]")];
        const allCollapsed = groups.length > 0 && groups.every(group => !group.open);
        ["leaderDocumentsCollapseAll", "leaderDocumentsCollapseAllMenu"].forEach(id => {
            const button = document.getElementById(id);
            button.disabled = groups.length === 0;
            button.setAttribute("aria-expanded", String(!allCollapsed));
            button.textContent = allCollapsed ? "Visa alla dokumentgrupper" : "Fäll ihop alla dokumentgrupper";
        });
    }

    function toggleAllGroups() {
        const groups = [...document.getElementById("leaderDocumentsBooks").querySelectorAll("[data-document-group]")];
        const collapse = groups.some(group => group.open);
        groups.forEach(group => {
            group.open = !collapse;
            if (collapse) collapsedGroups.add(group.dataset.documentGroup);
            else collapsedGroups.delete(group.dataset.documentGroup);
        });
        updateCollapseAll();
    }

    async function addCoverUrls(client, records) {
        let failed = false;
        const coveredRecords = await Promise.all(records.map(async record => {
            if (!record.cover_path) return record;
            try {
                const { data, error } = await client.storage
                    .from(COVER_BUCKET)
                    .createSignedUrl(record.cover_path, 300);
                if (error || !data?.signedUrl) {
                    failed = true;
                    return { ...record, coverUrl: "" };
                }
                return { ...record, coverUrl: data.signedUrl };
            } catch {
                failed = true;
                return { ...record, coverUrl: "" };
            }
        }));
        return { records: coveredRecords, failed };
    }

    function showAccess(message, showLogin) {
        document.getElementById("leaderDocumentsPage").classList.add("hidden");
        document.getElementById("leaderDocumentsCollapseAllMenu").disabled = true;
        const access = document.getElementById("leaderDocumentsAccess");
        access.classList.remove("hidden");
        document.getElementById("leaderDocumentsAccessMessage").textContent = message;
        document.getElementById("leaderDocumentsLogin").classList.toggle("hidden", !showLogin);
    }

    function setStatus(message, isError = false) {
        const status = document.getElementById("leaderDocumentsStatus");
        status.textContent = message || "";
        status.classList.toggle("hidden", !message);
        status.classList.toggle("leader-documents-status--error", isError);
    }

    async function syncVisibility(state) {
        const previousState = currentState;
        currentState = state;
        const currentRevision = ++revision;
        const isAdmin = !state.loading && state.signedIn && state.role === "admin";
        const karId = state.signedIn
            ? state.karId || (isAdmin ? document.getElementById("leaderDocumentKar").value : null)
            : null;
        document.getElementById("leaderDocumentsAdminActions").classList.toggle("hidden", !isAdmin);
        if (karId !== activeKarId || previousState?.role !== state.role) {
            activeKarId = karId;
            collapsedGroups.clear();
            expandedDocuments.clear();
            render([], window.GTScoutLeaderDocumentOrder.parse(null));
        }
        if (state.loading) {
            showAccess("Kontrollerar behörighet …", false);
            return;
        }
        if (!state.signedIn) {
            showAccess("Logga in med ett konto för att läsa ledardokument i din kår.", true);
            return;
        }
        if (!["gast", "ledare", "admin"].includes(state.role) || (!state.karId && !isAdmin)) {
            showAccess("Logga in med kårtillhörighet för att läsa kårens ledardokument.", false);
            return;
        }

        const client = auth()?.getClient?.();
        if (!client) {
            showAccess("Dokumentbiblioteket är inte tillgängligt just nu. Kontrollera anslutningen och försök igen.", false);
            return;
        }

        document.getElementById("leaderDocumentsAccess").classList.add("hidden");
        document.getElementById("leaderDocumentsPage").classList.remove("hidden");
        if (!karId) {
            setStatus("Välj en kår för att visa dess dokument.");
            return;
        }
        setStatus("Hämtar kårens dokument …");
        try {
            const [documentsResult, orderResult] = await Promise.all([
                client.from("leader_documents")
                    .select("id, kar_id, kind, title, description, url, sort_order, cover_path, group_name, parent_document_id")
                    .eq("kar_id", karId).order("sort_order").order("title"),
                client.from("leader_document_order")
                    .select("revision, groups, documents").eq("kar_id", karId).maybeSingle()
            ]);
            if (documentsResult.error) throw documentsResult.error;
            if (orderResult.error) throw orderResult.error;
            const order = window.GTScoutLeaderDocumentOrder.parse(orderResult.data);
            if (currentRevision !== revision) return;
            const coverResult = await addCoverUrls(client, documentsResult.data || []);
            if (currentRevision !== revision) return;
            const activeEditId = document.activeElement?.dataset?.editLeaderDocument;
            render(coverResult.records, order, isAdmin);
            if (activeEditId && document.activeElement === document.body) {
                const buttons = [...document.getElementById("leaderDocumentsBooks").querySelectorAll("[data-edit-leader-document]")];
                (buttons.find(button => button.dataset.editLeaderDocument === activeEditId)
                    || document.getElementById("leaderDocumentsAdd"))?.focus();
            }
            setStatus(coverResult.failed ? "Dokumentlänkarna visas, men en eller flera omslagsbilder kunde inte hämtas." : "");
        } catch (error) {
            if (currentRevision !== revision) return;
            setStatus(`Kunde inte hämta dokumentlänkar: ${error.message || "okänt fel"}`, true);
            render([], window.GTScoutLeaderDocumentOrder.parse(null));
        }
    }

    function init() {
        document.getElementById("leaderDocumentsLogin").addEventListener("click", () => auth()?.openLogin?.());
        document.getElementById("leaderDocumentsCollapseAll").addEventListener("click", toggleAllGroups);
        document.getElementById("leaderDocumentsCollapseAllMenu").addEventListener("click", toggleAllGroups);
        document.getElementById("leaderDocumentKar").addEventListener("change", () => syncVisibility(currentState));
        document.getElementById("leaderDocumentsBooks").addEventListener("click", event => {
            const button = event.target.closest("[data-edit-leader-document]");
            if (button) window.GTScoutLeaderDocumentsAdmin?.openEdit(button.dataset.editLeaderDocument);
        });
        document.getElementById("leaderDocumentsBooks").addEventListener("toggle", event => {
            const group = event.target;
            if (group.matches("[data-document-attachments]")) {
                if (group.open) expandedDocuments.add(group.dataset.documentAttachments);
                else expandedDocuments.delete(group.dataset.documentAttachments);
                return;
            }
            if (!group.matches("[data-document-group]")) return;
            if (group.open) collapsedGroups.delete(group.dataset.documentGroup);
            else collapsedGroups.add(group.dataset.documentGroup);
            updateCollapseAll();
        }, true);
        auth()?.onChange?.(syncVisibility);
    }

    window.GTScoutLeaderDocuments = {
        refresh: () => currentState && syncVisibility(currentState)
    };

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})();
