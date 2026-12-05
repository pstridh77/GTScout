(function () {
    const TABLES = ["aktiviteter", "kokbok_recept", "planerade_lagerbal", "arshjul", "arrangemang", "planeringar", "custom_badges"];
    const METADATA = new Set(["id", "kar_id", "created_by", "updated_by", "created_at", "updated_at"]);
    const WHEEL_METADATA = new Set(["id", "name", "share_token", "created_by", "local_kar_id", "local_only", "keep_local", "updated_at"]);
    const ARRANGEMENT_METADATA = new Set(["id", "share_token", "created_by", "created_by_name", "updated_by_name",
        "local_kar_id", "local_only", "keep_local", "updated_at"]);
    const PLANNING_METADATA = new Set(["id", "share_token", "created_by", "created_by_name", "updated_by_name",
        "local_kar_id", "local_only", "keep_local", "updated_at"]);
    const CATEGORY_FIELD = "$receptkategorier";
    const COPY_SUFFIX = " (från backup)";
    const NAME_LIMITS = { kokbok_recept: 120, planerade_lagerbal: 160, arshjul: 100, arrangemang: 120, custom_badges: 100 };
    const has = (object, property) => Object.prototype.hasOwnProperty.call(object, property);
    const label = (row, table) => table === "planerade_lagerbal" ? row.data?.title
        : ["arshjul", "planeringar"].includes(table) ? row.name : table === "arrangemang" ? row.title : row.namn;
    const nameKey = value => typeof value === "string" ? value.trim().toLocaleLowerCase("sv") : "";

    function copyName(value, table) {
        if (typeof value !== "string" || !value.trim()) throw new Error("En vald post saknar ett giltigt namn.");
        const original = value.trim();
        const base = original.endsWith(COPY_SUFFIX) ? original.slice(0, -COPY_SUFFIX.length) : original;
        const limit = NAME_LIMITS[table] || Infinity;
        let shortened = base.slice(0, limit - COPY_SUFFIX.length);
        if (shortened.length && /[\uD800-\uDBFF]/.test(shortened.slice(-1))) shortened = shortened.slice(0, -1);
        shortened = shortened.trimEnd();
        return { name: shortened + COPY_SUFFIX, shortened: shortened.length < base.length };
    }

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
            if (METADATA.has(field) || ["arshjul", "arrangemang", "planeringar"].includes(table) && field === "share_token") continue;
            if (table === "aktiviteter" && field === "malgrupp" && Array.isArray(value) && value.every(item => typeof item === "string")) {
                result[field] = [...new Set(value)].sort();
            } else if (["planerade_lagerbal", "arshjul", "arrangemang", "planeringar"].includes(table) && field === "data"
                && value && typeof value === "object" && !Array.isArray(value)) {
                result[field] = {};
                for (const [key, nested] of Object.entries(value)) {
                    if (!(table === "arshjul" && WHEEL_METADATA.has(key))
                        && !(table === "arrangemang" && ARRANGEMENT_METADATA.has(key))
                        && !(table === "planeringar" && PLANNING_METADATA.has(key))) result[`data.${key}`] = nested;
                }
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
        const sourceName = label(row, table);
        const normalized = nameKey(sourceName);
        if (!normalized) return { match: "unknown", candidates: [] };
        const copyKey = nameKey(copyName(sourceName, table).name);
        const matches = [...(rows.byName.get(normalized) || []),
            ...(copyKey === normalized ? [] : rows.byName.get(copyKey) || [])];
        return {
            match: matches.length === 0 ? "none" : matches.length === 1 ? "name" : "multiple",
            candidates: matches.map(candidate => ({
                row: candidate,
                differences: differences(row, candidate, table, sourceCategories, target.categories)
            }))
        };
    }

    window.GTScoutKarBackupDiff = { categories, index, compare, copyName };
})();
