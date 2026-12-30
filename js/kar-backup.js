(function () {
    const TABLES = [
        "planeringar", "badge_notes", "badge_placements", "kar_shirt_guides", "aktiviteter", "custom_badges", "badge_activities",
        "scouts", "scout_badges", "arrangemang", "materialmallar", "slap", "arshjul", "kar_arshjul_settings",
        "kokbok_recept", "kokbok_recept_kategorier", "planerade_lagerbal"
    ];
    const LEGACY_TABLES = TABLES.filter(table => table !== "kar_shirt_guides");
    const SHIRT_GUIDE_COLUMNS = ["kar_id", "image_path", "updated_by", "created_at", "updated_at"];
    const MATERIAL_TEMPLATE_COLUMNS = ["id", "kar_id", "created_by", "title", "items", "version", "created_at", "updated_at"];
    const TRAILER_COLUMNS = ["id", "kar_id", "created_by", "name", "payload_kg", "version", "created_at", "updated_at"];
    const MAX_FILE_SIZE = 50 * 1024 * 1024;
    const MAX_IMAGE_SIZE = 100 * 1024;
    const MAX_SHIRT_GUIDE_SIZE = 5 * 1024 * 1024;
    const PNG_HEADER = [137, 80, 78, 71, 13, 10, 26, 10];
    const SHIRT_GUIDE_TYPES = {
        png: "image/png",
        jpg: "image/jpeg",
        jpeg: "image/jpeg",
        webp: "image/webp"
    };
    const auth = () => window.GTScoutAuth;
    const client = () => auth()?.getClient();
    const encoder = new TextEncoder();
    let busy = false;

    function context() {
        const state = auth()?.getState();
        const user = auth()?.getUser();
        if (!client() || !state?.signedIn || state.role !== "admin" || !state.karId || !user?.id) {
            throw new Error("Du måste vara inloggad som administratör i en kår.");
        }
        return { karId: state.karId, userId: user.id, client: client() };
    }

    function guard(saved) {
        try {
            const current = context();
            return current.karId === saved.karId && current.userId === saved.userId && current.client === saved.client;
        } catch {
            return false;
        }
    }

    function requireContext(saved) {
        if (!guard(saved)) throw new Error("Inloggningen eller kåren ändrades. Åtgärden avbröts.");
    }

    function setStatus(message, error = false) {
        const element = document.getElementById("karBackupStatus");
        element.textContent = message;
        element.classList.toggle("hidden", !message);
        element.classList.toggle("auth-message--error", error);
    }

    function databaseError(error) {
        if (error?.code === "PGRST202") {
            return new Error("Backupfunktionerna saknas i databasen. Kör db/kar-backup.sql efter de övriga databasskripten.");
        }
        return error;
    }

    function setBusy(value) {
        busy = value;
        const file = document.getElementById("karBackupFile");
        document.getElementById("karBackupExport").disabled = value;
        file.disabled = value;
        document.getElementById("karBackupImport").disabled = value || !file.files.length;
    }

    async function hash(bytes) {
        if (!crypto.subtle) throw new Error("Säkerhetskopiering kräver en säker anslutning (HTTPS).");
        const digest = await crypto.subtle.digest("SHA-256", bytes);
        return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
    }

    function toBase64(bytes) {
        let value = "";
        for (let i = 0; i < bytes.length; i += 8192) {
            value += String.fromCharCode(...bytes.subarray(i, i + 8192));
        }
        return btoa(value);
    }

    function imageBytes(image) {
        if (!image || typeof image.data !== "string" || image.data.length > Math.ceil(MAX_IMAGE_SIZE / 3) * 4) {
            throw new Error("Ogiltig eller för stor märkesbild.");
        }
        let binary;
        try {
            binary = atob(image.data);
        } catch {
            throw new Error("Märkesbilden har ogiltig kodning.");
        }
        const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
        if (bytes.length > MAX_IMAGE_SIZE || !PNG_HEADER.every((byte, index) => bytes[index] === byte)) {
            throw new Error("Märkesbilden är inte en giltig PNG-fil på högst 100 KB.");
        }
        return bytes;
    }

    function shirtGuideBytes(image) {
        const extension = image?.extension;
        const contentType = image?.content_type;
        if (!SHIRT_GUIDE_TYPES[extension] || SHIRT_GUIDE_TYPES[extension] !== contentType
            || typeof image.data !== "string"
            || image.data.length > Math.ceil(MAX_SHIRT_GUIDE_SIZE / 3) * 4) {
            throw new Error("Ogiltig eller för stor kårbild.");
        }
        let binary;
        try {
            binary = atob(image.data);
        } catch {
            throw new Error("Kårbilden har ogiltig kodning.");
        }
        const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
        const isPng = extension === "png" && PNG_HEADER.every((byte, index) => bytes[index] === byte);
        const isJpeg = ["jpg", "jpeg"].includes(extension)
            && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
        const isWebp = extension === "webp" && String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF"
            && String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP";
        if (!bytes.length || bytes.length > MAX_SHIRT_GUIDE_SIZE || !(isPng || isJpeg || isWebp)) {
            throw new Error("Kårbilden är inte en giltig PNG-, JPG- eller WebP-bild på högst 5 MB.");
        }
        return bytes;
    }

    async function validateShirtGuideImage(bytes, contentType) {
        const blob = new Blob([bytes], { type: contentType });
        if (typeof window.createImageBitmap === "function") {
            let bitmap;
            try {
                bitmap = await window.createImageBitmap(blob);
                if (bitmap.width > 6000 || bitmap.height > 6000) {
                    throw new Error("Bilden är större än 6000 × 6000 pixlar.");
                }
            } catch (error) {
                throw new Error(`Kårbilden kunde inte valideras: ${error.message || "ogiltig bild"}`);
            } finally {
                bitmap?.close();
            }
            return;
        }
        await new Promise((resolve, reject) => {
            const image = new Image();
            const url = URL.createObjectURL(blob);
            image.onload = () => {
                URL.revokeObjectURL(url);
                if (image.naturalWidth > 6000 || image.naturalHeight > 6000) reject(new Error("Bilden är större än 6000 × 6000 pixlar."));
                else resolve();
            };
            image.onerror = () => {
                URL.revokeObjectURL(url);
                reject(new Error("Kårbilden kunde inte valideras."));
            };
            image.src = url;
        });
    }

    async function validateImage(bytes) {
        const blob = new Blob([bytes], { type: "image/png" });
        if (typeof window.createImageBitmap === "function") {
            let bitmap;
            try {
                bitmap = await window.createImageBitmap(blob);
                if (bitmap.width > 128 || bitmap.height > 128) throw new Error("Bilden är större än 128 × 128 pixlar.");
            } catch (error) {
                throw new Error(`Märkesbilden kunde inte valideras: ${error.message || "ogiltig PNG"}`);
            } finally {
                bitmap?.close();
            }
            return;
        }
        await new Promise((resolve, reject) => {
            const image = new Image();
            const url = URL.createObjectURL(blob);
            image.onload = () => {
                URL.revokeObjectURL(url);
                if (image.naturalWidth > 128 || image.naturalHeight > 128) reject(new Error("Bilden är större än 128 × 128 pixlar."));
                else resolve();
            };
            image.onerror = () => {
                URL.revokeObjectURL(url);
                reject(new Error("Märkesbilden kunde inte valideras."));
            };
            image.src = url;
        });
    }

    function validateData(data) {
        if (!data || typeof data !== "object" || !data.kar || typeof data.kar.id !== "string"
            || !data.tables || typeof data.tables !== "object"
            || !data.schema || typeof data.schema !== "object") throw new Error("Backupens kår, tabeller eller schema saknas.");
        for (const table of TABLES) {
            if (!Array.isArray(data.schema[table]) || data.schema[table].some(column => typeof column !== "string")
                || !Array.isArray(data.tables[table]) || data.tables[table].some(row => !row || typeof row !== "object" || Array.isArray(row))) {
                throw new Error(`Tabellen ${table} saknas eller har fel format.`);
            }
            const columns = [...data.schema[table]].sort().join("\u0000");
            if (data.tables[table].some(row => Object.keys(row).sort().join("\u0000") !== columns)) {
                throw new Error(`Kolumnerna i ${table} stämmer inte med backupens schema.`);
            }
        }
    }

    function stripUserReferences(data) {
        for (const table of TABLES) {
            for (const row of data.tables[table]) {
                if ("created_by" in row) row.created_by = null;
                if ("updated_by" in row) row.updated_by = null;
                if ("share_token" in row) row.share_token = null;
                if (["planeringar", "arrangemang", "arshjul"].includes(table) && row.data && typeof row.data === "object") {
                    for (const key of ["created_by", "created_by_name", "updated_by_name", "share_token", "local_kar_id", "local_only", "keep_local"]) delete row.data[key];
                }
            }
        }
    }

    function sourceImagePath(url, sourceKarId, badgeId) {
        if (url === "images/marken/specialistmarken.png") return null;
        const base = new URL(window.GTSCOUT_SUPABASE_CONFIG.url);
        const image = new URL(url, location.href);
        const prefix = "/storage/v1/object/public/badge-images/";
        if (image.origin !== base.origin || !image.pathname.startsWith(prefix) || image.search || image.hash) {
            throw new Error(`Märket ${badgeId} har en bildadress som inte tillhör kårens bildlagring.`);
        }
        const path = decodeURIComponent(image.pathname.slice(prefix.length));
        const parts = path.split("/");
        if (parts.length !== 3 || parts[0] !== sourceKarId || parts[1] !== badgeId
            || !/^[a-zA-Z0-9._-]+\.png$/i.test(parts[2]) || parts.some(part => part === "." || part === "..")) {
            throw new Error(`Märket ${badgeId} har en ogiltig bildsökväg.`);
        }
        return path;
    }

    async function publicImage(storage, path) {
        const url = storage.getPublicUrl(path).data?.publicUrl;
        if (!url) throw new Error("Kunde inte skapa en bildadress.");
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Märkesbilden kunde inte hämtas (HTTP ${response.status}).`);
        const length = Number(response.headers.get("content-length"));
        if (length > MAX_IMAGE_SIZE) throw new Error("Märkesbilden överskrider storleksgränsen 100 KB.");
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (bytes.length > MAX_IMAGE_SIZE) throw new Error("Märkesbilden överskrider storleksgränsen 100 KB.");
        return bytes;
    }

    async function privateGuideImage(storage, path, sourceKarId) {
        const parts = String(path || "").split("/");
        const match = /^([a-zA-Z0-9._-]+)\.(png|jpe?g|webp)$/i.exec(parts[1] || "");
        if (parts.length !== 2 || parts[0] !== sourceKarId || !match) {
            throw new Error("Kårens skjortbild har en ogiltig sökväg.");
        }
        const extension = match[2].toLowerCase();
        const { data, error } = await storage.createSignedUrl(path, 300);
        if (error) throw error;
        if (!data?.signedUrl) throw new Error("Kunde inte skapa en tillfällig adress till kårens skjortbild.");
        const response = await fetch(data.signedUrl);
        if (!response.ok) throw new Error(`Kårens skjortbild kunde inte hämtas (HTTP ${response.status}).`);
        const contentType = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
        if (SHIRT_GUIDE_TYPES[extension] !== contentType) throw new Error("Kårens skjortbild har en oväntad bildtyp.");
        const length = Number(response.headers.get("content-length"));
        if (length > MAX_SHIRT_GUIDE_SIZE) throw new Error("Kårens skjortbild överskrider storleksgränsen 5 MB.");
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (bytes.length > MAX_SHIRT_GUIDE_SIZE) throw new Error("Kårens skjortbild överskrider storleksgränsen 5 MB.");
        await validateShirtGuideImage(bytes, contentType);
        return { data: toBase64(bytes), sha256: await hash(bytes), content_type: contentType, extension };
    }

    async function uploadPrivateGuide(saved, path, image) {
        const bytes = shirtGuideBytes(image);
        const expectedHash = image.sha256;
        if (expectedHash !== await hash(bytes)) throw new Error("Kontrollsumman för kårens skjortbild stämmer inte.");
        await validateShirtGuideImage(bytes, image.content_type);
        const storage = saved.client.storage.from("kar-shirt-guides");
        await window.GTScoutSyncRetry.withRetry(async () => {
            requireContext(saved);
            const { error } = await storage.upload(path, bytes, {
                contentType: image.content_type,
                upsert: true
            });
            if (error) throw error;
        }, () => guard(saved));
        requireContext(saved);
    }

    async function makeBackup(saved) {
        const { data, error } = await saved.client.rpc("export_kar_backup");
        requireContext(saved);
        if (error) throw error;
        validateData(data);
        if (data.kar.id !== saved.karId) throw new Error("Databasen returnerade fel kår.");
        const images = {};
        const storage = saved.client.storage.from("badge-images");
        for (const badge of data.tables.custom_badges) {
            if (!/^egen-[a-zA-Z0-9._-]+$/.test(badge.id || "")) throw new Error("Ett eget märke har ett ogiltigt ID.");
            const path = sourceImagePath(badge.bild, saved.karId, badge.id);
            if (!path) continue;
            const bytes = await publicImage(storage, path);
            requireContext(saved);
            const encoded = { data: toBase64(bytes), sha256: await hash(bytes) };
            imageBytes(encoded);
            await validateImage(bytes);
            images[badge.id] = encoded;
            badge.bild = `backup-image:${badge.id}`;
        }
        const shirtGuide = data.tables.kar_shirt_guides;
        if (shirtGuide.length > 1) throw new Error("Kåren har fler än en skjortbild.");
        let shirtGuideImage = null;
        if (shirtGuide[0]) {
            shirtGuideImage = await privateGuideImage(
                saved.client.storage.from("kar-shirt-guides"),
                shirtGuide[0].image_path,
                saved.karId
            );
            requireContext(saved);
            shirtGuide[0].image_path = "backup-image:shirt-guide";
        }
        stripUserReferences(data);
        const references = externalReferences(data.tables);
        const payload = {
            format: "gtscout-kar-backup", version: 1, backup_id: crypto.randomUUID(),
            exported_at: new Date().toISOString(), data, images, shirt_guide_image: shirtGuideImage,
            counts: Object.fromEntries(TABLES.map(table => [table, data.tables[table].length])),
            external_dependencies: references
        };
        const sha256 = await hash(encoder.encode(JSON.stringify(payload)));
        requireContext(saved);
        const text = JSON.stringify({ payload, sha256 });
        if (encoder.encode(text).length > MAX_FILE_SIZE) throw new Error("Backupen överskrider storleksgränsen 50 MB.");
        return { text, references };
    }

    async function readBackup(file) {
        if (!file || file.size > MAX_FILE_SIZE) throw new Error("Välj en backupfil på högst 50 MB.");
        let archive;
        try {
            archive = JSON.parse(await file.text());
        } catch {
            throw new Error("Filen är inte en giltig JSON-backup.");
        }
        const payload = archive?.payload;
        if (payload?.format !== "gtscout-kar-backup" || payload.version !== 1
            || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(payload.backup_id || "")
            || !payload.images || typeof payload.images !== "object" || Array.isArray(payload.images)) {
            throw new Error("Okänt eller ogiltigt backupformat.");
        }
        if (archive.sha256 !== await hash(encoder.encode(JSON.stringify(payload)))) {
            throw new Error("Backupens kontrollsumma stämmer inte. Filen kan vara skadad.");
        }
        if (!payload.data || typeof payload.data !== "object"
            || !payload.data.tables || typeof payload.data.tables !== "object"
            || !payload.data.schema || typeof payload.data.schema !== "object") {
            throw new Error("Backupens kår, tabeller eller schema saknas.");
        }
        const hasTrailers = Object.hasOwn(payload.data.tables, "slap");
        const hasTrailersSchema = Object.hasOwn(payload.data.schema, "slap");
        if (hasTrailers !== hasTrailersSchema) throw new Error("Backupens släpregister eller schema saknas.");
        if (!hasTrailers) {
            if (!payload.counts || Object.hasOwn(payload.counts, "slap")) throw new Error("Backupens manifest för släp är ogiltigt.");
            payload.data.tables.slap = [];
            payload.data.schema.slap = TRAILER_COLUMNS;
            payload.counts.slap = 0;
            payload.counts = Object.fromEntries(TABLES.filter(table => Object.hasOwn(payload.counts, table)).map(table => [table, payload.counts[table]]));
        }
        const hasMaterials = Object.hasOwn(payload.data.tables, "materialmallar");
        const hasMaterialsSchema = Object.hasOwn(payload.data.schema, "materialmallar");
        if (hasMaterials !== hasMaterialsSchema) throw new Error("Backupens materialmallar eller schema saknas.");
        if (!hasMaterials) {
            const expected = TABLES.filter(table => table !== "materialmallar"
                && (table !== "kar_shirt_guides" || Object.hasOwn(payload.data.tables, table)));
            if (!payload.counts || Object.keys(payload.counts).length !== expected.length
                || expected.some(table => !Object.hasOwn(payload.counts, table))) {
                throw new Error("Backupens manifest för materialmallar är ogiltigt.");
            }
            payload.data.tables.materialmallar = [];
            payload.data.schema.materialmallar = MATERIAL_TEMPLATE_COLUMNS;
            payload.counts.materialmallar = 0;
            payload.counts = Object.fromEntries(TABLES.filter(table => Object.hasOwn(payload.counts, table)).map(table => [table, payload.counts[table]]));
        }
        const hasGuideTable = Object.hasOwn(payload.data?.tables || {}, "kar_shirt_guides");
        const hasGuideSchema = Object.hasOwn(payload.data?.schema || {}, "kar_shirt_guides");
        if (!hasGuideTable && !hasGuideSchema) {
            if (!payload.counts || Object.keys(payload.counts).length !== LEGACY_TABLES.length
                || LEGACY_TABLES.some(table => !Object.hasOwn(payload.counts, table))) {
                throw new Error("Backupens manifest saknar tabelluppgifter.");
            }
            payload.data.tables.kar_shirt_guides = [];
            payload.data.schema.kar_shirt_guides = SHIRT_GUIDE_COLUMNS;
            payload.counts = Object.fromEntries(TABLES.map(table => [table, table === "kar_shirt_guides" ? 0 : payload.counts[table]]));
            payload.shirt_guide_image = null;
        } else if (hasGuideTable !== hasGuideSchema) {
            throw new Error("Backupens skjortbildstabell eller schema saknas.");
        }
        validateData(payload.data);
        const counts = Object.fromEntries(TABLES.map(table => [table, payload.data.tables[table].length]));
        if (JSON.stringify(payload.counts) !== JSON.stringify(counts)
            || JSON.stringify(payload.external_dependencies) !== JSON.stringify(externalReferences(payload.data.tables))) {
            throw new Error("Backupens manifest stämmer inte med innehållet.");
        }
        if (payload.data.schema.custom_badges.includes("tillhorighet")) {
            if (payload.data.tables.custom_badges.some(badge => badge.tillhorighet != null
                && (typeof badge.tillhorighet !== "string" || badge.tillhorighet.trim()))) {
                throw new Error("Backupen innehåller sparad märkestillhörighet som inte kan återställas.");
            }
            payload.data.schema.custom_badges = payload.data.schema.custom_badges.filter(column => column !== "tillhorighet");
            payload.data.tables.custom_badges.forEach(badge => { delete badge.tillhorighet; });
        }
        const used = new Set();
        for (const badge of payload.data.tables.custom_badges) {
            if (!/^egen-[a-zA-Z0-9._-]+$/.test(badge.id || "")) throw new Error("Ett eget märke har ett ogiltigt ID.");
            if (badge.bild === `backup-image:${badge.id}`) {
                const image = payload.images[badge.id];
                const bytes = imageBytes(image);
                if (image.sha256 !== await hash(bytes)) throw new Error(`Kontrollsumman för märkesbilden ${badge.id} stämmer inte.`);
                await validateImage(bytes);
                used.add(badge.id);
            } else if (badge.bild !== "images/marken/specialistmarken.png") {
                throw new Error(`Märkesbilden ${badge.id} saknas i backupen.`);
            }
        }
        if (Object.keys(payload.images).some(id => !used.has(id))) throw new Error("Backupen innehåller en bild utan motsvarande märke.");
        const guides = payload.data.tables.kar_shirt_guides;
        if (guides.length > 1) throw new Error("Backupen innehåller flera skjortbilder för samma kår.");
        if (guides.length) {
            if (guides[0].image_path !== "backup-image:shirt-guide" || !payload.shirt_guide_image) {
                throw new Error("Kårens skjortbild saknas i backupen.");
            }
            const bytes = shirtGuideBytes(payload.shirt_guide_image);
            if (payload.shirt_guide_image.sha256 !== await hash(bytes)) {
                throw new Error("Kontrollsumman för kårens skjortbild stämmer inte.");
            }
            await validateShirtGuideImage(bytes, payload.shirt_guide_image.content_type);
        } else if (payload.shirt_guide_image !== null) {
            throw new Error("Backupen innehåller en skjortbild utan motsvarande kår.");
        }
        return payload;
    }

    function externalReferences(tables) {
        const activities = new Set();
        const recipes = new Set();
        const badges = new Set();
        const add = (set, values) => {
            if (Array.isArray(values)) values.forEach(value => { if (typeof value === "string" && value) set.add(value); });
        };
        tables.badge_activities.forEach(row => add(activities, [row.activity_id]));
        tables.badge_activities.forEach(row => add(badges, [row.badge_id]));
        tables.badge_notes.forEach(row => add(badges, [row.badge_id]));
        tables.scout_badges.forEach(row => add(badges, [row.badge_id]));
        tables.planeringar.forEach(row => {
            add(activities, row.data?.activities);
            add(badges, row.data?.badges);
            (Array.isArray(row.data?.meetings) ? row.data.meetings : []).forEach(meeting => {
                add(activities, meeting.activities);
                add(activities, meeting.games);
                add(badges, meeting.badgeIds);
                add(badges, [meeting.badgeId]);
            });
        });
        tables.arrangemang.forEach(row => {
            (Array.isArray(row.data?.agenda) ? row.data.agenda : []).forEach(entry => {
                add(recipes, entry.recipe_ids);
                if (entry.source_type === "recipe") add(recipes, [entry.source_id]);
                if (entry.source_type === "activity") add(activities, [entry.source_id]);
            });
        });
        tables.aktiviteter.forEach(row => activities.delete(row.id));
        tables.kokbok_recept.forEach(row => recipes.delete(row.id));
        tables.custom_badges.forEach(row => badges.delete(row.id));
        return { activities: [...activities], recipes: [...recipes], badges: [...badges].filter(id => id.startsWith("egen-")) };
    }

    async function missingReferences(saved, refs) {
        const missing = [];
        for (const [table, ids] of [["aktiviteter", refs.activities], ["kokbok_recept", refs.recipes]]) {
            for (let i = 0; i < ids.length; i += 100) {
                const chunk = ids.slice(i, i + 100);
                const { data, error } = await saved.client.from(table).select("id").in("id", chunk);
                requireContext(saved);
                if (error) throw databaseError(error);
                const found = new Set((data || []).map(row => row.id));
                missing.push(...chunk.filter(id => !found.has(id)).map(id => `${table}: ${id}`));
            }
        }
        for (const id of refs.badges) {
            const { data, error } = await saved.client.rpc("get_shared_badge", { requested_id: id });
            requireContext(saved);
            if (error) throw error;
            if (!Array.isArray(data) || !data.some(badge => badge.id === id)) missing.push(`egna märken: ${id}`);
        }
        return missing;
    }

    async function uploadImage(saved, path, bytes, expectedHash) {
        const storage = saved.client.storage.from("badge-images");
        await window.GTScoutSyncRetry.withRetry(async () => {
            requireContext(saved);
            const { error } = await storage.upload(path, bytes, { contentType: "image/png", upsert: false });
            if (error) {
                const duplicate = Number(error.statusCode || error.status) === 409
                    || error.error === "Duplicate" || /already exists/i.test(error.message || "");
                if (!duplicate) throw error;
                const existing = await publicImage(storage, path);
                if (await hash(existing) !== expectedHash) throw new Error("En annan bild finns redan på återställningens bildsökväg.");
            }
        }, () => guard(saved));
        requireContext(saved);
        const url = storage.getPublicUrl(path).data?.publicUrl;
        if (!url) throw new Error("Kunde inte skapa adress till uppladdad märkesbild.");
        return url;
    }

    async function exportBackup() {
        if (busy) return;
        setBusy(true);
        try {
            const saved = context();
            setStatus("Skapar säkerhetskopia och hämtar märkesbilder...");
            const { text, references } = await makeBackup(saved);
            const blob = new Blob([text], { type: "application/json" });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = `gtscout-kar-backup-${new Date().toISOString().slice(0, 10)}.json`;
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            const externalCount = references.activities.length + references.recipes.length + references.badges.length;
            const externalItems = [
                ...references.activities.map(id => `aktivitet: ${id}`),
                ...references.recipes.map(id => `recept: ${id}`),
                ...references.badges.map(id => `eget märke: ${id}`)
            ];
            setStatus(`Säkerhetskopian är skapad. Förvara filen säkert och kontrollera att den har laddats ned.${externalCount ? ` ${externalCount} externa beroenden ingår inte: ${externalItems.slice(0, 20).join(", ")}${externalCount > 20 ? " med flera (alla listas i filen)" : ""}.` : ""}`);
        } catch (error) {
            console.error("Kunde inte exportera kårens säkerhetskopia", error);
            setStatus(`Exporten misslyckades: ${error.message || "okänt fel"}`, true);
        } finally {
            setBusy(false);
        }
    }

    async function importBackup() {
        if (busy) return;
        setBusy(true);
        let uploaded = false;
        let restoreStarted = false;
        try {
            const saved = context();
            setStatus("Kontrollerar säkerhetskopian...");
            const payload = await readBackup(document.getElementById("karBackupFile").files[0]);
            requireContext(saved);
            const { data: current, error } = await saved.client.rpc("export_kar_backup");
            if (error) throw databaseError(error);
            requireContext(saved);
            validateData(current);
            if (TABLES.some(table => current.tables[table].length)) throw new Error("Målkåren innehåller redan data. Import kräver en tom kår.");
            if (current.schema.kar_shirt_guides.includes("description")
                && !payload.data.schema.kar_shirt_guides.includes("description")) {
                payload.data.schema.kar_shirt_guides.push("description");
                payload.data.tables.kar_shirt_guides.forEach(row => {
                    row.description = "Bilden visar kårens rekommendation för var märken placeras på scoutskjortan.";
                });
            }
            for (const table of TABLES) {
                if ([...current.schema[table]].sort().join("\u0000") !== [...payload.data.schema[table]].sort().join("\u0000")) {
                    throw new Error(`Kolumnerna i ${table} skiljer sig från måldatabasen. Uppdatera schemat innan import.`);
                }
            }
            const missing = await missingReferences(saved, externalReferences(payload.data.tables));
            if (missing.length) throw new Error(`Saknade externa beroenden: ${missing.join(", ")}. Återställ dem först.`);
            const counts = TABLES.map(table => `${table}: ${payload.data.tables[table].length}`).join("\n");
            const refs = externalReferences(payload.data.tables);
            const externalCount = refs.activities.length + refs.recipes.length + refs.badges.length;
            if (!window.confirm(`Återställ backup från ${payload.data.kar.namn} till ${current.kar.namn}?\n\n${counts}\n\nBilder: ${Object.keys(payload.images).length}\nExterna beroenden i måldatabasen: ${externalCount}\n\nPlaneringarna får dig som ägare. Gamla delningslänkar återställs inte. Kårens befintliga namn och koordinater behålls.`)) {
                setStatus("Återställningen avbröts.");
                return;
            }
            requireContext(saved);
            setStatus("Laddar upp märkesbilder...");
            for (const badge of payload.data.tables.custom_badges) {
                if (badge.bild !== `backup-image:${badge.id}`) continue;
                const image = payload.images[badge.id];
                const path = `${saved.karId}/${badge.id}/restore-${payload.backup_id}.png`;
                uploaded = true;
                badge.bild = await uploadImage(saved, path, imageBytes(image), image.sha256);
            }
            const shirtGuide = payload.data.tables.kar_shirt_guides[0];
            if (shirtGuide) {
                const image = payload.shirt_guide_image;
                const path = `${saved.karId}/restore-${payload.backup_id}.${image.extension}`;
                uploaded = true;
                await uploadPrivateGuide(saved, path, image);
                shirtGuide.image_path = path;
            }
            requireContext(saved);
            setStatus("Återställer kårens data...");
            restoreStarted = true;
            const result = await window.GTScoutSyncRetry.withRetry(async () => {
                const response = await saved.client.rpc("restore_kar_backup", { backup: payload.data, restore_id: payload.backup_id });
                if (response.error) throw databaseError(response.error);
                return response.data;
            }, () => guard(saved));
            requireContext(saved);
            if (!["restored", "already_restored"].includes(result)) throw new Error("Databasen gav ett oväntat svar.");
            setStatus("Återställningen är klar. Logga in på nytt i andra flikar och kontrollera kårens innehåll.");
        } catch (error) {
            console.error("Kunde inte återställa kårens säkerhetskopia", error);
            const uncertain = restoreStarted ? " Resultatet kunde inte bekräftas; kontrollera målkåren innan du försöker igen." : "";
            setStatus(`Återställningen kunde inte slutföras: ${error.message || "okänt fel"}.${uncertain}${uploaded ? " Uppladdade bilder kan finnas kvar; samma fil kan användas för ett nytt försök om kåren fortfarande är tom." : ""}`, true);
        } finally {
            setBusy(false);
        }
    }

    async function uploadCopyImage(saved, badgeId, operationId, image) {
        const path = `${saved.karId}/${badgeId}/copy-${operationId}.png`;
        return uploadImage(saved, path, imageBytes(image), image.sha256);
    }

    window.GTScoutKarBackup = { context, guard, readBackup, uploadCopyImage };

    function init() {
        const file = document.getElementById("karBackupFile");
        if (!file) return;
        document.getElementById("karBackupExport").addEventListener("click", exportBackup);
        document.getElementById("karBackupImport").addEventListener("click", importBackup);
        file.addEventListener("change", () => { if (!busy) setBusy(false); });
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
    else init();
})();
