(function () {
    const TABLES = ["aktiviteter", "kokbok_recept", "planerade_lagerbal"];
    const METADATA = new Set(["id", "kar_id", "created_by", "updated_by", "created_at", "updated_at"]);
    const CATEGORY_FIELD = "$receptkategorier";
    const has = (object, property) => Object.prototype.hasOwnProperty.call(object, property);
    const label = (row, table) => table === "planerade_lagerbal" ? row.data?.title : row.namn;
    const nameKey = value => typeof value === "string" ? value.trim().toLocaleLowerCase("sv") : "";

    function categories(rows) {
        const result = new Map();
        for (const row of rows) {
            if (!row || typeof row.recept_id !== "string" || !row.recept_id || typeof row.kategori !== "string") {
                throw new Error("Receptkategorierna har ett ogiltigt format.");
            }
            if (!result.has(row.recept_id)) result.set(row.recept_id, []);
            result.get(row.recept_id).push(row.kategori);
        }
        result.forEach(values => values.sort());
        return result;
    }

    function index(data, karId) {
        if (!data || data.kar?.id !== karId || !data.tables || typeof data.tables !== "object") {
            throw new Error("Databasen returnerade inte uppgifter för den aktuella kåren.");
        }
        for (const table of [...TABLES, "kokbok_recept_kategorier"]) {
            if (!Array.isArray(data.tables[table])) throw new Error(`Tabellen ${table} saknas i databasens svar.`);
        }
        const result = { tables: {}, categories: categories(data.tables.kokbok_recept_kategorier) };
        for (const table of TABLES) {
            const byId = new Map();
            const byName = new Map();
            for (const row of data.tables[table]) {
                if (!row || typeof row !== "object" || Array.isArray(row)
                    || typeof row.id !== "string" || !row.id || row.kar_id !== karId || byId.has(row.id)) {
                    throw new Error(`Databasen returnerade en ogiltig rad i ${table}.`);
                }
                byId.set(row.id, row);
                const normalized = nameKey(label(row, table));
                if (normalized) {
                    if (!byName.has(normalized)) byName.set(normalized, []);
                    byName.get(normalized).push(row);
                }
            }
            result.tables[table] = { byId, byName };
        }
        for (const id of result.categories.keys()) {
            if (!result.tables.kokbok_recept.byId.has(id)) throw new Error("En receptkategori saknar recept i kåren.");
        }
        return result;
    }

    function fields(row, table, recipeCategories) {
        const result = Object.create(null);
        for (const [field, value] of Object.entries(row)) {
            if (METADATA.has(field)) continue;
            if (table === "aktiviteter" && field === "malgrupp" && Array.isArray(value) && value.every(item => typeof item === "string")) {
                result[field] = [...new Set(value)].sort();
            } else if (table === "planerade_lagerbal" && field === "data"
                && value && typeof value === "object" && !Array.isArray(value)) {
                result[field] = {};
                for (const [key, nested] of Object.entries(value)) result[`data.${key}`] = nested;
            } else {
                result[field] = value;
            }
        }
        if (table === "kokbok_recept") result[CATEGORY_FIELD] = recipeCategories.get(row.id) || [];
        return result;
    }

    function canonical(value) {
        if (Array.isArray(value)) return value.map(canonical);
        if (value && typeof value === "object") {
            return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
        }
        return value;
    }

    function differences(source, target, table, sourceCategories, targetCategories) {
        const left = fields(source, table, sourceCategories);
        const right = fields(target, table, targetCategories);
        return [...new Set([...Object.keys(left), ...Object.keys(right)])].sort()
            .filter(field => has(left, field) !== has(right, field)
                || JSON.stringify(canonical(left[field])) !== JSON.stringify(canonical(right[field])))
            .map(field => ({
                field: field === CATEGORY_FIELD ? "Receptkategorier" : field,
                source: has(left, field) ? left[field] : undefined,
                target: has(right, field) ? right[field] : undefined
            }));
    }

    function compare(row, table, sourceCategories, target) {
        const rows = target.tables[table];
        const sameId = typeof row.id === "string" && rows.byId.get(row.id);
        if (sameId) {
            return { match: "id", candidates: [{ row: sameId, differences: differences(row, sameId, table, sourceCategories, target.categories) }] };
        }
        const normalized = nameKey(label(row, table));
        if (!normalized) return { match: "unknown", candidates: [] };
        const matches = rows.byName.get(normalized) || [];
        return {
            match: matches.length === 0 ? "none" : matches.length === 1 ? "name" : "multiple",
            candidates: matches.map(candidate => ({
                row: candidate,
                differences: differences(row, candidate, table, sourceCategories, target.categories)
            }))
        };
    }

    window.GTScoutKarBackupDiff = { categories, index, compare };
})();
