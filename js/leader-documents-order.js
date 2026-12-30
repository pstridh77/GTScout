(function () {
    const types = [
        { kind: "brev", title: "Brev", className: "welcome" },
        { kind: "dokument", title: "Dokument", className: "document" },
        { kind: "bilaga", title: "Bilaga", className: "handbook" },
        { kind: "lank", title: "Webblänk", className: "link" }
    ];

    function parse(row) {
        if (!row) return { revision: null, groups: [], documents: [] };
        if (typeof row.revision !== "string"
            || !Array.isArray(row.groups) || !row.groups.every(value => typeof value === "string")
            || !Array.isArray(row.documents) || !row.documents.every(value => typeof value === "string")) {
            throw new Error("Dokumentens sparade sorteringsordning är ogiltig.");
        }
        return { revision: row.revision, groups: row.groups, documents: row.documents };
    }

    function build(records, order) {
        const groups = new Map();
        const itemsById = new Map();
        const legacyTypes = {
            welcome: { kind: "brev", title: "Brev", className: "welcome" },
            guide: { kind: "dokument", title: "Dokument", className: "document" },
            handbook: { kind: "dokument", title: "Dokument", className: "handbook" },
            safety: { kind: "dokument", title: "Dokument", className: "document" },
            crisis: { kind: "dokument", title: "Dokument", className: "document" },
            appendix: { kind: "bilaga", title: "Bilaga", className: "handbook" }
        };
        function add(name, item) {
            if (!groups.has(name)) groups.set(name, []);
            groups.get(name).push(item);
        }
        const items = records.map(record => {
            const type = legacyTypes[record.kind]
                || types.find(item => item.kind === record.kind)
                || { kind: record.kind || "dokument", title: "Dokument", className: "document" };
            const item = {
                key: `document:${record.id || `${record.kind}:${record.title}`}`,
                type,
                record,
                attachments: []
            };
            if (record.id) itemsById.set(record.id, item);
            return item;
        });
        items.forEach(item => {
            if (item.type.kind === "bilaga") {
                const parent = itemsById.get(item.record.parent_document_id);
                if (parent?.type.kind === "dokument") {
                    parent.attachments.push(item);
                } else {
                    add("Bilagor utan dokument", item);
                }
            } else {
                add(item.record.group_name?.trim() || "Ledardokument", item);
            }
        });
        const groupRanks = new Map(order.groups.map((name, index) => [name, index]));
        const documentRanks = new Map(order.documents.map((key, index) => [key, index]));
        const rank = (ranks, key) => ranks.has(key) ? ranks.get(key) : Infinity;
        return [...groups]
            .sort(([left], [right]) => rank(groupRanks, left) - rank(groupRanks, right)
                || (left === "Kårens dokument" ? -1 : right === "Kårens dokument" ? 1 : left.localeCompare(right, "sv")))
            .map(([name, groupItems]) => {
                const sortItems = (left, right) => rank(documentRanks, left.key) - rank(documentRanks, right.key);
                groupItems.forEach(item => item.attachments.sort(sortItems));
                return { name, items: groupItems.sort(sortItems) };
            });
    }

    window.GTScoutLeaderDocumentOrder = { types, parse, build };
})();
