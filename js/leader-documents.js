(function () {
    const COVER_BUCKET = "leader-document-covers";
    let revision = 0;
    let activeKarId = null;
    const collapsedGroups = new Set();
    const auth = () => window.GTScoutAuth;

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
        return `<span class="leader-book-art" aria-hidden="true">
            <span class="leader-book-art-mark">${type.className === "safety" ? "✦" : "✧"}</span>
            <span class="leader-book-art-rule"></span>
        </span>`;
    }

    function documentCard(type, entry) {
        const title = entry?.kind === "appendix" ? entry.title : type.title;
        const description = entry?.description || type.subtitle;
        const content = `
            ${bookArt(type, entry)}
            <span class="leader-book-copy">
                <span class="leader-book-eyebrow">${entry?.kind === "appendix" ? "Bilaga" : "Kårens ledarstöd"}</span>
                <span class="leader-book-title">${escapeHtml(title)}</span>
                <span class="leader-book-description">${escapeHtml(description)}</span>
                <span class="leader-book-action">${entry ? "Öppna dokument" : "Länk läggs till av admin"} <span aria-hidden="true">→</span></span>
            </span>`;
        const url = entry ? safeUrl(entry.url) : "";
        if (url) {
            return `<a class="leader-book leader-book--${type.className}" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${content}</a>`;
        }
        return `<article class="leader-book leader-book--${type.className} leader-book--unavailable" aria-disabled="true">${content}</article>`;
    }

    function render(records, order) {
        const books = document.getElementById("leaderDocumentsBooks");
        const groups = window.GTScoutLeaderDocumentOrder.build(records, order);
        books.innerHTML = groups
            .map(({ name, items }) => `<details class="recipe-meal-group" data-document-group="${escapeHtml(name)}"${collapsedGroups.has(name) ? "" : " open"}>
                <summary class="recipe-meal-summary"><strong>${escapeHtml(name)}</strong><span>${items.length} st.</span></summary>
                <div class="leader-documents-books">${items.map(item => documentCard(item.type, item.record)).join("")}</div>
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
        const currentRevision = ++revision;
        const karId = state.signedIn ? state.karId : null;
        if (karId !== activeKarId) {
            activeKarId = karId;
            collapsedGroups.clear();
        }
        if (state.loading) {
            showAccess("Kontrollerar behörighet …", false);
            return;
        }
        if (!state.signedIn) {
            showAccess("Logga in med ditt ledarkonto för att öppna kårens dokument.", true);
            return;
        }
        if (!["ledare", "admin"].includes(state.role) || !state.karId) {
            showAccess("Bokhyllan är endast tillgänglig för ledare i den egna kåren.", false);
            return;
        }

        const client = auth()?.getClient?.();
        if (!client) {
            showAccess("Dokumentbiblioteket är inte tillgängligt just nu. Kontrollera anslutningen och försök igen.", false);
            return;
        }

        document.getElementById("leaderDocumentsAccess").classList.add("hidden");
        document.getElementById("leaderDocumentsPage").classList.remove("hidden");
        setStatus("Hämtar kårens dokument …");
        try {
            const [documentsResult, orderResult] = await Promise.all([
                client.from("leader_documents")
                    .select("id, kar_id, kind, title, description, url, sort_order, cover_path, group_name")
                    .eq("kar_id", state.karId).order("sort_order").order("title"),
                client.from("leader_document_order")
                    .select("revision, groups, documents").eq("kar_id", state.karId).maybeSingle()
            ]);
            if (documentsResult.error) throw documentsResult.error;
            if (orderResult.error) throw orderResult.error;
            const order = window.GTScoutLeaderDocumentOrder.parse(orderResult.data);
            if (currentRevision !== revision) return;
            const coverResult = await addCoverUrls(client, documentsResult.data || []);
            if (currentRevision !== revision) return;
            render(coverResult.records, order);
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
        document.getElementById("leaderDocumentsBooks").addEventListener("toggle", event => {
            const group = event.target;
            if (!group.matches("[data-document-group]")) return;
            if (group.open) collapsedGroups.delete(group.dataset.documentGroup);
            else collapsedGroups.add(group.dataset.documentGroup);
            updateCollapseAll();
        }, true);
        auth()?.onChange?.(syncVisibility);
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})();
