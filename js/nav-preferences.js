/**
 * Anpassning av huvudnavigationen.
 *
 * Rollbaserade standardvärden styr vilka sidor som visas som standard.
 * Användaren kan själv anpassa vilka sidor som ska synas via en dialog
 * under menyn. Valet sparas i localStorage per webbläsare.
 */
(function () {
    const STORAGE_KEY = "gtscout_nav_preferences";
    const ORDER_KEY = "gtscout_nav_order";
    const LAGERBAL_MIGRATION_KEY = "gtscout_nav_lagerbal_added";
    const MARKEN_MIGRATION_KEY = "gtscout_nav_marken_migrated";
    const GUEST_LEADER_DOCUMENTS_MIGRATION_KEY = "gtscout_nav_guest_leader_documents_added";

    const PAGES = [
        { id: "index", label: "Start" },
        { id: "marken", label: "Märken" },
        { id: "planering", label: "Planeringar" },
        { id: "aktiviteter", label: "Aktiviteter" },
        { id: "utvecklingstrappa", label: "Utvecklingstrappa" },
        { id: "arrangemang", label: "Arrangemang" },
        { id: "kokbok", label: "Recept" },
        { id: "lagerbal", label: "Lägerbål" },
        { id: "arshjul", label: "Årshjul" },
        { id: "ledardokument", label: "Ledardokument" },
        { id: "scouter", label: "Scouter" },
        { id: "admin", label: "Administration" }
    ];
    const MENU_GROUPS = [
        { id: "planning", pages: ["planering", "arrangemang", "arshjul"] },
        { id: "materials", pages: ["marken", "aktiviteter", "lagerbal", "kokbok", "utvecklingstrappa"] },
        { id: "leader-support", pages: ["ledardokument"] },
        { id: "scouts", pages: ["scouter"] },
        { id: "admin", pages: ["admin"] }
    ];

    const DEFAULTS = {
        gast: ["index", "aktiviteter", "marken", "lagerbal", "kokbok"],
        ledare: ["index", "marken","planering", "aktiviteter","arrangemang", "lagerbal", "kokbok", "ledardokument","utvecklingstrappa", "arshjul"],
        admin: ["index", "marken","planering", "aktiviteter","arrangemang", "lagerbal", "kokbok", "ledardokument","utvecklingstrappa", "arshjul", "admin"]
    };
    const ROLE_PAGES = {
        gast: ["index", "marken", "aktiviteter", "lagerbal", "kokbok"],
        ledare: ["index", "marken", "aktiviteter", "lagerbal", "kokbok", "utvecklingstrappa", "planering", "arrangemang", "arshjul", "scouter", "ledardokument"],
        admin: ["index", "marken", "aktiviteter", "lagerbal", "kokbok", "utvecklingstrappa", "planering", "arrangemang", "arshjul", "scouter", "ledardokument", "admin"]
    };

    function getDefaultPages(role) {
        const defaults = DEFAULTS[role] || DEFAULTS.gast;
        return isGuestWithKar(role) && !defaults.includes("ledardokument")
            ? [...defaults, "ledardokument"]
            : defaults;
    }

    function isGuestWithKar(role) {
        const state = window.GTScoutAuth?.getState?.();
        return role === "gast" && Boolean(state?.signedIn && state.karId);
    }

    // Rollens tak – sidor som rollen maximalt får se. Scouter kräver dessutom scoutbehörighet.
    function getAllowedPages(role) {
        const canAccessScouts = Boolean(window.GTScoutAuth?.canReadScouts?.());
        const rolePages = ROLE_PAGES[role] || ROLE_PAGES.gast;
        const allowed = isGuestWithKar(role) && !rolePages.includes("ledardokument")
            ? [...rolePages, "ledardokument"]
            : rolePages;
        return allowed.filter(id => id !== "scouter" || canAccessScouts);
    }

    function getStoredPages(role) {
        try {
            const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
            if (!Array.isArray(stored)) return null;
            // Migrera gamla val: "index" betydde Märken före namnbytet till marken.html.
            // Endast äldre inställningar utan den senare Lägerbål-migreringen behöver detta.
            const migrated = !localStorage.getItem(MARKEN_MIGRATION_KEY)
                && !localStorage.getItem(LAGERBAL_MIGRATION_KEY)
                && stored.includes("index") && !stored.includes("marken")
                ? [...new Set(stored.flatMap(id => id === "index" ? ["index", "marken"] : [id]))]
                : stored;
            const valid = migrated.filter(id => PAGES.some(page => page.id === id));
            const addGuestLeaderDocuments = isGuestWithKar(role)
                && !localStorage.getItem(GUEST_LEADER_DOCUMENTS_MIGRATION_KEY);
            if (addGuestLeaderDocuments && valid.length && !valid.includes("ledardokument")) {
                valid.push("ledardokument");
            }
            if (valid.length && (addGuestLeaderDocuments
                || !localStorage.getItem(LAGERBAL_MIGRATION_KEY)
                || !localStorage.getItem(MARKEN_MIGRATION_KEY))) {
                if (!localStorage.getItem(LAGERBAL_MIGRATION_KEY) && !valid.includes("lagerbal")) valid.push("lagerbal");
                savePages(valid, role);
            } else if (valid.length && valid.length !== stored.length) {
                savePages(valid, role);
            }
            return valid.length ? valid : null;
        } catch {
            return null;
        }
    }

    function savePages(pageIds, role = window.GTScoutAuth?.getState?.().role) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(pageIds));
            localStorage.setItem(LAGERBAL_MIGRATION_KEY, "1");
            localStorage.setItem(MARKEN_MIGRATION_KEY, "1");
            if (isGuestWithKar(role)) localStorage.setItem(GUEST_LEADER_DOCUMENTS_MIGRATION_KEY, "1");
        } catch (error) {
            console.error("Kunde inte spara navigeringsinställningar", error);
        }
    }

    function getPageOrder() {
        try {
            const stored = JSON.parse(localStorage.getItem(ORDER_KEY));
            if (!Array.isArray(stored)) return PAGES.map(page => page.id);
            const valid = stored.filter(id => id !== "index" && PAGES.some(page => page.id === id));
            return ["index", ...new Set([...valid, ...PAGES.map(page => page.id).filter(id => id !== "index")])];
        } catch {
            return PAGES.map(page => page.id);
        }
    }

    function savePageOrder(pageIds, allowedPages) {
        const allowed = new Set(allowedPages);
        const order = getPageOrder();
        const reordered = pageIds.filter(id => allowed.has(id));
        let nextIndex = 0;
        const merged = order.map(id => allowed.has(id) ? reordered[nextIndex++] : id);
        try {
            localStorage.setItem(ORDER_KEY, JSON.stringify(merged));
        } catch (error) {
            console.error("Kunde inte spara navigeringsordning", error);
        }
    }

    // Sparade val gäller bara inom det som rollen får se – en utloggad admin
    // blir gäst och ser bara gästsidor även om fler sidor sparats.
    function getVisiblePages(role) {
        const allowed = getAllowedPages(role);
        const stored = getStoredPages(role);
        const selected = new Set(stored || getDefaultPages(role));
        const allowedSet = new Set(allowed);
        const order = getPageOrder();
        const visible = order.filter(id => id !== "index" && allowedSet.has(id) && selected.has(id));
        if (visible.length || stored?.includes("index")) return ["index", ...visible];
        return getDefaultPages(role).filter(id => allowedSet.has(id));
    }

    function applyNavOrder() {
        const positions = new Map(getPageOrder().map((id, index) => [id, index]));
        const groups = new Map();
        document.querySelectorAll("[data-nav-page]").forEach(link => {
            const parent = link.parentElement;
            if (!parent) return;
            if (!groups.has(parent)) groups.set(parent, []);
            groups.get(parent).push(link);
        });
        groups.forEach((links, parent) => {
            links.sort((left, right) => positions.get(left.dataset.navPage) - positions.get(right.dataset.navPage));
            links.forEach(link => parent.appendChild(link));
        });
    }

    function isNarrowNavigation() {
        return Boolean(window.matchMedia?.("(max-width: 600px)").matches);
    }

    function applyMenuVisibility(allowed) {
        const positions = new Map(getPageOrder().map((id, index) => [id, index]));
        document.querySelectorAll(".site-menu-dropdown, .planning-actions-dropdown").forEach(menu => {
            const navigation = menu.querySelector(".site-menu-section");
            if (!navigation || !navigation.querySelector("[data-nav-page]")) return;
            navigation.open = !isNarrowNavigation();
            const navigationLabel = navigation.querySelector("summary");
            if (navigationLabel) navigationLabel.textContent = "Navigering";
            const groups = MENU_GROUPS.map(definition => {
                let group = [...navigation.children].find(child => child.dataset.navCategory === definition.id);
                if (!group) {
                    group = document.createElement("div");
                    group.className = "site-menu-category";
                    group.dataset.navCategory = definition.id;
                    const divider = document.createElement("div");
                    divider.className = "planning-menu-divider";
                    divider.setAttribute("role", "separator");
                    group.appendChild(divider);
                    navigation.appendChild(group);
                }
                return { ...definition, element: group };
            });
            const pageGroups = new Map(groups.flatMap(group => group.pages.map(id => [id, group.element])));

            const links = [...menu.querySelectorAll("[data-nav-page]")];
            links.sort((left, right) => positions.get(left.dataset.navPage) - positions.get(right.dataset.navPage));
            const allowedByGroup = new Map(groups.map(group => [group.id, false]));
            links.forEach(link => {
                const isAllowed = allowed.has(link.dataset.navPage);
                link.classList.toggle("hidden", !isAllowed);
                delete link.dataset.navHiddenByPreferences;
                if (link.dataset.navPage === "index") {
                    menu.insertBefore(link, navigation);
                } else {
                    const group = groups.find(item => item.pages.includes(link.dataset.navPage));
                    const target = pageGroups.get(link.dataset.navPage);
                    if (target) {
                        target.appendChild(link);
                        if (isAllowed) allowedByGroup.set(group.id, true);
                    }
                }
            });
            groups.forEach(group => group.element.classList.toggle("hidden", !allowedByGroup.get(group.id)));
        });
    }

    function applyNavVisibility(role) {
        const visible = new Set(getVisiblePages(role));
        const allowed = new Set(getAllowedPages(role));
        ensureLeaderDocumentsNavigation();
        applyNavOrder();
        document.querySelectorAll(".main-nav [data-nav-page]").forEach(link => {
            const pageId = link.dataset.navPage;
            const isVisible = visible.has(pageId);
            if (!isVisible) {
                link.classList.add("hidden");
                link.dataset.navHiddenByPreferences = "true";
            } else if (isVisible && link.dataset.navHiddenByPreferences === "true") {
                link.classList.remove("hidden");
                delete link.dataset.navHiddenByPreferences;
            }
        });
        applyMenuVisibility(allowed);
    }

    function ensureLeaderDocumentsNavigation() {
        const isCurrentPage = (window.location?.pathname || "").endsWith("/ledardokument.html");
        document.querySelectorAll(".main-nav").forEach(nav => {
            if (nav.querySelector("[data-nav-page='ledardokument']")) return;
            const link = document.createElement("a");
            link.href = "ledardokument.html";
            link.className = isCurrentPage ? "nav-link active" : "nav-link";
            link.dataset.navPage = "ledardokument";
            link.textContent = "Ledardokument";
            if (isCurrentPage) link.ariaCurrent = "page";
            nav.appendChild(link);
        });

        document.querySelectorAll(".site-menu-dropdown, .planning-actions-dropdown").forEach(menu => {
            const section = menu.querySelector(".site-menu-section");
            if (!section || section.querySelector("[data-nav-page='ledardokument']")) return;
            const link = document.createElement("a");
            link.href = "ledardokument.html";
            link.className = isCurrentPage ? "site-menu-item active" : "site-menu-item";
            link.dataset.navPage = "ledardokument";
            link.role = "menuitem";
            link.textContent = "Ledardokument";
            if (isCurrentPage) link.ariaCurrent = "page";
            section.appendChild(link);
        });
    }

    function openPreferencesDialog(section = "pages") {
        const existing = document.getElementById("homeSettingsModal");
        if (existing) existing.remove();

        const role = window.GTScoutAuth?.getState?.().role || "gast";
        const allowed = getAllowedPages(role);
        const configurable = allowed.filter(id => id !== "index");
        const visible = new Set(getVisiblePages(role));
        const pageById = new Map(PAGES.map(page => [page.id, page]));
        const orderedPages = getPageOrder()
            .filter(id => configurable.includes(id))
            .map(id => pageById.get(id));
        const modal = document.createElement("div");
        modal.id = "homeSettingsModal";
        modal.className = "modal";
        modal.setAttribute("role", "dialog");
        modal.setAttribute("aria-modal", "true");
        modal.setAttribute("aria-labelledby", "homeSettingsTitle");
        modal.innerHTML = `
            <div class="modal-content">
                <div class="home-settings-header">
                    <button class="close-popup" type="button" aria-label="Stäng">&times;</button>
                    <h2 id="homeSettingsTitle">Anpassa Start…</h2>
                    <p class="modal-field-hint">Välj genvägar och flikar, och anpassa vad som visas under Kommande. Alla behöriga sidor finns i Meny.</p>
                </div>
                <section id="homeSettingsPages" class="home-settings-section" aria-labelledby="homeSettingsPagesTitle">
                    <h3 id="homeSettingsPagesTitle">Sidor och genvägar</h3>
                    <p class="modal-field-hint">Start visas alltid först. Välj vilka sidor som ska visas på Start och i flikarna och ändra ordningen.</p>
                    <div class="nav-preferences-list" role="list" aria-label="Ordna sidor och genvägar">
                        ${orderedPages.map((page, index) => `
                            <div class="nav-preferences-item" data-nav-item="${page.id}" role="listitem">
                                <button class="nav-preferences-drag-handle" type="button" draggable="true" data-nav-drag-handle aria-label="Dra för att flytta ${page.label}" title="Dra för att ändra ordning">⠿</button>
                                <label class="nav-preferences-choice">
                                    <input type="checkbox" value="${page.id}" ${visible.has(page.id) ? "checked" : ""}>
                                    <span>${page.label}</span>
                                </label>
                                <span class="nav-preferences-move-controls">
                                    <button class="nav-preferences-move" type="button" data-nav-move="up" aria-label="Flytta ${page.label} upp" ${index === 0 ? "disabled" : ""}>↑</button>
                                    <button class="nav-preferences-move" type="button" data-nav-move="down" aria-label="Flytta ${page.label} ned" ${index === orderedPages.length - 1 ? "disabled" : ""}>↓</button>
                                </span>
                            </div>
                        `).join("")}
                    </div>
                </section>
                <section id="homeSettingsUpcoming" class="home-settings-section" aria-labelledby="homeSettingsUpcomingTitle">
                    <h3 id="homeSettingsUpcomingTitle">Kommande</h3>
                    <p class="modal-field-hint">Välj vilka typer av händelser som ska visas, och anpassa antal, avdelningar och årshjul.</p>
                    <div data-home-upcoming-settings></div>
                </section>
                <div class="modal-actions">
                    <button class="btn-secondary" type="button" data-nav-reset>Återställ till standard</button>
                    <span class="modal-actions-spacer"></span>
                    <button class="btn-secondary" type="button" data-nav-cancel>Avbryt</button>
                    <button class="btn-primary" type="button" data-nav-save>Spara</button>
                </div>
            </div>
        `;
        document.body.append(modal);
        window.GTScoutHomeSettings?.renderUpcomingSettings?.(modal.querySelector("[data-home-upcoming-settings]"));
        const initialSection = section === "upcoming" ? "homeSettingsUpcoming" : "homeSettingsPages";
        modal.querySelector(`#${initialSection}`)?.scrollIntoView?.({ block: "start" });

        const close = () => {
            modal.remove();
            document.removeEventListener("keydown", handleEscape);
        };
        const handleEscape = event => {
            if (event.key === "Escape") close();
        };
        document.addEventListener("keydown", handleEscape);
        modal.querySelector(".close-popup").addEventListener("click", close);
        modal.querySelector("[data-nav-cancel]").addEventListener("click", close);
        modal.addEventListener("click", event => {
            if (event.target === modal) close();
        });
        const list = modal.querySelector(".nav-preferences-list");
        const updateMoveButtons = () => {
            const items = [...list.querySelectorAll("[data-nav-item]")];
            items.forEach((item, index) => {
                const up = item.querySelector("[data-nav-move='up']");
                const down = item.querySelector("[data-nav-move='down']");
                if (up) up.disabled = index === 0;
                if (down) down.disabled = index === items.length - 1;
            });
        };
        list.addEventListener("click", event => {
            const button = event.target.closest("[data-nav-move]");
            if (!button) return;
            const item = button.closest("[data-nav-item]");
            const sibling = button.dataset.navMove === "up" ? item.previousElementSibling : item.nextElementSibling;
            if (!sibling) return;
            if (button.dataset.navMove === "up") list.insertBefore(item, sibling);
            else list.insertBefore(sibling, item);
            updateMoveButtons();
            item.querySelector(`[data-nav-move="${button.dataset.navMove}"]`)?.focus();
        });
        let draggedItem = null;
        list.addEventListener("dragstart", event => {
            const handle = event.target.closest("[data-nav-drag-handle]");
            if (!handle) return;
            draggedItem = handle.closest("[data-nav-item]");
            if (!draggedItem) return;
            draggedItem.classList.add("is-dragging");
            if (event.dataTransfer) {
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", draggedItem.dataset.navItem);
            }
        });
        list.addEventListener("dragover", event => {
            const target = event.target.closest("[data-nav-item]");
            if (!draggedItem || !target || target === draggedItem) return;
            event.preventDefault();
            const insertAfter = event.clientY > target.getBoundingClientRect().top + target.offsetHeight / 2;
            list.insertBefore(draggedItem, insertAfter ? target.nextSibling : target);
            updateMoveButtons();
        });
        list.addEventListener("dragend", () => {
            draggedItem?.classList.remove("is-dragging");
            draggedItem = null;
            updateMoveButtons();
        });
        updateMoveButtons();
        modal.querySelector("[data-nav-reset]").addEventListener("click", () => {
            const defaults = new Set(getDefaultPages(role));
            list.querySelectorAll("input[type='checkbox']").forEach(checkbox => {
                checkbox.checked = defaults.has(checkbox.value);
            });
            window.GTScoutHomeSettings?.resetUpcomingSettings?.(modal);
            const defaultPositions = new Map(PAGES.map((page, index) => [page.id, index]));
            [...list.querySelectorAll("[data-nav-item]")]
                .sort((left, right) => defaultPositions.get(left.dataset.navItem) - defaultPositions.get(right.dataset.navItem))
                .forEach(item => list.appendChild(item));
            updateMoveButtons();
        });
        modal.querySelector("[data-nav-save]").addEventListener("click", () => {
            const selected = ["index", ...[...list.querySelectorAll("input[type='checkbox']:checked")].map(checkbox => checkbox.value)];
            const order = [...list.querySelectorAll("[data-nav-item]")].map(item => item.dataset.navItem);
            savePages(selected);
            savePageOrder(order, configurable);
            window.GTScoutHomeSettings?.saveUpcomingSettings?.(modal);
            applyNavVisibility(role);
            close();
            window.location.reload();
        });
    }

    window.GTScoutNavPreferences = {
        PAGES,
        getDefaultPages,
        getAllowedPages,
        getVisiblePages,
        applyNavVisibility,
        openPreferencesDialog
    };

    const narrowNavigationMedia = window.matchMedia?.("(max-width: 600px)");
    narrowNavigationMedia?.addEventListener?.("change", event => {
        document.querySelectorAll(".site-menu-dropdown, .planning-actions-dropdown").forEach(menu => {
            const navigation = menu.querySelector(".site-menu-section");
            if (navigation?.querySelector("[data-nav-page]")) {
                navigation.open = !event.matches;
            }
        });
    });
})();
