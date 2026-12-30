const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function createAdmin({ loseFirstOrderWrite = false, deferCoverUpload = false, profile = { kar_id: "kar-1", role: "admin" } } = {}) {
    const elements = new Map();
    const listeners = new Map();
    const ids = [
        "leaderDocumentAdminStatus",
        "leaderDocumentFormStatus",
        "leaderDocumentSortStatus",
        "leaderDocumentKar",
        "leaderDocumentKarField",
        "leaderDocumentForm",
        "leaderDocumentKind",
        "leaderDocumentTitleField",
        "leaderDocumentTitle",
        "leaderDocumentParentField",
        "leaderDocumentParent",
        "leaderDocumentUrl",
        "leaderDocumentDescription",
        "leaderDocumentGroupField",
        "leaderDocumentGroup",
        "leaderDocumentGroups",
        "leaderDocumentCover",
        "leaderDocumentCoverPreview",
        "leaderDocumentCoverPreviewImage",
        "leaderDocumentCoverPreviewName",
        "leaderDocumentCoverRemoveField",
        "leaderDocumentCoverRemove",
        "leaderDocumentId",
        "leaderDocumentSubmit",
        "leaderDocumentCancel",
        "leaderDocumentDelete",
        "leaderDocumentFormTitle",
        "leaderDocumentFormModal",
        "leaderDocumentFormClose",
        "leaderDocumentSortModal",
        "leaderDocumentSortClose",
        "leaderDocumentsAdd",
        "leaderDocumentsSort",
        "leaderDocumentAdminList",
        "leaderDocumentsAdminSection"
    ];
    for (const id of ids) {
        const classes = new Set(id === "leaderDocumentsAdminSection" ? [] : ["hidden"]);
        const element = {
            value: "",
            textContent: "",
            innerHTML: "",
            files: [],
            checked: false,
            disabled: false,
            options: [],
            classList: {
                add: name => classes.add(name),
                remove: name => classes.delete(name),
                contains: name => classes.has(name),
                toggle(name, force) {
                    if (force) classes.add(name);
                    else classes.delete(name);
                }
            },
            addEventListener(type, callback) {
                listeners.set(`${id}:${type}`, callback);
            },
            scrollIntoView() {},
            focus() {},
            removeAttribute() {}
        };
        elements.set(id, element);
    }
    const kind = elements.get("leaderDocumentKind");
    kind.value = "dokument";
    kind.options = ["brev", "dokument", "bilaga", "lank"].map(value => ({ value, disabled: false }));
    Object.defineProperty(kind, "selectedOptions", {
        get: () => kind.options.filter(option => option.value === kind.value)
    });
    elements.get("leaderDocumentKar").value = "kar-1";
    elements.get("leaderDocumentTitle").value = "Dokument";
    elements.get("leaderDocumentGroup").value = "Ledardokument";
    elements.get("leaderDocumentForm").reset = () => {
        elements.get("leaderDocumentCover").files = [];
        elements.get("leaderDocumentCoverRemove").checked = false;
        elements.get("leaderDocumentGroup").value = "";
    };

    let rows = [];
    let savedPayload = null;
    let orderRow = null;
    let orderWrites = 0;
    let uuid = 0;
    let confirmation = "";
    let refreshes = 0;
    let releaseUpload;
    const uploads = [];
    const removals = [];
    const query = {
        eq() { return this; },
        order() { return this; },
        then(resolve, reject) {
            return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
        }
    };
    const client = {
        from(table) {
            if (table === "kar") {
                return {
                    select() {
                        return { order: () => Promise.resolve({ data: [{ id: "kar-1", namn: "Exempelkåren" }], error: null }) };
                    }
                };
            }
            if (table === "leader_document_order") {
                return {
                    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: orderRow, error: null }) }) }),
                    insert: async payload => {
                        orderWrites++;
                        if (orderRow) return { error: { code: "23505" } };
                        orderRow = payload;
                        if (loseFirstOrderWrite) {
                            loseFirstOrderWrite = false;
                            throw new TypeError("Failed to fetch");
                        }
                        return { error: null };
                    },
                    update: payload => ({
                        eq: () => ({
                            eq: (column, expected) => ({
                                select: () => ({
                                    maybeSingle: async () => {
                                        orderWrites++;
                                        if (orderRow?.revision !== expected) return { data: null, error: null };
                                        orderRow = payload;
                                        if (loseFirstOrderWrite) {
                                            loseFirstOrderWrite = false;
                                            throw new TypeError("Failed to fetch");
                                        }
                                        return { data: { revision: payload.revision }, error: null };
                                    }
                                })
                            })
                        })
                    })
                };
            }
            assert.equal(table, "leader_documents");
            return {
                select: () => query,
                upsert: async payload => {
                    savedPayload = payload;
                    rows = [...rows.filter(row => row.id !== payload.id), payload];
                    return { error: null };
                },
                update: payload => {
                    savedPayload = payload;
                    rows = [...rows.filter(row => row.id !== payload.id), payload];
                    return { eq: () => ({ eq: async () => ({ error: null }) }) };
                },
                delete: () => ({
                    eq: (column, id) => ({
                        eq: async () => {
                            rows = rows.filter(row => row.id !== id).map(row => row.parent_document_id === id ? { ...row, parent_document_id: null } : row);
                            return { error: null };
                        }
                    })
                })
            };
        },
        storage: {
            from(bucket) {
                assert.equal(bucket, "leader-document-covers");
                return {
                    upload: async (objectPath, file, options) => {
                        uploads.push({ objectPath, file, options });
                        if (deferCoverUpload) await new Promise(resolve => { releaseUpload = resolve; });
                        return { error: null };
                    },
                    remove: async objectPaths => {
                        removals.push(objectPaths);
                        return { error: null };
                    }
                };
            }
        }
    };
    let onChange;
    const context = vm.createContext({
        URL,
        crypto: { randomUUID: () => `uuid-${++uuid}` },
        window: {
            GTScoutAuth: {
                onChange(callback) { onChange = callback; },
                getClient: () => client,
                getProfile: () => profile,
                getUser: () => ({ id: "user-1" }),
                getRole: () => "admin"
            },
            GTScoutSyncRetry: {
                async withRetry(operation, guard) {
                    if (!guard()) throw new Error("write guard rejected");
                    try {
                        return await operation();
                    } catch (error) {
                        if (error.message !== "Failed to fetch" || !guard()) throw error;
                        return operation();
                    }
                }
            },
            GTScoutLeaderDocuments: { refresh() { refreshes++; } },
            confirm: message => { confirmation = message; return true; }
        },
        document: {
            readyState: "complete",
            getElementById: id => elements.get(id),
            addEventListener() {}
        }
    });
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "leader-documents-order.js"), "utf8"), context);
    vm.runInContext(
        fs.readFileSync(path.join(__dirname, "..", "js", "leader-documents-admin.js"), "utf8"),
        context
    );
    return {
        elements,
        uploads,
        removals,
        get savedPayload() { return savedPayload; },
        get orderRow() { return orderRow; },
        get orderWrites() { return orderWrites; },
        get rows() { return rows; },
        get confirmation() { return confirmation; },
        get refreshes() { return refreshes; },
        get releaseUpload() { return releaseUpload; },
        setRows: value => { rows = value; },
        setOrder: value => { orderRow = value; },
        onChange: state => onChange(state),
        edit: id => context.window.GTScoutLeaderDocumentsAdmin.openEdit(id),
        click: id => listeners.get(`${id}:click`)({ target: elements.get(id) }),
        changeKar: value => {
            elements.get("leaderDocumentKar").value = value;
            return listeners.get("leaderDocumentKar:change")();
        },
        move: (action, group, key, direction) => listeners.get("leaderDocumentAdminList:click")({ target: { closest: () => ({ dataset: { documentAction: action, group, key, direction: String(direction) } }) } }),
        changeKind: value => {
            elements.get("leaderDocumentKind").value = value;
            listeners.get("leaderDocumentKind:change")();
        },
        submit: event => listeners.get("leaderDocumentForm:submit")(event)
    };
}

