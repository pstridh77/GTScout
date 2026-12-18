/**
 * Adminvy för att hantera kårer och användare.
 * Kräver inloggad admin – i övriga lägen är menyvalet dolt och sidan låst.
 */
(function () {
    const ROLE_OPTIONS = [
        { value: "gast", label: "Gäst" },
        { value: "ledare", label: "Ledare" },
        { value: "admin", label: "Admin" }
    ];

    let karer = [];
    let profiles = [];
    let pageInitialized = false;
    let karHasCoordinates = true;
    let coordinatesKarId = "";
    let coordinatesDialogTrigger = null;
    let planningTemplateNames = [];
    let karPlanningSettings = new Map();
    let planningSettingsError = "";
    let renderedUsersContext = "";
    let emailConfirmationStatus = new Map();
    let emailConfirmationStatusError = "";
    let dataRevision = 0;

    const auth = () => window.GTScoutAuth;
    const client = () => auth()?.getClient() || null;

    function escapeHtml(value) {
        return String(value ?? "").replace(/[&<>"']/g, char => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
        }[char]));
    }

    function setMessage(text, isError) {
        const el = document.getElementById("adminMessage");
        if (!el) return;
        el.textContent = text || "";
        el.classList.toggle("hidden", !text);
        el.classList.toggle("auth-message--error", Boolean(isError));
    }

    function initPage() {
        if (pageInitialized) return;
        pageInitialized = true;
        document.getElementById("adminAddKarBtn").addEventListener("click", addKar);
        document.getElementById("adminKarList").addEventListener("click", onKarListClick);
        document.getElementById("adminKarList").addEventListener("input", onKarListChange);
        document.getElementById("adminKarList").addEventListener("change", onKarListChange);
        document.getElementById("adminUserList").addEventListener("click", onUserListClick);
        document.getElementById("adminUserList").addEventListener("change", onUserListChange);
        document.getElementById("openAdminLoginBtn")?.addEventListener("click", () => auth()?.openLogin?.());
        document.getElementById("closeAdminCoordinatesModal").addEventListener("click", closeCoordinatesDialog);
        document.getElementById("cancelAdminCoordinatesBtn").addEventListener("click", closeCoordinatesDialog);
        document.getElementById("adminCoordinatesModal").addEventListener("click", event => {
            if (event.target === event.currentTarget) closeCoordinatesDialog();
        });
        document.getElementById("adminCoordinatesForm").addEventListener("submit", event => {
            event.preventDefault();
            saveCoordinates();
        });
        document.getElementById("adminCoordinates").addEventListener("input", updateAdminCoordinatesMapLink);
        document.addEventListener("keydown", event => {
            if (event.key === "Escape" && !document.getElementById("adminCoordinatesModal").classList.contains("hidden")) {
                event.preventDefault();
                closeCoordinatesDialog();
            }
        });
    }

    /* ── Data ────────────────────────────────────────────────────────────── */

    async function loadData(isCurrent) {
        const db = client();
        if (!db) throw new Error("Databaskoppling saknas.");

        const [karResult, profileResult, settingResult, templateResult, emailResult] = await Promise.all([
            selectKarer(db),
            db.from("profiles").select("id, email, full_name, role, scout_read, scout_write, kar_id, requested_kar_id").order("email"),
            db.from("kar").select("id, default_planning_template"),
            loadPlanningTemplateNames(),
            db.rpc("admin_email_confirmation_status")
        ]);

        if (karResult.error) throw karResult.error;
        if (profileResult.error) throw profileResult.error;
        if (!isCurrent()) return false;

        karer = karResult.data || [];
        profiles = profileResult.data || [];
        emailConfirmationStatus = new Map((emailResult.data || []).map(row => [row.user_id, row]));
        emailConfirmationStatusError = emailResult.error
            ? "E-postens verifieringsstatus kunde inte hämtas. Kontrollera anslutningen och kör den uppdaterade db/schema.sql."
            : "";
        planningTemplateNames = templateResult.names;
        karPlanningSettings = new Map((settingResult.data || []).map(row => [row.id, row.default_planning_template]));
        planningSettingsError = settingResult.error
            ? "Kunde inte hämta kårernas standardplaneringar. Kontrollera anslutningen och kör den uppdaterade db/schema.sql."
            : templateResult.error;
        return true;
    }

    async function loadPlanningTemplateNames() {
        try {
            const response = await fetch("data/default-planeringar.json");
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const data = await response.json();
            const names = Array.isArray(data)
                ? data.filter(item => item && typeof item.name === "string" && item.name.trim() && Array.isArray(item.plannings)).map(item => item.name)
                : [];
            if (!names.length) throw new Error("Inga giltiga standardplaneringar hittades.");
            return { names, error: "" };
        } catch (error) {
            console.error("Kunde inte hämta standardplaneringar", error);
            return { names: [], error: "Kunde inte hämta standardplaneringarna. Försök igen senare." };
        }
    }

    async function selectKarer(db) {
        let result = await db.from("kar").select("id, namn, ort, latitude, longitude").order("namn");
        if (result.error) {
            // Äldre databas utan koordinatkolumner – kör db/schema.sql för att slå på hemmaplats.
            karHasCoordinates = false;
            result = await db.from("kar").select("id, namn, ort").order("namn");
        } else {
            karHasCoordinates = true;
        }
        return result;
    }

    async function addKar() {
        const namnInput = document.getElementById("adminNewKarNamn");
        const ortInput = document.getElementById("adminNewKarOrt");
        const namn = namnInput.value.trim();
        if (!namn) {
            setMessage("Ange ett namn på kåren.", true);
            return;
        }
        const { error } = await client().from("kar").insert({ namn, ort: ortInput.value.trim() || null });
        if (error) {
            setMessage(error.message, true);
            return;
        }
        namnInput.value = "";
        ortInput.value = "";
        await refresh("Kåren lades till.");
    }

    async function saveKar(id) {
        const row = document.querySelector(`[data-kar-row="${id}"]`);
        if (!row) return;
        const namn = row.querySelector("[data-field='namn']").value.trim();
        if (!namn) {
            setMessage("Kårens namn får inte vara tomt.", true);
            return;
        }
        const ort = row.querySelector("[data-field='ort']").value.trim();
        const { error } = await client().from("kar").update({ namn, ort: ort || null }).eq("id", id);
        if (error) {
            setMessage(error.message, true);
            return;
        }
        await refresh("Kåren sparades.");
    }

    async function saveKarPlanningTemplate(id) {
        const row = document.querySelector(`[data-kar-row="${id}"]`);
        const select = row?.querySelector("[data-field='default-planning-template']");
        const selected = select?.value;
        if (planningSettingsError || !select || (selected && !planningTemplateNames.includes(selected))) {
            setMessage("Välj en tillgänglig standardplanering.", true);
            return;
        }
        const db = client();
        const userId = auth()?.getUser()?.id;
        const karId = auth()?.getState()?.karId || null;
        const guard = () => client() === db && auth()?.getUser()?.id === userId
            && auth()?.isAdmin?.() && (auth()?.getState()?.karId || null) === karId
            && (!karId || karId === id);
        if (!db || !userId || !guard()) {
            setMessage("Kårens standardplanering kan inte sparas med den aktuella inloggningen.", true);
            return;
        }
        const button = row.querySelector("[data-action='save-planning-template']");
        button.disabled = true;
        try {
            await window.GTScoutSyncRetry.withRetry(async () => {
                if (!guard()) throw new Error("Inloggningen eller kåren har ändrats.");
                const { data, error } = await db.from("kar")
                    .update({ default_planning_template: selected || null }).eq("id", id).select("id").maybeSingle();
                if (error) throw error;
                if (!data) throw new Error("Kåren kunde inte uppdateras.");
            }, guard);
            if (guard()) await refresh("Kårens standardplanering sparades.");
        } catch (error) {
            if (guard()) {
                button.disabled = false;
                setMessage(error.message || "Kårens standardplanering kunde inte sparas.", true);
            } else {
                console.warn("Sparning av standardplanering avbröts efter ändrad inloggning eller kår.", error);
            }
        }
    }

    function openCoordinatesDialog(id, trigger) {
        const kar = karer.find(item => item.id === id);
        if (!kar) return;
        coordinatesKarId = id;
        coordinatesDialogTrigger = trigger;
        const nameEl = document.getElementById("adminCoordinatesDialogName");
        if (nameEl) nameEl.textContent = `Koordinater för ${kar.namn}`;
        const input = document.getElementById("adminCoordinates");
        if (input) input.value = kar.latitude !== null && kar.latitude !== undefined && kar.longitude !== null && kar.longitude !== undefined
            ? `${kar.latitude}, ${kar.longitude}`
            : "";
        const status = document.getElementById("adminCoordinatesDialogStatus");
        if (status) status.textContent = "";
        updateAdminCoordinatesMapLink();
        const modal = document.getElementById("adminCoordinatesModal");
        if (modal) {
            modal.classList.remove("hidden");
            input?.focus();
        }
    }

    function updateAdminCoordinatesMapLink() {
        const input = document.getElementById("adminCoordinates");
        const link = document.getElementById("adminCoordinatesMapLink");
        const coordinates = window.GTScoutSunTimes?.parseCoordinates(input.value);
        if (coordinates) {
            link.querySelector("a").href = `https://www.google.com/maps?q=${coordinates.lat},${coordinates.lon}`;
            link.classList.remove("hidden");
        } else {
            link.classList.add("hidden");
        }
    }

    function closeCoordinatesDialog() {
        const trigger = coordinatesDialogTrigger;
        document.getElementById("adminCoordinatesModal").classList.add("hidden");
        coordinatesKarId = "";
        coordinatesDialogTrigger = null;
        trigger?.focus();
    }

    async function saveCoordinates() {
        const input = document.getElementById("adminCoordinates");
        const status = document.getElementById("adminCoordinatesDialogStatus");
        const coordinates = window.GTScoutSunTimes?.parseCoordinates(input.value) || null;
        if (input.value.trim() && !coordinates) {
            status.textContent = "Koordinaterna har fel format. Ange till exempel 56.6994, 12.7439.";
            return;
        }
        const { error } = await client().from("kar").update({
            latitude: coordinates?.lat ?? null,
            longitude: coordinates?.lon ?? null
        }).eq("id", coordinatesKarId);
        if (error) {
            status.textContent = error.message;
            return;
        }
        closeCoordinatesDialog();
        await refresh("Koordinaterna sparades.");
    }

    async function deleteKar(id) {
        const kar = karer.find(item => item.id === id);
        if (!window.confirm(`Ta bort kåren "${kar?.namn || ""}"? Användare i kåren blir utan kårtillhörighet.`)) return;
        const { error } = await client().from("kar").delete().eq("id", id);
        if (error) {
            setMessage(error.message, true);
            return;
        }
        await refresh("Kåren togs bort.");
    }

    async function saveProfile(id) {
        const row = document.querySelector(`[data-profile-row="${id}"]`);
        if (!row) return;
        const role = row.querySelector("[data-field='role']").value;
        const karValue = row.querySelector("[data-field='kar']").value;
        const canHaveScoutPermissions = role !== "gast";
        const scoutAccess = canHaveScoutPermissions && row.querySelector("[data-field='scout-access']").checked;
        const scoutRead = scoutAccess;
        const scoutWrite = scoutAccess;

        if (id === auth().getUser()?.id && role !== "admin") {
            setMessage("Du kan inte ta bort din egen adminroll.", true);
            return;
        }

        if (role === "admin" && !karValue && !isSystemAdmin()) {
            setMessage("Du kan inte göra en användare till systemadmin (admin utan kår).", true);
            return;
        }

        const { error } = await client()
            .from("profiles")
            .update({ role, scout_read: scoutRead, scout_write: scoutWrite, kar_id: karValue || null, requested_kar_id: null })
            .eq("id", id);
        if (error) {
            setMessage(error.message, true);
            return;
        }
        await refresh("Användaren sparades.");
    }

    async function deleteProfile(id) {
        const profile = profiles.find(item => item.id === id);
        if (!profile || id === auth().getUser()?.id) {
            setMessage("Du kan inte ta bort ditt eget konto.", true);
            return;
        }
        if (!window.confirm(`Ta bort användaren ${profile.email}? Kontot kan inte ångras.`)) return;

        const { error } = await client().rpc("delete_user_by_admin", { target_user_id: id });
        if (error) {
            setMessage(error.message, true);
            return;
        }
        await refresh("Användaren togs bort.");
    }

    async function confirmUserEmail(id, button) {
        const profile = profiles.find(item => item.id === id);
        const status = emailConfirmationStatus.get(id);
        const currentAuth = auth();
        const db = client();
        const state = currentAuth?.getState?.();
        const userId = currentAuth?.getUser?.()?.id;
        const karId = state?.karId || null;
        const allowed = currentAuth?.isAdmin?.() && profile && (
            !karId || profile.kar_id === karId
            || (!profile.kar_id && profile.role !== "admin" && profile.requested_kar_id === karId)
        );
        if (!db || !userId || !allowed || status?.email_confirmed !== false || !status.auth_email) {
            setMessage("E-postadressen kan inte bekräftas med den aktuella inloggningen eller statusen.", true);
            return;
        }
        if (!window.confirm(`Bekräfta e-postadressen ${status.auth_email}?\n\nDetta kringgår e-postverifieringen och kontrollerar inte vem som äger adressen. Kontot kan sedan logga in utan att öppna verifieringsmejlet. Fortsätt bara om du litar på användaren.`)) return;
        const guard = () => client() === db && auth()?.getUser()?.id === userId
            && auth()?.isAdmin?.() && (auth()?.getState()?.karId || null) === karId;
        button.disabled = true;
        try {
            await window.GTScoutSyncRetry.withRetry(async () => {
                if (!guard()) throw new Error("Inloggningen eller kåren har ändrats.");
                const { data, error } = await db.functions.invoke("confirm-user-email", {
                    body: { userId: id, email: status.auth_email }
                });
                if (error) {
                    let message = error.message || "E-postadressen kunde inte bekräftas.";
                    if (error.context?.headers?.get("content-type")?.includes("application/json")) {
                        try {
                            const details = await error.context.json();
                            if (typeof details?.error === "string") message = details.error;
                        } catch (parseError) {
                            console.error("Kunde inte läsa felet från e-postbekräftelsen", parseError);
                        }
                    }
                    throw new Error(message);
                }
                if (data?.confirmed !== true) throw new Error("Servern bekräftade inte att e-postadressen uppdaterades.");
            }, guard);
            if (!guard()) return;
            status.email_confirmed = true;
            const label = button.closest("[data-profile-row]")?.querySelector("[data-email-confirmation-status]");
            if (label) label.textContent = "E-post bekräftad";
            button.remove();
            setMessage("E-postadressen är bekräftad.", false);
        } catch (error) {
            if (guard()) {
                button.disabled = false;
                setMessage(error.message || "E-postadressen kunde inte bekräftas.", true);
            } else {
                console.warn("E-postbekräftelsen avbröts efter ändrad inloggning eller kår.", error);
            }
        }
    }

    /* ── Rendering ───────────────────────────────────────────────────────── */

    // Admin utan egen kår är systemadmin och hanterar alla kårer.
    function isSystemAdmin() {
        return !auth().getState().karId;
    }

    function renderKarer() {
        const list = document.getElementById("adminKarList");
        const canManageAll = isSystemAdmin();
        document.getElementById("adminAddKarRow").classList.toggle("hidden", !canManageAll);
        if (!karer.length) {
            list.innerHTML = `<p class="admin-empty">Inga kårer upplagda ännu.</p>`;
            return;
        }
        const ownKarId = auth().getState().karId;
        list.innerHTML = karer
            .filter(kar => canManageAll || kar.id === ownKarId)
            .map(kar => {
                const selectedTemplate = karPlanningSettings.get(kar.id) || "";
                const unknownTemplate = selectedTemplate && !planningTemplateNames.includes(selectedTemplate);
                const settingError = planningSettingsError || (!karPlanningSettings.has(kar.id) ? "Kårens standardplanering kunde inte hämtas." : "");
                return `
            <div class="admin-row" data-kar-row="${escapeHtml(kar.id)}">
                <input type="text" data-field="namn" value="${escapeHtml(kar.namn)}" aria-label="Kårens namn">
                <input type="text" data-field="ort" value="${escapeHtml(kar.ort || "")}" placeholder="Ort" aria-label="Ort">
                <span class="admin-row-actions">
                    ${karHasCoordinates ? `<button class="btn-secondary" type="button" data-action="edit-coordinates" data-id="${escapeHtml(kar.id)}" title="Koordinater för soluppgång och solnedgång">Koordinater…</button>` : ""}
                    <button class="btn-secondary" type="button" data-action="save-kar" data-id="${escapeHtml(kar.id)}" disabled>Spara</button>
                    ${canManageAll ? `<button class="arrangement-delete-icon" type="button" data-action="delete-kar" data-id="${escapeHtml(kar.id)}" aria-label="Ta bort ${escapeHtml(kar.namn)}" title="Ta bort kår"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M9 3h6l1 2h5v2H3V5h5l1-2Zm-3 6h12l-1 12H7L6 9Zm3 2v7h2v-7H9Zm4 0v7h2v-7h-2Z"/></svg></button>` : ""}
                </span>
                <div class="admin-kar-planning">
                    ${settingError ? `<span class="auth-message--error">${escapeHtml(settingError)}</span>` : `
                    <label>Standardplanering
                        <select data-field="default-planning-template" aria-label="Standardplanering för ${escapeHtml(kar.namn)}">
                            <option value="" ${!selectedTemplate ? "selected" : ""}>Första tillgängliga (${escapeHtml(planningTemplateNames[0])})</option>
                            ${unknownTemplate ? `<option value="${escapeHtml(selectedTemplate)}" selected disabled>Saknas: ${escapeHtml(selectedTemplate)}</option>` : ""}
                            ${planningTemplateNames.map(name => `<option value="${escapeHtml(name)}" ${selectedTemplate === name ? "selected" : ""}>${escapeHtml(name)}</option>`).join("")}
                        </select>
                    </label>
                    <button class="btn-secondary" type="button" data-action="save-planning-template" data-id="${escapeHtml(kar.id)}" disabled>Spara standardplanering</button>`}
                </div>
            </div>
        `; }).join("");
    }

    function karName(id) {
        return karer.find(kar => kar.id === id)?.namn || "okänd kår";
    }

    function renderUsers() {
        const list = document.getElementById("adminUserList");
        const ownKarId = auth().getState().karId;
        const ownUserId = auth().getUser()?.id;
        const context = JSON.stringify([ownUserId || null, ownKarId || null]);
        const openRoles = new Set(context === renderedUsersContext
            ? [...list.querySelectorAll("details[data-user-role]")].filter(group => group.open).map(group => group.dataset.userRole)
            : []);
        renderedUsersContext = context;
        if (!profiles.length) {
            list.innerHTML = `<p class="admin-empty">Inga användare synliga för din kår.</p>`;
            return;
        }
        const viewerIsSystemAdmin = isSystemAdmin();
        const karOptions = viewerIsSystemAdmin ? karer : karer.filter(kar => kar.id === ownKarId);

        const renderUser = profile => {
            const isProfileSystemAdmin = profile.role === "admin" && !profile.kar_id;
            const isOwnProfile = profile.id === ownUserId;
            // Systemadmins syns för kårens admin men får bara ses, inte redigeras.
            const readOnly = isProfileSystemAdmin && !viewerIsSystemAdmin;
            const emailStatus = emailConfirmationStatus.get(profile.id);
            const unconfirmed = emailStatus?.email_confirmed === false;
            const canConfirmEmail = !readOnly
                && (viewerIsSystemAdmin || profile.kar_id === ownKarId
                    || (!profile.kar_id && profile.role !== "admin" && profile.requested_kar_id === ownKarId));
            const nameSpan = `
                <span class="admin-user-name">
                    ${escapeHtml(profile.email)}
                    ${profile.full_name ? `<small>${escapeHtml(profile.full_name)}</small>` : ""}
                    ${!profile.kar_id && profile.requested_kar_id
                        ? `<small class="admin-user-request">Ansöker om ${escapeHtml(karName(profile.requested_kar_id))}</small>`
                        : ""}
                    ${isProfileSystemAdmin ? `<small class="admin-user-request">Systemadmin</small>` : ""}
                    ${unconfirmed ? `<small class="admin-user-request" data-email-confirmation-status>E-post inte verifierad${emailStatus.auth_email && emailStatus.auth_email !== profile.email ? `: ${escapeHtml(emailStatus.auth_email)}` : ""}</small>` : ""}
                    ${unconfirmed && !emailStatus.auth_email ? `<small class="admin-user-request">Kontot saknar e-postadress för inloggning.</small>` : ""}
                    ${unconfirmed && emailStatus.auth_email && !canConfirmEmail ? `<small class="admin-user-request">${isProfileSystemAdmin ? "Endast systemadministratörer kan bekräfta kontot." : (!profile.kar_id ? "Tilldela först användaren till din kår, eller kontakta en systemadministratör." : "Endast användarens kåradministratör eller en systemadministratör kan bekräfta kontot.")}</small>` : ""}
                    ${!emailConfirmationStatusError && !emailStatus ? `<small class="admin-user-request">E-poststatus kunde inte hämtas.</small>` : ""}
                </span>`;

            if (readOnly) {
                return `
            <div class="admin-row admin-row--user" data-profile-row="${escapeHtml(profile.id)}">
                ${nameSpan}
                <span>Admin</span>
                <span>Ingen kår</span>
            </div>
        `;
            }

            return `
            <div class="admin-row admin-row--user" data-profile-row="${escapeHtml(profile.id)}">
                ${nameSpan}
                <select data-field="role" aria-label="Roll">
                    ${ROLE_OPTIONS.map(option => `
                        <option value="${option.value}" ${profile.role === option.value ? "selected" : ""} ${isOwnProfile && option.value !== "admin" ? "disabled" : ""}>${option.label}</option>
                    `).join("")}
                </select>
                <select data-field="kar" aria-label="Kår">
                    ${viewerIsSystemAdmin
                        ? `<option value="" ${!profile.kar_id ? "selected" : ""}>Ingen kår</option>`
                        : (!profile.kar_id ? `<option value="" selected disabled>Ej tilldelad – välj kår</option>` : "")}
                    ${karOptions.map(kar => `
                        <option value="${escapeHtml(kar.id)}" ${profile.kar_id === kar.id ? "selected" : ""}>${escapeHtml(kar.namn)}</option>
                    `).join("")}
                </select>
                <span class="admin-permissions" aria-label="Behörighet till scoutregister">
                    <label class="admin-permission"><input type="checkbox" data-field="scout-access" title="Ger läs- och skrivåtkomst till scoutregistret" ${profile.scout_read || profile.scout_write || profile.role === "admin" ? "checked" : ""} ${profile.role === "gast" ? "disabled" : ""}> Scouter</label>
                </span>
                <span class="admin-row-actions">
                    ${unconfirmed && emailStatus.auth_email && canConfirmEmail ? `<button class="btn-secondary" type="button" data-action="confirm-email" data-id="${escapeHtml(profile.id)}">Bekräfta e-post</button>` : ""}
                    <button class="btn-secondary" type="button" data-action="save-profile" data-id="${escapeHtml(profile.id)}" disabled>Spara</button>
                    ${viewerIsSystemAdmin || profile.kar_id === ownKarId
                        ? `<button class="arrangement-delete-icon" type="button" data-action="delete-profile" data-id="${escapeHtml(profile.id)}" aria-label="Ta bort ${escapeHtml(profile.email)}" title="Ta bort användare"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M9 3h6l1 2h5v2H3V5h5l1-2Zm-3 6h12l-1 12H7L6 9Zm3 2v7h2v-7H9Zm4 0v7h2v-7h-2Z"/></svg></button>`
                        : ""}
                </span>
            </div>
        `;
        };
        const pending = profiles.filter(profile => !profile.kar_id && profile.role !== "admin");
        const assigned = profiles.filter(profile => profile.kar_id || profile.role === "admin");
        const roleGroups = [
            { value: "gast", label: "Gäster" },
            { value: "ledare", label: "Ledare" },
            { value: "admin", label: "Administratörer" },
            { value: "other", label: "Övriga" }
        ];
        list.innerHTML = (emailConfirmationStatusError ? `<p class="auth-message--error" role="alert">${escapeHtml(emailConfirmationStatusError)}</p>` : "") + (pending.length ? `
            <section class="admin-user-pending" aria-labelledby="adminPendingUsersTitle">
                <h4 id="adminPendingUsersTitle">Väntar på tilldelning (${pending.length})</h4>
                <div class="admin-list">${pending.map(renderUser).join("")}</div>
            </section>` : "") + roleGroups.map(group => {
            const users = assigned.filter(profile => group.value === "other"
                ? !ROLE_OPTIONS.some(role => role.value === profile.role)
                : profile.role === group.value);
            if (!users.length) return "";
            return `<details class="admin-user-group" data-user-role="${group.value}"${openRoles.has(group.value) ? " open" : ""}>
                <summary>${group.label} (${users.length})</summary>
                <div class="admin-list">${users.map(renderUser).join("")}</div>
            </details>`;
        }).join("");
    }

    function onKarListClick(event) {
        const button = event.target.closest("button[data-action]");
        if (!button) return;
        if (button.dataset.action === "save-kar") saveKar(button.dataset.id);
        if (button.dataset.action === "delete-kar") deleteKar(button.dataset.id);
        if (button.dataset.action === "edit-coordinates") openCoordinatesDialog(button.dataset.id, button);
        if (button.dataset.action === "save-planning-template") saveKarPlanningTemplate(button.dataset.id);
    }

    function onKarListChange(event) {
        const row = event.target.closest("[data-kar-row]");
        if (!row) return;
        const action = event.target.dataset.field === "default-planning-template" ? "save-planning-template" : "save-kar";
        const saveBtn = row.querySelector(`[data-action='${action}']`);
        if (saveBtn) saveBtn.disabled = false;
    }

    function onUserListClick(event) {
        const button = event.target.closest("button[data-action]");
        if (!button) return;
        if (button.dataset.action === "save-profile") saveProfile(button.dataset.id);
        if (button.dataset.action === "delete-profile") deleteProfile(button.dataset.id);
        if (button.dataset.action === "confirm-email") confirmUserEmail(button.dataset.id, button);
    }

    function onUserListChange(event) {
        const row = event.target.closest("[data-profile-row]");
        if (!row) return;
        const scoutAccess = row.querySelector("[data-field='scout-access']");
        if (event.target.dataset.field === "role") {
            const isGuest = event.target.value === "gast";
            scoutAccess.disabled = isGuest;
            if (isGuest) scoutAccess.checked = false;
        }
        const saveBtn = row.querySelector("[data-action='save-profile']");
        if (saveBtn) saveBtn.disabled = false;
    }

    async function refresh(message) {
        const revision = ++dataRevision;
        const db = client();
        const userId = auth()?.getUser()?.id;
        const karId = auth()?.getState()?.karId || null;
        const isCurrent = () => revision === dataRevision && client() === db
            && auth()?.isAdmin?.() && auth()?.getUser()?.id === userId
            && (auth()?.getState()?.karId || null) === karId;
        try {
            if (!await loadData(isCurrent) || !isCurrent()) return;
            renderKarer();
            renderUsers();
            setMessage(message || "", false);
        } catch (error) {
            if (isCurrent()) setMessage(error.message || "Kunde inte hämta data.", true);
            else console.warn("Hämtning av administrationsdata avbröts efter ändrad inloggning eller kår.", error);
        }
    }

    /* ── Sidvakt ─────────────────────────────────────────────────────────── */

    async function syncVisibility(state) {
        const content = document.getElementById("adminContent");
        const denied = document.getElementById("adminAccessDenied");
        if (!content || !denied) return;

        const isAdmin = state.role === "admin";
        content.classList.toggle("hidden", state.loading || !isAdmin);
        denied.classList.toggle("hidden", state.loading || isAdmin);
        if (state.loading || !isAdmin) {
            dataRevision++;
            return;
        }

        setMessage("Hämtar data...", false);
        await refresh("");
    }

    function init() {
        if (document.getElementById("adminContent")) initPage();
        if (!auth()) return;
        auth().onChange(syncVisibility);
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})();
