(function () {
    const auth = window.GTScoutAuth;
    const model = window.GTScoutMaterialmallarModel;
    const status = document.getElementById("materialStatus");
    const list = document.getElementById("materialTemplates");
    const editor = document.getElementById("materialEditor");
    const editorTitle = document.getElementById("materialEditorTitle");
    const form = document.getElementById("materialForm");
    const formStatus = document.getElementById("materialFormStatus");
    const rows = document.getElementById("materialRows");
    const newButton = document.getElementById("newMaterialTemplate");
    let templates = [];
    let editing = null;
    let identity = "";
    let revision = 0;
    let busy = false;
    let loading = false;

    const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
    const weightText = value => new Intl.NumberFormat("sv-SE", { maximumFractionDigits: 3 }).format(value);
    const currentIdentity = () => {
        const state = auth.getState();
        const user = auth.getUser();
        return state.signedIn && state.karId && user?.id ? `${state.karId}:${user.id}` : "";
    };
    const canWrite = () => Boolean(currentIdentity() && auth.isLeader() && auth.getClient());
    const sameContext = (key, token) => key === currentIdentity() && token === revision;

    function render() {
        newButton.disabled = !canWrite() || busy || loading;
        if (!templates.length) {
            list.textContent = identity ? "Inga mallar har hämtats." : "";
            return;
        }
        list.innerHTML = templates.map(template => {
            const { known, missing } = model.totals(template.items);
            const lines = template.items.map(item => `<li>${item.group ? `<strong>${escape(item.group)}:</strong> ` : ""}${item.quantity} × ${escape(item.name)}${item.weight === null ? " · vikt saknas" : ` · ${escape(weightText(item.weight))} kg/st`}${item.description ? `<br><small>${escape(item.description)}</small>` : ""}${item.components?.length ? `<br><small>Ingår: ${item.components.map(escape).join(", ")}</small>` : ""}</li>`).join("");
            return `<article class="material-template"><h3>${escape(template.title)}</h3><ul>${lines}</ul><p${missing ? ' class="material-warning"' : ""}>${missing ? "Känd delvikt" : "Totalvikt"}: ${escape(weightText(known))} kg${missing ? ` · vikt saknas för ${missing} ${missing === 1 ? "rad" : "rader"}` : ""}</p>${canWrite() ? `<div class="material-actions"><button type="button" class="btn-secondary" data-edit="${escape(template.id)}">Redigera</button><button type="button" class="btn-secondary" data-delete="${escape(template.id)}">Ta bort</button></div>` : ""}</article>`;
        }).join("");
        list.querySelectorAll("button").forEach(button => { button.disabled = busy || loading; });
    }

    function addRow(item = {}) {
        const row = document.createElement("fieldset");
        row.className = "material-row";
        row.innerHTML = `<legend>Materialrad</legend>
            <input type="hidden" name="id">
            <label>Grupp <input name="group" maxlength="120" placeholder="Till exempel Kök"></label>
            <label>Utrustning <input name="name" maxlength="120" required></label>
            <label>Beskrivning <textarea name="description" maxlength="1000"></textarea></label>
            <label>Delar som ingår i enheten (en per rad) <textarea name="components" maxlength="5000" placeholder="Stekhäll&#10;Brännare&#10;Ben"></textarea></label>
            <div class="material-row-numbers"><label>Antal <input name="quantity" inputmode="numeric" required></label>
            <label>Vikt per styck/paket (kg) <input name="weight" inputmode="decimal" placeholder="Okänd"></label></div>
            <button type="button" class="btn-secondary" data-remove-row>Ta bort rad</button>`;
        for (const key of ["group", "name", "description", "quantity", "weight"]) {
            row.querySelector(`[name="${key}"]`).value = item[key] ?? (key === "quantity" ? "1" : "");
        }
        row.querySelector('[name="id"]').value = item.id || crypto.randomUUID();
        row.querySelector('[name="components"]').value = Array.isArray(item.components) ? item.components.join("\n") : item.components || "";
        rows.append(row);
    }

    function closeEditor() {
        editor.hidden = true;
        editing = null;
        form.reset();
        rows.replaceChildren();
        formStatus.textContent = "";
    }

    function startEditor(template = null) {
        if (!canWrite() || busy || loading) return;
        if (!editor.hidden && !window.confirm("Kasta de osparade ändringarna?")) return;
        closeEditor();
        editing = template;
        editorTitle.textContent = template ? "Redigera mall" : "Ny mall";
        form.elements.title.value = template?.title || "";
        (template?.items || [{}]).forEach(addRow);
        editor.hidden = false;
        form.elements.title.focus();
        editor.scrollIntoView({ block: "start" });
    }

    async function load() {
        const key = identity;
        const token = ++revision;
        loading = Boolean(key);
        templates = [];
        render();
        if (!key) {
            status.textContent = "Logga in med kårtillhörighet för att se mallar. Mallarna är inte tillgängliga i lokalt läge.";
            return;
        }
        status.textContent = "Hämtar kårens mallar…";
        try {
            const { data, error } = await auth.getClient().from("materialmallar")
                .select("id, kar_id, title, items, version").eq("kar_id", auth.getState().karId).order("title");
            if (!sameContext(key, token)) return;
            if (error) throw error;
            templates = data.map(row => ({ ...row, ...model.normalize(row.title, row.items) }));
            status.textContent = "Mallarna delas inom kåren.";
        } catch (error) {
            if (!sameContext(key, token)) return;
            console.error("Kunde inte hämta materialmallar", error);
            status.textContent = `Kunde inte hämta materialmallar: ${error.message || "okänt fel"}. Kontrollera att databasskriptet har körts.`;
        }
        loading = false;
        render();
    }

    newButton.addEventListener("click", () => startEditor());
    document.getElementById("addMaterialRow").addEventListener("click", () => addRow());
    document.getElementById("cancelMaterialEdit").addEventListener("click", () => {
        if (window.confirm("Kasta de osparade ändringarna?")) closeEditor();
    });
    rows.addEventListener("click", event => {
        const button = event.target.closest("[data-remove-row]");
        if (button && window.confirm("Ta bort materialraden?")) button.closest("fieldset").remove();
    });
    list.addEventListener("click", async event => {
        const editButton = event.target.closest("[data-edit]");
        if (editButton) {
            startEditor(templates.find(template => template.id === editButton.dataset.edit));
            return;
        }
        const deleteButton = event.target.closest("[data-delete]");
        const template = templates.find(item => item.id === deleteButton?.dataset.delete);
        if (!template || !canWrite() || busy || loading || !window.confirm(`Ta bort mallen "${template.title}"?`)) return;
        const key = identity;
        const token = revision;
        busy = true;
        render();
        try {
            const { data, error } = await auth.getClient().from("materialmallar").delete()
                .eq("kar_id", auth.getState().karId).eq("id", template.id).eq("version", template.version).select("id");
            if (!sameContext(key, token)) return;
            if (error) throw error;
            if (!data.length) throw new Error("Mallen har ändrats eller tagits bort. Ladda om sidan innan du försöker igen.");
            templates = templates.filter(item => item.id !== template.id);
            if (editing?.id === template.id) closeEditor();
            status.textContent = "Mallen har tagits bort.";
        } catch (error) {
            if (sameContext(key, token)) status.textContent = `Kunde inte ta bort mallen: ${error.message || "okänt fel"}`;
        } finally {
            busy = false;
            render();
        }
    });
    form.addEventListener("submit", async event => {
        event.preventDefault();
        if (!canWrite() || busy || loading) return;
        let payload;
        try {
            payload = model.normalize(form.elements.title.value, [...rows.children].map(row => Object.fromEntries(
                ["id", "group", "name", "description", "quantity", "weight", "components"].map(key => [key, row.querySelector(`[name="${key}"]`).value])
            )));
        } catch (error) {
            formStatus.textContent = error.message;
            return;
        }
        const key = identity;
        const token = revision;
        const karId = auth.getState().karId;
        const client = auth.getClient();
        busy = true;
        form.querySelectorAll("input, textarea, button").forEach(control => { control.disabled = true; });
        render();
        formStatus.textContent = "Sparar…";
        try {
            const query = editing
                ? client.from("materialmallar").update(payload).eq("kar_id", karId).eq("id", editing.id).eq("version", editing.version)
                : client.from("materialmallar").insert({ ...payload, id: crypto.randomUUID(), kar_id: karId, created_by: auth.getUser().id });
            const { data, error } = await query.select("id, kar_id, title, items, version").maybeSingle();
            if (!sameContext(key, token)) return;
            if (error) throw error;
            if (!data) throw new Error("Mallen har ändrats eller tagits bort. Kopiera dina ändringar och ladda om sidan.");
            templates = [...templates.filter(item => item.id !== data.id), data].sort((a, b) => a.title.localeCompare(b.title, "sv"));
            closeEditor();
            status.textContent = "Mallen har sparats.";
        } catch (error) {
            if (sameContext(key, token)) formStatus.textContent = `Kunde inte spara mallen: ${error.message || "okänt fel"}`;
        } finally {
            busy = false;
            form.querySelectorAll("input, textarea, button").forEach(control => { control.disabled = false; });
            render();
        }
    });

    window.addEventListener("beforeunload", event => {
        if (!editor.hidden) {
            event.preventDefault();
            event.returnValue = "";
        }
    });

    auth.onChange(state => {
        if (state.loading) {
            newButton.disabled = true;
            return;
        }
        const next = currentIdentity();
        if (next !== identity) {
            if (!editor.hidden) {
                closeEditor();
                status.textContent = "Inloggningen ändrades. Osparade ändringar har stängts.";
            }
            identity = next;
            load();
        } else {
            if (!canWrite() && !editor.hidden) {
                closeEditor();
                status.textContent = "Skrivbehörigheten ändrades. Osparade ändringar har stängts.";
            }
            render();
        }
    });
    if (!currentIdentity()) status.textContent = "Logga in med kårtillhörighet för att se mallar. Mallarna är inte tillgängliga i lokalt läge.";
})();