test("admin opens and closes add, edit and sort dialogs", async () => {
    const admin = createAdmin();
    admin.setRows([{ id: "doc", kar_id: "kar-1", kind: "dokument", title: "Handbok", group_name: "Stöd", url: "https://teams.example.test/doc" }]);
    await admin.onChange({ loading: false, role: "admin", karId: "kar-1" });
    const sortList = admin.elements.get("leaderDocumentAdminList").innerHTML;
    assert.match(sortList, /Handbok/);
    assert.match(sortList, /<small>Dokument<\/small>/);
    assert.doesNotMatch(sortList, /https:\/\/teams\.example\.test\/doc/);
    admin.click("leaderDocumentsAdd");
    assert.equal(admin.elements.get("leaderDocumentFormModal").classList.contains("hidden"), false);
    assert.equal(admin.elements.get("leaderDocumentDelete").classList.contains("hidden"), true);
    admin.click("leaderDocumentCancel");
    assert.equal(admin.elements.get("leaderDocumentFormModal").classList.contains("hidden"), true);
    admin.edit("doc");
    assert.equal(admin.elements.get("leaderDocumentFormModal").classList.contains("hidden"), false);
    assert.equal(admin.elements.get("leaderDocumentTitle").value, "Handbok");
    assert.equal(admin.elements.get("leaderDocumentUrl").value, "https://teams.example.test/doc");
    assert.equal(admin.elements.get("leaderDocumentDelete").classList.contains("hidden"), false);
    admin.click("leaderDocumentFormClose");
    admin.click("leaderDocumentsSort");
    assert.equal(admin.elements.get("leaderDocumentSortModal").classList.contains("hidden"), false);
    admin.click("leaderDocumentSortClose");
    assert.equal(admin.elements.get("leaderDocumentSortModal").classList.contains("hidden"), true);
    await admin.onChange({ loading: false, role: "ledare", karId: "kar-1" });
    admin.edit("doc");
    assert.equal(admin.elements.get("leaderDocumentFormModal").classList.contains("hidden"), true);
});

