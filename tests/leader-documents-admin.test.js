const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function createAdmin() {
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
                    return operation();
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
    vm.runInContext(
        fs.readFileSync(path.join(__dirname, "..", "js", "leader-documents-admin.js"), "utf8"),
        context
    );
    return {
        elements,
        uploads,
        removals,
        get savedPayload() { return savedPayload; },
        setRows: value => { rows = value; },
        onChange: state => onChange(state),
        edit: id => listeners.get("leaderDocumentAdminList:click")({ target: { closest: () => ({ dataset: { documentAction: "edit", documentId: id } }) } }),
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
