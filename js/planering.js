const STORAGE_KEY = "gtscout_planering";
const BADGE_NOTES_STORAGE_KEY = "gtscout_badge_notes";
const CUSTOM_ACTIVITIES_STORAGE_KEY = "gtscout_custom_activities";
const CUSTOM_BADGE_ACTIVITIES_STORAGE_KEY = "gtscout_custom_badge_activities";
const SHOW_ACTIVITIES_STORAGE_KEY = "gtscout_show_activities";
const SHOW_MEETINGS_STORAGE_KEY = "gtscout_show_meetings";
const MEETING_SECTION_STATUS_STORAGE_KEY = "gtscout_meeting_section_status";
const ARRANGEMENT_DEPARTMENTS = ["Familjescouter", "Spårare", "Upptäckare", "Äventyrare", "Utmanare", "Rover", "Ledare"];

function getMeetingSectionStatusKey(groupId, meetingId) {
    return `${groupId}:${meetingId}`;
}

function loadMeetingSectionStatuses() {
    try {
        const statuses = JSON.parse(localStorage.getItem(MEETING_SECTION_STATUS_STORAGE_KEY));
        return statuses && typeof statuses === "object" && !Array.isArray(statuses) ? statuses : {};
    } catch {
        return {};
    }
}

function getMeetingSectionStatuses(groupId, meetingId) {
    const statuses = loadMeetingSectionStatuses();
    const meetingStatuses = statuses[getMeetingSectionStatusKey(groupId, meetingId)];
    return meetingStatuses && typeof meetingStatuses === "object" ? meetingStatuses : {};
}

function toggleMeetingSectionStatus(groupId, meetingId, sectionKey) {
    const statuses = loadMeetingSectionStatuses();
    const meetingKey = getMeetingSectionStatusKey(groupId, meetingId);
    const meetingStatuses = statuses[meetingKey] && typeof statuses[meetingKey] === "object"
        ? statuses[meetingKey]
        : {};
    meetingStatuses[sectionKey] = !meetingStatuses[sectionKey];
    statuses[meetingKey] = meetingStatuses;
    localStorage.setItem(MEETING_SECTION_STATUS_STORAGE_KEY, JSON.stringify(statuses));
    return Boolean(meetingStatuses[sectionKey]);
}

const DEFAULT_PLANNINGS_FALLBACK = [
    {
        level: "Familjescouter",
        plans: [
            { name: "\u00c5r 1 HT", badges: ["varme", "smaka", "utforska"] },
            { name: "\u00c5r 2 VT", badges: ["leka", "pyssla", "ny_i_naturen"] }
        ]
    },
    {
        level: "Sp\u00e5rare",
        plans: [
            { name: "\u00c5r 1 HT", badges: ["tanda", "matettan", "hitta"] },
            { name: "\u00c5r 2 VT", badges: ["blomman", "forsta_repmarket", "under_ytan"] },
            { name: "\u00c5r 2 HT", badges: ["experimentettan", "sortera_och_atervinn", "sova_borta_helg"] },
            { name: "\u00c5r 3 VT", badges: ["livraddning", "naturligt", "morker"] }
        ]
    },
    {
        level: "Uppt\u00e4ckare",
        plans: [
            { name: "\u00c5r 1 HT", badges: ["brinna", "mattvaan", "karta"] },
            { name: "\u00c5r 2 VT", badges: ["bygga", "andra_repmarket", "vatten"] },
            { name: "\u00c5r 2 HT", badges: ["fauna", "tekniken", "losa"] },
            { name: "\u00c5r 3 VT", badges: ["hallbarhet", "min_rost", "internationellt"] },
            { name: "\u00c5r 3 HT", badges: ["sova_borta_vecka", "inkludering", "vader"] },
            { name: "\u00c5r 4 VT", badges: ["lagerbal", "skorden", "varldsforbattraren"] }
        ]
    },
    {
        level: "\u00c4ventyrare",
        plans: [
            { name: "\u00c5r 1 HT", badges: ["elda", "mattrean", "navigera"] },
            { name: "\u00c5r 2 VT", badges: ["surra", "klattring", "paddla"] },
            { name: "\u00c5r 2 HT", badges: ["demokrati", "offline", "spara"] },
            { name: "\u00c5r 3 VT", badges: ["klimat", "vara_ute_skogen", "sjovett"] },
            { name: "\u00c5r 3 HT", badges: ["radda", "kroppslig_halsa", "genus_hbtqplus"] },
            { name: "\u00c5r 4 VT", badges: ["experimenttrean", "superpatrullen", "varldens_utmaning"] }
        ]
    },
    {
        level: "Utmanare",
        plans: [
            { name: "\u00c5r 1 HT", badges: ["ta_fyr", "mat_avancerat", "overlevnad"] },
            { name: "\u00c5r 2 VT", badges: ["bygga_avancerat", "budgetera", "upptack_varlden"] },
            { name: "\u00c5r 2 HT", badges: ["paddla_vanern", "klattra_kebnekaise", "vara_ute_sjalv"] },
            { name: "\u00c5r 3 VT", badges: ["innovationen", "reparera", "psykisk_halsa"] }
        ]
    },
    {
        level: "Rover",
        plans: [
            { name: "\u00c5r 1 VT", badges: ["skogsgourmet", "vandra_sjalv", "varldsmedborgare"] },
            { name: "\u00c5r 1 HT", badges: ["bygga_permanent", "paddla_gotland", "skogsrejv"] }
        ]
    }
];

let defaultPlanningTemplates = [{
    name: "Standardplanering",
    plannings: JSON.parse(JSON.stringify(DEFAULT_PLANNINGS_FALLBACK))
}];
let defaultPlanningLoadStatus = "loading";
let planningKarTemplateName = null;
let planningKarTemplateStatus = "loading";
let planningKarTemplateError = "";
let planningKarTemplateContext = "";
let planningKarTemplateRevision = 0;

let baseMarken = [];
let allMarken = [];
let allAktiviteter = [];
let allArrangemang = [];
let arrangementsLoading = false;
let arrangementsLoadError = false;
let groups = loadGroups();
let activeGroupId = null; // which group is getting badges added
let groupFilters = { search: "", level: "Alla", year: "Alla", term: "Alla" };
const SHOW_ARCHIVED_PLANNINGS_STORAGE_KEY = "gtscout_show_archived_plannings";
let showArchivedPlannings = localStorage.getItem(SHOW_ARCHIVED_PLANNINGS_STORAGE_KEY) === "true";
const collapsedPlanningYears = new Set();
let meetingSelectionGroupId = null;
let meetingSelectionState = new Set();
let arrangementSelectionState = new Set();
let showPlanningActivities = localStorage.getItem(SHOW_ACTIVITIES_STORAGE_KEY) !== "false";
let showPlanningMeetings = localStorage.getItem(SHOW_MEETINGS_STORAGE_KEY) !== "false";
const BADGE_DND_MIME = "text/plain";
const ACTIVITY_DND_MIME = "application/x-gtscout-activity";
let activeDraggedActivity = null;
let editingStandaloneActivityId = null;
let activeActivityGroupId = null;
let activeMeetingActivityPicker = null;
let activeMeetingActivityCreation = null;
let activeArrangementGroupId = null;
let activeArrangementSelectedIds = new Set();
let activeStandaloneActivityBadge = null;
let activeStandaloneActivityPlanning = null;
let activeBadgeActivityLibraryMarke = null;
let activeBadgeActivityLibraryPlanning = null;
let planningBadgeActivityKarFilter = "Alla";

function normalizePlanningTerm(value) {
    const normalized = String(value ?? "").trim();
    if (!normalized) return "";
    if (/^vt$/i.test(normalized)) return "VT";
    if (/^ht$/i.test(normalized)) return "HT";
    if (/^övrig$/i.test(normalized)) return "Övrig";
    return "Övrig";
}

function formatPlanningName(yearValue, termValue) {
    const year = Number.parseInt(yearValue, 10);
    return [Number.isFinite(year) ? String(year) : "", normalizePlanningTerm(termValue)].filter(Boolean).join(" ");
}

function stripPlanningYearPrefix(value) {
    return String(value ?? "").replace(/^\s*År\s+/i, "").trim();
}

function parsePlanningYearAndTerm(group) {
    const name = stripPlanningYearPrefix(String(group?.name ?? ""));
    const explicitYear = Number.parseInt(String(group?.year ?? ""), 10);
    const year = Number.isFinite(explicitYear) ? explicitYear : (() => {
        const match = name.match(/\d+/);
        return match ? Number.parseInt(match[0], 10) : null;
    })();
    const explicitTerm = normalizePlanningTerm(group?.term);
    const term = explicitTerm || (() => {
        const match = name.match(/\b(?:HT|VT)\b/i);
        return match ? match[0].toUpperCase() : "";
    })();
    return { year, term };
}

function getGroupYearValue(group) {
    const parsed = parsePlanningYearAndTerm(group);
    return Number.isFinite(parsed.year) ? parsed.year : null;
}

function getGroupTermValue(group) {
    return normalizePlanningTerm(parsePlanningYearAndTerm(group).term);
}