test("deleting a parent from its editor leaves appendices unlinked and refreshes the page", async () => {
    const admin = createAdmin();
    admin.setRows([
        { id: "doc", kar_id: "kar-1", kind: "dokument", title: "Handbok", url: "https://teams.example.test/doc" },
        { id: "a1", kar_id: "kar-1", kind: "bilaga", parent_document_id: "doc", title: "Bilaga", url: "https://teams.example.test/a1" }
    ]);
    await admin.onChange({ loading: false, role: "admin", karId: "kar-1" });
    admin.edit("doc");
    const before = admin.refreshes;
    await admin.click("leaderDocumentDelete");
    assert.match(admin.confirmation, /Bilagorna behålls utan koppling/);
    assert.equal(admin.rows.length, 1);
    assert.equal(admin.rows[0].parent_document_id, null);
    assert.equal(admin.refreshes, before + 1);
    assert.equal(admin.elements.get("leaderDocumentFormModal").classList.contains("hidden"), true);
});

test("changing kår closes the editor and does not allow saving to the previous kår", async () => {
    const admin = createAdmin({ profile: { kar_id: null, role: "admin" } });
    admin.setRows([{ id: "doc", kar_id: "kar-1", kind: "dokument", title: "Handbok", url: "https://teams.example.test/doc" }]);
    await admin.onChange({ loading: false, role: "admin", karId: null });
    admin.edit("doc");
    await admin.changeKar("kar-2");
    assert.equal(admin.elements.get("leaderDocumentFormModal").classList.contains("hidden"), true);
    admin.edit("doc");
    assert.equal(admin.elements.get("leaderDocumentFormModal").classList.contains("hidden"), true);
});

test("changing kår during a cover upload prevents the document write", async () => {
    const admin = createAdmin({ deferCoverUpload: true, profile: { kar_id: null, role: "admin" } });
    await admin.onChange({ loading: false, role: "admin", karId: null });
    admin.elements.get("leaderDocumentUrl").value = "https://teams.example.test/doc";
    admin.elements.get("leaderDocumentCover").files = [{ type: "image/png", size: 1024, name: "cover.png" }];
    const save = admin.submit({ preventDefault() {} });
    while (!admin.releaseUpload) await new Promise(resolve => setImmediate(resolve));
    await admin.changeKar("kar-2");
    admin.releaseUpload();
    await save;
    assert.equal(admin.savedPayload, null);
});

