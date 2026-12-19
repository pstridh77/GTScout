/**
 * Användarhantering mot Supabase.
 *
 * Modulen är helt frivillig: saknas konfiguration, eller går Supabase inte att nå,
 * körs applikationen vidare i offline-läge mot localStorage med rollen "Gäst".
 */
(function () {
    const SUPABASE_CDN = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js";
    const DISPLAY_STORAGE_KEY = "gtscout_auth_display";

    const ROLES = { GUEST: "gast", LEADER: "ledare", ADMIN: "admin" };
    const ROLE_LABELS = { gast: "Gäst", ledare: "Ledare", admin: "Admin" };

    let client = null;
    let session = null;
    let profile = null;
    let karName = "";
    let karLatitude = null;
    let karLongitude = null;
    let mode = "login";
    let authRevision = 0;
    let initializing = isConfigured();
    const listeners = new Set();

    function config() {
        const raw = window.GTSCOUT_SUPABASE_CONFIG || {};
        return {
            url: (raw.url || "").trim(),
            anonKey: (raw.anonKey || "").trim(),
            environmentName: (raw.environmentName || "Databas").trim()
        };
    }

    function isConfigured() {
        const { url, anonKey } = config();
        return Boolean(url && anonKey);
    }

    function getRole() {
        return profile?.role || ROLES.GUEST;
    }

    function state() {
        const role = getRole();
        const karId = profile?.kar_id || null;
        return {
            loading: initializing,
            online: Boolean(client),
            signedIn: Boolean(session?.user),
            email: session?.user?.email || "",
            role,
            roleLabel: role === ROLES.GUEST && karId
                ? "Gäst (endast läsning)"
                : ROLE_LABELS[role] || ROLE_LABELS.gast,
            karId,
            karName,
            karLatitude,
            karLongitude,
            profile
        };
    }

    function readDisplay() {
        try {
            const display = JSON.parse(sessionStorage.getItem(DISPLAY_STORAGE_KEY));
            if (display?.url !== config().url
                || typeof display.email !== "string"
                || typeof display.roleLabel !== "string"
                || typeof display.karName !== "string") return null;
            return display;
        } catch {
            return null;
        }
    }

    function saveDisplay(current) {
        try {
            if (current.online && current.signedIn) {
                sessionStorage.setItem(DISPLAY_STORAGE_KEY, JSON.stringify({
                    url: config().url,
                    email: current.email,
                    roleLabel: current.roleLabel,
                    karName: current.karName
                }));
            } else {
                sessionStorage.removeItem(DISPLAY_STORAGE_KEY);
            }
        } catch {
        }
    }

    function renderIdentity(status, display) {
        status.textContent = display ? `${display.roleLabel}: ${display.email}` : "";
        if (display?.karName) {
            status.appendChild(document.createTextNode(" · "));
            const name = document.createElement("span");
            name.className = "auth-kar-name";
            name.textContent = display.karName;
            status.appendChild(name);
        }
    }

    function notify() {
        const current = state();
        listeners.forEach(listener => {
            try {
                listener(current);
            } catch (error) {
                console.error("Auth-lyssnare kastade fel", error);
            }
        });
    }

    function loadScript(src) {
        return new Promise((resolve, reject) => {
            const script = document.createElement("script");
            script.src = src;
            script.async = true;
            script.onload = resolve;
            script.onerror = () => reject(new Error("Kunde inte ladda " + src));
            document.head.appendChild(script);
        });
    }

    async function loadProfile(revision = authRevision) {
        if (!client || !session?.user) return;

        const { data, error } = await client
            .from("profiles")
            .select("id, email, full_name, role, scout_read, scout_write, kar_id")
            .eq("id", session.user.id)
            .maybeSingle();

        if (error) {
            console.error("Kunde inte hämta profil", error);
            return;
        }
        const nextProfile = data || null;
        let nextKarName = "";
        let nextKarLatitude = null;
        let nextKarLongitude = null;

        if (nextProfile?.kar_id) {
            let { data: kar, error: karError } = await client
                .from("kar")
                .select("namn, latitude, longitude")
            .eq("id", nextProfile.kar_id)
                .maybeSingle();
            if (karError) {
                // Äldre databas utan koordinatkolumner – hämta bara namnet.
                ({ data: kar, error: karError } = await client
                    .from("kar")
                    .select("namn")
                .eq("id", nextProfile.kar_id)
                    .maybeSingle());
            }
            if (karError) {
                console.error("Kunde inte hämta kår", karError);
            } else {
                nextKarName = kar?.namn || "";
                nextKarLatitude = typeof kar?.latitude === "number" ? kar.latitude : null;
                nextKarLongitude = typeof kar?.longitude === "number" ? kar.longitude : null;
            }
        }
        if (revision !== authRevision) return;
        profile = nextProfile;
        karName = nextKarName;
        karLatitude = nextKarLatitude;
        karLongitude = nextKarLongitude;
    }

    function clearLocalDialogChoices() {
        try {
            sessionStorage.removeItem("gtscout_local_changes_kept");
        } catch (error) {
            console.error("Kunde inte rensa dialogval vid utloggning", error);
        }
    }

    function clearLocalKarData() {
        try {
            localStorage.removeItem("gtscout_planering");
            localStorage.removeItem("gtscout_badge_notes");
            localStorage.removeItem("gtscout_badge_notes_unsynced");
            localStorage.removeItem("gtscout_planering_unsynced");
            localStorage.removeItem("gtscout_scouts_unsynced");
            localStorage.removeItem("gtscout_custom_activities");
            localStorage.removeItem("gtscout_custom_badge_activities");
            localStorage.removeItem("gtscout_arrangemang");
            localStorage.removeItem("gtscout_scouts");
        } catch (e) {
            console.error("Kunde inte rensa lokal kårdata vid utloggning", e);
        }
        clearLocalDialogChoices();
    }

    async function signIn(email, password) {
        if (!client) throw new Error("Databaskoppling saknas.");
        const { error } = await client.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
    }

    function getLogoutWarnings() {
        const warnings = [];
        const read = key => JSON.parse(localStorage.getItem(key) || "null");
        for (const [key, label, isLocal, pendingKey] of [
            ["gtscout_planering", "Planeringar", item => item.local_only, "gtscout_planering_unsynced"],
            ["gtscout_custom_activities", "Aktiviteter", item => !item.kar_id && String(item.id || "").startsWith("egen-")],
            ["gtscout_arrangemang", "Arrangemang", item => item.local_only],
            ["gtscout_scouts", "Scouter och märkesstatus", item => !item.kar_id, "gtscout_scouts_unsynced"]
        ]) {
            try {
                const value = read(key);
                if (value !== null && !Array.isArray(value)) throw new Error(`Ogiltigt format för ${key}.`);
                const count = (value || []).filter(item => item && isLocal(item)).length;
                if (count) warnings.push(`${label}: ${count} lokala poster`);
                else if (pendingKey && localStorage.getItem(pendingKey)) warnings.push(`${label}: osynkade ändringar`);
            } catch (error) {
                console.error("Kunde inte kontrollera lokal data före utloggning", error);
                warnings.push(`${label}: synkstatus kunde inte kontrolleras`);
            }
        }
        try {
            const notes = read("gtscout_badge_notes");
            if (notes !== null && (typeof notes !== "object" || Array.isArray(notes))) throw new Error("Ogiltigt format för märkesanteckningar.");
            const unsynced = read("gtscout_badge_notes_unsynced");
            if (unsynced !== null && !Array.isArray(unsynced)) throw new Error("Ogiltigt format för anteckningarnas synkstatus.");
            if (unsynced?.length) warnings.push(`Märkesanteckningar: ${unsynced.length} osynkade ändringar`);
            else if (unsynced === null && Object.keys(notes || {}).length) warnings.push("Märkesanteckningar: synkstatus är okänd");
        } catch (error) {
            console.error("Kunde inte kontrollera märkesanteckningar före utloggning", error);
            warnings.push("Märkesanteckningar: synkstatus kunde inte kontrolleras");
        }
        return warnings;
    }

    async function getBadgeLinkLogoutWarnings() {
        try {
            const links = JSON.parse(localStorage.getItem("gtscout_custom_badge_activities") || "null");
            if (links === null) return [];
            if (typeof links !== "object" || Array.isArray(links)
                || Object.values(links).some(ids => !Array.isArray(ids) || ids.some(id => typeof id !== "string"))) {
                throw new Error("Ogiltigt format för aktivitetskopplingar.");
            }
            const pairs = Object.entries(links).flatMap(([badgeId, ids]) =>
                [...new Set(ids)].map(activityId => JSON.stringify([badgeId, activityId])));
            if (!pairs.length) return [];
            if (!client) throw new Error("Databaskoppling saknas.");
            const { data, error } = await client.from("badge_activities").select("badge_id, activity_id");
            if (error) throw error;
            if (!Array.isArray(data)) throw new Error("Ogiltigt databassvar för aktivitetskopplingar.");
            const saved = new Set(data.map(link => JSON.stringify([link.badge_id, link.activity_id])));
            const count = pairs.filter(pair => !saved.has(pair)).length;
            return count ? [`Aktivitetskopplingar: ${count} lokala poster`] : [];
        } catch (error) {
            console.error("Kunde inte kontrollera aktivitetskopplingar före utloggning", error);
            return ["Aktivitetskopplingar: synkstatus kunde inte kontrolleras"];
        }
    }

    async function signOut() {
        if (session?.user) {
            const revision = authRevision;
            const warnings = getLogoutWarnings();
            warnings.push(...await getBadgeLinkLogoutWarnings());
            if (revision !== authRevision) return;
            if (warnings.length && !window.confirm(
                `Osynkade lokala uppgifter kan gå förlorade\n\n${warnings.map(item => `• ${item}`).join("\n")}\n\n`
                + "Dessa lokala uppgifter raderas när du loggar ut, även om du tidigare valt Behåll lokalt. "
                + "Ändringar som inte sparats i databasen går då förlorade och kan inte återställas. "
                + "Kårens databasposter påverkas inte.\n\nVill du logga ut ändå?"
            )) return;
        }
        authRevision++;
        session = null;
        profile = null;
        karName = "";
        karLatitude = null;
        karLongitude = null;
        clearLocalKarData();
        renderUi();
        notify();
        if (client) {
            try {
                await client.auth.signOut();
            } catch (error) {
                console.error("Fel vid utloggning", error);
            }
        }
    }

    async function resetPassword(email) {
        if (!client) throw new Error("Databaskoppling saknas.");
        const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
            redirectTo: window.location.origin + window.location.pathname
        });
        if (error) throw error;
    }

    async function signUp(email, password, fullName, requestedKarId) {
        if (!client) throw new Error("Databaskoppling saknas.");
        const { data, error } = await client.auth.signUp({
            email: email.trim(),
            password,
            options: {
                data: {
                    full_name: fullName.trim(),
                    requested_kar_id: requestedKarId || null
                },
                emailRedirectTo: window.location.origin + window.location.pathname
            }
        });
        if (error) throw error;
        return Boolean(data.session);
    }

    async function loadKarOptions() {
        const select = document.getElementById("authKar");
        if (!client || !select || select.dataset.loaded === "true") return;
        const { data, error } = await client.from("kar").select("id, namn").order("namn");
        if (error) {
            console.error("Kunde inte hämta kårer", error);
            setMessage("Kårlistan kunde inte hämtas: " + (error.message || "okänt fel"), true);
            return;
        }
        if (!data?.length) {
            setMessage("Inga kårer finns upplagda ännu – välj \"Ingen kår\" så tilldelar en admin dig senare.", false);
            return;
        }
        select.dataset.loaded = "true";
        data.forEach(kar => {
            const option = document.createElement("option");
            option.value = kar.id;
            option.textContent = kar.namn;
            select.appendChild(option);
        });
    }

    /* ── Gränssnitt ──────────────────────────────────────────────────────── */

    function buildUi() {
        const area = document.getElementById("authArea");
        if (!area || area.dataset.ready === "true") return area;

        area.dataset.ready = "true";
        area.innerHTML = `
            <span id="authStatus" class="auth-status" role="status" aria-live="polite"></span>
            <button id="authActionBtn" class="auth-button" type="button" disabled>Logga in</button>
        `;

        const modal = document.createElement("div");
        modal.id = "authModal";
        modal.className = "modal hidden";
        modal.innerHTML = `
            <div class="modal-content" role="dialog" aria-modal="true" aria-labelledby="authModalTitle">
                <h2 id="authModalTitle">Logga in</h2>
                <p class="auth-note">Du kan använda Märkesbiblioteket utan att logga in – då sparas allt lokalt i webbläsaren.</p>
                <label class="modal-field hidden" id="authNameField">
                    <span>Namn</span>
                    <input id="authName" type="text" autocomplete="name" placeholder="För- och efternamn">
                </label>
                <label class="modal-field hidden" id="authKarField">
                    <span>Kår</span>
                    <select id="authKar">
                        <option value="">Ingen kår</option>
                    </select>
                </label>
                <label class="modal-field">
                    <span>E-postadress</span>
                    <input id="authEmail" type="email" autocomplete="username" placeholder="namn@kar.se">
                </label>
                <label class="modal-field">
                    <span>Lösenord</span>
                    <input id="authPassword" type="password" autocomplete="current-password">
                </label>
                <p id="authMessage" class="auth-message hidden"></p>
                <div class="modal-actions modal-actions--split">
                    <button id="authResetBtn" class="btn-secondary" type="button">Glömt lösenord</button>
                    <button id="authSubmitBtn" class="btn-primary" type="button">Logga in</button>
                </div>
                <div class="modal-actions modal-actions--split">
                    <button id="authToggleModeBtn" class="auth-link-button" type="button">Skapa nytt konto</button>
                    <button id="authCancelBtn" class="btn-secondary" type="button">Avbryt</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        modal.addEventListener("click", event => {
            if (event.target === modal) closeModal();
        });
        document.getElementById("authCancelBtn").addEventListener("click", closeModal);
        document.getElementById("authSubmitBtn").addEventListener("click", submit);
        document.getElementById("authResetBtn").addEventListener("click", submitReset);
        document.getElementById("authToggleModeBtn").addEventListener("click", () => setMode(mode === "login" ? "signup" : "login"));
        document.getElementById("authPassword").addEventListener("keydown", event => {
            if (event.key === "Enter") submit();
        });
        document.getElementById("authActionBtn").addEventListener("click", () => {
            if (session?.user) {
                signOut();
            } else {
                openModal();
            }
        });

        return area;
    }

    function setMessage(text, isError) {
        const el = document.getElementById("authMessage");
        if (!el) return;
        el.textContent = text || "";
        el.classList.toggle("hidden", !text);
        el.classList.toggle("auth-message--error", Boolean(isError));
    }

    function openModal() {
        if (!client) {
            window.alert("Ingen databaskoppling är konfigurerad. Applikationen körs mot lokalt sparad data.");
            return;
        }
        setMessage("", false);
        const modal = document.getElementById("authModal");
        if (!modal) return;
        setMode("login");
        modal.classList.remove("hidden");
        document.getElementById("authPassword").value = "";
        document.getElementById("authEmail").focus();
    }

    function setMode(nextMode) {
        mode = nextMode;
        const isSignup = mode === "signup";
        document.getElementById("authModalTitle").textContent = isSignup ? "Skapa konto" : "Logga in";
        document.getElementById("authNameField").classList.toggle("hidden", !isSignup);
        document.getElementById("authKarField").classList.toggle("hidden", !isSignup);
        document.getElementById("authResetBtn").classList.toggle("hidden", isSignup);
        document.getElementById("authSubmitBtn").textContent = isSignup ? "Skapa konto" : "Logga in";
        document.getElementById("authToggleModeBtn").textContent = isSignup ? "Tillbaka till inloggning" : "Skapa nytt konto";
        document.getElementById("authPassword").setAttribute("autocomplete", isSignup ? "new-password" : "current-password");
        setMessage(isSignup ? "Nya konton får rollen Gäst. En admin i kåren godkänner ditt kårval och sätter din roll." : "", false);
        if (isSignup) loadKarOptions();
    }

    function closeModal() {
        document.getElementById("authModal")?.classList.add("hidden");
    }

    async function submit() {
        const email = document.getElementById("authEmail").value;
        const password = document.getElementById("authPassword").value;
        if (!email || !password) {
            setMessage("Fyll i både e-postadress och lösenord.", true);
            return;
        }
        const isSignup = mode === "signup";
        const button = document.getElementById("authSubmitBtn");
        button.disabled = true;
        setMessage(isSignup ? "Skapar konto..." : "Loggar in...", false);
        try {
            if (isSignup) {
                const signedIn = await signUp(
                    email,
                    password,
                    document.getElementById("authName").value,
                    document.getElementById("authKar").value
                );
                if (signedIn) {
                    closeModal();
                } else {
                    setMode("login");
                    setMessage("Kontot är skapat. Bekräfta din e-postadress via mailet och logga sedan in.", false);
                }
            } else {
                await signIn(email, password);
                closeModal();
            }
        } catch (error) {
            setMessage(error.message || (isSignup ? "Kontot kunde inte skapas." : "Inloggningen misslyckades."), true);
        } finally {
            button.disabled = false;
        }
    }

    async function submitReset() {
        const email = document.getElementById("authEmail").value;
        if (!email) {
            setMessage("Ange din e-postadress först.", true);
            return;
        }
        try {
            await resetPassword(email);
            setMessage("Ett återställningsmail har skickats.", false);
        } catch (error) {
            setMessage(error.message || "Kunde inte skicka återställningsmail.", true);
        }
    }

    function renderUi() {
        const current = state();
        if (!current.loading) saveDisplay(current);
        const status = document.getElementById("authStatus");
        const button = document.getElementById("authActionBtn");
        const environments = document.querySelectorAll(".database-environment");
        const canAccessScouts = Boolean(session?.user && (
            getRole() === ROLES.ADMIN
            || (getRole() === ROLES.LEADER && (profile?.scout_read || profile?.scout_write))
        ));
        // Kör bara när vi vet rollen – annars blinkar menyn vid varje laddning.
        if (!current.loading) {
            document.querySelectorAll("[data-scout-navigation]").forEach(link => {
                link.classList.toggle("hidden", !canAccessScouts);
            });
            document.querySelectorAll("[data-admin-panel]").forEach(link => {
                link.classList.toggle("hidden", getRole() !== ROLES.ADMIN);
            });
            window.GTScoutNavPreferences?.applyNavVisibility(getRole());
        }
        if (!status || !button) return;

        if (current.loading) {
            environments.forEach(function (environment) {
                environment.textContent = config().environmentName;
                environment.title = "Databaskoppling kontrolleras.";
                environment.classList.toggle("database-environment--production", config().environmentName === "Produktion");
            });
            const display = readDisplay();
            renderIdentity(status, display);
            status.title = "Återställer session och hämtar användarprofil.";
            button.textContent = display ? "Logga ut" : "Logga in";
            button.disabled = true;
            button.classList.remove("hidden");
            return;
        }
        button.disabled = false;
        if (!current.online) {
            environments.forEach(function (environment) {
                environment.textContent = "Lokalt läge";
                environment.title = "Ingen Supabase-databas är ansluten.";
            });
            status.textContent = "Gäst (lokalt läge)";
            status.title = "Ingen databaskoppling konfigurerad – data sparas i webbläsaren.";
            button.classList.add("hidden");
            return;
        }
        environments.forEach(function (environment) {
            environment.textContent = config().environmentName;
            environment.title = "Ansluten databas: " + config().environmentName;
            environment.classList.toggle("database-environment--production", config().environmentName === "Produktion");
        });
        button.classList.remove("hidden");
        if (current.signedIn) {
            renderIdentity(status, current);
            status.title = current.karName
                ? `Kår: ${current.karName}${current.role === ROLES.GUEST ? " · endast läsbehörighet till kårens gemensamma innehåll" : ""}`
                : current.role === ROLES.GUEST ? "Ingen kårtillhörighet · endast allmänt innehåll och lokala utkast" : "";
            button.textContent = "Logga ut";
        } else {
            status.textContent = "Gäst";
            status.title = "Inte inloggad – data sparas i webbläsaren.";
            button.textContent = "Logga in";
        }
    }

    /* ── Init ────────────────────────────────────────────────────────────── */

    async function init() {
        initializing = isConfigured();
        buildUi();
        renderUi();

        if (!isConfigured()) {
            notify();
            return;
        }

        try {
            if (!window.supabase?.createClient) {
                await loadScript(SUPABASE_CDN);
            }
            const { url, anonKey } = config();
            client = window.supabase.createClient(url, anonKey);

            const { data } = await client.auth.getSession();
            session = data?.session || null;
            if (!session) clearLocalDialogChoices();
            await loadProfile();

            client.auth.onAuthStateChange((event, newSession) => {
                const revision = ++authRevision;
                setTimeout(async () => {
                    if (revision !== authRevision) return;
                    const userChanged = session?.user?.id !== newSession?.user?.id;
                    const signedOut = event === "SIGNED_OUT" || Boolean(session?.user && !newSession?.user);
                    session = newSession;
                    if (userChanged || !session) {
                        profile = null;
                        karName = "";
                        karLatitude = null;
                        karLongitude = null;
                    }
                    if (signedOut) clearLocalKarData();
                    await loadProfile(revision);
                    if (revision !== authRevision) return;
                    renderUi();
                    notify();
                }, 0);
            });
        } catch (error) {
            console.error("Supabase kunde inte initieras, fortsätter i lokalt läge", error);
            client = null;
            session = null;
            profile = null;
        }

        initializing = false;
        renderUi();
        notify();
    }

    window.GTScoutAuth = {
        ROLES,
        ROLE_LABELS,
        init,
        renderPreview() {
            buildUi();
            renderUi();
        },
        getClient: () => client,
        getUser: () => session?.user || null,
        getProfile: () => profile,
        getRole,
        getState: state,
        isOnline: () => Boolean(client),
        isSignedIn: () => Boolean(session?.user),
        isLeader: () => [ROLES.LEADER, ROLES.ADMIN].includes(getRole()),
        isAdmin: () => getRole() === ROLES.ADMIN,
        canReadScouts: () => getRole() === ROLES.ADMIN || (getRole() === ROLES.LEADER && Boolean(profile?.scout_read || profile?.scout_write)),
        canWriteScouts: () => getRole() === ROLES.ADMIN || (getRole() === ROLES.LEADER && Boolean(profile?.scout_write)),
        signIn,
        signUp,
        signOut,
        openLogin: openModal,
        onChange(listener) {
            listeners.add(listener);
            listener(state());
            return () => listeners.delete(listener);
        }
    };

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})();
