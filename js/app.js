const grid = document.getElementById("badgeGrid");
const categoryCollapseToggles = document.querySelectorAll("[data-category-collapse-toggle]");
const searchInput = document.getElementById("searchInput");
const categoryFilter = document.getElementById("categoryFilter");
const targetGroupFilter = document.getElementById("targetGroupFilter");
const targetGroupDropdown = document.getElementById("targetGroupDropdown");
const targetGroupDropdownBtn = document.getElementById("targetGroupDropdownBtn");
const targetGroupDropdownMenu = document.getElementById("targetGroupDropdownMenu");
const typeFilter = document.getElementById("typeFilter");
const programFilter = document.getElementById("programFilter");
const filterToggleBtn = document.getElementById("filterToggleBtn");
const filtersVisibilityToggle = document.getElementById("filtersVisibilityToggle");
const filterCount = document.getElementById("filterCount");
const advancedFilters = document.getElementById("advancedFilters");
const clearFiltersBtn = document.getElementById("clearFiltersBtn");
const closeFiltersBtn = document.getElementById("closeFiltersBtn");
const filtersArea = document.querySelector(".filters");
const CATEGORY_COLLAPSE_STORAGE_KEY = "gtscout_collapsed_categories";
const CATEGORY_COLLAPSE_MOBILE_BREAKPOINT = 600;
let categoriesCollapsed = false;

function updateCategoryStickyOffset() {
    const siteHeader = document.querySelector(".site-header");
    if (!siteHeader || !filtersArea) return;
    const siteHeaderHeight = siteHeader.offsetHeight;
    document.documentElement.style.setProperty(
        "--site-header-height",
        `${siteHeaderHeight}px`
    );
    document.documentElement.style.setProperty(
        "--category-sticky-top",
        `${siteHeaderHeight + filtersArea.offsetHeight}px`
    );
}

categoryCollapseToggles.forEach(toggle => toggle.addEventListener("click", () => {
    categoriesCollapsed = !categoriesCollapsed;
    if (categoriesCollapsed) {
        collapsedCategories.clear();
    }
    saveCategoryCollapseState();
    updateCategoryCollapseToggle();
    renderMarken(allMarken);
}));

function updateCategoryCollapseToggle() {
    categoryCollapseToggles.forEach(toggle => {
        const isMenuToggle = toggle.classList.contains("category-collapse-menu-item");
        toggle.textContent = categoriesCollapsed
            ? (isMenuToggle ? "Visa kategorier" : "Visa")
            : (isMenuToggle ? "Fäll ihop kategorier" : "Fäll ihop");
        toggle.setAttribute("aria-expanded", String(!categoriesCollapsed));
    });
}

function saveCategoryCollapseState() {
    try {
        localStorage.setItem(CATEGORY_COLLAPSE_STORAGE_KEY, JSON.stringify({
            all: categoriesCollapsed,
            categories: [...collapsedCategories]
        }));
    } catch {
    }
}
const SHOW_MISSING_BADGES_STORAGE_KEY = "gtscout_show_missing_badges";
const EXPANDED_BADGES_STORAGE_KEY = "gtscout_expanded_badges";

filterToggleBtn?.addEventListener("click", () => {
    const isOpen = advancedFilters.classList.toggle("advanced-filters--open");
    filterToggleBtn.setAttribute("aria-expanded", String(isOpen));
    if (isOpen && window.matchMedia("(max-width: 600px)").matches) {
        filtersArea?.scrollIntoView({ block: "start" });
    }
    requestAnimationFrame(updateCategoryStickyOffset);
});

closeFiltersBtn?.addEventListener("click", () => {
    advancedFilters.classList.remove("advanced-filters--open");
    filterToggleBtn?.setAttribute("aria-expanded", "false");
    requestAnimationFrame(updateCategoryStickyOffset);
});

window.addEventListener("resize", updateCategoryStickyOffset);
requestAnimationFrame(updateCategoryStickyOffset);

filtersVisibilityToggle?.addEventListener("click", () => {
    const isHidden = filtersArea?.classList.toggle("filters--hidden") ?? false;
    const label = isHidden ? "Visa sökfält och filter" : "Dölj sökfält och filter";
    filtersVisibilityToggle.setAttribute("aria-label", label);
    filtersVisibilityToggle.setAttribute("title", label);
    filtersVisibilityToggle.setAttribute("aria-pressed", String(isHidden));
    requestAnimationFrame(updateCategoryStickyOffset);
});

function updateFilterCount() {
    if (!filterCount) return;
    const activeCount = [
        filters.search.trim() !== "",
        filters.type !== "Alla",
        filters.category !== "Alla",
        !filters.targetGroup.includes("Alla"),
        filters.program !== "Alla"
    ].filter(Boolean).length;
    filterCount.textContent = activeCount > 0 ? `(${activeCount})` : "";
    if (clearFiltersBtn) clearFiltersBtn.disabled = activeCount === 0;
}

clearFiltersBtn?.addEventListener("click", () => {
    searchInput.value = "";
    categoryFilter.value = "Alla";
    typeFilter.value = "Alla";
    programFilter.value = "Alla";
    filters.targetGroup = ["Alla"];
    handleFilterChange();
});

function getStoredBoolean(key, defaultValue) {
    try {
        const storedValue = localStorage.getItem(key);
        return storedValue === null ? defaultValue : storedValue === "true";
    } catch {
        return defaultValue;
    }
}

const siteMenuBtn = document.getElementById("siteMenuBtn");
const siteMenuDropdown = document.getElementById("siteMenuDropdown");

if (siteMenuBtn && siteMenuDropdown) {
    siteMenuBtn.addEventListener("click", event => {
        event.stopPropagation();
        const isOpen = !siteMenuDropdown.classList.contains("hidden");
        siteMenuDropdown.classList.toggle("hidden", isOpen);
        siteMenuBtn.setAttribute("aria-expanded", String(!isOpen));
    });
    document.addEventListener("click", event => {
        if (!siteMenuDropdown.contains(event.target) && event.target !== siteMenuBtn) {
            siteMenuDropdown.classList.add("hidden");
            siteMenuBtn.setAttribute("aria-expanded", "false");
        }
        if (targetGroupDropdown && !targetGroupDropdown.contains(event.target)) {
            targetGroupDropdownMenu?.classList.add("hidden");
            targetGroupDropdownBtn?.setAttribute("aria-expanded", "false");
        }
    });
}

const showSiteQrBtn = document.getElementById("showSiteQrBtn");
const siteQrDialog = document.getElementById("siteQrDialog");
const closeSiteQrDialog = document.getElementById("closeSiteQrDialog");
function closeSiteQrModal() {
    siteQrDialog?.close();
    window.setTimeout(() => siteMenuBtn?.focus(), 100);
}

showSiteQrBtn?.addEventListener("click", () => {
    siteMenuDropdown?.classList.add("hidden");
    siteMenuBtn?.setAttribute("aria-expanded", "false");
    siteQrDialog?.showModal();
    closeSiteQrDialog?.focus();
});
closeSiteQrDialog?.addEventListener("click", closeSiteQrModal);
siteQrDialog?.addEventListener("click", event => {
    if (event.target === siteQrDialog) closeSiteQrModal();
});
siteQrDialog?.addEventListener("cancel", event => {
    event.preventDefault();
    closeSiteQrModal();
});

targetGroupDropdownBtn?.addEventListener("click", event => {
    event.stopPropagation();
    const isOpen = !targetGroupDropdownMenu.classList.contains("hidden");
    targetGroupDropdownMenu.classList.toggle("hidden", isOpen);
    targetGroupDropdownBtn.setAttribute("aria-expanded", String(!isOpen));
});

const targetGroupViewBtn = document.getElementById("targetGroupViewBtn");
let showMissingBadges = getStoredBoolean(SHOW_MISSING_BADGES_STORAGE_KEY, false);
let badgeStacksExpanded = getStoredBoolean(EXPANDED_BADGES_STORAGE_KEY, true);

targetGroupViewBtn?.addEventListener("click", () => {
    const targetGroupViewEnabled = !(showMissingBadges && !badgeStacksExpanded);
    showMissingBadges = targetGroupViewEnabled;
    badgeStacksExpanded = !targetGroupViewEnabled;
    localStorage.setItem(SHOW_MISSING_BADGES_STORAGE_KEY, String(showMissingBadges));
    localStorage.setItem(EXPANDED_BADGES_STORAGE_KEY, String(badgeStacksExpanded));
    expandedBadgeStacks.clear();
    updateTargetGroupViewToggle();
    renderMarken(allMarken);
});

function updateTargetGroupViewToggle() {
    if (!targetGroupViewBtn) return;
    const targetGroupViewEnabled = showMissingBadges && !badgeStacksExpanded;
    targetGroupViewBtn.setAttribute("aria-pressed", String(targetGroupViewEnabled));
    targetGroupViewBtn.querySelector(".planning-toggle-status").textContent = targetGroupViewEnabled ? "✓" : "";
}

updateTargetGroupViewToggle();

let baseMarken = [];
let allMarken = [];
let allAktiviteter = [];
let activePopupBadge = null;
const sharedBadgeIdFromUrl = new URLSearchParams(window.location.search).get("badge");
let sharedBadgeOpened = false;
const collapsedCategories = new Set();
try {
    const storedCategoryState = JSON.parse(localStorage.getItem(CATEGORY_COLLAPSE_STORAGE_KEY));
    const isMobileLayout = window.matchMedia(`(max-width: ${CATEGORY_COLLAPSE_MOBILE_BREAKPOINT}px)`).matches;
    if (isMobileLayout) {
        if (storedCategoryState?.all === true) {
            categoriesCollapsed = true;
        }
        if (Array.isArray(storedCategoryState?.categories)) {
            storedCategoryState.categories.forEach(category => collapsedCategories.add(category));
        }
    } else if (storedCategoryState) {
        localStorage.removeItem(CATEGORY_COLLAPSE_STORAGE_KEY);
    }
} catch {
}
updateCategoryCollapseToggle();
let badgeActivityKarFilter = "Alla";
const PLANNING_STORAGE_KEY = "gtscout_planering";
const BADGE_NOTES_STORAGE_KEY = "gtscout_badge_notes";
const CUSTOM_ACTIVITIES_STORAGE_KEY = "gtscout_custom_activities";
const CUSTOM_BADGE_ACTIVITIES_STORAGE_KEY = "gtscout_custom_badge_activities";
const TARGET_GROUP_ORDER = ["Familjescouter", "Spårare", "Upptäckare", "Äventyrare", "Utmanare", "Rover"];
const expandedBadgeStacks = new Set();
const filters = {
    search: "",
    category: "Alla",
    targetGroup: ["Alla"],
    type: "Alla",
    program: "Alla"
};

async function loadMarken() {
    try {
        const markenResponse = await fetch("data/marken.json");
        if (!markenResponse.ok) {
            throw new Error("Märkeskatalogen kunde inte hämtas.");
        }
        const marken = await markenResponse.json();
        await Promise.all([
            window.GTScoutActivities?.ensureLoaded?.(),
            sharedBadgeIdFromUrl
                ? window.GTScoutBadges?.ensureSharedBadgeLoaded?.(sharedBadgeIdFromUrl)
                : window.GTScoutBadges?.ensureLoaded?.()
        ]);
        const syncedActivities = window.GTScoutActivities?.getAllActivities?.() || [];
        baseMarken = marken;
        allMarken = [...baseMarken, ...(window.GTScoutBadges?.getAllBadges?.() || [])];
        allAktiviteter = syncedActivities.length ? syncedActivities : loadCustomActivities();
        renderMarken(allMarken);
        openSharedBadgeFromUrl();
    } catch (error) {
        console.error("Failed to load marken.json", error);
        const details = document.getElementById("details");
        if (details) {
            details.innerHTML = "<p>Märkeskatalogen kunde inte laddas. Kontrollera att datafilen går att hämta.</p>";
        }
    }
}