test("admin uploads a private cover and saves its path with the document", async () => {
    const admin = createAdmin();
    await admin.onChange({ loading: false, role: "admin", karId: "kar-1" });
    admin.elements.get("leaderDocumentUrl").value = "https://teams.example.test/welcome";
    admin.elements.get("leaderDocumentCover").files = [{ type: "image/png", size: 1024, name: "cover.png" }];

    await admin.submit({ preventDefault() {} });

    assert.equal(admin.uploads.length, 1);
    assert.equal(admin.uploads[0].objectPath, "kar-1/uuid-1/uuid-2.png");
    assert.equal(admin.uploads[0].options.contentType, "image/png");
    assert.equal(admin.savedPayload.cover_path, admin.uploads[0].objectPath);
    assert.equal(admin.elements.get("leaderDocumentAdminStatus").textContent, "Länken lades till.");
});

test("admin can create and edit a categorized web link but cannot save an unsafe URL", async () => {
    const admin = createAdmin();
    await admin.onChange({ loading: false, role: "admin", karId: "kar-1" });
    admin.changeKind("lank");
    admin.elements.get("leaderDocumentTitle").value = "Bokning";
    admin.elements.get("leaderDocumentGroup").value = "Praktiskt";
    admin.elements.get("leaderDocumentUrl").value = "javascript:alert(1)";
    await admin.submit({ preventDefault() {} });
    assert.equal(admin.savedPayload, null);
    assert.match(admin.elements.get("leaderDocumentFormStatus").textContent, /https/);

    admin.elements.get("leaderDocumentUrl").value = "https://booking.example.test/calendar";
    await admin.submit({ preventDefault() {} });
    assert.equal(admin.savedPayload.kind, "lank");
    assert.equal(admin.savedPayload.group_name, "Praktiskt");
    assert.equal(admin.savedPayload.url, "https://booking.example.test/calendar");
    assert.equal(admin.savedPayload.parent_document_id, null);

    admin.edit(admin.savedPayload.id);
    assert.equal(admin.elements.get("leaderDocumentKind").value, "lank");
    admin.elements.get("leaderDocumentTitle").value = "Kalender";
    await admin.submit({ preventDefault() {} });
    assert.equal(admin.savedPayload.title, "Kalender");
    assert.equal(admin.savedPayload.kind, "lank");
});

test("admin can reorder categories and documents", async () => {
    const admin = createAdmin();
    admin.setRows([
        { id: "a1", kar_id: "kar-1", kind: "dokument", title: "Policy", url: "https://teams.example.test/policy", group_name: "Rutiner" },
        { id: "a2", kar_id: "kar-1", kind: "dokument", title: "Ledarhandbok", url: "https://teams.example.test/handbook", group_name: "Stöd" }
    ]);
    await admin.onChange({ loading: false, role: "admin", karId: "kar-1" });
    await admin.move("move-group", "Stöd", "", -1);
    assert.deepEqual(Array.from(admin.orderRow.groups), ["Stöd", "Rutiner"]);
    assert.match(admin.elements.get("leaderDocumentAdminStatus").textContent, /sparades/);
});

test("concurrent sorting changes are not overwritten", async () => {
    const admin = createAdmin();
    admin.setRows([
        { id: "a1", kar_id: "kar-1", kind: "dokument", title: "Handbok", url: "https://teams.example.test/handbook" },
        { id: "a2", kar_id: "kar-1", kind: "brev", title: "Välkomstbrev", url: "https://teams.example.test/welcome" }
    ]);
    admin.setOrder({ revision: "old", groups: [], documents: [] });
    await admin.onChange({ loading: false, role: "admin", karId: "kar-1" });
    admin.setOrder({ revision: "new", groups: ["other"], documents: [] });
    await admin.move("move-document", "Ledardokument", "document:a1", 1);
    assert.equal(admin.orderRow.revision, "new");
    assert.match(admin.elements.get("leaderDocumentAdminStatus").textContent, /ändrats av någon annan/);
});

test("retry after a lost response does not move a document twice", async () => {
    const admin = createAdmin({ loseFirstOrderWrite: true });
    admin.setRows([
        { id: "a1", kar_id: "kar-1", kind: "dokument", title: "Handbok", url: "https://teams.example.test/a" },
        { id: "a2", kar_id: "kar-1", kind: "brev", title: "Välkomstbrev", url: "https://teams.example.test/b" }
    ]);
    await admin.onChange({ loading: false, role: "admin", karId: "kar-1" });
    await admin.move("move-document", "Ledardokument", "document:a2", -1);
    assert.deepEqual(Array.from(admin.orderRow.documents), ["document:a2", "document:a1"]);
    assert.equal(admin.orderWrites, 2);
    assert.match(admin.elements.get("leaderDocumentAdminStatus").textContent, /sparades/);
});

