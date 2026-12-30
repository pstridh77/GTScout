(function () {
    function summarize(items = [], trailers = []) {
        const byId = new Map(trailers.map(trailer => [String(trailer.id), trailer]));
        const loads = new Map();
        const unassigned = { rows: 0, knownKg: 0, missingRows: 0, items: [] };
        for (const item of items) {
            const trailerId = typeof item.trailer_id === "string" ? item.trailer_id : "";
            const quantity = Number.isSafeInteger(item.quantity) && item.quantity > 0 ? item.quantity : null;
            const weight = Number.isFinite(item.unit_weight) && item.unit_weight >= 0 ? item.unit_weight : null;
            const knownKg = quantity !== null && weight !== null
                ? Math.round(quantity * weight * 1000) / 1000
                : null;
            const target = trailerId
                ? (loads.get(trailerId) || { trailer: byId.get(trailerId) || null, trailerId, knownKg: 0, missingRows: 0, items: [] })
                : unassigned;
            if (!trailerId) target.rows += 1;
            if (knownKg === null) target.missingRows += 1;
            else target.knownKg = Math.round((target.knownKg + knownKg) * 1000) / 1000;
            target.items.push({ item, knownKg });
            if (trailerId) loads.set(trailerId, target);
        }
        return { trailers: [...loads.values()], unassigned };
    }

    window.GTScoutTrailerPackplan = { summarize };
})();
