const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { webcrypto } = require("node:crypto");

const source = fs.readFileSync(path.join(__dirname, "..", "js", "kar-backup.js"), "utf8");
const tables = [
    "planeringar", "badge_notes", "badge_placements", "kar_shirt_guides", "aktiviteter", "custom_badges", "badge_activities",
    "scouts", "scout_badges", "arrangemang", "materialmallar", "slap", "arshjul", "kar_arshjul_settings",
    "kokbok_recept", "kokbok_recept_kategorier", "planerade_lagerbal"
];
const sourceKar = "00000000-0000-0000-0000-000000000001";
const targetKar = "00000000-0000-0000-0000-000000000002";
const badgeId = "egen-test";
const png = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64"));
const emptyData = id => ({ kar: { id, namn: id === sourceKar ? "Källa" : "Mål" }, tables: Object.fromEntries(tables.map(table => [table, []])) });

function harness(initial) {
    initial = structuredClone(initial);
    const schema = Object.fromEntries(tables.map(table => [
        table, initial.tables[table].length ? Object.keys(initial.tables[table][0])
            : table === "scouts" ? ["id"]
                : table === "materialmallar" ? ["id", "kar_id", "created_by", "title", "items", "version", "created_at", "updated_at"]
                : table === "slap" ? ["id", "kar_id", "created_by", "name", "payload_kg", "version", "created_at", "updated_at"]
                : table === "kar_shirt_guides" ? ["kar_id", "image_path", "updated_by", "created_at", "updated_at"] : []
    ]));
    let data = { ...structuredClone(initial), schema };
    let state = { signedIn: true, role: "admin", karId: data.kar.id };
    const uploads = [];
    const restores = [];
    const files = new Map([
        [`${sourceKar}/${badgeId}/image.png`, png],
        [`${sourceKar}/shirt.png`, png]
    ]);
    let failRestore = false;
    let downloaded;
    const elements = {};
    for (const id of ["karBackupFile", "karBackupStatus", "karBackupExport", "karBackupImport"]) {
        elements[id] = {
            files: [], disabled: false, textContent: "", handlers: {},
            addEventListener(name, callback) { this.handlers[name] = callback; },
            classList: { toggle() {} }
        };
    }
    const url = "https://example.invalid";
    const storage = {
        getPublicUrl(name) { return { data: { publicUrl: `${url}/storage/v1/object/public/badge-images/${name}` } }; },
        async createSignedUrl(name) {
            return { data: { signedUrl: `${url}/storage/v1/object/sign/kar-shirt-guides/${name}?token=test` }, error: null };
        },
        async upload(name, bytes) {
            uploads.push(name);
            if (files.has(name)) return { error: { statusCode: "409", message: "Already exists" } };
            files.set(name, bytes);
            return { error: null };
        }
    };
    const db = {
        storage: { from: () => storage },
        async rpc(name, args) {
            if (name === "export_kar_backup") return { data: structuredClone(data), error: null };
            if (name === "get_shared_badge") return { data: [], error: null };
            if (name === "restore_kar_backup") {
                restores.push(structuredClone(args));
                if (failRestore) { failRestore = false; return { error: { message: "Simulerat fel" } }; }
                return { data: "restored", error: null };
            }
            throw new Error(`Unexpected RPC: ${name}`);
        },
        from() {
            return { select: () => ({ in: async () => ({ data: [], error: null }) }) };
        }
    };
    const auth = { getState: () => state, getUser: () => ({ id: "admin-id" }), getClient: () => db };
    const window = {
        GTScoutAuth: auth, GTSCOUT_SUPABASE_CONFIG: { url },
        GTScoutSyncRetry: { withRetry: operation => operation() },
        createImageBitmap: async () => ({ width: 1, height: 1, close() {} }),
        confirm: () => true
    };
    class TestURL extends URL {
        static createObjectURL(blob) { downloaded = blob; return "blob:test"; }
        static revokeObjectURL() {}
    }
    const document = {
        readyState: "complete",
        getElementById: id => elements[id],
        createElement: () => ({ click() {} })
    };
    const context = vm.createContext({
        window, document, URL: TestURL, location: { href: "https://app.invalid/admin.html" },
        crypto: webcrypto, TextEncoder, Uint8Array, Blob, setTimeout: () => {},
        btoa: value => Buffer.from(value, "binary").toString("base64"),
        atob: value => Buffer.from(value, "base64").toString("binary"),
        fetch: async imageUrl => {
            const pathname = new URL(imageUrl).pathname;
            const name = pathname.includes("/kar-shirt-guides/")
                ? pathname.split("/kar-shirt-guides/")[1]
                : pathname.split("/badge-images/")[1];
            const value = files.get(name);
            return {
                ok: Boolean(value), status: value ? 200 : 404,
                headers: {
                    get: key => key === "content-length"
                        ? value?.length || null
                        : key === "content-type" ? "image/png" : null
                },
                arrayBuffer: async () => value.slice().buffer
            };
        },
        console: { error() {} }
    });
    vm.runInContext(source, context);
    return {
        elements, uploads, restores, api: window.GTScoutKarBackup,
        failNextRestore() { failRestore = true; },
        setData(value) {
            data = { ...structuredClone(value), schema };
            state = { ...state, karId: data.kar.id };
        },
        setSchema(table, columns) { data.schema[table] = columns; },
        signOut() { state = { ...state, signedIn: false }; },
        async export() { await elements.karBackupExport.handlers.click(); return downloaded && JSON.parse(await downloaded.text()); },
        async import(archive) {
            const text = JSON.stringify(archive);
            elements.karBackupFile.files = [{ size: Buffer.byteLength(text), text: async () => text }];
            await elements.karBackupImport.handlers.click();
        }
    };
}