test("retry after a lost update response recognizes the saved revision", async () => {
    const admin = createAdmin({ loseFirstOrderWrite: true });
    admin.setRows([
        { id: "a1", kar_id: "kar-1", kind: "dokument", title: "Handbok", url: "https://teams.example.test/a" },
        { id: "a2", kar_id: "kar-1", kind: "brev", title: "Välkomstbrev", url: "https://teams.example.test/b" }
    ]);
    admin.setOrder({ revision: "old", groups: [], documents: [] });
    await admin.onChange({ loading: false, role: "admin", karId: "kar-1" });
    await admin.move("move-document", "Ledardokument", "document:a2", -1);
    assert.deepEqual(Array.from(admin.orderRow.documents), ["document:a2", "document:a1"]);
    assert.equal(admin.orderWrites, 2);
    assert.match(admin.elements.get("leaderDocumentAdminStatus").textContent, /sparades/);
});

test("admin can assign a group and see existing group suggestions", async () => {
    const admin = createAdmin();
    admin.setRows([{ id: "x", kar_id: "kar-1", kind: "appendix", title: "Policy", url: "https://teams.example.test/policy", group_name: "Planering & stöd" }]);
    await admin.onChange({ loading: false, role: "admin", karId: "kar-1" });
    assert.match(admin.elements.get("leaderDocumentGroups").innerHTML, /Planering &amp; stöd/);
    admin.elements.get("leaderDocumentUrl").value = "https://teams.example.test/welcome";
    admin.elements.get("leaderDocumentGroup").value = "  Planering & stöd  ";
    await admin.submit({ preventDefault() {} });
    assert.equal(admin.savedPayload.group_name, "Planering & stöd");
});

test("editing a document restores its category and can change it", async () => {
    const admin = createAdmin();
    admin.setRows([{ id: "x", kar_id: "kar-1", kind: "dokument", title: "Policy", url: "https://teams.example.test/policy", group_name: "Planering" }]);
    await admin.onChange({ loading: false, role: "admin", karId: "kar-1" });
    admin.edit("x");
    assert.equal(admin.elements.get("leaderDocumentGroup").value, "Planering");
    admin.elements.get("leaderDocumentGroup").value = "  Ledarsupport  ";
    await admin.submit({ preventDefault() {} });
    assert.equal(admin.savedPayload.group_name, "Ledarsupport");
});

test("admin links an appendix to a document and can change the link", async () => {
    const admin = createAdmin();
    admin.setRows([
        { id: "doc-1", kar_id: "kar-1", kind: "dokument", title: "Handbok", group_name: "Stöd", url: "https://teams.example.test/1" },
        { id: "doc-2", kar_id: "kar-1", kind: "dokument", title: "Plan", group_name: "Ledare", url: "https://teams.example.test/2" },
        { id: "letter", kar_id: "kar-1", kind: "brev", title: "Brev", group_name: "Stöd", url: "https://teams.example.test/3" }
    ]);
    await admin.onChange({ loading: false, role: "admin", karId: "kar-1" });
    admin.changeKind("bilaga");
    const select = admin.elements.get("leaderDocumentParent");
    assert.equal(select.required, true);
    assert.equal(admin.elements.get("leaderDocumentGroup").disabled, true);
    assert.match(select.innerHTML, /Handbok/);
    assert.doesNotMatch(select.innerHTML, />Brev ·/);
    admin.elements.get("leaderDocumentTitle").value = "Bilaga";
    admin.elements.get("leaderDocumentUrl").value = "https://teams.example.test/appendix";
    select.value = "doc-1";
    await admin.submit({ preventDefault() {} });
    assert.equal(admin.savedPayload.parent_document_id, "doc-1");
    assert.equal(admin.savedPayload.group_name, "Stöd");
    const id = admin.savedPayload.id;
    admin.edit(id);
    assert.equal(select.value, "doc-1");
    select.value = "doc-2";
    await admin.submit({ preventDefault() {} });
    assert.equal(admin.savedPayload.parent_document_id, "doc-2");
    assert.equal(admin.savedPayload.group_name, "Ledare");
});

