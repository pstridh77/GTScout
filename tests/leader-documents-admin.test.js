const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function createAdmin({ loseFirstOrderWrite = false } = {}) {
    const elements = new Map();
    const listeners = new Map();
    const ids = [
        "leaderDocumentAdminStatus",
        "leaderDocumentKar",
        "leaderDocumentKarField",
        "leaderDocumentForm",
        "leaderDocumentKind",
        "leaderDocumentTitleField",
        "leaderDocumentTitle",
        "leaderDocumentUrl",
        "leaderDocumentDescription",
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
            removeAttribute() {}
        };
        elements.set(id, element);
    }
    const kind = elements.get("leaderDocumentKind");
    kind.value = "welcome";
    kind.options = ["welcome", "guide", "handbook", "safety", "crisis", "appendix"].map(value => ({ value, disabled: false }));
    Object.defineProperty(kind, "selectedOptions", {
        get: () => kind.options.filter(option => option.value === kind.value)
    });
    elements.get("leaderDocumentKar").value = "kar-1";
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
                    rows = [payload];
                    return { error: null };
                },
                update: payload => {
                    savedPayload = payload;
                    rows = [payload];
                    return { eq: () => ({ eq: async () => ({ error: null }) }) };
                }
            };
        },
        storage: {
            from(bucket) {
                assert.equal(bucket, "leader-document-covers");
                return {
                    upload: async (objectPath, file, options) => {
                        uploads.push({ objectPath, file, options });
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
                getProfile: () => ({ kar_id: "kar-1", role: "admin" }),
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
            confirm: () => true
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
        setRows: value => { rows = value; },
        setOrder: value => { orderRow = value; },
        onChange: state => onChange(state),
        edit: id => listeners.get("leaderDocumentAdminList:click")({ target: { closest: () => ({ dataset: { documentAction: "edit", documentId: id } }) } }),
        move: (action, group, key, direction) => listeners.get("leaderDocumentAdminList:click")({ target: { closest: () => ({ dataset: { documentAction: action, group, key, direction: String(direction) } }) } }),
        submit: event => listeners.get("leaderDocumentForm:submit")(event)
    };
}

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

test("admin can reorder groups and move an empty document slot", async () => {
    const admin = createAdmin();
    admin.setRows([{ id: "a1", kar_id: "kar-1", kind: "appendix", title: "Policy", url: "https://teams.example.test/policy" }]);
    await admin.onChange({ loading: false, role: "admin", karId: "kar-1" });
    await admin.move("move-group", "Bilagor & småskrifter", "", -1);
    assert.deepEqual(Array.from(admin.orderRow.groups), ["Bilagor & småskrifter", "Kårens dokument"]);
    await admin.move("move-document", "Kårens dokument", "crisis", -1);
    assert.ok(admin.orderRow.documents.indexOf("crisis") < admin.orderRow.documents.indexOf("safety"));
    assert.match(admin.elements.get("leaderDocumentAdminStatus").textContent, /sparades/);
});

test("concurrent sorting changes are not overwritten", async () => {
    const admin = createAdmin();
    admin.setOrder({ revision: "old", groups: [], documents: [] });
    await admin.onChange({ loading: false, role: "admin", karId: "kar-1" });
    admin.setOrder({ revision: "new", groups: ["other"], documents: [] });
    await admin.move("move-document", "Kårens dokument", "guide", -1);
    assert.equal(admin.orderRow.revision, "new");
    assert.match(admin.elements.get("leaderDocumentAdminStatus").textContent, /ändrats av någon annan/);
});

test("retry after a lost response does not move a document twice", async () => {
    const admin = createAdmin({ loseFirstOrderWrite: true });
    await admin.onChange({ loading: false, role: "admin", karId: "kar-1" });
    await admin.move("move-document", "Kårens dokument", "handbook", -1);
    assert.deepEqual(Array.from(admin.orderRow.documents), ["welcome", "handbook", "guide", "safety", "crisis"]);
    assert.equal(admin.orderWrites, 2);
    assert.match(admin.elements.get("leaderDocumentAdminStatus").textContent, /sparades/);
});

test("retry after a lost update response recognizes the saved revision", async () => {
    const admin = createAdmin({ loseFirstOrderWrite: true });
    admin.setOrder({ revision: "old", groups: [], documents: [] });
    await admin.onChange({ loading: false, role: "admin", karId: "kar-1" });
    await admin.move("move-document", "Kårens dokument", "handbook", -1);
    assert.deepEqual(Array.from(admin.orderRow.documents), ["welcome", "handbook", "guide", "safety", "crisis"]);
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

test("editing a document restores its group and can clear it", async () => {
    const admin = createAdmin();
    admin.setRows([{ id: "x", kar_id: "kar-1", kind: "appendix", title: "Policy", url: "https://teams.example.test/policy", group_name: "Planering" }]);
    await admin.onChange({ loading: false, role: "admin", karId: "kar-1" });
    admin.edit("x");
    assert.equal(admin.elements.get("leaderDocumentGroup").value, "Planering");
    admin.elements.get("leaderDocumentGroup").value = "  ";
    await admin.submit({ preventDefault() {} });
    assert.equal(admin.savedPayload.group_name, null);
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