function openSharedBadgeFromUrl() {
    if (!sharedBadgeIdFromUrl || sharedBadgeOpened) return;
    const sharedBadge = allMarken.find(marke => String(marke.id) === sharedBadgeIdFromUrl);
    if (!sharedBadge) return;
    sharedBadgeOpened = true;
    showPopup(sharedBadge);
}

function loadCustomActivities() {
    const syncedActivities = window.GTScoutActivities?.getAllActivities?.();
    if (Array.isArray(syncedActivities) && syncedActivities.length > 0) {
        return syncedActivities.filter(activity => activity.id.startsWith("egen-"));
    }
    try {
        const activities = JSON.parse(localStorage.getItem(CUSTOM_ACTIVITIES_STORAGE_KEY));
        return Array.isArray(activities) ? activities : [];
    } catch {
        return [];
    }
}

function loadCustomBadgeActivities() {
    let localLinks = {};
    try {
        const links = JSON.parse(localStorage.getItem(CUSTOM_BADGE_ACTIVITIES_STORAGE_KEY));
        localLinks = links && typeof links === "object" && !Array.isArray(links) ? links : {};
    } catch {
        localLinks = {};
    }

    const syncedLinks = window.GTScoutActivities?.getBadgeLinksMap?.();
    if (!syncedLinks || typeof syncedLinks !== "object") {
        return localLinks;
    }

    const merged = { ...localLinks };
    Object.entries(syncedLinks).forEach(([badgeId, activityIds]) => {
        if (!Array.isArray(activityIds)) return;
        merged[badgeId] = [
            ...new Set([
                ...(Array.isArray(merged[badgeId]) ? merged[badgeId] : []),
                ...activityIds
            ])
        ];
    });
    return merged;
}

function getBadgeActivityIds(marke) {
    const links = loadCustomBadgeActivities();
    return [
        ...(Array.isArray(marke.aktiviteter) ? marke.aktiviteter : []),
        ...(Array.isArray(links[marke.id]) ? links[marke.id] : [])
    ];
}

function formatActivityTime(activity) {
    const time = String(activity.tid ?? "").trim();
    if (!time) return "";
    return /^\d+(?:[.,]\d+)?$/.test(time) ? `${time} min` : time;
}

