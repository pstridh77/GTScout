(function () {
    const types = [
        { kind: "welcome", title: "Välkomstbrev", className: "welcome", subtitle: "Ett varmt välkommen till ledarlaget." },
        { kind: "guide", title: "Ledar Guide", className: "guide", subtitle: "Bra att ha nära till hands i ledarvardagen." },
        { kind: "handbook", title: "Kårhandbok", className: "handbook", subtitle: "Så gör vi i vår kår." },
        { kind: "safety", title: "Säker scout", className: "safety", subtitle: "Trygghet och omtanke i verksamheten." },
        { kind: "crisis", title: "Krisplan", className: "crisis", subtitle: "Stöd och vägledning när det oväntade händer." }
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
        const byKind = new Map(records.filter(record => record.kind !== "appendix").map(record => [record.kind, record]));
        const groups = new Map();
        function add(name, item) {
            if (!groups.has(name)) groups.set(name, []);
            groups.get(name).push(item);
        }
        types.forEach(type => {
            const record = byKind.get(type.kind);
            add(record?.group_name?.trim() || "Kårens dokument", { key: type.kind, type, record });
        });
        records.filter(record => record.kind === "appendix").forEach(record => {
            add(record.group_name?.trim() || "Bilagor & småskrifter", {
                key: `appendix:${record.id}`, type: { className: "handbook", subtitle: "" }, record
            });
        });
        const groupRanks = new Map(order.groups.map((name, index) => [name, index]));
        const documentRanks = new Map(order.documents.map((key, index) => [key, index]));
        const rank = (ranks, key) => ranks.has(key) ? ranks.get(key) : Infinity;
        return [...groups]
            .sort(([left], [right]) => rank(groupRanks, left) - rank(groupRanks, right)
                || (left === "Kårens dokument" ? -1 : right === "Kårens dokument" ? 1 : left.localeCompare(right, "sv")))
            .map(([name, items]) => ({
                name,
                items: items.sort((left, right) => rank(documentRanks, left.key) - rank(documentRanks, right.key))
            }));
    }

    window.GTScoutLeaderDocumentOrder = { types, parse, build };
})();
