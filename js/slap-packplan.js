(function () {
    function summarize(items = [], trailers = []) {
        const byId = new Map(trailers.map(trailer => [String(trailer.id), trailer]));
        const loads = new Map();
        const unassigned = { rows: 0, knownKg: 0, missingRows: 0, invalidRows: 0, items: [] };

        const addItem = (target, item, quantity, packed = false) => {
            const weight = Number.isFinite(item.unit_weight) && item.unit_weight >= 0 ? item.unit_weight : null;
            const knownKg = Number.isSafeInteger(quantity) && quantity > 0 && weight !== null
                ? Math.round(quantity * weight * 1000) / 1000
                : null;
            target.rows += 1;
            if (knownKg === null) target.missingRows += 1;
            else target.knownKg = Math.round((target.knownKg + knownKg) * 1000) / 1000;
            target.items.push({ item: { ...item, quantity, packed }, knownKg });
        };

        const addToTrailer = (trailerId, item, quantity, packed = false) => {
            let target = loads.get(trailerId);
            if (!target) {
                target = { trailer: byId.get(trailerId) || null, trailerId, knownKg: 0, missingRows: 0, items: [] };
                loads.set(trailerId, target);
            }
            addItem(target, item, quantity, packed);
        };

        for (const item of items) {
            const quantity = Number.isSafeInteger(item.quantity) && item.quantity > 0 ? item.quantity : null;
            const legacyTrailerId = typeof item.trailer_id === "string" ? item.trailer_id.trim() : "";
            if (!Array.isArray(item.trailer_allocations)) {
                if (legacyTrailerId) addToTrailer(legacyTrailerId, item, quantity);
                else addItem(unassigned, item, quantity);
                continue;
            }

            const allocations = item.trailer_allocations;
            if (quantity === null) {
                if (allocations.length === 1 && allocations[0]
                    && (allocations[0].quantity === null || allocations[0].quantity === undefined)
                    && typeof allocations[0].trailer_id === "string" && allocations[0].trailer_id.trim()) {
                    addToTrailer(allocations[0].trailer_id.trim(), item, null, allocations[0].packed === true);
                } else {
                    addItem(unassigned, item, null);
                    if (allocations.length) unassigned.invalidRows += 1;
                }
                continue;
            }

            const valid = allocations.every(allocation => allocation
                && Number.isSafeInteger(allocation.quantity)
                && allocation.quantity > 0)
                && allocations.reduce((total, allocation) => total + allocation.quantity, 0) <= quantity;
            if (!valid) {
                addItem(unassigned, item, quantity);
                unassigned.invalidRows += 1;
                continue;
            }

            const assignedByTrailer = new Map();
            let unassignedQuantity = quantity;
            for (const allocation of allocations) {
                unassignedQuantity -= allocation.quantity;
                const trailerId = typeof allocation.trailer_id === "string" ? allocation.trailer_id.trim() : "";
                if (trailerId) {
                    const existing = assignedByTrailer.get(trailerId);
                    assignedByTrailer.set(trailerId, {
                        quantity: (existing?.quantity || 0) + allocation.quantity,
                        packed: existing ? existing.packed && allocation.packed === true : allocation.packed === true
                    });
                }
                else addItem(unassigned, item, allocation.quantity);
            }
            for (const [trailerId, allocation] of assignedByTrailer) {
                addToTrailer(trailerId, item, allocation.quantity, allocation.packed);
            }
            if (unassignedQuantity > 0) addItem(unassigned, item, unassignedQuantity);
        }

        return { trailers: [...loads.values()], unassigned };
    }

    window.GTScoutTrailerPackplan = { summarize };
})();