function escapeHtml(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function renderBadgePlacement(recommendedPlacement, karPlacement, canEditPlacement, loadError, isLoading, hasShirtGuide) {
    if (!recommendedPlacement && !karPlacement && !canEditPlacement && !loadError && !isLoading && !hasShirtGuide) return "";
    const shirtGuideButton = hasShirtGuide
        ? '<button id="showShirtGuideBtn" class="btn-secondary badge-shirt-guide-button" type="button" aria-label="Visa kårens skjortbild">Visa</button>'
        : "";
    const sameAsRecommendation = karPlacement && recommendedPlacement
        && karPlacement.trim().toLocaleLowerCase("sv") === recommendedPlacement.trim().toLocaleLowerCase("sv");
    return `
        <div class="badge-placement">
            ${recommendedPlacement || karPlacement ? `
                <p><strong>${karPlacement ? "Placering enligt kåren:" : "Placering enligt Scouterna:"}</strong> ${escapeHtml(karPlacement || recommendedPlacement)} ${shirtGuideButton}</p>
            ` : shirtGuideButton}
            ${recommendedPlacement ? `
                <small>${karPlacement
                    ? (sameAsRecommendation
                        ? "Placeringen följer även Scouternas rekommendation."
                        : `Scouterna rekommenderar: ${escapeHtml(recommendedPlacement)}.`)
                    : "Kårer kan ha egna traditioner för placering av märken."}</small>
            ` : ""}
            ${recommendedPlacement ? `
                <a href="https://www.scouterna.se/scout-ledare-kar/jag-ar-scout/marken-scoutskjorta/" target="_blank" rel="noopener noreferrer">Se Scouternas placeringsguide</a>
            ` : ""}
            ${canEditPlacement ? `
                <div class="badge-placement-kar-row">
                    <button id="toggleBadgePlacementEditorBtn" class="badge-placement-edit-button" type="button"
                        aria-label="${karPlacement ? "Redigera kårens placering" : "Ange kårens placering"}"
                        title="${karPlacement ? "Redigera kårens placering" : "Ange kårens placering"}"
                        aria-expanded="false" aria-controls="badgePlacementForm">
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zm17.71-10.04a1 1 0 0 0 0-1.42l-2.5-2.5a1 1 0 0 0-1.42 0l-1.83 1.83 3.75 3.75 2-1.66z"/></svg>
                    </button>
                </div>
            ` : ""}
            ${isLoading ? '<small>Hämtar kårens placering...</small>' : ""}
            ${loadError ? '<small class="badge-placement-error">Kårens placering kunde inte hämtas.</small>' : ""}
            ${loadError ? '<button id="retryBadgePlacementBtn" class="btn-secondary" type="button">Försök hämta igen</button>' : ""}
            ${canEditPlacement ? `
                <form id="badgePlacementForm" class="badge-placement-form hidden">
                    <label for="badgePlacementInput">Placering enligt kårens tradition</label>
                    <input id="badgePlacementInput" type="text" maxlength="200" value="${escapeHtml(karPlacement)}" placeholder="Till exempel: högt upp på vänster ärm">
                    <div class="badge-placement-actions">
                        <button class="btn-primary" type="submit">Spara placering</button>
                        ${karPlacement ? '<button id="clearBadgePlacementBtn" class="btn-secondary" type="button">Ta bort kårplacering</button>' : ""}
                    </div>
                    <small id="badgePlacementStatus" role="status" aria-live="polite"></small>
                </form>
            ` : ""}
        </div>
    `;
}

function normalizeUrl(url) {
    const trimmedUrl = String(url ?? "").trim().replace(/[.,!?;:]+$/u, "");
    if (!trimmedUrl) return null;
    const candidate = /^(?:https?:\/\/)/i.test(trimmedUrl) ? trimmedUrl : `https://${trimmedUrl}`;
    try {
        const parsedUrl = new URL(candidate);
        return ["http:", "https:"].includes(parsedUrl.protocol) ? parsedUrl.href : null;
    } catch {
        return null;
    }
}

function renderLinkedText(value) {
    const lines = String(value ?? "").split("\n");
    return lines.map(line => {
        const segments = [];
        const urlPattern = /((?:https?:\/\/|www\.)[^\s<]+)/gi;
        let lastIndex = 0;
        let match;
        while ((match = urlPattern.exec(line)) !== null) {
            const [rawMatch] = match;
            const normalizedUrl = normalizeUrl(rawMatch);
            if (!normalizedUrl) continue;
            const matchedText = rawMatch.replace(/[.,!?;:]+$/u, "");
            const trailingText = rawMatch.slice(matchedText.length);
            segments.push(escapeHtml(line.slice(lastIndex, match.index)));
            segments.push(`<a href="${escapeHtml(normalizedUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(matchedText)}</a>`);
            segments.push(escapeHtml(trailingText));
            lastIndex = match.index + rawMatch.length;
        }
        segments.push(escapeHtml(line.slice(lastIndex)));
        return segments.join("");
    }).join("<br>");
}

function getActivitiesForBadge(marke) {
    const activityIds = getBadgeActivityIds(marke);
    return activityIds
        .map(activityId => allAktiviteter.find(activity => activity.id === activityId))
        .filter(Boolean);
}

function getBadgesForActivity(activityId) {
    return allMarken.filter(marke => getBadgeActivityIds(marke).includes(activityId));
}

function getActivityOwnerLabel(activity) {
    if (!activity?.kar_id) return "Kår saknas";
    return activity.kar_namn || "Okänd kår";
}

function getActivityOwnershipMeta(activity) {
    const ownKarId = window.GTScoutAuth?.getState?.().karId || null;
    if (!activity?.kar_id || !ownKarId) {
        return { label: "Annan kår", className: "activity-owner-badge--other" };
    }
    if (activity.kar_id === ownKarId) {
        return { label: "Min kår", className: "activity-owner-badge--mine" };
    }
    return { label: "Annan kår", className: "activity-owner-badge--other" };
}

function renderActivityOwnershipBadge(activity) {
    const meta = getActivityOwnershipMeta(activity);
    return `<span class="activity-owner-badge ${meta.className}">${meta.label}</span>`;
}

function canEditActivity(activity) {
    const sync = window.GTScoutActivities;
    if (sync?.canEditActivity) return sync.canEditActivity(activity);
    return activity?.id?.startsWith("egen-");
}

function canDeleteActivity(activity) {
    const sync = window.GTScoutActivities;
    if (sync?.canDeleteActivity) return sync.canDeleteActivity(activity);
    return Boolean(window.GTScoutAuth?.isAdmin?.() && canEditActivity(activity));
}

function canEditBadgeActivityLink(marke, activityId) {
    const sync = window.GTScoutActivities;
    if (sync?.canEditBadgeLink) return sync.canEditBadgeLink(marke.id, activityId);
    return true;
}

function isActivityVisibleForKarFilter(activity, karFilter) {
    if (!karFilter || karFilter === "Alla") return true;
    if (karFilter === "__saknas") return !activity.kar_id;
    return activity.kar_id === karFilter;
}

function populateKarFilter(select) {
    if (!select) return;
    const previous = select.value || "Alla";
    const karFilters = window.GTScoutActivities?.getKarFilters?.() || [];
    select.innerHTML = [
        '<option value="Alla">Alla kårer</option>',
        '<option value="__saknas">Kår saknas</option>',
        ...karFilters.map(kar => `<option value="${escapeHtml(kar.id)}">${escapeHtml(kar.namn)}</option>`)
    ].join("");
    const validValues = new Set(["Alla", "__saknas", ...karFilters.map(kar => kar.id)]);
    select.value = validValues.has(previous) ? previous : "Alla";
}

function normalizeTargetGroup(group) {
    const rawGroup = String(group ?? "").trim();
    const normalizedGroup = rawGroup.toLowerCase();
    const targetGroupMap = {
        "familjescouting": "Familjescouter",
        "familjescouter": "Familjescouter",
        "spårare": "Spårare",
        "upptäckare": "Upptäckare",
        "upptackare": "Upptäckare",
        "äventyrare": "Äventyrare",
        "aventyrare": "Äventyrare",
        "utmanare": "Utmanare",
        "rover": "Rover",
        "roverscouter": "Rover"
    };

    return targetGroupMap[normalizedGroup] || rawGroup;
}

function getTargetGroups(marke) {
    const rawGroups = marke.grupp ?? marke.malgrupp ?? marke.målgrupp ?? [];
    const groups = Array.isArray(rawGroups) ? rawGroups : [rawGroups];
    return [...new Set(groups.map(normalizeTargetGroup).filter(Boolean))];
}

function getPrimaryTargetGroup(marke) {
    return getTargetGroups(marke)[0] || "Ingen målgrupp";
}

function formatTargetGroups(marke) {
    return getTargetGroups(marke).join(", ") || "Ingen målgrupp";
}

function getBadgeDisplayKey(marke) {
    if (marke.isCustom) {
        return `custom::${marke.kategori || "Övrigt"}::${marke.namn || ""}`.toLocaleLowerCase("sv");
    }
    return `json::${marke.namn || ""}::${marke.bild || ""}`;
}

function updateTargetGroupDropdown(groups) {
    if (!targetGroupDropdownMenu || !targetGroupDropdownBtn) return;

    targetGroupDropdownMenu.innerHTML = groups.map(group => {
        const selected = filters.targetGroup.includes(group);
        return `
            <label class="multi-select-option" role="option" aria-selected="${selected}">
                <input type="checkbox" value="${escapeHtml(group)}"${selected ? " checked" : ""}>
                <span class="multi-select-check" aria-hidden="true">✓</span>
                <span>${escapeHtml(group === "Alla" ? "Alla målgrupper" : group)}</span>
            </label>
        `;
    }).join("");

    const selectedGroups = filters.targetGroup.filter(group => group !== "Alla");
    targetGroupDropdownBtn.textContent = selectedGroups.length === 0
        ? "Alla målgrupper"
        : selectedGroups.length === 1
            ? selectedGroups[0]
            : `${selectedGroups.length} målgrupper valda`;

    targetGroupDropdownMenu.querySelectorAll("input").forEach(input => {
        input.addEventListener("change", () => {
            if (input.value === "Alla" && input.checked) {
                filters.targetGroup = ["Alla"];
            } else {
                filters.targetGroup = [...targetGroupDropdownMenu.querySelectorAll("input:checked")]
                    .map(checkedInput => checkedInput.value)
                    .filter(value => value !== "Alla");
                if (filters.targetGroup.length === 0) filters.targetGroup = ["Alla"];
            }
            handleFilterChange();
        });
    });
}

function loadPlannings() {
    try {
        const storedPlannings = JSON.parse(localStorage.getItem(PLANNING_STORAGE_KEY));
        return Array.isArray(storedPlannings) ? storedPlannings : [];
    } catch {
        return [];
    }
}

function getPlanningIconPath(level) {
    const iconMap = {
        "Familjescouter": "./images/icons/familjescout.png",
        "Spårare": "./images/icons/sparare.png",
        "Upptäckare": "./images/icons/upptackare.png",
        "Äventyrare": "./images/icons/aventyrare.png",
        "Utmanare": "./images/icons/utmanare.png",
        "Rover": "./images/icons/rover.png"
    };
    return iconMap[level] || "";
}

function getBadgePlannings(badgeId) {
    return loadPlannings().filter(planning =>
        Array.isArray(planning.badges) && planning.badges.includes(badgeId)
    );
}

function renderBadgePlanningSummary(plannings) {
    if (!plannings.length) return "";
    const visiblePlannings = plannings.slice(0, 3);
    const hiddenCount = plannings.length - visiblePlannings.length;
    const title = `Finns i: ${plannings.map(planning => planning.name).join(", ")}`;
    const icons = visiblePlannings.map(planning => {
        const iconPath = getPlanningIconPath(planning.level);
        return iconPath
            ? `<img src="${iconPath}" alt="${planning.level}" title="${planning.name}" class="badge-planning-icon">`
            : "";
    }).join("");
    const countBadge = hiddenCount > 0 ? `<span class="badge-planning-count">+${hiddenCount}</span>` : "";
    return `<div class="badge-planning-icons${hiddenCount > 0 ? " badge-planning-icons--many" : ""}" title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}">${icons}${countBadge}</div>`;
}

function loadBadgeNotes() {
    try {
        const storedNotes = JSON.parse(localStorage.getItem(BADGE_NOTES_STORAGE_KEY));
        return storedNotes && typeof storedNotes === "object" ? storedNotes : {};
    } catch {
        return {};
    }
}

function saveBadgeNote(badgeId, note) {
    const notes = loadBadgeNotes();
    if (note.trim()) {
        notes[badgeId] = note;
    } else {
        delete notes[badgeId];
    }
    localStorage.setItem(BADGE_NOTES_STORAGE_KEY, JSON.stringify(notes));
    window.GTScoutNotes?.scheduleSave(badgeId, note);
}

let activeNoteBadge = null;

function createNotePopup() {
    const notePopup = document.createElement("div");
    notePopup.id = "badgeNotePopup";
    notePopup.className = "detail-popup hidden";
    notePopup.innerHTML = `
        <div class="detail-popup-content badge-note-popup-content">
            <button class="close-popup" type="button" aria-label="Stäng">&times;</button>
            <h2>Anteckning</h2>
            <p id="badgeNoteWarning" class="detail-note-warning hidden"></p>
            <textarea id="badgeNoteInput" rows="6" placeholder="Skriv en anteckning..."></textarea>
            <p id="badgeNoteStatus" class="detail-note-status" role="status"></p>
            <div class="modal-actions">
                <button id="saveBadgeNoteBtn" class="btn-primary" type="button">Spara anteckning</button>
            </div>
        </div>
    `;
    notePopup.querySelector(".close-popup").addEventListener("click", () => notePopup.classList.add("hidden"));
    notePopup.addEventListener("click", event => {
        if (event.target === notePopup) notePopup.classList.add("hidden");
    });
    document.body.appendChild(notePopup);
    return notePopup;
}

const notePopup = createNotePopup();

function getNoteSaveWarning(badgeId) {
    const notes = window.GTScoutNotes;
    const auth = window.GTScoutAuth;
    if (notes?.canWrite()) {
        return badgeId && notes.isLocalOnly?.(badgeId)
            ? "Endast på den här enheten – anteckningen delas inte med kåren."
            : "";
    }
    if (!auth?.isOnline()) {
        return "Endast på den här enheten – anteckningen delas inte med kåren.";
    }
    if (!auth.isSignedIn()) {
        return "Endast på den här enheten – anteckningen delas inte med kåren.";
    }
    if (!auth.getState().karId) {
        return "Endast på den här enheten – anteckningen delas inte med kåren.";
    }
    return "Endast på den här enheten – anteckningen ändrar inte kårens gemensamma anteckning.";
}

function openNotePopup(marke) {
    activeNoteBadge = marke;
    notePopup.querySelector("#badgeNoteInput").value = loadBadgeNotes()[marke.id] || "";
    notePopup.querySelector("#badgeNoteStatus").textContent = "";
    const warning = notePopup.querySelector("#badgeNoteWarning");
    const warningText = getNoteSaveWarning(marke.id);
    warning.textContent = warningText;
    warning.classList.toggle("hidden", !warningText);
    notePopup.classList.remove("hidden");
    notePopup.querySelector("#badgeNoteInput").focus();
}

notePopup.querySelector("#saveBadgeNoteBtn").addEventListener("click", () => {
    const noteInput = notePopup.querySelector("#badgeNoteInput");
    saveBadgeNote(activeNoteBadge.id, noteInput.value);
    notePopup.classList.add("hidden");
    showPopup(activeNoteBadge);
});

function populateFilters(marken) {
    const categories = [...new Set(marken.map(marke => marke.kategori || "Övrigt"))].sort();
    const targetGroups = [...new Set(marken.flatMap(getTargetGroups))];
    const orderedTargetGroups = targetGroups.sort((a, b) => {
        const indexA = TARGET_GROUP_ORDER.indexOf(a);
        const indexB = TARGET_GROUP_ORDER.indexOf(b);

        if (indexA !== -1 && indexB !== -1) {
            return indexA - indexB;
        }

        if (indexA !== -1) {
            return -1;
        }

        if (indexB !== -1) {
            return 1;
        }

        return a.localeCompare(b, "sv");
    });

    categoryFilter.innerHTML = [
        '<option value="Alla">Alla kategorier</option>',
        ...categories.map(category => `<option value="${category}" ${filters.category === category ? "selected" : ""}>${category}</option>`)
    ].join("");

    targetGroupFilter.innerHTML = [
        `<option value="Alla" ${filters.targetGroup.includes("Alla") ? "selected" : ""}>Alla målgrupper</option>`,
        ...orderedTargetGroups.map(group => `<option value="${group}" ${filters.targetGroup.includes(group) ? "selected" : ""}>${group}</option>`)
    ].join("");
    updateTargetGroupDropdown(["Alla", ...orderedTargetGroups]);

    const programs = [...new Set(marken.flatMap(marke => Array.isArray(marke.program) ? marke.program : [marke.program || "Båda"]))].sort((a, b) => a.localeCompare(b, "sv"));
    programFilter.innerHTML = [
        '<option value="Alla">Alla program</option>',
        ...programs.map(program => `<option value="${program}" ${filters.program === program ? "selected" : ""}>${program}</option>`)
    ].join("");

    const types = [...new Set(marken.map(marke => (marke.Typ || marke.typ || "Intressemärke").toString()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "sv"));
    typeFilter.innerHTML = [
        '<option value="Alla">Alla typer</option>',
        ...types.map(type => `<option value="${type}" ${filters.type === type ? "selected" : ""}>${type}</option>`)
    ].join("");
}

function getFilteredMarken() {
    const searchTerm = filters.search.trim().toLowerCase();

    return allMarken.filter(marke => {
        const matchesCategory = filters.category === "Alla" || (marke.kategori || "Övrigt") === filters.category;
        const matchesTargetGroup = filters.targetGroup.includes("Alla") || getTargetGroups(marke).some(group => filters.targetGroup.includes(group));
        const badgePrograms = Array.isArray(marke.program) ? marke.program : [marke.program || "Båda"];
        const matchesProgram = filters.program === "Alla" || badgePrograms.includes(filters.program);
        const markeType = (marke.Typ || marke.typ || "Intressemärke").toString();
        const matchesType = filters.type === "Alla" || markeType === filters.type;

        if (!searchTerm && filters.type === "Alla") {
            return matchesCategory && matchesTargetGroup && matchesProgram && matchesType;
        }

        const searchableText = [
            marke.namn,
            marke.kategori,
            marke.grupp,
            marke.malgrupp,
            marke.inledning,
            ...(marke.kriterier || [])
        ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();

        const matchesSearch = searchableText.includes(searchTerm);
        return matchesCategory && matchesTargetGroup && matchesProgram && matchesType && (searchTerm ? matchesSearch : true);
    });
}

function renderMarken(marken) {
    allMarken = marken;
    populateFilters(marken);
    updateFilterCount();
    const targetGroupViewEnabled = showMissingBadges && !badgeStacksExpanded;
    grid.classList.toggle("target-group-view", targetGroupViewEnabled);

    const filteredMarken = getFilteredMarken();
    grid.innerHTML = "";

    if (filteredMarken.length === 0) {
        grid.innerHTML = '<p class="no-results">Inga märken matchar filtret.</p>';
        return;
    }

    const categories = filteredMarken.reduce((acc, marke) => {
        const key = marke.kategori || "Övrigt";
        if (!acc[key]) {
            acc[key] = [];
        }
        acc[key].push(marke);
        return acc;
    }, {});

    const categoryNames = Object.keys(categories);
    categoryNames.forEach(category => {
        const categoryGroup = document.createElement("section");
        const categoryIsCollapsed = categoriesCollapsed || collapsedCategories.has(category);
        categoryGroup.className = `category-group${categoryIsCollapsed ? " category-group--collapsed" : ""}`;
        categoryGroup.dataset.category = category;

        const heading = document.createElement("h2");
        heading.className = "category-heading";
        heading.textContent = category;
        heading.setAttribute("role", "button");
        heading.setAttribute("tabindex", "0");
        heading.setAttribute("aria-expanded", String(!categoryIsCollapsed));
        const toggleCategory = () => {
            if (categoriesCollapsed) {
                categoriesCollapsed = false;
                collapsedCategories.clear();
                [...grid.querySelectorAll(".category-group")].forEach(group => {
                    collapsedCategories.add(group.dataset.category);
                });
            }
            if (collapsedCategories.has(category)) {
                collapsedCategories.delete(category);
            } else {
                collapsedCategories.add(category);
            }
            saveCategoryCollapseState();
            updateCategoryCollapseToggle();
            renderMarken(allMarken);
        };
        heading.addEventListener("click", toggleCategory);
        heading.addEventListener("keydown", event => {
            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                toggleCategory();
            }
        });
        categoryGroup.appendChild(heading);

        const badgeRow = document.createElement("div");
        badgeRow.className = "category-badges";

        const groupedByTargetGroup = categories[category].reduce((acc, marke) => {
            const badgeTargetGroups = getTargetGroups(marke);
            const matchingTargetGroups = filters.targetGroup.includes("Alla")
                ? badgeTargetGroups
                : badgeTargetGroups.filter(group => filters.targetGroup.includes(group));
            (matchingTargetGroups.length > 0 ? matchingTargetGroups : [getPrimaryTargetGroup(marke)]).forEach(targetGroup => {
                if (!acc[targetGroup]) {
                    acc[targetGroup] = [];
                }
                acc[targetGroup].push(marke);
            });
            return acc;
        }, {});

        TARGET_GROUP_ORDER.forEach(targetGroup => {
            const groupItems = groupedByTargetGroup[targetGroup] || [];
            const stackKey = `${category}::${targetGroup}`;
            const stackExpanded = targetGroupViewEnabled && expandedBadgeStacks.has(stackKey);
            const categoryHasTargetGroup = allMarken
                .filter(marke => (marke.kategori || "Övrigt") === category)
                .some(marke => getTargetGroups(marke).includes(targetGroup));
            const targetGroupIsFilteredOut = !filters.targetGroup.includes("Alla") && !filters.targetGroup.includes(targetGroup);
            if (showMissingBadges && !categoryHasTargetGroup && !targetGroupIsFilteredOut) {
                groupItems.push({
                    isEmptyBadge: true,
                    malgrupp: [targetGroup]
                });
            }
            if (groupItems.length === 0) {
                return;
            }

            const slot = document.createElement("div");
            slot.className = "target-group-slot";
            const targetGroupLabel = document.createElement("h3");
            const targetGroupClass = {
                Familjescouter: "familjescouting",
                Spårare: "sparare",
                Upptäckare: "upptackare",
                Äventyrare: "aventyrare",
                Utmanare: "utmanare",
                Rover: "rover"
            }[targetGroup] || "default";
            targetGroupLabel.className = `target-group-label target-group-label--${targetGroupClass}`;
            targetGroupLabel.textContent = targetGroup;
            slot.appendChild(targetGroupLabel);

            const cards = document.createElement("div");
            cards.className = targetGroupViewEnabled && groupItems.length > 1
                ? `target-group-cards target-group-cards--stacked target-group-cards--${targetGroupClass}${stackExpanded ? " target-group-cards--expanded" : ""}`
                : "target-group-cards";
            const expandStack = () => {
                expandedBadgeStacks.add(stackKey);
                renderMarken(allMarken);
            };
            if (targetGroupViewEnabled && groupItems.length > 1 && !stackExpanded) {
                cards.setAttribute("role", "button");
                cards.setAttribute("tabindex", "0");
                cards.setAttribute("aria-label", `Visa alla ${groupItems.length} märken för ${targetGroup}`);
                cards.insertAdjacentHTML("beforeend", `<span class="stack-count" aria-hidden="true">${groupItems.length} märken</span>`);
                cards.addEventListener("click", expandStack);
                cards.addEventListener("keydown", event => {
                    if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        expandStack();
                    }
                });
            } else if (targetGroupViewEnabled && groupItems.length > 1 && stackExpanded) {
                const collapseStack = () => {
                    expandedBadgeStacks.delete(stackKey);
                    renderMarken(allMarken);
                };
                const collapseButton = document.createElement("button");
                collapseButton.className = "stack-collapse-button";
                collapseButton.type = "button";
                collapseButton.textContent = "Kollapsa trave";
                collapseButton.setAttribute("aria-label", `Kollapsa trave för ${targetGroup}`);
                collapseButton.addEventListener("click", event => {
                    event.stopPropagation();
                    collapseStack();
                });
                cards.appendChild(collapseButton);
            }

            groupItems.forEach(marke => {
                const card = document.createElement("div");
                card.className = marke.isEmptyBadge ? "badge badge--empty" : "badge";
                if (marke.isEmptyBadge) {
                    cards.appendChild(card);
                    return;
                }
                const badgePlannings = getBadgePlannings(marke.id);
                const hasLocalNote = Boolean(window.GTScoutNotes?.isLocalOnly?.(marke.id));
                card.innerHTML = `
                    ${marke.isCustom ? '<span class="activity-owner-badge activity-owner-badge--mine badge-owner-badge">Min kår</span>' : ""}
                    ${hasLocalNote ? '<span class="badge-note-local-badge badge-note-local-badge--card" title="Endast på den här enheten – delas inte med kåren">Lokal</span>' : ""}
                    <img src="${marke.bild}" alt="${marke.namn}">
                    <h3>${marke.namn}</h3>
                    <p>${formatTargetGroups(marke)}</p>
                    ${renderBadgePlanningSummary(badgePlannings)}
                `;
                card.addEventListener("click", event => {
                    if (cards.classList.contains("target-group-cards--stacked")
                        && !cards.classList.contains("target-group-cards--expanded")) {
                        event.stopPropagation();
                        expandStack();
                        return;
                    }
                    showPopup(marke);
                });
                cards.appendChild(card);
            });

            slot.appendChild(cards);
            badgeRow.appendChild(slot);
        });

        categoryGroup.appendChild(badgeRow);
        grid.appendChild(categoryGroup);
    });

    updateCategoryGridRows();
}

function updateCategoryGridRows() {
    const categoryGroups = [...grid.querySelectorAll(".category-group")];
    let currentRowTop = null;
    categoryGroups.forEach(categoryGroup => {
        const isNewRow = currentRowTop === null || categoryGroup.offsetTop !== currentRowTop;
        categoryGroup.classList.toggle("category-group--row-start", isNewRow);
        currentRowTop = categoryGroup.offsetTop;
    });
}

window.addEventListener("resize", updateCategoryGridRows);

function handleFilterChange() {
    filters.search = searchInput.value;
    filters.category = categoryFilter.value;
    filters.type = typeFilter.value;
    filters.program = programFilter.value;
    updateFilterCount();
    renderMarken(allMarken);
}

searchInput.addEventListener("input", handleFilterChange);
categoryFilter.addEventListener("change", handleFilterChange);
typeFilter.addEventListener("change", handleFilterChange);
programFilter.addEventListener("change", handleFilterChange);

const badgeCatalogLoaded = loadMarken();

function createPopup() {
    const popup = document.createElement("div");
    popup.id = "detailPopup";
    popup.className = "detail-popup hidden";

    popup.innerHTML = `
        <div class="detail-popup-content">
            <button class="close-popup" type="button">&times;</button>
            <div class="popup-body"></div>
        </div>
    `;

    popup.querySelector(".close-popup").addEventListener("click", () => {
        popup.classList.add("hidden");
    });

    popup.addEventListener("click", (event) => {
        if (event.target === popup) {
            popup.classList.add("hidden");
        }
    });

    document.body.appendChild(popup);
    return popup;
}

const popup = createPopup();

window.GTScoutNotes?.init({
    getBadges: async () => {
        await badgeCatalogLoaded;
        return allMarken;
    },
    onChange: () => {
        renderMarken(allMarken);
        if (activePopupBadge && !popup.classList.contains("hidden")) showPopup(activePopupBadge);
    }
});

window.GTScoutBadgePlacements?.init({
    onChange: () => {
        if (activePopupBadge && !popup.classList.contains("hidden")) showPopup(activePopupBadge);
    }
});

window.GTScoutShirtGuide?.init({
    getBadgeExamples: () => allMarken,
    getBadgeTargetGroups: getTargetGroups,
    onChange: () => {
        if (activePopupBadge && !popup.classList.contains("hidden")) showPopup(activePopupBadge);
    }
});

function createBadgeSharePopup() {
    const sharePopup = document.createElement("div");
    sharePopup.className = "detail-popup hidden";
    sharePopup.style.zIndex = "1450";
    sharePopup.innerHTML = `
        <div class="detail-popup-content">
            <button class="close-popup" type="button" aria-label="Stäng">&times;</button>
            <div class="popup-body">
                <h2>Dela märke</h2>
                <p>Alla som har länken kan visa märket.</p>
                <label class="modal-field">
                    <span>Länk</span>
                    <input class="badge-share-url" type="text" readonly aria-label="Länk till märket">
                </label>
                <p class="detail-planning-status badge-share-status" role="status"></p>
                <div class="modal-actions">
                    <button class="btn-primary badge-share-copy" type="button">Kopiera länk</button>
                    <button class="btn-secondary badge-share-close" type="button">Stäng</button>
                </div>
            </div>
        </div>
    `;
    const close = () => sharePopup.classList.add("hidden");
    sharePopup.querySelector(".close-popup").addEventListener("click", close);
    sharePopup.querySelector(".badge-share-close").addEventListener("click", close);
    sharePopup.addEventListener("click", event => {
        if (event.target === sharePopup) close();
    });
    sharePopup.querySelector(".badge-share-copy").addEventListener("click", async () => {
        const input = sharePopup.querySelector(".badge-share-url");
        const status = sharePopup.querySelector(".badge-share-status");
        input.select();
        try {
            await navigator.clipboard.writeText(input.value);
            status.textContent = "Länken har kopierats.";
        } catch {
            status.textContent = "Markera länken och kopiera den manuellt.";
        }
    });
    document.body.appendChild(sharePopup);
    return sharePopup;
}

const badgeSharePopup = createBadgeSharePopup();

async function shareBadge(marke) {
    const shareUrl = new URL("marken.html", window.location.href);
    shareUrl.searchParams.set("badge", marke.id);
    const input = badgeSharePopup.querySelector(".badge-share-url");
    const status = badgeSharePopup.querySelector(".badge-share-status");
    input.value = shareUrl.href;
    status.textContent = "";
    badgeSharePopup.classList.remove("hidden");
    input.select();
    try {
        await navigator.clipboard.writeText(shareUrl.href);
        status.textContent = "Länken har kopierats. Du kan också kopiera den manuellt.";
    } catch {
        status.textContent = "Markera länken och kopiera den manuellt.";
    }
}

let activePlanningBadge = null;

function createPlanningPickerPopup() {
    const picker = document.createElement("div");
    picker.className = "detail-popup hidden";
    picker.innerHTML = `
        <div class="detail-popup-content planning-picker-content">
            <button class="close-popup" type="button" aria-label="Stäng">&times;</button>
            <h2>Lägg märke i planering</h2>
            <label class="filter-field planning-picker-filter">
                <span>Målgrupp</span>
                <select class="planning-picker-target-filter" aria-label="Filtrera planeringar efter målgrupp"></select>
            </label>
            <div class="planning-picker-list"></div>
            <p class="detail-planning-status planning-picker-status" role="status"></p>
            <button class="btn-secondary planning-picker-create" type="button">Skapa ny planering</button>
        </div>
    `;
    picker.querySelector(".close-popup").addEventListener("click", () => picker.classList.add("hidden"));
    picker.addEventListener("click", event => {
        if (event.target === picker) picker.classList.add("hidden");
    });
    picker.querySelector(".planning-picker-create").addEventListener("click", () => createPlanningFromBadge(picker));
    document.body.appendChild(picker);
    return picker;
}

const planningPickerPopup = createPlanningPickerPopup();

let activeActivityPickerBadge = null;

function createActivityPickerPopup() {
    const picker = document.createElement("div");
    picker.className = "detail-popup hidden";
    picker.style.zIndex = "1550";
    picker.innerHTML = `
        <div class="detail-popup-content activity-picker-content">
            <button class="close-popup" type="button" aria-label="Stäng">&times;</button>
            <h2>Välj aktiviteter</h2>
            <p class="detail-note-warning activity-picker-status hidden" role="status"></p>
            <div class="picker-filters">
                <input type="search" class="activity-picker-search picker-search-input" placeholder="Sök aktivitet...">
                <select class="activity-picker-category" aria-label="Filtrera aktiviteter efter kategori"></select>
                <select class="activity-picker-kar" aria-label="Filtrera aktiviteter efter kår"></select>
            </div>
            <div class="activity-picker-list"></div>
            <div class="modal-actions modal-actions--split">
                <button class="btn-secondary activity-picker-create" type="button">Skapa aktivitet</button>
                <button class="btn-primary activity-picker-save" type="button">Uppdatera märke</button>
            </div>
        </div>
    `;
    picker.querySelector(".close-popup").addEventListener("click", () => picker.classList.add("hidden"));
    picker.addEventListener("click", event => {
        if (event.target === picker) picker.classList.add("hidden");
    });
    picker.querySelector(".activity-picker-search").addEventListener("input", () => renderActivityPickerList(picker));
    picker.querySelector(".activity-picker-category").addEventListener("change", () => renderActivityPickerList(picker));
    picker.querySelector(".activity-picker-kar").addEventListener("change", () => renderActivityPickerList(picker));
    picker.querySelector(".activity-picker-create").addEventListener("click", () => {
        if (!activeActivityPickerBadge) return;
        picker.classList.add("hidden");
        openCustomActivityPopup(activeActivityPickerBadge);
    });
    picker.querySelector(".activity-picker-save").addEventListener("click", () => {
        if (!activeActivityPickerBadge) return;
        const searchTerm = picker.querySelector(".activity-picker-search").value.trim().toLowerCase();
        const selectedCategory = picker.querySelector(".activity-picker-category").value || "Alla";
        const selectedKar = picker.querySelector(".activity-picker-kar").value || "Alla";
        const staticActivityIds = new Set(Array.isArray(activeActivityPickerBadge.aktiviteter) ? activeActivityPickerBadge.aktiviteter : []);
        const visibleActivityIds = new Set(allAktiviteter
            .filter(activity => selectedCategory === "Alla" || activity.kategori === selectedCategory)
            .filter(activity => isActivityVisibleForKarFilter(activity, selectedKar))
            .filter(activity => !searchTerm || `${activity.namn} ${activity.kategori || ""}`.toLowerCase().includes(searchTerm))
            .map(activity => activity.id));
        const checkedIds = new Set([...picker.querySelectorAll(".activity-picker-list input:checked")].map(input => input.value));
        visibleActivityIds.forEach(activityId => {
            if (staticActivityIds.has(activityId)) return;
            if (checkedIds.has(activityId)) addActivityToBadge(activeActivityPickerBadge, activityId);
            else removeActivityFromBadge(activeActivityPickerBadge, activityId);
        });
        picker.classList.add("hidden");
        showPopup(activeActivityPickerBadge);
    });
    document.body.appendChild(picker);
    return picker;
}

const activityPickerPopup = createActivityPickerPopup();

function addActivityToBadge(marke, activityId) {
    if (window.GTScoutActivities?.addBadgeActivityLink) {
        window.GTScoutActivities.addBadgeActivityLink(marke.id, activityId)
            .then(() => {
                allAktiviteter = window.GTScoutActivities.getAllActivities();
                if (activePopupBadge) showPopup(activePopupBadge);
            })
            .catch(error => {
                console.error("Kunde inte koppla aktivitet", error);
            });
        return true;
    }
    const links = loadCustomBadgeActivities();
    links[marke.id] = Array.isArray(links[marke.id]) ? links[marke.id] : [];
    if (getBadgeActivityIds(marke).includes(activityId)) return false;
    links[marke.id].push(activityId);
    localStorage.setItem(CUSTOM_BADGE_ACTIVITIES_STORAGE_KEY, JSON.stringify(links));
    return true;
}

function removeActivityFromBadge(marke, activityId) {
    if (window.GTScoutActivities?.removeBadgeActivityLink) {
        if (!window.GTScoutActivities.canEditBadgeLink(marke.id, activityId)) return false;
        window.GTScoutActivities.removeBadgeActivityLink(marke.id, activityId)
            .then(() => {
                allAktiviteter = window.GTScoutActivities.getAllActivities();
                if (activePopupBadge) showPopup(activePopupBadge);
            })
            .catch(error => {
                console.error("Kunde inte ta bort aktivitetskoppling", error);
            });
        return true;
    }
    const links = loadCustomBadgeActivities();
    if (!Array.isArray(links[marke.id])) return false;
    const index = links[marke.id].indexOf(activityId);
    if (index === -1) return false;
    links[marke.id].splice(index, 1);
    localStorage.setItem(CUSTOM_BADGE_ACTIVITIES_STORAGE_KEY, JSON.stringify(links));
    return true;
}

function populateActivityPickerCategories(picker) {
    const categorySelect = picker.querySelector(".activity-picker-category");
    const previousValue = categorySelect.value || "Alla";
    const categories = [...new Set(allAktiviteter.map(activity => activity.kategori).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b, "sv"));
    categorySelect.innerHTML = [
        '<option value="Alla">Alla kategorier</option>',
        ...categories.map(category => `<option value="${category}">${category}</option>`)
    ].join("");
    categorySelect.value = categories.includes(previousValue) ? previousValue : "Alla";
}

function renderActivityPickerList(picker) {
    if (!activeActivityPickerBadge) return;
    const searchTerm = picker.querySelector(".activity-picker-search").value.trim().toLowerCase();
    const selectedCategory = picker.querySelector(".activity-picker-category").value || "Alla";
    const selectedKar = picker.querySelector(".activity-picker-kar").value || "Alla";
    const staticActivityIds = new Set(Array.isArray(activeActivityPickerBadge.aktiviteter) ? activeActivityPickerBadge.aktiviteter : []);
    const linkedActivityIds = new Set(getBadgeActivityIds(activeActivityPickerBadge));
    const list = picker.querySelector(".activity-picker-list");
    const visibleActivities = allAktiviteter
        .filter(activity => selectedCategory === "Alla" || activity.kategori === selectedCategory)
        .filter(activity => isActivityVisibleForKarFilter(activity, selectedKar))
        .filter(activity => !searchTerm || `${activity.namn} ${activity.kategori || ""}`.toLowerCase().includes(searchTerm))
        .sort((a, b) => (a.kategori || "").localeCompare(b.kategori || "", "sv") || a.namn.localeCompare(b.namn, "sv"));
    list.innerHTML = visibleActivities.length > 0
        ? visibleActivities.map(activity => {
            const isStatic = staticActivityIds.has(activity.id);
            const isChecked = linkedActivityIds.has(activity.id);
            return `
            <label class="activity-picker-item">
                <input type="checkbox" value="${activity.id}" ${isChecked ? "checked" : ""} ${isStatic ? "disabled" : ""}>
                <span>${activity.kategori ? `<small class="activity-picker-category">${activity.kategori}</small>` : ""}${renderActivityOwnershipBadge(activity)}<small>${escapeHtml(getActivityOwnerLabel(activity))}</small><strong>${activity.namn}</strong>${formatActivityTime(activity) ? `<small>${formatActivityTime(activity)}</small>` : ""}${isStatic ? `<small>Fast kopplad</small>` : ""}</span>
                <button class="activity-info-button" type="button" data-activity-id="${activity.id}" title="Visa information" aria-label="Visa detaljer för ${activity.namn}">i</button>
            </label>
        `;
        }).join("")
        : '<p class="no-results">Inga aktiviteter matchar.</p>';
    list.querySelectorAll(".activity-info-button").forEach(button => {
        button.addEventListener("click", event => {
            event.preventDefault();
            event.stopPropagation();
            const activity = allAktiviteter.find(item => item.id === button.dataset.activityId);
            if (activity) showActivityPopup(activity);
        });
    });
}

function openActivityPicker(marke) {
    activeActivityPickerBadge = marke;
    activityPickerPopup.querySelector(".activity-picker-search").value = "";
    activityPickerPopup.querySelector(".activity-picker-status").textContent = "";
    populateActivityPickerCategories(activityPickerPopup);
    populateKarFilter(activityPickerPopup.querySelector(".activity-picker-kar"));
    const canWrite = window.GTScoutActivities?.canWrite?.();
    const status = activityPickerPopup.querySelector(".activity-picker-status");
    activityPickerPopup.querySelector(".activity-picker-create").classList.remove("hidden");
    activityPickerPopup.querySelector(".activity-picker-save").classList.remove("hidden");
    status.classList.toggle("hidden", Boolean(canWrite));
    if (!canWrite) {
        status.textContent = "Endast på den här enheten – aktivitetsvalet delas inte med kåren.";
    }
    renderActivityPickerList(activityPickerPopup);
    activityPickerPopup.classList.remove("hidden");
}

function addBadgeToPlanning(planning, badge) {
    planning.badges = Array.isArray(planning.badges) ? planning.badges : [];
    if (planning.badges.includes(badge.id)) return false;
    planning.badges.push(badge.id);
    return true;
}

function openPlanningPicker(marke) {
    activePlanningBadge = marke;
    const plannings = loadPlannings();
    const list = planningPickerPopup.querySelector(".planning-picker-list");
    const targetFilter = planningPickerPopup.querySelector(".planning-picker-target-filter");
    const status = planningPickerPopup.querySelector(".planning-picker-status");
    status.textContent = "";
    const targetGroups = [...new Set(plannings.map(planning => planning.level).filter(Boolean))];
    const targetGroupOrder = ["Familjescouter", "Spårare", "Upptäckare", "Äventyrare", "Utmanare", "Rover"];
    targetGroups.sort((a, b) => {
        const indexA = targetGroupOrder.indexOf(a);
        const indexB = targetGroupOrder.indexOf(b);
        return (indexA === -1 ? targetGroupOrder.length : indexA) - (indexB === -1 ? targetGroupOrder.length : indexB);
    });
    targetFilter.innerHTML = [
        '<option value="Alla">Alla målgrupper</option>',
        ...targetGroups.map(group => `<option value="${group}">${group}</option>`)
    ].join("");
    targetFilter.value = targetGroups.find(group => getTargetGroups(marke).includes(group)) || "Alla";

    const renderPlanningOptions = () => {
        const selectedTargetGroup = targetFilter.value;
        const visiblePlannings = plannings.filter(planning =>
            selectedTargetGroup === "Alla" || planning.level === selectedTargetGroup
        );
        list.innerHTML = visiblePlannings.length > 0
            ? visiblePlannings.map(planning => `
                <button class="planning-picker-option" type="button" data-planning-id="${planning.id}">
                    ${planning.name} (${planning.level})
                </button>
            `).join("")
            : plannings.length > 0
                ? "<p>Inga planeringar finns i den valda målgruppen.</p>"
                : "<p>Det finns inga planeringar ännu.</p>";

        list.querySelectorAll(".planning-picker-option").forEach(button => {
            button.addEventListener("click", () => {
                const planning = plannings.find(item => item.id === button.dataset.planningId);
                if (!planning || !activePlanningBadge) return;
                if (addBadgeToPlanning(planning, activePlanningBadge)) {
                    localStorage.setItem(PLANNING_STORAGE_KEY, JSON.stringify(plannings));
                    renderMarken(allMarken);
                    status.textContent = `Märket lades till i ${planning.name}.`;
                } else {
                    status.textContent = `Märket finns redan i ${planning.name}.`;
                }
            });
        });
    };

    targetFilter.onchange = renderPlanningOptions;
    renderPlanningOptions();
    planningPickerPopup.classList.remove("hidden");
}

function createPlanningFromBadge(picker) {
    if (!activePlanningBadge) return;
    const name = prompt("Namn på den nya planeringen:");
    if (!name || !name.trim()) return;
    const badgeTargetGroups = getTargetGroups(activePlanningBadge);
    let level = badgeTargetGroups[0] || "Ingen målgrupp";
    if (badgeTargetGroups.length > 1) {
        const selectedLevel = prompt(`Välj målgrupp (${badgeTargetGroups.join(", ")}):`, level);
        if (selectedLevel === null) return;
        if (!badgeTargetGroups.includes(selectedLevel.trim())) {
            alert("Välj en av märkets målgrupper.");
            return;
        }
        level = selectedLevel.trim();
    }
    const plannings = loadPlannings();
    if (plannings.some(planning => planning.name === name.trim() && planning.level === level)) {
        alert("Det finns redan en planering med det namnet i samma målgrupp.");
        return;
    }
    plannings.push({
        id: crypto.randomUUID(),
        name: name.trim(),
        level,
        badges: [activePlanningBadge.id],
        activities: []
    });
    localStorage.setItem(PLANNING_STORAGE_KEY, JSON.stringify(plannings));
    renderMarken(allMarken);
    picker.querySelector(".planning-picker-status").textContent = `Märket lades till i ${name.trim()}.`;
}

function createActivityPopup() {
    const activityPopup = document.createElement("div");
    activityPopup.id = "activityPopup";
    activityPopup.className = "detail-popup hidden";
    activityPopup.style.zIndex = "1450";
    activityPopup.innerHTML = `
        <div class="detail-popup-content activity-popup-content">
            <button class="close-popup" type="button" aria-label="Stäng">&times;</button>
            <div class="activity-popup-body"></div>
        </div>
    `;
    activityPopup.querySelector(".close-popup").addEventListener("click", () => activityPopup.classList.add("hidden"));
    activityPopup.addEventListener("click", event => {
        if (event.target === activityPopup) activityPopup.classList.add("hidden");
    });
    document.body.appendChild(activityPopup);
    return activityPopup;
}

const activityPopup = createActivityPopup();

let activeCustomActivityBadge = null;
let activeCustomActivityId = null;
let activeActivityBadge = null;

function createEditActivitiesPopup() {
    const modal = document.createElement("div");
    modal.id = "editActivitiesModal";
    modal.className = "modal hidden";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-labelledby", "editActivitiesTitle");
    modal.innerHTML = `
        <div class="modal-content modal-content--wide">
            <button class="close-popup" type="button" aria-label="Stäng">&times;</button>
            <h2 id="editActivitiesTitle">Hantera aktiviteter</h2>
            <select id="editActivitiesCategory" aria-label="Filtrera aktiviteter efter kategori"></select>
            <select id="editActivitiesKarFilter" aria-label="Filtrera aktiviteter efter kår"></select>
            <p class="edit-activities-warning detail-note-warning hidden">Endast på den här enheten – ändringarna delas inte med kåren.</p>
            <div id="editActivitiesList" class="activity-management-list"></div>
            <div class="modal-actions"><button id="createActivityBtn" class="btn-secondary" type="button">Skapa aktivitet</button></div>
        </div>
    `;
    modal.querySelector(".close-popup").addEventListener("click", () => modal.classList.add("hidden"));
    modal.addEventListener("click", event => {
        if (event.target === modal) modal.classList.add("hidden");
    });
    document.body.appendChild(modal);
    return modal;
}

const editActivitiesModal = createEditActivitiesPopup();

function getActivityCategories(activity) {
    if (activity.kategori) return [activity.kategori];
    const categories = allMarken
        .filter(marke => getBadgeActivityIds(marke).includes(activity.id))
        .map(marke => marke.kategori || "Övrigt");
    return categories.length > 0 ? [...new Set(categories)] : ["Övrigt"];
}

function populateEditActivitiesCategories() {
    const select = editActivitiesModal.querySelector("#editActivitiesCategory");
    if (!select) return;
    const previousValue = select.value || "Alla";
    const categories = [...new Set(allAktiviteter
        .flatMap(getActivityCategories))]
        .sort((a, b) => a.localeCompare(b, "sv"));

    select.innerHTML = [
        '<option value="Alla">Alla kategorier</option>',
        ...categories.map(category => `<option value="${category}">${category}</option>`)
    ].join("");
    select.value = categories.includes(previousValue) ? previousValue : "Alla";
}

function renderEditActivitiesList() {
    const selectedCategory = editActivitiesModal.querySelector("#editActivitiesCategory")?.value || "Alla";
    const selectedKar = editActivitiesModal.querySelector("#editActivitiesKarFilter")?.value || "Alla";
    const list = editActivitiesModal.querySelector("#editActivitiesList");
    if (!list) return;

    const activities = allAktiviteter
        .filter(activity => selectedCategory === "Alla" || getActivityCategories(activity).includes(selectedCategory))
        .filter(activity => isActivityVisibleForKarFilter(activity, selectedKar))
        .sort((a, b) => {
            const editableDifference = Number(canEditActivity(b)) - Number(canEditActivity(a));
            if (editableDifference) return editableDifference;
            const categoryA = getActivityCategories(a).join(", ");
            const categoryB = getActivityCategories(b).join(", ");
            return categoryA.localeCompare(categoryB, "sv") || a.namn.localeCompare(b.namn, "sv");
        });

    list.innerHTML = activities.length > 0
        ? activities.map(activity => `
            <div class="activity-management-item">
                <div>
                    <small class="activity-picker-category">${getActivityCategories(activity).join(", ")}</small>
                    ${renderActivityOwnershipBadge(activity)}
                    <small>${escapeHtml(getActivityOwnerLabel(activity))}</small>
                    <strong>${activity.namn}</strong>
                    <div class="activity-management-time-row">
                        <small>${formatActivityTime(activity) || "Ingen tidsangivelse"}</small>
                        <div class="activity-linked-badge-list activity-management-badge-list" aria-label="Märken kopplade till aktiviteten">
                            ${getBadgesForActivity(activity.id)
                                .map(marke => `<span class="activity-management-badge-item"><span class="activity-management-dot" aria-hidden="true">·</span><img src="${escapeHtml(marke.bild)}" alt="${escapeHtml(marke.namn)}" title="${escapeHtml(marke.namn)}" class="activity-linked-badge-icon"></span>`)
                                .join("")}
                        </div>
                    </div>
                </div>
                <div class="activity-management-actions">
                    <button class="activity-info-button" type="button" data-activity-id="${activity.id}" title="Visa information" aria-label="Visa information om ${activity.namn}">i</button>
                    ${canEditActivity(activity)
                        ? `<button class="btn-secondary edit-managed-activity" type="button" data-activity-id="${activity.id}">Redigera</button>
                    ${canDeleteActivity(activity) ? `<button class="btn-danger delete-managed-activity" type="button" data-activity-id="${activity.id}" aria-label="Radera ${activity.namn}">Radera</button>` : ""}`
                        : "<small>Läsläge</small>"}
                </div>
            </div>
        `).join("")
        : '<p class="no-results">Inga aktiviteter matchar filtret.</p>';

    list.querySelectorAll(".activity-info-button").forEach(button => {
        button.addEventListener("click", () => {
            const activity = allAktiviteter.find(item => item.id === button.dataset.activityId);
            if (!activity) return;
            showActivityPopup(activity);
        });
    });

    list.querySelectorAll(".edit-managed-activity").forEach(button => {
        button.addEventListener("click", () => {
            const activity = allAktiviteter.find(item => item.id === button.dataset.activityId);
            if (!activity) return;
            editActivitiesModal.classList.add("hidden");
            openCustomActivityPopup(null, activity);
        });
    });
    list.querySelectorAll(".delete-managed-activity").forEach(button => {
        button.addEventListener("click", () => {
            const activity = allAktiviteter.find(item => item.id === button.dataset.activityId);
            if (activity) deleteCustomActivity(activity, editActivitiesModal);
        });
    });
}

function createEditActivitiesMenuAction() {
    const actionButton = document.getElementById("editActivitiesBtn");
    if (!actionButton || actionButton.tagName === "A") return;

    const syncVisibility = () => {
        actionButton.classList.remove("hidden");
    };
    syncVisibility();
    window.GTScoutAuth?.onChange(syncVisibility);

    actionButton.addEventListener("click", () => {
        siteMenuDropdown?.classList.add("hidden");
        siteMenuBtn?.setAttribute("aria-expanded", "false");
        populateEditActivitiesCategories();
        populateKarFilter(editActivitiesModal.querySelector("#editActivitiesKarFilter"));
        editActivitiesModal.querySelector(".edit-activities-warning")?.classList.toggle("hidden", Boolean(window.GTScoutActivities?.canWrite?.()));
        renderEditActivitiesList();
        editActivitiesModal.classList.remove("hidden");
    });

    editActivitiesModal.querySelector("#editActivitiesCategory")?.addEventListener("change", renderEditActivitiesList);
    editActivitiesModal.querySelector("#editActivitiesKarFilter")?.addEventListener("change", renderEditActivitiesList);
    editActivitiesModal.querySelector("#createActivityBtn")?.addEventListener("click", () => {
        editActivitiesModal.classList.add("hidden");
        openCustomActivityPopup(null);
    });
}

function createCustomActivityPopup() {
    const popup = document.createElement("div");
    popup.className = "detail-popup hidden";
    popup.innerHTML = `
        <div class="detail-popup-content custom-activity-popup-content">
            <button class="close-popup" type="button" aria-label="Stäng">&times;</button>
            <h2 class="custom-activity-title">Skapa egen aktivitet</h2>
            <p class="custom-activity-warning detail-note-warning hidden">Endast på den här enheten – aktiviteten delas inte med kåren.</p>
            <label class="modal-field"><span>Kategori</span><input class="custom-activity-category" type="text" list="customActivityCategories" placeholder="Välj eller skriv en kategori"></label>
            <datalist id="customActivityCategories"></datalist>
            <label class="modal-field"><span>Namn</span><input class="custom-activity-name" type="text" required></label>
            <label class="modal-field"><span>Beskrivning</span><textarea class="custom-activity-description" rows="3"></textarea></label>
            <label class="modal-field"><span>Tid</span><input class="custom-activity-time" type="text" placeholder="t.ex. 20 minuter eller en kväll"></label>
            <label class="modal-field"><span>Material, ett per rad</span><textarea class="custom-activity-material" rows="3"></textarea></label>
            <label class="modal-field"><span>Genomförande</span><textarea class="custom-activity-instructions" rows="4"></textarea></label>
            <p class="custom-activity-status detail-planning-status" role="status"></p>
            <div class="modal-actions modal-actions--split">
                <button class="btn-danger delete-custom-activity" type="button" hidden>Radera</button>
                <button class="btn-primary save-custom-activity" type="button">Spara aktivitet</button>
            </div>
        </div>
    `;
    popup.querySelector(".close-popup").addEventListener("click", () => popup.classList.add("hidden"));
    popup.addEventListener("click", event => {
        if (event.target === popup) popup.classList.add("hidden");
    });
    popup.querySelector(".save-custom-activity").addEventListener("click", () => saveCustomActivity(popup));
    popup.querySelector(".delete-custom-activity").addEventListener("click", () => {
        const activity = allAktiviteter.find(item => item.id === activeCustomActivityId);
        if (activity) deleteCustomActivity(activity, popup);
    });
    document.body.appendChild(popup);
    return popup;
}

const customActivityPopup = createCustomActivityPopup();

function openCustomActivityPopup(marke, activity = null, copy = false) {
    activeCustomActivityBadge = marke;
    activeCustomActivityId = activity && !copy ? activity.id : null;
    const categories = [...new Set([
        ...allMarken.map(item => item.kategori),
        ...allAktiviteter.map(item => item.kategori)
    ].filter(Boolean))].sort((a, b) => a.localeCompare(b, "sv"));
    customActivityPopup.querySelector("#customActivityCategories").innerHTML = categories
        .map(category => `<option value="${category}"></option>`)
        .join("");
    customActivityPopup.querySelector(".custom-activity-title").textContent = copy ? "Kopiera aktivitet till min kår" : activity ? "Redigera aktivitet" : "Skapa egen aktivitet";
    customActivityPopup.querySelector(".custom-activity-warning").classList.toggle("hidden", Boolean(window.GTScoutActivities?.canWrite?.()));
    customActivityPopup.querySelector(".save-custom-activity").textContent = copy ? "Spara som ny aktivitet" : activity ? "Spara ändringar" : "Spara aktivitet";
    customActivityPopup.querySelector(".delete-custom-activity").hidden = !activity || !canDeleteActivity(activity);
    customActivityPopup.querySelector(".custom-activity-name").value = activity?.namn || "";
    customActivityPopup.querySelector(".custom-activity-description").value = activity?.beskrivning || "";
    customActivityPopup.querySelector(".custom-activity-category").value = activity?.kategori || marke?.kategori || "";
    customActivityPopup.querySelector(".custom-activity-time").value = activity?.tid || "";
    customActivityPopup.querySelector(".custom-activity-material").value = Array.isArray(activity?.material) ? activity.material.join("\n") : "";
    customActivityPopup.querySelector(".custom-activity-instructions").value = activity?.genomforande || "";
    customActivityPopup.querySelector(".custom-activity-status").textContent = "";
    customActivityPopup.classList.remove("hidden");
    customActivityPopup.querySelector(".custom-activity-name").focus();
}

async function saveCustomActivity(popup) {
    const nameInput = popup.querySelector(".custom-activity-name");
    const name = nameInput.value.trim();
    if (!name) {
        nameInput.focus();
        return;
    }
    const existingActivity = allAktiviteter.find(item => item.id === activeCustomActivityId);
    const category = popup.querySelector(".custom-activity-category").value.trim();
    const activity = {
        id: activeCustomActivityId || `egen-${crypto.randomUUID()}`,
        namn: name,
        kategori: category || existingActivity?.kategori || activeCustomActivityBadge?.kategori || "Övrigt",
        beskrivning: popup.querySelector(".custom-activity-description").value.trim(),
        tid: popup.querySelector(".custom-activity-time").value.trim(),
        material: popup.querySelector(".custom-activity-material").value
            .split(/\r?\n/)
            .map(item => item.trim())
            .filter(Boolean),
        genomforande: popup.querySelector(".custom-activity-instructions").value.trim()
    };

    try {
        const savedActivity = await window.GTScoutActivities.saveActivity(activity);
        if (!activeCustomActivityId && activeCustomActivityBadge) {
            await window.GTScoutActivities.addBadgeActivityLink(activeCustomActivityBadge.id, savedActivity.id);
        }
        allAktiviteter = window.GTScoutActivities.getAllActivities();
        popup.classList.add("hidden");
    } catch (error) {
        popup.querySelector(".custom-activity-status").textContent = error.message || "Kunde inte spara aktivitet.";
        return;
    }

    if (!editActivitiesModal.classList.contains("hidden")) {
        populateEditActivitiesCategories();
        renderEditActivitiesList();
    }
    if (activeCustomActivityBadge) showPopup(activeCustomActivityBadge);
}

function showActivityPopup(activity) {
    const linkedBadges = getBadgesForActivity(activity.id);
    const linkedBadgeNames = linkedBadges.map(marke => marke.namn).join(", ");
    const material = Array.isArray(activity.material) ? activity.material : [];
    activityPopup.querySelector(".activity-popup-body").innerHTML = `
        ${activity.kategori ? `<p class="activity-popup-category">${activity.kategori}</p>` : ""}
        <h2>${activity.namn}</h2>
        ${activity.beskrivning ? `<p>${renderLinkedText(activity.beskrivning)}</p>` : ""}
        <p><strong>Kår:</strong> ${escapeHtml(getActivityOwnerLabel(activity))}</p>
        ${formatActivityTime(activity) ? `<p><strong>Tid:</strong> ${formatActivityTime(activity)}</p>` : ""}
        ${material.length > 0 ? `<div><strong>Material:</strong><ul>${material.map(item => `<li>${item}</li>`).join("")}</ul></div>` : ""}
        ${activity.genomforande ? `<div><strong>Genomförande:</strong><p>${renderLinkedText(activity.genomforande)}</p></div>` : ""}
        ${linkedBadges.length > 0 ? `
            <div class="activity-linked-badges">
                <p><strong>Kopplad till märken:</strong> ${escapeHtml(linkedBadgeNames)}</p>
                <div class="activity-linked-badge-list" aria-label="Märken kopplade till aktiviteten">
                    ${linkedBadges.map(marke => `<img src="${escapeHtml(marke.bild)}" alt="${escapeHtml(marke.namn)}" title="${escapeHtml(marke.namn)}" class="activity-linked-badge-icon">`).join("")}
                </div>
            </div>
        ` : ""}
        ${canEditActivity(activity) || (window.GTScoutActivities?.canWrite?.() && activity?.kar_id && !canEditActivity(activity)) ? `
            <div class="activity-popup-actions">
                ${canEditActivity(activity) ? `<button class="btn-secondary edit-custom-activity" type="button">Redigera</button>
                ${canDeleteActivity(activity) ? '<button class="btn-danger delete-custom-activity" type="button">Radera</button>' : ""}` : `<button class="btn-secondary copy-custom-activity" type="button">Kopiera till min kår</button>`}
            </div>
        ` : ""}
    `;
    const editButton = activityPopup.querySelector(".edit-custom-activity");
    if (editButton) {
        editButton.addEventListener("click", () => {
            const badge = getBadgesForActivity(activity.id)[0];
            if (badge) {
                activityPopup.classList.add("hidden");
                openCustomActivityPopup(badge, activity);
            }
        });
    }
    const copyButton = activityPopup.querySelector(".copy-custom-activity");
    if (copyButton) {
        copyButton.addEventListener("click", () => {
            activityPopup.classList.add("hidden");
            openCustomActivityPopup(null, activity, true);
        });
    }
    const deleteButton = activityPopup.querySelector(".delete-custom-activity");
    if (deleteButton) deleteButton.addEventListener("click", () => deleteCustomActivity(activity));
    activityPopup.classList.remove("hidden");
}

async function deleteCustomActivity(activity, sourcePopup = null) {
    if (!canDeleteActivity(activity)) return;
    if (!confirm(`Radera aktiviteten "${activity.namn}"?`)) return;
    try {
        await window.GTScoutActivities.deleteActivity(activity.id);
    } catch (error) {
        console.error("Kunde inte radera aktivitet", error);
        return;
    }
    const plannings = loadPlannings().map(planning => ({
        ...planning,
        activities: Array.isArray(planning.activities)
            ? planning.activities.filter(activityId => activityId !== activity.id)
            : []
    }));
    localStorage.setItem(PLANNING_STORAGE_KEY, JSON.stringify(plannings));
    allAktiviteter = window.GTScoutActivities.getAllActivities();
    activityPopup.classList.add("hidden");
    sourcePopup?.classList.add("hidden");
    if (sourcePopup === customActivityPopup) {
        populateEditActivitiesCategories();
        renderEditActivitiesList();
        editActivitiesModal.classList.remove("hidden");
    }
    renderMarken(allMarken);
    if (activeActivityBadge) showPopup(activeActivityBadge);
}

function getCategoryIconPaths(marke) {
    const iconMap = {
        "familjescouter": "./images/icons/familjescout.png",
        "spårare": "./images/icons/sparare.png",
        "upptäckare": "./images/icons/upptackare.png",
        "äventyrare": "./images/icons/aventyrare.png",
        "utmanare": "./images/icons/utmanare.png",
        "rover": "./images/icons/rover.png"
    };

    return getTargetGroups(marke)
        .map(targetGroup => ({
            targetGroup,
            iconPath: iconMap[targetGroup.toLowerCase()] || ""
        }))
        .filter(item => item.iconPath);
}

function showPopup(marke) {
    activePopupBadge = marke;
    const isCustomBadge = Boolean(marke.isCustom);
    const badgePlacementSync = window.GTScoutBadgePlacements;
    const shirtGuideSync = window.GTScoutShirtGuide;
    const karPlacement = badgePlacementSync?.getPlacement(marke.id) || "";
    const placementLoadError = badgePlacementSync?.getLoadError();
    const placementIsLoading = Boolean(badgePlacementSync?.canWrite()
        && !badgePlacementSync.isLoaded()
        && !placementLoadError);
    const canEditPlacement = Boolean(badgePlacementSync?.canWrite()
        && badgePlacementSync.isLoaded());
    const canAdministerBadge = Boolean(window.GTScoutBadges?.canEditBadge?.(marke));
    const disabledAdminAction = canAdministerBadge
        ? ""
        : ' disabled aria-disabled="true" title="Endast kårens administratör kan ändra kårmärket"';
    const body = popup.querySelector(".popup-body");
    const formatCriterion = value => String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;")
        .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
        .replace(/\n/g, "<br>");
    const criteriaList = marke.kriterier
        ? marke.kriterier.map(k => `<li>${formatCriterion(k)}</li>`).join("")
        : "";
    const categoryIcons = getCategoryIconPaths(marke);
    const targetGroups = formatTargetGroups(marke);
    const badgePlannings = getBadgePlannings(marke.id);
    const badgeNote = loadBadgeNotes()[marke.id] || "";
    const allBadgeActivities = getActivitiesForBadge(marke);
    const activities = allBadgeActivities.filter(activity => isActivityVisibleForKarFilter(activity, badgeActivityKarFilter));
    const staticActivityIds = new Set(Array.isArray(marke.aktiviteter) ? marke.aktiviteter : []);
    const canManageActivities = Boolean(window.GTScoutActivities?.addBadgeActivityLink);
    const activitySection = `
        <div class="detail-activities">
            <strong>Aktiviteter:</strong>
            ${allBadgeActivities.length > 0 ? '<select class="badge-activity-kar-filter" aria-label="Filtrera aktiviteter efter kår"></select>' : ""}
            <div class="activity-list">
                ${activities.length > 0
                    ? activities.map(activity => `
                        <div class="activity-item">
                                <span class="activity-item-name">${renderActivityOwnershipBadge(activity)}<strong>${activity.namn}</strong>${formatActivityTime(activity) ? `<small>${formatActivityTime(activity)}</small>` : ""}</span>
                            <button class="activity-info-button" type="button" data-activity-id="${activity.id}" aria-label="Visa detaljer för ${activity.namn}">i</button>
                            ${(!staticActivityIds.has(activity.id) && canEditBadgeActivityLink(marke, activity.id)) ? `<button class="remove-activity-btn" type="button" data-activity-id="${activity.id}" title="Ta bort ${activity.namn}" aria-label="Ta bort ${activity.namn}">&times;</button>` : ""}
                        </div>
                    `).join("")
                    : `<p>${allBadgeActivities.length > 0 ? "Inga aktiviteter matchar filtret." : "Inga aktiviteter tillagda."}</p>`}
            </div>
            ${canManageActivities ? '<button id="addExistingActivityBtn" class="btn-secondary" type="button">Aktivitet</button>' : ''}
        </div>
    `;
    const planningStatus = badgePlannings.length > 0
        ? `
            <div class="detail-planning-status detail-planning-status--active">
                <strong>Finns i planering:</strong>
                <div class="detail-planning-list">
                    ${badgePlannings.map(planning => {
                        const iconPath = getPlanningIconPath(planning.level);
                        return `
                            <span class="detail-planning-item">
                                ${iconPath ? `<img src="${iconPath}" alt="${planning.level}">` : ""}
                                <span>${planning.name}</span>
                            </span>
                        `;
                    }).join("")}
                </div>
            </div>
        `
        : "";

    body.innerHTML = `
        ${isCustomBadge ? '<span class="activity-owner-badge activity-owner-badge--mine badge-popup-owner-badge">Min kår</span>' : ""}
        <div class="detail-popup-top badge-detail-top">
            <div class="detail-image-row">
                <img
                    src="${marke.bild}"
                    alt="${marke.namn}"
                    class="detail-image">
            </div>
            ${categoryIcons.length > 0 ? `
                <div class="detail-category-icons" aria-label="Målgrupper: ${targetGroups}">
                    ${categoryIcons.map(({ targetGroup, iconPath }) => `<img src="${iconPath}" alt="${targetGroup}" class="detail-category-icon">`).join("")}
                </div>
            ` : ""}
        </div>

        <p class="badge-detail-type"><span class="visually-hidden">Märkestyp: </span>${escapeHtml(marke.Typ || marke.typ || "Intressemärke")}</p>
        <div class="detail-popup-header">
            <h2>${marke.namn}</h2>
            <button id="shareBadgeBtn" class="btn-secondary badge-share-icon-btn" type="button" aria-label="Dela märke" title="Dela märke"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M18,16.08C17.24,16.08 16.54,16.38 16,16.85L8.91,12.74C8.96,12.5 9,12.25 9,12C9,11.75 8.96,11.5 8.91,11.26L15.92,7.17C16.47,7.66 17.2,7.97 18,7.97C19.66,7.97 21,6.63 21,4.97C21,3.31 19.66,1.97 18,1.97C16.34,1.97 15,3.31 15,4.97C15,5.22 15.04,5.47 15.09,5.71L8.08,9.8C7.53,9.31 6.8,9 6,9C4.34,9 3,10.34 3,12C3,13.66 4.34,15 6,15C6.8,15 7.53,14.69 8.08,14.2L15.17,18.31C15.12,18.54 15,18.77 15,19C15,20.66 16.34,22 18,22C19.66,22 21,20.66 21,19C21,17.34 19.66,16.08 18,16.08Z" /></svg></button>
        </div>
        <div class="detail-text">
            ${marke.inledning ? `<p class="detail-introduction">${formatCriterion(marke.inledning)}</p>` : ""}
            <div class="detail-category-row">
                <p><strong>Kategori:</strong> ${marke.kategori}</p>
            </div>
            
            ${criteriaList ? `
                <div class="detail-criteria">
                    <strong>Kriterier:</strong>
                    <ul>${criteriaList}</ul>
                </div>
            ` : ""}
            ${activitySection}
            <p><strong>Målgrupp:</strong> ${targetGroups}</p>
            <p><strong>Program:</strong> ${(Array.isArray(marke.program) ? marke.program : [marke.program || "Båda"]).join(", ")}</p>
            ${planningStatus}
            ${badgeNote ? `
                <div class="detail-note">
                    <strong>Anteckning:</strong>
                    ${window.GTScoutNotes?.isLocalOnly?.(marke.id) ? '<span class="badge-note-local-badge" title="Endast på den här enheten – delas inte med kåren">Lokal</span>' : ""}
                    <p id="badgeNoteDisplay" class="detail-note-display"></p>
                </div>
            ` : ""}
            <button id="editBadgeNoteBtn" class="btn-secondary detail-note-button" type="button">
                ${badgeNote ? "Redigera anteckning" : "Lägg till anteckning"}
            </button>
            <div class="detail-planning-actions">
                <button id="addBadgeToPlanningBtn" class="btn-primary" type="button">Lägg till i planering</button>
                ${isCustomBadge ? `
                    <div class="detail-admin-actions">
                        <button id="editCustomBadgeBtn" class="btn-secondary" type="button"${disabledAdminAction}>Redigera märke</button>
                        <button id="deleteCustomBadgeBtn" class="btn-danger" type="button"${disabledAdminAction}>Ta bort märke</button>
                    </div>
                ` : ""}
            </div>
            ${renderBadgePlacement(
                marke.rekommenderadPlacering,
                karPlacement,
                canEditPlacement,
                placementLoadError,
                placementIsLoading,
                Boolean(shirtGuideSync?.hasGuide())
            )}
        </div>
    `;
    if (badgeNote) popup.querySelector("#badgeNoteDisplay").innerHTML = renderLinkedText(badgeNote);
    const badgeActivityKarFilterSelect = popup.querySelector(".badge-activity-kar-filter");
    if (badgeActivityKarFilterSelect) {
        populateKarFilter(badgeActivityKarFilterSelect);
        badgeActivityKarFilterSelect.value = badgeActivityKarFilter;
        badgeActivityKarFilterSelect.addEventListener("change", () => {
            badgeActivityKarFilter = badgeActivityKarFilterSelect.value;
            showPopup(marke);
        });
    }
    popup.querySelector("#editBadgeNoteBtn").addEventListener("click", () => openNotePopup(marke));
    popup.querySelector("#shareBadgeBtn").addEventListener("click", () => shareBadge(marke));
    popup.querySelector("#showShirtGuideBtn")?.addEventListener("click", async event => {
        const button = event.currentTarget;
        button.disabled = true;
        try {
            await shirtGuideSync.openGuide();
        } catch (error) {
            alert(error.message || "Kårens skjortbild kunde inte visas.");
        } finally {
            button.disabled = false;
        }
    });
    popup.querySelector("#addExistingActivityBtn")?.addEventListener("click", () => openActivityPicker(marke));
    popup.querySelector("#addBadgeToPlanningBtn").addEventListener("click", () => openPlanningPicker(marke));
    popup.querySelector("#editCustomBadgeBtn")?.addEventListener("click", () => {
        popup.classList.add("hidden");
        window.GTScoutBadges.openEditDialog(marke);
    });
    popup.querySelector("#retryBadgePlacementBtn")?.addEventListener("click", event => {
        event.currentTarget.disabled = true;
        badgePlacementSync.reload();
    });
    popup.querySelector("#toggleBadgePlacementEditorBtn")?.addEventListener("click", event => {
        const button = event.currentTarget;
        const form = popup.querySelector("#badgePlacementForm");
        const isExpanded = button.getAttribute("aria-expanded") === "true";
        form.classList.toggle("hidden", isExpanded);
        button.setAttribute("aria-expanded", String(!isExpanded));
        if (!isExpanded) popup.querySelector("#badgePlacementInput").focus();
    });
    const badgePlacementForm = popup.querySelector("#badgePlacementForm");
    if (badgePlacementForm) {
        badgePlacementForm.addEventListener("submit", async event => {
            event.preventDefault();
            const input = popup.querySelector("#badgePlacementInput");
            const status = popup.querySelector("#badgePlacementStatus");
            const submit = badgePlacementForm.querySelector("button[type='submit']");
            submit.disabled = true;
            status.textContent = "Sparar...";
            try {
                await badgePlacementSync.savePlacement(marke.id, input.value);
                status.textContent = "Placeringen har sparats.";
            } catch (error) {
                status.textContent = error.message || "Placeringen kunde inte sparas.";
                submit.disabled = false;
            }
        });
        popup.querySelector("#clearBadgePlacementBtn")?.addEventListener("click", async () => {
            const status = popup.querySelector("#badgePlacementStatus");
            const clearButton = popup.querySelector("#clearBadgePlacementBtn");
            clearButton.disabled = true;
            status.textContent = "Tar bort...";
            try {
                await badgePlacementSync.savePlacement(marke.id, "");
                status.textContent = "Kårens placering har tagits bort.";
            } catch (error) {
                status.textContent = error.message || "Placeringen kunde inte tas bort.";
                clearButton.disabled = false;
            }
        });
    }
    popup.querySelector("#deleteCustomBadgeBtn")?.addEventListener("click", async () => {
        if (!confirm(`Ta bort märket "${marke.namn}"? Märket tas bort från biblioteket men behålls i befintliga planeringar.`)) return;
        try {
            await window.GTScoutBadges.deleteBadge(marke);
            activePopupBadge = null;
            popup.classList.add("hidden");
        } catch (error) {
            alert(error.message || "Märket kunde inte tas bort.");
        }
    });
    popup.querySelectorAll(".remove-activity-btn").forEach(button => {
        button.addEventListener("click", () => {
            removeActivityFromBadge(marke, button.dataset.activityId);
            showPopup(marke);
        });
    });
    popup.querySelectorAll(".activity-info-button").forEach(button => {
        button.addEventListener("click", () => {
            const activity = allAktiviteter.find(item => item.id === button.dataset.activityId);
            if (activity) {
                activeActivityBadge = marke;
                showActivityPopup(activity);
            }
        });
    });
    popup.classList.remove("hidden");
}

window.addEventListener("storage", event => {
    if (event.key === PLANNING_STORAGE_KEY && activePopupBadge && !popup.classList.contains("hidden")) {
        showPopup(activePopupBadge);
    }
});

createEditActivitiesMenuAction();

window.GTScoutAuth?.onChange(() => {
    if (allMarken.length > 0) {
        renderMarken(allMarken);
        if (activePopupBadge && !popup.classList.contains("hidden")) {
            showPopup(activePopupBadge);
        }
    }
});

window.GTScoutActivities?.init({
    onChange: () => {
        allAktiviteter = window.GTScoutActivities.getAllActivities();
        if (allMarken.length > 0) {
            renderMarken(allMarken);
            if (activePopupBadge && !popup.classList.contains("hidden")) {
                showPopup(activePopupBadge);
            }
        }
    }
});

window.GTScoutBadges?.init({
    getAvailableTypes: () => [...baseMarken, ...window.GTScoutBadges.getAllBadges()]
        .map(marke => marke.Typ || marke.typ)
        .filter(Boolean),
    getAvailableCategories: () => [...baseMarken, ...window.GTScoutBadges.getAllBadges()]
        .map(marke => marke.kategori)
        .filter(Boolean),
    onChange: () => {
        if (baseMarken.length === 0) return;
        allMarken = [...baseMarken, ...window.GTScoutBadges.getAllBadges()];
        renderMarken(allMarken);
        openSharedBadgeFromUrl();
    }
});