test("export includes inactive badges and images but removes account references and share tokens", async () => {
    const data = emptyData(sourceKar);
    data.tables.custom_badges.push({
        id: badgeId, is_active: false, created_by: "old-user",
        bild: `https://example.invalid/storage/v1/object/public/badge-images/${sourceKar}/${badgeId}/image.png`
    });
    data.tables.planeringar.push({ id: "plan", created_by: "old-user", share_token: "secret", data: { created_by: "old-user", share_token: "secret" } });
    const app = harness(data);
    const archive = await app.export();
    assert.ok(archive.payload.images[badgeId]);
    assert.equal(archive.payload.data.tables.custom_badges[0].is_active, false);
    assert.equal(archive.payload.data.tables.planeringar[0].created_by, null);
    assert.equal(archive.payload.data.tables.planeringar[0].data.share_token, undefined);
    assert.doesNotMatch(JSON.stringify(archive), /old-user|secret/);
});

test("export and import preserve the shared kår shirt guide image", async () => {
    const data = emptyData(sourceKar);
    data.tables.kar_shirt_guides.push({
        kar_id: sourceKar,
        image_path: `${sourceKar}/shirt.png`,
        updated_by: "old-user",
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z"
    });
    const app = harness(data);
    const archive = await app.export();
    assert.equal(archive.payload.data.tables.kar_shirt_guides[0].image_path, "backup-image:shirt-guide");
    assert.equal(archive.payload.shirt_guide_image.extension, "png");
    app.setData(emptyData(targetKar));
    await app.import(archive);
    assert.equal(app.uploads.length, 1);
    assert.ok(app.uploads[0].startsWith(`${targetKar}/restore-`));
    assert.equal(app.restores[0].backup.tables.kar_shirt_guides[0].image_path, app.uploads[0]);
    assert.equal(app.restores[0].backup.tables.kar_shirt_guides[0].updated_by, null);
});

test("shirt guide descriptions survive backup and older backups get a default", async () => {
    const data = emptyData(sourceKar);
    data.tables.kar_shirt_guides.push({
        kar_id: sourceKar, image_path: `${sourceKar}/shirt.png`, description: "Vår rekommendation",
        updated_by: null, created_at: "2026-01-01", updated_at: "2026-01-01"
    });
    const app = harness(data);
    const archive = await app.export();
    const legacy = structuredClone(archive);
    delete legacy.payload.data.tables.kar_shirt_guides[0].description;
    legacy.payload.data.schema.kar_shirt_guides = legacy.payload.data.schema.kar_shirt_guides.filter(column => column !== "description");
    legacy.sha256 = Buffer.from(await webcrypto.subtle.digest(
        "SHA-256", new TextEncoder().encode(JSON.stringify(legacy.payload))
    )).toString("hex");
    app.setData(emptyData(targetKar));
    await app.import(archive);
    assert.equal(app.restores[0].backup.tables.kar_shirt_guides[0].description, "Vår rekommendation");
    const legacyApp = harness(data);
    legacyApp.setData(emptyData(targetKar));
    await legacyApp.import(legacy);
    assert.match(legacyApp.restores[0].backup.tables.kar_shirt_guides[0].description, /kårens rekommendation/);
});

