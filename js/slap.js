(function () {
    const auth = window.GTScoutAuth;
    const status = document.getElementById("slapStatus");
    const list = document.getElementById("slapList");
    const editor = document.getElementById("slapEditor");
    const editorTitle = document.getElementById("slapEditorTitle");
    const form = document.getElementById("slapForm");
    const formStatus = document.getElementById("slapFormStatus");
    const newButton = document.getElementById("newSlap");
    let trailers = [];
    let editing = null;
    let identity = "";
    let revision = 0;
    let busy = false;
    let loading = false;

    const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
    const currentIdentity = () => {
        const state = auth.getState();
        const user = auth.getUser();
        return state.signedIn && state.karId && user?.id ? `${state.karId}:${user.id}` : "";
    };
    const canWrite = () => Boolean(currentIdentity() && auth.isLeader() && auth.getClient());
    const sameContext = (key, token) => key === currentIdentity() && token === revision;

    function render() {
        newButton.disabled = !canWrite() || busy || loading;
        if (!trailers.length) {
            list.textContent = identity ? "Inga släp har hämtats." : "";
            return;
        }
        list.innerHTML = trailers.map(trailer => `<article class="material-template"><h3>${escape(trailer.name)}</h3><p>${trailer.payload_kg === null ? "Tillåten lastvikt saknas" : `Tillåten lastvikt: ${escape(new Intl.NumberFormat("sv-SE", { maximumFractionDigits: 3 }).format(trailer.payload_kg))} kg`}</p>${canWrite() ? `<div class="material-actions"><button type="button" class="btn-secondary" data-edit="${escape(trailer.id)}">Redigera</button><button type="button" class="btn-secondary" data-delete="${escape(trailer.id)}">Ta bort</button></div>` : ""}</article>`).join("");
        list.querySelectorAll("button").forEach(button => { button.disabled = busy || loading; });
    }

    function closeEditor() {
        editor.hidden = true;
        editing = null;
        form.reset();
        formStatus.textContent = "";
    }

    function startEditor(trailer = null) {
        if (!canWrite() || busy || loading) return;
        if (!editor.hidden && !window.confirm("Kasta de osparade ändringarna?")) return;
        closeEditor();
        editing = trailer;
        editorTitle.textContent = trailer ? "Redigera släp" : "Nytt släp";
        form.elements.name.value = trailer?.name || "";
        form.elements.payload.value = trailer?.payload_kg ?? "";
        editor.hidden = false;
        form.elements.name.focus();
        editor.scrollIntoView({ block: "start" });
    }

    async function load() {
        const key = identity;
        const token = ++revision;
        loading = Boolean(key);
        trailers = [];
        render();
        if (!key) {
            status.textContent = "Logga in med kårtillhörighet för att se släp. Registret är inte tillgängligt i lokalt läge.";
            return;
        }
        status.textContent = "Hämtar kårens släp…";
        try {
            const { data, error } = await auth.getClient().from("slap")
                .select("id, kar_id, name, payload_kg, version").eq("kar_id", auth.getState().karId).order("name");
            if (!sameContext(key, token)) return;
            if (error) throw error;
            trailers = data;
            status.textContent = "Registret delas inom kåren.";
        } catch (error) {
            if (!sameContext(key, token)) return;
            console.error("Kunde inte hämta släp", error);
            status.textContent = `Kunde inte hämta släp: ${error.message || "okänt fel"}. Kontrollera att databasskriptet har körts.`;
        }
        loading = false;
        render();
    }

    newButton.addEventListener("click", () => startEditor());
    document.getElementById("cancelSlapEdit").addEventListener("click", () => {
        if (window.confirm("Kasta de osparade ändringarna?")) closeEditor();
    });
    list.addEventListener("click", async event => {
        const editButton = event.target.closest("[data-edit]");
        if (editButton) {
            startEditor(trailers.find(trailer => trailer.id === editButton.dataset.edit));
            return;
        }
        const deleteButton = event.target.closest("[data-delete]");
        const trailer = trailers.find(item => item.id === deleteButton?.dataset.delete);
        if (!trailer || !canWrite() || busy || loading || !window.confirm(`Ta bort släpet "${trailer.name}"?`)) return;
        const key = identity;
        const token = revision;
        busy = true;
        render();
        try {
            const { data, error } = await auth.getClient().from("slap").delete()
                .eq("kar_id", auth.getState().karId).eq("id", trailer.id).eq("version", trailer.version).select("id");
            if (!sameContext(key, token)) return;
            if (error) throw error;
            if (!data.length) throw new Error("Släpet har ändrats eller tagits bort. Ladda om sidan innan du försöker igen.");
            trailers = trailers.filter(item => item.id !== trailer.id);
            if (editing?.id === trailer.id) closeEditor();
            status.textContent = "Släpet har tagits bort.";
        } catch (error) {
            if (sameContext(key, token)) status.textContent = `Kunde inte ta bort släpet: ${error.message || "okänt fel"}`;
        } finally {
            busy = false;
            render();
        }
    });
    form.addEventListener("submit", async event => {
        event.preventDefault();
        if (!canWrite() || busy || loading) return;
        const name = form.elements.name.value.trim();
        const weight = form.elements.payload.value.trim().replace(",", ".");
        const payloadKg = weight ? Number(weight) : null;
        if (!name || name.length > 120 || (weight && (!/^(?:\d+(?:\.\d{0,3})?|\.\d{1,3})$/.test(weight) || !Number.isFinite(payloadKg) || payloadKg > 10000))) {
            formStatus.textContent = "Ange ett namn och en lastvikt mellan 0 och 10000 kg med högst tre decimaler, eller lämna vikten tom.";
            return;
        }
        const key = identity;
        const token = revision;
        const karId = auth.getState().karId;
        const client = auth.getClient();
        const payload = { name, payload_kg: payloadKg };
        busy = true;
        form.querySelectorAll("input, button").forEach(control => { control.disabled = true; });
        render();
        formStatus.textContent = "Sparar…";
        try {
            const query = editing
                ? client.from("slap").update(payload).eq("kar_id", karId).eq("id", editing.id).eq("version", editing.version)
                : client.from("slap").insert({ ...payload, id: crypto.randomUUID(), kar_id: karId, created_by: auth.getUser().id });
            const { data, error } = await query.select("id, kar_id, name, payload_kg, version").maybeSingle();
            if (!sameContext(key, token)) return;
            if (error) throw error;
            if (!data) throw new Error("Släpet har ändrats eller tagits bort. Kopiera dina ändringar och ladda om sidan.");
            trailers = [...trailers.filter(item => item.id !== data.id), data].sort((a, b) => a.name.localeCompare(b.name, "sv"));
            closeEditor();
            status.textContent = "Släpet har sparats.";
        } catch (error) {
            if (sameContext(key, token)) formStatus.textContent = `Kunde inte spara släpet: ${error.message || "okänt fel"}`;
        } finally {
            busy = false;
            form.querySelectorAll("input, button").forEach(control => { control.disabled = false; });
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
            if (!editor.hidden) closeEditor();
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
    if (!currentIdentity()) status.textContent = "Logga in med kårtillhörighet för att se släp. Registret är inte tillgängligt i lokalt läge.";
})();