test("admin cannot link an appendix to a missing, foreign, or non-document parent", async () => {
    const admin = createAdmin();
    admin.setRows([
        { id: "foreign", kar_id: "kar-2", kind: "dokument", title: "Annan kår", url: "https://teams.example.test/1" },
        { id: "letter", kar_id: "kar-1", kind: "brev", title: "Brev", url: "https://teams.example.test/2" }
    ]);
    await admin.onChange({ loading: false, role: "admin", karId: "kar-1" });
    admin.changeKind("bilaga");
    for (const id of ["", "foreign", "letter"]) {
        admin.elements.get("leaderDocumentParent").value = id;
        await admin.submit({ preventDefault() {} });
        assert.equal(admin.savedPayload, null);
        assert.match(admin.elements.get("leaderDocumentAdminStatus").textContent, /Välj ett dokument i kåren/);
    }
});

test("admin can reorder appendices without losing the document's other sort keys", async () => {
    const admin = createAdmin();
    admin.setRows([
        { id: "doc", kar_id: "kar-1", kind: "dokument", title: "Handbok", group_name: "Stöd", url: "https://teams.example.test/1" },
        { id: "a1", kar_id: "kar-1", kind: "bilaga", parent_document_id: "doc", title: "Bilaga 1", url: "https://teams.example.test/2" },
        { id: "a2", kar_id: "kar-1", kind: "bilaga", parent_document_id: "doc", title: "Bilaga 2", url: "https://teams.example.test/3" }
    ]);
    await admin.onChange({ loading: false, role: "admin", karId: "kar-1" });
    assert.match(admin.elements.get("leaderDocumentAdminList").innerHTML, /Bilagor till Handbok/);
    await admin.move("move-attachment", "Stöd", "document:a2", -1);
    assert.deepEqual(Array.from(admin.orderRow.documents), ["document:doc", "document:a2", "document:a1"]);
});

test("admin must move appendices before changing the parent document type", async () => {
    const admin = createAdmin();
    admin.setRows([
        { id: "doc", kar_id: "kar-1", kind: "dokument", title: "Handbok", group_name: "Stöd", url: "https://teams.example.test/1" },
        { id: "a1", kar_id: "kar-1", kind: "bilaga", parent_document_id: "doc", title: "Bilaga", url: "https://teams.example.test/2" }
    ]);
    await admin.onChange({ loading: false, role: "admin", karId: "kar-1" });
    admin.edit("doc");
    admin.changeKind("brev");
    await admin.submit({ preventDefault() {} });
    assert.equal(admin.savedPayload, null);
    assert.match(admin.elements.get("leaderDocumentAdminStatus").textContent, /Flytta dokumentets bilagor/);
});

test("admin cannot upload an unsupported cover image", async () => {
    const admin = createAdmin();
    await admin.onChange({ loading: false, role: "admin", karId: "kar-1" });
    admin.elements.get("leaderDocumentUrl").value = "https://teams.example.test/welcome";
    admin.elements.get("leaderDocumentCover").files = [{ type: "image/gif", size: 1024, name: "cover.gif" }];

    await admin.submit({ preventDefault() {} });

    assert.equal(admin.uploads.length, 0);
    assert.equal(admin.savedPayload, null);
    assert.match(admin.elements.get("leaderDocumentAdminStatus").textContent, /JPEG, PNG eller WebP/);
});

test("admin cannot upload a cover larger than 5 MB", async () => {
    const admin = createAdmin();
    await admin.onChange({ loading: false, role: "admin", karId: "kar-1" });
    admin.elements.get("leaderDocumentUrl").value = "https://teams.example.test/welcome";
    admin.elements.get("leaderDocumentCover").files = [{ type: "image/png", size: 5 * 1024 * 1024 + 1, name: "large.png" }];

    await admin.submit({ preventDefault() {} });

    assert.equal(admin.uploads.length, 0);
    assert.equal(admin.savedPayload, null);
    assert.match(admin.elements.get("leaderDocumentAdminStatus").textContent, /högst 5 MB/);
});