test("backups from before shirt guides remain importable", async () => {
    const app = harness(emptyData(sourceKar));
    const archive = await app.export();
    delete archive.payload.data.tables.kar_shirt_guides;
    delete archive.payload.data.schema.kar_shirt_guides;
    delete archive.payload.counts.kar_shirt_guides;
    delete archive.payload.shirt_guide_image;
    archive.sha256 = Buffer.from(await webcrypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(JSON.stringify(archive.payload))
    )).toString("hex");

    app.setData(emptyData(targetKar));
    await app.import(archive);
    assert.match(app.elements.karBackupStatus.textContent, /Återställningen är klar/);
    assert.equal(app.restores.length, 1);
    assert.deepEqual(app.restores[0].backup.tables.kar_shirt_guides, []);
});

test("backups from before material templates remain importable", async () => {
    const app = harness(emptyData(sourceKar));
    const archive = await app.export();
    delete archive.payload.data.tables.materialmallar;
    delete archive.payload.data.schema.materialmallar;
    delete archive.payload.counts.materialmallar;
    delete archive.payload.data.tables.slap;
    delete archive.payload.data.schema.slap;
    delete archive.payload.counts.slap;
    archive.sha256 = Buffer.from(await webcrypto.subtle.digest(
        "SHA-256", new TextEncoder().encode(JSON.stringify(archive.payload))
    )).toString("hex");
    app.setData(emptyData(targetKar));
    await app.import(archive);
    assert.deepEqual(app.restores[0].backup.tables.materialmallar, []);
    assert.deepEqual(app.restores[0].backup.tables.slap, []);
});

test("backups from before the trailer register remain importable", async () => {
    const app = harness(emptyData(sourceKar));
    const archive = await app.export();
    delete archive.payload.data.tables.slap;
    delete archive.payload.data.schema.slap;
    delete archive.payload.counts.slap;
    archive.sha256 = Buffer.from(await webcrypto.subtle.digest(
        "SHA-256", new TextEncoder().encode(JSON.stringify(archive.payload))
    )).toString("hex");
    app.setData(emptyData(targetKar));
    await app.import(archive);
    assert.deepEqual(app.restores[0].backup.tables.slap, []);
});

test("backups with an empty removed affiliation remain importable without losing nonempty data", async () => {
    const data = emptyData(sourceKar);
    data.tables.custom_badges.push({
        id: badgeId, bild: "images/marken/specialistmarken.png"
    });
    const app = harness(data);
    const archive = await app.export();
    const legacy = structuredClone(archive);
    legacy.payload.data.tables.custom_badges[0].tillhorighet = null;
    legacy.payload.data.schema.custom_badges.push("tillhorighet");
    legacy.sha256 = Buffer.from(await webcrypto.subtle.digest(
        "SHA-256", new TextEncoder().encode(JSON.stringify(legacy.payload))
    )).toString("hex");
    app.setData(emptyData(targetKar));
    await app.import(legacy);
    assert.equal("tillhorighet" in app.restores[0].backup.tables.custom_badges[0], false);

    legacy.payload.data.tables.custom_badges[0].tillhorighet = "Distrikt";
    legacy.sha256 = Buffer.from(await webcrypto.subtle.digest(
        "SHA-256", new TextEncoder().encode(JSON.stringify(legacy.payload))
    )).toString("hex");
    await app.import(legacy);
    assert.equal(app.restores.length, 1);
    assert.match(app.elements.karBackupStatus.textContent, /sparad märkestillhörighet/);
});