function getGroupSortValue(group) {
    const year = getGroupYearValue(group);
    const term = getGroupTermValue(group);
    const termOrder = term === "VT" ? 0 : term === "HT" ? 1 : 2;
    return { year: Number.isFinite(year) ? year : 0, term: termOrder };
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

function addActivityToBadge(marke, activityId) {
    if (window.GTScoutActivities?.addBadgeActivityLink) {
        if (!window.GTScoutActivities.canWrite()) return false;
        window.GTScoutActivities.addBadgeActivityLink(marke.id, activityId).catch(error => {
            console.error("Kunde inte koppla aktivitet", error);
        });
        return true;
    }
    const links = loadCustomBadgeActivities();
    links[marke.id] = Array.isArray(links[marke.id]) ? links[marke.id] : [];
    if (links[marke.id].includes(activityId)) return false;
    links[marke.id].push(activityId);
    localStorage.setItem(CUSTOM_BADGE_ACTIVITIES_STORAGE_KEY, JSON.stringify(links));
    return true;
}

function removeActivityFromBadge(marke, activityId) {
    if (window.GTScoutActivities?.removeBadgeActivityLink) {
        if (!window.GTScoutActivities.canWrite()) return false;
        if (!window.GTScoutActivities.canEditBadgeLink(marke.id, activityId)) return false;
        window.GTScoutActivities.removeBadgeActivityLink(marke.id, activityId).catch(error => {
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
    const isLocal = !activity?.kar_id && activity?.id?.startsWith("egen-");
    const localBadge = isLocal
        ? `<span class="activity-local-badge" title="Sparas bara i den här webbläsaren – inte i kårens databas">Lokal</span>`
        : "";
    return `<span class="activity-owner-badge ${meta.className}">${meta.label}</span>${localBadge}`;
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

function canDeleteGroup(group) {
    const auth = window.GTScoutAuth;
    if (!auth) return false;
    if (group?.local_only) return true;
    if (auth.isAdmin?.()) return true;
    const userId = auth.getUser?.()?.id;
    if (userId && group?.created_by === userId) return true;
    return false;
}

function canEditPlannings() {
    return !isSharedPlanningView();
}

function isSharedPlanningView() {
    return new URLSearchParams(window.location.search).has("share");
}

function getSharedMeetingId() {
    if (!isSharedPlanningView()) return "";
    return new URLSearchParams(window.location.search).get("meeting") || "";
}

function canEditGroup(group) {
    if (isSharedPlanningView()) return false;
    const auth = window.GTScoutAuth;
    if (!auth?.isOnline?.()) return true;
    if (group?.local_only) return true;
    if (!window.GTScoutPlanningSync?.canWrite?.()) return false;
    if (auth.isAdmin?.()) return true;
    const userId = auth.getUser?.()?.id;
    if (userId && group?.created_by === userId) return true;
    return (group?.visibility || "kar_edit") === "kar_edit";
}

function canChangeGroupVisibility(group) {
    if (isSharedPlanningView()) return false;
    const auth = window.GTScoutAuth;
    if (!auth?.isOnline?.() || group?.local_only) return true;
    if (auth.isAdmin?.()) return true;
    const userId = auth.getUser?.()?.id;
    return Boolean(userId && group?.created_by === userId);
}

// MDI-ikoner (inline SVG, currentColor) för planeringens synlighetsläge.
const PLANNING_VISIBILITY_ICONS = {
    kar_edit: '<svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M20.71,7.04C21.1,6.65 21.1,6 20.71,5.63L18.37,3.29C18,2.9 17.35,2.9 16.96,3.29L15.12,5.12L18.87,8.87M3,17.25V21H6.75L17.81,9.93L14.06,6.18L3,17.25Z" /></svg>',
    kar_view: '<svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M12,9A3,3 0 0,0 9,12A3,3 0 0,0 12,15A3,3 0 0,0 15,12A3,3 0 0,0 12,9M12,17A5,5 0 0,1 7,12A5,5 0 0,1 12,7A5,5 0 0,1 17,12A5,5 0 0,1 12,17M12,4.5C7,4.5 2.73,7.61 1,12C2.73,16.39 7,19.5 12,19.5C17,19.5 21.27,16.39 23,12C21.27,7.61 17,4.5 12,4.5Z" /></svg>',
    private: '<svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M12,17A2,2 0 0,0 14,15C14,13.89 13.1,13 12,13A2,2 0 0,0 10,15A2,2 0 0,0 12,17M18,8A2,2 0 0,1 20,10V20A2,2 0 0,1 18,22H6A2,2 0 0,1 4,20V10C4,8.89 4.9,8 6,8H7V6A5,5 0 0,1 12,1A5,5 0 0,1 17,6V8H18M12,3A3,3 0 0,0 9,6V8H15V6A3,3 0 0,0 12,3Z" /></svg>'
};

function getPlanningVisibilityIcon(visibility) {
    return PLANNING_VISIBILITY_ICONS[visibility] || PLANNING_VISIBILITY_ICONS.kar_edit;
}

function updateGroupVisibilityHint() {
    const select = document.getElementById("groupVisibility");
    const hint = document.getElementById("groupVisibilityHint");
    const icon = document.getElementById("groupVisibilityIcon");
    if (!select || !hint) return;
    hint.textContent = select.selectedOptions[0]?.title || "";
    if (icon) icon.innerHTML = getPlanningVisibilityIcon(select.value);
}

function canViewGroup(group) {
    if ((group?.visibility || "kar_edit") !== "private") return true;
    const auth = window.GTScoutAuth;
    if (!auth?.isOnline?.() || group?.local_only) return true;
    if (auth.isAdmin?.()) return true;
    const userId = auth.getUser?.()?.id;
    return Boolean(userId && group?.created_by === userId);
}

// MDI-ikonen "star" – markerar märken som kom med från en standardplanering.
const TEMPLATE_BADGE_ICON = '<svg viewBox="0 0 24 24" width="14" height="14"><path fill="currentColor" d="M12,17.27L18.18,21L16.54,13.97L22,9.24L14.81,8.62L12,2L9.19,8.62L2,9.24L7.45,13.97L5.82,21L12,17.27Z" /></svg>';

function isTemplateBadge(group, badgeId) {
    return Array.isArray(group?.template_badge_ids) && group.template_badge_ids.includes(badgeId);
}

function getPlanningOwnerLabel(group) {
    const auth = window.GTScoutAuth;
    if (group?.created_by && group.created_by === auth?.getUser?.()?.id) return "Du";
    return group?.created_by_name || (group?.created_by ? "En annan ledare" : "Ingen tilldelad");
}

async function fetchKarLeadersAndAdmins() {
    const auth = window.GTScoutAuth;
    const client = auth?.getClient?.();
    const karId = auth?.getState?.()?.karId;
    if (!client || !auth?.isAdmin?.() || !karId) return [];

    try {
        let query = client.from("profiles").select("id, full_name, email, role, kar_id");
        if (auth.isSystemAdmin?.()) {
            query = query.or(`kar_id.eq.${karId},role.eq.admin`);
        } else {
            query = query.eq("kar_id", karId);
        }
        const { data, error } = await query;
        if (error) {
            console.error("Kunde inte hämta ledare/admins för kåren", error);
            return [];
        }
        return (data || []).filter(p => p.role === "ledare" || p.role === "admin");
    } catch (err) {
        console.error("Fel vid hämtning av profiler", err);
        return [];
    }
}

function getPlanningUpdaterName() {
    const auth = window.GTScoutAuth;
    const profile = auth?.getProfile?.();
    return profile?.full_name || profile?.email || "Okänd användare";
}

function formatPlanningUpdatedAt(value) {
    const updatedAt = new Date(value);
    if (Number.isNaN(updatedAt.getTime())) return "uppgift saknas";
    return updatedAt.toLocaleString("sv-SE", { dateStyle: "short", timeStyle: "short" });
}

function isActivityVisibleForKarFilter(activity, karFilter) {
    if (!karFilter || karFilter === "Alla") return true;
    if (karFilter === "__saknas") return !activity.kar_id;
    return activity.kar_id === karFilter;
}

function populateActivityKarFilter(select) {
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

function populatePlanningActivityCategories() {
    const categoryList = document.getElementById("planningActivityCategories");
    if (!categoryList) return;
    const categories = [...new Set([
        ...allMarken.map(item => item.kategori),
        ...allAktiviteter.map(item => item.kategori)
    ].filter(Boolean))].sort((a, b) => a.localeCompare(b, "sv"));
    categoryList.replaceChildren(...categories.map(category => {
        const option = document.createElement("option");
        option.value = category;
        return option;
    }));
}

function createStandaloneActivityPopup() {
    const modal = document.getElementById("createActivityModal");
    const updateWarning = () => {
        const warning = document.getElementById("createActivityWarning");
        warning.textContent = "Du är inte inloggad – aktiviteten sparas bara i den här webbläsaren.";
        warning.classList.toggle("hidden", Boolean(window.GTScoutActivities?.canWrite?.()));
    };
    const reset = () => {
        editingStandaloneActivityId = null;
        activeStandaloneActivityBadge = null;
        activeStandaloneActivityPlanning = null;
        activeMeetingActivityCreation = null;
        document.getElementById("createActivityTitle").textContent = "Skapa aktivitet";
        document.getElementById("savePlanningActivityBtn").textContent = "Spara aktivitet";
        modal.querySelectorAll("input, textarea").forEach(field => field.value = "");
        document.getElementById("createActivityStatus").textContent = "";
        document.getElementById("planningActivityMemberships").textContent = "Inte tillagd i någon planering.";
        updateWarning();
    };
    document.getElementById("createActivityBtn").addEventListener("click", () => {
        document.getElementById("editActivitiesModal").classList.add("hidden");
        reset();
        populatePlanningActivityCategories();
        modal.classList.remove("hidden");
        document.getElementById("planningActivityName").focus();
    });
    document.getElementById("closeCreateActivityModal").addEventListener("click", () => modal.classList.add("hidden"));
    modal.addEventListener("click", event => {
        if (event.target === modal) modal.classList.add("hidden");
    });
    document.getElementById("savePlanningActivityBtn").addEventListener("click", async () => {
        const nameInput = document.getElementById("planningActivityName");
        const name = nameInput.value.trim();
        const status = document.getElementById("createActivityStatus");
        if (!name) {
            nameInput.focus();
            return;
        }
        const existingActivity = allAktiviteter.find(item => item.id === editingStandaloneActivityId);
        const activity = {
            id: editingStandaloneActivityId || `egen-${crypto.randomUUID()}`,
            namn: name,
            kategori: document.getElementById("planningActivityCategory").value.trim() || activeStandaloneActivityBadge?.kategori || existingActivity?.kategori || "Egna aktiviteter",
            beskrivning: document.getElementById("planningActivityDescription").value.trim(),
            tid: document.getElementById("planningActivityTime").value.trim(),
            material: document.getElementById("planningActivityMaterial").value.split(/\r?\n/).map(item => item.trim()).filter(Boolean),
            genomforande: document.getElementById("planningActivityInstructions").value.trim()
        };

        let savedActivity = null;
        try {
            savedActivity = await window.GTScoutActivities.saveActivity(activity);
            if (activeStandaloneActivityBadge) {
                await window.GTScoutActivities.addBadgeActivityLink(activeStandaloneActivityBadge.id, savedActivity.id);
            }
        } catch (error) {
            status.textContent = error.message || "Kunde inte spara aktivitet.";
            return;
        }

        if (activeStandaloneActivityPlanning) {
            activeStandaloneActivityPlanning.activities = Array.isArray(activeStandaloneActivityPlanning.activities)
                ? activeStandaloneActivityPlanning.activities
                : [];
            if (!activeStandaloneActivityPlanning.activities.includes(savedActivity.id)) {
                activeStandaloneActivityPlanning.activities.push(savedActivity.id);
            }
        }
        if (activeMeetingActivityCreation) {
            activeMeetingActivityCreation.selectedIds.add(savedActivity.id);
            activeMeetingActivityCreation.onApply();
            activeMeetingActivityCreation = null;
        }
        saveGroups();
        allAktiviteter = window.GTScoutActivities.getAllActivities();
        modal.classList.add("hidden");
        renderPlanning(new Set([activeStandaloneActivityPlanning?.id].filter(Boolean)));
    });
}

function openStandaloneActivityForBadge(marke, planning) {
    if (!window.GTScoutActivities?.canWrite?.()) return;
    const modal = document.getElementById("createActivityModal");
    populatePlanningActivityCategories();
    activeStandaloneActivityBadge = marke;
    activeStandaloneActivityPlanning = planning;
    editingStandaloneActivityId = null;
    document.getElementById("createActivityTitle").textContent = "Skapa egen aktivitet";
    document.getElementById("savePlanningActivityBtn").textContent = "Spara aktivitet";
    modal.querySelectorAll("input, textarea").forEach(field => field.value = "");
    document.getElementById("planningActivityCategory").value = marke.kategori || "";
    document.getElementById("planningActivityMemberships").innerHTML = `<span>${planning.name} (${planning.level})</span>`;
    document.getElementById("createActivityStatus").textContent = "";
    document.getElementById("createActivityWarning").classList.toggle("hidden", Boolean(window.GTScoutActivities?.canWrite?.()));
    modal.classList.remove("hidden");
    document.getElementById("planningActivityName").focus();
}

function openStandaloneActivityForPlanning(planning) {
    if (!planning || !canEditGroup(planning)) return;
    const modal = document.getElementById("createActivityModal");
    activeStandaloneActivityBadge = null;
    activeStandaloneActivityPlanning = planning;
    editingStandaloneActivityId = null;
    document.getElementById("createActivityTitle").textContent = "Skapa aktivitet";
    document.getElementById("savePlanningActivityBtn").textContent = "Spara aktivitet";
    modal.querySelectorAll("input, textarea").forEach(field => field.value = "");
    populatePlanningActivityCategories();
    document.getElementById("planningActivityMemberships").innerHTML = `<span>${planning.name} (${planning.level})</span>`;
    document.getElementById("createActivityStatus").textContent = "";
    document.getElementById("createActivityWarning").classList.toggle("hidden", Boolean(window.GTScoutActivities?.canWrite?.()));
    modal.classList.remove("hidden");
    document.getElementById("planningActivityName").focus();
}

function openActivityPicker(groupId) {
    activeMeetingActivityPicker = null;
    activeActivityGroupId = groupId;
    const group = groups.find(item => item.id === groupId);
    if (!group || !canEditGroup(group)) return;
    document.getElementById("selectActivityTitle").textContent = `Välj aktiviteter – ${group.name}`;
    document.getElementById("selectActivitySearch").value = "";
    populateActivityCategories();
    populateActivityKarFilter(document.getElementById("selectActivityKarFilter"));
    const canWrite = window.GTScoutActivities?.canWrite?.();
    const canCreateActivity = canEditGroup(group);
    document.getElementById("createActivityFromPickerBtn").classList.toggle("hidden", !canCreateActivity);
    document.getElementById("saveSelectedActivitiesBtn").classList.toggle("hidden", !canWrite);
    renderActivityPicker();
    document.getElementById("selectActivityModal").classList.remove("hidden");
}

function openMeetingActivityPicker(group, selectedIds, onApply, activityFilter = null) {
    activeMeetingActivityPicker = { selectedIds, onApply, activityFilter };
    activeActivityGroupId = group.id;
    document.getElementById("selectActivityTitle").textContent = "Välj aktiviteter till mötet";
    document.getElementById("selectActivitySearch").value = "";
    populateActivityCategories();
    populateActivityKarFilter(document.getElementById("selectActivityKarFilter"));
    document.getElementById("createActivityFromPickerBtn").classList.toggle("hidden", !canEditGroup(group));
    const saveButton = document.getElementById("saveSelectedActivitiesBtn");
    saveButton.textContent = "Lägg till i möte";
    saveButton.classList.remove("hidden");
    renderActivityPicker();
    document.getElementById("selectActivityModal").classList.remove("hidden");
}

function getActivityCategories(activity) {
    if (activity.kategori) return [activity.kategori];
    const categories = allMarken
        .filter(marke => getBadgeActivityIds(marke).includes(activity.id))
        .map(marke => marke.kategori || "Övrigt");
    return categories.length > 0 ? [...new Set(categories)] : ["Övrigt"];
}

function isGameActivity(activity) {
    return getActivityCategories(activity).some(category => category.toLowerCase().includes("lek"));
}

function populateActivityCategories() {
    const categories = [...new Set(allAktiviteter.flatMap(getActivityCategories))]
        .sort((a, b) => a.localeCompare(b, "sv"));
    document.getElementById("selectActivityCategory").innerHTML = [
        '<option value="Alla">Alla kategorier</option>',
        ...categories.map(category => `<option value="${category}">${category}</option>`)
    ].join("");
}

function renderActivityPicker() {
    const group = groups.find(item => item.id === activeActivityGroupId);
    if (!group) return;
    const searchTerm = document.getElementById("selectActivitySearch").value.trim().toLowerCase();
    const category = document.getElementById("selectActivityCategory").value;
    const karFilter = document.getElementById("selectActivityKarFilter")?.value || "Alla";
    const selected = activeMeetingActivityPicker?.selectedIds || new Set(Array.isArray(group.activities) ? group.activities : []);
    const activities = allAktiviteter.filter(activity => {
        if (activeMeetingActivityPicker?.activityFilter && !activeMeetingActivityPicker.activityFilter(activity)) return false;
        const matchesCategory = category === "Alla" || getActivityCategories(activity).includes(category);
        const matchesKar = isActivityVisibleForKarFilter(activity, karFilter);
        const matchesSearch = !searchTerm || [activity.namn, activity.beskrivning, ...(activity.material || [])]
            .filter(Boolean)
            .join(" ")
            .toLowerCase()
            .includes(searchTerm);
        return matchesCategory && matchesKar && matchesSearch;
    });
    document.getElementById("selectActivityList").innerHTML = activities.length > 0
        ? activities.map(activity => `
            <label class="activity-picker-item">
                <input type="checkbox" value="${activity.id}" ${selected.has(activity.id) ? "checked" : ""}>
                <span><small class="activity-picker-category">${getActivityCategories(activity).join(", ")}</small>${renderActivityOwnershipBadge(activity)}<small>${escapeHtml(getActivityOwnerLabel(activity))}</small><strong>${activity.namn}</strong>${formatActivityTime(activity) ? `<small>${formatActivityTime(activity)}</small>` : ""}</span>
                <button class="activity-info-button activity-picker-info-button" type="button" data-activity-id="${activity.id}" title="Visa information" aria-label="Visa information om ${activity.namn}">i</button>
            </label>
        `).join("")
        : '<p class="no-results">Inga aktiviteter matchar.</p>';
    document.querySelectorAll(".activity-picker-info-button").forEach(button => {
        button.addEventListener("click", event => {
            event.preventDefault();
            event.stopPropagation();
            const activity = allAktiviteter.find(item => item.id === button.dataset.activityId);
            if (activity) showActivityDetail(activity);
        });
    });
}

function createActivityPicker() {
    const modal = document.getElementById("selectActivityModal");
    document.getElementById("closeSelectActivityModal").addEventListener("click", () => modal.classList.add("hidden"));
    document.getElementById("createActivityFromPickerBtn").addEventListener("click", () => {
        const group = groups.find(item => item.id === activeActivityGroupId);
        if (!group) return;
        const meetingPicker = activeMeetingActivityPicker;
        activeMeetingActivityPicker = null;
        modal.classList.add("hidden");
        openStandaloneActivityForPlanning(group);
        if (meetingPicker) {
            activeStandaloneActivityPlanning = null;
            activeMeetingActivityCreation = meetingPicker;
        }
    });
    modal.addEventListener("click", event => {
        if (event.target === modal) modal.classList.add("hidden");
    });
    document.getElementById("selectActivitySearch").addEventListener("input", renderActivityPicker);
    document.getElementById("selectActivityCategory").addEventListener("change", renderActivityPicker);
    document.getElementById("selectActivityKarFilter").addEventListener("change", renderActivityPicker);
    document.getElementById("saveSelectedActivitiesBtn").addEventListener("click", () => {
        const group = groups.find(item => item.id === activeActivityGroupId);
        if (!group) return;
        const searchTerm = document.getElementById("selectActivitySearch").value.trim().toLowerCase();
        const category = document.getElementById("selectActivityCategory").value;
        const karFilter = document.getElementById("selectActivityKarFilter")?.value || "Alla";
        const visibleActivityIds = new Set(allAktiviteter
            .filter(activity => {
                if (activeMeetingActivityPicker?.activityFilter && !activeMeetingActivityPicker.activityFilter(activity)) return false;
                const matchesCategory = category === "Alla" || getActivityCategories(activity).includes(category);
                const matchesKar = isActivityVisibleForKarFilter(activity, karFilter);
                const matchesSearch = !searchTerm || [activity.namn, activity.beskrivning, ...(activity.material || [])]
                    .filter(Boolean)
                    .join(" ")
                    .toLowerCase()
                    .includes(searchTerm);
                return matchesCategory && matchesKar && matchesSearch;
            })
            .map(activity => activity.id));
        const selectedVisibleActivityIds = [...modal.querySelectorAll("#selectActivityList input:checked")]
            .map(input => input.value);
        if (activeMeetingActivityPicker) {
            const selectedIds = activeMeetingActivityPicker.selectedIds;
            visibleActivityIds.forEach(activityId => selectedIds.delete(activityId));
            selectedVisibleActivityIds.forEach(activityId => selectedIds.add(activityId));
            activeMeetingActivityPicker.onApply();
            activeMeetingActivityPicker = null;
            modal.classList.add("hidden");
            return;
        }

        if (!window.GTScoutActivities?.canWrite?.()) return;
        const existingActivityIds = Array.isArray(group.activities) ? group.activities : [];
        group.activities = [
            ...existingActivityIds.filter(activityId => !visibleActivityIds.has(activityId)),
            ...selectedVisibleActivityIds
        ];
        group.activities = [...new Set(group.activities)];
        saveGroups();
        renderPlanning(new Set([activeActivityGroupId]));
        modal.classList.add("hidden");
    });
}

function createBadgeActivityLibraryPopup() {
    const picker = document.createElement("div");
    picker.className = "detail-popup hidden";
    picker.style.zIndex = "1550";
    picker.innerHTML = `
        <div class="detail-popup-content activity-picker-content">
            <button class="close-popup" type="button" aria-label="Stäng">&times;</button>
            <h2>Välj aktiviteter</h2>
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
            <p class="detail-planning-status activity-picker-status" role="status"></p>
        </div>
    `;
    picker.querySelector(".close-popup").addEventListener("click", () => picker.classList.add("hidden"));
    picker.addEventListener("click", event => {
        if (event.target === picker) picker.classList.add("hidden");
    });
    picker.querySelector(".activity-picker-search").addEventListener("input", () => renderBadgeActivityLibraryList(picker));
    picker.querySelector(".activity-picker-category").addEventListener("change", () => renderBadgeActivityLibraryList(picker));
    picker.querySelector(".activity-picker-kar").addEventListener("change", () => renderBadgeActivityLibraryList(picker));
    picker.querySelector(".activity-picker-create").addEventListener("click", () => {
        if (!window.GTScoutActivities?.canWrite?.()) return;
        if (!activeBadgeActivityLibraryMarke) return;
        picker.classList.add("hidden");
        openStandaloneActivityForBadge(activeBadgeActivityLibraryMarke, activeBadgeActivityLibraryPlanning);
    });
    picker.querySelector(".activity-picker-save").addEventListener("click", () => {
        const marke = activeBadgeActivityLibraryMarke;
        const planning = activeBadgeActivityLibraryPlanning;
        if (!marke) return;
        const canWrite = window.GTScoutActivities?.canWrite?.();
        if (!canWrite && (!planning || !canEditGroup(planning))) return;
        const checkedIds = new Set([...picker.querySelectorAll(".activity-picker-list input:checked")].map(input => input.value));
        if (!canWrite) {
            planning.activities = [...new Set([...(planning.activities || []), ...checkedIds])];
            saveGroups();
            renderPlanning(new Set([planning.id]));
            picker.classList.add("hidden");
            showBadgeDetail(marke, planning.id);
            return;
        }
        const staticActivityIds = new Set(Array.isArray(marke.aktiviteter) ? marke.aktiviteter : []);
        allAktiviteter.forEach(activity => {
            if (staticActivityIds.has(activity.id)) return;
            const isLinked = getBadgeActivityIds(marke).includes(activity.id);
            if (checkedIds.has(activity.id) && !isLinked) addActivityToBadge(marke, activity.id);
            else if (!checkedIds.has(activity.id) && isLinked) removeActivityFromBadge(marke, activity.id);
        });
        picker.classList.add("hidden");
        showBadgeDetail(marke, planning?.id ?? null);
    });
    document.body.appendChild(picker);
    return picker;
}

const badgeActivityLibraryPopup = createBadgeActivityLibraryPopup();

function renderBadgeActivityLibraryList(picker) {
    if (!activeBadgeActivityLibraryMarke) return;
    const marke = activeBadgeActivityLibraryMarke;
    const searchTerm = picker.querySelector(".activity-picker-search").value.trim().toLowerCase();
    const selectedCategory = picker.querySelector(".activity-picker-category").value || "Alla";
    const selectedKar = picker.querySelector(".activity-picker-kar").value || "Alla";
    const staticActivityIds = new Set(Array.isArray(marke.aktiviteter) ? marke.aktiviteter : []);
    const selectingForPlanning = Boolean(activeBadgeActivityLibraryPlanning && !window.GTScoutActivities?.canWrite?.());
    const linkedActivityIds = new Set(selectingForPlanning
        ? activeBadgeActivityLibraryPlanning.activities || []
        : getBadgeActivityIds(marke));
    const list = picker.querySelector(".activity-picker-list");
    const visibleActivities = allAktiviteter
        .filter(activity => selectedCategory === "Alla" || getActivityCategories(activity).includes(selectedCategory))
        .filter(activity => isActivityVisibleForKarFilter(activity, selectedKar))
        .filter(activity => !searchTerm || `${activity.namn} ${getActivityCategories(activity).join(" ")}`.toLowerCase().includes(searchTerm))
        .sort((a, b) => getActivityCategories(a).join(", ").localeCompare(getActivityCategories(b).join(", "), "sv") || a.namn.localeCompare(b.namn, "sv"));
    list.innerHTML = visibleActivities.length > 0
        ? visibleActivities.map(activity => {
            const isStatic = !selectingForPlanning && staticActivityIds.has(activity.id);
            const isChecked = linkedActivityIds.has(activity.id);
            return `
            <label class="activity-picker-item">
                <input type="checkbox" value="${activity.id}" ${isChecked ? "checked" : ""} ${isStatic ? "disabled" : ""}>
                <span><small class="activity-picker-category">${getActivityCategories(activity).join(", ")}</small>${renderActivityOwnershipBadge(activity)}<small>${escapeHtml(getActivityOwnerLabel(activity))}</small><strong>${activity.namn}</strong>${formatActivityTime(activity) ? `<small>${formatActivityTime(activity)}</small>` : ""}${isStatic ? `<small>Fast kopplad</small>` : ""}</span>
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
            if (activity) showActivityDetail(activity);
        });
    });
}

function populateBadgeActivityLibraryCategories(picker) {
    const categorySelect = picker.querySelector(".activity-picker-category");
    const previousValue = categorySelect.value || "Alla";
    const categories = [...new Set(allAktiviteter.flatMap(getActivityCategories))]
        .sort((a, b) => a.localeCompare(b, "sv"));
    categorySelect.innerHTML = [
        '<option value="Alla">Alla kategorier</option>',
        ...categories.map(category => `<option value="${category}">${category}</option>`)
    ].join("");
    categorySelect.value = categories.includes(previousValue) ? previousValue : "Alla";
}

function openBadgeActivityLibraryPicker(marke, planning) {
    activeBadgeActivityLibraryMarke = marke;
    activeBadgeActivityLibraryPlanning = planning;
    badgeActivityLibraryPopup.querySelector(".activity-picker-search").value = "";
    badgeActivityLibraryPopup.querySelector(".activity-picker-status").textContent = "";
    populateBadgeActivityLibraryCategories(badgeActivityLibraryPopup);
    populateActivityKarFilter(badgeActivityLibraryPopup.querySelector(".activity-picker-kar"));
    const canWrite = window.GTScoutActivities?.canWrite?.();
    const canEditPlanning = Boolean(planning && canEditGroup(planning));
    badgeActivityLibraryPopup.querySelector(".activity-picker-create").classList.toggle("hidden", !canWrite);
    const saveButton = badgeActivityLibraryPopup.querySelector(".activity-picker-save");
    saveButton.classList.toggle("hidden", !canWrite && !canEditPlanning);
    saveButton.textContent = canWrite ? "Uppdatera märke" : "Lägg till i planering";
    if (!canWrite && !canEditPlanning) {
        badgeActivityLibraryPopup.querySelector(".activity-picker-status").textContent = "Du kan visa aktiviteter, men bara ledare/admin i ägande kår kan redigera kopplingar.";
    }
    renderBadgeActivityLibraryList(badgeActivityLibraryPopup);
    badgeActivityLibraryPopup.classList.remove("hidden");
}

function renderEditActivitiesList() {
    const modal = document.getElementById("editActivitiesModal");
    const list = document.getElementById("editActivitiesList");
    const category = document.getElementById("editActivitiesCategory").value;
    const karFilter = document.getElementById("editActivitiesKarFilter")?.value || "Alla";
    const activities = allAktiviteter
        .filter(activity => category === "Alla" || getActivityCategories(activity).includes(category))
        .filter(activity => isActivityVisibleForKarFilter(activity, karFilter))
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
                            ${allMarken
                                .filter(marke => getBadgeActivityIds(marke).includes(activity.id))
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
    list.querySelectorAll(".edit-managed-activity").forEach(button => {
        button.addEventListener("click", () => {
            const activity = allAktiviteter.find(item => item.id === button.dataset.activityId);
            if (!activity) return;
            modal.classList.add("hidden");
            openStandaloneActivityEditor(activity);
        });
    });
    list.querySelectorAll(".activity-info-button").forEach(button => {
        button.addEventListener("click", () => {
            const activity = allAktiviteter.find(item => item.id === button.dataset.activityId);
            if (activity) showActivityDetail(activity);
        });
    });
    list.querySelectorAll(".delete-managed-activity").forEach(button => {
        button.addEventListener("click", () => {
            const activity = allAktiviteter.find(item => item.id === button.dataset.activityId);
            if (!activity) return;
            deleteStandaloneActivity(activity);
            if (!allAktiviteter.some(item => item.id === activity.id)) renderEditActivitiesList();
        });
    });
}

function openEditActivitiesModal() {
    const categoryFilter = document.getElementById("editActivitiesCategory");
    const karFilter = document.getElementById("editActivitiesKarFilter");
    const categories = [...new Set(allAktiviteter
        .flatMap(getActivityCategories))]
        .sort((a, b) => a.localeCompare(b, "sv"));
    categoryFilter.innerHTML = [
        '<option value="Alla">Alla kategorier</option>',
        ...categories.map(category => `<option value="${category}">${category}</option>`)
    ].join("");
    categoryFilter.onchange = renderEditActivitiesList;
    populateActivityKarFilter(karFilter);
    karFilter.onchange = renderEditActivitiesList;
    const warning = document.getElementById("editActivitiesWarning");
    warning.classList.toggle("hidden", Boolean(window.GTScoutActivities?.canWrite?.()));
    renderEditActivitiesList();
    const modal = document.getElementById("editActivitiesModal");
    modal.classList.remove("hidden");
}

function createEditActivitiesMenuAction() {
    const modal = document.getElementById("editActivitiesModal");
    const editButton = document.getElementById("editActivitiesBtn");
    if (!editButton) return;
    const syncVisibility = () => {
        editButton.classList.remove("hidden");
    };
    syncVisibility();
    window.GTScoutAuth?.onChange(syncVisibility);
    if (editButton.tagName !== "A") editButton.addEventListener("click", openEditActivitiesModal);
    document.getElementById("closeEditActivitiesModal").addEventListener("click", () => modal.classList.add("hidden"));
    modal.addEventListener("click", event => {
        if (event.target === modal) modal.classList.add("hidden");
    });
}

function openStandaloneActivityEditor(activity) {
    if (!canEditActivity(activity)) return;
    const modal = document.getElementById("createActivityModal");
    populatePlanningActivityCategories();
    activeStandaloneActivityBadge = null;
    activeStandaloneActivityPlanning = null;
    editingStandaloneActivityId = activity.id;
    document.getElementById("createActivityTitle").textContent = "Redigera aktivitet";
    document.getElementById("savePlanningActivityBtn").textContent = "Spara ändringar";
    const isLocal = !activity.kar_id && activity.id?.startsWith("egen-");
    const warning = document.getElementById("createActivityWarning");
    warning.textContent = isLocal
        ? "Aktiviteten sparas bara i den här webbläsaren – inte i kårens databas."
        : "Du är inte inloggad – aktiviteten sparas bara i den här webbläsaren.";
    warning.classList.toggle("hidden", !isLocal && Boolean(window.GTScoutActivities?.canWrite?.()));
    const currentGroups = groups.filter(group => Array.isArray(group.activities) && group.activities.includes(activity.id));
    document.getElementById("planningActivityMemberships").innerHTML = currentGroups.length > 0
        ? currentGroups.map(group => `<span>${group.name} (${group.level})</span>`).join("")
        : "Inte tillagd i någon planering.";
    document.getElementById("planningActivityName").value = activity.namn || "";
    document.getElementById("planningActivityDescription").value = activity.beskrivning || "";
    document.getElementById("planningActivityCategory").value = activity.kategori || "";
    document.getElementById("planningActivityTime").value = activity.tid || "";
    document.getElementById("planningActivityMaterial").value = Array.isArray(activity.material) ? activity.material.join("\n") : "";
    document.getElementById("planningActivityInstructions").value = activity.genomforande || "";
    document.getElementById("createActivityStatus").textContent = "";
    modal.classList.remove("hidden");
    document.getElementById("planningActivityName").focus();
}

function openStandaloneActivityCopy(activity) {
    if (!window.GTScoutActivities?.canWrite?.()) return;
    const modal = document.getElementById("createActivityModal");
    populatePlanningActivityCategories();
    activeStandaloneActivityBadge = null;
    activeStandaloneActivityPlanning = null;
    editingStandaloneActivityId = null;
    document.getElementById("createActivityTitle").textContent = "Kopiera aktivitet till min kår";
    document.getElementById("savePlanningActivityBtn").textContent = "Spara som ny aktivitet";
    document.getElementById("planningActivityMemberships").textContent = "Inte tillagd i någon planering.";
    document.getElementById("planningActivityName").value = activity.namn || "";
    document.getElementById("planningActivityDescription").value = activity.beskrivning || "";
    document.getElementById("planningActivityCategory").value = activity.kategori || "";
    document.getElementById("planningActivityTime").value = activity.tid || "";
    document.getElementById("planningActivityMaterial").value = Array.isArray(activity.material) ? activity.material.join("\n") : "";
    document.getElementById("planningActivityInstructions").value = activity.genomforande || "";
    document.getElementById("createActivityStatus").textContent = "";
    modal.classList.remove("hidden");
    document.getElementById("planningActivityName").focus();
}

async function deleteStandaloneActivity(activity) {
    if (!canDeleteActivity(activity)) return;
    if (!confirm(`Radera aktiviteten "${activity.namn}"?`)) return;
    try {
        await window.GTScoutActivities.deleteActivity(activity.id);
    } catch (error) {
        console.error("Kunde inte radera aktivitet", error);
        return;
    }
    groups.forEach(group => {
        group.activities = Array.isArray(group.activities)
            ? group.activities.filter(activityId => activityId !== activity.id)
            : [];
    });
    saveGroups();
    allAktiviteter = window.GTScoutActivities.getAllActivities();
    activityDetailPopup.classList.add("hidden");
    renderPlanning();
}

// ── Persistence ────────────────────────────────────────────────────────────

function normalizeGroupList(list) {
    const normalized = Array.isArray(list)
        ? list.map(group => {
            if (!group || typeof group !== "object") return group;
            const { year, term } = parsePlanningYearAndTerm(group);
            group.year = Number.isFinite(year) ? year : "";
            group.term = normalizePlanningTerm(term);
            group.note = typeof group.note === "string" ? group.note : "";
            const source = group.standard_planning_source;
            group.standard_planning_source = source
                && typeof source.templateName === "string"
                && typeof source.planName === "string"
                && typeof source.level === "string"
                ? {
                    templateName: source.templateName,
                    planName: source.planName,
                    level: source.level
                }
                : null;
            group.activities = Array.isArray(group.activities) ? group.activities : [];
            group.arrangements = normalizePlanningArrangementLinks(group.arrangements);
            group.badges = Array.isArray(group.badges) ? group.badges : [];
            group.meetings = normalizeMeetingList(Array.isArray(group.meetings) ? group.meetings : []);
            group.visibility = ["private", "kar_view", "kar_edit"].includes(group.visibility) ? group.visibility : "kar_edit";
            group.archived = group.archived === true;
            return group;
        }).filter(Boolean).filter(canViewGroup)
        : [];
    clearDuplicateShareTokens(normalized);
    return normalized;
}

function normalizePlanningArrangementLinks(links) {
    if (!Array.isArray(links)) return [];
    const seen = new Set();
    return links.map(link => typeof link === "string" ? { id: link } : link)
        .filter(link => link && typeof link === "object")
        .map(link => ({
            id: String(link.id || "").trim(),
            title: String(link.title || "").trim(),
            start_date: String(link.start_date || ""),
            end_date: String(link.end_date || link.start_date || ""),
            location: String(link.location || "").trim(),
            responsible: String(link.responsible || "").trim(),
            status: ["planned", "completed", "cancelled"].includes(link.status) ? link.status : "planned",
            departments: Array.isArray(link.departments) ? [...new Set(link.departments.filter(department => ARRANGEMENT_DEPARTMENTS.includes(department)))] : []
        }))
        .filter(link => {
            if (!link.id || seen.has(link.id)) return false;
            seen.add(link.id);
            return true;
        });
}

function clearDuplicateShareTokens(list) {
    if (!Array.isArray(list)) return;
    const userId = window.GTScoutAuth?.getUser?.()?.id || null;
    const groupsByToken = new Map();
    list.forEach(group => {
        if (!group?.share_token) return;
        const token = String(group.share_token);
        if (!groupsByToken.has(token)) groupsByToken.set(token, []);
        groupsByToken.get(token).push(group);
    });
    groupsByToken.forEach(tokenGroups => {
        if (tokenGroups.length < 2) return;
        const keeper = tokenGroups.find(group => !String(group.name || "").startsWith("Kopia av ") && group.created_by !== userId)
            || tokenGroups.find(group => !String(group.name || "").startsWith("Kopia av "))
            || tokenGroups[0];
        tokenGroups.forEach(group => {
            if (group !== keeper) group.share_token = null;
        });
    });
}

function loadGroups() {
    try {
        return normalizeGroupList(JSON.parse(localStorage.getItem(STORAGE_KEY)) || []);
    } catch {
        return [];
    }
}

function saveGroups() {
    // En aktiv ändring inloggad med skrivrättigheter lyfter lokala planeringar till databasen,
    // samma som när ett lokalt arrangemang sparas.
    const canWrite = Boolean(window.GTScoutPlanningSync?.canWrite?.());
    if (canWrite) groups.forEach(group => { group.local_only = false; });
    const payload = groups.map(group => ({
        ...group,
        local_only: canWrite ? false : group.local_only,
        badges: Array.isArray(group.badges) ? group.badges : [],
        activities: Array.isArray(group.activities) ? group.activities : [],
        arrangements: normalizePlanningArrangementLinks(group.arrangements),
        meetings: normalizeMeetingList(Array.isArray(group.meetings) ? group.meetings : []),
        note: typeof group.note === "string" ? group.note : "",
        year: Number.isFinite(getGroupYearValue(group)) ? getGroupYearValue(group) : "",
        term: getGroupTermValue(group)
    }));
    clearDuplicateShareTokens(payload);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    window.GTScoutPlanningSync?.scheduleSave(payload);
}

async function shareGroup(id) {
    if (isSharedPlanningView()) return;
    const group = groups.find(item => item.id === id);
    if (!group || group.local_only || !window.GTScoutPlanningSync?.canWrite?.()) return;
    if (!group.share_token) {
        group.share_token = crypto.randomUUID();
        saveGroups();
    }
    const shareUrl = new URL("planering.html", window.location.href);
    shareUrl.searchParams.set("share", group.share_token);
    const modal = document.getElementById("sharePlanningModal");
    const urlInput = document.getElementById("sharePlanningUrl");
    const status = document.getElementById("sharePlanningStatus");
    document.getElementById("sharePlanningTitle").textContent = "Dela planering";
    modal.querySelector(".share-planning-description").textContent = "Alla som har länken kan visa planeringen i skrivskyddat läge.";
    urlInput.value = shareUrl.href;
    status.textContent = "";
    modal.classList.remove("hidden");
    urlInput.select();
    try {
        await navigator.clipboard.writeText(shareUrl.href);
        status.textContent = "Länken har kopierats. Du kan också markera den och kopiera manuellt.";
    } catch {
        status.textContent = "Markera länken och kopiera den manuellt.";
    }
}


async function shareMeeting(groupId, meetingId) {
    if (isSharedPlanningView()) return;
    const group = groups.find(item => item.id === groupId);
    const meeting = normalizeMeetingList(group?.meetings || []).find(item => item.id === meetingId);
    if (!group || !meeting || group.local_only || !window.GTScoutPlanningSync?.canWrite?.()) return;
    if (!group.share_token) {
        group.share_token = crypto.randomUUID();
        saveGroups();
    }
    const shareUrl = new URL("planering.html", window.location.href);
    shareUrl.searchParams.set("share", group.share_token);
    shareUrl.searchParams.set("meeting", meeting.id);
    const modal = document.getElementById("sharePlanningModal");
    const urlInput = document.getElementById("sharePlanningUrl");
    const status = document.getElementById("sharePlanningStatus");
    document.getElementById("sharePlanningTitle").textContent = "Dela möte";
    modal.querySelector(".share-planning-description").textContent = "Alla som har länken kan visa just det här mötet i läsvyn.";
    urlInput.value = shareUrl.href;
    status.textContent = "";
    modal.classList.remove("hidden");
    urlInput.select();
    try {
        await navigator.clipboard.writeText(shareUrl.href);
        status.textContent = "Länken har kopierats. Du kan också markera den och kopiera manuellt.";
    } catch {
        status.textContent = "Markera länken och kopiera den manuellt.";
    }
}

function loadBadgeNotesForTransfer() {
    try {
        const notes = JSON.parse(localStorage.getItem(BADGE_NOTES_STORAGE_KEY));
        return notes && typeof notes === "object" && !Array.isArray(notes) ? notes : {};
    } catch {
        return {};
    }
}

function showTransferInfoModal(title, rows) {
    const titleEl = document.getElementById("exportInfoTitle");
    const bodyEl = document.getElementById("exportInfoBody");
    const modalEl = document.getElementById("exportInfoModal");
    if (!titleEl || !bodyEl || !modalEl) return;

    titleEl.textContent = title;
    bodyEl.innerHTML = rows
        .map(row => `<p><strong>${escapeHtml(row.label)}:</strong> ${escapeHtml(row.value)}</p>`)
        .join("");
    modalEl.classList.remove("hidden");
}

function exportPlannings() {
    const badgeNotes = loadBadgeNotesForTransfer();
    const exportData = {
        format: "gtscout-planeringar",
        version: 1,
        plannings: groups.map(group => ({
            name: group.name,
            level: group.level,
            year: Number.isFinite(getGroupYearValue(group)) ? getGroupYearValue(group) : "",
            term: getGroupTermValue(group),
            note: typeof group.note === "string" ? group.note : "",
            badges: Array.isArray(group.badges) ? group.badges : [],
            activities: Array.isArray(group.activities) ? group.activities : [],
            meetings: normalizeMeetingList(Array.isArray(group.meetings) ? group.meetings : [])
        })),
        badgeNotes,
        customActivities: loadCustomActivities(),
        customBadgeActivities: loadCustomBadgeActivities()
    };
    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" });
    const downloadUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = downloadUrl;
    link.download = `gtscout-planeringar-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(downloadUrl);

    const activityCount = groups.reduce((count, group) =>
        count + (Array.isArray(group.activities) ? group.activities.length : 0), 0);
    const exportFileName = `gtscout-planeringar-${new Date().toISOString().slice(0, 10)}.json`;
    showTransferInfoModal("Export klar", [
        { label: "Planeringar", value: String(groups.length) },
        { label: "Aktiviteter", value: String(activityCount) },
        { label: "Anteckningsfält", value: String(Object.keys(badgeNotes).length) },
        { label: "Fil", value: exportFileName }
    ]);
}

function openPdfSelection(selectedGroupId = null) {
    meetingSelectionGroupId = selectedGroupId && groups.some(group => group.id === selectedGroupId)
        ? selectedGroupId
        : groups[0]?.id || null;
    document.querySelector("input[name='meetingPrintMode'][value='overview']").checked = true;
    populateMeetingPlanningSelect();
    updatePrintSelectionMode();
    document.getElementById("pdfSelectionModal").classList.remove("hidden");
}

function openMeetingPdfSelection(groupId, meetingId) {
    if (!groups.some(group => group.id === groupId)) return;
    meetingSelectionGroupId = groupId;
    document.querySelector("input[name='meetingPrintMode'][value='detailed']").checked = true;
    populateMeetingPlanningSelect();
    meetingSelectionState = new Set([meetingId]);
    renderMeetingSelectionList();
    updatePrintSelectionMode();
    document.getElementById("pdfSelectionModal").classList.remove("hidden");
}

function renderMeetingSelectionList() {
    const list = document.getElementById("meetingSelectionList");
    const group = groups.find(item => item.id === meetingSelectionGroupId);
    const meetings = group ? normalizeMeetingList(group.meetings || []) : [];
    const arrangements = group ? normalizePlanningArrangementLinks(group.arrangements) : [];
    const selectedMode = document.querySelector("input[name='meetingPrintMode']:checked")?.value || "overview";
    const entries = [
        ...meetings.map(meeting => ({ type: "meeting", id: meeting.id, date: meeting.date || "9999-99-99", meeting })),
        ...arrangements.map(link => {
            const arrangement = allArrangemang.find(item => item.id === link.id);
            const details = arrangement ? getPlanningArrangementSnapshot(arrangement) : link;
            return { type: "arrangement", id: link.id, date: details.start_date || "9999-99-99", details, responsible: link.responsible, missing: !arrangement };
        })
    ].sort((left, right) => left.date.localeCompare(right.date) || left.type.localeCompare(right.type, "sv"));
    list.replaceChildren();
    entries.forEach(entry => {
        const label = document.createElement("label");
        label.className = `pdf-selection-option${entry.type === "arrangement" ? " pdf-selection-option--arrangement" : ""}${entry.missing ? " pdf-selection-option--missing" : ""}`;
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.value = entry.id;
        checkbox.dataset.selectionType = entry.type;
        checkbox.disabled = entry.type === "arrangement" && selectedMode === "detailed";
        checkbox.checked = entry.type === "meeting"
            ? meetingSelectionState.has(entry.id)
            : arrangementSelectionState.has(entry.id);
        checkbox.addEventListener("change", () => {
            const selection = entry.type === "meeting" ? meetingSelectionState : arrangementSelectionState;
            if (checkbox.checked) selection.add(entry.id);
            else selection.delete(entry.id);
            updatePrintAvailability();
        });
        const text = document.createElement("span");
        const name = document.createElement("strong");
        const details = document.createElement("small");
        if (entry.type === "meeting") {
            name.textContent = `Träff ${entry.meeting.week || "-"}`;
            details.textContent = entry.meeting.date || "Datum saknas";
        } else {
            name.textContent = entry.details.title || `Arrangemang (${entry.id})`;
            const departments = entry.details.departments.join(", ");
            details.textContent = `${getPlanningArrangementDateLabel(entry.details)}${departments ? ` · ${departments}` : ""}${entry.responsible ? ` · Ansvarig: ${entry.responsible}` : ""}${entry.missing ? " · Saknas i arrangemangsregistret" : ""}`;
            label.title = selectedMode === "detailed" ? "Arrangemang skrivs inte ut i mötesdetaljläget" : "Arrangemang";
        }
        text.append(name, details);
        label.append(checkbox, text);
        list.appendChild(label);
    });
}

function populateMeetingPlanningSelect() {
    const select = document.getElementById("meetingPlanningSelect");
    const sortedGroups = groups
        .sort((left, right) => {
        const leftOrder = getGroupSortValue(left);
        const rightOrder = getGroupSortValue(right);
        if (left.level !== right.level) return left.level.localeCompare(right.level, "sv");
        if (leftOrder.year !== rightOrder.year) return leftOrder.year - rightOrder.year;
        if (leftOrder.term !== rightOrder.term) return leftOrder.term - rightOrder.term;
        return String(left.name || "").localeCompare(String(right.name || ""), "sv");
        });
    select.replaceChildren();
    sortedGroups.forEach(group => {
        const option = document.createElement("option");
        const meetingCount = normalizeMeetingList(group.meetings || []).length;
        const arrangementCount = normalizePlanningArrangementLinks(group.arrangements).length;
        option.value = group.id;
        const counts = [
            `${meetingCount} ${meetingCount === 1 ? "möte" : "möten"}`,
            ...(arrangementCount ? [`${arrangementCount} arrangemang`] : [])
        ].join(", ");
        option.textContent = `${group.name} - ${group.level} (${counts})`;
        select.appendChild(option);
    });
    if (!sortedGroups.some(group => group.id === meetingSelectionGroupId)) {
        meetingSelectionGroupId = sortedGroups[0]?.id || null;
    }
    select.value = meetingSelectionGroupId || "";
    const group = groups.find(item => item.id === meetingSelectionGroupId);
    meetingSelectionState = new Set(normalizeMeetingList(group?.meetings || []).map(meeting => meeting.id));
    arrangementSelectionState = new Set(normalizePlanningArrangementLinks(group?.arrangements).map(arrangement => arrangement.id));
    renderMeetingSelectionList();
}

function updatePrintSelectionMode() {
    document.getElementById("meetingPrintSelection").classList.remove("hidden");
    document.getElementById("generatePdfBtn").textContent = "Skriv ut planering";
    renderMeetingSelectionList();
    updatePrintAvailability();
}

function updatePrintAvailability() {
    const selectedMode = document.querySelector("input[name='meetingPrintMode']:checked")?.value || "overview";
    const group = groups.find(item => item.id === meetingSelectionGroupId);
    const hasMeetings = normalizeMeetingList(group?.meetings || []).length > 0;
    const hasArrangements = normalizePlanningArrangementLinks(group?.arrangements).length > 0;
    const hasSelectedMeetings = meetingSelectionState.size > 0;
    const hasSelectedItems = hasSelectedMeetings || arrangementSelectionState.size > 0;
    const noLeaderContent = selectedMode === "leader" && ((!hasMeetings && !hasArrangements) || !hasSelectedItems);
    const noDetailedMeeting = selectedMode === "detailed" && (!hasMeetings || !hasSelectedMeetings);
    const unavailable = noLeaderContent || noDetailedMeeting;
    const availability = document.getElementById("meetingPrintAvailability");
    availability.classList.toggle("hidden", !unavailable);
    availability.textContent = noDetailedMeeting && !hasMeetings
        ? "Den valda planeringen saknar möten. Välj Översikt eller en planering med möten."
        : noDetailedMeeting ? "Markera minst ett möte för att skriva ut."
            : noLeaderContent && !hasMeetings && !hasArrangements ? "Den valda planeringen saknar möten och arrangemang. Välj Översikt eller en planering med innehåll."
                : noLeaderContent ? "Markera minst ett möte eller arrangemang för att skriva ut."
                    : "";
    document.getElementById("generatePdfBtn").disabled = unavailable;
}

// Soltider beräknas i den delade modulen js/sun-times.js. Kårens hemmaplats
// (admin → kår) används som standard, med Gullbrandstorp som reserv.
const SUNSET_ICON_SVG = window.GTScoutSunTimes?.SUNSET_ICON_SVG || "";

function calculateSunsetTime(dateStr, lat, lon) {
    return window.GTScoutSunTimes?.sunsetTime(dateStr, lat, lon) || "";
}

function formatShortDateSv(dateStr) {
    if (!dateStr) return "";
    const [year, month, day] = String(dateStr).split("-").map(Number);
    if (!year || !month || !day) return "";
    return `${day}/${month}`;
}

function getWeekdaySv(dateStr) {
    if (!dateStr) return "";
    const date = new Date(`${dateStr}T00:00:00`);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleDateString("sv-SE", { weekday: "long" });
}

function getShortWeekdaySv(dateStr) {
    const weekday = getWeekdaySv(dateStr);
    return weekday.charAt(0).toUpperCase() + weekday.charAt(1);
}

function generatePlanningPdf(selectedIds, printMode = "planning", selectedMeetingIds = null, selectedArrangementIds = null) {
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
        alert("Kunde inte öppna PDF-vyn. Tillåt popupfönster för den här sidan.");
        return;
    }

    const badgeNotes = loadBadgeNotesForTransfer();
    const selectedGroups = groups.filter(group => selectedIds.has(group.id));
    const resolveImage = imagePath => imagePath ? new URL(imagePath, window.location.href).href : "";
    const isMeetingDetailPrint = printMode === "meeting-detail";
    const isMeetingOverviewPrint = printMode === "meeting-overview";
    const isMeetingLeaderPrint = printMode === "meeting-leader";
    const usesLeaderHeader = isMeetingLeaderPrint || isMeetingOverviewPrint;
    const renderBadge = (badgeId, group) => {
        const marke = allMarken.find(item => item.id === badgeId);
        if (!marke) return `<p class="missing-badge">Märke ${escapeHtml(badgeId)} kunde inte hittas.</p>`;

        const formatCriterion = value => escapeHtml(value)
            .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
            .replace(/\n/g, "<br>");
        const criteria = Array.isArray(marke.kriterier) && marke.kriterier.length > 0
            ? `<div class="pdf-criteria"><strong>Kriterier:</strong><ul>${marke.kriterier.map(criterion => `<li>${formatCriterion(criterion)}</li>`).join("")}</ul></div>`
            : "";
        const note = badgeNotes[marke.id]
            ? `<p><strong>Anteckning:</strong> ${renderLinkedText(badgeNotes[marke.id])}</p>`
            : "";
        const badgeActivityIds = getBadgeActivityIds(marke);
        const plannedActivityIds = Array.isArray(group.activities) ? group.activities : [];
        const badgeActivities = badgeActivityIds
            .filter(activityId => plannedActivityIds.includes(activityId))
            .map(activityId => ({
                id: activityId,
                activity: allAktiviteter.find(activity => activity.id === activityId)
            }));
        const activities = showPlanningActivities && badgeActivities.length > 0
            ? `<div class="pdf-badge-activities"><strong>Aktiviteter:</strong>${badgeActivities.map(activity => renderActivity(activity.id)).join("")}</div>`
            : "";
        const image = resolveImage(marke.bild);

        return `
            <article class="pdf-badge">
                ${image ? `<img src="${escapeHtml(image)}" alt="${escapeHtml(marke.namn)}">` : ""}
                <div>
                    <h3>${escapeHtml(marke.namn)}</h3>
                    ${marke.inledning ? `<p>${formatCriterion(marke.inledning)}</p>` : ""}
                    ${criteria}
                    ${activities}
                    ${note}
                    <p class="pdf-category"><strong>Kategori:</strong> ${escapeHtml(marke.kategori || "Övrigt")}</p>
                    <p><strong>Målgrupp:</strong> ${escapeHtml(formatTargetGroups(marke))}</p>
                    
                </div>
            </article>
        `;
    };
    const renderActivity = (activityId, includeHandwritingSpace = false, handwritingRows = 3, responsible = "", includeCategory = true) => {
        const activity = allAktiviteter.find(item => item.id === activityId);
        if (!activity) return `<p class="missing-badge">Aktivitet ${escapeHtml(activityId)} kunde inte hittas.</p>`;
        const material = Array.isArray(activity.material) ? activity.material.join(", ") : "";
        const activityDetails = `${includeCategory && activity.kategori ? `<p><strong>Kategori:</strong> ${escapeHtml(activity.kategori)}</p>` : ""}${activity.beskrivning ? `<p><strong>Beskrivning:</strong> ${renderLinkedText(activity.beskrivning)}</p>` : ""}${formatActivityTime(activity) ? `<p><strong>Tid:</strong> ${escapeHtml(formatActivityTime(activity))}</p>` : ""}${material ? `<p><strong>Material:</strong> ${escapeHtml(material)}</p>` : ""}${activity.genomforande ? `<p><strong>Genomförande:</strong> ${renderLinkedText(activity.genomforande)}</p>` : ""}`;
        if (includeHandwritingSpace) {
            return `<div class="pdf-activity"><div class="pdf-meeting-detail-preparations-grid"><div><h4>${escapeHtml(activity.namn)}</h4>${activityDetails}<div class="pdf-handwriting-space" aria-label="Skrivyta för egna aktivitetsanteckningar">${"<span></span>".repeat(handwritingRows)}</div></div><div><h4>Ansvarig</h4>${responsible ? `<p>${renderLinkedText(responsible)}</p>` : ""}<div class="pdf-handwriting-space" aria-label="Skrivyta för aktivitetens ansvarig">${"<span></span>".repeat(handwritingRows)}</div></div></div></div>`;
        }
        return `<div class="pdf-activity"><h4>${escapeHtml(activity.namn)}</h4>${activityDetails}</div>`;
    };
    const renderMeeting = (group, meeting) => {
        const meetingBadges = sortBadgesForDisplay(
            getMeetingBadgeIds(meeting)
                .map(badgeId => allMarken.find(item => item.id === badgeId))
                .filter(Boolean),
            Array.isArray(group.badges) ? group.badges : []
        );
        const selectedActivities = meeting.activities || [];
        const selectedGames = meeting.games || [];
        const badgeImages = meetingBadges.length > 0
            ? meetingBadges.map(badge => `<img class="pdf-meeting-badge" src="${escapeHtml(resolveImage(badge.bild))}" alt="${escapeHtml(badge.namn)}" title="${escapeHtml(badge.namn)}">`).join("")
            : "";
        return `<article class="pdf-meeting">
            <div class="pdf-meeting-header">
                ${badgeImages}
                <h3>Träff ${escapeHtml(meeting.week || "-")}${meeting.date ? ` <span>(${escapeHtml(meeting.date)})</span>` : ""}</h3>
            </div>
            ${meeting.notes ? `<p class="pdf-meeting-notes">${escapeHtml(meeting.notes)}</p>` : ""}
            ${selectedGames.length > 0 ? `<p><strong>Lek:</strong> ${selectedGames.map(activityId => {
                const activity = allAktiviteter.find(item => item.id === activityId);
                return activity ? escapeHtml(activity.namn) : `<span class="missing-activity">Lek saknas (${escapeHtml(activityId)})</span>`;
            }).join(", ")}</p>` : ""}
            ${selectedActivities.length > 0 ? `<p><strong>Aktiviteter:</strong> ${selectedActivities.map(activityId => {
                const activity = allAktiviteter.find(item => item.id === activityId);
                return activity ? escapeHtml(activity.namn) : `<span class="missing-activity">Aktivitet saknas (${escapeHtml(activityId)})</span>`;
            }).join(", ")}</p>` : ""}
            ${meeting.responsible ? `<p><strong>Ansvarig:</strong> ${escapeHtml(meeting.responsible)}</p>` : ""}
        </article>`;
    };
    const renderLeaderTable = (group, meetings, selectedArrangementIds = null) => {
        const entries = getPlanningPrintTimelineEntries(group, meetings, selectedArrangementIds);
        const rows = entries.map(entry => {
            if (entry.type === "arrangement") {
                const { arrangement, details, responsible, statusLabel } = entry;
                const endDate = details.end_date && details.end_date !== details.start_date ? details.end_date : "";
                const dateLabel = `${formatShortDateSv(details.start_date)}${endDate ? `–${formatShortDateSv(endDate)}` : ""}`;
                const weekdayLabel = `${getShortWeekdaySv(details.start_date)}${endDate ? `–${getShortWeekdaySv(endDate)}` : ""}`;
                const extraDetails = [details.location, details.departments.join(", "), statusLabel].filter(Boolean).map(escapeHtml).join(" · ");
                const missing = !arrangement ? `<p class="missing-activity">Arrangemang saknas i registret</p>` : "";
                return `<tr class="pdf-leader-row-last pdf-leader-arrangement-row"><td class="pdf-leader-meeting-edge">${escapeHtml(dateLabel || "-")}</td><td class="pdf-leader-meeting-edge">${escapeHtml(weekdayLabel)}</td><td><p class="pdf-leader-activity"><strong>${escapeHtml(details.title || `Arrangemang (${details.id})`)}</strong></p><p>Arrangemang${extraDetails ? ` · ${extraDetails}` : ""}</p>${missing}</td><td>${escapeHtml(responsible || "")}</td><td class="pdf-leader-meeting-edge"></td></tr>`;
            }
            const meeting = entry.meeting;
            const sunset = calculateSunsetTime(meeting.date);
            const meetingActivities = (meeting.activities || [])
                .map(activityId => allAktiviteter.find(item => item.id === activityId))
                .filter(Boolean);
            const meetingGames = (meeting.games || [])
                .map(activityId => allAktiviteter.find(item => item.id === activityId))
                .filter(Boolean);

            const blocks = [];
            if (meeting.notes || meeting.responsible) {
                blocks.push({
                    activity: meeting.notes ? `<p>${renderLinkedText(meeting.notes)}</p>` : "",
                    responsible: meeting.responsible ? renderLinkedText(meeting.responsible) : ""
                });
            }
            meetingGames.forEach(game => {
                blocks.push({
                    activity: `<p class="pdf-leader-activity">${escapeHtml(game.namn)}</p>`,
                    responsible: meeting.gameResponsible?.[game.id] ? renderLinkedText(meeting.gameResponsible[game.id]) : ""
                });
            });
            meetingActivities.forEach(activity => {
                blocks.push({
                    activity: `<p class="pdf-leader-activity"><strong>${escapeHtml(activity.namn)}</strong>${activity.beskrivning ? ` - ${renderLinkedText(activity.beskrivning)}` : ""}</p>`,
                    responsible: meeting.activityResponsible?.[activity.id] ? renderLinkedText(meeting.activityResponsible[activity.id]) : ""
                });
            });
            if (blocks.length === 0) blocks.push({ activity: "", responsible: "" });
            if (meeting.location) {
                const locationLine = `<p class="pdf-leader-location">${escapeHtml(meeting.location)}</p>`;
                blocks[0].activity = locationLine + blocks[0].activity;
            }

            return blocks.map((block, index) => {
                const isLast = index === blocks.length - 1;
                const rowClass = isLast ? " class=\"pdf-leader-row-last\"" : "";
                return index === 0
                    ? `<tr${rowClass}>
                        <td class="pdf-leader-meeting-edge" rowspan="${blocks.length}">${escapeHtml(formatShortDateSv(meeting.date))}</td>
                        <td class="pdf-leader-meeting-edge" rowspan="${blocks.length}">${escapeHtml(getShortWeekdaySv(meeting.date))}</td>
                        <td>${block.activity}</td>
                        <td>${block.responsible}</td>
                        <td class="pdf-leader-meeting-edge" rowspan="${blocks.length}">${sunset ? escapeHtml(sunset) : ""}</td>
                    </tr>`
                    : `<tr${rowClass}>
                        <td>${block.activity}</td>
                        <td>${block.responsible}</td>
                    </tr>`;
            }).join("");
        }).join("");
        return `<table class="pdf-leader-table">
            <thead>
                <tr>
                    <th>Datum</th>
                    <th>Dag</th>
                    <th>Aktivitet</th>
                    <th>Ansvarig</th>
                    <th>Solnedgång</th>
                </tr>
            </thead>
            <tbody>${rows || `<tr><td colspan="5">Inga möten valdes.</td></tr>`}</tbody>
        </table>`;
    };
    const renderMeetingBadgeOverview = (group, meetings) => {
        const badgeIds = [...new Set(meetings.flatMap(meeting => getMeetingBadgeIds(meeting)))];
        return badgeIds.length > 0
            ? badgeIds.map(badgeId => renderBadge(badgeId, group)).join("")
            : "";
    };
    const renderMeetingActivityOverview = meetings => {
        const activityIds = [...new Set(meetings.flatMap(meeting => [
            ...(meeting.games || []),
            ...(meeting.activities || [])
        ]))];
        return activityIds.length > 0
            ? activityIds.map(activityId => renderActivity(activityId)).join("")
            : "";
    };
    const renderMeetingDetailPage = (group, meeting) => {
        const badges = getMeetingBadgeIds(meeting)
            .map(badgeId => allMarken.find(item => item.id === badgeId))
            .filter(Boolean);
        const selectedActivities = (meeting.activities || [])
            .map(activityId => allAktiviteter.find(item => item.id === activityId))
            .filter(Boolean);
        const selectedGames = (meeting.games || [])
            .map(activityId => allAktiviteter.find(item => item.id === activityId))
            .filter(Boolean);
        const badgeInfo = badges.length > 0
            ? `<div class="pdf-meeting-detail-summary">${badges.map(badge => `<div class="pdf-meeting-detail-badge"><img src="${escapeHtml(resolveImage(badge.bild))}" alt="${escapeHtml(badge.namn)}"><span>${escapeHtml(badge.namn)}</span></div>`).join("")}</div>`
            : `<div class="pdf-meeting-detail-summary"><p><strong>Märken:</strong> -</p></div>`;
        const notesContent = `<h4>Anteckningar</h4>${meeting.notes ? `<p>${renderLinkedText(meeting.notes)}</p>` : ""}<div class="pdf-handwriting-space" aria-label="Skrivyta för mötesanteckningar"><span></span><span></span><span></span></div>`;
        const preparationsContent = `<div class="pdf-meeting-detail-preparations-grid"><div><h4>Förberedelser</h4><div class="pdf-handwriting-space" aria-label="Skrivyta för förberedelser"><span></span><span></span><span></span><span></span><span></span></div></div><div><h4>Ansvarig</h4><div class="pdf-handwriting-space" aria-label="Skrivyta för ansvarig"><span></span><span></span><span></span><span></span><span></span></div></div></div>`;
        const templateSections = [
            {
                title: "Inledningscermoni",
                text: "Mötet inleds med en ceremoni. Syftet är att varje scout ska bli sedd och välkomnad samt att skapa tydlig start på mötet. Att samla scouterna i en ring och hissa flaggan eller skicka runt något är vanligt."
            },
            {
                title: "Lek",
                text: "Sedan leker vi ofta en lek. Syftet är att ha roligt, lära känna varandra och att scouterna får röra på sig."
            },
            {
                title: "Aktivitet",
                text: "Därefter kommer mötets innehåll, det som ni ledare planerat att scouterna ska lära sig/öva på/tänka och känna kring."
            },
            {
                title: "Reflektion",
                text: "Efter aktiviteten samlas vi för reflektion i patrull eller i stor grupp beroende på scouternas behov och ledartillgång."
            },
            {
                title: "Avslutningscermoni",
                text: "Avslutningsvis är det dags för ceremoni igen. Den här gången är syftet att tacka för idag, markera ett tydligt slut på mötet och berätta vad som händer nästa gång."
            }
        ].map(section => `
            <div class="pdf-meeting-detail-section">
                <h4>${escapeHtml(section.title)}</h4>
                <div class="pdf-meeting-detail-section-content">
                    <p>${escapeHtml(section.text)}</p>
                    ${section.title === "Aktivitet"
                        ? `${selectedActivities.length > 0 ? selectedActivities.map(activity => renderActivity(activity.id, true, 3, meeting.activityResponsible?.[activity.id] || "")).join("") : ""}${selectedActivities.length === 0 ? `<div class="pdf-meeting-detail-preparations-grid"><div><h4 aria-hidden="true">&nbsp;</h4><div class="pdf-handwriting-space" aria-label="Skrivyta för aktiviteter"><span></span><span></span><span></span></div></div><div><h4>Ansvarig</h4><div class="pdf-handwriting-space" aria-label="Skrivyta för aktivitetens ansvarig"><span></span><span></span><span></span></div></div></div>` : ""}`
                        : ""}
                    ${section.title === "Lek"
                        ? `${selectedGames.length > 0 ? selectedGames.map(activity => renderActivity(activity.id, true, 1, meeting.gameResponsible?.[activity.id] || "", false)).join("") : ""}${selectedGames.length === 0 ? `<div class="pdf-meeting-detail-preparations-grid"><div><h4 aria-hidden="true">&nbsp;</h4><div class="pdf-handwriting-space" aria-label="Skrivyta för egna anteckningar"><span></span></div></div><div><h4>Ansvarig</h4><div class="pdf-handwriting-space" aria-label="Skrivyta för lekens ansvarig"><span></span></div></div></div>` : ""}`
                        : ""}
                </div>
            </div>
        `).join("");
        return `
            <section class="pdf-meeting-detail-page">
                <div class="pdf-meeting-detail-info">
                    <div class="pdf-meeting-detail-card">
                        ${notesContent}
                        ${badgeInfo}
                    </div>
                </div>
                <div class="pdf-meeting-detail-sections">
                    ${templateSections}
                </div>
                <div class="pdf-meeting-detail-card pdf-meeting-detail-preparations">
                    ${preparationsContent}
                </div>
            </section>
        `;
    };
    const renderCompactDocumentHeader = (group, title, details = "") => `
        <header class="pdf-document-header pdf-document-header--compact">
            <img class="pdf-document-logo pdf-document-logo--small" src="${escapeHtml(resolveImage("./images/icons/GTorp_250px.png"))}" alt="Gullbrandstorps Scoutkår">
            <div class="pdf-document-header-heading">
                <h1>${escapeHtml(title)} - ${escapeHtml(group.name || "")}</h1>
                ${details ? `<p>${details}</p>` : ""}
            </div>
            ${getLevelIcon(group.level) ? `<img class="pdf-document-logo pdf-document-logo--small pdf-document-logo--right" src="${escapeHtml(resolveImage(getLevelIcon(group.level)))}" alt="${escapeHtml(group.level || "")}">` : ""}
        </header>
    `;

    const planningSections = selectedGroups.map(group => {
        const planningIcon = getLevelIcon(group.level);
        const icon = planningIcon
            ? `<img class="pdf-planning-icon" src="${escapeHtml(resolveImage(planningIcon))}" alt="${escapeHtml(group.level)}">`
            : "";
        const noteText = String(group.note ?? "").trim();
        const plannedActivityIds = Array.isArray(group.activities) ? group.activities : [];
        const linkedActivityIds = new Set((Array.isArray(group.badges) ? group.badges : []).flatMap(badgeId => {
            const marke = allMarken.find(item => item.id === badgeId);
            return marke ? getBadgeActivityIds(marke) : [];
        }));
        const unassignedActivities = plannedActivityIds.filter(activityId => !linkedActivityIds.has(activityId));
        const meetings = normalizeMeetingList(Array.isArray(group.meetings) ? group.meetings : [])
            .filter(meeting => !selectedMeetingIds || selectedMeetingIds.has(meeting.id));

        if (isMeetingDetailPrint) {
            return meetings.map(meeting => `
                <section class="pdf-planning pdf-planning--meeting-detail">
                    ${renderCompactDocumentHeader(group, `Träff ${meeting.week || "-"}`, `${escapeHtml(meeting.date || "-")} &middot; Ansvarig: ${escapeHtml(meeting.responsible || "-")} &middot; Plats: ${escapeHtml(meeting.location || "-")} &middot; Skymning: ${escapeHtml(calculateSunsetTime(meeting.date) || "-")}`)}
                    ${renderMeetingDetailPage(group, meeting)}
                </section>
            `).join("") || "<p>Inga möten valdes.</p>";
        }

        if (isMeetingLeaderPrint) {
            return `
            <section class="pdf-planning pdf-planning--leader">
                ${renderLeaderTable(group, meetings, selectedArrangementIds)}
            </section>
            `;
        }

        if (isMeetingOverviewPrint) {
            const hasMeetings = meetings.length > 0;
            const hasArrangements = normalizePlanningArrangementLinks(group.arrangements)
                .some(link => !selectedArrangementIds || selectedArrangementIds.has(link.id));
            const badgeOverview = hasMeetings
                ? renderMeetingBadgeOverview(group, meetings)
                : (group.badges || []).map(badgeId => renderBadge(badgeId, group)).join("");
            const activityOverview = hasMeetings
                ? renderMeetingActivityOverview(meetings)
                : (group.activities || []).map(activityId => renderActivity(activityId)).join("");
            return `
            ${badgeOverview ? `<section class="pdf-planning pdf-planning--meeting-overview">
                ${renderCompactDocumentHeader(group, "Översikt")}
                <h2 class="pdf-planning-heading">Märken</h2>
                ${badgeOverview}
            </section>` : ""}
            ${activityOverview ? `<section class="pdf-planning pdf-planning--meeting-overview">
                ${renderCompactDocumentHeader(group, "Översikt")}
                <h2 class="pdf-planning-heading">Aktiviteter</h2>
                ${activityOverview}
            </section>` : ""}
            ${hasMeetings || hasArrangements ? `<section class="pdf-planning pdf-planning--leader">
                ${renderCompactDocumentHeader(group, "Översikt")}
                <h2 class="pdf-planning-heading">${hasMeetings ? "Ledaröversikt" : "Tidsöversikt"}</h2>
                ${renderLeaderTable(group, meetings, selectedArrangementIds)}
            </section>` : ""}
            ${!badgeOverview && !activityOverview && !hasArrangements ? `<section class="pdf-planning pdf-planning--meeting-overview">
                ${renderCompactDocumentHeader(group, "Översikt")}
            </section>` : ""}
            `;
        }

        const scheduleMarkup = renderPlanningScheduleForPrint(group, showPlanningMeetings ? meetings : [], renderMeeting, selectedArrangementIds);

        return `
        <section class="pdf-planning">
            <h2 class="pdf-planning-heading">${icon}<span>${escapeHtml(group.name)} - ${escapeHtml(group.level)}</span></h2>
            ${noteText ? `<p class="pdf-planning-note">${renderLinkedText(noteText)}</p>` : ""}
            <p class="pdf-planning-intro">Följande märken är planerade:</p>
            ${Array.isArray(group.badges) && group.badges.length > 0
                ? group.badges.map(badgeId => renderBadge(badgeId, group)).join("")
                : "<p>Inga märken planerade.</p>"}
            ${showPlanningActivities && unassignedActivities.length > 0
                ? `<div class="pdf-activities"><h3>Övriga aktiviteter</h3>${unassignedActivities.map(activityId => renderActivity(activityId)).join("")}</div>`
                : ""}
            ${scheduleMarkup}
        </section>
        `;
    }).join("");

    const printTitle = isMeetingOverviewPrint
        ? "Gullbrandstorps Scoutkårs Mötesöversikt"
        : isMeetingDetailPrint
            ? "Gullbrandstorps Scoutkårs Mötesplanering"
            : isMeetingLeaderPrint
                ? "Gullbrandstorps Scoutkårs Ledarplanering"
                : "Gullbrandstorps Scoutkårs Planeringsöversikt";

    printWindow.document.open();
    printWindow.document.write(`<!DOCTYPE html>
        <html lang="sv">
        <head>
            <meta charset="UTF-8">
            <title>${escapeHtml(printTitle)}</title>
            <style>
                @page { size: A4; margin: 10mm 12mm 10mm 10mm; }
                * { box-sizing: border-box; }
                body { margin: 0; color: #172b4d; font: 11pt Arial, sans-serif; line-height: 1.45; }
                .pdf-document-header { display: flex; align-items: center; gap: 12px; margin-bottom: 18px; }
                .pdf-document-header--compact .pdf-document-header-heading { flex: 1; text-align: center; }
                .pdf-document-header--compact > h1 { flex: 1; text-align: center; }
                .pdf-document-header--compact h1 { margin: 0; }
                .pdf-document-header-heading p { margin: 3px 0 0; color: #536477; font-size: 10pt; }
                .pdf-document-logo { width: 28mm; height: 28mm; object-fit: contain; flex: 0 0 28mm; }
                .pdf-document-logo--small { width: 14mm; height: 14mm; flex-basis: 14mm; }
                .pdf-document-logo--right { margin-left: auto; }
                h1 { margin: 0; color: #003660; font-size: 22pt; line-height: 1.15; }
                .created { margin: 0 0 20px; color: #5b6b7a; }
                .pdf-planning { page-break-before: always; }
                .pdf-planning:first-of-type { page-break-before: auto; }
                .pdf-planning-heading { display: flex; align-items: center; gap: 10px; margin: 0; padding-bottom: 4px; border-bottom: 2px solid #003660; color: #003660; font-size: 17pt; }
                .pdf-planning-intro { margin: 8px 0 14px; color: #003660; font-size: 12pt; font-weight: 600; }
                .pdf-planning-note { margin: 8px 0 14px; color: #254b66; font-size: 11pt; line-height: 1.45; white-space: pre-wrap; }
                .pdf-planning-icon { width: 34px; height: 34px; object-fit: contain; }
                .pdf-level { margin: 6px 0 14px; font-weight: bold; }
                .pdf-badge { display: flex; gap: 14px; margin: 0 0 16px; padding: 10px 0; border-bottom: 1px solid #d0d7de; break-inside: avoid; }
                .pdf-badge img { width: 76px; height: 76px; flex: 0 0 76px; object-fit: contain; }
                .pdf-badge h3 { margin: 0 0 5px; color: #003660; font-size: 13pt; }
                .pdf-badge p { margin: 2px 0; }
                .pdf-category { margin-top: 14px !important; }
                .pdf-criteria { margin-top: 14px; }
                .pdf-criteria ul { margin: 3px 0 0 18px; padding: 0; }
                .pdf-criteria li { margin: 1px 0; }
                .pdf-badge-activities { margin-top: 14px; padding: 8px 10px; border-left: 3px solid #2f855a; background: #f0fdf4; break-inside: avoid; }
                .pdf-activity { margin-top: 6px; padding-top: 6px; border-top: 1px solid #cde8d4; }
                .pdf-activity:first-of-type { border-top: 0; padding-top: 2px; }
                .pdf-activity h4 { margin: 0 0 2px; color: #003660; font-size: 11pt; }
                .pdf-activity p { margin: 2px 0; }
                .pdf-activities { margin-top: 14px; }
                .pdf-activities h3 { color: #003660; font-size: 12pt; }
                .pdf-meetings { margin-top: 18px; break-inside: avoid; }
                .pdf-meetings > h3 { margin: 0 0 8px; color: #003660; font-size: 12pt; }
                .pdf-meeting { position: relative; margin: 0 0 8px; padding: 8px 10px; border: 1px solid #d0d7de; border-radius: 6px; break-inside: avoid; }
                .pdf-meeting-header { display: flex; align-items: center; gap: 10px; margin-bottom: 4px; }
                .pdf-meeting-header h3 { margin: 0; color: #003660; font-size: 11pt; }
                .pdf-meeting h3 span { color: #536477; font-weight: normal; }
                .pdf-meeting p { margin: 2px 0; }
                .pdf-meeting-notes { white-space: pre-wrap; }
                .pdf-meeting-badge { width: 38px; height: 38px; object-fit: contain; flex: 0 0 38px; }
                .pdf-meeting-badges { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
                .pdf-meeting-detail-page { page-break-before: always; margin: 0 0 12px; padding-top: 4px; }
                .pdf-meeting-detail-page:first-of-type { page-break-before: auto; }
                .pdf-planning--meeting-detail .pdf-meeting-detail-page { page-break-before: auto; }
                .pdf-meeting-detail-document-title { display: block; white-space: nowrap; }
                .pdf-meeting-detail-header { margin-bottom: 8px; padding-bottom: 5px; border-bottom: 2px solid #003660; }
                .pdf-meeting-detail-header h2 { margin: 0 0 6px; color: #003660; font-size: 18pt; }
                .pdf-meeting-detail-header h3 { margin: 0; color: #254b66; font-size: 14pt; }
                .pdf-meeting-detail-header h2.pdf-meeting-detail-meta { display: block; font-size: 15pt; }
                .pdf-meeting-detail-meta-row { display: flex; align-items: center; justify-content: flex-start; gap: 8px; flex-wrap: wrap; }
                .pdf-meeting-detail-meta-row img { width: 30px; height: 30px; object-fit: contain; }
                .pdf-meeting-detail-meeting-row { display: block; flex-basis: 100%; margin-top: 4px; color: #254b66; font-size: 13pt; text-align: left; }
                .pdf-meeting-detail-date-write-in { display: inline-block; width: 35mm; border-bottom: 1px solid #9aa9b8; vertical-align: baseline; }
                .pdf-meeting-detail-responsible-write-in { display: inline-block; width: 45mm; border-bottom: 1px solid #9aa9b8; vertical-align: baseline; }
                .pdf-meeting-detail-info { display: grid; grid-template-columns: 1fr; gap: 8px; margin: 8px 0; }
                .pdf-meeting-detail-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin: 16px 0; }
                .pdf-meeting-detail-card { padding: 8px 10px; border: 1px solid #d0d7de; border-radius: 8px; background: #f8fafc; }
                .pdf-meeting-detail-card h4 { margin: 0 0 5px; color: #003660; font-size: 11pt; }
                .pdf-meeting-detail-card p, .pdf-meeting-detail-card ul { margin: 4px 0; }
                .pdf-meeting-detail-summary { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; margin: 9px 0 4px; }
                .pdf-meeting-detail-badge { display: flex; align-items: center; gap: 12px; }
                .pdf-meeting-detail-badge img { width: 52px; height: 52px; object-fit: contain; }
                .pdf-meeting-detail-sections { display: grid; grid-template-columns: 1fr; gap: 7px; margin-top: 8px; }
                .pdf-meeting-detail-section { min-height: 0; padding: 7px 10px; border: 1px solid #d0d7de; border-radius: 8px; background: #f8fafc; }
                .pdf-meeting-detail-section h4 { margin: 0 0 4px; color: #003660; font-size: 11pt; }
                .pdf-meeting-detail-section-content { min-height: 0; border-top: 1px dashed #c7d2e2; padding-top: 5px; }
                .pdf-meeting-detail-section-content p { margin: 0; line-height: 1.3; }
                .pdf-meeting-detail-preparations { margin-top: 20px; break-inside: avoid; }
                .pdf-meeting-detail-preparations-grid { display: grid; grid-template-columns: 3fr 1fr; gap: 16px; }
                .pdf-activity .pdf-meeting-detail-preparations-grid > div { display: flex; flex-direction: column; }
                .pdf-activity .pdf-meeting-detail-preparations-grid .pdf-handwriting-space { margin-top: auto; }
                .pdf-handwriting-space { margin-top: 7px; padding-bottom: 5px; }
                .pdf-handwriting-space span { display: block; height: 24px; border-bottom: 1px solid #9aa9b8; }
                .missing-badge { color: #9b1c1c; }
                .pdf-leader-table { width: 100%; margin-top: 10px; border-collapse: collapse; font-size: 10pt; }
                .pdf-leader-table th, .pdf-leader-table td { padding: 6px 8px; border-left: 1px solid #b9c4cf; border-right: 1px solid #b9c4cf; text-align: left; vertical-align: top; }
                .pdf-leader-table th { border-top: 1px solid #b9c4cf; border-bottom: 1px solid #b9c4cf; background: #e8eef4; color: #003660; }
                .pdf-leader-table tr.pdf-leader-row-last td { border-bottom: 1px solid #b9c4cf; }
                .pdf-leader-table td.pdf-leader-meeting-edge { border-bottom: 1px solid #b9c4cf; }
                .pdf-leader-table tbody tr:first-child td { border-top: 1px solid #b9c4cf; }
                .pdf-leader-table tr { break-inside: avoid; }
                .pdf-leader-arrangement-row td { background: #fff8ef; }
                .pdf-leader-table td p { margin: 0 0 6px; }
                .pdf-leader-table td p:last-child { margin-bottom: 0; }
                .pdf-leader-activity { color: #254b66; }
                .pdf-leader-location { color: #536477; font-style: italic; }
            </style>
        </head>
        <body>
            ${isMeetingDetailPrint || isMeetingOverviewPrint ? "" : `<header class="pdf-document-header${usesLeaderHeader ? " pdf-document-header--compact" : ""}">
                <img class="pdf-document-logo${usesLeaderHeader ? " pdf-document-logo--small" : ""}" src="${escapeHtml(resolveImage("./images/icons/GTorp_250px.png"))}" alt="Gullbrandstorps Scoutkår">
                <h1>${usesLeaderHeader ? `${isMeetingOverviewPrint ? "Grovplanering" : "Ledarplanering"} - ${escapeHtml(selectedGroups[0]?.name || "")}` : escapeHtml(printTitle)}</h1>
                ${usesLeaderHeader && getLevelIcon(selectedGroups[0]?.level) ? `<img class="pdf-document-logo pdf-document-logo--small pdf-document-logo--right" src="${escapeHtml(resolveImage(getLevelIcon(selectedGroups[0].level)))}" alt="${escapeHtml(selectedGroups[0].level || "")}">` : ""}
            </header>`}
            ${planningSections || "<p>Inga planeringar valdes.</p>"}
            <p class="created">Exporterad ${escapeHtml(new Date().toLocaleDateString("sv-SE"))}</p>
            <script>
                let printFlowFinished = false;
                let printFlowStarted = false;
                let awaitingPrintCompletion = false;
                let printDialogShown = false;
                const closePrintWindow = () => {
                    if (printFlowFinished) return;
                    printFlowFinished = true;
                    window.removeEventListener("blur", handlePrintBlur);
                    window.removeEventListener("focus", handlePrintFocus);
                    document.removeEventListener("visibilitychange", handleVisibilityChange);
                    setTimeout(() => window.close(), 0);
                };
                const handlePrintBlur = () => {
                    if (awaitingPrintCompletion) printDialogShown = true;
                };
                const handlePrintFocus = () => {
                    if (awaitingPrintCompletion && printDialogShown) closePrintWindow();
                };
                const handleVisibilityChange = () => {
                    if (document.visibilityState === "hidden") {
                        awaitingPrintCompletion = true;
                        printDialogShown = true;
                    } else if (awaitingPrintCompletion && printDialogShown) {
                        closePrintWindow();
                    }
                };
                const startPrintFlow = () => {
                    if (printFlowStarted) return;
                    printFlowStarted = true;
                    window.focus();
                    setTimeout(() => {
                        awaitingPrintCompletion = true;
                        window.print();
                    }, 0);
                };
                window.addEventListener("blur", handlePrintBlur);
                window.addEventListener("focus", handlePrintFocus);
                document.addEventListener("visibilitychange", handleVisibilityChange);
                document.addEventListener("DOMContentLoaded", startPrintFlow, { once: true });
                window.addEventListener("load", startPrintFlow, { once: true });
                if (document.readyState !== "loading") startPrintFlow();
                window.addEventListener("afterprint", () => {
                    closePrintWindow();
                }, { once: true });
            </script>
        </body>
        </html>`);
    printWindow.document.close();
}

function getImportedPlanningName(name, level) {
    let candidate = name;
    let suffix = 2;
    while (groups.some(group => group.name === candidate && group.level === level)) {
        candidate = `${name} (${suffix++})`;
    }
    return candidate;
}

function importPlannings(file) {
    const reader = new FileReader();
    reader.onload = async () => {
        try {
            const parsed = JSON.parse(reader.result);
            const importedActivities = parsed && !Array.isArray(parsed) && Array.isArray(parsed.customActivities)
                ? parsed.customActivities.filter(activity => activity && typeof activity.id === "string" && typeof activity.namn === "string")
                : [];
            const importedActivityLinks = parsed && !Array.isArray(parsed) && parsed.customBadgeActivities && typeof parsed.customBadgeActivities === "object"
                ? parsed.customBadgeActivities
                : {};
            const customActivities = loadCustomActivities();
            const activityIds = new Set(customActivities.map(activity => activity.id));
            importedActivities.forEach(activity => {
                if (!activityIds.has(activity.id)) {
                    customActivities.push(activity);
                    activityIds.add(activity.id);
                }
            });
            const customBadgeActivities = loadCustomBadgeActivities();
            Object.entries(importedActivityLinks).forEach(([badgeId, activityIdsForBadge]) => {
                if (!Array.isArray(activityIdsForBadge)) return;
                customBadgeActivities[badgeId] = [
                    ...new Set([
                        ...(Array.isArray(customBadgeActivities[badgeId]) ? customBadgeActivities[badgeId] : []),
                        ...activityIdsForBadge.filter(activityId => activityIds.has(activityId))
                    ])
                ];
            });
            const badgeNotes = loadBadgeNotesForTransfer();
            let importedNoteCount = 0;
            Object.entries(importedNotes).forEach(([badgeId, note]) => {
                if (typeof note === "string" && note.trim() && !badgeNotes[badgeId]) {
                    badgeNotes[badgeId] = note;
                    importedNoteCount += 1;
                }
            });

            validPlannings.forEach(planning => {
                const importedYear = Number.parseInt(String(planning.year ?? ""), 10);
                const importedTerm = normalizePlanningTerm(planning.term);
                groups.push({
                    id: crypto.randomUUID(),
                    name: getImportedPlanningName(planning.name.trim(), planning.level),
                    level: planning.level,
                    year: Number.isFinite(importedYear) ? importedYear : "",
                    term: importedTerm || (() => {
                        const fallback = String(planning.name ?? "").match(/\b(?:HT|VT)\b/i);
                        return fallback ? fallback[0].toUpperCase() : "";
                    })(),
                    note: typeof planning.note === "string" ? planning.note.trim() : "",
                    badges: Array.isArray(planning.badges) ? [...new Set(planning.badges.filter(Boolean))] : [],
                    activities: Array.isArray(planning.activities) ? [...new Set(planning.activities.filter(Boolean))] : [],
                    meetings: normalizeMeetingList(Array.isArray(planning.meetings) ? planning.meetings : [])
                });
            });
            saveGroups();
            localStorage.setItem(BADGE_NOTES_STORAGE_KEY, JSON.stringify(badgeNotes));
            window.GTScoutNotes?.scheduleSaveAll(badgeNotes);
            localStorage.setItem(CUSTOM_ACTIVITIES_STORAGE_KEY, JSON.stringify(customActivities));
            localStorage.setItem(CUSTOM_BADGE_ACTIVITIES_STORAGE_KEY, JSON.stringify(customBadgeActivities));

            if (window.GTScoutActivities?.canWrite?.()) {
                for (const activity of importedActivities) {
                    try {
                        await window.GTScoutActivities.saveActivity(activity);
                    } catch (error) {
                        console.error("Kunde inte importera aktivitet till databasen", error);
                    }
                }
                for (const [badgeId, activityIdsForBadge] of Object.entries(importedActivityLinks)) {
                    if (!Array.isArray(activityIdsForBadge)) continue;
                    for (const activityId of activityIdsForBadge) {
                        try {
                            await window.GTScoutActivities.addBadgeActivityLink(badgeId, activityId);
                        } catch (error) {
                            console.error("Kunde inte importera aktivitetskoppling till databasen", error);
                        }
                    }
                }
            }

            allAktiviteter = window.GTScoutActivities?.getAllActivities?.() || customActivities;
            renderPlanning();
            showTransferInfoModal("Import klar", [
                { label: "Planeringar", value: String(validPlannings.length) },
                { label: "Aktiviteter", value: String(importedActivities.length) },
                { label: "Anteckningsfält", value: String(importedNoteCount) },
                { label: "Fil", value: String(file?.name || "okänd fil") }
            ]);
        } catch (error) {
            alert("Kunde inte importera planeringarna. Kontrollera att filen är en giltig JSON-export.");
        }
        importPlanningInput.value = "";
    };
    reader.readAsText(file);
}

// ── Data loading ───────────────────────────────────────────────────────────

async function loadMarken() {
    try {
        const markenResponse = await fetch("data/marken.json");
        if (!markenResponse.ok) throw new Error("Datafiler kunde inte laddas");
        const marken = await markenResponse.json();
        await Promise.all([
            window.GTScoutActivities?.ensureLoaded?.(),
            window.GTScoutBadges?.ensureLoaded?.()
        ]);
        const syncedActivities = window.GTScoutActivities?.getAllActivities?.() || [];
        baseMarken = marken;
        allMarken = [...baseMarken, ...(window.GTScoutBadges?.getAllBadges?.() || [])];
        allAktiviteter = syncedActivities.length ? syncedActivities : loadCustomActivities();
    } catch (err) {
        console.error("Kunde inte ladda marken.json", err);
    }
    renderPlanning();
    populatePickerFilters();
    if (!groupModal.classList.contains("hidden") && !groupModal.dataset.editingGroupId) updateGroupTemplateView();
}

async function loadDefaultPlannings() {
    try {
        const response = await fetch("data/default-planeringar.json");
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        const templates = Array.isArray(data) ? data
            .filter(template => template && typeof template.name === "string" && Array.isArray(template.plannings))
            .map(template => ({ name: template.name, plannings: template.plannings })) : [];
        if (!templates.length) throw new Error("Inga giltiga standardplaneringar hittades.");
        defaultPlanningTemplates = templates;
        defaultPlanningLoadStatus = "ready";
    } catch (err) {
        console.warn("Kunde inte ladda default-planeringar.json, anv\u00e4nder fallback.", err);
        defaultPlanningLoadStatus = "fallback";
    }
    if (!groupModal.classList.contains("hidden") && !groupModal.dataset.editingGroupId) {
        populateGroupTemplatePlans();
        updateGroupTemplateView();
    }
}

function getPlanningTemplateContext() {
    const auth = window.GTScoutAuth;
    const state = auth?.getState?.();
    return JSON.stringify([Boolean(state?.loading), Boolean(state?.signedIn), Boolean(state?.profile), state?.karId || null, auth?.getUser?.()?.id || null]);
}

async function loadKarPlanningTemplate() {
    const revision = ++planningKarTemplateRevision;
    const auth = window.GTScoutAuth;
    const state = auth?.getState?.();
    const context = getPlanningTemplateContext();
    planningKarTemplateContext = context;
    planningKarTemplateName = null;
    planningKarTemplateError = "";
    planningKarTemplateStatus = "loading";
    if (!groupModal.classList.contains("hidden") && !groupModal.dataset.editingGroupId) {
        populateGroupTemplatePlans();
        updateGroupTemplateView();
    }
    if (state?.loading) return;
    if (state?.signedIn && !state.profile) {
        planningKarTemplateError = "Kårtillhörigheten kunde inte fastställas. Kontrollera inloggningen och försök igen.";
        planningKarTemplateStatus = "error";
    } else if (state?.signedIn && state.karId) {
        try {
            const db = auth.getClient();
            if (!db) throw new Error("Databasen är inte tillgänglig.");
            const { data, error } = await db.from("kar").select("default_planning_template").eq("id", state.karId).maybeSingle();
            if (error) throw error;
            if (!data) throw new Error("Kåren kunde inte hittas.");
            if (revision !== planningKarTemplateRevision || context !== getPlanningTemplateContext()) return;
            planningKarTemplateName = data.default_planning_template || null;
        } catch (error) {
            if (revision !== planningKarTemplateRevision || context !== getPlanningTemplateContext()) return;
            console.error("Kunde inte hämta kårens standardplanering", error);
            planningKarTemplateError = "Kunde inte hämta kårens standardplanering. Kontrollera anslutningen och att databasen är uppdaterad.";
            planningKarTemplateStatus = "error";
        }
    }
    if (planningKarTemplateStatus !== "error") planningKarTemplateStatus = "ready";
    if (!groupModal.classList.contains("hidden") && !groupModal.dataset.editingGroupId) {
        populateGroupTemplatePlans();
        updateGroupTemplateView();
    }
}

// ── Target-group helper (matches app.js) ───────────────────────────────────

function normalizeTargetGroup(group) {
    const rawGroup = String(group ?? "").trim();
    const map = {
        "familjescouting": "Familjescouter",
        "familjescouter": "Familjescouter",
        "spårare": "Spårare",
        "upptäckare": "Upptäckare",
        "upptackare": "Upptäckare",
        "äventyrare": "Äventyrare",
        "aventyrare": "Äventyrare",
        "utmanare": "Utmanare",
        "rover": "Rover"
    };
    return map[rawGroup.toLowerCase()] || rawGroup;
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

function getBadgeNote(badgeId) {
    try {
        const notes = JSON.parse(localStorage.getItem(BADGE_NOTES_STORAGE_KEY));
        return notes && typeof notes === "object" ? notes[badgeId] || "" : "";
    } catch {
        return "";
    }
}

function getLevelIcon(level) {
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

// ── Render planning grid ───────────────────────────────────────────────────

const TARGET_GROUP_ORDER = ["Familjescouter", "Spårare", "Upptäckare", "Äventyrare", "Utmanare", "Rover"];
const collapsedPlanningLevels = new Set();
const collapseAllPlanningButtons = document.querySelectorAll('[data-collapse-all="planning"]');

function updateCollapseAllPlanningButtons() {
    const levels = [...document.querySelectorAll("#planningGrid .level-row")];
    const allCollapsed = levels.length > 0 && levels.every(level => level.classList.contains("level-row--collapsed"));
    collapseAllPlanningButtons.forEach(button => {
        const isMobileButton = button.classList.contains("section-collapse-toggle");
        button.textContent = isMobileButton
            ? (allCollapsed ? "Visa" : "Fäll ihop")
            : (allCollapsed ? "Visa alla målgrupper" : "Fäll ihop alla målgrupper");
        button.setAttribute("aria-expanded", String(!allCollapsed));
        button.disabled = levels.length === 0;
    });
}

function toggleAllPlanningLevels() {
    const levels = [...document.querySelectorAll("#planningGrid .level-row")];
    const collapse = levels.some(level => !level.classList.contains("level-row--collapsed"));
    levels.forEach(level => {
        const levelName = level.dataset.level;
        level.classList.toggle("level-row--collapsed", collapse);
        if (collapse) collapsedPlanningLevels.add(levelName);
        else collapsedPlanningLevels.delete(levelName);
        level.querySelector(".level-row-toggle")?.setAttribute("aria-expanded", String(!collapse));
    });
    updateCollapseAllPlanningButtons();
}

collapseAllPlanningButtons.forEach(button => button.addEventListener("click", toggleAllPlanningLevels));

function populateGroupFilterOptions() {
    const yearFilter = document.getElementById("groupYearFilter");
    const termFilter = document.getElementById("groupTermFilter");
    if (!yearFilter || !termFilter) return;

    const years = [...new Set(groups
        .map(getGroupYearValue)
        .filter(year => Number.isFinite(year)))].sort((a, b) => a - b);
    const terms = [...new Set(groups
        .map(getGroupTermValue)
        .filter(Boolean))]
        .sort((a, b) => {
            const order = { HT: 0, VT: 1 };
            const left = order[a] ?? 2;
            const right = order[b] ?? 2;
            return left !== right ? left - right : a.localeCompare(b, "sv");
        });

    yearFilter.innerHTML = [
        '<option value="Alla">Alla år</option>',
        ...years.map(year => `<option value="${year}">${year}</option>`)
    ].join("");
    termFilter.innerHTML = [
        '<option value="Alla">Alla terminer</option>',
        ...terms.map(term => `<option value="${term}">${term}</option>`)
    ].join("");

    if (!years.some(year => String(year) === String(groupFilters.year))) {
        groupFilters.year = "Alla";
    }
    if (!terms.some(term => term === groupFilters.term)) {
        groupFilters.term = "Alla";
    }

    yearFilter.value = groupFilters.year;
    termFilter.value = groupFilters.term;
}

function renderPlanning(openActivityGroupIds = new Set(), openMeetingGroupIds = new Set()) {
    /*
                            <button class="btn-secondary share-overview-group-btn" type="button" data-group-id="${group.id}" aria-label="Dela översikt" title="Dela översikt"${group.local_only || !window.GTScoutPlanningSync?.canWrite?.() ? " disabled" : ""} onclick="shareGroupOverview(${group.id})"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M12,4.5C7,4.5 2.73,7.61 1,12C2.73,16.39 7.27,19.5 12,19.5C17.27,19.5 21.27,16.39 23,12C21.27,7.61 17.27,4.5 12,4.5M12,17C9.24,17 7,14.76 7,12C7,9.24 9.24,7 12,7C14.76,7 17,9.24 17,12C17,14.76 14.76,17 12,17M12,9C10.34,9 9,10.34 9,12C9,13.66 10.34,15 12,15C13.66,15 15,13.66 15,12C15,10.34 13.66,9 12,9Z" /></svg></button>
    */
    const preservedOpenActivityGroupIds = new Set(
        [...document.querySelectorAll("#planningGrid .planned-activities[open]")]
            .map(details => details.closest(".group-badges")?.dataset.groupId)
            .filter(Boolean)
    );
    const preservedOpenMeetingGroupIds = new Set(
        [...document.querySelectorAll("#planningGrid .planned-meetings[open]")]
            .map(details => details.closest(".group-badges")?.dataset.groupId)
            .filter(Boolean)
    );
    const activeOpenActivityGroupIds = new Set([...preservedOpenActivityGroupIds, ...openActivityGroupIds]);
    const activeOpenMeetingGroupIds = new Set([...preservedOpenMeetingGroupIds, ...openMeetingGroupIds]);
    populateGroupFilterOptions();
    document.getElementById("addGroupBtn")?.classList.toggle("hidden", !canEditPlannings());
    document.querySelectorAll('[data-header-action="addGroupBtn"]').forEach(button => {
        button.classList.toggle("hidden", !canEditPlannings());
    });
    const grid = document.getElementById("planningGrid");
    grid.innerHTML = "";

    const searchTerm = groupFilters.search.trim().toLowerCase();
    const visibleGroups = groups.filter(g => {
        if (g.archived && !showArchivedPlannings) return false;
        const matchesLevel = groupFilters.level === "Alla" || g.level === groupFilters.level;
        const matchesYear = groupFilters.year === "Alla" || String(getGroupYearValue(g) ?? "") === String(groupFilters.year);
        const matchesTerm = groupFilters.term === "Alla" || getGroupTermValue(g) === groupFilters.term;
        const matchesSearch = !searchTerm || g.name.toLowerCase().includes(searchTerm);
        return matchesLevel && matchesYear && matchesTerm && matchesSearch;
    });

    if (groups.length === 0) {
        grid.innerHTML = '<p class="no-results">Inga planeringar ännu. Klicka på "+ Lägg till planering" för att börja.</p>';
        return;
    }

    if (visibleGroups.length === 0) {
        grid.innerHTML = groups.every(group => group.archived)
            ? '<p class="no-results">Inga aktiva planeringar. Visa arkiverade i menyn Visa.</p>'
            : '<p class="no-results">Inga planeringar matchar filtret.</p>';
        return;
    }

    const sharedMeetingId = getSharedMeetingId();
    if (sharedMeetingId && visibleGroups.length === 1) {
        const sharedGroup = visibleGroups[0];
        const sharedMeeting = normalizeMeetingList(sharedGroup.meetings || []).find(item => item.id === sharedMeetingId);
        if (sharedMeeting) {
            grid.innerHTML = "";
            openMeetingReadingView(sharedGroup.id, sharedMeeting.id);
            return;
        }
    }

    // Group plannings by scout level
    const byLevel = TARGET_GROUP_ORDER.reduce((acc, lvl) => { acc[lvl] = []; return acc; }, {});
    visibleGroups.forEach(g => { (byLevel[g.level] || (byLevel[g.level] = [])).push(g); });

    TARGET_GROUP_ORDER.forEach(level => {
        const levelGroups = byLevel[level];
        if (!levelGroups || levelGroups.length === 0) return;

        // Sort by year number, then VT before HT
        levelGroups.sort((a, b) => {
            const pa = getGroupSortValue(a);
            const pb = getGroupSortValue(b);
            return pa.year !== pb.year ? pa.year - pb.year : pa.term - pb.term;
        });

        const col = document.createElement("div");
        col.className = `level-row${collapsedPlanningLevels.has(level) ? " level-row--collapsed" : ""}`;
        col.dataset.level = level;

        const icon = getLevelIcon(level);
        const colHeader = document.createElement("div");
        colHeader.className = "level-row-header";
        colHeader.innerHTML = `
            <button class="level-row-toggle" type="button" aria-expanded="${!collapsedPlanningLevels.has(level)}">
                ${icon ? `<img src="${icon}" alt="${level}" class="group-level-icon">` : ""}
                <span>${level}</span>
            </button>
        `;
        colHeader.querySelector(".level-row-toggle").addEventListener("click", () => {
            const isCollapsed = col.classList.toggle("level-row--collapsed");
            if (isCollapsed) collapsedPlanningLevels.add(level);
            else collapsedPlanningLevels.delete(level);
            colHeader.querySelector(".level-row-toggle").setAttribute("aria-expanded", String(!isCollapsed));
            updateCollapseAllPlanningButtons();
        });
        col.appendChild(colHeader);

        const groupsByYear = new Map();
        levelGroups.forEach(group => {
            const year = getGroupYearValue(group);
            const yearKey = Number.isFinite(year) ? String(year) : "unknown";
            if (!groupsByYear.has(yearKey)) groupsByYear.set(yearKey, []);
            groupsByYear.get(yearKey).push(group);
        });

        groupsByYear.forEach((yearGroups, yearKey) => {
            const yearStateKey = `${level}:${yearKey}`;
            const yearSection = document.createElement("details");
            yearSection.className = "planning-year-group";
            yearSection.open = !collapsedPlanningYears.has(yearStateKey);
            const yearLabel = yearKey === "unknown" ? "År saknas" : `År ${yearKey}`;
            const yearCount = yearGroups.length === 1 ? "1 planering" : `${yearGroups.length} planeringar`;
            const yearSummary = document.createElement("summary");
            yearSummary.className = "planning-year-summary";
            yearSummary.innerHTML = `<strong>${escapeHtml(yearLabel)}</strong><span>${yearCount}</span>`;
            yearSection.appendChild(yearSummary);
            yearSection.addEventListener("toggle", () => {
                if (yearSection.open) collapsedPlanningYears.delete(yearStateKey);
                else collapsedPlanningYears.add(yearStateKey);
            });

            const cardsRow = document.createElement("div");
            cardsRow.className = "level-row-cards";

            yearGroups.forEach(group => {
                const card = document.createElement("div");
                card.className = "group-card";
                const noteText = String(group.note ?? "").trim();
                const planningSource = getStandardPlanningSourceOverviewLabel(group.standard_planning_source);
                const planningYear = getGroupYearValue(group);
                const planningTerm = getGroupTermValue(group);
                const localBadge = group.local_only
                    ? ` · <span class="planning-local-badge" title="Sparas bara i den här webbläsaren – inte i kårens databas">Lokal</span>`
                    : "";
                const visibilityStatus = group.visibility === "private"
                    ? ` · <span class="planning-visibility-badge" title="Privat – endast synlig för ägare och admin">${getPlanningVisibilityIcon("private")}</span>`
                    : group.visibility === "kar_view"
                        ? ` · <span class="planning-visibility-badge" title="Skrivskyddad – bara ägare och admin kan redigera">${getPlanningVisibilityIcon("kar_view")}</span>`
                        : "";
                card.innerHTML = `
                <div class="group-card-header">
                    <div class="group-card-heading">
                        <h3 class="group-name" title="Planeringens namn">${group.name}</h3>
                        <span class="group-planning-meta">År ${planningYear !== null ? planningYear : "-"} · ${planningTerm || "Termin -"}${localBadge}${visibilityStatus}${group.archived ? ' · <span class="planning-archived-badge">Arkiverad</span>' : ""}</span>
                    </div>
                    <div class="group-card-actions">
                        <button class="btn-secondary share-overview-group-btn" type="button" data-group-id="${group.id}" aria-label="Dela översikt" title="Dela översikt"${group.local_only || !window.GTScoutPlanningSync?.canWrite?.() ? " disabled" : ""}><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M12,4.5C7,4.5 2.73,7.61 1,12C2.73,16.39 7,19.5 12,19.5C17.27,19.5 21.27,16.39 23,12C21.27,7.61 17,4.5 12,4.5M12,17C9.24,17 7,14.76 7,12C7,9.24 9.24,7 12,7C14.76,7 17,9.24 17,12C17,14.76 14.76,17 12,17M12,9C10.34,9 9,10.34 9,12C9,13.66 10.34,15 12,15C13.66,15 15,13.66 15,12C15,10.34 13.66,9 12,9Z" /></svg></button>
                        <button class="btn-secondary share-group-btn" type="button" data-group-id="${group.id}" aria-label="Dela planering" title="Dela planering"${group.local_only || !window.GTScoutPlanningSync?.canWrite?.() ? " disabled" : ""}><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M18,16.08C17.24,16.08 16.54,16.38 16,16.85L8.91,12.74C8.96,12.5 9,12.25 9,12C9,11.75 8.96,11.5 8.91,11.26L15.92,7.17C16.47,7.66 17.2,7.97 18,7.97C19.66,7.97 21,6.63 21,4.97C21,3.31 19.66,1.97 18,1.97C16.34,1.97 15,3.31 15,4.97C15,5.22 15.04,5.47 15.09,5.71L8.08,9.8C7.53,9.31 6.8,9 6,9C4.34,9 3,10.34 3,12C3,13.66 4.34,15 6,15C6.8,15 7.53,14.69 8.08,14.2L15.17,18.31C15.12,18.54 15,18.77 15,19C15,20.66 16.34,22 18,22C19.66,22 21,20.66 21,19C21,17.34 19.66,16.08 18,16.08Z" /></svg></button>
                        <button class="btn-secondary print-group-btn" type="button" data-group-id="${group.id}" aria-label="Skriv ut ${escapeHtml(group.name)}" title="Skriv ut ${escapeHtml(group.name)}"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M18,3H6V7H18M19,8H5A3,3 0 0,0 2,11V17H6V21H18V17H22V11A3,3 0 0,0 19,8M16,19H8V14H16M19,13A1,1 0 1,1 20,12A1,1 0 0,1 19,13Z" /></svg></button>
                        <button class="btn-secondary edit-group-btn" type="button" data-group-id="${group.id}"${canEditGroup(group) ? "" : " disabled aria-disabled=\"true\" title=\"Endast ledare och administratörer kan redigera denna planering\""}>Redigera</button>
                    </div>
                </div>
                ${noteText ? `<div class="group-note">${renderLinkedText(noteText)}</div>` : ""}
                ${planningSource ? `<div class="group-planning-source">${escapeHtml(planningSource)}</div>` : ""}
                <div class="group-badges" data-group-id="${group.id}">
                    ${renderGroupBadges(group, activeOpenActivityGroupIds, activeOpenMeetingGroupIds)}
                </div>
                `;
                card.classList.toggle("group-card--archived", group.archived);
                card.classList.toggle("group-card--local", Boolean(group.local_only));
                card.querySelector(".share-overview-group-btn")?.remove();
                card.querySelector(".edit-group-btn").addEventListener("click", () => openGroupEditor(group.id));
                card.querySelector(".share-group-btn").addEventListener("click", () => shareGroup(group.id));
                card.querySelector(".print-group-btn").addEventListener("click", () => openPdfSelection(group.id));
                card.querySelector(".add-badge-btn").addEventListener("click", event => {
                    event.stopPropagation();
                    openBadgePicker(group.id);
                });
                const addActivityButton = card.querySelector(".add-activity-btn");
                if (addActivityButton) {
                    addActivityButton.addEventListener("click", event => {
                        event.stopPropagation();
                        openActivityPicker(group.id);
                    });
                }
                card.querySelector(".add-planning-arrangement-btn")?.addEventListener("click", event => {
                    event.stopPropagation();
                    openPlanningArrangementPicker(group.id);
                });
                const addMeetingButton = card.querySelector(".add-meeting-btn");
                if (addMeetingButton) {
                    addMeetingButton.addEventListener("click", event => {
                        event.stopPropagation();
                        openMeetingModal(group.id);
                    });
                }
                card.addEventListener("dblclick", event => {
                    const upperContentArea = event.target.closest(".group-card-header, .group-note");
                    if (!upperContentArea) return;
                    openGroupEditor(group.id);
                });
                cardsRow.appendChild(card);
            });

            yearSection.appendChild(cardsRow);
            col.appendChild(yearSection);
        });

        grid.appendChild(col);
    });
    updateCollapseAllPlanningButtons();

    // Bind remove-badge and dblclick on planned badges
    document.querySelectorAll(".remove-badge-btn").forEach(btn => {
        btn.addEventListener("click", e => {
            e.stopPropagation();
            removeBadgeFromGroup(btn.dataset.groupId, btn.dataset.badgeId);
        });
    });

    document.querySelectorAll(".remove-activity-btn").forEach(btn => {
        btn.addEventListener("click", e => {
            e.stopPropagation();
            removeActivityFromGroup(btn.dataset.groupId, btn.dataset.activityId);
        });
    });

    document.querySelectorAll(".remove-planning-arrangement-btn").forEach(btn => {
        btn.addEventListener("click", event => {
            event.stopPropagation();
            removePlanningArrangementLink(btn.dataset.groupId, btn.dataset.arrangementId);
        });
    });

    document.querySelectorAll(".planned-arrangement-responsible-input").forEach(input => {
        const editor = input.closest(".planned-arrangement-responsible");
        const editButton = editor.querySelector(".planned-arrangement-responsible-edit");
        const display = editor.querySelector(".planned-arrangement-responsible-value");
        const closeEditor = () => {
            input.hidden = true;
            editButton.hidden = false;
            editButton.setAttribute("aria-expanded", "false");
            display.hidden = false;
        };

        editButton.addEventListener("click", event => {
            event.stopPropagation();
            input.hidden = false;
            editButton.hidden = true;
            editButton.setAttribute("aria-expanded", "true");
            display.hidden = true;
            input.focus();
            input.select();
        });
        input.addEventListener("change", () => {
            const group = groups.find(item => item.id === input.dataset.groupId);
            if (!group || !canEditGroup(group)) {
                closeEditor();
                return;
            }
            const links = normalizePlanningArrangementLinks(group.arrangements);
            const link = links.find(item => item.id === input.dataset.arrangementId);
            if (!link) {
                closeEditor();
                return;
            }
            link.responsible = input.value.trim();
            group.arrangements = links;
            display.textContent = link.responsible || "Ej angiven";
            saveGroups();
            closeEditor();
        });
        input.addEventListener("keydown", event => {
            if (event.key === "Enter") {
                event.preventDefault();
                input.blur();
            } else if (event.key === "Escape") {
                const group = groups.find(item => item.id === input.dataset.groupId);
                const link = normalizePlanningArrangementLinks(group?.arrangements)
                    .find(item => item.id === input.dataset.arrangementId);
                input.value = link?.responsible || "";
                closeEditor();
            }
        });
        input.addEventListener("blur", closeEditor);
    });

    document.querySelectorAll(".edit-meeting-btn, .view-meeting-btn").forEach(btn => {
        btn.addEventListener("click", e => {
            e.stopPropagation();
            if (btn.classList.contains("view-meeting-btn")) {
                openMeetingReadingView(btn.dataset.groupId, btn.dataset.meetingId);
                return;
            }
            openMeetingModal(btn.dataset.groupId, btn.dataset.meetingId);
        });
    });

    document.querySelectorAll(".planned-meeting").forEach(meetingCard => {
        const open = () => openMeetingReadingView(meetingCard.dataset.groupId, meetingCard.dataset.meetingId);
        meetingCard.addEventListener("click", event => {
            if (event.target.closest("button, a, input, select, textarea")) return;
            open();
        });
        meetingCard.addEventListener("keydown", event => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            open();
        });
    });

    document.querySelectorAll(".planned-activity-info-btn").forEach(btn => {
        btn.addEventListener("click", e => {
            e.stopPropagation();
            const activity = allAktiviteter.find(item => item.id === btn.dataset.activityId);
            if (activity) showActivityDetail(activity);
        });
    });

    document.querySelectorAll(".planned-badge").forEach(el => {
        el.addEventListener("click", () => {
            const marke = allMarken.find(m => m.id === el.dataset.badgeId);
            if (marke) showBadgeDetail(marke, el.dataset.groupId);
        });
    });

    bindBadgeDragAndDrop();
    bindActivityDragAndDrop();
}

function getPlanningArrangementSnapshot(arrangement) {
    return {
        id: String(arrangement?.id || ""),
        title: String(arrangement?.title || "").trim(),
        start_date: String(arrangement?.start_date || ""),
        end_date: String(arrangement?.end_date || arrangement?.start_date || ""),
        location: String(arrangement?.location || "").trim(),
        status: ["planned", "completed", "cancelled"].includes(arrangement?.status) ? arrangement.status : "planned",
        departments: Array.isArray(arrangement?.departments) ? [...new Set(arrangement.departments.filter(department => ARRANGEMENT_DEPARTMENTS.includes(department)))] : []
    };
}

function getPlanningArrangementDateLabel(arrangement) {
    const format = date => {
        if (!date) return "Datum saknas";
        const formatted = formatShortDateSv(date);
        return formatted ? `${formatted} ${String(date).slice(0, 4)}` : "Datum saknas";
    };
    const start = format(arrangement.start_date);
    if (!arrangement.end_date || arrangement.end_date === arrangement.start_date) return start;
    return `${start}–${format(arrangement.end_date)}`;
}

function renderPlanningArrangementSection(group, editable) {
    const linkedArrangements = normalizePlanningArrangementLinks(group.arrangements);
    return `<details class="planned-arrangements"><summary><span>Arrangemang${linkedArrangements.length ? ` (${linkedArrangements.length})` : ""}</span><button class="btn-secondary add-planning-arrangement-btn" type="button" data-group-id="${escapeHtml(group.id)}"${editable ? "" : " disabled aria-disabled=\"true\" title=\"Endast ledare och administratörer kan ändra denna planering\""}>+ Arrangemang</button></summary><div class="planned-arrangements-list">${linkedArrangements.length ? linkedArrangements.map(link => {
        const arrangement = allArrangemang.find(item => item.id === link.id);
        const details = arrangement ? getPlanningArrangementSnapshot(arrangement) : link;
        const status = arrangement?.status || link.status;
        const responsible = link.responsible || "";
        const responsibleMarkup = editable
            ? `<div class="planned-arrangement-responsible"><span class="planned-arrangement-responsible-label">Ansvarig:</span><span class="planned-arrangement-responsible-value">${escapeHtml(responsible || "Ej angiven")}</span><button class="btn-secondary planned-arrangement-responsible-edit" type="button" aria-label="Redigera ansvarig för ${escapeHtml(details.title || "arrangemanget")}" title="Redigera ansvarig" aria-expanded="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25ZM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83Z"/></svg></button><input class="planned-arrangement-responsible-input" type="text" data-group-id="${escapeHtml(group.id)}" data-arrangement-id="${escapeHtml(link.id)}" value="${escapeHtml(responsible)}" placeholder="Namn" aria-label="Ansvarig för ${escapeHtml(details.title || "arrangemanget")}" hidden></div>`
            : responsible ? `<small class="planned-arrangement-responsible-readonly"><strong>Ansvarig:</strong> ${escapeHtml(responsible)}</small>` : "";
        return `<article class="planned-arrangement${arrangement ? "" : " planned-arrangement--missing"}" data-arrangement-id="${escapeHtml(link.id)}"><div class="planned-arrangement-main"><span class="planned-arrangement-label">${arrangement ? "Arrangemang" : "Arrangemang saknas, kanske blivit borttaget"}</span><strong>${escapeHtml(details.title || `Arrangemang (${details.id})`)}</strong><small>${escapeHtml(getPlanningArrangementDateLabel(details))}${details.location ? ` · ${escapeHtml(details.location)}` : ""}</small>${details.departments.length ? `<div class="planned-arrangement-departments">${details.departments.map(department => `<span class="arrangement-department-tag department-tone-${ARRANGEMENT_DEPARTMENTS.indexOf(department)}">${escapeHtml(department)}</span>`).join("")}</div>` : ""}${responsibleMarkup}</div><span class="planned-arrangement-status planned-arrangement-status--${escapeHtml(status)}">${status === "completed" ? "Genomfört" : status === "cancelled" ? "Inställt" : "Planerat"}</span><button class="remove-planning-arrangement-btn" type="button" data-group-id="${escapeHtml(group.id)}" data-arrangement-id="${escapeHtml(link.id)}" aria-label="Ta bort kopplingen till ${escapeHtml(details.title || "arrangemanget")}" title="Ta bort från planeringen"${editable ? "" : " disabled"}>&times;</button></article>`;
    }).join("") : `<p class="group-empty">Inga arrangemang kopplade till terminen.</p>`}</div></details>`;
}

function getPlanningPrintTimelineEntries(group, meetings, selectedArrangementIds = null) {
    return [
        ...meetings.map(meeting => ({ type: "meeting", date: meeting.date || "9999-99-99", order: 0, meeting })),
        ...normalizePlanningArrangementLinks(group.arrangements)
            .filter(link => !selectedArrangementIds || selectedArrangementIds.has(link.id))
            .map(link => {
            const arrangement = allArrangemang.find(item => item.id === link.id);
            const details = arrangement ? getPlanningArrangementSnapshot(arrangement) : link;
            const status = arrangement?.status || link.status;
            return {
                type: "arrangement",
                date: details.start_date || "9999-99-99",
                order: 1,
                arrangement,
                details,
                responsible: link.responsible,
                statusLabel: status === "completed" ? "Genomfört" : status === "cancelled" ? "Inställt" : "Planerat"
            };
        })
    ].sort((left, right) => left.date.localeCompare(right.date) || left.order - right.order);
}

function renderPlanningScheduleForPrint(group, meetings, renderMeeting, selectedArrangementIds = null) {
    const entries = getPlanningPrintTimelineEntries(group, meetings, selectedArrangementIds);
    if (!entries.length) return "";
    return `<div class="pdf-meetings"><h3>Tidsöversikt</h3>${entries.map(entry => {
        if (entry.type === "meeting") return renderMeeting(group, entry.meeting);
        const { arrangement, details, responsible, statusLabel } = entry;
        const extraDetails = [details.location, details.departments.join(", "), responsible ? `Ansvarig: ${responsible}` : "", statusLabel].filter(Boolean).map(escapeHtml).join(" · ");
        const missing = !arrangement ? `<p class="missing-activity">Arrangemang saknas i registret</p>` : "";
        return `<article class="pdf-meeting pdf-meeting--arrangement"><div class="pdf-meeting-header"><h3>${escapeHtml(details.title || `Arrangemang (${details.id})`)} <span>(${escapeHtml(getPlanningArrangementDateLabel(details))})</span></h3></div><p><strong>Arrangemang</strong>${extraDetails ? ` · ${extraDetails}` : ""}</p>${missing}</article>`;
    }).join("")}</div>`;
}

function getVisiblePlanningArrangements() {
    const query = document.getElementById("planningArrangementSearch").value.trim().toLocaleLowerCase("sv");
    return allArrangemang.filter(arrangement => !query || [
        arrangement.title,
        arrangement.location,
        ...(arrangement.departments || [])
    ].join(" ").toLocaleLowerCase("sv").includes(query));
}

function renderPlanningArrangementPicker() {
    const group = groups.find(item => item.id === activeArrangementGroupId);
    if (!group) return;
    const arrangements = getVisiblePlanningArrangements();
    document.getElementById("planningArrangementPickerList").innerHTML = arrangements.length
        ? arrangements.map(arrangement => `<label class="planning-arrangement-picker-item"><input type="checkbox" value="${escapeHtml(arrangement.id)}"${activeArrangementSelectedIds.has(arrangement.id) ? " checked" : ""}><span><strong>${escapeHtml(arrangement.title)}</strong><small>${escapeHtml(getPlanningArrangementDateLabel(arrangement))}${arrangement.location ? ` · ${escapeHtml(arrangement.location)}` : ""}</small>${arrangement.departments?.length ? `<span class="planned-arrangement-departments">${arrangement.departments.map(department => `<span class="arrangement-department-tag department-tone-${ARRANGEMENT_DEPARTMENTS.indexOf(department)}">${escapeHtml(department)}</span>`).join("")}</span>` : ""}</span></label>`).join("")
        : `<p class="group-empty">${arrangementsLoading ? "Hämtar arrangemang..." : arrangementsLoadError ? "Arrangemangen kunde inte hämtas. Försök igen senare." : allArrangemang.length ? "Inga arrangemang matchar sökningen." : "Det finns inga arrangemang att välja."}</p>`;
}

function openPlanningArrangementPicker(groupId) {
    const group = groups.find(item => item.id === groupId);
    if (!group || !canEditGroup(group)) return;
    activeArrangementGroupId = groupId;
    activeArrangementSelectedIds = new Set(normalizePlanningArrangementLinks(group.arrangements).map(link => link.id));
    document.getElementById("planningArrangementSearch").value = "";
    renderPlanningArrangementPicker();
    document.getElementById("planningArrangementPickerModal").classList.remove("hidden");
    document.getElementById("planningArrangementSearch").focus();
}

function savePlanningArrangementSelection() {
    const group = groups.find(item => item.id === activeArrangementGroupId);
    if (!group || !canEditGroup(group)) return;
    const selectedIds = [...activeArrangementSelectedIds];
    const existing = normalizePlanningArrangementLinks(group.arrangements);
    const availableIds = new Set(allArrangemang.map(item => item.id));
    const missing = existing.filter(link => !availableIds.has(link.id));
    const existingById = new Map(existing.map(link => [link.id, link]));
    const selected = selectedIds.map(id => allArrangemang.find(item => item.id === id)).filter(Boolean).map(arrangement => ({
        ...getPlanningArrangementSnapshot(arrangement),
        responsible: existingById.get(arrangement.id)?.responsible || ""
    }));
    group.arrangements = normalizePlanningArrangementLinks([...missing, ...selected]);
    saveGroups();
    document.getElementById("planningArrangementPickerModal").classList.add("hidden");
    activeArrangementGroupId = null;
    activeArrangementSelectedIds.clear();
    renderPlanning();
}

function bindPlanningArrangementPicker() {
    const modal = document.getElementById("planningArrangementPickerModal");
    const list = document.getElementById("planningArrangementPickerList");
    const close = () => {
        modal.classList.add("hidden");
        activeArrangementGroupId = null;
        activeArrangementSelectedIds.clear();
    };
    list.addEventListener("change", event => {
        const input = event.target.closest('input[type="checkbox"]');
        if (!input) return;
        if (input.checked) activeArrangementSelectedIds.add(input.value);
        else activeArrangementSelectedIds.delete(input.value);
    });
    document.getElementById("planningArrangementSearch").addEventListener("input", renderPlanningArrangementPicker);
    document.getElementById("savePlanningArrangementSelection").addEventListener("click", savePlanningArrangementSelection);
    document.getElementById("closePlanningArrangementPicker").addEventListener("click", close);
    document.getElementById("cancelPlanningArrangementPicker").addEventListener("click", close);
    modal.addEventListener("click", event => {
        if (event.target === modal) close();
    });
    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && !modal.classList.contains("hidden")) close();
    });
}

function removePlanningArrangementLink(groupId, arrangementId) {
    const group = groups.find(item => item.id === groupId);
    if (!group || !canEditGroup(group)) return;
    group.arrangements = normalizePlanningArrangementLinks(group.arrangements).filter(link => link.id !== arrangementId);
    saveGroups();
    renderPlanning();
}

function renderGroupBadges(group, openActivityGroupIds = new Set(), openMeetingGroupIds = new Set()) {
    const activities = Array.isArray(group.activities) ? group.activities : [];
    const meetings = normalizeMeetingList(Array.isArray(group.meetings) ? group.meetings : []);
    const linkedArrangements = normalizePlanningArrangementLinks(group.arrangements);
    const editable = canEditGroup(group);

    const badges = group.badges.map(badgeId => {
        const marke = allMarken.find(m => m.id === badgeId);
        if (!marke) return "";
        const fromTemplate = isTemplateBadge(group, badgeId);
        return `
            <div class="planned-badge${fromTemplate ? " planned-badge--template" : ""}" data-group-id="${group.id}" data-badge-id="${badgeId}" draggable="${editable}" title="${fromTemplate ? `${marke.namn} – från standardplanering` : "Klicka för mer info"}">
                ${fromTemplate ? `<span class="template-badge-marker" title="Från standardplanering">${TEMPLATE_BADGE_ICON}</span>` : ""}
                ${editable ? `
                <button class="remove-badge-btn" type="button"
                    data-group-id="${group.id}" data-badge-id="${badgeId}"
                    title="Ta bort ${marke.namn}">&times;</button>` : ""}
                <img src="${marke.bild}" alt="${marke.namn}">
                <span>${marke.namn}</span>
            </div>
        `;
    }).join("");
    let activityMarkup = "";
    if (showPlanningActivities) activityMarkup = `<details class="planned-activities"${openActivityGroupIds.has(group.id) ? " open" : ""}><summary><span>Aktiviteter${activities.length > 0 ? ` (${activities.length})` : ""}</span>${editable ? `<button class="btn-secondary add-activity-btn" type="button" data-group-id="${group.id}">+ Aktivitet</button>` : ""}</summary><div class="planned-activities-list">${activities.map(activityId => {
            const activity = allAktiviteter.find(item => item.id === activityId);
            return activity
                ? `<div class="planned-activity" data-group-id="${group.id}" data-activity-id="${activity.id}" draggable="true" title="Dra för att ändra ordning">
                        <span class="planned-activity-details">
                            ${renderActivityOwnershipBadge(activity)}
                            <span>${escapeHtml(activity.namn)}</span>
                            ${formatActivityTime(activity) ? `<small>${formatActivityTime(activity)}</small>` : ""}
                            ${renderMeetingLabels(group, activity.id)}
                        </span>
                        <button class="activity-info-button planned-activity-info-btn" type="button" data-activity-id="${activity.id}" title="Visa detaljer för ${activity.namn}" aria-label="Visa detaljer för ${activity.namn}">i</button>
                        <button class="remove-activity-btn" type="button" data-group-id="${group.id}" data-activity-id="${activity.id}" title="Ta bort ${activity.namn} från planeringen" aria-label="Ta bort ${activity.namn}">&times;</button>
                   </div>`
                     : `<div class="planned-activity planned-activity--missing" data-group-id="${group.id}" data-activity-id="${escapeHtml(activityId)}">
                            <span class="planned-activity-details"><span class="missing-activity">Aktivitet saknas</span><small>ID: ${escapeHtml(activityId)}</small></span>
                            <button class="remove-activity-btn" type="button" data-group-id="${group.id}" data-activity-id="${escapeHtml(activityId)}" title="Ta bort saknad aktivitet från planeringen" aria-label="Ta bort saknad aktivitet från planeringen">&times;</button>
                        </div>`;
                }).join("")}</div></details>`;
            const meetingsMarkup = showPlanningMeetings ? `<details class="planned-meetings"${openMeetingGroupIds.has(group.id) ? " open" : ""}><summary><span>Möten${meetings.length > 0 ? ` (${meetings.length})` : ""}</span><button class="btn-secondary add-meeting-btn" type="button" data-group-id="${group.id}"${editable ? "" : " disabled aria-disabled=\"true\" title=\"Endast ledare och administratörer kan ändra denna planering\""}>+ Möte</button></summary><div class="planned-meetings-list">${meetings.map(meeting => {
            const selectedActivities = (meeting.activities || []).map(activityId => allAktiviteter.find(item => item.id === activityId)).filter(Boolean);
            const meetingBadges = sortBadgesForDisplay(
                getMeetingBadgeIds(meeting)
                    .map(badgeId => allMarken.find(item => item.id === badgeId))
                    .filter(Boolean),
                Array.isArray(group.badges) ? group.badges : []
            );
            const weekday = getWeekdaySv(meeting.date);
            return `<div class="planned-meeting" data-group-id="${group.id}" data-meeting-id="${meeting.id}" role="button" tabindex="0" aria-label="Visa träff ${escapeHtml(meeting.week || "-")}">
                    <div class="planned-meeting-header">
                        <strong>Träff ${escapeHtml(meeting.week || "-")}</strong>
                        <div class="planned-meeting-tools">
                            ${editable
                                ? `<button class="edit-meeting-btn" type="button" data-group-id="${group.id}" data-meeting-id="${meeting.id}">Redigera</button>`
                                : `<button class="activity-info-button view-meeting-btn" type="button" data-group-id="${group.id}" data-meeting-id="${meeting.id}" title="Visa mötesinformation" aria-label="Visa information om träff ${escapeHtml(meeting.week || "-")}">i</button>`}
                        </div>
                    </div>
                    ${meeting.date ? `<small>${escapeHtml(meeting.date)}${weekday ? ` &middot; ${escapeHtml(weekday)}` : ""}${meeting.location ? ` &middot; ${escapeHtml(meeting.location)}` : ""}${calculateSunsetTime(meeting.date) ? ` &middot; <span class="meeting-sunset-hint">${SUNSET_ICON_SVG}${escapeHtml(calculateSunsetTime(meeting.date))}</span>` : ""}</small>` : ""}
                    ${meeting.responsible ? `<div><strong>Ansvarig:</strong> ${escapeHtml(meeting.responsible)}</div>` : ""}
                    ${meeting.notes ? `<p>${escapeHtml(meeting.notes)}</p>` : ""}
                    ${meetingBadges.length > 0 ? `<div class="planned-meeting-badges">${meetingBadges.map(badge => `<div class="planned-meeting-badge" title="${escapeHtml(badge.namn)}"><img src="${escapeHtml(badge.bild)}" alt="${escapeHtml(badge.namn)}"></div>`).join("")}</div>` : ""}
                    ${(meeting.games || []).length > 0 ? `<div class="planned-meeting-activity-list"><strong>Lek:</strong> ${(meeting.games || []).map(activityId => {
                        const activity = allAktiviteter.find(item => item.id === activityId);
                        if (!activity) return `<span class="missing-activity">Lek saknas (${escapeHtml(activityId)})</span>`;
                        const responsible = meeting.gameResponsible?.[activityId];
                        return `${escapeHtml(activity.namn)}${responsible ? ` - ${escapeHtml(responsible)}` : ""}`;
                    }).join(", ")}</div>` : ""}
                    ${(meeting.activities || []).length > 0 ? `<div class="planned-meeting-activity-list"><strong>Aktiviteter:</strong> ${(meeting.activities || []).map(activityId => {
                        const activity = allAktiviteter.find(item => item.id === activityId);
                        if (!activity) return `<span class="missing-activity">Aktivitet saknas (${escapeHtml(activityId)})</span>`;
                        const responsible = meeting.activityResponsible?.[activityId];
                        return `${escapeHtml(activity.namn)}${responsible ? ` - ${escapeHtml(responsible)}` : ""}`;
                    }).join(", ")}</div>` : ""}
                </div>`;
        }).join("")}</div></details>` : "";
    const arrangementMarkup = renderPlanningArrangementSection(group, editable);
    return `${badges}<div class="group-badges-actions"><button class="btn-secondary add-badge-btn" type="button" data-group-id="${group.id}"${editable ? "" : " disabled aria-disabled=\"true\" title=\"Endast ledare och administratörer kan ändra denna planering\""}>+ Märke</button></div>${activityMarkup}${arrangementMarkup}${meetingsMarkup}`;
}

// ── Groups CRUD ────────────────────────────────────────────────────────────

function addPlanningGroups(entries, level, note, visibility, templateName) {
    if (!canEditPlannings()) return false;
    const auth = window.GTScoutAuth;
    const profile = auth?.getProfile?.();
    const now = new Date().toISOString();
    const localOnly = Boolean(auth?.isOnline?.() && !window.GTScoutPlanningSync?.canWrite?.());
    entries.forEach(({ name, year, term, plan }) => {
        const normalizedYear = Number.parseInt(String(year ?? ""), 10);
        const normalizedTerm = normalizePlanningTerm(term);
        const badges = Array.isArray(plan?.badges) ? [...new Set(plan.badges)] : [];
        groups.push({
            id: crypto.randomUUID(),
            created_by: auth?.getUser?.()?.id || null,
            created_by_name: profile?.full_name || profile?.email || "",
            updated_by_name: profile?.full_name || profile?.email || "",
            updated_at: now,
            local_only: localOnly,
            visibility,
            name,
            level,
            year: Number.isFinite(normalizedYear) ? normalizedYear : "",
            term: normalizedTerm,
            note: [typeof plan?.note === "string" ? plan.note.trim() : "", note].filter(Boolean).join("\n\n"),
            badges,
            activities: Array.isArray(plan?.activities) ? [...new Set(plan.activities)] : [],
            arrangements: [],
            meetings: [],
            ...(plan ? {
                standard_planning_source: { templateName, planName: plan.name, level },
                template_badge_ids: [...badges]
            } : {})
        });
    });
    saveGroups();
    renderPlanning();
    return true;
}

function copyGroup(id) {
    const source = groups.find(group => group.id === id);
    if (!source || !canEditPlannings()) return;

    const auth = window.GTScoutAuth;
    const profile = auth?.getProfile?.();
    const now = new Date().toISOString();
    const copy = JSON.parse(JSON.stringify(source));
    copy.id = crypto.randomUUID();
    copy.name = `Kopia av ${source.name}`;
    copy.created_by = auth?.getUser?.()?.id || null;
    copy.created_by_name = profile?.full_name || profile?.email || "";
    copy.updated_by_name = profile?.full_name || profile?.email || "";
    copy.updated_at = now;
    copy.share_token = null;
    copy.shared_view = false;
    copy.archived = false;
    copy.local_only = Boolean(auth?.isOnline?.() && !window.GTScoutPlanningSync?.canWrite?.());
    groups.push(copy);
    saveGroups();
    renderPlanning(new Set([copy.id]));
}

function toggleGroupArchived(id) {
    const group = groups.find(item => item.id === id);
    if (!group || !canEditGroup(group)) return;
    group.archived = !group.archived;
    saveGroups();
    renderPlanning();
}

function removeGroup(id) {
    const group = groups.find(g => g.id === id);
    if (!canDeleteGroup(group)) return;
    if (!confirm("Ta bort planeringen och alla planerade märken?")) return;
    groups = groups.filter(g => g.id !== id);
    saveGroups();
    renderPlanning();
}

function openGroupEditor(groupId) {
    const group = groups.find(g => g.id === groupId);
    if (!group || !canEditGroup(group)) return;

    groupModal.dataset.editingGroupId = groupId;
    document.getElementById("groupCreationSource").classList.add("hidden");
    document.getElementById("groupNameField").classList.remove("hidden");
    groupModal.querySelector(".group-modal-actions").classList.add("group-modal-actions--editing");
    document.getElementById("groupModalTitle").textContent = "Redigera planering";
    document.getElementById("groupLocalNotice").classList.toggle("hidden", !group.local_only);
    document.getElementById("groupName").value = stripPlanningYearPrefix(group.name || "");
    const sourceInfo = document.getElementById("groupPlanningSource");
    const sourceLabel = getStandardPlanningSourceLabel(group.standard_planning_source);
    sourceInfo.textContent = sourceLabel;
    sourceInfo.classList.toggle("hidden", !sourceLabel);
    document.getElementById("groupYear").value = Number.isFinite(getGroupYearValue(group)) ? getGroupYearValue(group) : "";
    document.getElementById("groupTerm").value = getGroupTermValue(group) || "Övrig";
    document.getElementById("groupNote").value = typeof group.note === "string" ? group.note : "";
    document.getElementById("groupLevel").value = group.level || "Familjescouter";

    const visibilitySelect = document.getElementById("groupVisibility");
    visibilitySelect.value = group.visibility || "kar_edit";
    visibilitySelect.disabled = !canChangeGroupVisibility(group);
    updateGroupVisibilityHint();

    const ownerRow = document.getElementById("planningOwnerRow");
    const ownerInfo = document.getElementById("planningOwnerInfo");
    const changeOwnerBtn = document.getElementById("changeOwnerBtn");
    const changeOwnerSection = document.getElementById("changeOwnerSection");
    
    ownerInfo.textContent = `Ägare: ${getPlanningOwnerLabel(group)}`;
    ownerRow.classList.remove("hidden");
    changeOwnerSection.classList.add("hidden");

    const auth = window.GTScoutAuth;
    if (auth?.isAdmin?.()) {
        changeOwnerBtn.classList.remove("hidden");
    } else {
        changeOwnerBtn.classList.add("hidden");
    }

    const updatedInfo = document.getElementById("planningUpdatedInfo");
    updatedInfo.textContent = `Senast uppdaterad av: ${group.updated_by_name || "uppgift saknas"}, ${formatPlanningUpdatedAt(group.updated_at)}`;
    updatedInfo.classList.remove("hidden");
    const archiveButton = document.getElementById("archiveGroupBtn");
    archiveButton.textContent = group.archived ? "Återställ" : "Arkivera";
    archiveButton.title = group.archived ? "Återställ arkiverad planering" : "Arkivera planering";
    archiveButton.classList.remove("hidden");
    document.getElementById("copyGroupBtn").classList.remove("hidden");
    const removeButton = document.getElementById("removeGroupBtn");
    const canDelete = canDeleteGroup(group);
    removeButton.classList.remove("hidden");
    removeButton.disabled = !canDelete;
    removeButton.setAttribute("aria-disabled", String(!canDelete));
    groupModal.classList.remove("hidden");
    document.getElementById("groupName").focus();
}

function resetGroupModalState() {
    groupModal.dataset.editingGroupId = "";
    groupModal.querySelector(".group-modal-actions").classList.remove("group-modal-actions--editing");
    document.getElementById("groupModalTitle").textContent = "Ny planering";
    document.getElementById("groupCreationSource").classList.remove("hidden");
    document.getElementById("groupNameField").classList.remove("hidden");
    document.getElementById("groupSource").value = "empty";
    document.getElementById("groupTemplateScope").value = "single";
    document.getElementById("groupTemplateFields").classList.add("hidden");
    document.getElementById("groupCreationError").classList.add("hidden");
    document.getElementById("groupLocalNotice").classList.add("hidden");
    document.getElementById("saveGroupBtn").textContent = "Spara";
    document.getElementById("saveGroupBtn").title = "Spara planering";
    document.getElementById("groupNote").value = "";
    const sourceInfo = document.getElementById("groupPlanningSource");
    sourceInfo.textContent = "";
    sourceInfo.classList.add("hidden");
    const visibilitySelect = document.getElementById("groupVisibility");
    visibilitySelect.value = "kar_edit";
    visibilitySelect.disabled = false;
    updateGroupVisibilityHint();
    document.getElementById("planningOwnerRow")?.classList.add("hidden");
    document.getElementById("changeOwnerBtn")?.classList.add("hidden");
    document.getElementById("changeOwnerSection")?.classList.add("hidden");
    document.getElementById("planningUpdatedInfo").classList.add("hidden");
    document.getElementById("archiveGroupBtn").classList.add("hidden");
    document.getElementById("copyGroupBtn").classList.add("hidden");
    const removeButton = document.getElementById("removeGroupBtn");
    removeButton.classList.add("hidden");
    removeButton.disabled = false;
    removeButton.setAttribute("aria-disabled", "false");
}

function renameGroup(id) {
    openGroupEditor(id);
}

function moveBadgeBetweenGroups(sourceGroupId, targetGroupId, badgeId, targetIndex = null) {
    if (!sourceGroupId || !targetGroupId || !badgeId) return false;

    const sourceGroup = groups.find(g => g.id === sourceGroupId);
    const targetGroup = groups.find(g => g.id === targetGroupId);
    if (!sourceGroup || !targetGroup) return false;
    if (!sourceGroup.badges.includes(badgeId)) return false;

    if (sourceGroupId === targetGroupId) {
        const fromIndex = sourceGroup.badges.indexOf(badgeId);
        if (fromIndex === -1) return false;

        let toIndex = targetIndex == null ? sourceGroup.badges.length - 1 : targetIndex;
        toIndex = Math.max(0, Math.min(toIndex, sourceGroup.badges.length - 1));
        if (toIndex === fromIndex) return false;

        const [moved] = sourceGroup.badges.splice(fromIndex, 1);
        if (toIndex > fromIndex) toIndex -= 1;
        sourceGroup.badges.splice(toIndex, 0, moved);
    } else {
        if (targetGroup.badges.includes(badgeId)) return false;
        sourceGroup.badges = sourceGroup.badges.filter(b => b !== badgeId);

        const insertAt = targetIndex == null
            ? targetGroup.badges.length
            : Math.max(0, Math.min(targetIndex, targetGroup.badges.length));
        targetGroup.badges.splice(insertAt, 0, badgeId);

        // Behåll standardplanerings-markeringen när märket flyttas till en annan planering.
        if (isTemplateBadge(sourceGroup, badgeId)) {
            sourceGroup.template_badge_ids = sourceGroup.template_badge_ids.filter(id => id !== badgeId);
            targetGroup.template_badge_ids = [...new Set([...(targetGroup.template_badge_ids || []), badgeId])];
        }
    }

    saveGroups();
    renderPlanning();
    return true;
}

function parseDraggedBadge(event) {
    try {
        const raw = event.dataTransfer.getData(BADGE_DND_MIME);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object") return null;
        return {
            badgeId: parsed.badgeId,
            sourceGroupId: parsed.sourceGroupId
        };
    } catch {
        return null;
    }
}

function bindBadgeDragAndDrop() {
    const clearDragMarkers = () => {
        document.querySelectorAll(".group-badges--dragover").forEach(zone => zone.classList.remove("group-badges--dragover"));
        document.querySelectorAll(".planned-badge--drop-target").forEach(el => el.classList.remove("planned-badge--drop-target"));
    };

    document.querySelectorAll(".planned-badge").forEach(el => {
        el.addEventListener("dragstart", e => {
            const { badgeId, groupId } = el.dataset;
            if (!badgeId || !groupId) return;
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData(BADGE_DND_MIME, JSON.stringify({ badgeId, sourceGroupId: groupId }));
            el.classList.add("planned-badge--dragging");
        });

        el.addEventListener("dragend", () => {
            el.classList.remove("planned-badge--dragging");
            clearDragMarkers();
        });

        el.addEventListener("dragover", e => {
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            el.classList.add("planned-badge--drop-target");
        });

        el.addEventListener("dragleave", e => {
            if (!el.contains(e.relatedTarget)) {
                el.classList.remove("planned-badge--drop-target");
            }
        });

        el.addEventListener("drop", e => {
            e.preventDefault();
            e.stopPropagation();
            clearDragMarkers();

            const dragged = parseDraggedBadge(e);
            if (!dragged) return;

            const targetGroupId = el.dataset.groupId;
            const targetBadgeId = el.dataset.badgeId;
            const targetGroup = groups.find(g => g.id === targetGroupId);
            if (!targetGroup) return;

            const targetIndex = targetGroup.badges.indexOf(targetBadgeId);
            moveBadgeBetweenGroups(dragged.sourceGroupId, targetGroupId, dragged.badgeId, targetIndex);
        });
    });

    document.querySelectorAll(".group-badges").forEach(zone => {
        zone.addEventListener("dragover", e => {
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
        });

        zone.addEventListener("dragenter", e => {
            e.preventDefault();
            zone.classList.add("group-badges--dragover");
        });

        zone.addEventListener("dragleave", e => {
            if (!zone.contains(e.relatedTarget)) {
                zone.classList.remove("group-badges--dragover");
            }
        });

        zone.addEventListener("drop", e => {
            e.preventDefault();
            clearDragMarkers();

            const dragged = parseDraggedBadge(e);
            if (!dragged) return;

            moveBadgeBetweenGroups(dragged.sourceGroupId, zone.dataset.groupId, dragged.badgeId, null);
        });
    });
}

function moveActivityWithinGroup(sourceGroupId, targetGroupId, activityId, targetIndex) {
    if (!sourceGroupId || sourceGroupId !== targetGroupId) return false;
    const group = groups.find(item => item.id === sourceGroupId);
    if (!group || !Array.isArray(group.activities)) return false;

    const fromIndex = group.activities.indexOf(activityId);
    if (fromIndex === -1) return false;

    const boundedTargetIndex = Math.max(0, Math.min(targetIndex, group.activities.length));
    if (fromIndex === boundedTargetIndex || fromIndex + 1 === boundedTargetIndex) return false;

    const [movedActivityId] = group.activities.splice(fromIndex, 1);
    group.activities.splice(boundedTargetIndex > fromIndex ? boundedTargetIndex - 1 : boundedTargetIndex, 0, movedActivityId);
    saveGroups();
    const openActivityGroupIds = new Set(
        [...document.querySelectorAll(".planned-activities[open]")]
            .map(details => details.closest(".group-badges")?.dataset.groupId)
            .filter(Boolean)
    );
    openActivityGroupIds.add(sourceGroupId);
    renderPlanning(openActivityGroupIds);
    return true;
}

function parseDraggedActivity(event) {
    try {
        const raw = event.dataTransfer.getData(ACTIVITY_DND_MIME);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === "object" ? parsed : null;
    } catch {
        return null;
    }
}

function getDraggedActivity(event) {
    return parseDraggedActivity(event) || activeDraggedActivity;
}

function bindActivityDragAndDrop() {
    const clearDragMarkers = () => {
        document.querySelectorAll(".planned-activity--dragging").forEach(item => item.classList.remove("planned-activity--dragging"));
        document.querySelectorAll(".planned-activity--insert-before, .planned-activity--insert-after").forEach(item => {
            item.classList.remove("planned-activity--insert-before", "planned-activity--insert-after");
        });
        document.querySelectorAll(".planned-activities-list--dragover").forEach(list => list.classList.remove("planned-activities-list--dragover"));
    };

    document.querySelectorAll(".planned-activity").forEach(item => {
        item.addEventListener("dragstart", event => {
            const { activityId, groupId } = item.dataset;
            if (!activityId || !groupId) return;
            event.dataTransfer.effectAllowed = "move";
            event.dataTransfer.setData(ACTIVITY_DND_MIME, JSON.stringify({ activityId, groupId }));
            activeDraggedActivity = { activityId, groupId };
            item.classList.add("planned-activity--dragging");
        });

        item.addEventListener("dragend", () => {
            activeDraggedActivity = null;
            clearDragMarkers();
        });

        item.addEventListener("dragover", event => {
            const dragged = getDraggedActivity(event);
            if (!dragged || dragged.groupId !== item.dataset.groupId) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
            document.querySelectorAll(".planned-activity--insert-before, .planned-activity--insert-after").forEach(target => {
                target.classList.remove("planned-activity--insert-before", "planned-activity--insert-after");
            });
            const insertAfter = event.clientY >= item.getBoundingClientRect().top + item.offsetHeight / 2;
            item.classList.add(insertAfter ? "planned-activity--insert-after" : "planned-activity--insert-before");
        });

        item.addEventListener("dragleave", event => {
            if (!item.contains(event.relatedTarget)) item.classList.remove("planned-activity--insert-before", "planned-activity--insert-after");
        });

        item.addEventListener("drop", event => {
            const dragged = getDraggedActivity(event);
            if (!dragged || dragged.groupId !== item.dataset.groupId) return;
            event.preventDefault();
            event.stopPropagation();
            const insertAfter = item.classList.contains("planned-activity--insert-after");
            clearDragMarkers();
            const group = groups.find(item => item.id === dragged.groupId);
            if (!group) return;
            const targetIndex = group.activities.indexOf(item.dataset.activityId)
                + (insertAfter ? 1 : 0);
            moveActivityWithinGroup(dragged.groupId, item.dataset.groupId, dragged.activityId, targetIndex);
        });
    });

    document.querySelectorAll(".planned-activities-list").forEach(list => {
        list.addEventListener("dragover", event => {
            const dragged = getDraggedActivity(event);
            if (!dragged || dragged.groupId !== list.closest(".group-badges")?.dataset.groupId) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
            list.classList.add("planned-activities-list--dragover");
        });

        list.addEventListener("dragleave", event => {
            if (!list.contains(event.relatedTarget)) list.classList.remove("planned-activities-list--dragover");
        });

        list.addEventListener("drop", event => {
            const dragged = getDraggedActivity(event);
            const groupId = list.closest(".group-badges")?.dataset.groupId;
            if (!dragged || dragged.groupId !== groupId) return;
            event.preventDefault();
            clearDragMarkers();
            const group = groups.find(item => item.id === groupId);
            if (group) moveActivityWithinGroup(dragged.groupId, groupId, dragged.activityId, group.activities.length);
        });
    });
}

function removeBadgeFromGroup(groupId, badgeId) {
    const group = groups.find(g => g.id === groupId);
    if (!group || !canEditGroup(group)) return;
    if (isTemplateBadge(group, badgeId)) {
        const marke = allMarken.find(m => m.id === badgeId);
        if (!confirm(`"${marke ? marke.namn : badgeId}" kommer från en standardplanering. Är du säker på att du vill ta bort det?`)) return;
    }
    group.badges = group.badges.filter(b => b !== badgeId);
    saveGroups();
    renderPlanning();
}

function removeActivityFromGroup(groupId, activityId) {
    const group = groups.find(g => g.id === groupId);
    if (!group || !canEditGroup(group) || !Array.isArray(group.activities)) return;
    group.activities = group.activities.filter(id => id !== activityId);
    group.meetings = normalizeMeetingList((group.meetings || []).map(meeting => ({
        ...meeting,
        activities: (meeting.activities || []).filter(id => id !== activityId)
    })));
    saveGroups();
    renderPlanning();
}

function normalizeMeetingBadgeIds(value) {
    if (Array.isArray(value)) {
        return [...new Set(value
            .flatMap(item => String(item ?? "").split(","))
            .map(item => item.trim())
            .filter(Boolean))];
    }
    if (typeof value === "string") {
        return [...new Set(value
            .split(",")
            .map(item => item.trim())
            .filter(Boolean))];
    }
    return [];
}

function sortBadgesForDisplay(badges, preferredOrder = []) {
    const preferredIndex = new Map(preferredOrder.map((badgeId, index) => [badgeId, index]));
    const targetGroupOrder = ["Familjescouter", "Spårare", "Upptäckare", "Äventyrare", "Utmanare", "Rover"];
    return [...badges].sort((left, right) => {
        const leftPriority = preferredIndex.has(left.id) ? preferredIndex.get(left.id) : Number.MAX_SAFE_INTEGER;
        const rightPriority = preferredIndex.has(right.id) ? preferredIndex.get(right.id) : Number.MAX_SAFE_INTEGER;
        if (leftPriority !== rightPriority) return leftPriority - rightPriority;

        const leftGroupIndex = getTargetGroups(left)
            .map(group => targetGroupOrder.indexOf(group))
            .filter(index => index !== -1)
            .sort((a, b) => a - b)[0] ?? Number.MAX_SAFE_INTEGER;
        const rightGroupIndex = getTargetGroups(right)
            .map(group => targetGroupOrder.indexOf(group))
            .filter(index => index !== -1)
            .sort((a, b) => a - b)[0] ?? Number.MAX_SAFE_INTEGER;
        if (leftGroupIndex !== rightGroupIndex) return leftGroupIndex - rightGroupIndex;

        return left.namn.localeCompare(right.namn, "sv");
    });
}

function getMeetingBadgeIds(meeting) {
    const badgeIds = normalizeMeetingBadgeIds([
        ...(Array.isArray(meeting?.badgeIds) ? meeting.badgeIds : []),
        ...(Array.isArray(meeting?.markeIds) ? meeting.markeIds : []),
        ...(typeof meeting?.badgeId === "string" ? [meeting.badgeId] : []),
        ...(typeof meeting?.markeId === "string" ? [meeting.markeId] : [])
    ]);
    return badgeIds;
}

function normalizeActivityResponsibleMap(input, activityIds) {
    const allowedIds = new Set(activityIds);
    const result = {};
    if (input && typeof input === "object") {
        Object.entries(input).forEach(([activityId, value]) => {
            const trimmed = String(value ?? "").trim();
            if (trimmed && allowedIds.has(activityId)) result[activityId] = trimmed;
        });
    }
    return result;
}

function normalizeMeetingList(meetings) {
    if (!Array.isArray(meetings)) return [];
    return meetings
        .map(meeting => {
            if (!meeting || typeof meeting !== "object") return null;
            const weekValue = String(meeting.week ?? "").trim();
            const badgeIds = getMeetingBadgeIds(meeting);
            const activities = Array.isArray(meeting.activities) ? [...new Set(meeting.activities.filter(Boolean))] : [];
            const games = Array.isArray(meeting.games) ? [...new Set(meeting.games.filter(Boolean))] : [];
            const legacyGameResponsible = typeof meeting.gameResponsible === "string" ? meeting.gameResponsible.trim() : "";
            const gameResponsibleInput = meeting.gameResponsible && typeof meeting.gameResponsible === "object"
                ? meeting.gameResponsible
                : (legacyGameResponsible ? Object.fromEntries(games.map(gameId => [gameId, legacyGameResponsible])) : {});
            return {
                id: typeof meeting.id === "string" && meeting.id.trim() ? meeting.id.trim() : crypto.randomUUID(),
                week: weekValue || (typeof meeting.vecka === "number" ? String(meeting.vecka) : ""),
                date: String(meeting.date ?? ""),
                responsible: String(meeting.responsible ?? meeting.ansvarig ?? "").trim(),
                location: String(meeting.location ?? meeting.plats ?? "").trim(),
                gameResponsible: normalizeActivityResponsibleMap(gameResponsibleInput, games),
                badgeIds,
                badgeId: badgeIds[0] || "",
                games,
                activities,
                activityResponsible: normalizeActivityResponsibleMap(meeting.activityResponsible, activities),
                notes: String(meeting.notes ?? meeting.note ?? "").trim()
            };
        })
        .filter(Boolean)
        .sort((left, right) => {
            const leftDate = /^\d{4}-\d{2}-\d{2}$/.test(left.date) ? left.date : "9999-99-99";
            const rightDate = /^\d{4}-\d{2}-\d{2}$/.test(right.date) ? right.date : "9999-99-99";
            return leftDate.localeCompare(rightDate);
        });
}

function getMeetingLabelsForActivity(group, activityId) {
    return normalizeMeetingList(group?.meetings || [])
        .filter(meeting => meeting.activities.includes(activityId))
        .map(meeting => `Träff ${meeting.week || "-"}`);
}

function renderMeetingLabels(group, activityId) {
    const labels = getMeetingLabelsForActivity(group, activityId);
    return labels.length > 0
        ? `<span class="activity-meeting-links">Utlagd på: ${escapeHtml(labels.join(", "))}</span>`
        : `<span class="activity-meeting-links activity-meeting-links--empty">Inte utlagd på någon träff</span>`;
}

function openMeetingReadingView(groupId, meetingId) {
    const group = groups.find(item => item.id === groupId);
    const meeting = normalizeMeetingList(group?.meetings || []).find(item => item.id === meetingId);
    const modal = document.getElementById("meetingReadingModal");
    const view = document.getElementById("meetingReadingView");
    if (!group || !meeting || !modal || !view) return;

    const badges = getMeetingBadgeIds(meeting)
        .map(badgeId => allMarken.find(item => item.id === badgeId))
        .filter(Boolean);
    const renderActivity = (activityId, kind) => {
        const activity = allAktiviteter.find(item => item.id === activityId);
        if (!activity) return `<p class="meeting-reading-missing">${kind} saknas (${escapeHtml(activityId)})</p>`;
        const responsibleMap = kind === "Lek" ? meeting.gameResponsible : meeting.activityResponsible;
        return `<article class="meeting-reading-activity">
            <div class="meeting-reading-activity-heading">
                <h4>${escapeHtml(activity.namn)}</h4>
                ${responsibleMap?.[activity.id] ? `<span>Ansvarig: ${escapeHtml(responsibleMap[activity.id])}</span>` : ""}
            </div>
            ${activity.beskrivning ? `<p>${renderLinkedText(activity.beskrivning)}</p>` : ""}
            ${formatActivityTime(activity) ? `<p><strong>Tid:</strong> ${escapeHtml(formatActivityTime(activity))}</p>` : ""}
            ${Array.isArray(activity.material) && activity.material.length > 0 ? `<p><strong>Material:</strong> ${escapeHtml(activity.material.join(", "))}</p>` : ""}
            ${activity.genomforande ? `<p><strong>Genomförande:</strong> ${renderLinkedText(activity.genomforande)}</p>` : ""}
        </article>`;
    };
    const sectionStatuses = getMeetingSectionStatuses(group.id, meeting.id);
    const sections = [
        ["opening", "Inledningsceremoni", "Välkomna scouterna och skapa en tydlig start på mötet."],
        ["game", "Lek", "Ha roligt, lär känna varandra och få upp rörelsen.", (meeting.games || []).map(id => renderActivity(id, "Lek")).join("")],
        ["activity", "Aktivitet", "Mötets planerade innehåll.", (meeting.activities || []).map(id => renderActivity(id, "Aktivitet")).join("")],
        ["reflection", "Reflektion", "Samla gruppen och prata kort om mötet och det ni har gjort."],
        ["closing", "Avslutningsceremoni", "Tacka för idag, markera ett tydligt slut och berätta vad som händer nästa gång."]
    ];
    const canShare = !isSharedPlanningView() && !group.local_only && window.GTScoutPlanningSync?.canWrite?.();
    view.innerHTML = `
        <header class="meeting-reading-header">
            <p class="meeting-reading-kicker">${escapeHtml(group.name || group.level || "Planering")}</p>
            <div class="meeting-reading-title-row">
                <h2 id="meetingReadingTitle">Träff ${escapeHtml(meeting.week || "-")}</h2>
                <button id="meetingReadingPrintBtn" class="btn-secondary meeting-reading-print-btn" type="button" aria-label="Skriv ut möte" title="Skriv ut möte"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M18,3H6V7H18M19,8H5A3,3 0 0,0 2,11V17H6V21H18V17H22V11A3,3 0 0,0 19,8M16,19H8V14H16M19,13A1,1 0 1,1 20,12A1,1 0 1,1 19,13Z" /></svg></button>
                ${canShare ? `<button id="meetingReadingShareBtn" class="btn-secondary meeting-reading-share-btn" type="button" aria-label="Dela möte" title="Dela möte"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M18,16.08C17.24,16.08 16.54,16.38 16,16.85L8.91,12.74C8.96,12.5 9,12.25 8.91,11.26L15.92,7.17C16.47,7.66 17.2,7.97 18,7.97C19.66,7.97 21,6.63 21,4.97C21,3.31 19.66,1.97 18,1.97C16.34,1.97 15,3.31 15,4.97C15,5.22 15.04,5.47 15.09,5.71L8.08,9.8C7.53,9.31 6.8,9 6,9C4.34,9 3,10.34 3,12C3,13.66 4.34,15 6,15C6.8,15 7.53,14.69 8.08,14.2L15.17,18.31C15.12,18.54 15,18.77 15,19C15,20.66 16.34,22 18,22C19.66,22 21,20.66 21,19C21,17.34 19.66,16.08 18,16.08Z" /></svg></button>` : ""}
            </div>
            <div class="meeting-reading-meta">
                ${meeting.date ? `<span>${escapeHtml(meeting.date)}</span>` : ""}
                ${meeting.location ? `<span>${escapeHtml(meeting.location)}</span>` : ""}
                ${meeting.responsible ? `<span>Ansvarig: ${escapeHtml(meeting.responsible)}</span>` : ""}
                ${calculateSunsetTime(meeting.date) ? `<span>${SUNSET_ICON_SVG}${escapeHtml(calculateSunsetTime(meeting.date))}</span>` : ""}
            </div>
        </header>
        ${meeting.notes ? `<div class="meeting-reading-notes"><strong>Anteckning</strong><p>${renderLinkedText(meeting.notes)}</p></div>` : ""}
        ${badges.length > 0 ? `<div class="meeting-reading-badges" aria-label="Märken">${badges.map(badge => `<div><img src="${escapeHtml(new URL(badge.bild, window.location.href).href)}" alt=""><span>${escapeHtml(badge.namn)}</span></div>`).join("")}</div>` : ""}
        <div class="meeting-reading-sections">${sections.map(([key, title, text, content]) => `<section class="meeting-reading-section${sectionStatuses[key] ? " meeting-reading-section--completed" : ""}" data-section-key="${key}" role="button" tabindex="0" aria-pressed="${Boolean(sectionStatuses[key])}" aria-label="${sectionStatuses[key] ? "Markera " : "Markera "} ${escapeHtml(title)} ${sectionStatuses[key] ? "som ej klar" : "som klar"}"><div class="meeting-reading-section-heading"><h3>${title}</h3><span class="meeting-reading-section-status">${sectionStatuses[key] ? "Klar" : ""}</span></div><p>${text}</p>${content || ""}</section>`).join("")}</div>
    `;
    view.querySelectorAll(".meeting-reading-badges > div").forEach((badgeElement, index) => {
        const badge = badges[index];
        if (!badge) return;
        badgeElement.classList.add("meeting-reading-badge");
        badgeElement.dataset.badgeId = badge.id;
        badgeElement.setAttribute("role", "button");
        badgeElement.setAttribute("tabindex", "0");
        badgeElement.setAttribute("aria-label", `Visa märket ${badge.namn}`);
        const openBadge = () => showBadgeDetail(badge);
        badgeElement.addEventListener("click", event => {
            event.stopPropagation();
            openBadge();
        });
        badgeElement.addEventListener("keydown", event => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            event.stopPropagation();
            openBadge();
        });
    });
    view.querySelectorAll(".meeting-reading-section").forEach(section => {
        const toggle = () => {
            const completed = toggleMeetingSectionStatus(group.id, meeting.id, section.dataset.sectionKey);
            section.classList.toggle("meeting-reading-section--completed", completed);
            section.setAttribute("aria-pressed", String(completed));
            section.setAttribute("aria-label", `Markera ${section.querySelector("h3")?.textContent || "delen"} ${completed ? "som ej klar" : "som klar"}`);
            section.querySelector(".meeting-reading-section-status").textContent = completed ? "Klar" : "";
        };
        section.addEventListener("click", event => {
            if (event.target.closest("a, button, input, select, textarea")) return;
            toggle();
        });
        section.addEventListener("keydown", event => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            toggle();
        });
    });
    const meetingShareButton = view.querySelector("#meetingReadingShareBtn");
    const planningShareIcon = document.querySelector(".share-group-btn svg");
    if (meetingShareButton && planningShareIcon) {
        meetingShareButton.replaceChildren(planningShareIcon.cloneNode(true));
    }
    meetingShareButton?.addEventListener("click", () => shareMeeting(group.id, meeting.id));
    const meetingPrintButton = view.querySelector("#meetingReadingPrintBtn");
    const planningPrintIcon = document.querySelector(".print-group-btn svg");
    if (meetingPrintButton && planningPrintIcon) {
        meetingPrintButton.replaceChildren(planningPrintIcon.cloneNode(true));
    }
    meetingPrintButton?.addEventListener("click", () => openMeetingPdfSelection(group.id, meeting.id));
    modal.classList.remove("hidden");
}

function openMeetingModal(groupId, meetingId = null, readOnly = false) {
    const modal = document.getElementById("meetingModal");
    const group = groups.find(item => item.id === groupId);
    if (!group) return;
    const editable = canEditGroup(group);
    const viewOnly = readOnly || !editable;
    if (!editable && !meetingId) return;

    const meeting = meetingId ? normalizeMeetingList(group.meetings || []).find(item => item.id === meetingId) : null;
    if (meetingId && !meeting) return;
    const meetingName = meeting?.week ? `Träff ${meeting.week}` : "Träff";
    document.getElementById("meetingModalTitle").textContent = `${group.level || "Målgrupp"} – ${group.name} – ${meetingName}`;
    const gameList = document.getElementById("meetingGameList");
    const activityList = document.getElementById("meetingActivityList");
    const selectedIds = new Set((meeting && Array.isArray(meeting.activities) ? meeting.activities : []));
    const selectedGameIds = new Set((meeting && Array.isArray(meeting.games) ? meeting.games : []));
    const activityResponsibleMap = new Map(Object.entries(meeting?.activityResponsible || {}));
    const gameResponsibleMap = new Map(Object.entries(meeting?.gameResponsible || {}));
    const allGamesButton = document.getElementById("meetingAllGamesBtn");
    const allActivitiesButton = document.getElementById("meetingAllActivitiesBtn");
    const selectedBadgeIds = new Set(getMeetingBadgeIds(meeting));
    const badgeList = sortBadgesForDisplay(
        (Array.isArray(group.badges) ? group.badges : [])
            .map(badgeId => allMarken.find(item => item.id === badgeId))
            .filter(Boolean),
        Array.isArray(group.badges) ? group.badges : []
    );
    const planningActivityIds = new Set(Array.isArray(group.activities) ? group.activities : []);

    function syncActivityResponsibleMapFromDom() {
        activityList.querySelectorAll(".meeting-activity-responsible-input").forEach(input => {
            const value = input.value.trim();
            if (value) activityResponsibleMap.set(input.dataset.activityId, value);
            else activityResponsibleMap.delete(input.dataset.activityId);
        });
    }

    function syncGameResponsibleMapFromDom() {
        gameList.querySelectorAll(".meeting-activity-responsible-input").forEach(input => {
            const value = input.value.trim();
            if (value) gameResponsibleMap.set(input.dataset.activityId, value);
            else gameResponsibleMap.delete(input.dataset.activityId);
        });
    }

    function renderMeetingActivities() {
        const availableActivityIds = viewOnly
            ? new Set(selectedIds)
            : new Set([...planningActivityIds, ...selectedIds]);
        const availableActivities = allAktiviteter
            .filter(activity => availableActivityIds.has(activity.id))
            .sort((left, right) => Number(selectedIds.has(right.id)) - Number(selectedIds.has(left.id)));
        activityList.innerHTML = availableActivities.length > 0
            ? availableActivities.map(activity => `
                <label class="meeting-activity-option">
                    <input type="checkbox" value="${activity.id}" ${selectedIds.has(activity.id) ? "checked" : ""}${viewOnly ? " disabled" : ""}>
                    <span class="meeting-activity-details">
                        <span>${escapeHtml(activity.namn)}</span>
                        ${renderMeetingLabels(group, activity.id)}
                    </span>
                    ${selectedIds.has(activity.id) ? `<input type="text" class="meeting-activity-responsible-input" data-activity-id="${activity.id}" placeholder="Ansvarig" value="${escapeHtml(activityResponsibleMap.get(activity.id) || "")}"${viewOnly ? " disabled" : ""}>` : ""}
                    <button class="activity-info-button" type="button" data-activity-id="${activity.id}" title="Visa information" aria-label="Visa information om ${activity.namn}">i</button>
                </label>`).join("")
            : "<p class='group-empty'>Det finns inga aktiviteter i denna planering ännu.</p>";
        activityList.querySelectorAll(".activity-info-button").forEach(button => {
            button.addEventListener("click", event => {
                event.preventDefault();
                event.stopPropagation();
                const activity = allAktiviteter.find(item => item.id === button.dataset.activityId);
                if (activity) showActivityDetail(activity);
            });
        });
    }

    function renderMeetingGames() {
        const selectedGames = allAktiviteter
            .filter(activity => selectedGameIds.has(activity.id))
            .filter(isGameActivity);
        gameList.innerHTML = selectedGames.length > 0
            ? selectedGames.map(activity => `
                <label class="meeting-activity-option">
                    <input type="checkbox" value="${activity.id}" checked${viewOnly ? " disabled" : ""}>
                    <span class="meeting-activity-details"><span>${escapeHtml(activity.namn)}</span></span>
                    <input type="text" class="meeting-activity-responsible-input" data-activity-id="${activity.id}" placeholder="Ansvarig" value="${escapeHtml(gameResponsibleMap.get(activity.id) || "")}"${viewOnly ? " disabled" : ""}>
                    <button class="activity-info-button" type="button" data-activity-id="${activity.id}" title="Visa information" aria-label="Visa information om ${activity.namn}">i</button>
                </label>`).join("")
            : "<p class='group-empty'>Ingen lek är vald ännu.</p>";
        gameList.querySelectorAll(".activity-info-button").forEach(button => {
            button.addEventListener("click", event => {
                event.preventDefault();
                event.stopPropagation();
                const activity = allAktiviteter.find(item => item.id === button.dataset.activityId);
                if (activity) showActivityDetail(activity);
            });
        });
    }


    function persistSelectedGames() {
        const currentMeeting = modal.dataset.meetingId
            ? normalizeMeetingList(group.meetings || []).find(item => item.id === modal.dataset.meetingId)
            : null;
        if (!currentMeeting) return;
        currentMeeting.games = [...selectedGameIds];
        currentMeeting.gameResponsible = Object.fromEntries(gameResponsibleMap);
        group.meetings = normalizeMeetingList((group.meetings || []).map(item => item.id === currentMeeting.id ? currentMeeting : item));
        saveGroups();
    }

    modal.dataset.groupId = groupId;
    modal.dataset.meetingId = meetingId || "";
    modal.dataset.readOnly = viewOnly ? "true" : "false";
    document.getElementById("meetingWeek").value = meeting ? (meeting.week || "") : "";
    const meetingDateInput = document.getElementById("meetingDate");
    meetingDateInput.value = meeting ? (meeting.date || "") : "";
    const meetingSunsetInfo = document.getElementById("meetingSunsetInfo");
    const meetingSunsetTime = document.getElementById("meetingSunsetTime");
    const updateMeetingSunsetInfo = () => {
        const sunset = calculateSunsetTime(meetingDateInput.value);
        meetingSunsetTime.textContent = sunset;
        meetingSunsetInfo.classList.toggle("hidden", !sunset);
    };
    meetingDateInput.oninput = updateMeetingSunsetInfo;
    updateMeetingSunsetInfo();
    document.getElementById("meetingResponsible").value = meeting ? (meeting.responsible || "") : "";
    const meetingLocationInput = document.getElementById("meetingLocation");
    meetingLocationInput.value = meeting ? (meeting.location || (viewOnly ? "Ingen plats vald" : "")) : "";
    meetingLocationInput.placeholder = viewOnly ? "Ingen plats vald" : "T.ex. Vindskydden";
    meetingLocationInput.classList.toggle("meeting-location-empty-readonly", Boolean(viewOnly && meeting && !meeting.location));
    const knownLocations = [...new Set(
        groups.flatMap(item => normalizeMeetingList(item.meetings || []).map(item2 => item2.location))
    )].filter(Boolean).sort((a, b) => a.localeCompare(b, "sv"));
    document.getElementById("meetingLocationOptions").innerHTML = knownLocations
        .map(location => `<option value="${escapeHtml(location)}"></option>`)
        .join("");
    const meetingBadge = document.getElementById("meetingBadge");
    const meetingBadgePicker = document.getElementById("meetingBadgePicker");
    meetingBadge.value = [...selectedBadgeIds].join(",");
    meetingBadgePicker.innerHTML = [
        `<button class="meeting-badge-option${selectedBadgeIds.size === 0 ? " meeting-badge-option--selected" : ""}" type="button" data-badge-id="" aria-pressed="${selectedBadgeIds.size === 0 ? "true" : "false"}">Inget märke</button>`,
        ...badgeList.map(badge => `<button class="meeting-badge-option${selectedBadgeIds.has(badge.id) ? " meeting-badge-option--selected" : ""}" type="button" data-badge-id="${escapeHtml(badge.id)}" aria-pressed="${selectedBadgeIds.has(badge.id) ? "true" : "false"}"><img src="${escapeHtml(badge.bild)}" alt=""><span>${escapeHtml(badge.namn)}</span></button>`)
    ].join("");
    meetingBadgePicker.querySelectorAll(".meeting-badge-option").forEach(option => {
        option.addEventListener("click", () => {
            if (viewOnly) return;
            const nextSelectedBadgeIds = new Set(normalizeMeetingBadgeIds(meetingBadge.value));
            const badgeId = option.dataset.badgeId || "";
            if (!badgeId) {
                if (nextSelectedBadgeIds.size === 0) return;
                nextSelectedBadgeIds.clear();
            } else if (nextSelectedBadgeIds.has(badgeId)) {
                nextSelectedBadgeIds.delete(badgeId);
                if (nextSelectedBadgeIds.size === 0) {
                    meetingBadge.value = "";
                    meetingBadgePicker.querySelectorAll(".meeting-badge-option").forEach(item => {
                        const isSelected = (item.dataset.badgeId || "") === "" && nextSelectedBadgeIds.size === 0;
                        item.classList.toggle("meeting-badge-option--selected", isSelected);
                        item.setAttribute("aria-pressed", String(isSelected));
                    });
                    return;
                }
            } else {
                nextSelectedBadgeIds.add(badgeId);
            }
            meetingBadge.value = [...nextSelectedBadgeIds].join(",");
            meetingBadgePicker.querySelectorAll(".meeting-badge-option").forEach(item => {
                const isSelected = (item.dataset.badgeId || "") === ""
                    ? nextSelectedBadgeIds.size === 0
                    : nextSelectedBadgeIds.has(item.dataset.badgeId || "");
                item.classList.toggle("meeting-badge-option--selected", isSelected);
                item.setAttribute("aria-pressed", String(isSelected));
            });
        });
    });
    document.getElementById("meetingNotes").value = meeting ? (meeting.notes || "") : "";
    ["meetingWeek", "meetingDate", "meetingResponsible", "meetingLocation", "meetingNotes"].forEach(id => {
        const field = document.getElementById(id);
        if (field) field.disabled = viewOnly;
    });
    meetingBadgePicker.querySelectorAll("button").forEach(button => {
        button.disabled = viewOnly;
        button.setAttribute("aria-disabled", String(viewOnly));
    });
    allGamesButton.classList.toggle("hidden", viewOnly);
    allActivitiesButton.classList.toggle("hidden", viewOnly);
    document.getElementById("removeMeetingBtn").classList.toggle("hidden", viewOnly || !meetingId);
    document.getElementById("generateMeetingSeriesBtn").classList.toggle("hidden", viewOnly);
    document.getElementById("saveMeetingBtn").classList.toggle("hidden", viewOnly);
    document.getElementById("meetingSeriesCount").value = "10";
    document.getElementById("meetingSeriesCount").disabled = false;
    document.getElementById("meetingSeriesEndDate").value = "";
    delete document.getElementById("meetingSeriesEndDate").dataset.userEdited;
    document.getElementById("meetingSeriesEndDate").disabled = true;
    document.querySelector('input[name="meetingSeriesEndMode"][value="count"]').checked = true;
    document.getElementById("meetingSeriesFrequency").value = "weekly";
    document.getElementById("meetingSeriesInterval").value = "1";
    document.getElementById("meetingSeriesWeekday").value = "";
    document.getElementById("meetingSeriesOrdinal").value = "1";
    document.getElementById("meetingSeriesIntervalField").classList.remove("hidden");
    document.getElementById("meetingSeriesOrdinalField").classList.add("hidden");
    document.getElementById("meetingSeriesStartDate").value = document.getElementById("meetingDate").value || "";
    activityList.onchange = event => {
        if (viewOnly) return;
        const input = event.target;
        if (!(input instanceof HTMLInputElement) || input.type !== "checkbox") return;
        syncActivityResponsibleMapFromDom();
        if (input.checked) selectedIds.add(input.value);
        else selectedIds.delete(input.value);
        renderMeetingActivities();
    };
    gameList.onchange = event => {
        if (viewOnly) return;
        const input = event.target;
        if (!(input instanceof HTMLInputElement) || input.type !== "checkbox") return;
        syncGameResponsibleMapFromDom();
        if (input.checked) selectedGameIds.add(input.value);
        else selectedGameIds.delete(input.value);
        renderMeetingGames();
    };
    allGamesButton.onclick = () => openMeetingActivityPicker(group, selectedGameIds, () => {
        renderMeetingGames();
        persistSelectedGames();
    }, isGameActivity);
    allActivitiesButton.onclick = () => openMeetingActivityPicker(group, selectedIds, renderMeetingActivities);
    renderMeetingGames();
    renderMeetingActivities();

    modal.classList.remove("hidden");
    (viewOnly ? document.getElementById("closeMeetingModal") : document.getElementById("meetingWeek")).focus();
}

function saveMeetingFromModal() {
    const modal = document.getElementById("meetingModal");
    const groupId = modal.dataset.groupId;
    const group = groups.find(item => item.id === groupId);
    if (!group || !canEditGroup(group) || modal.dataset.readOnly === "true") return;

    const week = document.getElementById("meetingWeek").value.trim();
    const date = document.getElementById("meetingDate").value;
    const responsible = document.getElementById("meetingResponsible").value.trim();
    const location = document.getElementById("meetingLocation").value.trim();
    const badgeIds = normalizeMeetingBadgeIds(document.getElementById("meetingBadge").value);
    const notes = document.getElementById("meetingNotes").value.trim();
    const selectedGames = [...document.querySelectorAll("#meetingGameList input:checked")].map(input => input.value);
    const selectedGameSet = new Set(selectedGames.filter(Boolean));
    const gameResponsible = Object.fromEntries(
        [...document.querySelectorAll("#meetingGameList .meeting-activity-responsible-input")]
            .map(input => [input.dataset.activityId, input.value.trim()])
            .filter(([gameId, value]) => value && selectedGameSet.has(gameId))
    );
    const selectedActivities = [...document.querySelectorAll("#meetingActivityList input:checked")].map(input => input.value);
    const selectedActivitySet = new Set(selectedActivities.filter(Boolean));
    const activityResponsible = Object.fromEntries(
        [...document.querySelectorAll("#meetingActivityList .meeting-activity-responsible-input")]
            .map(input => [input.dataset.activityId, input.value.trim()])
            .filter(([activityId, value]) => value && selectedActivitySet.has(activityId))
    );
    if (!week && !date) {
        document.getElementById("meetingWeek").focus();
        return;
    }

    const payload = {
        week,
        date,
        responsible,
        location,
        gameResponsible,
        badgeIds,
        badgeId: badgeIds[0] || "",
        games: [...selectedGameSet],
        activities: [...selectedActivitySet],
        activityResponsible,
        notes
    };

    if (modal.dataset.meetingId) {
        updateMeetingForGroup(groupId, modal.dataset.meetingId, payload);
    } else {
        createMeetingForGroup(groupId, payload);
    }
    modal.classList.add("hidden");
}

function bindMeetingModalActions() {
    const modal = document.getElementById("meetingModal");
    const seriesModal = document.getElementById("meetingSeriesModal");
    document.getElementById("closeMeetingModal").addEventListener("click", () => modal.classList.add("hidden"));
    document.getElementById("closeMeetingReadingModal")?.addEventListener("click", () => document.getElementById("meetingReadingModal")?.classList.add("hidden"));
    modal.addEventListener("click", event => {
        if (event.target === modal) modal.classList.add("hidden");
    });
    document.getElementById("generateMeetingSeriesBtn").addEventListener("click", () => {
        const groupId = modal.dataset.groupId;
        const group = groups.find(item => item.id === groupId);
        if (!groupId || !group || !canEditGroup(group) || modal.dataset.readOnly === "true") return;
        seriesModal.dataset.groupId = groupId;
        seriesModal.classList.remove("hidden");
        updateMeetingSeriesPreview();
        document.getElementById("meetingSeriesStartDate").focus();
    });
    document.getElementById("removeMeetingBtn").addEventListener("click", () => {
        const groupId = modal.dataset.groupId;
        const meetingId = modal.dataset.meetingId;
        const group = groups.find(item => item.id === groupId);
        if (!groupId || !meetingId || !group || !canEditGroup(group) || modal.dataset.readOnly === "true") return;
        if (!confirm("Ta bort mötet?")) return;
        removeMeetingFromGroup(groupId, meetingId);
        modal.classList.add("hidden");
    });
    const closeSeriesModal = () => seriesModal.classList.add("hidden");
    document.getElementById("closeMeetingSeriesModal").addEventListener("click", closeSeriesModal);
    document.getElementById("closeMeetingSeriesBtn").addEventListener("click", closeSeriesModal);
    seriesModal.addEventListener("click", event => {
        if (event.target === seriesModal) closeSeriesModal();
    });
    const seriesStartDate = document.getElementById("meetingSeriesStartDate");
    const seriesFrequency = document.getElementById("meetingSeriesFrequency");
    const seriesInterval = document.getElementById("meetingSeriesInterval");
    const seriesWeekday = document.getElementById("meetingSeriesWeekday");
    const seriesOrdinal = document.getElementById("meetingSeriesOrdinal");
    const seriesEndDate = document.getElementById("meetingSeriesEndDate");
    const updateDefaultEndDate = () => {
        if (seriesEndDate.dataset.userEdited) return;
        const result = getMeetingSeriesDates({ ...getMeetingSeriesValues(), endMode: "count", count: "2" });
        const nextDate = result.dates?.[1];
        seriesEndDate.value = nextDate ? formatMeetingSeriesDate(nextDate) : "";
    };
    [seriesStartDate, seriesInterval, seriesWeekday, seriesOrdinal].forEach(field => {
        field.addEventListener("change", updateDefaultEndDate);
    });
    seriesFrequency.addEventListener("change", () => {
        const monthly = seriesFrequency.value === "monthly";
        document.getElementById("meetingSeriesIntervalField").classList.toggle("hidden", monthly);
        document.getElementById("meetingSeriesOrdinalField").classList.toggle("hidden", !monthly);
        updateDefaultEndDate();
    });
    ["input", "change"].forEach(event => {
        seriesEndDate.addEventListener(event, () => { seriesEndDate.dataset.userEdited = "true"; });
    });
    ["meetingSeriesStartDate", "meetingSeriesFrequency", "meetingSeriesInterval", "meetingSeriesWeekday", "meetingSeriesOrdinal", "meetingSeriesCount", "meetingSeriesEndDate"].forEach(id => {
        document.getElementById(id).addEventListener("change", updateMeetingSeriesPreview);
    });
    document.querySelectorAll('input[name="meetingSeriesEndMode"]').forEach(input => {
        input.addEventListener("change", () => {
            const mode = document.querySelector('input[name="meetingSeriesEndMode"]:checked')?.value || "count";
            document.getElementById("meetingSeriesCount").disabled = mode !== "count";
            if (mode === "date") updateDefaultEndDate();
            seriesEndDate.disabled = mode !== "date";
            updateMeetingSeriesPreview();
        });
    });
    document.getElementById("confirmMeetingSeriesBtn").addEventListener("click", () => {
        const groupId = seriesModal.dataset.groupId;
        if (!groupId) return;
        const selectedActivities = [...document.querySelectorAll("#meetingActivityList input:checked")]
            .map(input => input.value);
        const selectedGames = [...document.querySelectorAll("#meetingGameList input:checked")]
            .map(input => input.value);
        const plan = getMeetingSeriesPlan();
        if (!plan) return;
        generateMeetingSeries(groupId, plan, selectedActivities, selectedGames,
            document.getElementById("meetingBadge").value,
            document.getElementById("meetingResponsible").value.trim(),
            document.getElementById("meetingNotes").value.trim());
        closeSeriesModal();
        modal.classList.add("hidden");
    });
    document.getElementById("saveMeetingBtn").addEventListener("click", saveMeetingFromModal);
}

bindMeetingModalActions();

function addMeetingActivitiesToPlanning(group, meeting) {
    const meetingActivityIds = (meeting.activities || []).filter(Boolean);
    group.activities = [...new Set([...(Array.isArray(group.activities) ? group.activities : []), ...meetingActivityIds])];
}

function createMeetingForGroup(groupId, meetingInput = {}) {
    const group = groups.find(item => item.id === groupId);
    if (!group) return null;
    const badgeIds = normalizeMeetingBadgeIds([
        meetingInput.badgeIds,
        meetingInput.badgeId,
        meetingInput.markeIds,
        meetingInput.markeId
    ]);
    const meeting = {
        id: typeof meetingInput.id === "string" && meetingInput.id.trim() ? meetingInput.id.trim() : crypto.randomUUID(),
        week: String(meetingInput.week ?? "").trim(),
        date: String(meetingInput.date ?? ""),
        responsible: String(meetingInput.responsible ?? meetingInput.ansvarig ?? "").trim(),
        location: String(meetingInput.location ?? "").trim(),
        gameResponsible: meetingInput.gameResponsible && typeof meetingInput.gameResponsible === "object" ? meetingInput.gameResponsible : {},
        badgeIds,
        badgeId: badgeIds[0] || "",
        games: Array.isArray(meetingInput.games) ? [...new Set(meetingInput.games.filter(Boolean))] : [],
        activities: Array.isArray(meetingInput.activities) ? [...new Set(meetingInput.activities.filter(Boolean))] : [],
        activityResponsible: meetingInput.activityResponsible && typeof meetingInput.activityResponsible === "object" ? meetingInput.activityResponsible : {},
        notes: String(meetingInput.notes ?? meetingInput.note ?? "").trim()
    };
    group.meetings = normalizeMeetingList([...(Array.isArray(group.meetings) ? group.meetings : []), meeting]);
    addMeetingActivitiesToPlanning(group, meeting);
    saveGroups();
    renderPlanning(new Set(), new Set([groupId]));
    return meeting;
}

function updateMeetingForGroup(groupId, meetingId, meetingInput = {}) {
    const group = groups.find(item => item.id === groupId);
    if (!group) return null;
    group.meetings = normalizeMeetingList((group.meetings || []).map(meeting => {
        if (meeting.id !== meetingId) return meeting;
        const nextBadgeIds = normalizeMeetingBadgeIds([
            meetingInput.badgeIds,
            meetingInput.badgeId,
            meetingInput.markeIds,
            meetingInput.markeId,
            meeting.badgeIds,
            meeting.badgeId
        ]);
        return {
            ...meeting,
            week: String(meetingInput.week ?? meeting.week ?? "").trim(),
            date: String(meetingInput.date ?? meeting.date ?? ""),
            responsible: String(meetingInput.responsible ?? meetingInput.ansvarig ?? meeting.responsible ?? "").trim(),
            location: String(meetingInput.location ?? meeting.location ?? "").trim(),
            gameResponsible: meetingInput.gameResponsible && typeof meetingInput.gameResponsible === "object"
                ? meetingInput.gameResponsible
                : (meeting.gameResponsible || {}),
            badgeIds: nextBadgeIds,
            badgeId: nextBadgeIds[0] || "",
            games: Array.isArray(meetingInput.games)
                ? [...new Set(meetingInput.games.filter(Boolean))]
                : [...(meeting.games || [])],
            activities: Array.isArray(meetingInput.activities)
                ? [...new Set(meetingInput.activities.filter(Boolean))]
                : [...(meeting.activities || [])],
            activityResponsible: meetingInput.activityResponsible && typeof meetingInput.activityResponsible === "object"
                ? meetingInput.activityResponsible
                : (meeting.activityResponsible || {}),
            notes: String(meetingInput.notes ?? meetingInput.note ?? meeting.notes ?? "").trim()
        };
    }));
    const updatedMeeting = group.meetings.find(meeting => meeting.id === meetingId);
    if (updatedMeeting) addMeetingActivitiesToPlanning(group, updatedMeeting);
    saveGroups();
    renderPlanning();
    return group.meetings.find(meeting => meeting.id === meetingId) || null;
}

function removeMeetingFromGroup(groupId, meetingId) {
    const group = groups.find(item => item.id === groupId);
    if (!group) return;
    group.meetings = normalizeMeetingList((group.meetings || []).filter(meeting => meeting.id !== meetingId));
    saveGroups();
    renderPlanning();
}

function getMeetingsForGroup(groupId) {
    const group = groups.find(item => item.id === groupId);
    if (!group) return [];
    return normalizeMeetingList(group.meetings || []);
}

function getIsoWeek(date) {
    const utc = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    utc.setUTCDate(utc.getUTCDate() + 4 - (utc.getUTCDay() || 7));
    const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
    return Math.ceil((((utc - yearStart) / 86400000) + 1) / 7);
}

function formatMeetingSeriesDate(date) {
    return `${String(date.getFullYear()).padStart(4, "0")}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function getMeetingSeriesDates({ startDate, frequency, interval, weekday, ordinal, endMode, count, endDate }) {
    if (!startDate) return { error: "Välj ett startdatum." };
    const baseDate = new Date(`${startDate}T12:00:00`);
    if (!Number.isFinite(baseDate.getTime()) || formatMeetingSeriesDate(baseDate) !== startDate) {
        return { error: "Ogiltigt startdatum." };
    }
    if (!["weekly", "monthly"].includes(frequency)) return { error: "Välj hur ofta serien ska återkomma." };
    const weekInterval = Number(interval);
    if (frequency === "weekly" && (!Number.isInteger(weekInterval) || weekInterval < 1 || weekInterval > 52)) {
        return { error: "Ange ett veckointervall mellan 1 och 52." };
    }
    const day = weekday === "" ? baseDate.getDay() : Number(weekday);
    if (!Number.isInteger(day) || day < 0 || day > 6) return { error: "Välj en veckodag." };
    if (frequency === "monthly" && !["1", "2", "3", "4", "last"].includes(ordinal)) {
        return { error: "Välj vecka i månaden." };
    }

    let limit;
    let lastDate;
    if (endMode === "count") {
        limit = Number(count);
        if (!Number.isInteger(limit) || limit < 1) return { error: "Antalet möten måste vara minst 1." };
        if (limit > 30) return { error: "Max 30 möten får genereras åt gången." };
    } else if (endMode === "date") {
        if (!endDate) return { error: "Välj ett slutdatum." };
        lastDate = new Date(`${endDate}T12:00:00`);
        if (!Number.isFinite(lastDate.getTime()) || formatMeetingSeriesDate(lastDate) !== endDate) {
            return { error: "Ogiltigt slutdatum." };
        }
        if (lastDate < baseDate) return { error: "Slutdatumet får inte vara före startdatumet." };
        limit = 31;
    } else {
        return { error: "Välj hur mötesserien ska sluta." };
    }

    const dates = [];
    for (let index = 0; dates.length < limit; index++) {
        const date = new Date(baseDate);
        if (frequency === "weekly") {
            date.setDate(baseDate.getDate() + (day - baseDate.getDay() + 7) % 7 + index * 7 * weekInterval);
        } else {
            date.setDate(1);
            date.setMonth(baseDate.getMonth() + index);
            if (ordinal === "last") {
                date.setMonth(date.getMonth() + 1, 0);
                date.setDate(date.getDate() - (date.getDay() - day + 7) % 7);
            } else {
                date.setDate(1 + (day - date.getDay() + 7) % 7 + (Number(ordinal) - 1) * 7);
            }
        }
        if (!Number.isFinite(date.getTime()) || date.getFullYear() > 9999) {
            return { error: "Mötesserien sträcker sig utanför kalenderns datumintervall." };
        }
        if (lastDate && date > lastDate) break;
        if (date >= baseDate) dates.push(date);
    }
    if (dates.length > 30) return { error: "Serien skulle ge fler än 30 möten. Maxgränsen är 30 möten." };
    if (!dates.length) return { error: "Inga möten infaller mellan start- och slutdatum." };
    return { dates };
}

function getMeetingSeriesValues() {
    return {
        startDate: document.getElementById("meetingSeriesStartDate").value,
        frequency: document.getElementById("meetingSeriesFrequency").value,
        interval: document.getElementById("meetingSeriesInterval").value,
        weekday: document.getElementById("meetingSeriesWeekday").value,
        ordinal: document.getElementById("meetingSeriesOrdinal").value,
        endMode: document.querySelector('input[name="meetingSeriesEndMode"]:checked')?.value,
        count: document.getElementById("meetingSeriesCount").value,
        endDate: document.getElementById("meetingSeriesEndDate").value
    };
}

function getMeetingSeriesPlan() {
    const values = getMeetingSeriesValues();
    const result = getMeetingSeriesDates(values);
    const error = document.getElementById("meetingSeriesError");
    if (result.error) {
        error.textContent = result.error;
        error.classList.remove("hidden");
        return null;
    }
    error.classList.add("hidden");
    return { dates: result.dates, frequency: values.frequency, interval: Number(values.interval), ordinal: values.ordinal };
}

function updateMeetingSeriesPreview() {
    const preview = document.getElementById("meetingSeriesPreview");
    if (!preview) return;
    const plan = getMeetingSeriesPlan();
    if (!plan) {
        preview.textContent = "";
        return;
    }
    const start = plan.dates[0];
    const end = plan.dates[plan.dates.length - 1];
    const format = date => formatMeetingSeriesDate(date);
    const weekday = start.toLocaleDateString("sv-SE", { weekday: "long" });
    const recurrenceText = plan.frequency === "monthly"
        ? `${({ "1": "Första", "2": "Andra", "3": "Tredje", "4": "Fjärde", last: "Sista" })[plan.ordinal]} ${weekday}en varje månad`
        : plan.interval === 1 ? `Varje ${weekday}` : `Var ${plan.interval}:e vecka på ${weekday}ar`;
    preview.textContent = `${recurrenceText}, ${plan.dates.length} möten från ${format(start)} till ${format(end)}.`;
}

function generateMeetingSeries(groupId, plan, activities = [], games = [], badgeId = "", responsible = "", notes = "") {
    const group = groups.find(item => item.id === groupId);
    if (!group || !plan?.dates?.length) return;
    const badgeIds = normalizeMeetingBadgeIds(badgeId);
    const meetingsToAdd = plan.dates.map(date => ({
        id: crypto.randomUUID(),
        week: `Vecka ${getIsoWeek(date)}`,
        date: formatMeetingSeriesDate(date),
        badgeIds,
        badgeId: badgeIds[0] || "",
        games: [...new Set(games.filter(Boolean))],
        activities: [...new Set(activities.filter(Boolean))],
        responsible,
        notes
    }));

    group.meetings = normalizeMeetingList([...(Array.isArray(group.meetings) ? group.meetings : []), ...meetingsToAdd]);
    saveGroups();
    renderPlanning(new Set(), new Set([groupId]));
}

function toggleBadgeInGroup(groupId, badgeId) {
    const group = groups.find(g => g.id === groupId);
    if (!group) return;
    if (group.badges.includes(badgeId)) {
        if (isTemplateBadge(group, badgeId)) {
            const marke = allMarken.find(m => m.id === badgeId);
            if (!confirm(`"${marke ? marke.namn : badgeId}" kommer från en standardplanering. Är du säker på att du vill ta bort det?`)) return;
        }
        group.badges = group.badges.filter(b => b !== badgeId);
    } else {
        group.badges.push(badgeId);
    }
    saveGroups();
    // Refresh badge state in picker without closing it
    renderPickerGrid();
    // Also refresh the planning cards behind the modal
    renderPlanning();
}
// ── Group filters ─────────────────────────────────────────────────────

const groupSearchInput = document.getElementById("groupSearchInput");
const groupLevelFilter = document.getElementById("groupLevelFilter");
const groupYearFilter = document.getElementById("groupYearFilter");
const groupTermFilter = document.getElementById("groupTermFilter");
const groupFilterToggleBtn = document.getElementById("filterToggleBtn");
const groupFiltersVisibilityToggle = document.getElementById("filtersVisibilityToggle");
const groupFilterCount = document.getElementById("filterCount");
const groupAdvancedFilters = document.getElementById("advancedFilters");
const groupClearFiltersBtn = document.getElementById("clearFiltersBtn");
const groupCloseFiltersBtn = document.getElementById("closeFiltersBtn");
const groupFiltersArea = document.querySelector(".planning-filters");

groupSearchInput.addEventListener("input", e => {
    groupFilters.search = e.target.value;
    updateGroupFilterCount();
    renderPlanning();
});

groupLevelFilter.addEventListener("change", e => {
    groupFilters.level = e.target.value;
    updateGroupFilterCount();
    renderPlanning();
});

groupYearFilter.addEventListener("change", e => {
    groupFilters.year = e.target.value;
    updateGroupFilterCount();
    renderPlanning();
});

groupTermFilter.addEventListener("change", e => {
    groupFilters.term = e.target.value;
    updateGroupFilterCount();
    renderPlanning();
});

function updateGroupFilterCount() {
    if (!groupFilterCount) return;
    const activeCount = [
        groupFilters.search.trim() !== "",
        groupFilters.level !== "Alla",
        groupFilters.year !== "Alla",
        groupFilters.term !== "Alla"
    ].filter(Boolean).length;
    groupFilterCount.textContent = activeCount > 0 ? `(${activeCount})` : "";
    if (groupClearFiltersBtn) groupClearFiltersBtn.disabled = activeCount === 0;
}

groupFilterToggleBtn?.addEventListener("click", () => {
    const isOpen = groupAdvancedFilters.classList.toggle("advanced-filters--open");
    groupFilterToggleBtn.setAttribute("aria-expanded", String(isOpen));
    if (isOpen && window.matchMedia("(max-width: 600px)").matches) {
        groupFiltersArea?.scrollIntoView({ block: "start" });
    }
});

groupCloseFiltersBtn?.addEventListener("click", () => {
    groupAdvancedFilters.classList.remove("advanced-filters--open");
    groupFilterToggleBtn?.setAttribute("aria-expanded", "false");
});

groupClearFiltersBtn?.addEventListener("click", () => {
    groupSearchInput.value = "";
    groupLevelFilter.value = "Alla";
    groupYearFilter.value = "Alla";
    groupTermFilter.value = "Alla";
    groupFilters = { search: "", level: "Alla", year: "Alla", term: "Alla" };
    updateGroupFilterCount();
    renderPlanning();
});

groupFiltersVisibilityToggle?.addEventListener("click", () => {
    const isHidden = groupFiltersArea?.classList.toggle("filters--hidden") ?? false;
    const label = isHidden ? "Visa sökfält och filter" : "Dölj sökfält och filter";
    groupFiltersVisibilityToggle.setAttribute("aria-label", label);
    groupFiltersVisibilityToggle.setAttribute("title", label);
    groupFiltersVisibilityToggle.setAttribute("aria-pressed", String(!isHidden));
    groupFiltersVisibilityToggle.setAttribute("aria-expanded", String(!isHidden));
});

updateGroupFilterCount();
// ── Group modal ────────────────────────────────────────────────────────────

function getStandardPlanningSourceLabel(source) {
    if (!source || typeof source !== "object") return "";
    const planName = String(source.planName || "").trim();
    const level = String(source.level || "").trim();
    const templateName = String(source.templateName || "").trim();
    if (!planName || !level) return "";
    return `Standardplanering – ${planName} för ${level}${templateName ? ` (${templateName})` : ""}`;
}

function getStandardPlanningSourceOverviewLabel(source) {
    if (!source || typeof source !== "object") return "";
    const planName = String(source.planName || "").trim();
    const year = planName.match(/\b(\d+)\b/u)?.[1];
    const term = planName.match(/\b(VT|HT)\b/iu)?.[1]?.toUpperCase();
    return year && term ? `Schema: ${year} · ${term}` : `Schema: ${planName}`;
}

function getDefaultPlanningYear(plan) {
    if (!plan || typeof plan !== "object") return null;
    const explicitYear = Number.parseInt(String(plan.year ?? "").trim(), 10);
    if (Number.isFinite(explicitYear)) return explicitYear;
    const name = String(plan.name ?? "");
    const match = name.match(/\b(\d+)\b/u);
    if (!match) return null;
    const parsed = Number.parseInt(match[1], 10);
    return Number.isFinite(parsed) ? parsed : null;
}

const groupModal = document.getElementById("groupModal");
const exportInfoModal = document.getElementById("exportInfoModal");
const sharePlanningModal = document.getElementById("sharePlanningModal");
const pdfSelectionModal = document.getElementById("pdfSelectionModal");
document.getElementById("closeExportInfoModal").addEventListener("click", () => exportInfoModal.classList.add("hidden"));
document.getElementById("closeExportInfoBtn").addEventListener("click", () => exportInfoModal.classList.add("hidden"));
exportInfoModal.addEventListener("click", event => {
    if (event.target === exportInfoModal) exportInfoModal.classList.add("hidden");
});
document.getElementById("closeSharePlanningModal").addEventListener("click", () => sharePlanningModal.classList.add("hidden"));
document.getElementById("closeSharePlanningBtn").addEventListener("click", () => sharePlanningModal.classList.add("hidden"));
sharePlanningModal.addEventListener("click", event => {
    if (event.target === sharePlanningModal) sharePlanningModal.classList.add("hidden");
});
document.getElementById("copySharePlanningBtn").addEventListener("click", async () => {
    const urlInput = document.getElementById("sharePlanningUrl");
    const status = document.getElementById("sharePlanningStatus");
    urlInput.select();
    try {
        await navigator.clipboard.writeText(urlInput.value);
        status.textContent = "Länken har kopierats.";
        sharePlanningModal.classList.add("hidden");
    } catch {
        status.textContent = "Kopiering kunde inte göras automatiskt. Markera länken och kopiera den manuellt.";
    }
});
document.getElementById("closePdfSelectionModal").addEventListener("click", () => pdfSelectionModal.classList.add("hidden"));
pdfSelectionModal.addEventListener("click", event => {
    if (event.target === pdfSelectionModal) pdfSelectionModal.classList.add("hidden");
});
document.getElementById("generatePdfBtn").addEventListener("click", () => {
    const selectedMode = document.querySelector("input[name='meetingPrintMode']:checked")?.value || "overview";
    const hasSelectedItems = meetingSelectionState.size > 0 || arrangementSelectionState.size > 0;
    if (!meetingSelectionGroupId || (selectedMode === "leader" && !hasSelectedItems) || (selectedMode === "detailed" && meetingSelectionState.size === 0)) {
        alert(selectedMode === "detailed" ? "Välj minst ett möte." : "Välj minst ett möte eller arrangemang.");
        return;
    }
    pdfSelectionModal.classList.add("hidden");
    generatePlanningPdf(
        new Set([meetingSelectionGroupId]),
        selectedMode === "detailed" ? "meeting-detail" : selectedMode === "leader" ? "meeting-leader" : "meeting-overview",
        meetingSelectionState,
        arrangementSelectionState
    );
});
document.getElementById("selectAllMeetingsBtn").addEventListener("click", () => {
    const group = groups.find(item => item.id === meetingSelectionGroupId);
    meetingSelectionState = new Set(normalizeMeetingList(group?.meetings || []).map(meeting => meeting.id));
    arrangementSelectionState = new Set(normalizePlanningArrangementLinks(group?.arrangements).map(arrangement => arrangement.id));
    renderMeetingSelectionList();
    updatePrintAvailability();
});
document.getElementById("clearMeetingsBtn").addEventListener("click", () => {
    meetingSelectionState.clear();
    arrangementSelectionState.clear();
    renderMeetingSelectionList();
    updatePrintAvailability();
});
document.getElementById("meetingPlanningSelect").addEventListener("change", event => {
    meetingSelectionGroupId = event.target.value;
    const group = groups.find(item => item.id === meetingSelectionGroupId);
    meetingSelectionState = new Set(normalizeMeetingList(group?.meetings || []).map(meeting => meeting.id));
    arrangementSelectionState = new Set(normalizePlanningArrangementLinks(group?.arrangements).map(arrangement => arrangement.id));
    renderMeetingSelectionList();
    updatePrintAvailability();
});
document.querySelectorAll("input[name='meetingPrintMode']").forEach(input => {
    input.addEventListener("change", updatePrintSelectionMode);
});

const importPlanningInput = document.getElementById("importPlanningInput");
const planningActionsBtn = document.getElementById("planningActionsBtn");
const planningActionsDropdown = document.getElementById("planningActionsDropdown");
const togglePlanningActivitiesBtn = document.getElementById("togglePlanningActivitiesBtn");
const togglePlanningMeetingsBtn = document.getElementById("togglePlanningMeetingsBtn");
const toggleArchivedPlanningsBtn = document.getElementById("toggleArchivedPlanningsBtn");
window.addEventListener("resize", () => {
    updatePlanningStickyOffset();
});
requestAnimationFrame(updatePlanningStickyOffset);

function updatePlanningStickyOffset() {
    const siteHeader = document.querySelector(".site-header");
    if (!siteHeader) return;

    document.documentElement.style.setProperty("--site-header-height", `${siteHeader.offsetHeight}px`);
    const stickyTop = siteHeader.offsetHeight + 4;
    document.documentElement.style.setProperty("--planning-sticky-top", `${stickyTop}px`);
}

const updatePlanningDetailsToggles = () => {
    togglePlanningActivitiesBtn.querySelector(".planning-toggle-status").textContent = showPlanningActivities ? "✓" : "–";
    togglePlanningActivitiesBtn.classList.toggle("planning-toggle-item--off", !showPlanningActivities);
    togglePlanningActivitiesBtn.setAttribute("aria-pressed", String(showPlanningActivities));
    togglePlanningMeetingsBtn.querySelector(".planning-toggle-status").textContent = showPlanningMeetings ? "✓" : "–";
    togglePlanningMeetingsBtn.classList.toggle("planning-toggle-item--off", !showPlanningMeetings);
    togglePlanningMeetingsBtn.setAttribute("aria-pressed", String(showPlanningMeetings));
    toggleArchivedPlanningsBtn.querySelector(".planning-toggle-status").textContent = showArchivedPlannings ? "✓" : "–";
    toggleArchivedPlanningsBtn.classList.toggle("planning-toggle-item--off", !showArchivedPlannings);
    toggleArchivedPlanningsBtn.setAttribute("aria-pressed", String(showArchivedPlannings));
};
updatePlanningStickyOffset();
updatePlanningDetailsToggles();
togglePlanningActivitiesBtn.addEventListener("click", () => {
    showPlanningActivities = !showPlanningActivities;
    localStorage.setItem(SHOW_ACTIVITIES_STORAGE_KEY, String(showPlanningActivities));
    updatePlanningDetailsToggles();
    renderPlanning();
});
togglePlanningMeetingsBtn.addEventListener("click", () => {
    showPlanningMeetings = !showPlanningMeetings;
    localStorage.setItem(SHOW_MEETINGS_STORAGE_KEY, String(showPlanningMeetings));
    updatePlanningDetailsToggles();
    renderPlanning();
});
toggleArchivedPlanningsBtn.addEventListener("click", () => {
    showArchivedPlannings = !showArchivedPlannings;
    localStorage.setItem(SHOW_ARCHIVED_PLANNINGS_STORAGE_KEY, String(showArchivedPlannings));
    updatePlanningDetailsToggles();
    renderPlanning();
});
planningActionsBtn.addEventListener("click", event => {
    event.stopPropagation();
    const isOpen = !planningActionsDropdown.classList.contains("hidden");
    planningActionsDropdown.classList.toggle("hidden", isOpen);
    planningActionsBtn.setAttribute("aria-expanded", String(!isOpen));
});
document.addEventListener("click", event => {
    if (!planningActionsDropdown.contains(event.target) && event.target !== planningActionsBtn) {
        planningActionsDropdown.classList.add("hidden");
        planningActionsBtn.setAttribute("aria-expanded", "false");
    }
});
planningActionsDropdown.addEventListener("click", event => {
    if (event.target.closest("summary")) return;
    planningActionsDropdown.classList.add("hidden");
    planningActionsBtn.setAttribute("aria-expanded", "false");
    const action = event.target.closest("[data-header-action]");
    if (action) document.getElementById(action.dataset.headerAction)?.click();
});
document.getElementById("exportPlanningBtn").addEventListener("click", exportPlannings);
document.getElementById("importPlanningBtn").addEventListener("click", () => importPlanningInput.click());
document.getElementById("exportPlanningPdfBtn").addEventListener("click", openPdfSelection);
importPlanningInput.addEventListener("change", event => {
    const [file] = event.target.files;
    if (file) importPlannings(file);
});

function getGroupTemplate() {
    if (planningKarTemplateStatus !== "ready") return null;
    return planningKarTemplateName
        ? defaultPlanningTemplates.find(template => template.name === planningKarTemplateName)
        : defaultPlanningTemplates[0];
}

function getGroupTemplatePlans() {
    const level = document.getElementById("groupLevel").value;
    const planning = getGroupTemplate()?.plannings.find(item => item.level === level);
    return Array.isArray(planning?.plans)
        ? planning.plans.filter(plan => plan && typeof plan.name === "string" && plan.name.trim())
        : [];
}

function getTemplateTerm(plan) {
    const explicit = String(plan.term ?? "").trim();
    const match = explicit ? explicit.match(/^(VT|HT)$/i) : String(plan.name).match(/\b(VT|HT)\b/i);
    return match ? match[1].toUpperCase() : "";
}

function buildTemplateEntries(plans, startYear, startTerm, level) {
    const year = Number(startYear);
    if (!Number.isInteger(year) || year < 2020 || year > 2100 || !["VT", "HT"].includes(startTerm)) {
        return { error: "Välj ett startår mellan 2020 och 2100 och terminen VT eller HT för flera planeringar." };
    }
    if (plans.some(plan => !Number.isFinite(getDefaultPlanningYear(plan)) || !getTemplateTerm(plan))) {
        return { error: "Flera terminer kan bara skapas när alla valda mallterminer har läsår och VT eller HT." };
    }
    const ordered = [...plans].sort((a, b) =>
        getDefaultPlanningYear(a) - getDefaultPlanningYear(b)
        || (getTemplateTerm(a) === "HT" ? 0 : 1) - (getTemplateTerm(b) === "HT" ? 0 : 1));
    const names = new Set(groups.filter(group => group.level === level).map(group => group.name));
    let slot = year * 2 + (startTerm === "HT" ? 1 : 0);
    const entries = [];
    for (const plan of ordered) {
        const term = getTemplateTerm(plan);
        const parity = term === "HT" ? 1 : 0;
        if (slot % 2 !== parity) slot++;
        const calendarYear = Math.floor(slot / 2);
        if (calendarYear > 2100) return { error: "Planeringarna skulle hamna efter år 2100. Välj ett tidigare startår." };
        const baseName = formatPlanningName(calendarYear, term);
        let name = baseName;
        let suffix = 2;
        while (names.has(name)) name = `${baseName} (${suffix++})`;
        names.add(name);
        entries.push({ name, year: calendarYear, term, plan });
        slot++;
    }
    return { entries };
}

function populateGroupTemplatePlans() {
    const plans = getGroupTemplatePlans();
    const planSelect = document.getElementById("groupTemplatePlan");
    const yearSelect = document.getElementById("groupTemplateYear");
    planSelect.innerHTML = plans.map((plan, index) =>
        `<option value="${index}">${escapeHtml(plan.name)}</option>`).join("");
    const term = document.getElementById("groupTerm").value;
    const preferredIndex = plans.findIndex(plan => getTemplateTerm(plan) === term);
    if (plans.length) planSelect.value = String(preferredIndex >= 0 ? preferredIndex : 0);
    const years = [...new Set(plans.map(getDefaultPlanningYear).filter(Number.isFinite))].sort((a, b) => a - b);
    yearSelect.innerHTML = years.map(year => `<option value="${year}">Läsår ${year}</option>`).join("");
}

function getGroupTemplateEntries() {
    if (defaultPlanningLoadStatus === "loading") return { error: "Standardplaneringarna hämtas fortfarande." };
    if (planningKarTemplateContext !== getPlanningTemplateContext() || planningKarTemplateStatus === "loading") {
        return { error: "Kårens standardplanering hämtas fortfarande." };
    }
    if (planningKarTemplateStatus === "error") return { error: planningKarTemplateError };
    const template = getGroupTemplate();
    if (!template) return { error: `Kårens valda standardplanering "${planningKarTemplateName}" finns inte. Be en administratör välja en tillgänglig standardplanering.` };
    const plans = getGroupTemplatePlans();
    if (!plans.length) return { error: "Det finns inga standardplaneringar för den valda målgruppen." };
    const scope = document.getElementById("groupTemplateScope").value;
    const year = document.getElementById("groupYear").value.trim();
    const term = document.getElementById("groupTerm").value;
    if (scope === "single") {
        const indexValue = document.getElementById("groupTemplatePlan").value;
        const plan = /^\d+$/.test(indexValue) ? plans[Number(indexValue)] : null;
        if (!plan) return { error: "Välj en termin i standardplaneringen." };
        const name = document.getElementById("groupName").value.trim() || formatPlanningName(year, term);
        if (!name) return { error: "Ange ett namn för planeringen." };
        return { template, entries: [{ name, year, term, plan }] };
    }
    let selected = plans;
    if (scope === "year") {
        const selectedYear = document.getElementById("groupTemplateYear").value;
        if (!/^\d+$/.test(selectedYear)) return { error: "Välj ett läsår i standardplaneringen." };
        selected = plans.filter(plan => getDefaultPlanningYear(plan) === Number(selectedYear));
    } else if (scope !== "all") {
        return { error: "Välj vilka terminer som ska skapas." };
    }
    if (!selected.length) return { error: "Det finns inga terminer för det valda läsåret." };
    return { template, ...buildTemplateEntries(selected, year, term, document.getElementById("groupLevel").value) };
}

function updateGroupTemplateView() {
    const source = document.getElementById("groupSource").value;
    const scope = document.getElementById("groupTemplateScope").value;
    const isTemplate = source === "template";
    document.getElementById("groupTemplateFields").classList.toggle("hidden", !isTemplate);
    document.getElementById("groupNameField").classList.toggle("hidden", isTemplate && scope !== "single");
    document.getElementById("groupTemplatePlanField").classList.toggle("hidden", scope !== "single");
    document.getElementById("groupTemplateYearField").classList.toggle("hidden", scope !== "year");
    document.getElementById("groupCreationError").classList.add("hidden");
    if (!isTemplate) return;

    const preview = document.getElementById("groupTemplatePreview");
    const result = getGroupTemplateEntries();
    document.getElementById("groupTemplateName").textContent = result.template
        ? `Kårens standardplanering: ${result.template.name}` : "";
    if (result.error) {
        preview.textContent = result.error;
        return;
    }
    const describe = (ids, catalog, kind) => {
        if (!Array.isArray(ids) || !ids.length) return "Inga";
        return [...new Set(ids)].map(id => catalog.find(item => item.id === id)?.namn || `${kind} (${id})`).join(", ");
    };
    const warning = defaultPlanningLoadStatus === "fallback"
        ? "Standardplaneringarna kunde inte hämtas. Reservplaneringen visas.\n\n" : "";
    preview.textContent = warning + result.entries.map(entry => [
        `${entry.name} – ${entry.plan.name}`,
        `Märken: ${describe(entry.plan.badges, allMarken, "Okänt märke")}`,
        `Aktiviteter: ${describe(entry.plan.activities, allAktiviteter, "Okänd aktivitet")}`
    ].join("\n")).join("\n\n");
}

function updateNewGroupName() {
    if (groupModal.dataset.editingGroupId) return;
    const nameInput = document.getElementById("groupName");
    if (nameInput.dataset.autoName !== undefined && nameInput.value !== nameInput.dataset.autoName) return;
    const name = formatPlanningName(document.getElementById("groupYear").value, document.getElementById("groupTerm").value);
    nameInput.value = name;
    nameInput.dataset.autoName = name;
}

["input", "change"].forEach(event => document.getElementById("groupYear").addEventListener(event, updateNewGroupName));
document.getElementById("groupTerm").addEventListener("change", updateNewGroupName);
["groupYear", "groupTerm", "groupName", "groupSource", "groupTemplateScope", "groupTemplatePlan", "groupTemplateYear"].forEach(id => {
    const event = id === "groupYear" || id === "groupName" ? "input" : "change";
    document.getElementById(id).addEventListener(event, () => {
        if (!groupModal.dataset.editingGroupId) updateGroupTemplateView();
    });
});
["groupLevel"].forEach(id => {
    document.getElementById(id).addEventListener("change", () => {
        if (groupModal.dataset.editingGroupId) return;
        populateGroupTemplatePlans();
        updateGroupTemplateView();
    });
});

document.getElementById("addGroupBtn").addEventListener("click", () => {
    if (!canEditPlannings()) return;
    resetGroupModalState();
    document.getElementById("groupName").value = "";
    delete document.getElementById("groupName").dataset.autoName;
    document.getElementById("groupYear").value = new Date().getFullYear();
    document.getElementById("groupTerm").value = "HT";
    updateNewGroupName();
    document.getElementById("groupNote").value = "";
    populateGroupTemplatePlans();
    updateGroupTemplateView();
    const willBeLocal = Boolean(window.GTScoutAuth?.isOnline?.() && !window.GTScoutPlanningSync?.canWrite?.());
    document.getElementById("groupLocalNotice").classList.toggle("hidden", !willBeLocal);
    groupModal.classList.remove("hidden");
    loadKarPlanningTemplate();
    document.getElementById("groupYear").focus();
});
document.getElementById("closeGroupModal").addEventListener("click", () => {
    groupModal.classList.add("hidden");
    resetGroupModalState();
});
groupModal.addEventListener("click", e => { if (e.target === groupModal) { groupModal.classList.add("hidden"); resetGroupModalState(); } });

document.getElementById("removeGroupBtn").addEventListener("click", () => {
    const editingGroupId = groupModal.dataset.editingGroupId;
    if (!editingGroupId) return;
    removeGroup(editingGroupId);
    groupModal.classList.add("hidden");
    resetGroupModalState();
});

document.getElementById("copyGroupBtn").addEventListener("click", () => {
    const editingGroupId = groupModal.dataset.editingGroupId;
    if (!editingGroupId) return;
    copyGroup(editingGroupId);
    groupModal.classList.add("hidden");
    resetGroupModalState();
});

document.getElementById("archiveGroupBtn").addEventListener("click", () => {
    const editingGroupId = groupModal.dataset.editingGroupId;
    if (!editingGroupId) return;
    toggleGroupArchived(editingGroupId);
    groupModal.classList.add("hidden");
    resetGroupModalState();
});

const changeOwnerBtn = document.getElementById("changeOwnerBtn");
const changeOwnerSection = document.getElementById("changeOwnerSection");
const newOwnerSelect = document.getElementById("newOwnerSelect");
const cancelChangeOwnerBtn = document.getElementById("cancelChangeOwnerBtn");
const confirmChangeOwnerBtn = document.getElementById("confirmChangeOwnerBtn");

changeOwnerBtn?.addEventListener("click", async () => {
    const auth = window.GTScoutAuth;
    if (!auth?.isAdmin?.()) return;

    const editingGroupId = groupModal.dataset.editingGroupId;
    if (!editingGroupId) return;
    const group = groups.find(g => g.id === editingGroupId);
    if (!group) return;

    changeOwnerBtn.disabled = true;
    changeOwnerBtn.textContent = "Hämtar...";

    const leaders = await fetchKarLeadersAndAdmins();
    changeOwnerBtn.disabled = false;
    changeOwnerBtn.textContent = "Byt ägare...";

    if (!leaders.length) {
        alert("Inga ledare eller administratörer hittades för kåren.");
        return;
    }

    newOwnerSelect.innerHTML = leaders.map(l => {
        const displayName = l.full_name ? `${l.full_name} (${l.email})` : l.email;
        const roleLabel = l.role === "admin" ? " [Admin]" : " [Ledare]";
        const isCurrent = group.created_by === l.id;
        return `<option value="${escapeHtml(l.id)}" data-name="${escapeHtml(l.full_name || l.email)}" ${isCurrent ? "selected" : ""}>${escapeHtml(displayName + roleLabel)}</option>`;
    }).join("");

    changeOwnerSection.classList.remove("hidden");
});

cancelChangeOwnerBtn?.addEventListener("click", () => {
    changeOwnerSection.classList.add("hidden");
});

confirmChangeOwnerBtn?.addEventListener("click", () => {
    const auth = window.GTScoutAuth;
    if (!auth?.isAdmin?.()) return;

    const editingGroupId = groupModal.dataset.editingGroupId;
    if (!editingGroupId) return;
    const group = groups.find(g => g.id === editingGroupId);
    if (!group) return;

    const selectedOption = newOwnerSelect.options[newOwnerSelect.selectedIndex];
    if (!selectedOption) return;

    const newOwnerId = selectedOption.value;
    const newOwnerName = selectedOption.getAttribute("data-name") || selectedOption.textContent;

    group.created_by = newOwnerId;
    group.created_by_name = newOwnerName;
    group.updated_by_name = getPlanningUpdaterName();
    group.updated_at = new Date().toISOString();

    const ownerInfo = document.getElementById("planningOwnerInfo");
    if (ownerInfo) {
        ownerInfo.textContent = `Ägs av: ${getPlanningOwnerLabel(group)}`;
    }

    const removeButton = document.getElementById("removeGroupBtn");
    const canDelete = canDeleteGroup(group);
    removeButton.disabled = !canDelete;
    removeButton.setAttribute("aria-disabled", String(!canDelete));

    changeOwnerSection.classList.add("hidden");
    saveGroups();
    renderPlanning();
});

document.getElementById("groupVisibility").addEventListener("change", updateGroupVisibilityHint);

document.getElementById("saveGroupBtn").addEventListener("click", () => {
    const name = document.getElementById("groupName").value.trim();
    const yearValue = document.getElementById("groupYear").value.trim();
    const termValue = normalizePlanningTerm(document.getElementById("groupTerm").value);
    const noteValue = document.getElementById("groupNote").value.trim();
    const resolvedName = name || formatPlanningName(yearValue, termValue);
    const editingGroupId = groupModal.dataset.editingGroupId;
    const source = document.getElementById("groupSource").value;
    const multipleTemplates = !editingGroupId && source === "template"
        && document.getElementById("groupTemplateScope").value !== "single";
    if (!resolvedName && !multipleTemplates) {
        document.getElementById("groupName").focus();
        if (!editingGroupId) {
            const error = document.getElementById("groupCreationError");
            error.textContent = "Ange ett namn för planeringen.";
            error.classList.remove("hidden");
        }
        return;
    }
    const level = document.getElementById("groupLevel").value;

    if (editingGroupId) {
        const group = groups.find(g => g.id === editingGroupId);
        if (!group || !canEditGroup(group)) return;
        group.name = resolvedName;
        group.level = level;
        const parsedYear = Number.parseInt(yearValue, 10);
        group.year = Number.isFinite(parsedYear) ? parsedYear : "";
        group.term = termValue;
        group.note = noteValue;
        if (canChangeGroupVisibility(group)) {
            const visibilityValue = document.getElementById("groupVisibility").value;
            group.visibility = ["private", "kar_view", "kar_edit"].includes(visibilityValue) ? visibilityValue : "kar_edit";
        }
        group.updated_by_name = getPlanningUpdaterName();
        group.updated_at = new Date().toISOString();
        saveGroups();
        renderPlanning();
    } else {
        const result = source === "template"
            ? getGroupTemplateEntries()
            : { entries: [{ name: resolvedName, year: yearValue, term: termValue }] };
        if (result.error) {
            const error = document.getElementById("groupCreationError");
            error.textContent = result.error;
            error.classList.remove("hidden");
            return;
        }
        if (!addPlanningGroups(result.entries, level, noteValue, document.getElementById("groupVisibility").value, result.template?.name)) return;
    }

    groupModal.classList.add("hidden");
    resetGroupModalState();
});

document.getElementById("groupName").addEventListener("keydown", e => {
    if (e.key === "Enter") document.getElementById("saveGroupBtn").click();
});

// ── Badge picker modal ─────────────────────────────────────────────────────

const pickerModal = document.getElementById("badgePickerModal");
const pickerSearch = document.getElementById("pickerSearch");
const pickerTargetGroupFilter = document.getElementById("pickerTargetGroupFilter");
const pickerCategoryFilter = document.getElementById("pickerCategoryFilter");

document.getElementById("closeBadgePicker").addEventListener("click", () => pickerModal.classList.add("hidden"));
pickerModal.addEventListener("click", e => { if (e.target === pickerModal) pickerModal.classList.add("hidden"); });

pickerSearch.addEventListener("input", renderPickerGrid);
pickerTargetGroupFilter.addEventListener("change", renderPickerGrid);
pickerCategoryFilter.addEventListener("change", renderPickerGrid);

function openBadgePicker(groupId) {
    activeGroupId = groupId;
    const group = groups.find(g => g.id === groupId);
    if (!group || !canEditGroup(group)) return;
    document.getElementById("pickerTitle").textContent = `Välj märken – ${group.name}`;
    pickerSearch.value = "";
    pickerTargetGroupFilter.value = group.level;
    pickerCategoryFilter.value = "Alla";
    renderPickerGrid();
    pickerModal.classList.remove("hidden");
}

function populatePickerFilters() {
    const targetGroupOrder = ["Familjescouter", "Spårare", "Upptäckare", "Äventyrare", "Utmanare", "Rover"];
    const targetGroups = [...new Set(allMarken.flatMap(getTargetGroups))]
        .sort((a, b) => {
            const ia = targetGroupOrder.indexOf(a);
            const ib = targetGroupOrder.indexOf(b);
            if (ia !== -1 && ib !== -1) return ia - ib;
            if (ia !== -1) return -1;
            if (ib !== -1) return 1;
            return a.localeCompare(b, "sv");
        });
    pickerTargetGroupFilter.innerHTML = [
        '<option value="Alla">Alla målgrupper</option>',
        ...targetGroups.map(g => `<option value="${g}">${g}</option>`)
    ].join("");

    const categories = [...new Set(allMarken.map(m => m.kategori || "Övrigt"))].sort();
    pickerCategoryFilter.innerHTML = [
        '<option value="Alla">Alla kategorier</option>',
        ...categories.map(c => `<option value="${c}">${c}</option>`)
    ].join("");
}

function renderPickerGrid() {
    const pickerGrid = document.getElementById("pickerGrid");
    const group = groups.find(g => g.id === activeGroupId);
    if (!group) return;

    const searchTerm = pickerSearch.value.trim().toLowerCase();
    const targetGroupValue = pickerTargetGroupFilter.value;
    const categoryValue = pickerCategoryFilter.value;

    const filtered = allMarken.filter(marke => {
        const matchesTargetGroup = targetGroupValue === "Alla" || getTargetGroups(marke).includes(targetGroupValue);
        if (!matchesTargetGroup) return false;
        const matchesCategory = categoryValue === "Alla" || (marke.kategori || "Övrigt") === categoryValue;
        if (!matchesCategory) return false;
        if (!searchTerm) return true;
        const text = [marke.namn, marke.kategori, ...(marke.kriterier || [])].filter(Boolean).join(" ").toLowerCase();
        return text.includes(searchTerm);
    });

    if (filtered.length === 0) {
        pickerGrid.innerHTML = '<p class="no-results">Inga märken matchar.</p>';
        return;
    }

    pickerGrid.innerHTML = filtered.map(marke => {
        const selected = group.badges.includes(marke.id);
        const fromTemplate = selected && isTemplateBadge(group, marke.id);
        return `
            <button type="button"
                class="picker-badge ${selected ? "picker-badge--selected" : ""}${fromTemplate ? " picker-badge--template" : ""}"
                data-badge-id="${marke.id}"
                title="${fromTemplate ? `${marke.namn} – från standardplanering` : marke.namn}">
                ${fromTemplate ? `<span class="template-badge-marker" title="Från standardplanering">${TEMPLATE_BADGE_ICON}</span>` : ""}
                <img src="${marke.bild}" alt="${marke.namn}">
                <span>${marke.namn}</span>
                ${selected ? '<span class="picker-checkmark">✓</span>' : ""}
            </button>
        `;
    }).join("");

    pickerGrid.querySelectorAll(".picker-badge").forEach(btn => {
        btn.addEventListener("click", () => toggleBadgeInGroup(activeGroupId, btn.dataset.badgeId));
        btn.addEventListener("dblclick", e => {
            e.stopPropagation();
            const marke = allMarken.find(m => m.id === btn.dataset.badgeId);
            if (marke) showBadgeDetail(marke, activeGroupId);
        });
    });
}

// ── Badge detail popup ────────────────────────────────────────────────────

function createDetailPopup() {
    const popup = document.createElement("div");
    popup.id = "detailPopup";
    popup.className = "detail-popup hidden";
    popup.innerHTML = `
        <div class="detail-popup-content">
            <button class="close-popup" type="button">&times;</button>
            <div class="popup-body"></div>
        </div>
    `;
    popup.querySelector(".close-popup").addEventListener("click", () => popup.classList.add("hidden"));
    popup.addEventListener("click", e => { if (e.target === popup) popup.classList.add("hidden"); });
    document.body.appendChild(popup);
    return popup;
}

const detailPopup = createDetailPopup();
let activeDetailBadge = null;
let activeDetailPlanningId = null;

function createActivityDetailPopup() {
    const popup = document.createElement("div");
    popup.className = "detail-popup hidden";
    popup.style.zIndex = "1500";
    popup.innerHTML = `
        <div class="detail-popup-content activity-popup-content">
            <button class="close-popup" type="button" aria-label="Stäng">&times;</button>
            <div class="activity-popup-body"></div>
        </div>
    `;
    popup.querySelector(".close-popup").addEventListener("click", () => popup.classList.add("hidden"));
    popup.addEventListener("click", event => {
        if (event.target === popup) popup.classList.add("hidden");
    });
    document.body.appendChild(popup);
    return popup;
}

const activityDetailPopup = createActivityDetailPopup();

function showActivityDetail(activity) {
    const linkedBadges = allMarken
        .filter(marke => getBadgeActivityIds(marke).includes(activity.id));
    const linkedBadgeNames = linkedBadges.map(marke => marke.namn).join(", ");
    const material = Array.isArray(activity.material) ? activity.material : [];
    activityDetailPopup.querySelector(".activity-popup-body").innerHTML = `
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
        ${canEditActivity(activity) || (window.GTScoutActivities?.canWrite?.() && !getActivityOwnershipMeta(activity).className.includes("mine")) ? `
            <div class="activity-popup-actions">
                ${canEditActivity(activity) ? `<button class="btn-secondary edit-standalone-activity" type="button">Redigera</button>
                ${canDeleteActivity(activity) ? '<button class="btn-danger delete-standalone-activity" type="button">Radera</button>' : ""}` : `<button class="btn-secondary copy-standalone-activity" type="button">Kopiera till min kår</button>`}
            </div>
        ` : ""}
    `;
    const editButton = activityDetailPopup.querySelector(".edit-standalone-activity");
    if (editButton) {
        editButton.addEventListener("click", () => {
            activityDetailPopup.classList.add("hidden");
            openStandaloneActivityEditor(activity);
        });
    }
    const copyButton = activityDetailPopup.querySelector(".copy-standalone-activity");
    if (copyButton) {
        copyButton.addEventListener("click", () => {
            activityDetailPopup.classList.add("hidden");
            openStandaloneActivityCopy(activity);
        });
    }
    const deleteButton = activityDetailPopup.querySelector(".delete-standalone-activity");
    if (deleteButton) deleteButton.addEventListener("click", () => deleteStandaloneActivity(activity));
    activityDetailPopup.classList.remove("hidden");
}

function showBadgeDetail(marke, planningId = null) {
    activeDetailBadge = marke;
    activeDetailPlanningId = planningId;
    const body = detailPopup.querySelector(".popup-body");
    const isCustomBadge = Boolean(marke.isCustom);
    const canAdministerBadge = Boolean(window.GTScoutBadges?.canEditBadge?.(marke));
    const disabledAdminAction = canAdministerBadge
        ? ""
        : ' disabled aria-disabled="true" title="Endast kårens administratör kan ändra kårmärket"';
    const iconMap = {
        "Familjescouter": "./images/icons/familjescout.png",
        "Sp\u00e5rare": "./images/icons/sparare.png",
        "Uppt\u00e4ckare": "./images/icons/upptackare.png",
        "\u00c4ventyrare": "./images/icons/aventyrare.png",
        "Utmanare": "./images/icons/utmanare.png",
        "Rover": "./images/icons/rover.png"
    };
    const targetGroups = formatTargetGroups(marke);
    const categoryIcons = getTargetGroups(marke)
        .map(targetGroup => ({ targetGroup, iconPath: iconMap[targetGroup] || "" }))
        .filter(item => item.iconPath);
    const criteriaList = marke.kriterier ? marke.kriterier.map(k => `<li>${k}</li>`).join("") : "";
    const badgeNote = getBadgeNote(marke.id);
    const badgePlannings = groups.filter(group =>
        Array.isArray(group.badges) && group.badges.includes(marke.id)
    );
    const planning = planningId ? groups.find(group => group.id === planningId) : null;
    const canEditPlanning = Boolean(planning && canEditGroup(planning));
    const allBadgeActivities = getBadgeActivityIds(marke)
        .map(activityId => allAktiviteter.find(activity => activity.id === activityId))
        .filter(Boolean);
    const activities = allBadgeActivities.filter(activity => isActivityVisibleForKarFilter(activity, planningBadgeActivityKarFilter));
    const selectedActivities = new Set(planning && Array.isArray(planning.activities) ? planning.activities : []);
    const activitySection = `
            <div class="detail-activities">
                <strong>Aktivitetsförslag:</strong>
                ${planning ? `<p>Välj aktiviteter för ${planning.name}.</p>` : ""}
                ${allBadgeActivities.length > 0 ? '<select class="badge-activity-kar-filter" aria-label="Filtrera aktiviteter efter kår"></select>' : ""}
                <div class="activity-list">
                    ${activities.length > 0 ? activities.map(activity => `
                        <label class="activity-item">
                            ${canEditPlanning ? `<input type="checkbox" class="planning-activity-selection" value="${activity.id}" ${selectedActivities.has(activity.id) ? "checked" : ""}>` : ""}
                            <span class="activity-item-name">${renderActivityOwnershipBadge(activity)}<strong>${activity.namn}</strong>${formatActivityTime(activity) ? `<small>${formatActivityTime(activity)}</small>` : ""}</span>
                            <button class="activity-info-button" type="button" data-activity-id="${activity.id}" aria-label="Visa detaljer för ${activity.namn}">i</button>
                        </label>
                    `).join("") : `<p>${allBadgeActivities.length > 0 ? "Inga aktiviteter matchar filtret." : "Inga aktiviteter tillagda."}</p>`}
                </div>
                ${canEditPlanning ? '<button id="addExistingActivityBtn" class="btn-secondary" type="button">Aktivitet</button>' : ""}
                ${canEditPlanning ? '<button id="saveBadgeActivitiesBtn" class="btn-primary" type="button">Uppdatera planering</button>' : ""}
            </div>
        `;
    body.innerHTML = `
        ${isCustomBadge ? '<span class="activity-owner-badge activity-owner-badge--mine badge-popup-owner-badge">Min kår</span>' : ""}
        <div class="detail-popup-top">
            <div class="detail-popup-main">
                <div class="detail-popup-header">
                    <h2>${marke.namn}</h2>
                </div>
                <div class="detail-image-row">
                    <img src="${marke.bild}" alt="${marke.namn}" class="detail-image">
                </div>
            </div>
            ${categoryIcons.length > 0 ? `
                <div class="detail-category-icons" aria-label="Målgrupper: ${targetGroups}">
                    ${categoryIcons.map(({ targetGroup, iconPath }) => `<img src="${iconPath}" alt="${targetGroup}" class="detail-category-icon">`).join("")}
                </div>
            ` : ""}
        </div>
        <div class="detail-text">
            <div class="detail-category-row">
                <p><strong>Kategori:</strong> ${marke.kategori}</p>
            </div>
            ${marke.inledning ? `<p class="detail-introduction">${marke.inledning}</p>` : ""}
            ${criteriaList ? `<div class="detail-criteria"><strong>Kriterier:</strong><ul>${criteriaList}</ul></div>` : ""}
            ${activitySection}
            <p><strong>M\u00e5lgrupp:</strong> ${targetGroups}</p>
            <p><strong>Program:</strong> ${(Array.isArray(marke.program) ? marke.program : [marke.program || "B\u00e5da"]).join(", ")}</p>
            ${badgePlannings.length > 0 ? `
                <div class="detail-planning-status detail-planning-status--active">
                    <strong>Finns i planering:</strong>
                    <div class="detail-planning-list"></div>
                </div>
            ` : ""}
            ${badgeNote ? `
                <div class="detail-note">
                    <strong>Info:</strong>
                    ${window.GTScoutNotes?.isLocalOnly?.(marke.id) ? '<span class="badge-note-local-badge" title="Sparas bara i den här webbläsaren – inte i kårens databas">Lokal</span>' : ""}
                    <p class="detail-note-display"></p>
                </div>
            ` : ""}
            ${isCustomBadge ? `<div class="detail-planning-actions"><div class="detail-admin-actions"><button id="editCustomBadgeBtn" class="btn-secondary" type="button"${disabledAdminAction}>Redigera märke</button><button id="deleteCustomBadgeBtn" class="btn-danger" type="button"${disabledAdminAction}>Ta bort märke</button></div></div>` : ""}
        </div>
    `;
    if (badgePlannings.length > 0) {
        const planningList = body.querySelector(".detail-planning-list");
        badgePlannings.forEach(group => {
            const item = document.createElement("span");
            item.className = "detail-planning-item";
            const iconPath = iconMap[group.level] || "";
            item.innerHTML = iconPath ? `<img src="${iconPath}" alt="${group.level}">` : "";
            const name = document.createElement("span");
            name.textContent = group.name;
            item.appendChild(name);
            planningList.appendChild(item);
        });
    }
    if (badgeNote) body.querySelector(".detail-note-display").innerHTML = renderLinkedText(badgeNote);
    const badgeActivityKarFilterSelect = body.querySelector(".badge-activity-kar-filter");
    if (badgeActivityKarFilterSelect) {
        populateActivityKarFilter(badgeActivityKarFilterSelect);
        badgeActivityKarFilterSelect.value = planningBadgeActivityKarFilter;
        badgeActivityKarFilterSelect.addEventListener("change", () => {
            planningBadgeActivityKarFilter = badgeActivityKarFilterSelect.value;
            showBadgeDetail(marke, planningId);
        });
    }
    body.querySelectorAll(".activity-info-button").forEach(button => {
        button.addEventListener("click", () => {
            const activity = allAktiviteter.find(item => item.id === button.dataset.activityId);
            if (activity) showActivityDetail(activity);
        });
    });
    const saveActivitiesButton = body.querySelector("#saveBadgeActivitiesBtn");
    const addExistingActivityButton = body.querySelector("#addExistingActivityBtn");
    body.querySelector("#editCustomBadgeBtn")?.addEventListener("click", () => {
        detailPopup.classList.add("hidden");
        window.GTScoutBadges.openEditDialog(marke);
    });
    body.querySelector("#deleteCustomBadgeBtn")?.addEventListener("click", async () => {
        if (!confirm(`Ta bort märket "${marke.namn}"? Märket tas bort från biblioteket men behålls i befintliga planeringar.`)) return;
        try {
            await window.GTScoutBadges.deleteBadge(marke);
            detailPopup.classList.add("hidden");
        } catch (error) {
            alert(error.message || "Märket kunde inte tas bort.");
        }
    });
    if (addExistingActivityButton) {
        addExistingActivityButton.addEventListener("click", () => {
            detailPopup.classList.add("hidden");
            openBadgeActivityLibraryPicker(marke, planning);
        });
    }
    if (saveActivitiesButton) {
        saveActivitiesButton.addEventListener("click", () => {
            const currentBadgeActivityIds = new Set(activities.map(activity => activity.id));
            const selectedForBadge = [...body.querySelectorAll(".planning-activity-selection:checked")]
                .map(input => input.value);
            const existingActivities = Array.isArray(planning.activities) ? planning.activities : [];
            planning.activities = [
                ...existingActivities.filter(activityId => !currentBadgeActivityIds.has(activityId)),
                ...selectedForBadge
            ];
            planning.activities = [...new Set(planning.activities)];
            saveGroups();
            renderPlanning();
            showBadgeDetail(marke, planning.id);
        });
    }
    detailPopup.classList.remove("hidden");
}

// ── Init ───────────────────────────────────────────────────────────────────

createStandaloneActivityPopup();
createActivityPicker();
createEditActivitiesMenuAction();
bindPlanningArrangementPicker();
loadDefaultPlannings();
const badgeCatalogLoaded = loadMarken();
window.GTScoutAuth?.onChange(() => {
    renderPlanning();
    if (!groupModal.classList.contains("hidden") && !groupModal.dataset.editingGroupId) loadKarPlanningTemplate();
});

window.GTScoutArrangements?.init({
    onChange: () => {
        allArrangemang = window.GTScoutArrangements.getAll();
        const syncState = window.GTScoutArrangements.getSyncState();
        arrangementsLoading = syncState.loading;
        arrangementsLoadError = syncState.error;
        renderPlanning();
    }
});

window.GTScoutActivities?.init({
    onChange: () => {
        allAktiviteter = window.GTScoutActivities.getAllActivities();
        renderPlanning();
        populatePickerFilters();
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
        renderPlanning();
        populatePickerFilters();
    }
});

window.GTScoutPlanningSync?.init({
    getGroups: () => groups,
    applyGroups: remoteGroups => {
        groups = normalizeGroupList(remoteGroups);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(groups));
        renderPlanning();
    }
});

window.GTScoutNotes?.init({
    getBadges: async () => {
        await badgeCatalogLoaded;
        return allMarken;
    },
    onChange: () => {
        renderPlanning();
        if (activeDetailBadge && !detailPopup.classList.contains("hidden")) {
            const selections = new Map([...detailPopup.querySelectorAll(".planning-activity-selection")]
                .map(input => [input.value, input.checked]));
            showBadgeDetail(activeDetailBadge, activeDetailPlanningId);
            detailPopup.querySelectorAll(".planning-activity-selection").forEach(input => {
                if (selections.has(input.value)) input.checked = selections.get(input.value);
            });
        }
    }
});
