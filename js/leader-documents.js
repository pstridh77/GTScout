(function () {
    const COVER_BUCKET = "leader-document-covers";
    const DOCUMENT_TYPES = [
        { kind: "welcome", title: "Välkomstbrev", className: "welcome", subtitle: "Ett varmt välkommen till ledarlaget." },
        { kind: "guide", title: "Ledar Guide", className: "guide", subtitle: "Bra att ha nära till hands i ledarvardagen." },
        { kind: "handbook", title: "Kårhandbok", className: "handbook", subtitle: "Så gör vi i vår kår." },
        { kind: "safety", title: "Säker scout", className: "safety", subtitle: "Trygghet och omtanke i verksamheten." },
        { kind: "crisis", title: "Krisplan", className: "crisis", subtitle: "Stöd och vägledning när det oväntade händer." }
    ];

    let revision = 0;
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

    function render(records) {
        const byKind = new Map(records.filter(record => record.kind !== "appendix").map(record => [record.kind, record]));
        const books = document.getElementById("leaderDocumentsBooks");
        books.innerHTML = DOCUMENT_TYPES.map(type => documentCard(type, byKind.get(type.kind))).join("");

        const appendices = records.filter(record => record.kind === "appendix");
        const section = document.getElementById("leaderDocumentsAppendicesSection");
        section.classList.toggle("hidden", appendices.length === 0);
        document.getElementById("leaderDocumentsAppendices").innerHTML = appendices.map(record => {
            const url = safeUrl(record.url);
            const coverUrl = record.coverUrl ? safeUrl(record.coverUrl) : "";
            const title = escapeHtml(record.title);
            const description = record.description ? `<span>${escapeHtml(record.description)}</span>` : "";
            const icon = coverUrl
                ? `<span class="leader-document-appendix-icon leader-document-appendix-icon--image" aria-hidden="true"><img src="${escapeHtml(coverUrl)}" alt=""></span>`
                : '<span class="leader-document-appendix-icon" aria-hidden="true">✧</span>';
            return url
                ? `<a class="leader-document-appendix" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${icon}<span class="leader-document-appendix-copy"><strong>${title}</strong>${description}</span><span class="leader-document-appendix-open" aria-hidden="true">↗</span></a>`
                : "";
        }).join("");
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
            const { data, error } = await client
                .from("leader_documents")
                .select("id, kar_id, kind, title, description, url, sort_order, cover_path")
                .eq("kar_id", state.karId)
                .order("sort_order")
                .order("title");
            if (error) throw error;
            if (currentRevision !== revision) return;
            const coverResult = await addCoverUrls(client, data || []);
            if (currentRevision !== revision) return;
            render(coverResult.records);
            setStatus(coverResult.failed ? "Dokumentlänkarna visas, men en eller flera omslagsbilder kunde inte hämtas." : "");
        } catch (error) {
            if (currentRevision !== revision) return;
            setStatus(`Kunde inte hämta dokumentlänkar: ${error.message || "okänt fel"}`, true);
            render([]);
        }
    }

    function init() {
        document.getElementById("leaderDocumentsLogin").addEventListener("click", () => auth()?.openLogin?.());
        auth()?.onChange?.(syncVisibility);
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})();