test("import uploads an included image and passes its new address to the transaction", async () => {
    const data = emptyData(sourceKar);
    data.tables.custom_badges.push({
        id: badgeId, bild: `https://example.invalid/storage/v1/object/public/badge-images/${sourceKar}/${badgeId}/image.png`
    });
    const app = harness(data);
    const archive = await app.export();
    app.setData(emptyData(targetKar));
    await app.import(archive);
    assert.equal(app.uploads.length, 1);
    assert.ok(app.uploads[0].startsWith(`${targetKar}/${badgeId}/restore-`));
    assert.equal(app.restores.length, 1);
    assert.ok(app.restores[0].backup.tables.custom_badges[0].bild.includes(app.uploads[0]));
    assert.match(app.elements.karBackupStatus.textContent, /Återställningen är klar/);
});

test("corrupted backups, nonempty targets and missing external activities do not write data", async () => {
    const data = emptyData(sourceKar);
    data.tables.badge_activities.push({ badge_id: "hitta", activity_id: "external" });
    const app = harness(data);
    const archive = await app.export();
    app.setData(emptyData(targetKar));
    await app.import(archive);
    assert.match(app.elements.karBackupStatus.textContent, /Saknade externa beroenden/);
    assert.equal(app.restores.length, 0);
    const corrupted = structuredClone(archive);
    corrupted.payload.data.kar.namn = "Ändrad";
    await app.import(corrupted);
    assert.match(app.elements.karBackupStatus.textContent, /kontrollsumma/);
    const occupied = emptyData(targetKar);
    occupied.tables.scouts.push({ id: "existing" });
    app.setData(occupied);
    await app.import(archive);
    assert.match(app.elements.karBackupStatus.textContent, /tom kår/);
    assert.equal(app.restores.length, 0);
    assert.equal(app.uploads.length, 0);
});

test("missing image prevents exporting a supposedly complete backup", async () => {
    const data = emptyData(sourceKar);
    data.tables.custom_badges.push({
        id: badgeId, bild: `https://example.invalid/storage/v1/object/public/badge-images/${sourceKar}/${badgeId}/missing.png`
    });
    const app = harness(data);
    assert.equal(await app.export(), undefined);
    assert.match(app.elements.karBackupStatus.textContent, /Exporten misslyckades/);
});

test("a failed transaction can be retried using the same uploaded image", async () => {
    const data = emptyData(sourceKar);
    data.tables.custom_badges.push({
        id: badgeId, bild: `https://example.invalid/storage/v1/object/public/badge-images/${sourceKar}/${badgeId}/image.png`
    });
    const app = harness(data);
    const archive = await app.export();
    app.setData(emptyData(targetKar));
    app.failNextRestore();
    await app.import(archive);
    assert.match(app.elements.karBackupStatus.textContent, /Uppladdade bilder kan finnas kvar/);
    await app.import(archive);
    assert.equal(app.uploads.length, 2);
    assert.equal(app.uploads[0], app.uploads[1]);
    assert.match(app.elements.karBackupStatus.textContent, /Återställningen är klar/);
});

test("selective image uploads reuse the same path and reject different existing bytes", async () => {
    const app = harness(emptyData(targetKar));
    const saved = app.api.context();
    const image = {
        data: Buffer.from(png).toString("base64"),
        sha256: Buffer.from(await webcrypto.subtle.digest("SHA-256", png)).toString("hex")
    };
    const newBadge = "egen-11111111-1111-4111-8111-111111111111";
    const operation = "22222222-2222-4222-8222-222222222222";
    const url = await app.api.uploadCopyImage(saved, newBadge, operation, image);
    assert.equal(await app.api.uploadCopyImage(saved, newBadge, operation, image), url);
    assert.equal(app.uploads[0], app.uploads[1]);
    await assert.rejects(app.api.uploadCopyImage(saved, newBadge, operation, { ...image, sha256: "wrong" }), /annan bild/);
});

test("schema mismatch and signed-out users cannot start an import", async () => {
    const app = harness(emptyData(sourceKar));
    const archive = await app.export();
    app.setData(emptyData(targetKar));
    app.setSchema("scouts", ["id", "new_column"]);
    await app.import(archive);
    assert.match(app.elements.karBackupStatus.textContent, /kolumnerna/i);
    app.signOut();
    await app.import(archive);
    assert.match(app.elements.karBackupStatus.textContent, /inloggad som administratör/);
    assert.equal(app.restores.length, 0);
    assert.equal(app.uploads.length, 0);
});
