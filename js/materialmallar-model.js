(function () {
    function parseNumber(value) {
        const text = String(value ?? "").trim().replace(",", ".");
        if (!text) return null;
        if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) return NaN;
        return Number(text);
    }

    function normalize(title, rows) {
        title = String(title || "").trim();
        if (!title || title.length > 120) throw new Error("Ange ett mallnamn på högst 120 tecken.");
        if (!Array.isArray(rows) || !rows.length || rows.length > 1000) throw new Error("Ange mellan 1 och 1000 materialrader.");
        const items = rows.map((row, index) => {
            const name = String(row.name || "").trim();
            const group = String(row.group || "").trim();
            const description = String(row.description || "").trim();
            const rawComponents = Array.isArray(row.components) ? row.components : String(row.components || "").split("\n");
            const components = rawComponents.map(component => String(component || "").trim()).filter(Boolean);
            const quantity = parseNumber(row.quantity);
            const weight = parseNumber(row.weight);
            const weightText = String(row.weight ?? "").trim().replace(",", ".");
            if (!name || name.length > 120 || group.length > 120 || description.length > 1000) {
                throw new Error(`Kontrollera namn, grupp och beskrivning på rad ${index + 1}.`);
            }
            if (components.length > 50 || components.some(component => component.length > 120)) {
                throw new Error(`Ange högst 50 innehållsdelar med max 120 tecken per del på rad ${index + 1}.`);
            }
            if (!Number.isSafeInteger(quantity) || quantity <= 0 || quantity > 10000) {
                throw new Error(`Ange ett heltal mellan 1 och 10000 som antal på rad ${index + 1}.`);
            }
            if (weight !== null && (!Number.isFinite(weight) || weight < 0 || weight > 10000 || !/^(?:\d+(?:\.\d{0,3})?|\.\d{1,3})$/.test(weightText))) {
                throw new Error(`Ange en vikt i kg med högst tre decimaler på rad ${index + 1}, eller lämna vikten tom.`);
            }
            return { id: String(row.id || ""), kit_format: 2, group, name, description, components, quantity, weight };
        });
        return { title, items };
    }

    function totals(items) {
        let known = 0;
        let missing = 0;
        for (const item of items) {
            if (item.weight === null) missing++;
            else known += item.quantity * Math.round(item.weight * 1000);
        }
        return { known: known / 1000, missing };
    }

    window.GTScoutMaterialmallarModel = { normalize, totals };
})();
