const arrangementsGrid = document.getElementById("arrangementsGrid");
const arrangementsEmpty = document.getElementById("arrangementsEmpty");
const arrangementModal = document.getElementById("arrangementModal");
const arrangementForm = document.getElementById("arrangementForm");
const agendaEntryModal = document.getElementById("agendaEntryModal");
const agendaEntryForm = document.getElementById("agendaEntryForm");
const agendaEntryDialogFields = document.getElementById("agendaEntryDialogFields");
const agendaEntryDetailModal = document.getElementById("agendaEntryDetailModal");
const responsibilityModal = document.getElementById("responsibilityModal");
const responsibilityForm = document.getElementById("responsibilityForm");
const arrangementNotesModal = document.getElementById("arrangementNotesModal");
const arrangementNotesForm = document.getElementById("arrangementNotesForm");
const arrangementCoordinatesModal = document.getElementById("arrangementCoordinatesModal");
const arrangementCoordinatesForm = document.getElementById("arrangementCoordinatesForm");
const attendanceImportModal = document.getElementById("attendanceImportModal");
const attendanceImportForm = document.getElementById("attendanceImportForm");
const agendaAttendeeModal = document.getElementById("agendaAttendeeModal");
const shareArrangementModal = document.getElementById("shareArrangementModal");
const arrangementActionToast = document.getElementById("arrangementActionToast");
const arrangementConfirmModal = document.getElementById("arrangementConfirmModal");
const arrangementConfirmTitle = document.getElementById("arrangementConfirmTitle");
const arrangementConfirmMessage = document.getElementById("arrangementConfirmMessage");
const cancelArrangementConfirmBtn = document.getElementById("cancelArrangementConfirmBtn");
const confirmArrangementBtn = document.getElementById("confirmArrangementBtn");
const alternateArrangementConfirmBtn = document.getElementById("alternateArrangementConfirmBtn");
const scheduleGesturePreview = document.createElement("div");
scheduleGesturePreview.className = "schedule-gesture-preview hidden";
scheduleGesturePreview.setAttribute("aria-hidden", "true");
document.body.append(scheduleGesturePreview);
const arrangementResponsibilitiesList = document.getElementById("arrangementResponsibilitiesList");
const arrangementResponsibilitiesEmpty = document.getElementById("arrangementResponsibilitiesEmpty");
const roleLibraryStorageKey = "gtscout_arrangemang_roles";
const arrangementAgendaList = document.getElementById("arrangementAgendaList");
const arrangementAgendaEmpty = document.getElementById("arrangementAgendaEmpty");
const arrangementSyncStatus = document.getElementById("arrangementSyncStatus");
const isSharedArrangementView = new URLSearchParams(window.location.search).has("share");

let arrangements = [];
let arrangementMaterialTemplates = [];
let arrangementTrailers = [];
let arrangementTrailerLoaded = false;
let arrangementTrailerStatus = "";
let arrangementTrailerIdentity = "";
let arrangementTrailerRevision = 0;
let recipes = [];
let activities = [];
let campfireSongs = [];
let campfireCatalogState = "loading";
let campfirePlans = [];
let campfirePlansState = { loading: true, error: false };
let draftAgenda = [];
let activeAgendaArrangementId = "";
let activeAgendaEntryId = "";
let activeAgendaEntryIsCopy = false;
let activeAgendaEntryIsNew = false;
let agendaEntrySaveInFlight = false;
let agendaAttendanceSaveHold = null;
let agendaEntryDialogTrigger = null;
let agendaEntryDetailTrigger = null;
let agendaEntryDetailItem = null;
let agendaEntryDetailEntry = null;
let experienceDialogTrigger = null;
let activeResponsibilityArrangementId = "";
let activeResponsibilityId = "";
let responsibilityDialogTrigger = null;
let activeNotesArrangementId = "";
let notesDialogTrigger = null;
let coordinatesDialogTrigger = null;
let activeParticipantsArrangementId = "";
let participantsDialogTrigger = null;
let mealRecipeDialogTrigger = null;
const mealRecipeInertState = new Map();
let draftParticipants = { departments: {}, officials: null };
let draftParticipantDays = {};
let arrangementToastTimer = null;
let arrangementConfirmationResolve = null;
let arrangementConfirmationTrigger = null;
let attendanceSearchTimer = null;
let attendanceSearchRevision = 0;
let attendanceImportContext = null;
let attendanceImportSaving = false;
let attendanceSaveInFlight = false;
let attendanceSavingRowKey = null;
const attendanceDrafts = new Map();
const attendanceImportInertState = new Map();
const agendaAttendeeInertState = new Map();
let agendaAttendeeContext = null;
let activeScheduleGesture = null;
let suppressScheduleClickUntil = 0;
const arrangementDayExpansion = new Map();
const arrangementSchemaExpansion = new Set();
const arrangementScheduleOverview = new Set();
const collapsedArrangementNotes = new Set();
const collapsedArrangementMeals = new Set();
const collapsedArrangementChecklist = new Set();
const collapsedArrangementEquipment = new Set();
const expandedArrangementIds = new Set();
const expandedParticipantOverviewIds = new Set();
const expandedAttendanceIds = new Set();
const expandedAttendanceRowIds = new Set();
const collapsedArrangementYears = new Set();
const arrangementDetailEditModes = new Set();
const collapseAllArrangementButtons = document.querySelectorAll('[data-collapse-all="arrangements"]');
let draftResponsibilities = [];
let draftEquipment = { items: [], tents_by_department: {} };
const departments = ["Familjescouter", "Spårare", "Upptäckare", "Äventyrare", "Utmanare", "Rover", "Ledare"];
const tentTypes = ["3-manna", "4-manna", "Y-Tält", "Militärtält", "Hängmatta"];
const scheduleSnapMinutes = 15;
const scheduleMaxMinutes = 23 * 60 + 45;
let defaultRoleDefinitions = [];
const defaultRoleDefinitionsLoaded = fetch("data/arrangemang-roller.json")
    .then(response => {
        if (!response.ok) throw new Error("Rollistan kunde inte hämtas.");
        return response.json();
    })
    .then(roles => {
        defaultRoleDefinitions = Array.isArray(roles)
            ? roles.map(role => ({ name: String(role?.name || "").trim(), description: String(role?.description || "").trim() })).filter(role => role.name)
            : [];
        return defaultRoleDefinitions;
    })
    .catch(error => {
        console.error("Kunde inte läsa standardroller för arrangemang", error);
        return defaultRoleDefinitions;
    });

function updateCollapseAllArrangementButtons() {
    const groups = [...arrangementsGrid.querySelectorAll("details.arrangement-year-group")];
    const allCollapsed = groups.length > 0 && groups.every(group => !group.open);
    collapseAllArrangementButtons.forEach(button => {
        const isMobileButton = button.classList.contains("section-collapse-toggle");
        button.textContent = isMobileButton
            ? (allCollapsed ? "Visa" : "Fäll ihop")
            : (allCollapsed ? "Visa alla år" : "Fäll ihop alla år");
        button.setAttribute("aria-expanded", String(!allCollapsed));
        button.disabled = groups.length === 0;
    });
}

function collapseOpenArrangementsInYear(yearGroup) {
    const openCards = [...yearGroup.querySelectorAll("details.arrangement-card[open]")];
    openCards.forEach(card => {
        const arrangementId = card.dataset.arrangementId;
        arrangementDetailEditModes.delete(arrangementId);
        collapsedArrangementNotes.add(arrangementId);
        collapsedArrangementMeals.add(arrangementId);
        collapsedArrangementChecklist.add(arrangementId);
        collapsedArrangementEquipment.add(arrangementId);
        arrangementSchemaExpansion.delete(arrangementId);
        arrangementDayExpansion.delete(arrangementId);
    });
    return openCards.length > 0;
}

function toggleAllArrangementYears() {
    const groups = [...arrangementsGrid.querySelectorAll("details.arrangement-year-group")];
    const collapse = groups.some(group => group.open);
    let hasOpenArrangements = false;
    groups.forEach(group => {
        group.open = !collapse;
        if (collapse) {
            collapsedArrangementYears.add(group.dataset.arrangementYear);
            hasOpenArrangements = collapseOpenArrangementsInYear(group) || hasOpenArrangements;
        } else {
            collapsedArrangementYears.delete(group.dataset.arrangementYear);
        }
    });
    if (hasOpenArrangements) {
        renderArrangements();
        return;
    }
    updateCollapseAllArrangementButtons();
}
const statusLabels = { planned: "Planerat", completed: "Genomfört", cancelled: "Inställt" };

function escapeArrangementHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
}

function agendaHasTargets(entry, activeDepartments) {
    return entry.shared === false
        ? entry.departments.length > 0
        : activeDepartments.some(department => !(entry.excluded_departments || []).includes(department));
}

function formatArrangementDate(value, includeWeekday = true) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return "";
    return new Intl.DateTimeFormat("sv-SE", includeWeekday
        ? { weekday: "long", day: "numeric", month: "long", year: "numeric" }
        : { day: "numeric", month: "short", year: "numeric" }
    ).format(new Date(`${value}T12:00:00`));
}

function formatDateSpan(item) {
    const start = formatArrangementDate(item.start_date, false);
    const end = formatArrangementDate(item.end_date, false);
    return start === end ? start : `${start}–${end}`;
}

function getArrangementSunInfo(date, item) {
    const sun = window.GTScoutSunTimes;
    if (!sun || !date) return null;
    const location = sun.resolveLocation(item?.latitude, item?.longitude);
    const times = sun.calculate(date, location.lat, location.lon);
    return times ? { ...times, source: location.source } : null;
}

function formatSunInfoHtml(info) {
    const sun = window.GTScoutSunTimes;
    return `${sun.SUNRISE_ICON_SVG}${escapeArrangementHtml(info.sunrise)} ${sun.SUNSET_ICON_SVG}${escapeArrangementHtml(info.sunset)}`;
}

function renderSunTimesHtml(date, item) {
    const info = getArrangementSunInfo(date, item);
    if (!info) return "";
    return `<span class="arrangement-sun-times" title="Soluppgång och solnedgång">${formatSunInfoHtml(info)}</span>`;
}

function renderArrangementCardSun(item) {
    const first = getArrangementSunInfo(item.start_date, item);
    if (!first) return "";
    const last = item.end_date && item.end_date !== item.start_date ? getArrangementSunInfo(item.end_date, item) : null;
    const title = last
        ? "Soluppgång och solnedgång första och sista dagen"
        : "Soluppgång och solnedgång";
    return `<span class="arrangement-card-sun" title="${title}"> · ${formatSunInfoHtml(first)}${last ? `<span class="arrangement-card-sun-separator" aria-hidden="true">→</span>${formatSunInfoHtml(last)}` : ""}</span>`;
}

function parseScheduleTime(value) {
    if (!/^\d{2}:\d{2}$/.test(value || "")) return null;
    const [hours, minutes] = value.split(":").map(Number);
    return hours * 60 + minutes;
}

function formatScheduleTime(minutes) {
    const safeMinutes = Math.max(0, Math.min(scheduleMaxMinutes, minutes));
    return `${String(Math.floor(safeMinutes / 60)).padStart(2, "0")}:${String(safeMinutes % 60).padStart(2, "0")}`;
}

function formatScheduleDuration(minutes) {
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;
    const parts = [];
    if (hours) parts.push(`${hours} ${hours === 1 ? "timme" : "timmar"}`);
    if (remainingMinutes) parts.push(`${remainingMinutes} ${remainingMinutes === 1 ? "minut" : "minuter"}`);
    return parts.join(" ") || "0 minuter";
}

function showScheduleGesturePreview(event, label) {
    scheduleGesturePreview.textContent = label;
    scheduleGesturePreview.classList.remove("hidden");
    const left = Math.max(8, Math.min(event.clientX + 12, window.innerWidth - scheduleGesturePreview.offsetWidth - 8));
    const top = Math.max(8, event.clientY - scheduleGesturePreview.offsetHeight - 10);
    scheduleGesturePreview.style.left = `${left}px`;
    scheduleGesturePreview.style.top = `${top}px`;
}

function hideScheduleGesturePreview() {
    scheduleGesturePreview.classList.add("hidden");
}

function showArrangementToast(message, type = "success") {
    clearTimeout(arrangementToastTimer);
    arrangementActionToast.textContent = message;
    arrangementActionToast.classList.remove("hidden", "arrangement-action-toast--info", "arrangement-action-toast--error");
    if (type !== "success") arrangementActionToast.classList.add(`arrangement-action-toast--${type}`);
    arrangementToastTimer = setTimeout(() => arrangementActionToast.classList.add("hidden"), 5000);
}

function closeArrangementConfirmation(confirmed) {
    if (!arrangementConfirmationResolve) return;
    const resolve = arrangementConfirmationResolve;
    const trigger = arrangementConfirmationTrigger;
    arrangementConfirmationResolve = null;
    arrangementConfirmationTrigger = null;
    document.removeEventListener("keydown", handleArrangementConfirmationKeydown, true);
    arrangementConfirmModal.classList.add("hidden");
    if (trigger?.isConnected) trigger.focus();
    resolve(confirmed);
}

function handleArrangementConfirmationKeydown(event) {
    if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        closeArrangementConfirmation(false);
    } else if (event.key === "Tab") {
        const focusable = [cancelArrangementConfirmBtn, ...(alternateArrangementConfirmBtn.hidden ? [] : [alternateArrangementConfirmBtn]), confirmArrangementBtn];
        const index = focusable.indexOf(document.activeElement);
        if (event.shiftKey && index <= 0) {
            event.preventDefault();
            focusable.at(-1).focus();
        } else if (!event.shiftKey && (index === -1 || index === focusable.length - 1)) {
            event.preventDefault();
            focusable[0].focus();
        }
    }
}

function askForArrangementConfirmation({ title, message, confirmLabel, trigger, destructive = false, alternateLabel = "", cancelLabel = "Avbryt" }) {
    arrangementConfirmTitle.textContent = title;
    arrangementConfirmMessage.style.whiteSpace = "pre-line";
    arrangementConfirmMessage.textContent = message;
    confirmArrangementBtn.textContent = confirmLabel;
    cancelArrangementConfirmBtn.textContent = cancelLabel;
    alternateArrangementConfirmBtn.textContent = alternateLabel;
    alternateArrangementConfirmBtn.hidden = !alternateLabel;
    confirmArrangementBtn.classList.toggle("btn-primary", !destructive);
    confirmArrangementBtn.classList.toggle("btn-danger", destructive);
    arrangementConfirmationTrigger = trigger;
    arrangementConfirmModal.classList.remove("hidden");
    document.addEventListener("keydown", handleArrangementConfirmationKeydown, true);
    confirmArrangementBtn.focus();
    return new Promise(resolve => {
        arrangementConfirmationResolve = resolve;
    });
}

function askToArchiveArrangement(item, trigger) {
    return askForArrangementConfirmation({
        title: `Arkivera "${item.title}"?`,
        message: "Namngivna deltagare, anmälningsstatus, kommentarer och matallergier raderas, och delningslänken stängs.\n\nÖvrig planering, inklusive anteckningar, checklistor och ansvariga, behålls för framtida bruk.\n\nKontrollera att anteckningarna inte innehåller personuppgifter. Åtgärden kan inte ångras.",
        confirmLabel: "Ja, arkivera",
        trigger
    });
}

function askToDeleteArchivedArrangement(item, trigger) {
    return askForArrangementConfirmation({
        title: `Radera "${item.title}" permanent?`,
        message: "Arrangemanget och all kvarvarande planering tas bort permanent. Det går inte att ångra.",
        confirmLabel: "Radera permanent",
        trigger,
        destructive: true
    });
}

cancelArrangementConfirmBtn.addEventListener("click", () => closeArrangementConfirmation(false));
confirmArrangementBtn.addEventListener("click", () => closeArrangementConfirmation(true));
alternateArrangementConfirmBtn.addEventListener("click", () => closeArrangementConfirmation("alternate"));
arrangementConfirmModal.addEventListener("click", event => {
    if (event.target === arrangementConfirmModal) closeArrangementConfirmation(false);
});

function isArrangementEditable(item) {
    return !item.archived_at && !isSharedArrangementView && Boolean(window.GTScoutArrangements?.canWrite() || item.local_only);
}

function canCopyArrangement(item) {
    return isArrangementEditable(item)
        || Boolean(item.archived_at && !isSharedArrangementView && window.GTScoutArrangements?.canWrite?.());
}

function isArrangementDetailEditable(item) {
    return isArrangementEditable(item) && arrangementDetailEditModes.has(item.id);
}

async function shareArrangement(item) {
    if (!item || item.local_only || !window.GTScoutArrangements?.canWrite?.()) return;
    const token = item.share_token || crypto.randomUUID();
    const result = await window.GTScoutArrangements.save({ ...item, share_token: token });
    if (result.localOnly) {
        showArrangementToast("Delningen kunde inte sparas i databasen.", "error");
        return;
    }
    const shareUrl = new URL("arrangemang.html", window.location.href);
    shareUrl.searchParams.set("share", token);
    const urlInput = document.getElementById("shareArrangementUrl");
    const status = document.getElementById("shareArrangementStatus");
    urlInput.value = shareUrl.href;
    status.textContent = "";
    shareArrangementModal.classList.remove("hidden");
    urlInput.select();
    try {
        await navigator.clipboard.writeText(shareUrl.href);
        status.textContent = "Länken har kopierats. Du kan också markera den och kopiera manuellt.";
    } catch {
        status.textContent = "Markera länken och kopiera den manuellt.";
    }
}

function renderArrangementChecklist(checklist, arrangementId, editable) {
    const visibleTasks = editable ? checklist : checklist.filter(task => !task.done);
    if (!editable && !visibleTasks.length) return "";
    const isOpen = !collapsedArrangementChecklist.has(arrangementId);
    const rows = visibleTasks.length
        ? `<ul class="arrangement-checklist-list">${visibleTasks.map(task => `<li class="arrangement-checklist-item${task.done ? " arrangement-checklist-item--done" : ""}"><label><input type="checkbox" data-checklist-arrangement="${escapeArrangementHtml(arrangementId)}" data-checklist-task="${escapeArrangementHtml(task.id)}"${task.done ? " checked" : ""}${editable ? "" : " disabled"} aria-label="${task.done ? "Avklarad" : "Kvar att göra"}"><span>${escapeArrangementHtml(task.text)}</span></label>${editable ? `<button class="arrangement-checklist-remove" type="button" data-remove-checklist-task="${escapeArrangementHtml(task.id)}" data-arrangement-id="${escapeArrangementHtml(arrangementId)}" aria-label="Ta bort uppgiften ${escapeArrangementHtml(task.text)}" title="Ta bort uppgift">&times;</button>` : ""}</li>`).join("")}</ul>`
        : '<p class="arrangement-checklist-empty">Inga uppgifter tillagda.</p>';
    const addControl = editable
        ? `<form class="arrangement-checklist-add" data-add-checklist-form="${escapeArrangementHtml(arrangementId)}"><input type="text" maxlength="160" placeholder="Ny uppgift" data-checklist-new-task="${escapeArrangementHtml(arrangementId)}" aria-label="Ny uppgift"><button class="btn-secondary" type="submit">Lägg till</button></form>`
        : "";
    return `<details class="arrangement-checklist-overview" data-arrangement-id="${escapeArrangementHtml(arrangementId)}"${isOpen ? " open" : ""}><summary class="arrangement-section-summary"><strong>Att göra</strong><span>${visibleTasks.length}</span></summary><div class="arrangement-checklist-content">${rows}${addControl}</div></details>`;
}

function getAgendaTargetDepartments(entry, activeDepartments) {
    return entry.shared !== false
        ? activeDepartments.filter(department => !(entry.excluded_departments || []).includes(department))
        : activeDepartments.filter(department => (entry.departments || []).includes(department));
}

function getEquipmentActivityMaterials(item) {
    return item.agenda.flatMap(entry => {
        if (entry.kind !== "activity" || entry.source_type !== "activity") return [];
        const activity = activities.find(candidate => String(candidate.id) === String(entry.source_id));
        if (!Array.isArray(activity?.material)) return [];
        const targetDepartments = getAgendaTargetDepartments(entry, item.departments);
        return activity.material.map((name, materialIndex) => ({
            name: String(name || "").trim(),
            activityName: activity.namn || entry.title,
            agendaId: entry.id,
            materialIndex,
            agendaName: entry.title,
            targetDepartments
        })).filter(material => material.name);
    });
}

function renderArrangementEquipment(item, editable) {
    const equipment = item.equipment || { items: [], tents_by_department: {} };
    const materials = equipment.items || [];
    const programMaterials = (item.agenda || []).flatMap(entry => (entry.materials || []).map(name => ({
        name,
        agendaName: entry.title,
        targetDepartments: getAgendaTargetDepartments(entry, item.departments)
    })));
    const excludedActivityMaterials = equipment.excluded_activity_materials || [];
    const activityMaterials = getEquipmentActivityMaterials(item).filter(material =>
        !excludedActivityMaterials.some(excluded => excluded.agenda_id === material.agendaId && excluded.index === material.materialIndex)
    );
    const tents = equipment.tents_by_department || {};
    const getTentCount = (department, type) => Number(tents[department]?.[type] || 0);
    const getDepartmentTentTotal = department => tentTypes.reduce((total, type) => total + getTentCount(department, type), 0);
    const hasTents = Object.keys(tents).some(department => getDepartmentTentTotal(department) > 0);
    if (!editable && !materials.length && !programMaterials.length && !activityMaterials.length && !hasTents) return "";
    const renderRemoveButton = (attributes, label) => editable
        ? `<button type="button" class="arrangement-equipment-remove" ${attributes} aria-label="Ta bort ${escapeArrangementHtml(label)}" title="Ta bort material">&times;</button>`
        : "";
    const compareMaterialNames = (left, right) => left.name.localeCompare(right.name, "sv");
    const renderTrailerAssignments = entry => {
        const trailers = typeof arrangementTrailers === "undefined" ? [] : arrangementTrailers;
        const registryLoaded = typeof arrangementTrailerLoaded !== "undefined" && arrangementTrailerLoaded;
        const allocations = getArrangementTrailerAllocations(entry);
        if (!editable) return allocations.filter(allocation => allocation.trailer_id).map(allocation => {
            const selected = trailers.find(trailer => trailer.id === allocation.trailer_id);
            const quantity = Number.isSafeInteger(allocation.quantity) ? `${allocation.quantity} × ` : "";
            return `<small>Släp: ${quantity}${escapeArrangementHtml(selected?.name || (registryLoaded ? "Saknas i registret" : "Registret ej tillgängligt"))}</small>`;
        }).join("");
        const quantityKnown = Number.isSafeInteger(entry.quantity) && entry.quantity > 0;
        const allocatedQuantity = quantityKnown
            ? allocations.reduce((total, allocation) => total + (Number.isSafeInteger(allocation.quantity) && allocation.quantity > 0 ? allocation.quantity : 0), 0)
            : 0;
        const allocationRows = allocations.map((allocation, index) => {
            const selected = allocation.trailer_id || "";
            const selectedTrailer = trailers.find(trailer => trailer.id === selected);
            const orphan = selected && !selectedTrailer
                ? `<option value="${escapeArrangementHtml(selected)}" selected>${registryLoaded ? "Släp saknas i registret" : "Släpregister ej tillgängligt"}</option>` : "";
            const quantityControl = quantityKnown
                ? `<label class="arrangement-equipment-allocation-quantity"><span>Antal</span><input type="number" min="1" max="${entry.quantity}" step="1" inputmode="numeric" value="${allocation.quantity ?? entry.quantity}" data-equipment-allocation-quantity="${escapeArrangementHtml(entry.id)}" data-allocation-index="${index}" data-arrangement-id="${escapeArrangementHtml(item.id)}" aria-label="Antal ${escapeArrangementHtml(entry.name)} på fördelning ${index + 1}"></label>`
                : "";
            return `<div class="arrangement-equipment-allocation"><label class="arrangement-equipment-trailer"><span>Släp</span><select data-equipment-allocation-trailer="${escapeArrangementHtml(entry.id)}" data-allocation-index="${index}" data-arrangement-id="${escapeArrangementHtml(item.id)}" aria-label="Fördela ${escapeArrangementHtml(entry.name)} på släp"><option value=""${selected ? "" : " selected"}>Ej fördelat</option>${orphan}${trailers.map(trailer => `<option value="${escapeArrangementHtml(trailer.id)}"${selected === trailer.id ? " selected" : ""}>${escapeArrangementHtml(trailer.name)}</option>`).join("")}</select></label>${quantityControl}<button class="arrangement-equipment-remove" type="button" data-remove-equipment-allocation="${escapeArrangementHtml(entry.id)}" data-allocation-index="${index}" data-arrangement-id="${escapeArrangementHtml(item.id)}" aria-label="Ta bort släpfördelning ${index + 1} för ${escapeArrangementHtml(entry.name)}" title="Ta bort släpfördelning">&times;</button></div>`;
        }).join("");
        const addButton = quantityKnown && allocatedQuantity < entry.quantity && allocations.length < 50
            ? `<button class="btn-secondary" type="button" data-add-equipment-allocation="${escapeArrangementHtml(entry.id)}" data-arrangement-id="${escapeArrangementHtml(item.id)}">Lägg till släpfördelning</button>` : "";
        return `<div class="arrangement-equipment-allocations">${allocationRows}${addButton}</div>`;
    };
    const renderManualMaterialRow = (entry, source = "") => {
        const quantity = Number.isSafeInteger(entry.quantity) && entry.quantity > 0 ? `${entry.quantity} × ` : "";
        const weight = Number.isFinite(entry.unit_weight) && entry.unit_weight >= 0
            ? `<small>${new Intl.NumberFormat("sv-SE", { maximumFractionDigits: 3 }).format(entry.unit_weight)} kg/st${Number.isSafeInteger(entry.quantity) && entry.quantity > 0
                ? ` · totalt ${new Intl.NumberFormat("sv-SE", { maximumFractionDigits: 3 }).format(Math.round(entry.quantity * entry.unit_weight * 1000) / 1000)} kg`
                : ""}</small>` : "";
        const detail = [entry.group, entry.description].filter(Boolean).map(escapeArrangementHtml).join(" · ");
        const components = Array.isArray(entry.components) && entry.components.length
            ? `<small>Ingår: ${entry.components.map(escapeArrangementHtml).join(", ")}</small>` : "";
        const actions = editable
            ? `<span class="arrangement-equipment-actions"><button type="button" class="arrangement-equipment-edit" data-edit-equipment="${escapeArrangementHtml(entry.id)}" data-arrangement-id="${escapeArrangementHtml(item.id)}" aria-label="Redigera ${escapeArrangementHtml(entry.name)}" title="Redigera material"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75-11.06 11.06ZM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83Z"/></svg></button>${renderRemoveButton(`data-remove-equipment="${escapeArrangementHtml(entry.id)}" data-arrangement-id="${escapeArrangementHtml(item.id)}"`, entry.name)}</span>`
            : "";
        return `<li class="arrangement-equipment-row" data-equipment-item="${escapeArrangementHtml(entry.id)}"><span>${detail ? `<small>${detail}</small>` : ""}<strong>${quantity}${escapeArrangementHtml(entry.name)}</strong>${weight}${components}${source ? `<small>${escapeArrangementHtml(source)}</small>` : ""}${!editable ? renderTrailerAssignments(entry) : ""}</span>${editable ? `<span class="arrangement-equipment-actions">${renderTrailerAssignments(entry)}${actions}</span>` : actions}</li>`;
    };
    const renderActivityMaterialRow = entry => {
        const removeAttributes = `data-remove-activity-material="${entry.materialIndex}" data-agenda-id="${escapeArrangementHtml(entry.agendaId)}" data-arrangement-id="${escapeArrangementHtml(item.id)}"`;
        return `<li class="arrangement-equipment-row arrangement-equipment-row--source"><span><strong>${escapeArrangementHtml(entry.name)}</strong><small>${escapeArrangementHtml(entry.agendaName)}</small></span>${renderRemoveButton(removeAttributes, entry.name)}</li>`;
    };
    const renderProgramMaterialRow = entry =>
        `<li class="arrangement-equipment-row"><span><strong>${escapeArrangementHtml(entry.name)}</strong><small>${escapeArrangementHtml(entry.agendaName)}</small></span></li>`;
    const renderMaterialGroup = (title, rows, groupClass = "") => rows.length
        ? `<section class="arrangement-equipment-group ${groupClass}"><h5><strong>${escapeArrangementHtml(title)}</strong></h5><ul class="arrangement-equipment-list">${rows.join("")}</ul></section>`
        : "";
    const generalProgramRows = [];
    const departmentProgramRows = new Map(item.departments.map(department => [department, []]));
    const assignProgramMaterial = entry => {
        const appliesToAll = item.departments.every(department => entry.targetDepartments.includes(department));
        const row = {
            name: entry.name,
            markup: entry.activityName ? renderActivityMaterialRow(entry) : renderProgramMaterialRow(entry)
        };
        if (appliesToAll) generalProgramRows.push(row);
        else entry.targetDepartments.forEach(department => departmentProgramRows.get(department)?.push(row));
    };
    programMaterials.forEach(assignProgramMaterial);
    activityMaterials.forEach(assignProgramMaterial);
    const generalRows = [
        ...materials.filter(entry => entry.scope === "general").map(entry => ({ name: entry.name, markup: renderManualMaterialRow(entry) })),
        ...generalProgramRows
    ].sort((left, right) => compareMaterialNames(left, right)).map(entry => entry.markup);
    const kitchenRows = materials
        .filter(entry => entry.scope === "kitchen")
        .map(entry => ({ name: entry.name, markup: renderManualMaterialRow(entry) }))
        .sort((left, right) => compareMaterialNames(left, right))
        .map(entry => entry.markup);
    const departmentGroups = item.departments.map(department => {
        const rows = [
            ...materials.filter(entry => entry.scope === "department" && entry.department === department).map(entry => ({ name: entry.name, markup: renderManualMaterialRow(entry) })),
            ...(departmentProgramRows.get(department) || [])
        ].sort((left, right) => compareMaterialNames(left, right)).map(entry => entry.markup);
        return renderMaterialGroup(
            department,
            rows,
            `arrangement-equipment-group--department department-tone-${departments.indexOf(department)}`
        );
    }).filter(Boolean);
    const materialGroups = [
        renderMaterialGroup("Allmänt", generalRows, "arrangement-equipment-group--general"),
        renderMaterialGroup("Matlag", kitchenRows, "arrangement-equipment-group--kitchen"),
        ...departmentGroups,
    ].filter(Boolean);
    const materialList = materialGroups.length
        ? `<div class="arrangement-equipment-material-groups">${materialGroups.join("")}</div>`
        : `<p class="arrangement-equipment-empty">Inget material tillagt.</p>`;
    const tentTotals = Object.fromEntries(tentTypes.map(type => [type, item.departments.reduce((total, department) => total + getTentCount(department, type), 0)]));
    const tentGrandTotal = Object.values(tentTotals).reduce((total, count) => total + count, 0);
    const tentRows = item.departments.map(department => {
        const departmentTotal = getDepartmentTentTotal(department);
        const cells = tentTypes.map(type => {
            const count = getTentCount(department, type);
            return `<td><input type="number" min="0" step="1" inputmode="numeric" value="${count || ""}" data-equipment-tent-count data-department="${escapeArrangementHtml(department)}" data-tent-type="${escapeArrangementHtml(type)}" aria-label="Antal ${escapeArrangementHtml(type)} för ${escapeArrangementHtml(department)}"></td>`;
        }).join("");
        return `<tr><th scope="row">${escapeArrangementHtml(department)}</th>${cells}<td class="arrangement-equipment-tent-total">${departmentTotal}</td></tr>`;
    }).join("");
    const tentHeaders = tentTypes.map(type => `<th scope="col">${escapeArrangementHtml(type)}</th>`).join("");
    const tentDepartmentList = item.departments.map(department => {
        const tentsForDepartment = tentTypes.map(type => ({ type, count: getTentCount(department, type) })).filter(tent => tent.count > 0);
        if (!tentsForDepartment.length) return "";
        const labels = tentsForDepartment.map(tent => `${tent.count} × ${escapeArrangementHtml(tent.type)}`).join(", ");
        return `<div class="arrangement-equipment-tent-department"><strong>${escapeArrangementHtml(department)}</strong><span>${labels}</span></div>`;
    }).join("");
    const tentSections = editable
        ? `<div class="arrangement-equipment-tent-matrix-wrap"><table class="arrangement-equipment-tent-matrix"><thead><tr><th scope="col">Avdelning</th>${tentHeaders}<th scope="col">Totalt</th></tr></thead><tbody>${tentRows}</tbody><tfoot><tr><th scope="row">Totalt</th>${tentTypes.map(type => `<td>${tentTotals[type]}</td>`).join("")}<td>${tentGrandTotal}</td></tr></tfoot></table></div>`
        : hasTents ? `<div class="arrangement-equipment-tent-list">${tentDepartmentList}</div>` : "";
    const templateControls = editable ? `<div class="arrangement-equipment-entry arrangement-equipment-template-picker"><h5>Lägg till från materialmall</h5><label><span>Materialmall</span><select data-material-template-select data-arrangement-id="${escapeArrangementHtml(item.id)}" disabled><option value="">Hämta mallar först</option></select></label><div class="arrangement-equipment-actions"><button class="btn-secondary" type="button" data-load-material-templates="${escapeArrangementHtml(item.id)}">Hämta mallar</button><button class="btn-secondary" type="button" data-add-material-template="${escapeArrangementHtml(item.id)}" disabled>Lägg till vald mall</button></div><p class="detail-planning-status" data-template-status role="status" aria-live="polite"></p></div>` : "";
    const trailerPlan = renderTrailerPlan(item, materials, editable);
    const editor = editable ? `<form class="arrangement-equipment-add" data-add-equipment="${escapeArrangementHtml(item.id)}"><label><span>Material</span><input type="text" name="name" maxlength="120" required placeholder="Till exempel stormkök"></label><label><span>Gäller</span><select name="scope"><option value="general">Allmänt</option><option value="kitchen">Matlag</option><option value="department">Avdelning</option></select></label><label class="hidden" data-equipment-department-field><span>Avdelning</span><select name="department">${item.departments.map(department => `<option value="${escapeArrangementHtml(department)}">${escapeArrangementHtml(department)}</option>`).join("")}</select></label><button class="btn-secondary" type="submit">Lägg till</button><p class="detail-planning-status" data-equipment-status role="status" aria-live="polite"></p></form>` : "";
    const selectedTentCount = tentGrandTotal;
    const hammockCount = tentTotals["Hängmatta"];
    const tentCount = selectedTentCount - hammockCount;
    const materialCount = materials.length + programMaterials.length + activityMaterials.length;
    const countLabel = `${materialCount} material${tentCount ? ` · ${tentCount} tält` : ""}${hammockCount ? ` · ${hammockCount} ${hammockCount === 1 ? "hängmatta" : "hängmattor"}` : ""}`;
    const isOpen = !collapsedArrangementEquipment.has(item.id);
    return `<details class="arrangement-equipment" data-arrangement-id="${escapeArrangementHtml(item.id)}"${isOpen ? " open" : ""}><summary class="arrangement-section-summary"><strong>Utrustning och material</strong><span>${editable && !materialCount && !selectedTentCount ? "Lägg till" : countLabel}</span></summary><div class="arrangement-equipment-content">${materialList}${trailerPlan}${templateControls}${editor ? `<div class="arrangement-equipment-entry"><h5>Lägg till material</h5>${editor}</div>` : ""}${tentSections ? `<h4>Tält och hängmattor per avdelning</h4>${tentSections}` : ""}</div></details>`;
}

async function loadArrangementTrailers(force = false) {
    const auth = window.GTScoutAuth;
    const state = auth?.getState?.();
    const user = auth?.getUser?.();
    if (state?.loading) return;
    const identity = state?.signedIn && state?.karId && user?.id ? `${state.karId}:${user.id}` : "";
    if (!identity) {
        arrangementTrailerIdentity = "";
        arrangementTrailers = [];
        arrangementTrailerLoaded = false;
        arrangementTrailerStatus = "";
        arrangementTrailerRevision += 1;
        renderArrangements();
        return;
    }
    if (!force && identity === arrangementTrailerIdentity && !arrangementTrailerStatus.startsWith("Kunde inte")) return;
    if (force || identity !== arrangementTrailerIdentity) {
        arrangementTrailers = [];
        arrangementTrailerLoaded = false;
    }
    arrangementTrailerIdentity = identity;
    const revision = ++arrangementTrailerRevision;
    arrangementTrailerStatus = "Hämtar kårens släp…";
    renderArrangements();
    try {
        const { data, error } = await auth.getClient().from("slap")
            .select("id, name, payload_kg").eq("kar_id", state.karId).order("name");
        if (revision !== arrangementTrailerRevision || identity !== `${auth.getState()?.karId}:${auth.getUser()?.id}`) return;
        if (error) throw error;
        arrangementTrailers = (data || []).map(trailer => ({
            ...trailer,
            id: String(trailer.id),
            payload_kg: trailer.payload_kg === null ? null : Number(trailer.payload_kg)
        }));
        arrangementTrailerLoaded = true;
        arrangementTrailerStatus = "";
    } catch (error) {
        if (revision !== arrangementTrailerRevision) return;
        console.error("Kunde inte hämta kårens släpregister", error);
        arrangementTrailers = [];
        arrangementTrailerLoaded = false;
        arrangementTrailerStatus = `Kunde inte hämta släp: ${error.message || "okänt fel"}. Kontrollera att databasskriptet har körts.`;
    }
    renderArrangements();
}

function renderTrailerPlan(item, materials, editable) {
    const model = typeof window !== "undefined" ? window.GTScoutTrailerPackplan : null;
    if (!model) return "";
    const trailers = typeof arrangementTrailers === "undefined" ? [] : arrangementTrailers;
    const status = typeof arrangementTrailerStatus === "undefined" ? "" : arrangementTrailerStatus;
    const registryLoaded = typeof arrangementTrailerLoaded !== "undefined" && arrangementTrailerLoaded;
    const plan = model.summarize(materials, trailers);
    const format = value => new Intl.NumberFormat("sv-SE", { maximumFractionDigits: 3 }).format(value);
    const renderPackItems = load => `<ul class="arrangement-trailer-pack-items">${load.items.map(({ item: material, knownKg }) => {
        const quantity = Number.isSafeInteger(material.quantity) && material.quantity > 0 ? `${material.quantity} × ` : "";
        const unit = Number.isFinite(material.unit_weight) && material.unit_weight >= 0
            ? ` · ${format(material.unit_weight)} kg/st${knownKg === null ? "" : ` · ${format(knownKg)} kg`}`
            : "";
        const missing = knownKg === null ? "<small>Vikt eller antal saknas</small>" : "";
        const detail = [material.group, material.description].filter(Boolean).map(escapeArrangementHtml).join(" · ");
        const details = detail ? `<small>${detail}</small>` : "";
        const components = Array.isArray(material.components) && material.components.length
            ? `<small>Ingår:</small><ul>${material.components.map(component => `<li>${escapeArrangementHtml(component)}</li>`).join("")}</ul>` : "";
        const checkoff = load.trailerId
            ? `<label class="arrangement-trailer-pack-check"><input type="checkbox"${editable ? ` data-equipment-allocation-packed="${escapeArrangementHtml(material.id)}" data-trailer-id="${escapeArrangementHtml(load.trailerId)}" data-arrangement-id="${escapeArrangementHtml(item.id)}"` : " disabled"}${material.packed ? " checked" : ""} aria-label="${material.packed ? "Packad" : "Ej packad"}: ${escapeArrangementHtml(material.name)}"><span>${material.packed ? "Packad" : "Ej packad"}</span></label>` : "";
        return `<li>${checkoff}<span>${quantity}${escapeArrangementHtml(material.name)}${escapeArrangementHtml(unit)}</span>${details}${missing}${components}</li>`;
    }).join("")}</ul>`;
    const trailerSections = plan.trailers.map(load => {
        const capacity = Number.isFinite(load.trailer?.payload_kg) ? Number(load.trailer.payload_kg) : null;
        const over = capacity !== null && load.knownKg > capacity;
        const title = load.trailer?.name || (registryLoaded ? "Släp saknas i registret" : "Släpregister ej tillgängligt");
        const warnings = [
            over ? `Överskrider lastvikten med ${format(load.knownKg - capacity)} kg` : "",
            capacity === null ? "Tillåten lastvikt saknas" : "",
            load.missingRows ? `Vikt eller antal saknas för ${load.missingRows} ${load.missingRows === 1 ? "rad" : "rader"}` : "",
            !load.trailer && registryLoaded ? "Släpet finns inte i kårens register" : ""
        ].filter(Boolean);
        const packedCount = load.items.filter(({ item }) => item.packed).length;
        return `<li class="arrangement-trailer-load${over || (!load.trailer && registryLoaded) ? " arrangement-trailer-load--warning" : ""}"><strong>${escapeArrangementHtml(title)}</strong><span>${format(load.knownKg)} kg känd last${capacity === null ? "" : ` av ${format(capacity)} kg`}</span>${warnings.map(message => `<small>${escapeArrangementHtml(message)}</small>`).join("")}<h5>Packlista · ${packedCount} av ${load.items.length} rader packade</h5>${renderPackItems(load)}</li>`;
    }).join("");
    const unassigned = plan.unassigned.rows
        ? `<div class="arrangement-trailer-unassigned"><p>Ej fördelat: ${plan.unassigned.rows} material${plan.unassigned.rows === 1 ? "rad" : "rader"} · ${format(plan.unassigned.knownKg)} kg känd vikt${plan.unassigned.missingRows ? ` · vikt eller antal saknas för ${plan.unassigned.missingRows} ${plan.unassigned.missingRows === 1 ? "rad" : "rader"}` : ""}${plan.unassigned.invalidRows ? ` · kontrollera fördelningen för ${plan.unassigned.invalidRows} ${plan.unassigned.invalidRows === 1 ? "rad" : "rader"}` : ""}.</p><h5>Ej fördelad packlista</h5>${renderPackItems(plan.unassigned)}</div>` : "";
    const registerStatus = status
        ? `<p class="detail-planning-status" role="status" aria-live="polite">${escapeArrangementHtml(status)}</p>` : "";
    if (!editable && !plan.trailers.length) return "";
    return `<section class="arrangement-trailer-plan"><h4>Släpfördelning och lastvikt</h4>${editable ? `<p>Fördela materialets antal mellan släp. Antal som lämnas kvar visas som ej fördelat; endast rader med känt antal och vikt räknas i kg.</p><button class="btn-secondary" type="button" data-reload-trailers="${escapeArrangementHtml(item.id)}">Uppdatera släp</button>` : ""}${trailerSections ? `<ul>${trailerSections}</ul>` : ""}${unassigned}${editable && !trailers.length && !status ? `<p><a href="slap.html">Lägg till släp i kårens släpregister</a></p>` : ""}${editable ? registerStatus : ""}<p class="arrangement-trailer-disclaimer">Detta är en planeringsuppskattning, inte en kontroll av laglig eller säker last.</p></section>`;
}

function cloneArrangementEquipment(equipment = {}) {
    return {
        ...(equipment.material_format === 1 || equipment.material_format === 2 || equipment.material_format === 3 || equipment.material_format === 4 ? { material_format: equipment.material_format } : {}),
        items: (equipment.items || []).map(entry => ({
            ...entry,
            ...(Array.isArray(entry.trailer_allocations)
                ? { trailer_allocations: entry.trailer_allocations.map(allocation => ({ ...allocation })) } : {})
        })),
        tents_by_department: Object.fromEntries(Object.entries(equipment.tents_by_department || {}).map(([department, tents]) => [department, { ...tents }])),
        excluded_activity_materials: (equipment.excluded_activity_materials || []).map(entry => ({ ...entry }))
    };
}

function getArrangementTrailerAllocations(entry) {
    if (Array.isArray(entry.trailer_allocations) && entry.trailer_allocations.length) {
        return entry.trailer_allocations.map(allocation => ({ ...allocation }));
    }
    const quantity = Number.isSafeInteger(entry.quantity) && entry.quantity > 0 ? entry.quantity : null;
    if (typeof entry.trailer_id === "string" && entry.trailer_id.trim()) {
        return [{ trailer_id: entry.trailer_id.trim(), quantity }];
    }
    return [{ trailer_id: "", quantity }];
}

async function loadArrangementMaterialTemplates(button) {
    const arrangementId = button.dataset.loadMaterialTemplates;
    const arrangement = arrangements.find(item => item.id === arrangementId);
    const picker = button.closest(".arrangement-equipment-template-picker");
    const select = picker?.querySelector("[data-material-template-select]");
    const status = picker?.querySelector("[data-template-status]");
    if (!arrangement || !select || !status || !isArrangementDetailEditable(arrangement)) return;
    const auth = window.GTScoutAuth;
    const state = auth?.getState?.();
    const userId = auth?.getUser?.()?.id;
    const client = auth?.getClient?.();
    if (!client || !state?.signedIn || !state.karId || !userId) {
        status.textContent = "Logga in med kårtillhörighet för att hämta materialmallar.";
        return;
    }
    const savedKarId = state.karId;
    const savedUserId = userId;
    const loadButton = button;
    loadButton.disabled = true;
    status.textContent = "Hämtar materialmallar…";
    try {
        const { data, error } = await client.from("materialmallar").select("id, title, items").eq("kar_id", savedKarId).order("title");
        if (error) throw error;
        const templates = (data || []).map(template => {
            const normalized = window.GTScoutMaterialmallarModel?.normalize(template.title, template.items);
            if (!normalized) throw new Error("En materialmall har ett ogiltigt format.");
            return { id: String(template.id), title: normalized.title, items: normalized.items };
        });
        if (window.GTScoutAuth?.getState?.().karId !== savedKarId
            || window.GTScoutAuth?.getUser?.()?.id !== savedUserId
            || !isArrangementDetailEditable(arrangements.find(item => item.id === arrangementId))) return;
        arrangementMaterialTemplates = templates;
        select.replaceChildren(new Option("Välj materialmall", ""));
        templates.forEach(template => select.add(new Option(template.title, template.id)));
        select.disabled = !templates.length;
        picker.querySelector("[data-add-material-template]").disabled = true;
        loadButton.textContent = "Uppdatera mallar";
        status.textContent = templates.length ? `${templates.length} mallar tillgängliga.` : "Inga materialmallar skapade ännu.";
    } catch (error) {
        if (window.GTScoutAuth?.getState?.().karId === savedKarId
            && window.GTScoutAuth?.getUser?.()?.id === savedUserId) {
            console.error("Kunde inte hämta materialmallar till arrangemanget", error);
            status.textContent = `Kunde inte hämta materialmallar: ${error.message || "okänt fel"}. Kontrollera att databasskriptet för materialmallar är installerat.`;
        }
    } finally {
        loadButton.disabled = false;
    }
}

async function addArrangementMaterialTemplate(button) {
    const arrangementId = button.dataset.addMaterialTemplate;
    const arrangement = arrangements.find(item => item.id === arrangementId);
    const picker = button.closest(".arrangement-equipment-template-picker");
    const status = picker?.querySelector("[data-template-status]");
    const templateId = picker?.querySelector("[data-material-template-select]")?.value;
    const template = arrangementMaterialTemplates.find(item => item.id === templateId);
    if (!arrangement || !template || !isArrangementDetailEditable(arrangement)) return;
    const equipment = cloneArrangementEquipment(arrangement.equipment);
    equipment.material_format = equipment.material_format === 4 ? 4 : equipment.material_format === 3 ? 3 : 2;
    equipment.items.push(...template.items.map(item => ({
        id: crypto.randomUUID(),
        name: item.name,
        scope: "general",
        department: "",
        agenda_id: "",
        group: item.group || template.title,
        description: item.description,
        quantity: item.quantity,
        unit_weight: item.weight,
        components: item.components,
        source_template_id: template.id
    })));
    button.disabled = true;
    if (status) status.textContent = `Lägger till ${template.title}…`;
    try {
        await saveArrangementEquipment(arrangement, equipment);
        showArrangementToast(`${template.title} har kopierats till arrangemanget. Mallen är oförändrad.`);
    } catch (error) {
        if (status) status.textContent = error.message || "Materialmallen kunde inte läggas till.";
        button.disabled = false;
    }
}

async function saveArrangementEquipment(arrangement, equipment) {
    const result = await window.GTScoutArrangements.save({ ...arrangement, equipment });
    showArrangementToast(result.error ? "Utrustningen sparades på den här enheten men kunde inte synkas." : result.localOnly ? "Utrustningen sparades endast på den här enheten." : "Utrustningen har sparats.", result.error ? "error" : result.localOnly ? "info" : "success");
}

async function saveArrangementChecklist(arrangement, checklist) {
    const result = await window.GTScoutArrangements.save({ ...arrangement, checklist });
    arrangementSyncStatus.textContent = result.localOnly
        ? result.error ? "Uppgiften sparades på den här enheten men kunde inte synkas." : "Uppgiften sparades endast på den här enheten."
        : "Uppgiften sparades.";
    if (result.error) showArrangementToast("Uppgiften sparades på den här enheten men kunde inte synkas.", "error");
    return result;
}

function openArrangementNotesDialog(item, trigger) {
    activeNotesArrangementId = item.id;
    notesDialogTrigger = trigger;
    document.getElementById("arrangementNotesDialogTitle").textContent = `Anteckningar · ${item.title}`;
    document.getElementById("arrangementNotesDialogLabel").textContent = `Anteckningar för ${item.title}`;
    const notesField = document.getElementById("arrangementNotesDialogText");
    notesField.maxLength = Math.max(2000, (item.notes || "").length);
    notesField.value = item.notes || "";
    document.getElementById("arrangementNotesDialogStatus").textContent = "";
    arrangementNotesModal.classList.remove("hidden");
    document.getElementById("arrangementNotesDialogText").focus();
}

function closeArrangementNotesDialog() {
    const trigger = notesDialogTrigger;
    const arrangementId = activeNotesArrangementId;
    arrangementNotesModal.classList.add("hidden");
    activeNotesArrangementId = "";
    notesDialogTrigger = null;
    const fallbackTrigger = [...arrangementsGrid.querySelectorAll("[data-edit-arrangement-notes]")]
        .find(button => button.dataset.editArrangementNotes === arrangementId);
    (trigger?.isConnected ? trigger : fallbackTrigger)?.focus();
}

function openArrangementCoordinatesDialog(trigger, message = "") {
    coordinatesDialogTrigger = trigger;
    const location = document.getElementById("arrangementLocation").value.trim();
    document.getElementById("arrangementCoordinatesDialogTitle").textContent = location ? `Koordinater · ${location}` : "Koordinater";
    document.getElementById("arrangementCoordinatesDialogStatus").textContent = message;
    updateArrangementCoordinatesMapLink();
    arrangementCoordinatesModal.classList.remove("hidden");
    document.getElementById("arrangementCoordinates").focus();
}

function updateArrangementCoordinatesMapLink() {
    const input = document.getElementById("arrangementCoordinates");
    const link = document.getElementById("arrangementCoordinatesMapLink");
    const coordinates = window.GTScoutSunTimes?.parseCoordinates(input.value);
    if (coordinates) {
        link.querySelector("a").href = `https://www.google.com/maps?q=${coordinates.lat},${coordinates.lon}`;
        link.classList.remove("hidden");
    } else {
        link.classList.add("hidden");
    }
}

function closeArrangementCoordinatesDialog() {
    const trigger = coordinatesDialogTrigger;
    arrangementCoordinatesModal.classList.add("hidden");
    coordinatesDialogTrigger = null;
    (trigger?.isConnected ? trigger : document.getElementById("arrangementCoordinatesBtn"))?.focus();
}

function arrangementDates(startDate, endDate) {
    const dates = [];
    for (const date = new Date(`${startDate}T12:00:00`); date <= new Date(`${endDate}T12:00:00`); date.setDate(date.getDate() + 1)) {
        dates.push(date.toISOString().slice(0, 10));
    }
    return dates;
}

function getSelectedArrangementDepartments() {
    return [...document.querySelectorAll("#arrangementDepartments input:checked")].map(input => input.value);
}

function renderDepartmentOptions(selected = []) {
    document.getElementById("arrangementDepartments").innerHTML = departments.map((department, index) =>
        `<label class="arrangement-department-choice department-tone-${index}"><input type="checkbox" name="arrangementDepartment" value="${escapeArrangementHtml(department)}"${selected.includes(department) ? " checked" : ""}><span>${escapeArrangementHtml(department)}</span></label>`
    ).join("");
}

function getParticipantTotals(selectedDepartments, participants) {
    let scouts = 0;
    let leaders = 0;
    let parents = 0;
    let complete = true;
    let hasCounts = false;
    const include = (value, category) => {
        if (value === null || value === undefined) {
            complete = false;
            return;
        }
        hasCounts = true;
        if (category === "scouts") scouts += value;
        else if (category === "parents") parents += value;
        else leaders += value;
    };
    selectedDepartments.forEach(department => {
        const counts = participants?.departments?.[department];
        if (department !== "Ledare") {
            include(counts?.scouts, "scouts");
            const parentCount = counts?.parents === undefined ? 0 : counts.parents;
            if (parentCount !== 0) include(parentCount, "parents");
        }
        include(counts?.leaders, "leaders");
    });
    include(participants?.officials, "leaders");
    return { scouts, leaders, parents, total: scouts + leaders + parents, complete, hasCounts };
}

function getParticipantSummary(selectedDepartments, participants, totalOnly = false) {
    const totals = getParticipantTotals(selectedDepartments, participants);
    if (totalOnly && totals.hasCounts) return `${totals.total} deltagare${totals.complete ? "" : " · Preliminärt"}`;
    return totals.hasCounts
        ? `${totals.total} deltagare · ${totals.scouts} scouter · ${totals.leaders} ledare${totals.parents ? ` · ${totals.parents} föräldrar` : ""}${totals.complete ? "" : " · Preliminärt"}`
        : "Antal ej angivet";
}

function getParticipantDeviationSummary(item, date, entry = null) {
    const selectedDepartments = item.departments || [];
    const arrangementTotals = getParticipantTotals(selectedDepartments, item.participants);
    const effective = window.GTScoutParticipants.resolve(item, date, entry);
    const effectiveTotals = getParticipantTotals(selectedDepartments, effective.participants);
    if (!effectiveTotals.hasCounts || (arrangementTotals.hasCounts && effectiveTotals.total === arrangementTotals.total)) return "";
    return getParticipantSummary(selectedDepartments, effective.participants, true);
}

function getScheduleDayParticipantSummary(item, date) {
    const selectedDepartments = item.departments || [];
    const effective = window.GTScoutParticipants.resolve(item, date);
    const plannedTotals = getParticipantTotals(selectedDepartments, effective.participants);
    const summaryParts = [];
    if (plannedTotals.hasCounts) {
        summaryParts.push(`Planerat: ${getParticipantSummary(selectedDepartments, effective.participants, true)}`);
    }

    const attendance = window.GTScoutArrangementAttendance;
    const attendanceIsAvailable = !isSharedArrangementView
        && !item.local_only
        && !item.archived_at
        && attendance?.canRead?.()
        && typeof attendance.get === "function"
        && !attendance.isLoading?.()
        && !attendance.getError?.();
    if (attendanceIsAvailable) {
        const registeredCount = getAgendaAttendanceData(item.id).attendees
            .filter(person => person.scope !== "agenda" && person.status === "registered" && isAttendingOnDate(person, date))
            .length;
        if (registeredCount) summaryParts.push(`${registeredCount} anmälda`);
    }
    return summaryParts.join(" · ");
}

function renderParticipantTable(selectedDepartments, participants, editable = false, inherited = null, arrangementId = "") {
    const fieldLabels = { scouts: "Scouter", leaders: "Ledare", parents: "Föräldrar", officials: "Ledare" };
    const editCountButton = (label, value) =>
        `<button class="arrangement-participant-cell-edit" type="button" data-edit-participants="${escapeArrangementHtml(arrangementId)}" aria-label="Redigera planerat deltagande: ${escapeArrangementHtml(label)}">${escapeArrangementHtml(value)}</button>`;
    const countCell = (department, field, value) => editable
        ? `<input type="number" min="0" max="9007199254740991" step="1" inputmode="numeric" data-participant-department="${escapeArrangementHtml(department)}" data-participant-field="${field}" value="${value ?? ""}" placeholder="${inherited ? (department ? inherited.departments?.[department]?.[field] : inherited.officials) ?? "" : ""}" aria-label="${field === "scouts" ? "Scouter" : field === "parents" ? "Föräldrar" : "Ledare"}, ${escapeArrangementHtml(department || "Övriga funktionärer")}">`
        : arrangementId
            ? editCountButton(`${fieldLabels[field]}, ${department || "Övriga funktionärer"}`, value ?? "Ej angivet")
            : value ?? "Ej angivet";
    const totalCell = (field, value) => arrangementId
        ? editCountButton(`${fieldLabels[field]} totalt`, value)
        : value;
    const rows = selectedDepartments.map(department => {
        const counts = participants?.departments?.[department];
        return `<tr><th scope="row">${escapeArrangementHtml(department)}</th><td>${department === "Ledare" ? "–" : countCell(department, "scouts", counts?.scouts)}</td><td>${countCell(department, "leaders", counts?.leaders)}</td><td>${department === "Ledare" ? "–" : countCell(department, "parents", counts?.parents === undefined ? inherited ? null : 0 : counts.parents)}</td></tr>`;
    }).join("");
    const effectiveParticipants = inherited ? window.GTScoutParticipants.resolve({ departments: selectedDepartments, participants: inherited }, "", { participants_override: participants }).participants : participants;
    const totals = getParticipantTotals(selectedDepartments, effectiveParticipants);
    return `<table class="arrangement-participants-table"><thead><tr><th scope="col">Avdelning</th><th scope="col">Scouter</th><th scope="col">Ledare</th><th scope="col">Föräldrar</th></tr></thead><tbody>${rows}<tr><th scope="row">Övriga funktionärer</th><td>–</td><td>${countCell("", "officials", participants?.officials)}</td><td>–</td></tr></tbody><tfoot><tr><th scope="row">Totalt</th><td data-participant-total="scouts">${totalCell("scouts", totals.hasCounts ? totals.scouts : "–")}</td><td data-participant-total="leaders">${totalCell("leaders", totals.hasCounts ? totals.leaders : "–")}</td><td data-participant-total="parents">${totalCell("parents", totals.hasCounts ? totals.parents : "–")}</td></tr></tfoot></table><p class="arrangement-participants-total" data-participant-summary aria-live="polite">${getParticipantSummary(selectedDepartments, effectiveParticipants)}</p>`;
}

function readParticipantInputs(container) {
    const participants = { departments: {}, officials: null };
    container.querySelectorAll("[data-participant-field]").forEach(input => {
        const value = input.value === "" || !input.validity.valid ? null : Number(input.value);
        const department = input.dataset.participantDepartment;
        if (!department) participants.officials = value;
        else {
            participants.departments[department] ||= {};
            participants.departments[department][input.dataset.participantField] = value;
        }
    });
    return participants;
}

function updateParticipantInputTotals(container, selectedDepartments, inherited = null) {
    let participants = readParticipantInputs(container);
    if (inherited) participants = window.GTScoutParticipants.resolve({ departments: selectedDepartments, participants: inherited }, "", { participants_override: participants }).participants;
    const totals = getParticipantTotals(selectedDepartments, participants);
    container.querySelector('[data-participant-total="scouts"]').textContent = totals.hasCounts ? totals.scouts : "–";
    container.querySelector('[data-participant-total="leaders"]').textContent = totals.hasCounts ? totals.leaders : "–";
    container.querySelector('[data-participant-total="parents"]').textContent = totals.hasCounts ? totals.parents : "–";
    container.querySelector("[data-participant-summary]").textContent = getParticipantSummary(selectedDepartments, participants);
}

function readParticipantDays(container) {
    return Object.fromEntries([...container.querySelectorAll("[data-participant-date]")].map(row => [row.dataset.participantDate, readParticipantInputs(row)]));
}

function renderParticipantDaysEditor(container, item, base, values, editable = true, onlyChanges = false, arrangementId = "") {
    if (!item.start_date || !item.end_date) { container.innerHTML = ""; return; }
    const openDates = new Set([...container.querySelectorAll("details[data-participant-date][open]")].map(row => row.dataset.participantDate));
    const previousGroup = container.querySelectorAll(".participant-days-group")[0];
    const reference = window.GTScoutParticipants.resolve({ ...item, participants: base, participant_days: {} }, "").participants;
    const dayItem = { ...item, participants: base, participant_days: values };
    const days = arrangementDates(item.start_date, item.end_date).map(date => ({ date,
        effective: window.GTScoutParticipants.resolve(dayItem, date)
    })).filter(day => !onlyChanges || JSON.stringify(day.effective.participants) !== JSON.stringify(reference));
    if (!days.length) { container.innerHTML = ""; return; }
    const rows = days.map(({ date, effective }) => {
        const counts = editable ? values[date] : effective.participants;
        const participantSummary = getParticipantDeviationSummary(dayItem, date);
        return `<details class="participant-day" data-participant-date="${date}"${openDates.has(date) ? " open" : ""}><summary><strong>${escapeArrangementHtml(formatArrangementDate(date))}</strong><span>${escapeArrangementHtml(participantSummary)}</span></summary>${renderParticipantTable(item.departments, counts, editable, editable ? base : null, arrangementId)}${editable ? `<button class="btn-secondary" type="button" data-reset-participant-day="${date}">Återställ till arrangemangets antal</button>` : ""}</details>`;
    }).join("");
    const hasChanges = editable ? days.some(day => day.effective.source === "day")
        : days.some(day => JSON.stringify(day.effective.participants) !== JSON.stringify(reference));
    const groupOpen = previousGroup ? previousGroup.open : hasChanges;
    const dayCount = !editable && onlyChanges ? `<span>${days.length} ${days.length === 1 ? "avvikande dag" : "avvikande dagar"}</span>` : "";
    container.innerHTML = `<details class="participant-days-group"${groupOpen ? " open" : ""}><summary class="arrangement-section-summary"><strong>Deltagare per dag</strong>${dayCount}</summary>${rows}</details>`;
}

function renderArrangementAttendanceDailyOverview(item, attendees) {
    if (!attendees.length) return "";
    const dates = getAttendanceDates(item);
    if (dates.length < 2) return "";
    const statuses = getAttendanceStatusLabels();
    const dailyRows = dates.map(date => {
        const groups = new Map();
        attendees.filter(person => person.status !== "declined" && isAttendingOnDate(person, date))
            .forEach(person => {
                const department = person.department || "Övriga";
                if (!groups.has(department)) groups.set(department, { planned: [], registered: [], uncertain: [] });
                const group = groups.get(department);
                const status = Object.prototype.hasOwnProperty.call(group, person.status) ? person.status : "planned";
                group[status].push(person);
            });
        const totals = { planned: 0, registered: 0, uncertain: 0 };
        const groupRows = [...groups.entries()].map(([department, people]) => {
            Object.keys(totals).forEach(status => { totals[status] += people[status].length; });
            const peopleByStatus = Object.keys(totals).filter(status => people[status].length).map(status =>
                `<p><strong>${statuses[status]} (${people[status].length})</strong>: ${people[status].map(person => escapeArrangementHtml(person.name)).join(", ")}</p>`
            ).join("");
            return `<div class="arrangement-attendance-day-group"><strong>${escapeArrangementHtml(department)}</strong>${peopleByStatus}</div>`;
        }).join("");
        const summary = [
            totals.planned ? `${totals.planned} planerade` : "",
            totals.registered ? `${totals.registered} anmälda` : "",
            totals.uncertain ? `${totals.uncertain} vet ej` : ""
        ].filter(Boolean).join(" · ") || "Ingen väntas";
        return `<details class="arrangement-attendance-day"><summary><strong>${escapeArrangementHtml(formatArrangementDate(date))}</strong><span>${summary}</span></summary><div class="arrangement-attendance-day-groups">${groupRows || "<p>Inga namngivna deltagare den här dagen.</p>"}</div></details>`;
    }).join("");
    return `<section class="arrangement-attendance-daily"><h3>Namngivna anmälningar per dag</h3><p>Listan kan vara ofullständig; planerat deltagarantal visas separat.</p>${dailyRows}</section>`;
}

function updateParticipantDay(row, item, base) {
    const counts = readParticipantInputs(row);
    const dayItem = { ...item, participants: base, participant_days: { [row.dataset.participantDate]: counts } };
    updateParticipantInputTotals(row, item.departments, base);
    row.querySelector("summary span").textContent = getParticipantDeviationSummary(dayItem, row.dataset.participantDate);
}

function renderArrangementParticipants(item, canEdit) {
    const attendance = window.GTScoutArrangementAttendance;
    const showAttendance = !isSharedArrangementView && attendance?.canRead?.();
    const hasParticipantCounts = getParticipantTotals(item.departments, item.participants).hasCounts;
    const hasParticipantDays = Object.keys(item.participant_days || {}).length > 0;
    const attendanceIsAvailable = showAttendance
        && !item.local_only
        && typeof attendance.get === "function"
        && !attendance.isLoading?.()
        && !attendance.getError?.();
    const attendees = attendanceIsAvailable
        ? getAgendaAttendanceData(item.id).attendees.filter(person => person.scope !== "agenda")
        : [];
    if (!canEdit && !hasParticipantCounts && !hasParticipantDays) {
        if (!showAttendance) return "";
        if (attendanceIsAvailable && !attendees.length) return "";
    }
    const editButton = canEdit
        ? `<button class="btn-secondary arrangement-edit-details-icon arrangement-participants-edit" type="button" data-edit-participants="${escapeArrangementHtml(item.id)}" aria-label="Redigera deltagare för ${escapeArrangementHtml(item.title)}" title="Redigera deltagare"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25ZM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83Z"/></svg></button>`
        : "";
    let daysHtml = "";
    if (item.start_date && item.end_date) {
        const container = document.createElement("div");
        renderParticipantDaysEditor(container, item, item.participants, item.participant_days || {}, false, true, canEdit ? item.id : "");
        daysHtml = container.innerHTML;
    }
    const attendanceHtml = showAttendance ? renderArrangementAttendance(item, canEdit) : "";
    const dailyAttendanceHtml = attendanceIsAvailable ? renderArrangementAttendanceDailyOverview(item, attendees) : "";
    const participantTable = hasParticipantCounts || hasParticipantDays || canEdit || !attendees.length
        ? `${renderParticipantTable(item.departments, item.participants, false, null, canEdit ? item.id : "")}${daysHtml}`
        : "";
    const participantCountsHtml = participantTable
        ? attendees.length
            ? `<details class="arrangement-participant-estimates"${canEdit ? " open" : ""}><summary class="arrangement-section-summary"><strong>Planerat deltagarantal</strong></summary>${participantTable}</details>`
            : participantTable
        : "";
    const participantSummary = attendees.length
        ? `${attendees.length} ${attendees.length === 1 ? "person" : "personer"} i anmälningslistan`
        : getParticipantSummary(item.departments, item.participants);
    const participantInformationHtml = `<div class="arrangement-participant-information">${participantCountsHtml}${dailyAttendanceHtml}${attendanceHtml}</div>`;
    return `<details class="arrangement-participants-overview" data-arrangement-id="${escapeArrangementHtml(item.id)}"${expandedParticipantOverviewIds.has(item.id) ? " open" : ""}><summary class="arrangement-section-summary"><strong>Deltagare</strong><span>${escapeArrangementHtml(participantSummary)}</span></summary><div class="arrangement-participants-content">${participantInformationHtml}</div></details>`;
}

function closeMealRecipeDialog() {
    const modal = document.getElementById("mealRecipeModal");
    modal.classList.add("hidden");
    modal.classList.remove("meal-recipe-modal--above-detail");
    document.getElementById("mealRecipeFrame").src = "about:blank";
    mealRecipeInertState.forEach((inert, element) => { element.inert = inert; });
    mealRecipeInertState.clear();
    if (mealRecipeDialogTrigger?.isConnected) mealRecipeDialogTrigger.focus();
    mealRecipeDialogTrigger = null;
}

document.getElementById("closeMealRecipeModal").addEventListener("click", closeMealRecipeDialog);
document.getElementById("mealRecipeModal").addEventListener("click", event => {
    if (event.target.id === "mealRecipeModal") closeMealRecipeDialog();
});
document.addEventListener("keydown", event => {
    if (event.key !== "Escape" || document.getElementById("mealRecipeModal").classList.contains("hidden")) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    closeMealRecipeDialog();
});
window.addEventListener("message", event => {
    if (event.source !== document.getElementById("mealRecipeFrame").contentWindow) return;
    if (event.data?.type === "gtscout-close-recipe") closeMealRecipeDialog();
});

function closeParticipantsDialog() {
    document.getElementById("participantsModal").classList.add("hidden");
    activeParticipantsArrangementId = "";
    if (participantsDialogTrigger?.isConnected) participantsDialogTrigger.focus();
    participantsDialogTrigger = null;
}

function getCustomRoleDefinitions() {
    try {
        const stored = JSON.parse(localStorage.getItem(roleLibraryStorageKey) || "[]");
        return Array.isArray(stored) ? stored.map(role => ({
            name: String(role?.name || "").trim(),
            description: String(role?.description || "").trim()
        })).filter(role => role.name) : [];
    } catch {
        return [];
    }
}

function getRoleDefinitions() {
    const definitions = [...defaultRoleDefinitions, ...getCustomRoleDefinitions()];
    arrangements.forEach(item => {
        (item.responsibilities || []).forEach(entry => {
            if (entry.role) definitions.push({ name: entry.role, description: entry.role_description || entry.description || "" });
        });
    });
    const uniqueDefinitions = new Map();
    definitions.forEach(role => {
        const key = role.name.trim().toLocaleLowerCase("sv");
        if (key && !uniqueDefinitions.has(key)) uniqueDefinitions.set(key, { name: role.name.trim(), description: role.description.trim() });
    });
    return [...uniqueDefinitions.values()];
}

function getRoleDefinition(name) {
    return getRoleDefinitions().find(role => role.name === name) || null;
}

function getAssignedRoleCounts() {
    const counts = new Map();
    draftResponsibilities.forEach(entry => {
        if (entry.role && entry.person.trim()) counts.set(entry.role, (counts.get(entry.role) || 0) + 1);
    });
    return counts;
}

function getNextUnassignedRole() {
    const usedRoles = new Set(draftResponsibilities.map(entry => entry.role).filter(Boolean));
    return getRoleDefinitions().find(role => !usedRoles.has(role.name)) || null;
}

function getRoleOptionLabel(role, count) {
    if (!count) return role.name;
    const assignedText = count === 1 ? "Tilldelad" : `Tilldelad (${count})`;
    return `${role.name} · ${assignedText}`;
}

function renderResponsibilityList() {
    const assignedRoleCounts = getAssignedRoleCounts();
    const roleOptions = getRoleDefinitions().map(role => `<option value="${escapeArrangementHtml(role.name)}">${escapeArrangementHtml(getRoleOptionLabel(role, assignedRoleCounts.get(role.name) || 0))}</option>`).join("");
    arrangementResponsibilitiesList.innerHTML = draftResponsibilities.map(entry =>
        `<article class="arrangement-responsibility-entry" data-responsibility-id="${escapeArrangementHtml(entry.id)}" data-role-description="${escapeArrangementHtml(entry.role_description || "")}"><div class="arrangement-responsibility-entry-top"><strong>${escapeArrangementHtml(entry.person || "Ny ansvarspost")}${entry.role ? ` · ${escapeArrangementHtml(entry.role)}` : ""}</strong><button class="agenda-entry-remove" type="button" data-remove-responsibility="${escapeArrangementHtml(entry.id)}" aria-label="Ta bort ansvarspost" title="Ta bort ansvarspost">&times;</button></div><div class="arrangement-responsibility-grid"><label class="responsibility-field responsibility-field--role"><span>Roll</span><select data-responsibility-field="role">${roleOptions}<option value="">Övrig</option></select></label><label class="responsibility-field responsibility-field--person"><span>Ansvarig</span><input data-responsibility-field="person" type="text" maxlength="120" value="${escapeArrangementHtml(entry.person)}" placeholder="Namn" autocomplete="name"></label><label class="responsibility-field responsibility-field--description"><span>Rollbeskrivning/fritext</span><textarea data-responsibility-field="description" rows="2" maxlength="600" placeholder="Ansvar, samordning, tider och övriga detaljer">${escapeArrangementHtml(entry.description)}</textarea></label></div></article>`
    ).join("");
    arrangementResponsibilitiesList.querySelectorAll("[data-responsibility-field='role']").forEach(select => {
        const row = select.closest(".arrangement-responsibility-entry");
        select.value = draftResponsibilities.find(entry => entry.id === row.dataset.responsibilityId)?.role || "";
    });
    arrangementResponsibilitiesEmpty.classList.toggle("hidden", draftResponsibilities.length > 0);
}

function refreshAssignedRoleLabels() {
    const assignedRoleCounts = getAssignedRoleCounts();
    arrangementResponsibilitiesList.querySelectorAll("[data-responsibility-field='role'] option").forEach(option => {
        if (!option.value) return;
        const definition = getRoleDefinition(option.value);
        if (definition) option.textContent = getRoleOptionLabel(definition, assignedRoleCounts.get(option.value) || 0);
    });
}

function readResponsibilitiesFromDom() {
    return [...arrangementResponsibilitiesList.querySelectorAll(".arrangement-responsibility-entry")].map(row => {
        const value = field => row.querySelector(`[data-responsibility-field="${field}"]`)?.value.trim() || "";
        const entry = {
            id: row.dataset.responsibilityId,
            person: value("person"),
            role: value("role"),
            role_description: row.dataset.roleDescription || "",
            description: value("description")
        };
        return entry;
    }).filter(entry => entry.person || entry.role || entry.description);
}

function syncDraftResponsibilities() {
    draftResponsibilities = readResponsibilitiesFromDom();
}

function getScheduleCompactClasses(durationMinutes, timed = true) {
    return `${!timed || durationMinutes <= 60 ? " arrangement-schedule-event--compact" : ""}${timed && durationMinutes < 60 ? " arrangement-schedule-event--short" : ""}`;
}

function renderArrangementScheduleOverview(item, selectedDepartments, canEditAgenda) {
    const isTime = time => /^\d{2}:\d{2}$/.test(time || "");
    const allDates = arrangementDates(item.start_date, item.end_date);
    const dates = canEditAgenda ? allDates : allDates.filter(date => item.agenda.some(entry => entry.date === date));
    if (!dates.length) {
        return '<p class="arrangement-day-empty">Inga programpunkter att visa.</p>';
    }
    const addAgendaSlotAttributes = (date, minute = null) => {
        const time = minute !== null && minute < 1440 ? formatScheduleTime(minute) : "";
        const label = time ? `Lägg till programpunkt ${time}` : "Lägg till programpunkt utan tid";
        return `data-add-agenda data-add-agenda-arrangement="${escapeArrangementHtml(item.id)}" data-add-agenda-date="${escapeArrangementHtml(date)}" data-add-agenda-time="${time}" aria-label="${label}" title="${label}"`;
    };
    const timedEntries = item.agenda.filter(entry => isTime(entry.time)).map(entry => {
        const startMinutes = parseScheduleTime(entry.time);
        const parsedEnd = parseScheduleTime(entry.end_time);
        const endMinutes = parsedEnd !== null && parsedEnd > startMinutes ? parsedEnd : Math.min(1440, startMinutes + 60);
        return { entry, startMinutes, endMinutes };
    });
    const timeBounds = [
        ...timedEntries.flatMap(event => [event.startMinutes, event.endMinutes]),
        parseScheduleTime(item.start_time),
        parseScheduleTime(item.end_time)
    ].filter(value => value !== null);
    let startMinutes = timeBounds.length ? Math.floor(Math.min(...timeBounds) / 60) * 60 : 9 * 60;
    let endMinutes = timeBounds.length ? Math.ceil(Math.max(...timeBounds) / 60) * 60 : 17 * 60;
    if (endMinutes <= startMinutes) endMinutes = Math.min(1440, startMinutes + 60);
    if (endMinutes <= startMinutes) startMinutes = Math.max(0, endMinutes - 60);

    const timePoints = new Set([startMinutes, endMinutes]);
    timedEntries.forEach(event => {
        if (event.startMinutes >= startMinutes && event.startMinutes <= endMinutes) timePoints.add(event.startMinutes);
        if (event.endMinutes >= startMinutes && event.endMinutes <= endMinutes) timePoints.add(event.endMinutes);
    });
    for (let minute = Math.floor(startMinutes / 60) * 60 + 60; minute < endMinutes; minute += 60) timePoints.add(minute);
    const sortedTimes = [...timePoints].sort((left, right) => left - right);
    const formatTime = minutes => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
    const rowHeights = sortedTimes.map((minute, index) => {
        const nextMinute = sortedTimes[index + 1];
        return `${nextMinute === undefined ? 48 : Math.max(1, (nextMinute - minute) * 0.8)}px`;
    });
    const overviewEvents = dates.map((date, dateIndex) => {
        const entriesForDate = item.agenda.filter(entry => entry.date === date);
        const events = entriesForDate.flatMap(entry => {
            if (!isTime(entry.time)) return [];
            const timing = timedEntries.find(event => event.entry.id === entry.id);
            if (!timing) return [];
            const targets = entry.shared !== false
                ? [{ tone: null, label: "Gemensamt" }]
                : selectedDepartments.filter(department => entry.departments.includes(department))
                    .map(department => ({ tone: departments.indexOf(department), label: department }));
            return targets.map(target => ({
                ...timing,
                ...target,
                dateIndex,
                laneIndex: 0,
                laneCount: 1
            }));
        });
        const sortedEvents = [...events].sort((left, right) => left.startMinutes - right.startMinutes || left.endMinutes - right.endMinutes);
        let cluster = [];
        let clusterEnd = -1;
        const assignClusterLanes = () => {
            if (!cluster.length) return;
            const laneEnds = [];
            cluster.forEach(event => {
                let laneIndex = laneEnds.findIndex(end => end <= event.startMinutes);
                if (laneIndex < 0) {
                    laneIndex = laneEnds.length;
                    laneEnds.push(event.endMinutes);
                } else {
                    laneEnds[laneIndex] = event.endMinutes;
                }
                event.laneIndex = laneIndex;
            });
            cluster.forEach(event => { event.laneCount = laneEnds.length; });
        };
        sortedEvents.forEach(event => {
            if (cluster.length && event.startMinutes >= clusterEnd) {
                assignClusterLanes();
                cluster = [];
                clusterEnd = -1;
            }
            cluster.push(event);
            clusterEnd = Math.max(clusterEnd, event.endMinutes);
        });
        assignClusterLanes();

        const allDayEntries = entriesForDate.filter(entry => !isTime(entry.time)).flatMap(entry => {
            const targetDepartments = entry.shared === false
                ? selectedDepartments.filter(department => entry.departments.includes(department))
                : [];
            const groups = targetDepartments.length ? targetDepartments : [null];
            const participantSummary = getParticipantDeviationSummary(item, date, entry);
            const accessibleParticipantSummary = participantSummary ? ` · ${participantSummary}` : "";
            const editAttributes = canEditAgenda
                ? `data-edit-agenda="${escapeArrangementHtml(entry.id)}" data-arrangement-id="${escapeArrangementHtml(item.id)}" aria-label="Redigera programpunkt: ${escapeArrangementHtml(entry.title)}${escapeArrangementHtml(accessibleParticipantSummary)}"`
                : `data-view-agenda="${escapeArrangementHtml(entry.id)}" data-arrangement-id="${escapeArrangementHtml(item.id)}" aria-label="Visa programpunkt: ${escapeArrangementHtml(entry.title)}${escapeArrangementHtml(accessibleParticipantSummary)}" title="Visa programpunktsdetaljer"`;
            return groups.map(department => {
                const targetLabel = department || (entry.shared !== false ? "Gemensamt" : "");
                const tone = department
                    ? `department-tone-${departments.indexOf(department)}`
                    : "arrangement-schedule-item--shared";
                const participantCount = participantSummary ? `<small class="arrangement-overview-participant-count">${escapeArrangementHtml(participantSummary)}</small>` : "";
                return `<button type="button" class="arrangement-overview-all-day-item ${tone}${participantSummary ? " arrangement-overview-all-day-item--participants" : ""}" ${editAttributes}><strong>${escapeArrangementHtml(entry.title)}</strong><span>${escapeArrangementHtml(targetLabel)}</span>${participantCount}</button>`;
            });
        }).join("");
        return { events, allDayEntries };
    });

    const timeLabels = sortedTimes.map((minute, index) => {
        const label = minute % 60 === 0 ? formatTime(minute) : "";
        const row = index + 3;
        return `<span class="${label ? "arrangement-schedule-time" : "arrangement-schedule-time-marker"}" style="grid-column:1;grid-row:${row}"${label ? "" : " aria-hidden=\"true\""}>${escapeArrangementHtml(label)}</span>`;
    }).join("");
    const dayHeaders = dates.map((date, index) => {
        const participantSummary = getScheduleDayParticipantSummary(item, date);
        const participantCount = participantSummary ? `<small class="arrangement-overview-participant-count">${escapeArrangementHtml(participantSummary)}</small>` : "";
        return `<strong class="arrangement-overview-day" style="grid-column:${index + 2};grid-row:1"><span>${escapeArrangementHtml(new Intl.DateTimeFormat("sv-SE", { weekday: "short" }).format(new Date(`${date}T12:00:00`)))}</span><time datetime="${escapeArrangementHtml(date)}">${escapeArrangementHtml(new Intl.DateTimeFormat("sv-SE", { day: "numeric", month: "short" }).format(new Date(`${date}T12:00:00`)))}</time>${participantCount}${renderSunTimesHtml(date, item)}</strong>`;
    }).join("");
    const dayAllDayRows = dates.map((date, index) => {
        const { allDayEntries } = overviewEvents[index];
        const emptyLabel = !allDayEntries && !canEditAgenda ? '<span class="arrangement-overview-all-day-empty">Heldag</span>' : "";
        const addButton = canEditAgenda
            ? `<button type="button" class="arrangement-overview-all-day-add" ${addAgendaSlotAttributes(date)}>+ Heldag</button>`
            : "";
        return `<div class="arrangement-overview-all-day" style="grid-column:${index + 2};grid-row:2">${allDayEntries}${emptyLabel}${addButton}</div>`;
    }).join("");
        const emptyCells = dates.flatMap((date, dateIndex) => sortedTimes.map((minute, timeIndex) => {
            const hourClass = minute % 60 === 0 ? " arrangement-overview-slot--hour" : "";
            const position = `grid-column:${dateIndex + 2};grid-row:${timeIndex + 3}`;
        const cell = canEditAgenda && minute < 1440
                ? `<button type="button" class="arrangement-overview-slot${hourClass}" style="${position}" ${addAgendaSlotAttributes(date, minute)}></button>`
                : `<span class="arrangement-overview-slot${hourClass}" style="${position}" aria-hidden="true"></span>`;
            return cell;
        })).join("");
    const eventMarkup = overviewEvents.flatMap(({ events }, dateIndex) => events.map(event => {
        const startIndex = sortedTimes.indexOf(event.startMinutes);
        const endIndex = sortedTimes.indexOf(event.endMinutes);
        const startRow = (startIndex >= 0 ? startIndex : 0) + 3;
        const endRow = endIndex > startIndex ? endIndex + 3 : startRow + 1;
        const laneWidth = (100 / event.laneCount).toFixed(4);
        const laneOffset = (event.laneIndex * 100 / event.laneCount).toFixed(4);
        const card = renderScheduleEntry(event.entry, event.tone, item.id, canEditAgenda, item);
        const durationMinutes = event.endMinutes - event.startMinutes;
        const durationClass = getScheduleCompactClasses(durationMinutes);
        return `<div class="arrangement-schedule-event arrangement-schedule-overview-event${event.tone === null ? " arrangement-schedule-event--shared" : ""}${durationClass}" style="grid-column:${dateIndex + 2};grid-row:${startRow}/${endRow};--lane-width:${laneWidth}%;--lane-offset:${laneOffset}%;--event-z-index:${event.tone === null ? 1 : 2}">${card}</div>`;
    })).join("");
    const columns = `48px repeat(${dates.length}, minmax(128px, 1fr))`;
    return `<div class="arrangement-schedule-overview"><div class="arrangement-overview-scroll"><div class="arrangement-overview-grid" style="--overview-columns:${columns};--schedule-rows:${rowHeights.join(" ")}"><span class="arrangement-overview-time-heading" style="grid-column:1;grid-row:1 / 3">Tid</span>${dayHeaders}${dayAllDayRows}${timeLabels}${emptyCells}${eventMarkup}</div></div></div>`;
}

function renderArrangementSchedule(item) {
    const selectedDepartments = item.departments?.length ? item.departments : departments;
    const departmentCount = selectedDepartments.length;
    const canEditAgenda = isArrangementDetailEditable(item);
    if (!canEditAgenda && !item.agenda.length) return "";
    const showOverview = arrangementScheduleOverview.has(item.id);
    const getSharedSegments = excludedDepartments => {
        const segments = [];
        let segmentStart = -1;
        selectedDepartments.forEach((department, departmentIndex) => {
            const included = !excludedDepartments.includes(department);
            if (included && segmentStart < 0) segmentStart = departmentIndex;
            if (!included && segmentStart >= 0) {
                segments.push({ startColumn: segmentStart + 2, endColumn: departmentIndex + 2 });
                segmentStart = -1;
            }
        });
        if (segmentStart >= 0) segments.push({ startColumn: segmentStart + 2, endColumn: selectedDepartments.length + 2 });
        return segments;
    };
        const isTime = time => /^\d{2}:\d{2}$/.test(time || "");
    const addHour = time => {
        const [hours, minutes] = time.split(":").map(Number);
        const nextMinutes = hours * 60 + minutes + 60;
        return nextMinutes < 1440 ? `${String(Math.floor(nextMinutes / 60)).padStart(2, "0")}:${String(nextMinutes % 60).padStart(2, "0")}` : "";
    };
    const agendaStarts = item.agenda.map(entry => entry.time).filter(isTime).sort();
    const agendaEnds = item.agenda.map(entry => isTime(entry.end_time) && (!isTime(entry.time) || entry.end_time > entry.time) ? entry.end_time : isTime(entry.time) ? addHour(entry.time) : "").filter(isTime).sort();
    const scheduleStart = isTime(item.start_time) ? item.start_time : agendaStarts[0] || "09:00";
    const inferredEnd = agendaEnds.at(-1) || (agendaStarts.length ? addHour(scheduleStart) : "17:00");
    let scheduleEnd = isTime(item.end_time) ? item.end_time : inferredEnd || "17:00";
    if (scheduleEnd <= scheduleStart) scheduleEnd = addHour(scheduleStart) || "23:00";
    const allScheduleDates = arrangementDates(item.start_date, item.end_date);
    const scheduleDates = canEditAgenda
        ? allScheduleDates
        : allScheduleDates.filter(date => item.agenda.some(entry => entry.date === date));
    const scheduleDateCount = scheduleDates.length;
    const scheduleDateLabel = `${scheduleDateCount} ${scheduleDateCount === 1 ? "dag" : "dagar"}`;
    const scheduleEntryLabel = `${item.agenda.length} ${item.agenda.length === 1 ? "programpunkt" : "programpunkter"}`;
    const expandedDates = arrangementDayExpansion.get(item.id);
    const scheduleDays = scheduleDates.map(date => {
        const entries = item.agenda.filter(entry => entry.date === date);
        const dayIsOpen = expandedDates ? expandedDates.has(date) : false;
        const countLabel = entries.length === 1 ? "1 programpunkt" : `${entries.length} programpunkter`;
        const startTimes = entries.map(entry => entry.time).filter(isTime);
        const eventTimes = entries.flatMap(entry => {
            const startTime = isTime(entry.time) ? entry.time : "";
            const endTime = isTime(entry.end_time) && (!startTime || entry.end_time > startTime)
                ? entry.end_time
                : startTime ? addHour(startTime) : "";
            return [startTime, endTime];
        }).filter(isTime);
        const timedMinutes = startTimes.map(time => {
            const [hours, minutes] = time.split(":").map(Number);
            return hours * 60 + minutes;
        });
        const timelineMinutes = eventTimes.map(time => {
            const [hours, minutes] = time.split(":").map(Number);
            return hours * 60 + minutes;
        });
        const times = new Set(eventTimes);
        if (timedMinutes.length && timelineMinutes.length) {
            const firstHour = Math.floor(Math.min(...timedMinutes) / 60) * 60 + 60;
            const lastTime = Math.max(...timelineMinutes);
            for (let minute = firstHour; minute < lastTime; minute += 60) {
                times.add(`${String(Math.floor(minute / 60)).padStart(2, "0")}:00`);
            }
        }
        const sortedTimes = [...times].sort((left, right) => left.localeCompare(right));
        if (!entries.length) {
            times.add(scheduleStart);
            times.add(scheduleEnd);
            const startMinutes = Number(scheduleStart.slice(0, 2)) * 60 + Number(scheduleStart.slice(3));
            const endMinutes = Number(scheduleEnd.slice(0, 2)) * 60 + Number(scheduleEnd.slice(3));
            for (let minute = Math.floor(startMinutes / 60) * 60 + 60; minute <= endMinutes; minute += 60) {
                if (minute < 1440) times.add(`${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`);
            }
        }
        const timePoints = [...(entries.some(entry => !isTime(entry.time)) ? [""] : []), ...[...times].sort((left, right) => left.localeCompare(right))];
        const timeRowHeights = timePoints.map((time, index) => {
            if (!isTime(time)) return "48px";
            const nextTime = timePoints.slice(index + 1).find(isTime);
            if (!nextTime) return "48px";
            const currentMinutes = Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
            const nextMinutes = Number(nextTime.slice(0, 2)) * 60 + Number(nextTime.slice(3));
            return `${((nextMinutes - currentMinutes) * 48 / 60).toFixed(2)}px`;
        });
        const scheduleEvents = entries.flatMap(entry => {
            const startTime = isTime(entry.time) ? entry.time : "";
            const endTime = isTime(entry.end_time) && (!startTime || entry.end_time > startTime)
                ? entry.end_time
                : startTime ? addHour(startTime) : "";
            const sharedSegments = entry.shared !== false ? getSharedSegments(entry.excluded_departments || []) : [];
            const targets = entry.shared !== false
                ? sharedSegments.length ? [{ key: "shared", department: null, segments: sharedSegments }] : []
                : selectedDepartments.filter(department => entry.departments.includes(department)).map(department => ({ key: department, department }));
            const startMinutes = startTime ? Number(startTime.slice(0, 2)) * 60 + Number(startTime.slice(3)) : 0;
            const endMinutes = isTime(endTime)
                ? Number(endTime.slice(0, 2)) * 60 + Number(endTime.slice(3))
                : startTime ? startMinutes + 60 : 1440;
            return targets.map(target => ({
                entry,
                startTime,
                endTime,
                department: target.department,
                segments: target.segments,
                startMinutes,
                endMinutes,
                laneIndex: 0,
                laneCount: 1
            }));
        });
        const laneGroups = new Map();
        scheduleEvents.forEach(event => {
            const key = JSON.stringify([event.department || "shared", Boolean(event.startTime)]);
            if (!laneGroups.has(key)) laneGroups.set(key, []);
            laneGroups.get(key).push(event);
        });
        laneGroups.forEach(eventsInLane => {
            const sortedEvents = [...eventsInLane].sort((left, right) => left.startMinutes - right.startMinutes || left.endMinutes - right.endMinutes);
            let cluster = [];
            let clusterEnd = -1;
            const assignClusterLanes = () => {
                if (!cluster.length) return;
                const laneEnds = [];
                cluster.forEach(event => {
                    let laneIndex = laneEnds.findIndex(end => end <= event.startMinutes);
                    if (laneIndex < 0) {
                        laneIndex = laneEnds.length;
                        laneEnds.push(event.endMinutes);
                    } else {
                        laneEnds[laneIndex] = event.endMinutes;
                    }
                    event.laneIndex = laneIndex;
                });
                cluster.forEach(event => { event.laneCount = laneEnds.length; });
            };
            sortedEvents.forEach(event => {
                if (cluster.length && event.startMinutes >= clusterEnd) {
                    assignClusterLanes();
                    cluster = [];
                    clusterEnd = -1;
                }
                cluster.push(event);
                clusterEnd = Math.max(clusterEnd, event.endMinutes);
            });
            assignClusterLanes();
        });
        const timeLabels = timePoints.map((time, index) => {
            const label = time ? time.endsWith(":00") ? time : "" : "Heldag";
            const className = label ? "arrangement-schedule-time" : "arrangement-schedule-time-marker";
            const element = label ? "time" : "span";
            return `<${element} class="${className}" style="grid-column:1;grid-row:${index + 1}"${label ? "" : " aria-hidden=\"true\""}>${escapeArrangementHtml(label)}</${element}>`;
        }).join("");
        const emptyCells = timePoints.map((time, rowIndex) => selectedDepartments.map((department, departmentIndex) => {
            const timeLabel = time || "Heldag";
            const hourClass = isTime(time) && time.endsWith(":00") ? " arrangement-schedule-slot--hour" : "";
            const addAttributes = canEditAgenda
                ? `type="button" data-add-agenda data-add-agenda-arrangement="${escapeArrangementHtml(item.id)}" data-add-agenda-date="${escapeArrangementHtml(date)}" data-add-agenda-time="${escapeArrangementHtml(time)}" data-add-agenda-department="${escapeArrangementHtml(department)}" aria-label="Lägg till programpunkt ${escapeArrangementHtml(timeLabel)} för ${escapeArrangementHtml(department)}" title="Lägg till programpunkt"`
                : `type="button" disabled aria-hidden="true"`;
            return `<button ${addAttributes} class="arrangement-schedule-slot department-tone-${departments.indexOf(department)}${hourClass}" style="grid-column:${departmentIndex + 2};grid-row:${rowIndex + 1}"></button>`;
        }).join("")).join("");
        const eventMarkup = scheduleEvents.map(event => {
            const startIndex = timePoints.indexOf(event.startTime);
            const startRow = startIndex + 1;
            const endIndex = event.endTime ? timePoints.indexOf(event.endTime) : -1;
            const endRow = endIndex > startIndex ? endIndex + 1 : startRow + 1;
            const departmentIndex = event.department === null ? -1 : selectedDepartments.indexOf(event.department);
            const tone = event.department === null ? null : departments.indexOf(event.department);
            const laneWidth = (100 / event.laneCount).toFixed(4);
            const laneOffset = (event.laneIndex * 100 / event.laneCount).toFixed(4);
            const laneGap = 4;
            const width = event.laneCount > 1 ? `calc(${laneWidth}% - ${(laneGap * (event.laneCount - 1) / event.laneCount).toFixed(2)}px)` : "100%";
            const offset = event.laneIndex ? `calc(${laneOffset}% + ${(event.laneIndex * laneGap / event.laneCount).toFixed(2)}px)` : "0px";
            const card = renderScheduleEntry(event.entry, tone, item.id, isArrangementDetailEditable(item), item);
            const durationMinutes = event.endMinutes - event.startMinutes;
            const durationClass = `${durationMinutes > 60 ? " arrangement-schedule-event--multi-hour" : ""}${getScheduleCompactClasses(durationMinutes, Boolean(event.startTime))}`;
            const departmentSpan = event.department === null
                ? event.segments.reduce((total, segment) => total + segment.endColumn - segment.startColumn, 0)
                : Math.max(1, event.entry.departments.filter(department => selectedDepartments.includes(department)).length);
            const stackingOrder = 1000 - departmentSpan * 100 + (event.department === null ? 0 : 1);
            const segments = event.department === null ? event.segments : [{ startColumn: departmentIndex + 2, endColumn: departmentIndex + 3 }];
            const mainSegmentIndex = segments.reduce((largestIndex, segment, index) => segment.endColumn - segment.startColumn > segments[largestIndex].endColumn - segments[largestIndex].startColumn ? index : largestIndex, 0);
            return segments.map((segment, segmentIndex) => {
                const continuationClass = segmentIndex === mainSegmentIndex ? "" : " arrangement-schedule-event--continuation";
                return `<div class="arrangement-schedule-event${durationClass}${event.department === null ? " arrangement-schedule-event--shared" : ""}${continuationClass}" style="grid-column:${segment.startColumn}/${segment.endColumn};grid-row:${startRow}/${endRow};--lane-width:${width};--lane-offset:${offset};--event-z-index:${stackingOrder}">${card}</div>`;
            }).join("");
        }).join("");
        const headers = selectedDepartments.map(department => `<span class="arrangement-schedule-department department-tone-${departments.indexOf(department)}">${escapeArrangementHtml(department)}</span>`).join("");
        const showScheduleGrid = scheduleEvents.length > 0 || entries.length === 0;
        const grid = showScheduleGrid ? `<div class="arrangement-schedule-grid" style="--department-count:${departmentCount};--schedule-rows:${timeRowHeights.join(" ")}">${timeLabels}${emptyCells}${eventMarkup}</div>` : `<p class="arrangement-day-empty">Inga programpunkter den här dagen.</p>`;
        const participantSummary = getScheduleDayParticipantSummary(item, date);
        const participantCount = participantSummary ? `<small class="arrangement-day-participant-count">${escapeArrangementHtml(participantSummary)}</small>` : "";
        const sunTimes = renderSunTimesHtml(date, item);
        const metaSeparator = sunTimes ? '<span class="arrangement-day-meta-separator" aria-hidden="true">·</span>' : "";
        return `<details class="arrangement-day" data-arrangement-id="${escapeArrangementHtml(item.id)}" data-arrangement-date="${escapeArrangementHtml(date)}"${dayIsOpen ? " open" : ""}><summary class="arrangement-day-summary"><div class="arrangement-day-heading"><h3>${escapeArrangementHtml(formatArrangementDate(date))}</h3></div>${participantCount ? `<div class="arrangement-day-participant">${participantCount}</div>` : ""}<div class="arrangement-day-meta">${sunTimes}${metaSeparator}<span class="arrangement-day-agenda-count">${countLabel}</span></div></summary><div class="arrangement-day-content"><div class="arrangement-schedule-header"><span>Tid</span><div class="arrangement-schedule-columns" style="--department-count:${departmentCount}">${headers}</div></div>${grid}</div></details>`;
    }).join("");
    const isSchemaExpanded = arrangementSchemaExpansion.has(item.id);
    const viewControls = `<div class="arrangement-schedule-view-toggle" role="group" aria-label="Schemalayout"><button type="button" data-toggle-schedule-overview="${escapeArrangementHtml(item.id)}" data-schedule-view="days" aria-pressed="${!showOverview}">Dag för dag</button><button type="button" data-toggle-schedule-overview="${escapeArrangementHtml(item.id)}" data-schedule-view="overview" aria-pressed="${showOverview}">Helhetsschema</button></div>`;
    const scheduleContent = showOverview
        ? renderArrangementScheduleOverview(item, selectedDepartments, canEditAgenda)
        : `<div class="arrangement-schedule-days">${scheduleDays}</div>`;
    return `<details class="arrangement-schedule" data-arrangement-id="${escapeArrangementHtml(item.id)}"${isSchemaExpanded ? " open" : ""}><summary class="arrangement-section-summary"><strong>Schema</strong><span>${scheduleDateLabel} · ${scheduleEntryLabel}</span></summary><div class="arrangement-schedule-body">${viewControls}${scheduleContent}</div></details>`;
}

function getArrangementMealServingInfo(item, meal, plannedTotals = null) {
    const totals = plannedTotals || window.GTScoutParticipants.resolve(item, meal?.date, meal).totals;
    if (totals.hasCounts) return { count: totals.total, source: "planned", complete: totals.complete };

    const attendance = window.GTScoutArrangementAttendance;
    const attendanceIsAvailable = !isSharedArrangementView
        && !item.local_only
        && !item.archived_at
        && attendance?.canRead?.()
        && typeof attendance.get === "function"
        && !attendance.isLoading?.()
        && !attendance.getError?.();
    if (!attendanceIsAvailable) return null;

    const registeredCount = getEffectiveAgendaAttendees(getAgendaAttendanceData(item.id), meal?.id, meal?.date || "")
        .filter(person => person.status === "registered")
        .length;
    return registeredCount ? { count: registeredCount, source: "registered", complete: true } : null;
}

function getArrangementRecipeUrl(item, recipeId, meal = null) {
    const params = new URLSearchParams({ recipe: String(recipeId) });
    const servingInfo = getArrangementMealServingInfo(item, meal);
    if (servingInfo) params.set("servings", String(servingInfo.count));
    return `kokbok.html?${params}`;
}

function getArrangementShoppingUrl(item) {
    const params = new URLSearchParams({ shopping: item.id });
    const totals = getParticipantTotals(item.departments, item.participants);
    const servingInfo = getArrangementMealServingInfo(item, null, totals);
    if (servingInfo?.count > 0) params.set("servings", String(servingInfo.count));
    if (totals.hasCounts && !totals.complete) params.set("preliminary", "1");
    const shareToken = new URLSearchParams(window.location.search).get("share");
    if (shareToken) params.set("share", shareToken);
    return `kokbok.html?${params}`;
}

function renderArrangementMealSummary(item, canEdit = false) {
    const mealsByDate = new Map();
    (item.agenda || []).filter(entry => entry.kind === "meal")
        .sort((left, right) => left.date.localeCompare(right.date) || (left.time || "99:99").localeCompare(right.time || "99:99"))
        .forEach(entry => {
            const mealRecipes = [...new Set(getMealRecipeIds(entry)
                .map(id => getMealRecipeName(entry, id))
                .filter(Boolean))];
            const mealType = entry.meal_type || entry.title || "Måltid";
            const mealContents = mealRecipes.length
                ? mealRecipes.join(", ")
                : entry.meal_type && entry.title !== entry.meal_type ? entry.title : "";
            const mealName = mealContents ? `${mealType}: ${mealContents}` : mealType;
            if (!mealsByDate.has(entry.date)) mealsByDate.set(entry.date, []);
            mealsByDate.get(entry.date).push({ entry, name: mealName });
        });
    if (!mealsByDate.size && !canEdit) return "";
    const rows = [...mealsByDate].map(([date, meals]) =>
        `<section class="arrangement-meal-day"><h4><time datetime="${escapeArrangementHtml(date)}">${escapeArrangementHtml(formatArrangementDate(date))}</time></h4><ul>${meals.map(({ entry, name }) => {
            const mealLabel = escapeArrangementHtml(name);
            const effective = window.GTScoutParticipants.resolve(item, entry.date, entry);
            const totals = effective.totals;
            const servingInfo = getArrangementMealServingInfo(item, entry, totals);
            const servingLabel = servingInfo?.source === "registered"
                ? `${servingInfo.count} anmälda`
                : totals.total > 0
                    ? `${totals.total} deltagare${totals.complete ? "" : " (preliminärt)"}`
                    : "receptets grundantal";
            const recipeLinks = [...new Set(getMealRecipeIds(entry))].map(id => {
                const recipe = recipes.find(recipe => String(recipe.id) === id);
                const recipeName = getMealRecipeName(entry, id);
                return recipe ? `<a class="arrangement-meal-recipe-link" href="${escapeArrangementHtml(getArrangementRecipeUrl(item, id, entry))}" title="Visa ${escapeArrangementHtml(recipe.namn)} för ${escapeArrangementHtml(servingLabel)}">${escapeArrangementHtml(recipeName)}</a>` : "";
            }).filter(Boolean);
            const editRecipeMeal = canEdit && recipeLinks.length
                ? `<button class="btn-secondary arrangement-edit-details-icon arrangement-meal-edit" type="button" data-edit-agenda="${escapeArrangementHtml(entry.id)}" data-arrangement-id="${escapeArrangementHtml(item.id)}" aria-label="Redigera måltid: ${mealLabel}" title="Redigera eller ta bort måltid"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25ZM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83Z"/></svg></button>`
                : "";
            const mealContent = recipeLinks.length
                ? `<span>${escapeArrangementHtml(entry.meal_type || entry.title || "Måltid")}: ${recipeLinks.join(", ")}</span>${editRecipeMeal}`
                : canEdit
                ? `<button class="arrangement-meal-entry" type="button" data-edit-agenda="${escapeArrangementHtml(entry.id)}" data-arrangement-id="${escapeArrangementHtml(item.id)}" aria-label="Redigera måltid: ${mealLabel}" title="Redigera eller ta bort måltid">${mealLabel}</button>`
                : mealLabel;
            const allergyAttendees = !isSharedArrangementView && !item.local_only && !item.archived_at
                && window.GTScoutArrangementAttendance?.canRead?.()
                && !window.GTScoutArrangementAttendance?.isLoading?.()
                && !window.GTScoutArrangementAttendance?.getError?.()
                ? getEffectiveAgendaAttendees(getAgendaAttendanceData(item.id), entry.id, entry.date).filter(person => person.has_allergy)
                : [];
            const allergyNotice = renderArrangementMealAllergyNotice(allergyAttendees);
            const sourceLabel = effective.source === "meal" ? "Eget antal" : effective.source === "day" ? "Dagens antal" : "Arrangemangets antal";
            const countSummary = servingInfo?.source === "registered"
                ? `${servingInfo.count} anmälda`
                : totals.hasCounts
                    ? `${totals.total} deltagare · ${sourceLabel}${totals.complete ? "" : " · Preliminärt"}`
                    : "";
            return `<li>${mealContent}${allergyNotice}${countSummary ? `<small class="arrangement-meal-count">${countSummary}</small>` : ""}</li>`;
        }).join("")}</ul></section>`
    ).join("");
    const mealCount = [...mealsByDate.values()].reduce((count, meals) => count + meals.length, 0);
    const mealCountLabel = `${mealCount} ${mealCount === 1 ? "måltid" : "måltider"}`;
    const isOpen = !collapsedArrangementMeals.has(item.id);
    const mealContent = rows
        ? `<div class="arrangement-meal-summary-days">${rows}</div>`
        : `<p class="arrangement-meals-empty">Inga måltider planerade.</p>`;
    const addMealButton = canEdit
        ? `<button class="btn-secondary arrangement-meal-add" type="button" data-add-meal="${escapeArrangementHtml(item.id)}">+ Lägg till mat</button>`
        : "";
    const shoppingLink = mealCount
        ? `<a class="btn-secondary arrangement-shopping-link" href="${escapeArrangementHtml(getArrangementShoppingUrl(item))}" target="_blank" rel="noopener noreferrer">Inköpslista</a>`
        : "";
    return `<details class="arrangement-meal-summary" data-arrangement-id="${escapeArrangementHtml(item.id)}"${isOpen ? " open" : ""}><summary><h3>Måltider</h3><span>${mealCountLabel}</span></summary>${mealContent}<div class="arrangement-meal-actions">${shoppingLink}${addMealButton}</div></details>`;
}

function renderScheduleEntry(entry, departmentIndex = null, arrangementId = "", canEdit = false, arrangement = null) {
    const tone = departmentIndex === null ? "arrangement-schedule-item--shared" : `department-tone-${departmentIndex}`;
    const leadersOnly = entry.kind !== "meal" && Boolean(entry.leaders_only);
    const formattedTime = /^\d{2}:\d{2}$/.test(entry.time || "") ? `${Number(entry.time.slice(0, 2))}:${entry.time.slice(3)}` : "";
    const mealRecipes = entry.kind === "meal"
        ? [...new Set(getMealRecipeIds(entry).map(id => getMealRecipeName(entry, id)).filter(Boolean))]
        : [];
    const mealType = mealRecipes.length
        ? ` (${mealRecipes.map(escapeArrangementHtml).join(", ")})`
        : entry.kind === "meal" && entry.meal_type ? ` (${escapeArrangementHtml(entry.meal_type)})` : "";
    const title = `${formattedTime ? `${escapeArrangementHtml(formattedTime)}: ` : ""}${escapeArrangementHtml(entry.title)}${mealType}`;
    const audienceLabel = leadersOnly ? '<small class="arrangement-schedule-audience">Ledare</small>' : "";
    const responsible = entry.responsible ? `<small class="arrangement-schedule-responsible">Ansvarig: ${escapeArrangementHtml(entry.responsible)}</small>` : "";
    const notes = entry.notes ? `<small class="arrangement-schedule-notes" title="${escapeArrangementHtml(entry.notes)}">${escapeArrangementHtml(entry.notes)}</small>` : "";
    const gestureHandles = canEdit && parseScheduleTime(entry.time) !== null
        ? `<span class="arrangement-schedule-drag-handle" data-agenda-drag-handle title="Dra för att flytta starttiden" aria-hidden="true"></span><span class="arrangement-schedule-resize-handle" data-agenda-resize-handle title="Dra för att ändra längden" aria-hidden="true"></span>`
        : "";
    const participantSummary = arrangement ? getParticipantDeviationSummary(arrangement, entry.date, entry) : "";
    const attendanceData = arrangement && !isSharedArrangementView && !arrangement.local_only
        && window.GTScoutArrangementAttendance?.canRead?.() && !window.GTScoutArrangementAttendance?.isLoading?.()
        ? getAgendaAttendanceData(arrangement.id)
        : null;
    const namedAttendees = attendanceData ? getEffectiveAgendaAttendees(attendanceData, entry.id, entry.date) : [];
    const arrangementAttendees = attendanceData
        ? attendanceData.attendees.filter(person => person.scope !== "agenda" && person.status !== "declined" && isAttendingOnDate(person, entry.date))
        : [];
    const arrangementAttendeeStatuses = new Map(arrangementAttendees.map(person => [person.id, person.status]));
    const attendanceDiffers = namedAttendees.length !== arrangementAttendees.length
        || namedAttendees.some(person => arrangementAttendeeStatuses.get(person.id) !== person.status);
    const registeredAttendeeCount = namedAttendees.filter(person => person.status === "registered").length;
    const plannedAttendeeCount = namedAttendees.filter(person => person.status === "planned").length;
    const uncertainAttendeeCount = namedAttendees.filter(person => person.status === "uncertain").length;
    const attendeeSummary = attendanceDiffers ? [
        registeredAttendeeCount ? `${registeredAttendeeCount} anmälda` : "",
        plannedAttendeeCount ? `${plannedAttendeeCount} planerade` : "",
        uncertainAttendeeCount ? `${uncertainAttendeeCount} vet ej` : ""
    ].filter(Boolean).join(" · ") : "";
    const participantCount = [participantSummary, attendeeSummary].filter(Boolean).length
        ? `<small class="arrangement-schedule-participant-count">${escapeArrangementHtml([participantSummary, attendeeSummary].filter(Boolean).join(" · "))}</small>`
        : "";
    const accessibleParticipantSummary = [participantSummary, attendeeSummary].filter(Boolean).length
        ? ` · ${escapeArrangementHtml([participantSummary, attendeeSummary].filter(Boolean).join(" · "))}`
        : "";
    const actionLabel = entry.kind === "activity" ? "Redigera aktivitet" : entry.kind === "meal" ? "Redigera måltid" : "Redigera programpunkt";
    const actionAttributes = canEdit
        ? `data-edit-agenda="${escapeArrangementHtml(entry.id)}" data-arrangement-id="${escapeArrangementHtml(arrangementId)}" aria-label="${actionLabel}: ${escapeArrangementHtml(entry.title)}${accessibleParticipantSummary}" title="Klicka för att redigera. Dra i greppet för att flytta starttiden och i nederkanten för att ändra längden."`
        : `data-view-agenda="${escapeArrangementHtml(entry.id)}" data-arrangement-id="${escapeArrangementHtml(arrangementId)}" aria-label="Visa programpunkt: ${escapeArrangementHtml(entry.title)}${accessibleParticipantSummary}" title="Visa programpunktsdetaljer"`;
    return `<button type="button" class="arrangement-schedule-item ${tone}${leadersOnly ? " arrangement-schedule-item--leaders-only" : ""}" ${actionAttributes}><span class="arrangement-schedule-heading"><strong>${title}</strong>${audienceLabel}</span>${responsible}${participantCount}${notes}${gestureHandles}</button>`;
}

function getAgendaAttendanceData(arrangementId) {
    return window.GTScoutArrangementAttendance?.get?.(arrangementId) || { attendees: [], agenda_overrides: {} };
}

function syncAttendanceArrangements(nextArrangements) {
    const hold = agendaAttendanceSaveHold;
    const auth = window.GTScoutAuth;
    const keepRemote = hold && window.GTScoutArrangementAttendance?.canRead?.()
        && auth?.getUser?.()?.id === hold.userId && auth?.getState?.()?.karId === hold.karId;
    const attendanceArrangements = keepRemote
        ? nextArrangements.map(item => item.id === hold.arrangementId && item.local_only ? { ...item, local_only: false } : item)
        : nextArrangements;
    window.GTScoutArrangementAttendance?.setArrangements(attendanceArrangements);
}

function getAttendanceStatusLabels() {
    return { planned: "Planerad", registered: "Anmäld", declined: "Kan inte", uncertain: "Vet ej" };
}

function parseAttendanceImport(input) {
    const text = String(input || "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
    const records = [];
    let cells = [];
    let field = "";
    let line = 1;
    let rowLine = 1;
    let quoted = false;
    let afterQuote = false;
    const finishRow = () => {
        cells.push(field);
        if (cells.some(value => value.trim())) records.push({ line: rowLine, cells });
        cells = [];
        field = "";
        afterQuote = false;
    };
    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        if (quoted) {
            if (char === '"' && text[i + 1] === '"') {
                field += '"';
                i++;
            } else if (char === '"') {
                quoted = false;
                afterQuote = true;
            } else {
                field += char;
                if (char === "\n") line++;
            }
        } else if (char === "\t") {
            cells.push(field);
            field = "";
            afterQuote = false;
        } else if (char === "\n") {
            finishRow();
            rowLine = ++line;
        } else if (afterQuote) {
            return { rows: [], errors: [`Rad ${rowLine}: oväntad text efter ett avslutande citattecken.`] };
        } else if (char === '"' && !field) {
            quoted = true;
        } else {
            field += char;
        }
    }
    if (quoted) return { rows: [], errors: [`Rad ${rowLine}: ett citerat fält saknar avslutande citattecken.`] };
    finishRow();
    const normalize = value => value.trim().toLocaleLowerCase("sv");
    const header = ["namn", "grupp", "status", "kommentar", "allergi"];
    if (records.length
        && [3, 4, 5].includes(records[0].cells.length)
        && records[0].cells.every((cell, index) => normalize(cell) === header[index])) {
        records.shift();
    }
    const groups = [...departments, "Funktionär", "Förälder", "Gäst"];
    const statuses = getAttendanceStatusLabels();
    const rows = records.map(record => {
        const values = record.cells.map(value => value.trim());
        const [name = "", group = "", status = "", comment = "", allergy = ""] = values;
        const department = groups.find(value => normalize(value) === normalize(group));
        const statusCode = Object.keys(statuses).find(value => normalize(statuses[value]) === normalize(status));
        const errors = [];
        if (values.length < 3 || values.length > 5) errors.push("Ange tre, fyra eller fem kolumner.");
        if (!name) errors.push("Namn saknas.");
        else if (name.length > 120) errors.push("Namnet får vara högst 120 tecken.");
        if (!department) errors.push(group ? `Okänd grupp: ${group}.` : "Grupp saknas.");
        if (!statusCode) errors.push(status ? `Okänd status: ${status}.` : "Status saknas.");
        if (comment.length > 2000) errors.push("Kommentaren får vara högst 2000 tecken.");
        if (allergy.length > 500) errors.push("Allergin får vara högst 500 tecken.");
        return { line: record.line, name, group, department, status, statusCode, comment, allergy, errors };
    });
    return { rows, errors: rows.length ? [] : ["Klistra in minst en deltagare."] };
}

function getAttendanceDates(item) {
    return item?.start_date && item?.end_date
        ? arrangementDates(item.start_date, item.end_date)
        : [];
}

function getSelectedAttendanceDates(person, item) {
    const dates = getAttendanceDates(item);
    return Array.isArray(person.attendance_dates)
        ? dates.filter(date => person.attendance_dates.includes(date))
        : dates;
}

function isAttendingOnDate(person, date) {
    return !date || !Array.isArray(person.attendance_dates) || person.attendance_dates.includes(date);
}

function formatAttendanceDateLabel(dates, item) {
    const availableDates = getAttendanceDates(item);
    if (!Array.isArray(dates) || dates.length === availableDates.length) return "Alla dagar";
    if (!dates.length) return "Inga dagar";
    return dates.map(date => new Intl.DateTimeFormat("sv-SE", {
        weekday: "short", day: "numeric", month: "short"
    }).format(new Date(`${date}T12:00:00`))).join(", ");
}

function renderAttendanceDateChoices(item, selectedDates, attribute) {
    const dates = getAttendanceDates(item);
    if (dates.length < 2) return "";
    const effectiveDates = Array.isArray(selectedDates) ? selectedDates : dates;
    const selected = new Set(effectiveDates);
    const dateLabel = formatAttendanceDateLabel(effectiveDates, item);
    const open = effectiveDates.length !== dates.length;
    return `<details class="arrangement-attendance-date-picker"${open ? " open" : ""}><summary><span class="visually-hidden">Närvaro: </span><span data-attendance-date-label>${escapeArrangementHtml(dateLabel)}</span></summary><div class="arrangement-attendance-date-picker-content"><div class="arrangement-attendance-date-options">${dates.map(date =>
        `<label><input type="checkbox" ${attribute}="${escapeArrangementHtml(date)}"${selected.has(date) ? " checked" : ""}><span>${escapeArrangementHtml(formatArrangementDate(date))}</span></label>`
    ).join("")}</div><button class="btn-secondary" type="button" data-select-all-attendance-days>Alla dagar</button></div></details>`;
}

function getEffectiveAgendaAttendees(data, entryId, entryDate = "") {
    const override = data.agenda_overrides?.[entryId] || { included_ids: [], excluded_ids: [] };
    const included = new Set(override.included_ids || []);
    const excluded = new Set(override.excluded_ids || []);
    const arrangementAttendees = data.attendees.filter(person => person.scope !== "agenda")
        .filter(person => isAttendingOnDate(person, entryDate))
        .filter(person => included.has(person.id) || (!excluded.has(person.id) && person.status !== "declined"));
    const agendaAttendees = data.attendees.filter(person => person.scope === "agenda" && person.agenda_id === entryId && person.status !== "declined");
    return [...arrangementAttendees, ...agendaAttendees];
}

function renderArrangementMealAllergyNotice(attendees) {
    if (!attendees.length) return "";
    const people = attendees.map(person =>
        `${escapeArrangementHtml(person.name)}: ${escapeArrangementHtml(person.allergy_details || "Allergi ej specificerad")}`
    ).join("; ");
    return `<small class="arrangement-meal-allergy"><strong>MATALLERGI</strong> · ${people}</small>`;
}

function renderArrangementAttendance(item, canEditDetails) {
    const attendance = window.GTScoutArrangementAttendance;
    if (isSharedArrangementView || !attendance?.canRead?.()) return "";
    if (item.local_only) {
        return `<div class="arrangement-attendance-unavailable">Namngivna deltagare blir tillgängliga när arrangemanget är sparat i databasen.</div>`;
    }
    if (attendance.isLoading?.()) {
        return `<details class="arrangement-attendance-summary" data-arrangement-id="${escapeArrangementHtml(item.id)}"${expandedAttendanceIds.has(item.id) ? " open" : ""}><summary class="arrangement-section-summary"><strong>Anmälda</strong><span>Hämtar deltagarlistan...</span></summary></details>`;
    }
    if (attendance.getError?.()) {
        return `<details class="arrangement-attendance-summary" data-arrangement-id="${escapeArrangementHtml(item.id)}"${expandedAttendanceIds.has(item.id) ? " open" : ""}><summary class="arrangement-section-summary"><strong>Anmälda</strong><span>Kunde inte läsa</span></summary><p class="arrangement-attendance-error">Kunde inte läsa deltagarlistan: ${escapeArrangementHtml(attendance.getError())}</p></details>`;
    }
    const data = getAgendaAttendanceData(item.id);
    const attendees = data.attendees.filter(person => person.scope !== "agenda");
    const plannedCount = attendees.filter(person => person.status === "planned").length;
    const registeredCount = attendees.filter(person => person.status === "registered").length;
    const declinedCount = attendees.filter(person => person.status === "declined").length;
    const uncertainCount = attendees.filter(person => person.status === "uncertain").length;
    const summary = attendees.length
        ? [
            plannedCount ? `${plannedCount} planerade` : "",
            registeredCount ? `${registeredCount} anmälda` : "",
            declinedCount ? `${declinedCount} kan inte` : "",
            uncertainCount ? `${uncertainCount} vet ej` : ""
        ].filter(Boolean).join(" · ")
        : "Valfritt · namngivna deltagare";
    const canEdit = canEditDetails && attendance.canWrite?.();
    const statusLabels = getAttendanceStatusLabels();
    const attendeeDepartments = [...departments, "Funktionär", "Förälder", "Gäst"];
    const renderDepartmentOptions = selected => attendeeDepartments.map(department =>
        `<option value="${escapeArrangementHtml(department)}"${department === selected ? " selected" : ""}>${escapeArrangementHtml(department)}</option>`
    ).join("");
    attendees.sort((left, right) =>
        left.department.localeCompare(right.department, "sv")
        || (statusLabels[left.status] || statusLabels.planned).localeCompare(statusLabels[right.status] || statusLabels.planned, "sv")
    );
    const rows = attendees.length ? attendees.map(person => {
        const rowKey = `${item.id}:${person.id}`;
        const candidate = attendanceDrafts.get(rowKey);
        const draft = canEdit && candidate
            && candidate.userId === window.GTScoutAuth?.getUser?.()?.id
            && candidate.karId === window.GTScoutAuth?.getState?.()?.karId ? candidate : null;
        const values = draft?.values || getAttendancePersonValues(person, item);
        const status = statusLabels[values.status] || statusLabels.planned;
        const attendanceDateLabel = formatAttendanceDateLabel(values.attendance_dates, item);
        const allergySummary = values.allergy.trim()
            ? `MATALLERGI · ${!draft && person.has_allergy && !person.allergy_details ? "Ej specificerad" : values.allergy.trim()}`
            : "";
        const fields = `<span class="arrangement-attendee-fields"><strong>${escapeArrangementHtml(person.name)}${canEdit ? `<span class="arrangement-attendee-dirty" data-attendance-dirty${draft ? "" : " hidden"}> · Osparad</span>` : ""}</strong><span${canEdit ? " data-attendance-department-preview" : ""}>${escapeArrangementHtml(values.department)}</span><span${canEdit ? " data-attendance-status-preview" : ""}>${status}</span><span class="arrangement-attendee-date-preview"${canEdit ? " data-attendance-date-preview" : ""}>${escapeArrangementHtml(attendanceDateLabel)}</span><span class="arrangement-attendee-comment-text"${canEdit ? " data-attendance-comment-preview" : ""}>${escapeArrangementHtml(values.comment)}</span><span class="arrangement-attendee-allergy" data-attendance-allergy-preview>${escapeArrangementHtml(allergySummary)}</span></span>`;
        if (!canEdit) {
            return `<li class="arrangement-attendee-readonly"><details class="arrangement-attendee-readonly-detail"><summary>${fields}</summary></details></li>`;
        }
        const controls = `<div class="arrangement-attendee-name-field"><span class="visually-hidden">Namn</span><strong>${escapeArrangementHtml(person.name)}</strong></div><label class="arrangement-attendee-group"><span class="visually-hidden">Grupp</span><select data-attendance-department>${renderDepartmentOptions(values.department)}</select></label><label class="arrangement-attendee-status"><span class="visually-hidden">Status</span><select data-attendance-status>${Object.entries(statusLabels).map(([value, label]) => `<option value="${value}"${values.status === value ? " selected" : ""}>${label}</option>`).join("")}</select></label>${renderAttendanceDateChoices(item, values.attendance_dates, "data-attendance-date")}<label class="arrangement-attendee-comment"><span class="visually-hidden">Kommentar</span><textarea rows="2" maxlength="2000" data-attendance-comment>${escapeArrangementHtml(values.comment)}</textarea></label><label class="arrangement-attendee-allergy"><span class="visually-hidden">Eventuell Allergi</span><textarea rows="2" maxlength="500" data-attendance-allergy-details>${escapeArrangementHtml(values.allergy)}</textarea></label><div class="arrangement-attendee-actions-row"><button class="arrangement-attendee-remove" type="button" data-remove-attendee="${escapeArrangementHtml(person.id)}">Ta bort</button><div class="arrangement-attendee-save-actions${draft ? "" : " hidden"}" data-attendance-row-actions><button class="btn-primary" type="button" data-save-attendee>Spara</button><button class="btn-secondary" type="button" data-undo-attendee>Ångra</button></div></div><p class="arrangement-attendance-status arrangement-attendee-row-status" data-attendance-row-status role="status" aria-live="polite"></p>`;
        return `<details class="arrangement-attendee-row" data-attendance-row data-person-id="${escapeArrangementHtml(person.id)}"${expandedAttendanceRowIds.has(rowKey) ? " open" : ""}><summary>${fields}</summary><div class="arrangement-attendee-row-details">${controls}</div></details>`;
    }).join("") : `<p class="arrangement-attendance-empty">Inga namngivna deltagare. Arrangemangets antal kan fortsätta användas som vanligt.</p>`;
    const list = attendees.length
        ? `<div class="arrangement-attendance-list-scroll" role="region" aria-label="Deltagarlista, rulla åt sidan för fler kolumner" tabindex="0"><div class="arrangement-attendance-list-content"><div class="arrangement-attendance-list-heading" aria-hidden="true"><span>Namn</span><span>Grupp</span><span>Status</span><span>Dagar</span><span>Kommentar</span><span>Matallergi</span></div>${canEdit ? `<div class="arrangement-attendance-list">${rows}</div>` : `<ul class="arrangement-attendance-readonly-list" role="list">${rows}</ul>`}</div></div>`
        : rows;
    const defaultDepartment = item.departments?.[0] || "Spårare";
    const departmentOptions = renderDepartmentOptions(defaultDepartment);
    const statusOptions = Object.entries(statusLabels).map(([value, label]) =>
        `<option value="${value}"${value === "planned" ? " selected" : ""}>${label}</option>`
    ).join("");
    const searchField = canEdit && window.GTScoutAuth?.canReadScouts?.()
        ? `<div class="arrangement-attendance-search"><label><span>Sök i scoutregistret</span><input type="search" maxlength="80" autocomplete="off" data-attendance-scout-search placeholder="Sök på namn"></label><div class="arrangement-attendance-search-results" data-attendance-search-results role="status" aria-live="polite"></div></div>`
        : "";
    const editor = canEdit
        ? `<div class="arrangement-attendance-editor">${list}<div class="arrangement-attendance-actions"><button class="btn-secondary" type="button" data-open-attendance-import>Klistra in flera</button></div>${searchField}<form class="arrangement-attendance-add-form" data-attendance-add-form><h4>Lägg till deltagare</h4><div class="arrangement-attendance-add-fields"><label><span>Namn</span><input type="text" maxlength="120" data-attendance-manual-name required></label><label><span>Grupp</span><select data-attendance-manual-department>${departmentOptions}</select></label><label><span>Status</span><select data-attendance-manual-status>${statusOptions}</select></label>${renderAttendanceDateChoices(item, getAttendanceDates(item), "data-attendance-date")}<label><span>Kommentar (valfritt)</span><textarea rows="2" maxlength="2000" data-attendance-manual-comment></textarea></label><label><span>Eventuell Allergi</span><textarea rows="2" maxlength="500" data-attendance-allergy-details></textarea></label></div><div class="arrangement-attendance-add-actions"><button class="btn-secondary" type="button" data-add-manual-attendee>Lägg till deltagare</button></div></form><p class="arrangement-attendance-status" data-attendance-status-message role="status" aria-live="polite"></p></div>`
        : list;
    return `<details class="arrangement-attendance-summary" data-arrangement-id="${escapeArrangementHtml(item.id)}"${expandedAttendanceIds.has(item.id) ? " open" : ""}><summary class="arrangement-section-summary"><strong>Anmälda</strong><span>${escapeArrangementHtml(summary)}</span></summary><div class="arrangement-attendance-content">${editor}</div></details>`;
}

function getAttendancePersonValues(person, item = null) {
    return {
        department: person.department,
        status: person.status,
        comment: person.comment || "",
        allergy: person.has_allergy ? person.allergy_details || "Allergi ej specificerad" : "",
        attendance_dates: getSelectedAttendanceDates(person, item)
    };
}

function readAttendanceDates(container, item) {
    const inputs = [...(container?.querySelectorAll("[data-attendance-date]") || [])];
    return inputs.length
        ? inputs.filter(input => input.checked).map(input => input.dataset.attendanceDate)
        : getAttendanceDates(item);
}

function readAttendanceRowValues(row, item) {
    return {
        department: row.querySelector("[data-attendance-department]").value,
        status: row.querySelector("[data-attendance-status]").value,
        comment: row.querySelector("[data-attendance-comment]").value,
        allergy: row.querySelector("[data-attendance-allergy-details]").value,
        attendance_dates: readAttendanceDates(row, item)
    };
}

function sameAttendanceValues(left, right) {
    return left.department === right.department && left.status === right.status
        && left.comment === right.comment && left.allergy === right.allergy
        && left.attendance_dates.join(",") === right.attendance_dates.join(",");
}

function captureAttendanceRowDraft(item, row) {
    const person = getAgendaAttendanceData(item.id).attendees.find(candidate =>
        candidate.id === row.dataset.personId && candidate.scope !== "agenda");
    const userId = window.GTScoutAuth?.getUser?.()?.id;
    const karId = window.GTScoutAuth?.getState?.()?.karId;
    const status = row.querySelector("[data-attendance-row-status]");
    if (!person || !userId || !karId || !window.GTScoutArrangementAttendance?.canWrite?.()) {
        if (status) status.textContent = "Deltagaren kan inte ändras. Kontrollera inloggningen och försök igen.";
        return;
    }
    const key = `${item.id}:${person.id}`;
    const previous = attendanceDrafts.get(key);
    const original = previous?.userId === userId && previous.karId === karId
        ? previous.original : getAttendancePersonValues(person, item);
    const values = readAttendanceRowValues(row, item);
    const dirty = !sameAttendanceValues(values, original) || attendanceSavingRowKey === key;
    if (dirty) attendanceDrafts.set(key, { original, values, userId, karId });
    else attendanceDrafts.delete(key);
    row.querySelector("[data-attendance-row-actions]").classList.toggle("hidden", !dirty);
    row.querySelector("[data-attendance-dirty]").hidden = !dirty;
    if (status) status.textContent = "";
    updateArrangementAttendeePreview(row, item);
}

function undoAttendanceRow(item, row) {
    const key = `${item.id}:${row.dataset.personId}`;
    const draft = attendanceDrafts.get(key);
    if (!draft) return;
    const person = getAgendaAttendanceData(item.id).attendees.find(candidate =>
        candidate.id === row.dataset.personId && candidate.scope !== "agenda");
    if (!person) {
        attendanceDrafts.delete(key);
        expandedAttendanceRowIds.delete(key);
        renderArrangements();
        return;
    }
    const values = getAttendancePersonValues(person, item);
    row.querySelector("[data-attendance-department]").value = values.department;
    row.querySelector("[data-attendance-status]").value = values.status;
    row.querySelector("[data-attendance-comment]").value = values.comment;
    row.querySelector("[data-attendance-allergy-details]").value = values.allergy;
    row.querySelectorAll("[data-attendance-date]").forEach(input => {
        input.checked = values.attendance_dates.includes(input.dataset.attendanceDate);
    });
    attendanceDrafts.delete(key);
    row.querySelector("[data-attendance-row-actions]").classList.add("hidden");
    row.querySelector("[data-attendance-dirty]").hidden = true;
    const status = row.querySelector("[data-attendance-row-status]");
    if (status) status.textContent = "Ändringarna har ångrats.";
    updateArrangementAttendeePreview(row, item);
}

function updateArrangementAttendeePreview(row, item) {
    const department = row.querySelector("[data-attendance-department]");
    const departmentPreview = row.querySelector("[data-attendance-department-preview]");
    const status = row.querySelector("[data-attendance-status]");
    const statusPreview = row.querySelector("[data-attendance-status-preview]");
    const comment = row.querySelector("[data-attendance-comment]");
    const commentPreview = row.querySelector("[data-attendance-comment-preview]");
    const allergyDetails = row.querySelector("[data-attendance-allergy-details]");
    const allergyPreview = row.querySelector("[data-attendance-allergy-preview]");
    const attendanceDates = row.querySelector("[data-attendance-date-preview]");
    const choiceLabel = row.querySelector("[data-attendance-date-label]");
    if (departmentPreview && department?.selectedOptions[0]) departmentPreview.textContent = department.selectedOptions[0].textContent;
    if (statusPreview && status?.selectedOptions[0]) statusPreview.textContent = status.selectedOptions[0].textContent;
    if (commentPreview && comment) commentPreview.textContent = comment.value;
    if (allergyPreview) allergyPreview.textContent = allergyDetails?.value.trim()
        ? `MATALLERGI · ${allergyDetails.value.trim()}`
        : "";
    if (attendanceDates || choiceLabel) {
        const dateLabel = formatAttendanceDateLabel(readAttendanceDates(row, item), item);
        if (attendanceDates) attendanceDates.textContent = dateLabel;
        if (choiceLabel) choiceLabel.textContent = dateLabel;
    }
}

async function saveArrangementAttendance(card, item, data, message, errorTarget = null, onSaved = null) {
    const status = card.querySelector("[data-attendance-status-message]");
    const personId = errorTarget?.closest?.("[data-attendance-row]")?.dataset.personId;
    if (!window.GTScoutArrangementAttendance?.canWrite?.() || !isArrangementDetailEditable(item)) {
        if (errorTarget || status) (errorTarget || status).textContent = "Aktivera redigering för att ändra deltagarlistan.";
        return false;
    }
    if (attendanceSaveInFlight) {
        if (errorTarget || status) (errorTarget || status).textContent = "En ändring sparas redan. Försök igen när den är klar.";
        return false;
    }
    attendanceSaveInFlight = true;
    if (errorTarget || status) (errorTarget || status).textContent = "Sparar...";
    try {
        await window.GTScoutArrangementAttendance.save(item.id, data);
        onSaved?.();
        expandedParticipantOverviewIds.add(item.id);
        expandedAttendanceIds.add(item.id);
        renderArrangements();
        const updatedCard = [...arrangementsGrid.querySelectorAll(".arrangement-card")]
            .find(element => element.dataset.arrangementId === item.id);
        const updatedStatus = updatedCard?.querySelector("[data-attendance-status-message]");
        if (updatedStatus) updatedStatus.textContent = message;
        if (message === "Deltagaren har lagts till.") {
            updatedCard?.querySelector("[data-attendance-manual-name]")?.focus();
        }
        return true;
    } catch (error) {
        let target = errorTarget || status;
        if (target?.isConnected === false) {
            const updatedCard = [...arrangementsGrid.querySelectorAll(".arrangement-card")]
                .find(element => element.dataset.arrangementId === item.id);
            const updatedRow = [...(updatedCard?.querySelectorAll("[data-attendance-row]") || [])]
                .find(element => element.dataset.personId === personId);
            target = updatedRow?.querySelector("[data-attendance-row-status]")
                || updatedCard?.querySelector("[data-attendance-status-message]");
        }
        const message = error.message || "Kunde inte spara deltagarlistan.";
        if (target) target.textContent = message;
        else showArrangementToast(message, "error");
        return false;
    } finally {
        attendanceSaveInFlight = false;
    }
}

async function saveAttendanceRow(card, item, row) {
    const key = `${item.id}:${row.dataset.personId}`;
    const draft = attendanceDrafts.get(key);
    const status = row.querySelector("[data-attendance-row-status]");
    if (attendanceSaveInFlight) {
        if (status) status.textContent = "En ändring sparas redan. Försök igen när den är klar.";
        return false;
    }
    const auth = window.GTScoutAuth;
    if (!draft || draft.userId !== auth?.getUser?.()?.id || draft.karId !== auth?.getState?.()?.karId) {
        if (status) status.textContent = "Ändringarna kunde inte hittas. Kontrollera inloggningen.";
        return false;
    }
    const data = getAgendaAttendanceData(item.id);
    const index = data.attendees.findIndex(person => person.id === row.dataset.personId && person.scope !== "agenda");
    if (index < 0) {
        if (status) status.textContent = "Deltagaren finns inte längre i listan.";
        return false;
    }
    if (!sameAttendanceValues(getAttendancePersonValues(data.attendees[index], item), draft.original)) {
        if (status) status.textContent = "Deltagaren har ändrats sedan redigeringen började. Ångra för att visa de sparade uppgifterna.";
        return false;
    }
    const values = { ...draft.values };
    if (!values.attendance_dates.length && values.status !== "declined") {
        if (status) status.textContent = "Välj minst en dag eller ändra status till Kan inte.";
        return false;
    }
    const allergy = values.allergy.trim();
    data.attendees[index] = {
        ...data.attendees[index],
        department: values.department,
        status: values.status,
        comment: values.comment,
        has_allergy: Boolean(allergy),
        allergy_details: allergy,
        attendance_dates: values.attendance_dates.length === getAttendanceDates(item).length
            ? null
            : values.attendance_dates
    };
    const buttons = row.querySelectorAll("[data-save-attendee], [data-undo-attendee], [data-remove-attendee]");
    buttons.forEach(button => { button.disabled = true; });
    attendanceSavingRowKey = key;
    try {
        const saved = await saveArrangementAttendance(card, item, data, "Deltagaren har sparats.", status, () => {
            const current = attendanceDrafts.get(key);
            if (!current) return;
            if (sameAttendanceValues(current.values, values)) {
                attendanceDrafts.delete(key);
                expandedAttendanceRowIds.delete(key);
            } else {
                const savedPerson = getAgendaAttendanceData(item.id).attendees.find(person => person.id === row.dataset.personId);
                if (savedPerson) current.original = getAttendancePersonValues(savedPerson, item);
            }
        });
        if (saved) {
            showArrangementToast("Deltagaren har sparats.");
            const updatedCard = [...arrangementsGrid.querySelectorAll(".arrangement-card")]
                .find(element => element.dataset.arrangementId === item.id);
            const updatedRow = [...(updatedCard?.querySelectorAll("[data-attendance-row]") || [])]
                .find(element => element.dataset.personId === row.dataset.personId);
            updatedRow?.querySelector("summary")?.focus();
        }
        return saved;
    } finally {
        attendanceSavingRowKey = null;
        const current = attendanceDrafts.get(key);
        if (current && sameAttendanceValues(current.values, current.original)) {
            attendanceDrafts.delete(key);
            const updatedCard = [...arrangementsGrid.querySelectorAll(".arrangement-card")]
                .find(element => element.dataset.arrangementId === item.id);
            const updatedRow = [...(updatedCard?.querySelectorAll("[data-attendance-row]") || [])]
                .find(element => element.dataset.personId === row.dataset.personId);
            updatedRow?.querySelector("[data-attendance-row-actions]")?.classList.add("hidden");
            const dirty = updatedRow?.querySelector("[data-attendance-dirty]");
            if (dirty) dirty.hidden = true;
        }
        buttons.forEach(button => { button.disabled = false; });
    }
}

function createArrangementUuid() {
    const cryptoApi = window.crypto;
    if (typeof cryptoApi.randomUUID === "function") return cryptoApi.randomUUID();
    if (typeof cryptoApi.getRandomValues !== "function") {
        throw new Error("Webbläsaren kan inte skapa ett säkert ID för deltagaren.");
    }
    const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = [...bytes].map(value => value.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function updateAttendanceImportPreview() {
    const text = document.getElementById("attendanceImportText").value;
    const status = document.getElementById("attendanceImportStatus");
    const preview = document.getElementById("attendanceImportPreview");
    const button = document.getElementById("saveAttendanceImport");
    if (!text.trim()) {
        status.textContent = "";
        preview.innerHTML = "";
        button.disabled = true;
        return { rows: [], errors: ["Klistra in minst en deltagare."] };
    }
    const result = parseAttendanceImport(text);
    const invalid = result.rows.filter(row => row.errors.length).length;
    const errors = [...result.errors, ...(invalid ? [`${invalid} ${invalid === 1 ? "rad behöver" : "rader behöver"} rättas innan import.`] : [])];
    status.textContent = errors.length ? errors.join(" ") : `${result.rows.length} deltagare är redo att läggas till.`;
    button.disabled = errors.length > 0;
    preview.innerHTML = result.rows.length
        ? `<div class="attendance-import-preview"><table><caption>Förhandsgranskning av inklistrade deltagare</caption><thead><tr><th>Rad</th><th>Namn</th><th>Grupp</th><th>Status</th><th>Kommentar</th><th>Allergi</th><th>Fel</th></tr></thead><tbody>${result.rows.map(row => `<tr><td>${row.line}</td><td>${escapeArrangementHtml(row.name)}</td><td>${escapeArrangementHtml(row.department || row.group)}</td><td>${escapeArrangementHtml(getAttendanceStatusLabels()[row.statusCode] || row.status)}</td><td>${escapeArrangementHtml(row.comment)}</td><td>${escapeArrangementHtml(row.allergy)}</td><td class="attendance-import-errors">${escapeArrangementHtml(row.errors.join(" "))}</td></tr>`).join("")}</tbody></table></div>`
        : "";
    return result;
}

function openAttendanceImport(item, card, trigger) {
    if (attendanceImportSaving) return;
    const auth = window.GTScoutAuth;
    const userId = auth?.getUser?.()?.id;
    const karId = auth?.getState?.()?.karId;
    if (!userId || !karId || !window.GTScoutArrangementAttendance?.canWrite?.() || !isArrangementDetailEditable(item)) {
        const status = card.querySelector("[data-attendance-status-message]");
        if (status) status.textContent = "Aktivera redigering för att ändra deltagarlistan.";
        return;
    }
    attendanceImportContext = { arrangementId: item.id, card, trigger, userId, karId };
    document.getElementById("attendanceImportText").value = "";
    updateAttendanceImportPreview();
    [...document.body.children].filter(element => element !== attendanceImportModal && element.tagName !== "SCRIPT").forEach(element => {
        attendanceImportInertState.set(element, element.inert);
        element.inert = true;
    });
    attendanceImportModal.classList.remove("hidden");
    document.getElementById("attendanceImportText").focus();
}

function closeAttendanceImport(force = false) {
    if (attendanceImportSaving && !force) return;
    const context = attendanceImportContext;
    attendanceImportModal.classList.add("hidden");
    attendanceImportContext = null;
    document.getElementById("attendanceImportText").value = "";
    document.getElementById("attendanceImportPreview").innerHTML = "";
    document.getElementById("attendanceImportStatus").textContent = "";
    attendanceImportInertState.forEach((inert, element) => { element.inert = inert; });
    attendanceImportInertState.clear();
    if (!force && context) {
        const updatedCard = [...arrangementsGrid.querySelectorAll(".arrangement-card")]
            .find(element => element.dataset.arrangementId === context.arrangementId);
        (context.trigger?.isConnected ? context.trigger : updatedCard?.querySelector("[data-open-attendance-import]"))?.focus();
    }
}

async function submitAttendanceImport() {
    const context = attendanceImportContext;
    const status = document.getElementById("attendanceImportStatus");
    if (!context || attendanceImportSaving) return;
    const result = updateAttendanceImportPreview();
    if (result.errors.length || result.rows.some(row => row.errors.length)) return;
    const auth = window.GTScoutAuth;
    if (auth?.getUser?.()?.id !== context.userId || auth?.getState?.()?.karId !== context.karId) {
        closeAttendanceImport(true);
        return;
    }
    const item = arrangements.find(arrangement => arrangement.id === context.arrangementId);
    if (!item || !context.card.isConnected) {
        status.textContent = "Deltagarlistan har uppdaterats. Stäng dialogen och öppna den igen innan du försöker på nytt.";
        return;
    }
    let additions;
    try {
        additions = result.rows.map(row => ({
            id: createArrangementUuid(), scout_id: null, name: row.name, department: row.department,
            status: row.statusCode, comment: row.comment, has_allergy: Boolean(row.allergy),
            allergy_details: row.allergy, attendance_dates: null, scope: "arrangement", agenda_id: ""
        }));
    } catch (error) {
        status.textContent = error.message || "Kunde inte skapa ID för deltagarna.";
        return;
    }
    const data = getAgendaAttendanceData(item.id);
    data.attendees.push(...additions);
    attendanceImportSaving = true;
    const controls = attendanceImportForm.querySelectorAll("button, textarea");
    controls.forEach(control => { control.disabled = true; });
    status.textContent = "Sparar deltagarna...";
    try {
        const saved = await saveArrangementAttendance(context.card, item, data, `${additions.length} deltagare har lagts till.`, status);
        if (saved && attendanceImportContext === context) {
            closeAttendanceImport(true);
            const updatedCard = [...arrangementsGrid.querySelectorAll(".arrangement-card")]
                .find(element => element.dataset.arrangementId === context.arrangementId);
            updatedCard?.querySelector("[data-open-attendance-import]")?.focus();
        }
    } finally {
        attendanceImportSaving = false;
        controls.forEach(control => { control.disabled = false; });
        if (attendanceImportContext === context) {
            const button = document.getElementById("saveAttendanceImport");
            button.disabled = false;
            button.focus();
        }
    }
}

async function addManualArrangementAttendee(form, card, item) {
    const nameInput = form?.querySelector("[data-attendance-manual-name]");
    const name = nameInput?.value.trim();
    if (!item || !card || !name) {
        nameInput?.focus();
        return;
    }
    let id;
    try {
        id = createArrangementUuid();
    } catch (error) {
        const status = card.querySelector("[data-attendance-status-message]");
        if (status) status.textContent = error.message || "Kunde inte skapa ett ID för deltagaren.";
        return;
    }
    const data = getAgendaAttendanceData(item.id);
    const attendanceDates = readAttendanceDates(form, item);
    const statusCode = form.querySelector("[data-attendance-manual-status]")?.value || "planned";
    if (!attendanceDates.length && statusCode !== "declined") {
        const status = card.querySelector("[data-attendance-status-message]");
        if (status) status.textContent = "Välj minst en dag för deltagaren.";
        return;
    }
    const allergy = form.querySelector("[data-attendance-allergy-details]")?.value.trim().slice(0, 500) || "";
    data.attendees.push({
        id,
        scout_id: null,
        name,
        department: form.querySelector("[data-attendance-manual-department]")?.value || "Gäst",
        status: statusCode,
        comment: form.querySelector("[data-attendance-manual-comment]")?.value.trim().slice(0, 2000) || "",
        has_allergy: Boolean(allergy),
        allergy_details: allergy,
        attendance_dates: attendanceDates.length === getAttendanceDates(item).length ? null : attendanceDates,
        scope: "arrangement",
        agenda_id: ""
    });
    await saveArrangementAttendance(card, item, data, "Deltagaren har lagts till.");
}

function renderAgendaAttendancePersonInfo(person) {
    const statuses = getAttendanceStatusLabels();
    return `<span class="agenda-attendance-person-info"><button class="agenda-attendee-name" type="button" data-agenda-attendee-detail="${escapeArrangementHtml(person.id)}" data-agenda-attendee-summary-name>${escapeArrangementHtml(person.name || "Ny deltagare")}</button> <span class="agenda-attendance-person-meta" data-agenda-attendee-summary-meta>${escapeArrangementHtml(person.department)} · ${escapeArrangementHtml(statuses[person.status] || statuses.planned)}${person.has_allergy ? " · MATALLERGI" : ""}</span></span>`;
}

function formatAgendaAttendanceCount(count) {
    return `${count} ${count === 1 ? "person" : "personer"} i listan`;
}

function renderAgendaAttendanceDetails(item, entry) {
    const attendance = window.GTScoutArrangementAttendance;
    if (isSharedArrangementView || item.local_only || !attendance?.canRead?.()) return "";
    const attendees = getEffectiveAgendaAttendees(getAgendaAttendanceData(item.id), entry.id, entry.date);
    if (!attendees.length && !attendance.getError?.()) return "";
    const rows = attendees.map(person =>
        `<li>${renderAgendaAttendancePersonInfo(person)}</li>`
    ).join("");
    const error = attendance.getError?.()
        ? `<p class="arrangement-attendance-error">Kunde inte läsa deltagarlistan: ${escapeArrangementHtml(attendance.getError())}</p>`
        : "";
    return `<section class="arrangement-entry-attendance">${error}${rows ? `<details><summary>Anmälda till programpunkten <span class="agenda-attendance-count">· ${formatAgendaAttendanceCount(attendees.length)}</span></summary><ul>${rows}</ul></details>` : ""}</section>`;
}

function showReadonlyAgendaEntryDetail(item, entry, trigger) {
    const activity = activities.find(candidate => String(candidate.id) === String(entry.source_id));
    const mealRecipeIds = entry.kind === "meal" ? [...new Set(getMealRecipeIds(entry))] : [];
    const mealLabel = entry.meal_type || entry.title || "Måltid";
    const start = entry.time || "Heldag";
    const time = entry.end_time && entry.end_time > entry.time ? `${start}–${entry.end_time}` : start;
    const activityDetails = entry.kind === "activity"
        ? activity
            ? `${activity.kategori ? `<p><strong>Kategori:</strong> ${escapeArrangementHtml(activity.kategori)}</p>` : ""}${activity.beskrivning ? `<h3>Beskrivning</h3><p class="arrangement-entry-detail-text">${escapeArrangementHtml(activity.beskrivning)}</p>` : ""}${activity.tid ? `<p><strong>Tidsåtgång:</strong> ${escapeArrangementHtml(activity.tid)}</p>` : ""}${activity.material?.length ? `<h3>Material</h3><ul>${activity.material.map(material => `<li>${escapeArrangementHtml(material)}</li>`).join("")}</ul>` : ""}${activity.genomforande ? `<h3>Genomförande</h3><p class="arrangement-entry-detail-text">${escapeArrangementHtml(activity.genomforande)}</p>` : ""}`
            : '<p>Aktiviteten finns inte längre i aktivitetsbiblioteket.</p>'
        : "";
    const mealDetails = entry.kind === "meal"
        ? `${mealRecipeIds.length ? `<h3>Recept</h3><ul>${mealRecipeIds.map(id => {
            const recipe = recipes.find(candidate => String(candidate.id) === id);
            const recipeName = getMealRecipeName(entry, id);
            return recipe
                ? `<li><button type="button" class="arrangement-entry-detail-recipe" data-agenda-detail-recipe="${escapeArrangementHtml(id)}">${escapeArrangementHtml(recipeName)}</button></li>`
                : `<li>${escapeArrangementHtml(recipeName || id)} (receptet finns inte längre i biblioteket)</li>`;
        }).join("")}</ul>` : "<p>Inget recept är kopplat till måltiden.</p>"}`
        : "";
    const campfireDetails = entry.kind === "campfire"
        ? `${campfireCatalogState === "error" ? '<p>Kunde inte hämta lägerbålsbiblioteket. Sparade titlar visas.</p>' : ""}${entry.campfire_items?.length ? `<h3>Sånger</h3><ol>${entry.campfire_items.map(item => {
            const custom = window.GTScoutSongCatalog.isCustomId(item.id);
            const song = custom ? null : campfireSongs.find(candidate => candidate.id === item.id);
            const name = song?.titel || item.title;
            if (song) return `<li><a href="lagerbal.html?song=${encodeURIComponent(item.id)}" target="_blank" rel="noopener noreferrer">${escapeArrangementHtml(name)}</a></li>`;
            const suffix = !custom && campfireCatalogState === "loaded" ? " (finns inte längre i biblioteket)" : "";
            return `<li>${escapeArrangementHtml(name + suffix)}</li>`;
        }).join("")}</ol>` : "<p>Inga sånger valda.</p>"}`
        : "";
    const title = entry.kind === "activity" ? activity?.namn || entry.title || "Aktivitet" : entry.title || mealLabel;
    const kindLabel = entry.kind === "meal" ? "Måltid" : entry.kind === "activity" ? "Aktivitet" : entry.kind === "campfire" ? "Lägerbål" : "Programpunkt";
    const kindClass = entry.kind === "meal" ? "meal" : entry.kind === "activity" ? "activity" : entry.kind === "campfire" ? "campfire" : "program";
    const selectedDepartments = item.departments?.length ? item.departments : departments;
    const entryDepartments = entry.shared !== false
        ? selectedDepartments.filter(department => !(entry.excluded_departments || []).includes(department))
        : selectedDepartments.filter(department => (entry.departments || []).includes(department));
    const departmentTags = entryDepartments.length
        ? entryDepartments.map(department => `<span class="arrangement-entry-detail-department department-tone-${departments.indexOf(department)}">${escapeArrangementHtml(department)}</span>`).join("")
        : `<span class="arrangement-entry-detail-department arrangement-entry-detail-department--shared">${entry.shared !== false ? "Gemensamt" : "Ingen avdelning vald"}</span>`;
    const participantSummary = getParticipantDeviationSummary(item, entry.date, entry);
    const additionalDetails = entry.kind === "activity" ? activityDetails : campfireDetails || mealDetails || (!entry.notes ? "<p>Inga ytterligare detaljer angivna.</p>" : "");
    const attendanceDetails = renderAgendaAttendanceDetails(item, entry);
    document.getElementById("agendaEntryDetailBody").innerHTML = `<div class="arrangement-entry-detail"><div class="arrangement-entry-detail-topline"><span class="arrangement-entry-detail-kind arrangement-entry-detail-kind--${kindClass}">${escapeArrangementHtml(kindLabel)}</span><time datetime="${escapeArrangementHtml(entry.date)}">${escapeArrangementHtml(formatArrangementDate(entry.date))}</time></div><h2 id="agendaEntryDetailTitle">${escapeArrangementHtml(title)}</h2><div class="arrangement-entry-detail-meta"><div class="arrangement-entry-detail-meta-item"><span>Tid</span><strong>${escapeArrangementHtml(time)}</strong></div>${participantSummary ? `<div class="arrangement-entry-detail-meta-item"><span>Deltagare</span><strong>${escapeArrangementHtml(participantSummary)}</strong></div>` : ""}${entry.responsible ? `<div class="arrangement-entry-detail-meta-item"><span>Ansvarig</span><strong>${escapeArrangementHtml(entry.responsible)}</strong></div>` : ""}${entry.leaders_only ? '<span class="arrangement-entry-detail-audience">Endast ledare</span>' : ""}</div><div class="arrangement-entry-detail-departments" aria-label="Berörda avdelningar">${departmentTags}</div><div class="arrangement-entry-detail-content">${additionalDetails}${entry.notes ? `<section class="arrangement-entry-detail-notes"><h3>Anteckningar</h3><p class="arrangement-entry-detail-text">${escapeArrangementHtml(entry.notes)}</p></section>` : ""}${attendanceDetails}</div></div>`;
    agendaEntryDetailItem = item;
    agendaEntryDetailEntry = entry;
    agendaEntryDetailTrigger = trigger;
    agendaEntryDetailModal.classList.remove("hidden");
    document.getElementById("closeAgendaEntryDetail").focus();
}

function renderArrangements() {
    const query = document.getElementById("arrangementSearch").value.trim().toLocaleLowerCase("sv");
    const selectedStatus = document.getElementById("arrangementStatusFilter").value;
    const visible = arrangements.filter(item => {
        const matchesQuery = !query || `${item.title} ${item.description} ${item.location}`.toLocaleLowerCase("sv").includes(query);
        const matchesStatus = selectedStatus === "archived"
            ? Boolean(item.archived_at)
            : !item.archived_at && (selectedStatus === "all" || item.status === selectedStatus);
        return matchesQuery && matchesStatus;
    });

    const orderedVisible = [...visible].sort((left, right) => left.start_date.localeCompare(right.start_date) || left.title.localeCompare(right.title, "sv"));
    const renderedCards = orderedVisible.map(item => {
        const participantTags = item.departments.map((department, index) => `<span class="arrangement-department-tag department-tone-${departments.indexOf(department)}">${escapeArrangementHtml(department)}</span>`).join("");
        const canEditDetails = isArrangementDetailEditable(item);
        const hasParticipantCounts = getParticipantTotals(item.departments, item.participants).hasCounts;
        const plannedParticipantSummary = getParticipantSummary(item.departments, item.participants, true);
        const attendance = window.GTScoutArrangementAttendance;
        const attendanceIsAvailable = !isSharedArrangementView
            && !item.local_only
            && !item.archived_at
            && attendance?.canRead?.()
            && typeof attendance.get === "function"
            && !attendance.isLoading?.()
            && !attendance.getError?.();
        const registeredCount = attendanceIsAvailable
            ? getAgendaAttendanceData(item.id).attendees.filter(person => person.scope !== "agenda" && person.status === "registered").length
            : 0;
        const participantSummaryParts = [];
        if (hasParticipantCounts) {
            participantSummaryParts.push(`Planerat antal: ${plannedParticipantSummary}`);
        } else if (canEditDetails && !registeredCount) {
            participantSummaryParts.push("Antal ej angivet");
        }
        if (registeredCount) participantSummaryParts.push(`${registeredCount} anmälda`);
        const participantSummary = participantSummaryParts.length
            ? `<span class="arrangement-participant-count">${escapeArrangementHtml(participantSummaryParts.join(" · "))}</span>`
            : "";
        let agendaHtml = renderArrangementSchedule(item);
        const participantsHtml = "";
        // The card template renders agendaHtml last, so participants follow the schedule.
        agendaHtml += renderArrangementParticipants(item, canEditDetails);
        const mealSummaryHtml = renderArrangementMealSummary(item, canEditDetails);
        const link = "";
        const lockAction = canEditDetails ? "Lås redigering" : "Lås upp för redigering";
        const lockIcon = canEditDetails
            ? `<path fill="currentColor" d="M18 8h-1V6a5 5 0 0 0-9.9-1h2.05A3 3 0 0 1 15 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2Zm-6 11a2 2 0 1 1 0-4 2 2 0 0 1 0 4Z"/>`
            : `<path fill="currentColor" d="M18 8h-1V6a5 5 0 0 0-10 0v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2ZM9 6a3 3 0 0 1 6 0v2H9V6Zm3 13a2 2 0 1 1 0-4 2 2 0 0 1 0 4Z"/>`;
        const detailEditControl = isArrangementEditable(item)
            ? `<div class="arrangement-detail-edit-control${canEditDetails ? " arrangement-detail-edit-control--active" : ""}"><button class="btn-secondary arrangement-detail-edit-toggle" type="button" data-toggle-arrangement-edit="${escapeArrangementHtml(item.id)}" aria-label="${lockAction} för ${escapeArrangementHtml(item.title)}" title="${lockAction} för ${escapeArrangementHtml(item.title)}" aria-pressed="${canEditDetails}"><svg viewBox="0 0 24 24" aria-hidden="true">${lockIcon}</svg></button></div>`
            : "";
        const responsibilityCountLabel = item.responsibilities.length === 1 ? "1 roll" : `${item.responsibilities.length} roller`;
        const canEditResponsibilities = canEditDetails;
        const addResponsibilityButton = canEditResponsibilities
            ? `<button class="btn-secondary arrangement-responsibility-add" type="button" data-add-responsibility="${escapeArrangementHtml(item.id)}">+ Lägg till ansvarig</button>`
            : "";
        const responsibilityHtml = item.responsibilities.length || canEditResponsibilities
            ? `<div class="arrangement-responsibilities-overview"><details class="arrangement-responsibilities-summary" data-arrangement-id="${escapeArrangementHtml(item.id)}"><summary class="arrangement-section-summary"><strong>Ansvariga och roller</strong><span>${responsibilityCountLabel}</span></summary><div class="arrangement-responsibilities-summary-list">${item.responsibilities.length ? item.responsibilities.map(entry => {
                const roleDescription = String(entry.role_description || "").trim();
                const description = String(entry.description || "").trim();
                const roleDescriptionHtml = roleDescription ? `<p><strong>Rollbeskrivning</strong>${escapeArrangementHtml(roleDescription)}</p>` : "";
                const descriptionHtml = description && description !== roleDescription ? `<p><strong>Ansvar</strong>${escapeArrangementHtml(description)}</p>` : "";
                const responsibilityActions = canEditResponsibilities
                    ? `<div class="arrangement-responsibility-summary-actions"><button class="arrangement-responsibility-edit" type="button" data-edit-responsibility="${escapeArrangementHtml(entry.id)}" data-arrangement-id="${escapeArrangementHtml(item.id)}" aria-label="Redigera ${escapeArrangementHtml(entry.person || "ansvarspost")}" title="Redigera ansvarig"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25ZM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83Z"/></svg></button><button class="arrangement-delete-icon arrangement-responsibility-delete" type="button" data-delete-responsibility="${escapeArrangementHtml(entry.id)}" data-arrangement-id="${escapeArrangementHtml(item.id)}" aria-label="Ta bort ${escapeArrangementHtml(entry.person || "ansvarspost")}" title="Ta bort ansvarig"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M9 3h6l1 2h5v2H3V5h5l1-2Zm-3 6h12l-1 12H7L6 9Zm3 2v7h2v-7H9Zm4 0v7h2v-7h-2Z"/></svg></button></div>`
                    : "";
                return `<details class="arrangement-responsibility-summary-item" data-responsibility-id="${escapeArrangementHtml(entry.id)}"><summary><span class="arrangement-responsibility-summary-role">${escapeArrangementHtml(entry.role || "Övrig")}</span><span class="arrangement-responsibility-summary-separator" aria-hidden="true">:</span><span class="arrangement-responsibility-summary-person">${escapeArrangementHtml(entry.person || "Ansvarspost")}</span></summary><div class="arrangement-responsibility-summary-details"><div class="arrangement-responsibility-summary-info">${roleDescriptionHtml}${descriptionHtml}</div>${responsibilityActions}</div></details>`;
            }).join("") : `<p class="arrangement-responsibilities-empty">Inga ansvariga tillagda.</p>`}</div>${addResponsibilityButton}</details></div>`
            : "";
        const detailsOpen = expandedArrangementIds.has(item.id);
        const cardWidth = detailsOpen && item.departments.length > 2 ? " arrangement-card--wide" : "";
        const attendancePrint = !isSharedArrangementView ? `<button type="button" data-print-arrangement="attendance" data-arrangement-id="${escapeArrangementHtml(item.id)}">Deltagare och anmälningar · A4</button>` : "";
        const printActions = `<div class="arrangement-card-print"><details class="arrangement-print-menu"><summary class="btn-secondary">Skriv ut</summary><div class="arrangement-print-menu-options" role="group" aria-label="Utskriftsformat"><button type="button" data-print-arrangement="planning" data-arrangement-id="${escapeArrangementHtml(item.id)}">Planering och packning · A4</button><button type="button" data-print-arrangement="overview" data-arrangement-id="${escapeArrangementHtml(item.id)}">Schemaöversikt · A3</button><button type="button" data-print-arrangement="kitchen" data-arrangement-id="${escapeArrangementHtml(item.id)}">Recept till köket · A4</button>${attendancePrint}</div></details></div>`;
        const canShare = !item.local_only && window.GTScoutArrangements?.canWrite?.();
        const deleteAction = canEditDetails
            ? `<button class="arrangement-delete-icon" type="button" data-delete-arrangement="${escapeArrangementHtml(item.id)}" aria-label="Ta bort ${escapeArrangementHtml(item.title)}" title="Ta bort arrangemang"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M9 3h6l1 2h5v2H3V5h5l1-2Zm-3 6h12l-1 12H7L6 9Zm3 2v7h2v-7H9Zm4 0v7h2v-7h-2Z"/></svg></button>`
            : "";
        const actions = isArrangementEditable(item)
            ? `<div class="arrangement-card-actions"><button class="btn-secondary" type="button" data-edit-arrangement="${escapeArrangementHtml(item.id)}">Redigera</button><button class="btn-secondary" type="button" data-copy-arrangement="${escapeArrangementHtml(item.id)}">Kopiera</button>${canShare ? `<button class="btn-secondary share-arrangement-btn" type="button" data-share-arrangement="${escapeArrangementHtml(item.id)}" aria-label="Dela arrangemang" title="Dela arrangemang"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M18,16.08C17.24,16.08 16.54,16.38 16,16.85L8.91,12.74C8.96,12.5 9,12.25 8.91,11.26L15.92,7.17C16.47,7.66 17.2,7.97 18,7.97C19.66,7.97 21,6.63 21,4.97C21,3.31 19.66,1.97 18,1.97C16.34,1.97 15,3.31 15,4.97C15,5.22 15.04,5.47 15.09,5.71L8.08,9.8C7.53,9.31 6.8,9 6,9C4.34,9 3,10.34 3,12C3,13.66 4.34,15 6,15C6.8,15 7.53,14.69 8.08,14.2L15.17,18.31C15.12,18.54 15,18.77 15,19C15,20.66 16.34,22 18,22C19.66,22 21,20.66 21,19C21,17.34 19.66,16.08 18,16.08Z"/></svg></button>` : ""}${deleteAction}</div>`
            : "";
        const notes = String(item.notes || "").trim();
        const experience = String(item.experience || item.after_notes || "").trim();
        const checklist = item.checklist || [];
        const description = String(item.description || "").trim();
        const statusIcon = item.status === "completed"
            ? '<svg viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" d="m8.1 13.6-3.2-3.2 1.4-1.4 1.8 1.8 5.6-5.6 1.4 1.4z"/></svg>'
            : item.status === "cancelled"
                ? '<svg viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" d="m5.4 4 4.6 4.6L14.6 4 16 5.4 11.4 10 16 14.6 14.6 16 10 11.4 5.4 16 4 14.6 8.6 10 4 5.4z"/></svg>'
                : '<svg viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" d="M6 2h2v2h4V2h2v2h3v14H3V4h3zm9 5H5v9h10z"/></svg>';
        const notesContent = canEditDetails
            ? `<button class="arrangement-notes-preview" type="button" data-edit-arrangement-notes="${escapeArrangementHtml(item.id)}" aria-label="Redigera anteckningar för ${escapeArrangementHtml(item.title)}"><span>${notes ? escapeArrangementHtml(notes) : "Inga anteckningar ännu. Klicka för att lägga till."}</span><span class="arrangement-notes-preview-hint">Klicka för att redigera</span></button>`
            : `<p>${notes ? escapeArrangementHtml(notes) : "Inga anteckningar."}</p>`;
        const notesOpen = !collapsedArrangementNotes.has(item.id);
        const notesHtml = notes || canEditDetails
            ? `<details class="arrangement-detail-notes" data-arrangement-id="${escapeArrangementHtml(item.id)}"${notesOpen ? " open" : ""}><summary><h3>Anteckningar</h3></summary>${notesContent}</details>`
            : "";
        const checklistHtml = renderArrangementChecklist(checklist, item.id, canEditDetails);
        const equipmentHtml = renderArrangementEquipment(item, canEditDetails);
        const timeRange = [item.start_time, item.end_time].filter(Boolean).join("–");
        const experienceButton = item.status === "completed" && experience
            ? `<button class="arrangement-experience-button" type="button" data-show-experience="${escapeArrangementHtml(item.id)}" aria-label="Visa erfarenheter för ${escapeArrangementHtml(item.title)}" title="Visa erfarenheter"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm1 15h-2v-6h2v6Zm0-8h-2V7h2v2Z"/></svg></button>`
            : "";
        const localBadge = item.archived_at
            ? '<span class="arrangement-status arrangement-status--archived">Arkiverat</span>'
            : item.local_only
                ? `<span class="arrangement-local-badge" title="Endast på den här enheten – delas inte med kåren">Lokalt utkast</span>`
                : "";
        return `<details class="arrangement-card arrangement-card--${escapeArrangementHtml(item.status)}${cardWidth}${item.local_only ? " arrangement-card--local" : ""}" data-arrangement-id="${escapeArrangementHtml(item.id)}" data-department-count="${item.departments.length}"${detailsOpen ? " open" : ""}><summary class="arrangement-card-summary"><div class="arrangement-card-summary-title"><h2>${escapeArrangementHtml(item.title)}</h2><span class="arrangement-card-type arrangement-card-summary-type">${escapeArrangementHtml(item.type)}</span><span class="arrangement-status arrangement-status--${escapeArrangementHtml(item.status)}">${statusIcon}${escapeArrangementHtml(statusLabels[item.status] || statusLabels.planned)}</span>${localBadge}${experienceButton}</div><p class="arrangement-card-dates"><span>${escapeArrangementHtml(formatDateSpan(item))}</span>${timeRange ? `<span class="arrangement-card-summary-times"> · ${escapeArrangementHtml(timeRange)}</span>` : ""}${renderArrangementCardSun(item)}</p>${description ? `<p class="arrangement-card-description">${escapeArrangementHtml(description)}</p>` : ""}${item.location ? `<p class="arrangement-card-location"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7Zm0 10a3 3 0 1 1 0-6 3 3 0 0 1 0 6Z"/></svg><a href="${item.latitude !== null && item.latitude !== undefined && item.longitude !== null && item.longitude !== undefined ? `https://www.google.com/maps?q=${item.latitude},${item.longitude}` : `https://www.google.com/maps/search/${encodeURIComponent(item.location)}`}" target="_blank" rel="noreferrer" title="Visa på Google Maps">${escapeArrangementHtml(item.location)}</a></p>` : ""}<div class="arrangement-participant-tags">${participantTags}${participantSummary}</div></summary><div class="arrangement-card-details">${detailEditControl}${printActions}${link}<div class="arrangement-card-sections">${notesHtml}${responsibilityHtml}${checklistHtml}${mealSummaryHtml}${participantsHtml}${equipmentHtml}${agendaHtml}</div>${actions}</div></details>`;
    });
    const cardsByYear = new Map();
    orderedVisible.forEach((item, index) => {
        const year = item.start_date.slice(0, 4);
        if (!cardsByYear.has(year)) cardsByYear.set(year, []);
        cardsByYear.get(year).push(renderedCards[index]);
    });
    arrangementsGrid.innerHTML = [...cardsByYear].map(([year, cards]) => {
        const countLabel = `${cards.length} st.`;
        const isOpen = !collapsedArrangementYears.has(year);
        return `<details class="arrangement-year-group" data-arrangement-year="${escapeArrangementHtml(year)}"${isOpen ? " open" : ""}><summary class="arrangement-year-summary"><strong>${escapeArrangementHtml(year)}</strong><span>${countLabel}</span></summary><div class="arrangement-year-cards">${cards.join("")}</div></details>`;
    }).join("");
    updateCollapseAllArrangementButtons();
    arrangementsGrid.querySelectorAll(".arrangement-card").forEach(card => {
        const editControl = card.querySelector(".arrangement-detail-edit-control");
        const actions = card.querySelector(".arrangement-card-actions");
        const item = arrangements.find(arrangement => arrangement.id === card.dataset.arrangementId);
        if (item && !item.archived_at && !item.local_only && window.GTScoutArrangements?.canArchive?.() && actions) {
            const archiveButton = document.createElement("button");
            archiveButton.className = "btn-secondary";
            archiveButton.type = "button";
            archiveButton.dataset.archiveArrangement = item.id;
            archiveButton.textContent = "Arkivera";
            actions.append(archiveButton);
        }
        if (item?.archived_at) {
            const archivedActions = document.createElement("div");
            archivedActions.className = "arrangement-card-actions";
            if (canCopyArrangement(item)) {
                const copyButton = document.createElement("button");
                copyButton.className = "btn-secondary";
                copyButton.type = "button";
                copyButton.dataset.copyArrangement = item.id;
                copyButton.textContent = "Kopiera som nytt";
                archivedActions.append(copyButton);
            }
            if (window.GTScoutArrangements?.canArchive?.()) {
                const deleteButton = document.createElement("button");
                deleteButton.className = "arrangement-delete-icon";
                deleteButton.type = "button";
                deleteButton.dataset.deleteArchivedArrangement = item.id;
                deleteButton.setAttribute("aria-label", `Radera "${item.title}" permanent`);
                deleteButton.title = "Radera arkiverat arrangemang permanent";
                deleteButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M9 3h6l1 2h5v2H3V5h5l1-2Zm-3 6h12l-1 12H7L6 9Zm3 2v7h2v-7H9Zm4 0v7h2v-7h-2Z"/></svg>';
                archivedActions.append(deleteButton);
            }
            if (archivedActions.childElementCount) {
                card.querySelector(".arrangement-card-details")?.append(archivedActions);
            }
        }
        if (editControl && actions) actions.prepend(editControl);
        const editUnlocked = arrangementDetailEditModes.has(card.dataset.arrangementId);
        const editArrangementButton = actions?.querySelector("[data-edit-arrangement]");
        const summaryActions = document.createElement("div");
        summaryActions.className = "arrangement-summary-actions";
        const printMenu = card.querySelector(".arrangement-card-print");
        const printTrigger = printMenu?.querySelector(".arrangement-print-menu > summary");
        if (printTrigger) {
            printTrigger.className = "btn-secondary arrangement-print-icon";
            printTrigger.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M18,3H6V7H18M19,8H5A3,3 0,0 0 2,11V17H6V21H18V17H22V11A3,3 0,0 0 19,8M16,19H8V14H16M19,13A1,1 0,1 1 20,12A1,1 0,0 1 19,13Z" /></svg>';
            printTrigger.setAttribute("aria-label", `Skriv ut ${card.querySelector(".arrangement-card-summary h2")?.textContent || "arrangemanget"}`);
            printTrigger.title = "Skriv ut";
            printTrigger.addEventListener("click", event => event.stopPropagation());
            summaryActions.append(printMenu);
        }
        const shareButton = actions?.querySelector("[data-share-arrangement]");
        if (shareButton) {
            summaryActions.append(shareButton.cloneNode(true));
            shareButton.remove();
        }
        if (editControl) {
            summaryActions.append(editControl.cloneNode(true));
            editControl.remove();
        }
        if (editArrangementButton) {
            if (editUnlocked) {
                editArrangementButton.className = "btn-secondary arrangement-edit-details-icon";
                editArrangementButton.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25ZM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83Z"/></svg>`;
                editArrangementButton.setAttribute("aria-label", `Redigera arrangemangsdetaljer för ${card.querySelector(".arrangement-card-summary h2")?.textContent || "arrangemanget"}`);
                editArrangementButton.title = "Redigera arrangemangsdetaljer";
                summaryActions.prepend(editArrangementButton);
            } else {
                editArrangementButton.remove();
            }
        }
        if (summaryActions.childElementCount) card.querySelector(".arrangement-card-summary-title")?.append(summaryActions);
        const summaryLock = summaryActions.querySelector(".arrangement-detail-edit-control");
        if (summaryLock) {
            const stickyLock = summaryLock.cloneNode(true);
            stickyLock.classList.add("arrangement-sticky-lock", "hidden");
            stickyLock.setAttribute("aria-hidden", "true");
            stickyLock.querySelector("button")?.setAttribute("tabindex", "-1");
            card.append(stickyLock);
        }
    });

    arrangementsEmpty.classList.toggle("hidden", visible.length > 0);
    arrangementsGrid.classList.toggle("hidden", visible.length === 0);
    if (!visible.length) {
        arrangementsEmpty.textContent = isSharedArrangementView
            ? "Det delade arrangemanget kunde inte visas. Kontrollera att länken fortfarande är aktiv."
            : arrangements.length ? "Inga arrangemang matchar filtreringen." : "Inga arrangemang ännu. Skapa ett för att börja planera.";
    }
    updateStickyArrangementLocks();
}

function updateStickyArrangementLocks() {
    arrangementsGrid.querySelectorAll(".arrangement-card").forEach(card => {
        const summary = card.querySelector(":scope > .arrangement-card-summary");
        const originalLock = card.querySelector(".arrangement-summary-actions .arrangement-detail-edit-control");
        const stickyLock = card.querySelector(":scope > .arrangement-sticky-lock");
        if (!summary || !originalLock || !stickyLock || !card.open) {
            stickyLock?.classList.add("hidden");
            stickyLock?.setAttribute("aria-hidden", "true");
            return;
        }
        const yearSummary = card.closest(".arrangement-year-group")?.querySelector(":scope > .arrangement-year-summary");
        const yearTop = yearSummary ? Number.parseFloat(getComputedStyle(yearSummary).top) || 0 : 0;
        const stickyTop = yearSummary ? yearTop + yearSummary.getBoundingClientRect().height + 8 : yearTop;
        const originalLockRect = originalLock.getBoundingClientRect();
        const shouldStick = originalLockRect.top <= stickyTop
            && card.getBoundingClientRect().bottom > stickyTop + originalLock.offsetHeight;
        if (!shouldStick) {
            stickyLock.classList.add("hidden");
            stickyLock.setAttribute("aria-hidden", "true");
            return;
        }
        stickyLock.style.left = `${originalLockRect.left}px`;
        stickyLock.style.top = `${stickyTop}px`;
        stickyLock.classList.remove("hidden");
        stickyLock.setAttribute("aria-hidden", "false");
        stickyLock.querySelector("button")?.removeAttribute("tabindex");
    });
}

window.addEventListener("scroll", updateStickyArrangementLocks, { passive: true });
window.addEventListener("resize", updateStickyArrangementLocks);

function getCatalogOptions(kind, selectedSourceType = "", selectedSourceId = "", fallbackTitle = "") {
    const catalog = kind === "meal" ? recipes.map(item => ({ sourceType: "recipe", id: String(item.id), name: String(item.namn || "") }))
        : kind === "activity" ? activities.map(item => ({ sourceType: "activity", id: String(item.id), name: String(item.namn || "") }))
            : [];
    const validSelection = catalog.some(item => item.id === selectedSourceId && item.sourceType === selectedSourceType);
    const oldLabel = !validSelection && selectedSourceId ? `<option value="${escapeArrangementHtml(`${selectedSourceType}:${selectedSourceId}`)}" selected>${escapeArrangementHtml(`${fallbackTitle || draftAgenda.find(item => item.source_id === selectedSourceId)?.title || "Tidigare bibliotekspost"} (inte längre i biblioteket)`)}</option>` : "";
    return `<option value="">Egen post</option>${oldLabel}${catalog.map(item => `<option value="${escapeArrangementHtml(`${item.sourceType}:${item.id}`)}"${item.id === selectedSourceId && item.sourceType === selectedSourceType ? " selected" : ""}>${escapeArrangementHtml(item.name)}</option>`).join("")}`;
}

const campfirePicker = window.GTScoutCampfirePicker.create({
    getSongs: () => campfireSongs,
    getCatalogState: () => campfireCatalogState,
    escapeHtml: escapeArrangementHtml
});
const renderCampfirePicker = campfirePicker.render;
const readCampfireItems = campfirePicker.read;
const updateCampfireSelection = campfirePicker.update;
const changeCampfireSelection = campfirePicker.change;
const handleCampfireAction = campfirePicker.action;

function renderCampfirePlanChoice() {
    const options = campfirePlans.map(plan => `<option value="${escapeArrangementHtml(plan.id)}">${escapeArrangementHtml(plan.title)}</option>`).join("");
    const message = campfirePlansState.loading ? "Hämtar planerade lägerbål..."
        : campfirePlansState.storageError ? "Kunde inte läsa lokalt sparade lägerbål."
        : campfirePlansState.error ? "Kunde inte hämta planerade lägerbål. Lokala listor visas om de finns."
            : !campfirePlans.length ? "Planera ett lägerbål på Lägerbålssidan för att kunna välja det här." : "Sånglistan kopieras och kan ändras här.";
    return `<label class="agenda-entry-field campfire-plan-choice"><span>Välj planerat lägerbål</span><select data-campfire-plan${campfirePlans.length ? "" : " disabled"}><option value="">Välj lägerbål...</option>${options}</select><small data-campfire-plan-status>${escapeArrangementHtml(message)}</small></label>`;
}

function chooseCampfirePlan(event) {
    if (!event.target.matches("[data-campfire-plan]")) return false;
    const select = event.target;
    const plan = campfirePlans.find(item => item.id === select.value);
    select.value = "";
    if (!plan) {
        select.closest(".campfire-plan-choice").querySelector("[data-campfire-plan-status]").textContent = "Det valda lägerbålet finns inte längre.";
        return true;
    }
    const container = select.closest(".arrangement-agenda-entry-grid") || agendaEntryDialogFields;
    const picker = container.querySelector(".agenda-campfire-picker");
    if (readCampfireItems(picker).length && !confirm("Ersätta de valda sångerna med listan från det planerade lägerbålet?")) return true;
    updateCampfireSelection(picker, plan.items);
    const title = container.querySelector('[data-agenda-field="title"]');
    if (title && !title.value.trim()) title.value = plan.title;
    return true;
}

function addCampfireFields(container, entry) {
    const type = container.querySelector('[data-agenda-field="kind"]');
    type.append(new Option("Lägerbål", "campfire"));
    type.value = entry.kind;
    if (entry.kind === "campfire") type.closest("label").insertAdjacentHTML("afterend", renderCampfirePlanChoice() + renderCampfirePicker(entry));
}

function getMealRecipeIds(entry) {
    if (Array.isArray(entry.recipe_ids)) return entry.recipe_ids.map(String);
    return entry.source_type === "recipe" && entry.source_id ? [String(entry.source_id)] : [];
}

function getMealRecipeName(entry, id) {
    const alias = String(entry.recipe_aliases?.[id] || "").trim();
    return alias || recipes.find(recipe => String(recipe.id) === id)?.namn || "";
}

function renderMealRecipeAliasFields(recipeIds, aliases = {}) {
    return recipeIds.map(id => {
        const recipeName = recipes.find(recipe => String(recipe.id) === id)?.namn || "Tidigare recept";
        return `<label class="agenda-entry-field agenda-entry-recipe-alias" title="Visas istället för receptnamnet i schemat och på utskrifter. Lämna tomt för att använda receptets namn."><span>Alternativt namn för ${escapeArrangementHtml(recipeName)}</span><input type="text" data-recipe-alias="${escapeArrangementHtml(id)}" maxlength="160" value="${escapeArrangementHtml(aliases[id] || "")}" placeholder="${escapeArrangementHtml(recipeName)}"></label>`;
    }).join("");
}

function renderMealRecipePicker(entry) {
    const selectedIds = getMealRecipeIds(entry);
    const groups = new Map();
    recipes.forEach(recipe => {
        const category = String(recipe.kategori || "Övrigt").trim() || "Övrigt";
        if (!groups.has(category)) groups.set(category, []);
        const id = String(recipe.id);
        groups.get(category).push({ id, name: String(recipe.namn || "Recept utan namn") });
    });
    selectedIds.filter(id => !recipes.some(recipe => String(recipe.id) === id)).forEach(id => {
        if (!groups.has("Tidigare recept")) groups.set("Tidigare recept", []);
        const fallback = selectedIds.length === 1 ? entry.title || "Tidigare recept" : `Tidigare recept ${id}`;
        groups.get("Tidigare recept").push({ id, name: `${fallback} (inte längre i kokboken)`, unavailable: true });
    });
    const categoryOrder = ["Frukost", "Lunch", "Fika", "Middag", "Kvällsmål", "Lägerbål"];
    const groupMarkup = [...groups.entries()].sort(([left], [right]) => {
        const leftIndex = categoryOrder.indexOf(left);
        const rightIndex = categoryOrder.indexOf(right);
        if (leftIndex >= 0 || rightIndex >= 0) {
            if (leftIndex < 0) return 1;
            if (rightIndex < 0) return -1;
            return leftIndex - rightIndex;
        }
        return left.localeCompare(right, "sv");
    }).map(([category, groupRecipes]) => {
        const recipeChoices = groupRecipes.sort((left, right) => left.name.localeCompare(right.name, "sv")).map(recipe =>
            `<label class="agenda-recipe-choice"><input class="agenda-recipe-target" type="checkbox" value="${escapeArrangementHtml(recipe.id)}"${selectedIds.includes(recipe.id) ? " checked" : ""}><span>${escapeArrangementHtml(recipe.name)}</span></label>`
        ).join("");
        const hasSelectedRecipes = groupRecipes.some(recipe => selectedIds.includes(recipe.id));
        return `<details class="agenda-recipe-category"${hasSelectedRecipes ? " open" : ""}><summary>${escapeArrangementHtml(category)}</summary>${recipeChoices}</details>`;
    }).join("");
    const emptyMessage = groups.size ? "" : "<small>Inga recept i kokboken ännu. Du kan ändå skriva ett eget namn.</small>";
    return `<div class="agenda-recipe-picker"><span>Recept</span><label class="agenda-recipe-search-field"><span>Sök recept</span><input class="agenda-recipe-search" type="search" placeholder="Börja skriva ett receptnamn" autocomplete="off"></label><div class="agenda-recipe-selection"><span class="agenda-recipe-summary" role="status" aria-live="polite"></span><button class="agenda-recipe-clear" type="button" data-clear-agenda-recipes>Rensa val</button></div><div class="agenda-recipe-options" role="group" aria-label="Recept">${groupMarkup}</div><div class="agenda-recipe-aliases">${renderMealRecipeAliasFields(selectedIds, entry.recipe_aliases)}</div><small class="agenda-recipe-no-results hidden" role="status">Inga recept matchar sökningen.</small>${emptyMessage}</div>`;
}

function updateMealRecipePicker(picker) {
    if (!picker) return;
    const query = picker.querySelector(".agenda-recipe-search")?.value.trim().toLocaleLowerCase("sv") || "";
    const options = [...picker.querySelectorAll(".agenda-recipe-choice")];
    options.forEach(option => { option.hidden = !option.textContent.toLocaleLowerCase("sv").includes(query); });
    const selectedOptions = options.filter(option => option.querySelector(".agenda-recipe-target")?.checked);
    const selectedNames = selectedOptions.map(option => option.querySelector("span")?.textContent.trim()).filter(Boolean);
    const aliases = Object.fromEntries([...picker.querySelectorAll("[data-recipe-alias]")].map(input => [input.dataset.recipeAlias, input.value]));
    const selectedIds = selectedOptions.map(option => option.querySelector(".agenda-recipe-target").value);
    const aliasFields = picker.querySelector(".agenda-recipe-aliases");
    if (aliasFields) aliasFields.innerHTML = renderMealRecipeAliasFields(selectedIds, aliases);
    const summary = picker.querySelector(".agenda-recipe-summary");
    if (summary) {
        const previewNames = selectedNames.slice(0, 3).join(", ");
        const remainingCount = selectedNames.length - Math.min(selectedNames.length, 3);
        summary.textContent = selectedNames.length
            ? `${selectedNames.length} valda: ${previewNames}${remainingCount ? `, +${remainingCount} fler` : ""}`
            : "Inga recept valda";
        summary.title = selectedNames.join(", ");
    }
    const clearButton = picker.querySelector("[data-clear-agenda-recipes]");
    if (clearButton) clearButton.disabled = selectedNames.length === 0;
    const noResults = picker.querySelector(".agenda-recipe-no-results");
    if (noResults) noResults.classList.toggle("hidden", !query || options.some(option => !option.hidden));
    picker.querySelectorAll(".agenda-recipe-category").forEach(group => {
        const hasVisibleRecipes = [...group.querySelectorAll(".agenda-recipe-choice")].some(option => !option.hidden);
        const hasSelectedRecipes = group.querySelector(".agenda-recipe-target:checked") !== null;
        group.hidden = !hasVisibleRecipes;
        group.open = query ? hasVisibleRecipes : hasSelectedRecipes;
    });
}

function readMealRecipeAliases(picker, recipeIds) {
    if (!picker) return {};
    const selectedIds = new Set(recipeIds);
    return Object.fromEntries([...picker.querySelectorAll("[data-recipe-alias]")]
        .map(input => [input.dataset.recipeAlias, input.value.trim()])
        .filter(([id, name]) => selectedIds.has(id) && name));
}

function appendAgendaLeadersOnlyField(container, entry) {
    if (!container || entry.kind === "meal") return;
    const scope = container.matches(".agenda-entry-scope") ? container : container.querySelector(".agenda-entry-scope");
    if (!scope) return;
    const label = document.createElement("label");
    label.className = "agenda-entry-leaders-only";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.dataset.agendaField = "leaders_only";
    checkbox.checked = Boolean(entry.leaders_only);
    const text = document.createElement("span");
    text.textContent = "Ledare";
    label.append(checkbox, text);
    const sharedChoice = scope.querySelector(".agenda-shared-choice");
    if (!sharedChoice) {
        scope.append(label);
        return;
    }
    const toggles = document.createElement("div");
    toggles.className = "agenda-scope-toggles";
    sharedChoice.before(toggles);
    toggles.append(sharedChoice, label);
}

function getAgendaDefaultEndTime(time) {
    const match = /^(\d{2}):(\d{2})$/.exec(time || "");
    if (!match) return "";
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    if (hours > 23 || minutes > 59) return "";
    const endMinutes = hours * 60 + minutes + 60;
    return endMinutes < 1440 ? `${String(Math.floor(endMinutes / 60)).padStart(2, "0")}:${String(endMinutes % 60).padStart(2, "0")}` : "";
}

function updateAgendaEndTimeFromStart(startInput, endInput, previousStart) {
    const previousDefaultEnd = getAgendaDefaultEndTime(previousStart);
    if (!endInput.value || endInput.value === previousDefaultEnd) {
        endInput.value = getAgendaDefaultEndTime(startInput.value);
    }
}

function parseAgendaMaterials(value) {
    return [...new Set(String(value || "").split(/\r?\n/).map(name => name.trim()).filter(Boolean))];
}

function createAgendaMaterialsField(materials) {
    const label = document.createElement("label");
    label.className = "agenda-entry-field agenda-entry-materials";
    const caption = document.createElement("span");
    caption.textContent = "Materiel (en sak per rad)";
    const textarea = document.createElement("textarea");
    textarea.dataset.agendaField = "materials";
    textarea.rows = 3;
    textarea.placeholder = "Skriv här...";
    textarea.value = Array.isArray(materials) ? materials.join("\n") : "";
    label.append(caption, textarea);
    return label;
}

function renderAgendaEditor() {
    const startDate = document.getElementById("arrangementStartDate").value;
    const endDate = document.getElementById("arrangementEndDate").value || startDate;
    const selectedDepartments = getSelectedArrangementDepartments();
    draftAgenda.sort((left, right) => left.date.localeCompare(right.date) || (left.time || "99:99").localeCompare(right.time || "99:99"));
    arrangementAgendaList.innerHTML = draftAgenda.map(entry => {
        const recipeField = entry.kind === "meal" ? renderMealRecipePicker(entry) : "";
        const sourceField = entry.kind === "activity" ? `<label class="agenda-entry-field"><span>Aktivitet</span><select data-agenda-field="source">${getCatalogOptions(entry.kind, entry.source_type, entry.source_id, entry.title)}</select></label>` : "";
        const shared = entry.shared !== false;
        const scopeDepartments = shared
            ? selectedDepartments.filter(department => !(entry.excluded_departments || []).includes(department))
            : entry.departments;
        const scopeOptions = departments.map(department => {
            const isActive = selectedDepartments.includes(department);
            const isChecked = scopeDepartments?.includes(department);
            return `<label class="arrangement-department-choice department-tone-${departments.indexOf(department)}"><input class="agenda-department-target" type="checkbox" value="${escapeArrangementHtml(department)}"${isChecked ? " checked" : ""}${isActive ? "" : " disabled"}><span>${escapeArrangementHtml(department)}</span></label>`;
        }).join("");
        const inactiveScopeNote = !shared && entry.departments?.some(department => !selectedDepartments.includes(department))
            ? `<small class="agenda-scope-hidden-note">Posten visas bara om dess avdelning väljs för arrangemanget.</small>`
            : "";
        const scopeField = `<div class="agenda-entry-scope"><span>${shared ? "Avdelningar som deltar" : "Gäller avdelningar"}</span><label class="agenda-shared-choice"><input data-agenda-field="shared" type="checkbox"${shared ? " checked" : ""}>Gemensamt för alla</label>${shared ? "<small class=\"agenda-scope-help\">Avmarkera avdelningar som inte ska delta.</small>" : ""}<div class="agenda-scope-options">${scopeOptions}</div>${inactiveScopeNote}</div>`;
        return `<article class="arrangement-agenda-entry" data-agenda-id="${escapeArrangementHtml(entry.id)}"><div class="arrangement-agenda-entry-top"><strong>${escapeArrangementHtml(entry.title || (entry.kind === "meal" ? "Måltid" : entry.kind === "activity" ? "Aktivitet" : "Programpunkt"))}</strong><button class="agenda-entry-remove" type="button" data-remove-agenda="${escapeArrangementHtml(entry.id)}" aria-label="Ta bort programpunkt" title="Ta bort programpunkt">&times;</button></div><div class="arrangement-agenda-entry-grid"><label class="agenda-entry-field"><span>Datum</span><input data-agenda-field="date" type="date" min="${escapeArrangementHtml(startDate)}" max="${escapeArrangementHtml(endDate)}" value="${escapeArrangementHtml(entry.date)}" required></label><label class="agenda-entry-field"><span>Start</span><input data-agenda-field="time" type="time" value="${escapeArrangementHtml(entry.time)}"></label><label class="agenda-entry-field"><span>Slut</span><input data-agenda-field="end_time" type="time" value="${escapeArrangementHtml(entry.end_time || "")}"></label><label class="agenda-entry-field"><span>Typ</span><select data-agenda-field="kind"><option value="meal"${entry.kind === "meal" ? " selected" : ""}>Mat</option><option value="activity"${entry.kind === "activity" ? " selected" : ""}>Aktivitet</option><option value="program"${entry.kind === "program" ? " selected" : ""}>Program</option></select></label>${recipeField}${sourceField}<label class="agenda-entry-field agenda-entry-title"><span>Namn</span><input data-agenda-field="title" type="text" maxlength="160" value="${escapeArrangementHtml(entry.title)}" required placeholder="Till exempel lägerbål"></label><label class="agenda-entry-field"><span>Ansvarig</span><input data-agenda-field="responsible" type="text" maxlength="120" value="${escapeArrangementHtml(entry.responsible || "")}" placeholder="Namn"></label><label class="agenda-entry-field agenda-entry-notes"><span>Anteckning</span><input data-agenda-field="notes" type="text" maxlength="240" value="${escapeArrangementHtml(entry.notes)}" placeholder="Valfri notering"></label>${scopeField}</div></article>`;
    }).join("");
    arrangementAgendaList.querySelectorAll(".arrangement-agenda-entry").forEach(row => {
        const entry = draftAgenda.find(item => item.id === row.dataset.agendaId);
        if (!entry) return;
        const grid = row.querySelector(".arrangement-agenda-entry-grid");
        addCampfireFields(grid, entry);
        grid.append(createAgendaMaterialsField(entry.materials));
        appendAgendaLeadersOnlyField(grid, entry);
        row.classList.toggle("arrangement-agenda-entry--leaders-only", entry.kind !== "meal" && Boolean(entry.leaders_only));
    });
    arrangementAgendaList.querySelectorAll(".agenda-recipe-picker:not(.agenda-campfire-picker)").forEach(updateMealRecipePicker);
    arrangementAgendaEmpty.classList.toggle("hidden", draftAgenda.length > 0);
}

function renderAgendaParticipantEditor(arrangement, entry) {
    const inherited = window.GTScoutParticipants.resolve(arrangement, entry.date);
    const effective = window.GTScoutParticipants.resolve(arrangement, entry.date, entry);
    const own = Boolean(window.GTScoutParticipants.normalizeOverride(entry.participants_override, arrangement.departments));
    const scopeNote = entry.kind === "meal" ? "" : `<small>Tomma fält använder dagens antal. Ange 0 om någon inte deltar.</small>`;
    const summary = `${getParticipantSummary(arrangement.departments, effective.participants, true)} · ${own ? "Eget antal" : "Dagens antal"}`;
    return `<fieldset class="agenda-participants-editor"><legend>Deltagare</legend><input class="hidden" type="radio" name="agendaParticipantMode" value="day"${own ? "" : " checked"}><input class="hidden" type="radio" name="agendaParticipantMode" value="own"${own ? " checked" : ""}><div class="agenda-participants-heading"><p data-agenda-participant-summary aria-live="polite">${escapeArrangementHtml(summary)}</p><button class="btn-secondary agenda-participants-toggle" type="button" data-toggle-agenda-participants aria-expanded="false" aria-controls="agendaParticipantFields">${own ? "Redigera antal" : "Anpassa antal"}</button></div><div id="agendaParticipantFields" class="agenda-participant-fields hidden" data-agenda-participant-fields>${scopeNote}${renderParticipantTable(arrangement.departments, entry.participants_override, true, inherited.participants)}<button class="btn-secondary agenda-participants-reset${own ? "" : " hidden"}" type="button" data-reset-agenda-participants>Återställ till dagens antal</button></div></fieldset>`;
}

function updateAgendaParticipantEditor(arrangement) {
    const entry = readAgendaEntryDialog();
    const container = agendaEntryDialogFields.querySelector("[data-agenda-participant-fields]");
    if (!container) return;
    const own = agendaEntryDialogFields.querySelector('[name="agendaParticipantMode"]:checked')?.value === "own";
    agendaEntryDialogFields.querySelector("[data-reset-agenda-participants]").classList.toggle("hidden", !own);
    const toggle = agendaEntryDialogFields.querySelector("[data-toggle-agenda-participants]");
    toggle.textContent = container.classList.contains("hidden") ? (own ? "Redigera antal" : "Anpassa antal") : "Dölj antal";
    const inherited = window.GTScoutParticipants.resolve(arrangement, entry.date);
    updateParticipantInputTotals(container, arrangement.departments, inherited.participants);
    const effective = window.GTScoutParticipants.resolve(arrangement, entry.date, entry);
    agendaEntryDialogFields.querySelector("[data-agenda-participant-summary]").textContent = `${getParticipantSummary(arrangement.departments, effective.participants, true)} · ${own ? "Eget antal" : "Dagens antal"}`;
}

function renderAgendaAttendanceAddition(person, canEdit) {
    const attendeeDepartments = ["Gäst", "Förälder", "Funktionär", ...departments];
    const options = [...new Set(attendeeDepartments)].map(department =>
        `<option value="${escapeArrangementHtml(department)}"${person.department === department ? " selected" : ""}>${escapeArrangementHtml(department)}</option>`
    ).join("");
    const statuses = getAttendanceStatusLabels();
    const statusOptions = Object.entries(statuses).map(([value, label]) =>
        `<option value="${value}"${person.status === value ? " selected" : ""}>${label}</option>`
    ).join("");
    if (!canEdit) {
        return `<div class="agenda-attendance-person">${renderAgendaAttendancePersonInfo(person)}</div>`;
    }
    return `<details class="agenda-attendance-addition" data-agenda-attendance-addition data-person-id="${escapeArrangementHtml(person.id)}"${person.name ? "" : " open"}><summary data-agenda-attendee-summary>${renderAgendaAttendancePersonInfo(person)}</summary><div class="agenda-attendance-addition-fields"><label><span>Namn</span><input type="text" maxlength="120" data-agenda-attendee-name value="${escapeArrangementHtml(person.name)}" required></label><label><span>Grupp</span><select data-agenda-attendee-department>${options}</select></label><label><span>Status</span><select data-agenda-attendee-status>${statusOptions}</select></label><label class="agenda-attendance-addition-comment"><span>Kommentar</span><textarea rows="2" maxlength="2000" data-agenda-attendee-comment>${escapeArrangementHtml(person.comment)}</textarea></label><label><span>Eventuell Allergi</span><textarea rows="2" maxlength="500" data-agenda-attendee-allergy-details>${escapeArrangementHtml(person.has_allergy ? person.allergy_details || "Allergi ej specificerad" : "")}</textarea></label><button class="arrangement-attendee-remove" type="button" data-remove-agenda-attendee aria-label="Ta bort ${escapeArrangementHtml(person.name)}">Ta bort</button></div></details>`;
}

function updateAgendaAttendanceAdditionSummary(row) {
    const statuses = getAttendanceStatusLabels();
    const name = row.querySelector("[data-agenda-attendee-name]").value.trim();
    const department = row.querySelector("[data-agenda-attendee-department]").value;
    const status = row.querySelector("[data-agenda-attendee-status]").value;
    row.querySelector("[data-agenda-attendee-summary-name]").textContent = name || "Ny deltagare";
    const hasAllergy = Boolean(row.querySelector("[data-agenda-attendee-allergy-details]")?.value.trim());
    row.querySelector("[data-agenda-attendee-summary-meta]").textContent = `${department} · ${statuses[status] || statuses.planned}${hasAllergy ? " · MATALLERGI" : ""}`;
}

function updateAgendaAttendanceCount(editor) {
    const inherited = editor.querySelectorAll("[data-agenda-attendance-person]").length;
    const additions = [...editor.querySelectorAll("[data-agenda-attendee-name]")].filter(input => input.value.trim()).length;
    const count = editor.querySelector("[data-agenda-attendance-count]");
    const label = `· ${formatAgendaAttendanceCount(inherited + additions)}`;
    if (count.textContent !== label) count.textContent = label;
}

function openAgendaAttendeeDetails(trigger, arrangementId, entryId) {
    const attendance = window.GTScoutArrangementAttendance;
    if (isSharedArrangementView || !attendance?.canRead?.() || agendaAttendeeContext) return;
    const row = trigger.closest("[data-agenda-attendance-addition]");
    const person = row
        ? {
            name: row.querySelector("[data-agenda-attendee-name]").value.trim(),
            department: row.querySelector("[data-agenda-attendee-department]").value,
            status: row.querySelector("[data-agenda-attendee-status]").value,
            comment: row.querySelector("[data-agenda-attendee-comment]").value,
            has_allergy: Boolean(row.querySelector("[data-agenda-attendee-allergy-details]")?.value.trim()),
            allergy_details: row.querySelector("[data-agenda-attendee-allergy-details]")?.value || ""
        }
        : getAgendaAttendanceData(arrangementId).attendees.find(candidate =>
            candidate.id === trigger.dataset.agendaAttendeeDetail
            && (candidate.scope !== "agenda" || candidate.agenda_id === entryId));
    const statuses = getAttendanceStatusLabels();
    document.getElementById("agendaAttendeeTitle").textContent = person ? person.name || "Ny deltagare" : "Kunde inte visa deltagaren";
    document.getElementById("agendaAttendeeMeta").textContent = person ? `${person.department} · ${statuses[person.status] || statuses.planned}` : "";
    document.getElementById("agendaAttendeeComment").textContent = person ? person.comment || "Ingen kommentar." : "Deltagaren finns inte längre i listan.";
    document.getElementById("agendaAttendeeAllergy").classList.toggle("hidden", !person?.has_allergy);
    document.getElementById("agendaAttendeeAllergyDetails").textContent = person?.has_allergy
        ? person.allergy_details || "Allergi ej specificerad."
        : "";
    agendaAttendeeContext = {
        trigger,
        userId: window.GTScoutAuth?.getUser?.()?.id,
        karId: window.GTScoutAuth?.getState?.()?.karId
    };
    [...document.body.children].filter(element => element !== agendaAttendeeModal && element.tagName !== "SCRIPT").forEach(element => {
        agendaAttendeeInertState.set(element, element.inert);
        element.inert = true;
    });
    agendaAttendeeModal.classList.remove("hidden");
    document.getElementById("closeAgendaAttendeeModal").focus();
}

function closeAgendaAttendeeDetails(force = false) {
    const context = agendaAttendeeContext;
    agendaAttendeeModal.classList.add("hidden");
    agendaAttendeeContext = null;
    ["agendaAttendeeTitle", "agendaAttendeeMeta", "agendaAttendeeComment", "agendaAttendeeAllergyDetails"].forEach(id => {
        document.getElementById(id).textContent = "";
    });
    document.getElementById("agendaAttendeeAllergy").classList.add("hidden");
    agendaAttendeeInertState.forEach((inert, element) => { element.inert = inert; });
    agendaAttendeeInertState.clear();
    if (!force && context) {
        const fallback = !agendaEntryModal.classList.contains("hidden")
            ? document.getElementById("closeAgendaEntryModal")
            : document.getElementById("closeAgendaEntryDetail");
        (context.trigger.isConnected ? context.trigger : fallback)?.focus();
    }
}

function renderAgendaAttendanceEditor(arrangement, entry) {
    const attendance = window.GTScoutArrangementAttendance;
    if (isSharedArrangementView || arrangement.local_only || !attendance?.canRead?.()) return "";
    if (attendance.isLoading?.()) {
        return `<fieldset class="agenda-attendance-editor"><legend>Namngivna deltagare</legend><p>Hämtar deltagarlistan. Spara programpunkten igen när den har laddats.</p></fieldset>`;
    }
    if (attendance.getError?.()) {
        return `<fieldset class="agenda-attendance-editor"><legend>Namngivna deltagare</legend><p class="arrangement-attendance-error">Kunde inte läsa deltagarlistan: ${escapeArrangementHtml(attendance.getError())}</p></fieldset>`;
    }
    const data = getAgendaAttendanceData(arrangement.id);
    const baseAttendees = data.attendees.filter(person => person.scope !== "agenda");
    const additions = data.attendees.filter(person => person.scope === "agenda" && person.agenda_id === entry.id);
    const override = data.agenda_overrides?.[entry.id] || { included_ids: [], excluded_ids: [] };
    const included = new Set(override.included_ids || []);
    const excluded = new Set(override.excluded_ids || []);
    const canEdit = attendance.canWrite?.() && isArrangementDetailEditable(arrangement);
    if (!canEdit && !baseAttendees.length && !additions.length) return "";
    const baseRows = baseAttendees.length
        ? baseAttendees.map(person => {
            const attending = isAttendingOnDate(person, entry.date);
            const checked = attending && (included.has(person.id) || (!excluded.has(person.id) && person.status !== "declined"));
            return `<div class="agenda-attendance-person"><input type="checkbox" aria-label="Deltar: ${escapeArrangementHtml(person.name)}" data-agenda-attendance-person="${escapeArrangementHtml(person.id)}"${!attending ? ' data-agenda-attendance-unavailable="true"' : ""}${checked ? " checked" : ""}${canEdit && attending ? "" : " disabled"}>${renderAgendaAttendancePersonInfo(person)}</div>`;
        }).join("")
        : `<p class="agenda-attendance-empty">Ingen deltagarlista från arrangemanget ännu.</p>`;
    const extraRows = additions.map(person => renderAgendaAttendanceAddition(person, canEdit)).join("");
    const addButton = canEdit
        ? `<button class="btn-secondary agenda-attendance-add" type="button" data-add-agenda-attendee>Lägg till bara på den här programpunkten</button>`
        : "";
    return `<details class="agenda-attendance-editor" data-agenda-attendance-editor><summary>Namngivna deltagare <span class="agenda-attendance-count" data-agenda-attendance-count>· ${formatAgendaAttendanceCount(baseAttendees.length + additions.length)}</span></summary><div class="agenda-attendance-content"><p>Listan ärvs från arrangemanget. Avmarkera någon som inte deltar här, eller lägg till en person bara för den här programpunkten. Deltagare som inte är anmälda den här dagen kan inte väljas.</p><div class="agenda-attendance-inherited-list">${baseRows}</div><div class="agenda-attendance-additions">${extraRows}</div>${addButton}</div></details>`;
}

function renderAgendaEntryDialog(arrangement, entry, focusField = "title") {
    activeAgendaArrangementId = arrangement.id;
    activeAgendaEntryId = entry.id;
    const selectedDepartments = arrangement.departments?.length ? arrangement.departments : departments;
    const recipeField = entry.kind === "meal" ? renderMealRecipePicker(entry) : "";
    const sourceField = entry.kind === "activity" ? `<label class="agenda-entry-field"><span>Aktivitet</span><select data-agenda-field="source">${getCatalogOptions(entry.kind, entry.source_type, entry.source_id, entry.title)}</select></label>` : "";
    const shared = entry.shared !== false;
    const scopeDepartments = shared
        ? selectedDepartments.filter(department => !(entry.excluded_departments || []).includes(department))
        : entry.departments;
    const scopeOptions = selectedDepartments.map(department => {
        const isChecked = scopeDepartments?.includes(department);
        return `<label class="arrangement-department-choice department-tone-${departments.indexOf(department)}"><input class="agenda-department-target" type="checkbox" value="${escapeArrangementHtml(department)}"${isChecked ? " checked" : ""}><span>${escapeArrangementHtml(department)}</span></label>`;
    }).join("");
    const inactiveScopeNote = !shared && entry.departments?.some(department => !selectedDepartments.includes(department))
        ? `<small class="agenda-scope-hidden-note">Posten visas bara om dess avdelning väljs för arrangemanget.</small>`
        : "";
    agendaEntryDialogFields.innerHTML = `<div class="agenda-entry-scope"><span>${shared ? "Avdelningar som deltar" : "Gäller avdelningar"}</span><label class="agenda-shared-choice"><input data-agenda-field="shared" type="checkbox"${shared ? " checked" : ""}>Gemensamt för alla</label>${shared ? "<small class=\"agenda-scope-help\">Avmarkera avdelningar som inte ska delta.</small>" : ""}<div class="agenda-scope-options">${scopeOptions}</div>${inactiveScopeNote}</div><label class="agenda-entry-field agenda-entry-title"><span>Namn</span><input data-agenda-field="title" type="text" maxlength="160" value="${escapeArrangementHtml(entry.title)}" required placeholder="${entry.kind === "meal" ? "Till exempel Frukost" : "Till exempel lägerbål"}"></label><label class="agenda-entry-field"><span>Datum</span><input data-agenda-field="date" type="date" min="${escapeArrangementHtml(arrangement.start_date)}" max="${escapeArrangementHtml(arrangement.end_date)}" value="${escapeArrangementHtml(entry.date)}" required></label><label class="agenda-entry-field"><span>Start</span><input data-agenda-field="time" type="time" value="${escapeArrangementHtml(entry.time || "")}"></label><label class="agenda-entry-field"><span>Slut</span><input data-agenda-field="end_time" type="time" value="${escapeArrangementHtml(entry.end_time || "")}"></label><label class="agenda-entry-field"><span>Typ</span><select data-agenda-field="kind"><option value="meal"${entry.kind === "meal" ? " selected" : ""}>Mat</option><option value="activity"${entry.kind === "activity" ? " selected" : ""}>Aktivitet</option><option value="program"${entry.kind === "program" ? " selected" : ""}>Program</option></select></label>${recipeField}${sourceField}<label class="agenda-entry-field"><span>Ansvarig</span><input data-agenda-field="responsible" type="text" maxlength="120" value="${escapeArrangementHtml(entry.responsible || "")}" placeholder="Namn"></label><label class="agenda-entry-field agenda-entry-notes"><span>Anteckningar</span><textarea data-agenda-field="notes" rows="3" maxlength="240" placeholder="Skriv anteckningar">${escapeArrangementHtml(entry.notes)}</textarea></label>`;
    addCampfireFields(agendaEntryDialogFields, entry);
    agendaEntryDialogFields.append(createAgendaMaterialsField(entry.materials));
    appendAgendaLeadersOnlyField(agendaEntryDialogFields, entry);
    agendaEntryDialogFields.insertAdjacentHTML("beforeend", renderAgendaParticipantEditor(arrangement, entry));
    agendaEntryDialogFields.insertAdjacentHTML("beforeend", renderAgendaAttendanceEditor(arrangement, entry));
    const startTimeInput = agendaEntryDialogFields.querySelector('[data-agenda-field="time"]');
    if (startTimeInput) startTimeInput.dataset.previousValue = startTimeInput.value;
    const entryLabel = entry.kind === "meal" ? "måltid" : "programpunkt";
    document.getElementById("agendaEntryDialogTitle").textContent = activeAgendaEntryIsCopy ? `Kopiera ${entryLabel}` : activeAgendaEntryIsNew ? `Ny ${entryLabel}` : `Redigera ${entryLabel}`;
    document.getElementById("agendaEntryDialogStatus").textContent = "";
    document.getElementById("copyAgendaEntryBtn").classList.toggle("hidden", !isArrangementEditable(arrangement) || activeAgendaEntryIsCopy || activeAgendaEntryIsNew);
    document.getElementById("deleteAgendaEntryBtn").classList.toggle("hidden", !isArrangementEditable(arrangement) || activeAgendaEntryIsCopy || activeAgendaEntryIsNew);
    document.getElementById("saveAgendaEntryBtn").textContent = activeAgendaEntryIsCopy ? "Lägg till kopia" : activeAgendaEntryIsNew ? "Lägg till" : "Spara";
    agendaEntryModal.classList.remove("hidden");
    agendaEntryDialogFields.querySelector(`[data-agenda-field="${focusField}"]`)?.focus();
    updateMealRecipePicker(agendaEntryDialogFields.querySelector(".agenda-recipe-picker:not(.agenda-campfire-picker)"));
}

function readAgendaEntryDialog() {
    const value = field => agendaEntryDialogFields.querySelector(`[data-agenda-field="${field}"]`)?.value || "";
    const selectedSource = value("source");
    const [sourceType = "", ...sourceParts] = selectedSource.split(":");
    const kind = value("kind");
    const existingEntry = arrangements.find(item => item.id === activeAgendaArrangementId)?.agenda.find(entry => entry.id === activeAgendaEntryId);
    const recipeIds = [...agendaEntryDialogFields.querySelectorAll(".agenda-recipe-target:checked")].map(input => input.value);
    const shared = agendaEntryDialogFields.querySelector('[data-agenda-field="shared"]')?.checked !== false;
    const leadersOnly = agendaEntryDialogFields.querySelector('[data-agenda-field="leaders_only"]')?.checked === true;
    const selectedScopeDepartments = [...agendaEntryDialogFields.querySelectorAll(".agenda-department-target:checked")].map(input => input.value);
    const activeDepartments = [...agendaEntryDialogFields.querySelectorAll(".agenda-department-target")].map(input => input.value);
    return {
        id: activeAgendaEntryId,
        date: value("date"),
        time: value("time"),
        end_time: value("end_time"),
        kind,
        leaders_only: kind !== "meal" && leadersOnly,
        meal_type: existingEntry?.meal_type || "",
        source_type: kind === "meal" ? recipeIds.length ? "recipe" : "" : sourceParts.length ? sourceType : "",
        source_id: kind === "meal" ? recipeIds[0] || "" : sourceParts.join(":"),
        recipe_ids: recipeIds,
        campfire_items: kind === "campfire" ? readCampfireItems(agendaEntryDialogFields.querySelector(".agenda-campfire-picker")) : [],
        recipe_aliases: readMealRecipeAliases(agendaEntryDialogFields.querySelector(".agenda-recipe-picker"), recipeIds),
        participants_override: agendaEntryDialogFields.querySelector('[name="agendaParticipantMode"]:checked')?.value === "own"
            ? readParticipantInputs(agendaEntryDialogFields.querySelector("[data-agenda-participant-fields]")) : null,
        shared,
        departments: shared ? [] : selectedScopeDepartments,
        excluded_departments: shared ? activeDepartments.filter(department => !selectedScopeDepartments.includes(department)) : [],
        title: value("title").trim(),
        responsible: value("responsible").trim(),
        notes: value("notes").trim(),
        materials: parseAgendaMaterials(value("materials"))
    };
}

function readAgendaAttendance(arrangementId, entryId) {
    const attendance = window.GTScoutArrangementAttendance;
    if (!attendance?.canRead?.() || attendance.isLoading?.() || attendance.getError?.()) return null;
    const editor = agendaEntryDialogFields.querySelector("[data-agenda-attendance-editor]");
    if (!editor) return null;
    const data = getAgendaAttendanceData(arrangementId);
    const selectedIds = [];
    const excludedIds = [];
    const unavailableIds = [];
    editor.querySelectorAll("[data-agenda-attendance-person]").forEach(input => {
        if (input.dataset.agendaAttendanceUnavailable === "true") {
            unavailableIds.push(input.dataset.agendaAttendancePerson);
            return;
        }
        (input.checked ? selectedIds : excludedIds).push(input.dataset.agendaAttendancePerson);
    });
    const previousOverride = data.agenda_overrides?.[entryId] || { included_ids: [], excluded_ids: [] };
    const unavailable = new Set(unavailableIds);
    selectedIds.push(...(previousOverride.included_ids || []).filter(id => unavailable.has(id)));
    excludedIds.push(...(previousOverride.excluded_ids || []).filter(id => unavailable.has(id)));
    const additions = [...editor.querySelectorAll("[data-agenda-attendance-addition]")].map(row => {
        const allergy = row.querySelector("[data-agenda-attendee-allergy-details]")?.value.trim() || "";
        return {
            id: row.dataset.personId || crypto.randomUUID(),
            scout_id: null,
            name: row.querySelector("[data-agenda-attendee-name]")?.value.trim() || "",
            department: row.querySelector("[data-agenda-attendee-department]")?.value || "Gäst",
            status: row.querySelector("[data-agenda-attendee-status]")?.value || "planned",
            comment: row.querySelector("[data-agenda-attendee-comment]")?.value || "",
            has_allergy: Boolean(allergy),
            allergy_details: allergy,
            scope: "agenda",
            agenda_id: entryId
        };
    }).filter(person => person.name);
    data.attendees = data.attendees
        .filter(person => person.scope !== "agenda" || person.agenda_id !== entryId)
        .concat(additions);
    data.agenda_overrides[entryId] = {
        included_ids: [...new Set(selectedIds)],
        excluded_ids: [...new Set(excludedIds)]
    };
    return data;
}

function readAgendaFromDom() {
    return [...arrangementAgendaList.querySelectorAll(".arrangement-agenda-entry")].map(row => {
        const value = field => row.querySelector(`[data-agenda-field="${field}"]`)?.value || "";
        const selectedSource = value("source");
        const [sourceType = "", ...sourceParts] = selectedSource.split(":");
        const kind = value("kind");
        const existingEntry = draftAgenda.find(entry => entry.id === row.dataset.agendaId);
        const recipeIds = [...row.querySelectorAll(".agenda-recipe-target:checked")].map(input => input.value);
        const shared = row.querySelector('[data-agenda-field="shared"]')?.checked !== false;
        const leadersOnly = row.querySelector('[data-agenda-field="leaders_only"]')?.checked === true;
        const selectedScopeDepartments = [...row.querySelectorAll(".agenda-department-target:checked")].map(input => input.value);
        const activeDepartments = getSelectedArrangementDepartments();
        return {
            id: row.dataset.agendaId,
            date: value("date"),
            time: value("time"),
            end_time: value("end_time"),
            kind,
            leaders_only: kind !== "meal" && leadersOnly,
            meal_type: existingEntry?.meal_type || "",
            source_type: kind === "meal" ? recipeIds.length ? "recipe" : "" : sourceParts.length ? sourceType : "",
            source_id: kind === "meal" ? recipeIds[0] || "" : sourceParts.join(":"),
            recipe_ids: recipeIds,
            campfire_items: kind === "campfire" ? readCampfireItems(row.querySelector(".agenda-campfire-picker")) : [],
            recipe_aliases: readMealRecipeAliases(row.querySelector(".agenda-recipe-picker"), recipeIds),
            participants_override: existingEntry?.participants_override || null,
            shared,
            departments: shared ? [] : selectedScopeDepartments,
            excluded_departments: shared ? activeDepartments.filter(department => !selectedScopeDepartments.includes(department)) : [],
            title: value("title").trim(),
            responsible: value("responsible").trim(),
            notes: value("notes").trim(),
            materials: parseAgendaMaterials(value("materials"))
        };
    });
}

function syncDraftAgenda() {
    draftAgenda = readAgendaFromDom();
}

function getArrangementDateSpan(startDate, endDate) {
    const start = Date.parse(`${startDate}T00:00:00Z`);
    const end = Date.parse(`${endDate}T00:00:00Z`);
    if (!Number.isFinite(start) || !Number.isFinite(end)) return 0;
    return Math.max(0, Math.round((end - start) / 86400000));
}

function addDaysToArrangementDate(date, days) {
    const timestamp = Date.parse(`${date}T00:00:00Z`);
    if (!Number.isFinite(timestamp)) return date || "";
    const result = new Date(timestamp);
    result.setUTCDate(result.getUTCDate() + days);
    return result.toISOString().slice(0, 10);
}

async function openArrangementEditor(item = null, focusAgendaId = "", isCopy = false) {
    await defaultRoleDefinitionsLoaded;
    const form = arrangementForm;
    form.dataset.arrangementId = item && !isCopy ? item.id : "";
    document.getElementById("arrangementModalTitle").textContent = isCopy ? "Kopiera arrangemang" : item ? "Redigera arrangemang" : "Nytt arrangemang";
    document.getElementById("arrangementTitle").value = isCopy ? `Kopia av ${item.title}` : item?.title || "";
    document.getElementById("arrangementDescription").value = item?.description || "";
    document.getElementById("arrangementType").value = item?.type || "Hajk";
    document.getElementById("arrangementStatus").value = isCopy ? "planned" : item?.status || "planned";
    document.getElementById("arrangementStartDate").value = item?.start_date || new Date().toISOString().slice(0, 10);
    document.getElementById("arrangementEndDate").value = item?.end_date || item?.start_date || new Date().toISOString().slice(0, 10);
    document.getElementById("arrangementStartDate").dataset.previousValue = document.getElementById("arrangementStartDate").value;
    document.getElementById("arrangementStartTime").value = item?.start_time || "";
    document.getElementById("arrangementEndTime").value = item?.end_time || "";
    document.getElementById("arrangementLocation").value = item?.location || "";
    document.getElementById("arrangementCoordinates").value = item?.latitude !== null && item?.latitude !== undefined && item?.longitude !== null && item?.longitude !== undefined
        ? `${item.latitude}, ${item.longitude}`
        : "";
    const arrangementSunInfo = document.getElementById("arrangementSunInfo");
    const arrangementStartDateInput = document.getElementById("arrangementStartDate");
    const updateArrangementSunInfo = () => {
        const coordinates = window.GTScoutSunTimes?.parseCoordinates(document.getElementById("arrangementCoordinates").value);
        const info = getArrangementSunInfo(arrangementStartDateInput.value, { latitude: coordinates?.lat ?? null, longitude: coordinates?.lon ?? null });
        arrangementSunInfo.innerHTML = info ? formatSunInfoHtml(info) : "";
        arrangementSunInfo.title = info
            ? `Soluppgång och solnedgång ${info.source === "arrangement" ? "på arrangemangets plats" : info.source === "kar" ? "på kårens hemmaplats" : "på standardplatsen (Gullbrandstorp)"}`
            : "";
        arrangementSunInfo.classList.toggle("hidden", !info);
    };
    arrangementStartDateInput.oninput = updateArrangementSunInfo;
    // Tidigare platser – alla namn i dropdownen, koordinater autofylls när de finns.
    // Vid konflikt (samma namn, olika koordinater) används den senaste och användaren varnas.
    const knownLocations = new Map();
    arrangements.forEach(entry => {
        const name = String(entry.location || "").trim();
        if (!name) return;
        const hasCoordinates = entry.latitude !== null && entry.latitude !== undefined && entry.longitude !== null && entry.longitude !== undefined;
        const existing = knownLocations.get(name);
        if (!existing) {
            knownLocations.set(name, {
                coordinates: hasCoordinates ? { lat: entry.latitude, lon: entry.longitude } : null,
                hasConflict: false,
                latestDate: entry.start_date || ""
            });
        } else {
            if (hasCoordinates) {
                const newCoords = { lat: entry.latitude, lon: entry.longitude };
                if (existing.coordinates && (existing.coordinates.lat !== newCoords.lat || existing.coordinates.lon !== newCoords.lon)) {
                    existing.hasConflict = true;
                }
                if ((entry.start_date || "") >= existing.latestDate) {
                    existing.coordinates = newCoords;
                    existing.latestDate = entry.start_date || "";
                }
            }
        }
    });
    document.getElementById("arrangementLocationOptions").innerHTML = [...knownLocations.keys()]
        .sort((left, right) => left.localeCompare(right, "sv"))
        .map(name => `<option value="${escapeArrangementHtml(name)}"></option>`)
        .join("");
    const arrangementLocationInput = document.getElementById("arrangementLocation");
    const arrangementCoordinatesBtn = document.getElementById("arrangementCoordinatesBtn");
    const updateLocationState = (isInitial = false) => {
        const name = arrangementLocationInput.value.trim();
        const entry = knownLocations.get(name);
        if (entry?.coordinates) {
            if (!isInitial) {
                document.getElementById("arrangementCoordinates").value = `${entry.coordinates.lat}, ${entry.coordinates.lon}`;
            }
            arrangementCoordinatesBtn.classList.remove("arrangement-coordinates-btn--missing");
            arrangementCoordinatesBtn.title = "Koordinater för soluppgång och solnedgång – annars används kårens hemmaplats";
            if (!isInitial && entry.hasConflict) {
                openArrangementCoordinatesDialog(arrangementCoordinatesBtn, `Platsen "${name}" har använts med olika koordinater. Den senaste används – kontrollera att den stämmer.`);
            }
        } else if (entry) {
            if (!isInitial) {
                document.getElementById("arrangementCoordinates").value = "";
            }
            arrangementCoordinatesBtn.classList.add("arrangement-coordinates-btn--missing");
            arrangementCoordinatesBtn.title = "Koordinater saknas för den här platsen – klicka för att lägga till";
        } else {
            if (!isInitial) {
                document.getElementById("arrangementCoordinates").value = "";
            }
            arrangementCoordinatesBtn.classList.remove("arrangement-coordinates-btn--missing");
            arrangementCoordinatesBtn.title = "Koordinater för soluppgång och solnedgång – annars används kårens hemmaplats";
        }
        updateArrangementSunInfo();
    };
    arrangementLocationInput.oninput = () => updateLocationState(false);
    arrangementLocationInput.onchange = () => updateLocationState(false);
    updateLocationState(true);
    updateArrangementSunInfo();
    document.getElementById("arrangementExperience").value = isCopy ? "" : item?.experience || item?.after_notes || "";
    document.getElementById("arrangementFormStatus").textContent = "";
    document.getElementById("deleteArrangementBtn").classList.toggle("hidden", !item || isCopy || !isArrangementDetailEditable(item));
    const isLocal = Boolean(item?.local_only) || !window.GTScoutArrangements?.canWrite();
    const localNotice = document.getElementById("arrangementLocalNotice");
    localNotice.textContent = "Endast på den här enheten – arrangemanget delas inte med kåren.";
    localNotice.classList.toggle("hidden", !isLocal);
    renderDepartmentOptions(item?.departments?.length ? item.departments : departments);
    draftParticipantDays = JSON.parse(JSON.stringify(item?.participant_days || {}));
    draftParticipants = {
        departments: Object.fromEntries(Object.entries(item?.participants?.departments || {}).map(([department, counts]) => [department, { ...counts }])),
        officials: item?.participants?.officials ?? null
    };
    draftResponsibilities = (item?.responsibilities || []).map(entry => {
        const roleDescription = entry.role_description || getRoleDefinition(entry.role)?.description || "";
        return { ...entry, id: isCopy ? crypto.randomUUID() : entry.id, role_description: roleDescription, description: entry.description || roleDescription };
    });
    renderResponsibilityList();
    const copiedAgendaIds = new Map();
    draftAgenda = (item?.agenda || []).map(entry => {
        const id = isCopy ? crypto.randomUUID() : entry.id;
        copiedAgendaIds.set(entry.id, id);
        return { ...entry, id };
    });
    draftEquipment = {
        ...(item?.equipment?.material_format === 1 || item?.equipment?.material_format === 2 || item?.equipment?.material_format === 3 || item?.equipment?.material_format === 4
            ? { material_format: item.equipment.material_format } : {}),
        items: (item?.equipment?.items || []).map(entry => ({
            ...entry,
            id: isCopy ? crypto.randomUUID() : entry.id,
            ...(Array.isArray(entry.trailer_allocations)
                ? { trailer_allocations: entry.trailer_allocations.map(allocation => ({ ...allocation })) } : {}),
            agenda_id: isCopy ? copiedAgendaIds.get(entry.agenda_id) || "" : entry.agenda_id
        })).filter(entry => entry.scope !== "agenda" || entry.agenda_id),
        tents_by_department: Object.fromEntries(Object.entries(item?.equipment?.tents_by_department || {}).map(([department, tents]) => [department, { ...tents }])),
        excluded_activity_materials: (item?.equipment?.excluded_activity_materials || []).map(entry => ({
            ...entry,
            agenda_id: isCopy ? copiedAgendaIds.get(entry.agenda_id) || "" : entry.agenda_id
        })).filter(entry => entry.agenda_id)
    };
    renderAgendaEditor();
    arrangementModal.classList.remove("hidden");
    if (focusAgendaId) {
        const row = [...arrangementAgendaList.querySelectorAll(".arrangement-agenda-entry")].find(entry => entry.dataset.agendaId === focusAgendaId);
        row?.scrollIntoView({ block: "center" });
        row?.querySelector('[data-agenda-field="title"]')?.focus();
    } else {
        document.getElementById("arrangementTitle").focus();
    }
}

function updateSyncStatus() {
    const loading = Boolean(window.GTScoutAuth?.getState().loading);
    const syncState = window.GTScoutArrangements?.getSyncState();
    arrangementSyncStatus.classList.toggle("planning-sync-status--error", Boolean(syncState?.error));
    arrangementSyncStatus.classList.toggle("detail-note-warning", !isSharedArrangementView && !loading && !window.GTScoutArrangements?.canRead());
    if (isSharedArrangementView) {
        arrangementSyncStatus.textContent = "Delat arrangemang · skrivskyddad visning";
        return;
    }
    if (loading) {
        arrangementSyncStatus.textContent = "Kontrollerar inloggning...";
        return;
    }
    if (!window.GTScoutArrangements?.canRead()) {
        arrangementSyncStatus.textContent = "Endast på den här enheten – arrangemang delas inte med kåren.";
        return;
    }
    if (syncState?.loading) {
        arrangementSyncStatus.textContent = "Hämtar arrangemang...";
        return;
    }
    if (syncState?.error) {
        arrangementSyncStatus.textContent = "Kunde inte hämta från databasen – använder lokal data.";
        return;
    }
    arrangementSyncStatus.textContent = window.GTScoutArrangements.canWrite()
        ? `Synkad med databasen (${arrangements.length} arrangemang)`
        : `Kårens arrangemang visas (${arrangements.length} st) – egna arrangemang sparas endast på den här enheten.`;
}

function readFormPayload() {
    const sunTimes = typeof window !== "undefined" ? window.GTScoutSunTimes : null;
    const coordinates = sunTimes?.parseCoordinates(document.getElementById("arrangementCoordinates")?.value) || null;
    return {
        id: arrangementForm.dataset.arrangementId || crypto.randomUUID(),
        title: document.getElementById("arrangementTitle").value.trim(),
        description: document.getElementById("arrangementDescription").value.trim(),
        type: document.getElementById("arrangementType").value,
        status: document.getElementById("arrangementStatus").value,
        start_date: document.getElementById("arrangementStartDate").value,
        end_date: document.getElementById("arrangementEndDate").value,
        start_time: document.getElementById("arrangementStartTime").value,
        end_time: document.getElementById("arrangementEndTime").value,
        location: document.getElementById("arrangementLocation").value.trim(),
        latitude: coordinates?.lat ?? null,
        longitude: coordinates?.lon ?? null,
        departments: getSelectedArrangementDepartments(),
        participants: draftParticipants,
        participant_days: draftParticipantDays,
        agenda: readAgendaFromDom(),
        responsibilities: readResponsibilitiesFromDom(),
        equipment: draftEquipment,
        experience: document.getElementById("arrangementExperience").value.trim()
    };
}

async function openResponsibilityDialog(arrangement, trigger, responsibility = null) {
    await defaultRoleDefinitionsLoaded;
    if (!isArrangementDetailEditable(arrangement)) return;
    activeResponsibilityArrangementId = arrangement.id;
    activeResponsibilityId = responsibility?.id || "";
    responsibilityDialogTrigger = trigger;
    document.getElementById("responsibilityDialogTitle").textContent = responsibility ? "Redigera ansvarig" : "Lägg till ansvarig";
    document.getElementById("saveResponsibilityBtn").textContent = responsibility ? "Spara ändringar" : "Lägg till ansvarig";
    const roleSelect = document.getElementById("responsibilityDialogRole");
    roleSelect.innerHTML = `<option value="">Övrig / egen roll</option>${getRoleDefinitions().map(role => `<option value="${escapeArrangementHtml(role.name)}">${escapeArrangementHtml(role.name)}</option>`).join("")}`;
    roleSelect.value = responsibility?.role || "";
    document.getElementById("responsibilityDialogPerson").value = responsibility?.person || "";
    document.getElementById("responsibilityDialogDescription").value = responsibility?.description || "";
    document.getElementById("responsibilityDialogStatus").textContent = "";
    document.getElementById("responsibilityCustomRoleName").value = "";
    document.getElementById("responsibilityCustomRoleDescription").value = "";
    document.getElementById("responsibilityRoleStatus").textContent = "";
    document.getElementById("responsibilityCustomRoleForm").classList.add("hidden");
    document.getElementById("toggleResponsibilityRoleForm").setAttribute("aria-expanded", "false");
    document.getElementById("saveResponsibilityBtn").disabled = false;
    responsibilityModal.classList.remove("hidden");
    roleSelect.focus();
}

function closeResponsibilityDialog() {
    const trigger = responsibilityDialogTrigger;
    responsibilityModal.classList.add("hidden");
    activeResponsibilityArrangementId = "";
    activeResponsibilityId = "";
    responsibilityDialogTrigger = null;
    document.getElementById("responsibilityDialogTitle").textContent = "Lägg till ansvarig";
    document.getElementById("saveResponsibilityBtn").textContent = "Lägg till ansvarig";
    if (trigger?.isConnected) trigger.focus();
}

async function saveScheduleGesture(arrangementId, entryId, changes) {
    const arrangement = arrangements.find(item => item.id === arrangementId);
    if (!arrangement || !isArrangementDetailEditable(arrangement)) return;
    const agenda = arrangement.agenda.map(entry => entry.id === entryId ? { ...entry, ...changes } : entry);
    try {
        const result = await window.GTScoutArrangements.save({ ...arrangement, agenda });
        const message = result.error
            ? "Tidsändringen sparades på den här enheten men kunde inte synkas."
            : result.localOnly ? "Tidsändringen sparades endast på den här enheten." : "Tidsändringen har sparats.";
        showArrangementToast(message, result.error ? "error" : result.localOnly ? "info" : "success");
        arrangementSyncStatus.textContent = result.localOnly
            ? result.error ? "Kunde inte nå databasen · ändringen finns bara på den här enheten" : "Endast på den här enheten – delas inte med kåren"
            : "Sparat i databasen";
    } catch (error) {
        showArrangementToast(error.message || "Kunde inte spara tidsändringen.", "error");
        renderArrangements();
    }
}

function clearScheduleGesture(gesture) {
    hideScheduleGesturePreview();
    gesture.wrapper.style.removeProperty("transform");
    gesture.wrapper.style.removeProperty("height");
    gesture.wrapper.style.removeProperty("overflow");
    gesture.wrapper.classList.remove("arrangement-schedule-event--dragging");
    if (gesture.card.hasPointerCapture(gesture.pointerId)) gesture.card.releasePointerCapture(gesture.pointerId);
}

arrangementsGrid.addEventListener("toggle", event => {
    const day = event.target;
    if (day.matches?.("details.arrangement-year-group[data-arrangement-year]")) {
        if (day.open) collapsedArrangementYears.delete(day.dataset.arrangementYear);
        else {
            collapsedArrangementYears.add(day.dataset.arrangementYear);
            if (collapseOpenArrangementsInYear(day)) {
                renderArrangements();
                return;
            }
        }
        updateCollapseAllArrangementButtons();
        return;
    }
    if (day.matches?.("details.arrangement-detail-notes[data-arrangement-id]")) {
        if (day.open) collapsedArrangementNotes.delete(day.dataset.arrangementId);
        else collapsedArrangementNotes.add(day.dataset.arrangementId);
        return;
    }
    if (day.matches?.("details.arrangement-checklist-overview[data-arrangement-id]")) {
        if (day.open) collapsedArrangementChecklist.delete(day.dataset.arrangementId);
        else collapsedArrangementChecklist.add(day.dataset.arrangementId);
        return;
    }
    if (day.matches?.("details.arrangement-equipment[data-arrangement-id]")) {
        if (day.open) collapsedArrangementEquipment.delete(day.dataset.arrangementId);
        else collapsedArrangementEquipment.add(day.dataset.arrangementId);
        return;
    }
    if (day.matches?.("details.arrangement-meal-summary[data-arrangement-id]")) {
        if (day.open) collapsedArrangementMeals.delete(day.dataset.arrangementId);
        else collapsedArrangementMeals.add(day.dataset.arrangementId);
        return;
    }
    if (day.matches?.("details.arrangement-card[data-arrangement-id]")) {
        if (day.open) {
            expandedArrangementIds.add(day.dataset.arrangementId);
        } else {
            const arrangementId = day.dataset.arrangementId;
            expandedArrangementIds.delete(arrangementId);
            expandedParticipantOverviewIds.delete(arrangementId);
            expandedAttendanceIds.delete(arrangementId);
            [...expandedAttendanceRowIds].filter(key => key.startsWith(`${arrangementId}:`)).forEach(key => expandedAttendanceRowIds.delete(key));
            arrangementDetailEditModes.delete(arrangementId);
            collapsedArrangementNotes.add(arrangementId);
            collapsedArrangementMeals.add(arrangementId);
            collapsedArrangementChecklist.add(arrangementId);
            collapsedArrangementEquipment.add(arrangementId);
            arrangementSchemaExpansion.delete(arrangementId);
            arrangementDayExpansion.delete(arrangementId);
            day.querySelectorAll("details").forEach(section => { section.open = false; });
        }
        day.classList.toggle("arrangement-card--wide", day.open && Number(day.dataset.departmentCount) > 2);
        updateStickyArrangementLocks();
        if (!day.open) renderArrangements();
        return;
    }
    if (day.matches?.("details.arrangement-schedule[data-arrangement-id]")) {
        if (day.open) arrangementSchemaExpansion.add(day.dataset.arrangementId);
        else {
            arrangementSchemaExpansion.delete(day.dataset.arrangementId);
            arrangementDayExpansion.delete(day.dataset.arrangementId);
            day.querySelectorAll("details.arrangement-day[open]").forEach(openDay => { openDay.open = false; });
        }
        return;
    }
    if (!day.matches?.("details.arrangement-day[data-arrangement-id]")) return;
    const openDates = new Set([...arrangementsGrid.querySelectorAll("details.arrangement-day[open]")]
        .filter(openDay => openDay.dataset.arrangementId === day.dataset.arrangementId)
        .map(openDay => openDay.dataset.arrangementDate));
    arrangementDayExpansion.set(day.dataset.arrangementId, openDates);
}, true);

arrangementsGrid.addEventListener("change", async event => {
    const packedControl = event.target.closest("[data-equipment-allocation-packed]");
    if (packedControl) {
        const arrangement = arrangements.find(item => item.id === packedControl.dataset.arrangementId);
        if (!arrangement || !isArrangementDetailEditable(arrangement)) return;
        const equipment = cloneArrangementEquipment(arrangement.equipment);
        const entry = equipment.items.find(material => material.id === packedControl.dataset.equipmentAllocationPacked);
        if (!entry) return;
        const allocations = getArrangementTrailerAllocations(entry);
        const allocation = allocations.find(value => value.trailer_id === packedControl.dataset.trailerId);
        if (!allocation) return;
        allocation.packed = packedControl.checked;
        entry.trailer_allocations = allocations.map(value => ({
            trailer_id: typeof value.trailer_id === "string" ? value.trailer_id : "",
            quantity: Number.isSafeInteger(value.quantity) ? value.quantity : null,
            packed: value.packed === true
        }));
        delete entry.trailer_id;
        equipment.material_format = 4;
        packedControl.disabled = true;
        try {
            await saveArrangementEquipment(arrangement, equipment);
        } catch (error) {
            showArrangementToast(error.message || "Packstatus kunde inte sparas.", "error");
            renderArrangements();
        }
        return;
    }
    const allocationControl = event.target.closest("[data-equipment-allocation-trailer], [data-equipment-allocation-quantity]");
    if (allocationControl) {
        const arrangement = arrangements.find(item => item.id === allocationControl.dataset.arrangementId);
        if (!arrangement || !isArrangementDetailEditable(arrangement)) return;
        const equipment = cloneArrangementEquipment(arrangement.equipment);
        const entry = equipment.items.find(material => material.id
            === allocationControl.dataset.equipmentAllocationTrailer
            || material.id === allocationControl.dataset.equipmentAllocationQuantity);
        if (!entry) return;
        const allocations = getArrangementTrailerAllocations(entry);
        const index = Number(allocationControl.dataset.allocationIndex);
        if (!Number.isSafeInteger(index) || !allocations[index]) return;
        if (allocationControl.matches("[data-equipment-allocation-trailer]")) {
            const trailerId = allocationControl.value;
            const existing = allocations[index].trailer_id || "";
            if (trailerId && !arrangementTrailers.some(trailer => trailer.id === trailerId) && trailerId !== existing) {
                showArrangementToast("Släpet finns inte i det aktuella kårregistret. Uppdatera släplistan och försök igen.", "error");
                renderArrangements();
                return;
            }
            if (trailerId && allocations.some((allocation, allocationIndex) => allocationIndex !== index && allocation.trailer_id === trailerId)) {
                showArrangementToast("Välj varje släp högst en gång per materialrad.", "error");
                renderArrangements();
                return;
            }
            allocations[index].trailer_id = trailerId;
        } else {
            const quantity = Number(allocationControl.value);
            if (!Number.isSafeInteger(quantity) || quantity <= 0) {
                showArrangementToast("Ange ett positivt helt antal för släpfördelningen.", "error");
                renderArrangements();
                return;
            }
            allocations[index].quantity = quantity;
        }
        const quantityKnown = Number.isSafeInteger(entry.quantity) && entry.quantity > 0;
        if (quantityKnown && allocations.some(allocation => !Number.isSafeInteger(allocation.quantity) || allocation.quantity <= 0)
            || quantityKnown && allocations.reduce((total, allocation) => total + allocation.quantity, 0) > entry.quantity
            || !quantityKnown && allocations.length > 1) {
            showArrangementToast(quantityKnown
                ? `Fördelat antal får inte överstiga materialets totala antal (${entry.quantity}).`
                : "Material utan känt antal kan inte delas mellan flera släp.", "error");
            renderArrangements();
            return;
        }
        allocations[index].packed = false;
        entry.trailer_allocations = allocations.map(allocation => ({
            trailer_id: typeof allocation.trailer_id === "string" ? allocation.trailer_id : "",
            quantity: quantityKnown ? allocation.quantity : null,
            packed: allocation.packed === true
        }));
        delete entry.trailer_id;
        equipment.material_format = equipment.material_format === 4 ? 4 : 3;
        allocationControl.disabled = true;
        try {
            await saveArrangementEquipment(arrangement, equipment);
        } catch (error) {
            showArrangementToast(error.message || "Släpfördelningen kunde inte sparas.", "error");
            renderArrangements();
        }
        return;
    }
    const tentInput = event.target.closest("[data-equipment-tent-count]");
    if (tentInput) {
        const count = Number(tentInput.value);
        if (!Number.isSafeInteger(count) || count < 0) return;
        const arrangementId = tentInput.closest(".arrangement-equipment")?.dataset.arrangementId;
        const arrangement = arrangements.find(item => item.id === arrangementId);
        if (!arrangement || !isArrangementDetailEditable(arrangement)) return;
        const equipment = cloneArrangementEquipment(arrangement.equipment);
        const departmentTents = equipment.tents_by_department[tentInput.dataset.department] || {};
        if (count) departmentTents[tentInput.dataset.tentType] = count;
        else delete departmentTents[tentInput.dataset.tentType];
        if (Object.keys(departmentTents).length) equipment.tents_by_department[tentInput.dataset.department] = departmentTents;
        else delete equipment.tents_by_department[tentInput.dataset.department];
        try {
            await saveArrangementEquipment(arrangement, equipment);
        } catch (error) {
            showArrangementToast(error.message || "Antalet tält eller hängmattor kunde inte sparas.", "error");
        }
        return;
    }
    const templateSelect = event.target.closest("[data-material-template-select]");
    if (templateSelect) {
        const picker = templateSelect.closest(".arrangement-equipment-template-picker");
        const addButton = picker?.querySelector("[data-add-material-template]");
        if (addButton) addButton.disabled = !templateSelect.value;
        return;
    }
    const scope = event.target.closest(".arrangement-equipment-add select[name='scope']");
    const editScope = event.target.closest(".arrangement-equipment-edit-form select[name='scope']");
    const selectedScope = scope || editScope;
    if (!selectedScope) return;
    selectedScope.closest("form").querySelector("[data-equipment-department-field]").classList.toggle("hidden", selectedScope.value !== "department");
});

arrangementsGrid.addEventListener("submit", async event => {
    const editForm = event.target.closest("[data-edit-equipment-form]");
    if (editForm) {
        event.preventDefault();
        const arrangement = arrangements.find(item => item.id === editForm.dataset.arrangementId);
        const status = editForm.querySelector("[data-equipment-status]");
        if (!arrangement || !isArrangementDetailEditable(arrangement)) return;
        const formData = new FormData(editForm);
        const name = String(formData.get("name") || "").trim();
        const scope = String(formData.get("scope") || "general");
        const department = String(formData.get("department") || "");
        if (!name || (scope === "department" && !department)) {
            status.textContent = "Ange material och välj avdelning.";
            return;
        }
        const equipment = cloneArrangementEquipment(arrangement.equipment);
        const entry = equipment.items.find(material => material.id === editForm.dataset.equipmentItem);
        if (!entry) {
            status.textContent = "Materialet kunde inte hittas.";
            return;
        }
        const updates = { name, scope, department: scope === "department" ? department : "", agenda_id: "" };
        if (equipment.material_format === 1 || equipment.material_format === 2 || equipment.material_format === 3 || equipment.material_format === 4) {
            const quantityText = String(formData.get("quantity") || "").trim();
            const weightText = String(formData.get("unit_weight") || "").trim().replace(",", ".");
            const quantity = quantityText ? Number(quantityText) : null;
            const unitWeight = weightText ? Number(weightText) : null;
            if (quantity !== null && (!Number.isSafeInteger(quantity) || quantity <= 0 || quantity > 10000)) {
                status.textContent = "Ange ett heltal mellan 1 och 10000 som antal, eller lämna fältet tomt.";
                return;
            }
            if (unitWeight !== null && (!Number.isFinite(unitWeight) || unitWeight < 0 || unitWeight > 10000
                || !/^(?:\d+(?:\.\d{0,3})?|\.\d{1,3})$/.test(weightText))) {
                status.textContent = "Ange en vikt i kg med högst tre decimaler, eller lämna fältet tomt.";
                return;
            }
            if (Array.isArray(entry.trailer_allocations) && entry.trailer_allocations.length) {
                const invalidAllocation = entry.trailer_allocations.some(allocation =>
                    !Number.isSafeInteger(allocation.quantity) || allocation.quantity <= 0);
                const allocated = entry.trailer_allocations.reduce((total, allocation) => total + allocation.quantity, 0);
                if (invalidAllocation || quantity !== null && allocated > quantity || quantity === null && entry.trailer_allocations.length > 1) {
                    status.textContent = "Justera släpfördelningen innan du minskar eller tar bort materialets antal.";
                    return;
                }
            }
            if (quantity !== entry.quantity && Array.isArray(entry.trailer_allocations)) {
                entry.trailer_allocations.forEach(allocation => { allocation.packed = false; });
            }
            Object.assign(updates, {
                group: String(formData.get("group") || "").trim(),
                description: String(formData.get("description") || "").trim(),
                quantity,
                unit_weight: unitWeight
            });
            const components = String(formData.get("components") || "").split("\n").map(value => value.trim()).filter(Boolean);
            if (components.length > 50 || components.some(component => component.length > 120)) {
                status.textContent = "Ange högst 50 innehållsdelar med max 120 tecken per del.";
                return;
            }
            equipment.material_format = equipment.material_format === 4 ? 4 : equipment.material_format === 3 ? 3 : 2;
            updates.components = components;
        }
        Object.assign(entry, updates);
        const saveButton = editForm.querySelector("[type='submit']");
        saveButton.disabled = true;
        try {
            await saveArrangementEquipment(arrangement, equipment);
        } catch (error) {
            status.textContent = error.message || "Materialet kunde inte sparas.";
            saveButton.disabled = false;
        }
        return;
    }
    const form = event.target.closest("[data-add-equipment]");
    if (!form) return;
    event.preventDefault();
    const arrangement = arrangements.find(item => item.id === form.dataset.addEquipment);
    const status = form.querySelector("[data-equipment-status]");
    if (!arrangement || !isArrangementDetailEditable(arrangement)) return;
    const formData = new FormData(form);
    const name = String(formData.get("name") || "").trim();
    const scope = String(formData.get("scope") || "general");
    const department = String(formData.get("department") || "");
    if (!name || (scope === "department" && !department)) {
        status.textContent = "Välj material och ange var det ska användas.";
        return;
    }
    const equipment = cloneArrangementEquipment(arrangement.equipment);
    equipment.items.push({
            id: crypto.randomUUID(),
            name,
            scope,
            department: scope === "department" ? department : "",
            agenda_id: ""
        });
    try {
        await saveArrangementEquipment(arrangement, equipment);
    } catch (error) {
        status.textContent = error.message || "Materialet kunde inte sparas.";
        return;
    }
    form.reset();
    form.querySelector("[data-equipment-department-field]").classList.add("hidden");
});

arrangementsGrid.addEventListener("click", async event => {
    if (event.target.closest("[data-reload-trailers]")) {
        await loadArrangementTrailers(true);
        return;
    }
    const addAllocationButton = event.target.closest("[data-add-equipment-allocation]");
    const removeAllocationButton = event.target.closest("[data-remove-equipment-allocation]");
    if (addAllocationButton || removeAllocationButton) {
        const button = addAllocationButton || removeAllocationButton;
        const arrangement = arrangements.find(item => item.id === button.dataset.arrangementId);
        if (!arrangement || !isArrangementDetailEditable(arrangement)) return;
        const equipment = cloneArrangementEquipment(arrangement.equipment);
        const entryId = addAllocationButton
            ? addAllocationButton.dataset.addEquipmentAllocation
            : removeAllocationButton.dataset.removeEquipmentAllocation;
        const entry = equipment.items.find(material => material.id === entryId);
        if (!entry) return;
        const allocations = getArrangementTrailerAllocations(entry);
        if (addAllocationButton) {
            const quantity = Number.isSafeInteger(entry.quantity) && entry.quantity > 0 ? entry.quantity : null;
            const allocated = quantity === null ? quantity : allocations.reduce((total, allocation) => total + (Number.isSafeInteger(allocation.quantity) && allocation.quantity > 0 ? allocation.quantity : 0), 0);
            if (quantity === null || allocated >= quantity || allocations.length >= 50) return;
            allocations.push({ trailer_id: "", quantity: quantity - allocated });
        } else {
            const index = Number(removeAllocationButton.dataset.allocationIndex);
            if (!Number.isSafeInteger(index) || index < 0 || index >= allocations.length) return;
            allocations.splice(index, 1);
        }
        entry.trailer_allocations = allocations;
        delete entry.trailer_id;
        equipment.material_format = equipment.material_format === 4 ? 4 : 3;
        button.disabled = true;
        try {
            await saveArrangementEquipment(arrangement, equipment);
        } catch (error) {
            showArrangementToast(error.message || "Släpfördelningen kunde inte sparas.", "error");
            renderArrangements();
        }
        return;
    }
    const loadTemplatesButton = event.target.closest("[data-load-material-templates]");
    if (loadTemplatesButton) {
        await loadArrangementMaterialTemplates(loadTemplatesButton);
        return;
    }
    const addTemplateButton = event.target.closest("[data-add-material-template]");
    if (addTemplateButton) {
        await addArrangementMaterialTemplate(addTemplateButton);
        return;
    }
    const editButton = event.target.closest("[data-edit-equipment]");
    if (editButton) {
        const arrangement = arrangements.find(item => item.id === editButton.dataset.arrangementId);
        const entry = arrangement?.equipment?.items?.find(material => material.id === editButton.dataset.editEquipment);
        if (!arrangement || !entry || !isArrangementDetailEditable(arrangement)) return;
        const row = editButton.closest("[data-equipment-item]");
        if (!row) return;
        const departmentOptions = arrangement.departments.map(department =>
            `<option value="${escapeArrangementHtml(department)}"${entry.department === department ? " selected" : ""}>${escapeArrangementHtml(department)}</option>`
        ).join("");
        const templateFields = arrangement.equipment.material_format === 1 || arrangement.equipment.material_format === 2 || arrangement.equipment.material_format === 3 || arrangement.equipment.material_format === 4
            ? `<label><span>Grupp</span><input type="text" name="group" maxlength="120" value="${escapeArrangementHtml(entry.group || "")}"></label><label><span>Beskrivning</span><textarea name="description" maxlength="1000">${escapeArrangementHtml(entry.description || "")}</textarea></label><label><span>Antal enheter</span><input type="number" name="quantity" min="1" max="10000" step="1" value="${entry.quantity ?? ""}"></label><label><span>Vikt per enhet (kg, inklusive innehåll)</span><input type="text" name="unit_weight" inputmode="decimal" value="${entry.unit_weight ?? ""}"></label><label><span>Delar som ingår (en per rad)</span><textarea name="components" maxlength="5000">${escapeArrangementHtml(Array.isArray(entry.components) ? entry.components.join("\n") : "")}</textarea></label>` : "";
        row.innerHTML = `<form class="arrangement-equipment-edit-form" data-edit-equipment-form data-arrangement-id="${escapeArrangementHtml(arrangement.id)}" data-equipment-item="${escapeArrangementHtml(entry.id)}"><label><span>Material</span><input type="text" name="name" maxlength="120" required value="${escapeArrangementHtml(entry.name)}"></label><label><span>Gäller</span><select name="scope"><option value="general"${entry.scope === "general" ? " selected" : ""}>Allmänt</option><option value="kitchen"${entry.scope === "kitchen" ? " selected" : ""}>Matlag</option><option value="department"${entry.scope === "department" ? " selected" : ""}>Avdelning</option></select></label><label class="${entry.scope === "department" ? "" : "hidden"}" data-equipment-department-field><span>Avdelning</span><select name="department">${departmentOptions}</select></label>${templateFields}<span class="arrangement-equipment-edit-actions"><button type="submit" class="btn-secondary">Spara</button><button type="button" class="btn-secondary" data-cancel-equipment-edit>Avbryt</button></span><p class="detail-planning-status" data-equipment-status role="status" aria-live="polite"></p></form>`;
        row.querySelector("input[name='name']").focus();
        return;
    }
    if (event.target.closest("[data-cancel-equipment-edit]")) {
        renderArrangements();
        return;
    }
    const button = event.target.closest("[data-remove-equipment]");
    const activityButton = event.target.closest("[data-remove-activity-material]");
    if (!button && !activityButton) return;
    const targetButton = button || activityButton;
    const arrangement = arrangements.find(item => item.id === targetButton.dataset.arrangementId);
    if (!arrangement || !isArrangementDetailEditable(arrangement)) return;
    const equipment = cloneArrangementEquipment(arrangement.equipment);
    if (button) equipment.items = equipment.items.filter(entry => entry.id !== button.dataset.removeEquipment);
    else {
        const exclusion = { agenda_id: activityButton.dataset.agendaId, index: Number(activityButton.dataset.removeActivityMaterial) };
        if (!equipment.excluded_activity_materials.some(entry => entry.agenda_id === exclusion.agenda_id && entry.index === exclusion.index)) {
            equipment.excluded_activity_materials.push(exclusion);
        }
    }
    try {
        await saveArrangementEquipment(arrangement, equipment);
    } catch (error) {
        showArrangementToast(error.message || "Materialet kunde inte tas bort.", "error");
    }
});

arrangementsGrid.addEventListener("pointerdown", event => {
    const handle = event.target.closest("[data-agenda-drag-handle], [data-agenda-resize-handle]");
    if (!handle || event.button !== 0) return;
    const card = handle.closest("[data-edit-agenda]");
    const wrapper = card?.closest(".arrangement-schedule-event");
    const arrangement = arrangements.find(item => item.id === card?.dataset.arrangementId);
    const entry = arrangement?.agenda.find(item => item.id === card?.dataset.editAgenda);
    const startMinutes = parseScheduleTime(entry?.time);
    if (!card || !wrapper || !entry || startMinutes === null || !isArrangementDetailEditable(arrangement)) return;
    const parsedEnd = parseScheduleTime(entry.end_time);
    const hasExplicitEnd = parsedEnd !== null && parsedEnd > startMinutes;
    const endMinutes = Math.min(scheduleMaxMinutes, hasExplicitEnd ? parsedEnd : startMinutes + 60);
    if (endMinutes <= startMinutes) return;
    activeScheduleGesture = {
        pointerId: event.pointerId,
        mode: handle.matches("[data-agenda-resize-handle]") ? "resize" : "move",
        card,
        wrapper,
        arrangementId: arrangement.id,
        entryId: entry.id,
        startY: event.clientY,
        startMinutes,
        endMinutes,
        hasExplicitEnd,
        moved: false,
        changes: null
    };
    try {
        card.setPointerCapture(event.pointerId);
    } catch {
        activeScheduleGesture = null;
        return;
    }
    const initialPreview = activeScheduleGesture.mode === "resize"
        ? formatScheduleDuration(endMinutes - startMinutes)
        : `Start ${formatScheduleTime(startMinutes)}`;
    showScheduleGesturePreview(event, initialPreview);
    event.preventDefault();
});
collapseAllArrangementButtons.forEach(button => button.addEventListener("click", toggleAllArrangementYears));

arrangementsGrid.addEventListener("pointermove", event => {
    const gesture = activeScheduleGesture;
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    const deltaY = event.clientY - gesture.startY;
    if (!gesture.moved && Math.abs(deltaY) < 6) return;
    gesture.moved = true;
    event.preventDefault();
    const deltaMinutes = Math.round(deltaY / 12) * scheduleSnapMinutes;
    gesture.wrapper.classList.add("arrangement-schedule-event--dragging");
    if (gesture.mode === "move") {
        const duration = gesture.endMinutes - gesture.startMinutes;
        const nextStart = Math.max(0, Math.min(scheduleMaxMinutes - duration, gesture.startMinutes + deltaMinutes));
        const appliedDelta = nextStart - gesture.startMinutes;
        gesture.wrapper.style.transform = `translateY(${appliedDelta * 0.8}px)`;
        gesture.changes = {
            time: formatScheduleTime(nextStart),
            end_time: gesture.hasExplicitEnd ? formatScheduleTime(nextStart + duration) : ""
        };
        showScheduleGesturePreview(event, `Start ${formatScheduleTime(nextStart)}`);
    } else {
        const nextEnd = Math.max(gesture.startMinutes + scheduleSnapMinutes, Math.min(scheduleMaxMinutes, gesture.endMinutes + deltaMinutes));
        gesture.wrapper.style.height = `${(nextEnd - gesture.startMinutes) * 0.8}px`;
        gesture.wrapper.style.overflow = "visible";
        gesture.changes = { end_time: formatScheduleTime(nextEnd) };
        showScheduleGesturePreview(event, formatScheduleDuration(nextEnd - gesture.startMinutes));
    }
});

arrangementsGrid.addEventListener("pointerup", async event => {
    const gesture = activeScheduleGesture;
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    activeScheduleGesture = null;
    const shouldSave = gesture.moved && gesture.changes && Object.entries(gesture.changes).some(([key, value]) => {
        const previous = key === "time" ? formatScheduleTime(gesture.startMinutes)
            : gesture.hasExplicitEnd ? formatScheduleTime(gesture.endMinutes) : "";
        return value !== previous;
    });
    clearScheduleGesture(gesture);
    if (!shouldSave) return;
    suppressScheduleClickUntil = performance.now() + 100;
    await saveScheduleGesture(gesture.arrangementId, gesture.entryId, gesture.changes);
});

arrangementsGrid.addEventListener("pointercancel", event => {
    const gesture = activeScheduleGesture;
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    activeScheduleGesture = null;
    clearScheduleGesture(gesture);
});

arrangementsGrid.addEventListener("change", async event => {
    const checkbox = event.target.closest("[data-checklist-arrangement][data-checklist-task]");
    if (!checkbox) return;
    const arrangement = arrangements.find(item => item.id === checkbox.dataset.checklistArrangement);
    if (!arrangement || !isArrangementDetailEditable(arrangement)) return;
    const checklist = arrangement.checklist.map(task => task.id === checkbox.dataset.checklistTask
        ? { ...task, done: checkbox.checked }
        : { ...task });
    try {
        await saveArrangementChecklist(arrangement, checklist);
        const updatedCheckbox = [...arrangementsGrid.querySelectorAll("[data-checklist-arrangement][data-checklist-task]")]
            .find(input => input.dataset.checklistArrangement === arrangement.id && input.dataset.checklistTask === checkbox.dataset.checklistTask);
        updatedCheckbox?.focus();
    } catch (error) {
        showArrangementToast(error.message || "Uppgiften kunde inte sparas.", "error");
    }
});

arrangementsGrid.addEventListener("submit", async event => {
    const form = event.target.closest("[data-add-checklist-form]");
    if (!form) return;
    event.preventDefault();
    const arrangement = arrangements.find(item => item.id === form.dataset.addChecklistForm);
    const input = form.querySelector("[data-checklist-new-task]");
    const text = input.value.trim();
    if (!arrangement || !isArrangementDetailEditable(arrangement)) return;
    if (!text) {
        input.focus();
        return;
    }
    const checklist = [...arrangement.checklist, { id: crypto.randomUUID(), text, done: false }];
    try {
        await saveArrangementChecklist(arrangement, checklist);
        [...arrangementsGrid.querySelectorAll("[data-checklist-new-task]")]
            .find(field => field.dataset.checklistNewTask === arrangement.id)?.focus();
    } catch (error) {
        showArrangementToast(error.message || "Uppgiften kunde inte läggas till.", "error");
    }
});

arrangementsGrid.addEventListener("click", async event => {
    const button = event.target.closest("[data-remove-checklist-task]");
    if (!button) return;
    event.preventDefault();
    const arrangement = arrangements.find(item => item.id === button.dataset.arrangementId);
    if (!arrangement || !isArrangementDetailEditable(arrangement)) return;
    const checklist = arrangement.checklist.filter(task => task.id !== button.dataset.removeChecklistTask);
    try {
        await saveArrangementChecklist(arrangement, checklist);
        [...arrangementsGrid.querySelectorAll("[data-checklist-new-task]")]
            .find(field => field.dataset.checklistNewTask === arrangement.id)?.focus();
    } catch (error) {
        showArrangementToast(error.message || "Uppgiften kunde inte tas bort.", "error");
    }
});

arrangementsGrid.addEventListener("click", async event => {
    const recipeLink = event.target.closest(".arrangement-meal-recipe-link");
    if (recipeLink) {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        const url = new URL(recipeLink.href);
        url.searchParams.set("embedded", "1");
        mealRecipeDialogTrigger = recipeLink;
        const frame = document.getElementById("mealRecipeFrame");
        frame.title = recipeLink.textContent.trim();
        frame.src = url.href;
        const modal = document.getElementById("mealRecipeModal");
        [...document.body.children].filter(element => element !== modal && element.tagName !== "SCRIPT").forEach(element => {
            mealRecipeInertState.set(element, element.inert);
            element.inert = true;
        });
        modal.classList.remove("hidden");
        document.getElementById("closeMealRecipeModal").focus();
        return;
    }
    const activityButton = event.target.closest("[data-view-agenda]");
    if (activityButton) {
        event.preventDefault();
        const item = arrangements.find(arrangement => arrangement.id === activityButton.dataset.arrangementId);
        const entry = item?.agenda.find(agendaEntry => agendaEntry.id === activityButton.dataset.viewAgenda);
        if (item && entry && !isArrangementDetailEditable(item)) showReadonlyAgendaEntryDetail(item, entry, activityButton);
        return;
    }
    const scheduleOverviewButton = event.target.closest("[data-toggle-schedule-overview]");
    if (scheduleOverviewButton) {
        event.preventDefault();
        const arrangementId = scheduleOverviewButton.dataset.toggleScheduleOverview;
        const showOverview = scheduleOverviewButton.dataset.scheduleView === "overview";
        if (showOverview) {
            arrangementScheduleOverview.add(arrangementId);
            arrangementSchemaExpansion.add(arrangementId);
            expandedArrangementIds.add(arrangementId);
        } else {
            arrangementScheduleOverview.delete(arrangementId);
        }
        renderArrangements();
        [...arrangementsGrid.querySelectorAll(".arrangement-card")]
            .find(card => card.dataset.arrangementId === arrangementId)
            ?.querySelector(`[data-schedule-view="${showOverview ? "overview" : "days"}"]`)?.focus();
        return;
    }
    const participantsButton = event.target.closest("[data-edit-participants]");
    if (participantsButton) {
        event.preventDefault();
        const item = arrangements.find(arrangement => arrangement.id === participantsButton.dataset.editParticipants);
        if (!item || !isArrangementDetailEditable(item)) return;
        activeParticipantsArrangementId = item.id;
        participantsDialogTrigger = participantsButton;
        document.getElementById("participantsDialogFields").innerHTML = renderParticipantTable(item.departments, item.participants, true);
        document.getElementById("participantsDialogDays").replaceChildren();
        renderParticipantDaysEditor(document.getElementById("participantsDialogDays"), item, item.participants, item.participant_days || {});
        document.getElementById("participantsDialogTitle").textContent = `Deltagare · ${item.title}`;
        document.getElementById("participantsDialogStatus").textContent = "";
        document.getElementById("participantsModal").classList.remove("hidden");
        document.querySelector("#participantsDialogFields input")?.focus();
        return;
    }
    const detailEditButton = event.target.closest("[data-toggle-arrangement-edit]");
    const editNotesButton = event.target.closest("[data-edit-arrangement-notes]");
    const addMealButton = event.target.closest("[data-add-meal]");
    const editButton = event.target.closest("[data-edit-arrangement]");
    const copyButton = event.target.closest("[data-copy-arrangement]");
    const shareButton = event.target.closest("[data-share-arrangement]");
    const agendaButton = event.target.closest("[data-edit-agenda]");
    const addAgendaButton = event.target.closest("[data-add-agenda]");
    const addResponsibilityButton = event.target.closest("[data-add-responsibility]");
    const editResponsibilityButton = event.target.closest("[data-edit-responsibility]");
    const deleteResponsibilityButton = event.target.closest("[data-delete-responsibility]");
    const deleteButton = event.target.closest("[data-delete-arrangement]");
    const deleteArchivedButton = event.target.closest("[data-delete-archived-arrangement]");
    const archiveButton = event.target.closest("[data-archive-arrangement]");
    if (deleteArchivedButton) {
        event.preventDefault();
        const item = arrangements.find(arrangement => arrangement.id === deleteArchivedButton.dataset.deleteArchivedArrangement);
        if (!item?.archived_at || !window.GTScoutArrangements?.canArchive?.()) return;
        if (!await askToDeleteArchivedArrangement(item, deleteArchivedButton)) return;
        deleteArchivedButton.disabled = true;
        try {
            await window.GTScoutArrangements.deleteArchived(item.id);
            showArrangementToast("Det arkiverade arrangemanget har raderats permanent.");
        } catch (error) {
            deleteArchivedButton.disabled = false;
            showArrangementToast(error.message || "Arrangemanget kunde inte raderas.", "error");
        }
        return;
    }
    if (archiveButton) {
        event.preventDefault();
        const item = arrangements.find(arrangement => arrangement.id === archiveButton.dataset.archiveArrangement);
        if (!item || item.archived_at || !window.GTScoutArrangements?.canArchive?.()) return;
        if (!await askToArchiveArrangement(item, archiveButton)) return;
        archiveButton.disabled = true;
        try {
            await window.GTScoutArrangements.archive(item.id);
            showArrangementToast("Arrangemanget har arkiverats och känsliga uppgifter har raderats.");
        } catch (error) {
            archiveButton.disabled = false;
            showArrangementToast(error.message || "Arrangemanget kunde inte arkiveras.", "error");
        }
        return;
    }
    if (detailEditButton) {
        const item = arrangements.find(arrangement => arrangement.id === detailEditButton.dataset.toggleArrangementEdit);
        if (!item || !isArrangementEditable(item)) return;
        const card = detailEditButton.closest(".arrangement-card");
        const overviewWasOpen = Boolean(card?.querySelector(".arrangement-responsibilities-summary")?.open);
        const openResponsibilityIds = [...(card?.querySelectorAll(".arrangement-responsibility-summary-item[open]") || [])]
            .map(row => row.dataset.responsibilityId);
        if (arrangementDetailEditModes.has(item.id)) arrangementDetailEditModes.delete(item.id);
        else arrangementDetailEditModes.add(item.id);
        expandedArrangementIds.add(item.id);
        renderArrangements();
        const updatedCard = [...arrangementsGrid.querySelectorAll(".arrangement-card")]
            .find(element => element.dataset.arrangementId === item.id);
        const updatedOverview = updatedCard?.querySelector(".arrangement-responsibilities-summary");
        if (updatedOverview) {
            updatedOverview.open = overviewWasOpen;
            openResponsibilityIds.forEach(id => {
                const row = [...updatedOverview.querySelectorAll(".arrangement-responsibility-summary-item")]
                    .find(entry => entry.dataset.responsibilityId === id);
                if (row) row.open = true;
            });
        }
        updatedCard?.querySelector("[data-toggle-arrangement-edit]")?.focus();
        return;
    }
    if (editNotesButton) {
        const arrangement = arrangements.find(item => item.id === editNotesButton.dataset.editArrangementNotes);
        if (arrangement && isArrangementDetailEditable(arrangement)) openArrangementNotesDialog(arrangement, editNotesButton);
        return;
    }
    if (addMealButton) {
        const item = arrangements.find(arrangement => arrangement.id === addMealButton.dataset.addMeal);
        if (item && isArrangementDetailEditable(item)) {
            activeAgendaEntryIsCopy = false;
            activeAgendaEntryIsNew = true;
            agendaEntryDialogTrigger = addMealButton;
            renderAgendaEntryDialog(item, {
                id: crypto.randomUUID(),
                date: item.start_date,
                time: "",
                end_time: "",
                kind: "meal",
                meal_type: "",
                source_type: "",
                source_id: "",
                recipe_ids: [],
                shared: true,
                departments: [],
                excluded_departments: [],
                title: "",
                responsible: "",
                notes: ""
            });
        }
        return;
    }
    if (agendaButton && event.detail > 0 && performance.now() < suppressScheduleClickUntil) {
        event.preventDefault();
        return;
    }
    if (addAgendaButton) {
        const item = arrangements.find(arrangement => arrangement.id === addAgendaButton.dataset.addAgendaArrangement);
        if (item && isArrangementDetailEditable(item)) {
            activeAgendaEntryIsCopy = false;
            activeAgendaEntryIsNew = true;
            agendaEntryDialogTrigger = addAgendaButton;
            renderAgendaEntryDialog(item, {
                id: crypto.randomUUID(),
                date: addAgendaButton.dataset.addAgendaDate,
                time: addAgendaButton.dataset.addAgendaTime,
                end_time: getAgendaDefaultEndTime(addAgendaButton.dataset.addAgendaTime),
                kind: "program",
                meal_type: "",
                source_type: "",
                source_id: "",
                shared: !addAgendaButton.dataset.addAgendaDepartment,
                departments: addAgendaButton.dataset.addAgendaDepartment ? [addAgendaButton.dataset.addAgendaDepartment] : [],
                title: "",
                responsible: "",
                notes: ""
            });
        }
        return;
    }
    if (addResponsibilityButton) {
        const item = arrangements.find(arrangement => arrangement.id === addResponsibilityButton.dataset.addResponsibility);
        if (item && isArrangementDetailEditable(item)) openResponsibilityDialog(item, addResponsibilityButton);
        return;
    }
    if (editResponsibilityButton) {
        const item = arrangements.find(arrangement => arrangement.id === editResponsibilityButton.dataset.arrangementId);
        const responsibility = item?.responsibilities.find(entry => entry.id === editResponsibilityButton.dataset.editResponsibility);
        if (item && responsibility && isArrangementDetailEditable(item)) openResponsibilityDialog(item, editResponsibilityButton, responsibility);
        return;
    }
    if (deleteResponsibilityButton) {
        const item = arrangements.find(arrangement => arrangement.id === deleteResponsibilityButton.dataset.arrangementId);
        const responsibility = item?.responsibilities.find(entry => entry.id === deleteResponsibilityButton.dataset.deleteResponsibility);
        if (!item || !responsibility || !isArrangementDetailEditable(item)) return;
        const confirmation = `Ta bort ${responsibility.person || "ansvarspost"}${responsibility.role ? ` · ${responsibility.role}` : ""}?`;
        if (!confirm(confirmation)) return;
        const card = deleteResponsibilityButton.closest(".arrangement-card");
        const overview = card?.querySelector(".arrangement-responsibilities-summary");
        const overviewWasOpen = Boolean(overview?.open);
        const openIds = [...(overview?.querySelectorAll(".arrangement-responsibility-summary-item[open]") || [])]
            .map(row => row.dataset.responsibilityId)
            .filter(id => id !== responsibility.id);
        try {
            const result = await window.GTScoutArrangements.save({
                ...item,
                responsibilities: item.responsibilities.filter(entry => entry.id !== responsibility.id)
            });
            const updatedCard = [...arrangementsGrid.querySelectorAll(".arrangement-card")]
                .find(element => element.dataset.arrangementId === item.id);
            const updatedOverview = updatedCard?.querySelector(".arrangement-responsibilities-summary");
            if (updatedOverview) {
                updatedOverview.open = overviewWasOpen;
                openIds.forEach(id => {
                    const row = [...updatedOverview.querySelectorAll(".arrangement-responsibility-summary-item")]
                        .find(entry => entry.dataset.responsibilityId === id);
                    if (row) row.open = true;
                });
                updatedOverview.querySelector(":scope > summary")?.focus();
            }
            const message = result.error
                ? "Ansvarig borttagen på den här enheten men kunde inte synkas."
                : result.localOnly ? "Ansvarig borttagen endast på den här enheten." : "Ansvarig har tagits bort.";
            showArrangementToast(message, result.error ? "error" : result.localOnly ? "info" : "success");
            arrangementSyncStatus.textContent = result.localOnly
                ? result.error ? "Kunde inte nå databasen · ändringen finns bara på den här enheten" : "Endast på den här enheten – delas inte med kåren"
                : "Sparat i databasen";
        } catch (error) {
            showArrangementToast(error.message || "Kunde inte ta bort ansvarig.", "error");
        }
        return;
    }
    if (agendaButton) {
        const item = arrangements.find(arrangement => arrangement.id === agendaButton.dataset.arrangementId);
        const entry = item?.agenda.find(agendaEntry => agendaEntry.id === agendaButton.dataset.editAgenda);
        if (item && entry && isArrangementDetailEditable(item)) {
            activeAgendaEntryIsCopy = false;
            activeAgendaEntryIsNew = false;
            agendaEntryDialogTrigger = agendaButton;
            renderAgendaEntryDialog(item, entry);
        }
        return;
    }
    if (editButton) {
        event.preventDefault();
        const item = arrangements.find(arrangement => arrangement.id === editButton.dataset.editArrangement);
        if (item && isArrangementDetailEditable(item)) openArrangementEditor(item);
        return;
    }
    if (copyButton) {
        const item = arrangements.find(arrangement => arrangement.id === copyButton.dataset.copyArrangement);
        if (item && canCopyArrangement(item)) openArrangementEditor(item, "", true);
        return;
    }
    if (shareButton) {
        const item = arrangements.find(arrangement => arrangement.id === shareButton.dataset.shareArrangement);
        if (item) await shareArrangement(item);
        return;
    }
    if (!deleteButton) return;
    const item = arrangements.find(arrangement => arrangement.id === deleteButton.dataset.deleteArrangement);
    if (!item || !isArrangementDetailEditable(item) || !confirm(`Ta bort ${item.title}?`)) return;
    try {
        await window.GTScoutArrangements.remove(item.id);
    } catch (error) {
        alert(error.message || "Kunde inte ta bort arrangemanget.");
    }
});

document.getElementById("addArrangementBtn").addEventListener("click", () => openArrangementEditor());
arrangementsGrid.addEventListener("click", event => {
    const button = event.target.closest("[data-print-arrangement]");
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    const arrangement = arrangements.find(item => item.id === button.dataset.arrangementId);
    if (!arrangement) return;
    const mode = button.dataset.printArrangement;
    let printableArrangement = arrangement;
    let attendanceReport = null;
    if (mode === "attendance") {
        const attendance = window.GTScoutArrangementAttendance;
        if (isSharedArrangementView) return;
        if (arrangement.local_only) attendanceReport = { unavailable: "Namngivna deltagare är inte tillgängliga för lokala arrangemang." };
        else if (!attendance?.canRead?.()) attendanceReport = { unavailable: "Logga in med kårtillhörighet för att visa namngivna deltagare." };
        else if (attendance.isLoading?.()) attendanceReport = { unavailable: "Deltagarlistan hämtas fortfarande. Stäng och öppna rapporten igen när den har laddats." };
        else if (attendance.getError?.()) attendanceReport = { unavailable: `Kunde inte läsa deltagarlistan: ${attendance.getError()}` };
        else {
            const data = attendance.get(arrangement.id);
            attendanceReport = {
                attendees: data.attendees.filter(person => person.scope !== "agenda"),
                agendaAttendees: Object.fromEntries((arrangement.agenda || []).map(entry =>
                    [entry.id, getEffectiveAgendaAttendees(data, entry.id, entry.date)]))
            };
        }
    } else if (mode === "kitchen") {
        const attendance = window.GTScoutArrangementAttendance;
        let unavailable = "";
        let allergiesByMeal = {};
        if (arrangement.archived_at) unavailable = "Arrangemanget är arkiverat och allergiuppgifterna har raderats.";
        else if (arrangement.local_only) unavailable = "Deltagarlistan finns inte för lokala arrangemang.";
        else if (isSharedArrangementView || !attendance?.canRead?.()) unavailable = "Logga in i kårens vy för att kontrollera allergier.";
        else if (attendance.isLoading?.()) unavailable = "Deltagarlistan hämtas fortfarande. Stäng och öppna utskriften igen när den har laddats.";
        else if (attendance.getError?.()) unavailable = `Deltagarlistan kunde inte läsas: ${attendance.getError()}`;
        else {
            const data = attendance.get(arrangement.id);
            allergiesByMeal = Object.fromEntries((arrangement.agenda || [])
                .filter(entry => entry.kind === "meal")
                .map(entry => [entry.id, getEffectiveAgendaAttendees(data, entry.id, entry.date)
                    .filter(person => person.has_allergy)
                    .map(({ name, department, allergy_details }) => ({ name, department, allergy_details }))]));
        }
        printableArrangement = {
            ...arrangement,
            kitchen_allergies_by_meal: allergiesByMeal,
            kitchen_allergies_unavailable: unavailable
        };
    }
    const opened = window.GTScoutArrangementPrint?.openDocument(printableArrangement, mode, recipes, activities, campfireSongs, attendanceReport, typeof arrangementTrailers === "undefined" ? [] : arrangementTrailers);
    if (!opened) showArrangementToast("Tillåt popup-fönster för att öppna utskriften.", "error");
});
document.getElementById("arrangementSearch").addEventListener("input", renderArrangements);
document.getElementById("arrangementStatusFilter").addEventListener("change", renderArrangements);
arrangementsGrid.addEventListener("input", event => {
    if (event.target.matches?.("[data-attendance-comment], [data-attendance-allergy-details]")) {
        const row = event.target.closest("[data-attendance-row]");
        const arrangementId = row?.closest(".arrangement-attendance-summary")?.dataset.arrangementId;
        const item = arrangements.find(candidate => candidate.id === arrangementId);
        if (row && item) captureAttendanceRowDraft(item, row);
        return;
    }
    const input = event.target.closest("[data-attendance-scout-search]");
    if (!input) return;
    clearTimeout(attendanceSearchTimer);
    const revision = ++attendanceSearchRevision;
    const query = input.value.trim();
    const results = input.closest(".arrangement-attendance-search")?.querySelector("[data-attendance-search-results]");
    if (results) results.innerHTML = "";
    if (query.length < 2) return;
    attendanceSearchTimer = setTimeout(async () => {
        try {
            const scouts = await window.GTScoutArrangementAttendance.searchScouts(query);
            if (revision !== attendanceSearchRevision || !input.isConnected || !results) return;
            const data = getAgendaAttendanceData(input.closest(".arrangement-attendance-summary").dataset.arrangementId);
            const existingScoutIds = new Set(data.attendees.map(person => person.scout_id).filter(Boolean));
            const available = scouts.filter(scout => !existingScoutIds.has(scout.id));
            results.innerHTML = available.length
                ? available.map(scout => `<button type="button" class="arrangement-attendance-search-result" data-add-roster-scout="${escapeArrangementHtml(scout.id)}" data-scout-name="${escapeArrangementHtml(scout.name)}">${escapeArrangementHtml(scout.name)}${scout.birthYear ? ` · ${scout.birthYear}` : ""}</button>`).join("")
                : `<small>Inga nya träffar.</small>`;
        } catch (error) {
            if (revision !== attendanceSearchRevision || !input.isConnected || !results) return;
            results.textContent = `Kunde inte söka i scoutregistret: ${error.message || "Okänt fel."}`;
        }
    }, 250);
});
arrangementsGrid.addEventListener("change", event => {
    if (event.target.matches?.("[data-attendance-status], [data-attendance-department], [data-attendance-date]")) {
        const row = event.target.closest("[data-attendance-row]");
        const arrangementId = row?.closest(".arrangement-attendance-summary")?.dataset.arrangementId;
        const item = arrangements.find(candidate => candidate.id === arrangementId);
        if (row && item) {
            captureAttendanceRowDraft(item, row);
        } else if (event.target.matches?.("[data-attendance-date]")) {
            const form = event.target.closest("[data-attendance-add-form]");
            const picker = event.target.closest("[data-attendance-date-picker]");
            const arrangement = arrangements.find(candidate =>
                candidate.id === form?.closest(".arrangement-attendance-summary")?.dataset.arrangementId);
            const label = picker?.querySelector("[data-attendance-date-label]");
            if (form && arrangement && label) {
                label.textContent = formatAttendanceDateLabel(readAttendanceDates(form, arrangement), arrangement);
            }
        }
    }
});
arrangementsGrid.addEventListener("click", async event => {
    const selectAllDays = event.target.closest("[data-select-all-attendance-days]");
    if (selectAllDays) {
        const picker = selectAllDays.closest(".arrangement-attendance-date-picker");
        picker?.querySelectorAll("[data-attendance-date]").forEach(input => { input.checked = true; });
        const row = selectAllDays.closest("[data-attendance-row]");
        const arrangementId = row?.closest(".arrangement-attendance-summary")?.dataset.arrangementId;
        const item = arrangements.find(candidate => candidate.id === arrangementId);
        if (row && item) {
            captureAttendanceRowDraft(item, row);
        } else {
            const form = selectAllDays.closest("[data-attendance-add-form]");
            const arrangementId = form?.closest(".arrangement-attendance-summary")?.dataset.arrangementId;
            const arrangement = arrangements.find(candidate => candidate.id === arrangementId);
            const label = picker?.querySelector("[data-attendance-date-label]");
            if (form && arrangement && label) {
                label.textContent = formatAttendanceDateLabel(readAttendanceDates(form, arrangement), arrangement);
            }
            const status = form?.closest(".arrangement-attendance-summary")?.querySelector("[data-attendance-status-message]");
            if (status) status.textContent = "";
        }
        return;
    }
    const summary = event.target.closest("details.arrangement-attendee-row > summary");
    const row = summary?.parentElement;
    if (!row?.open) return;
    const arrangementId = row.closest(".arrangement-attendance-summary")?.dataset.arrangementId;
    const item = arrangements.find(candidate => candidate.id === arrangementId);
    const key = `${arrangementId}:${row.dataset.personId}`;
    if (!item || !attendanceDrafts.has(key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (attendanceSaveInFlight) {
        row.querySelector("[data-attendance-row-status]").textContent = "En ändring sparas redan. Försök igen när den är klar.";
        return;
    }
    const result = await askForArrangementConfirmation({
        title: "Osparade ändringar",
        message: "Vill du spara eller kasta ändringarna för deltagaren?",
        confirmLabel: "Spara",
        alternateLabel: "Kasta ändringar",
        cancelLabel: "Fortsätt redigera",
        trigger: summary
    });
    if (!row.isConnected) return;
    if (result === true) {
        await saveAttendanceRow(row.closest(".arrangement-card"), item, row);
    } else if (result === "alternate") {
        undoAttendanceRow(item, row);
        row.open = false;
    }
}, true);
arrangementsGrid.addEventListener("submit", async event => {
    const form = event.target.closest("[data-attendance-add-form]");
    if (!form) return;
    event.preventDefault();
    const attendanceSection = form.closest(".arrangement-attendance-summary");
    const card = form.closest(".arrangement-card");
    const item = arrangements.find(arrangement => arrangement.id === attendanceSection?.dataset.arrangementId);
    await addManualArrangementAttendee(form, card, item);
});
arrangementsGrid.addEventListener("click", async event => {
    const saveButton = event.target.closest("[data-save-attendee]");
    const undoButton = event.target.closest("[data-undo-attendee]");
    const removeButton = event.target.closest("[data-remove-attendee]");
    const scoutButton = event.target.closest("[data-add-roster-scout]");
    const manualAddButton = event.target.closest("[data-add-manual-attendee]");
    const importButton = event.target.closest("[data-open-attendance-import]");
    if (!saveButton && !undoButton && !removeButton && !scoutButton && !manualAddButton && !importButton) return;
    event.preventDefault();
    const attendanceSection = event.target.closest(".arrangement-attendance-summary");
    const card = event.target.closest(".arrangement-card");
    const item = arrangements.find(arrangement => arrangement.id === attendanceSection?.dataset.arrangementId);
    if (!item || !card) return;
    if (saveButton || undoButton) {
        const row = event.target.closest("[data-attendance-row]");
        if (!row) return;
        if (attendanceSaveInFlight) {
            row.querySelector("[data-attendance-row-status]").textContent = "En ändring sparas redan. Försök igen när den är klar.";
        } else if (saveButton) {
            await saveAttendanceRow(card, item, row);
        } else {
            undoAttendanceRow(item, row);
        }
        return;
    }
    if (importButton) {
        openAttendanceImport(item, card, importButton);
        return;
    }
    if (manualAddButton) {
        await addManualArrangementAttendee(manualAddButton.closest("[data-attendance-add-form]"), card, item);
        return;
    }
    if (scoutButton) {
        const data = getAgendaAttendanceData(item.id);
        if (data.attendees.some(person => person.scout_id === scoutButton.dataset.addRosterScout)) {
            const status = card.querySelector("[data-attendance-status-message]");
            if (status) status.textContent = "Scouten finns redan i listan.";
            return;
        }
        const attendeeId = createArrangementUuid();
        data.attendees.push({
            id: attendeeId,
            scout_id: scoutButton.dataset.addRosterScout,
            name: scoutButton.dataset.scoutName || "",
            department: card.querySelector("[data-attendance-manual-department]")?.value || item.departments[0] || "Spårare",
            status: "planned",
            comment: "",
            attendance_dates: (() => {
                const dates = readAttendanceDates(card.querySelector("[data-attendance-add-form]"), item);
                return dates.length === getAttendanceDates(item).length ? null : dates;
            })(),
            scope: "arrangement",
            agenda_id: ""
        });
        await saveArrangementAttendance(card, item, data, "Scouten har lagts till.");
        return;
    }
    const key = `${item.id}:${removeButton.dataset.removeAttendee}`;
    if (attendanceDrafts.has(key)) {
        const confirmed = await askForArrangementConfirmation({
            title: "Ta bort deltagaren?",
            message: "Deltagaren har osparade ändringar som också tas bort.",
            confirmLabel: "Ta bort",
            trigger: removeButton,
            destructive: true
        });
        if (!confirmed) return;
    }
    const data = getAgendaAttendanceData(item.id);
    data.attendees = data.attendees.filter(person => person.id !== removeButton.dataset.removeAttendee);
    await saveArrangementAttendance(card, item, data, "Deltagaren har tagits bort.", null, () => {
        attendanceDrafts.delete(key);
        expandedAttendanceRowIds.delete(key);
    });
});
document.getElementById("attendanceImportText").addEventListener("input", updateAttendanceImportPreview);
document.getElementById("closeAttendanceImport").addEventListener("click", () => closeAttendanceImport());
document.getElementById("cancelAttendanceImport").addEventListener("click", () => closeAttendanceImport());
attendanceImportModal.addEventListener("click", event => {
    if (event.target === attendanceImportModal) closeAttendanceImport();
});
attendanceImportModal.addEventListener("keydown", event => {
    if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeAttendanceImport();
    } else if (event.key === "Tab") {
        const focusable = [...attendanceImportModal.querySelectorAll("button:not([disabled]), textarea:not([disabled])")];
        if (!focusable.length) {
            event.preventDefault();
        } else if (event.shiftKey && document.activeElement === focusable[0]) {
            event.preventDefault();
            focusable[focusable.length - 1].focus();
        } else if (!event.shiftKey && document.activeElement === focusable[focusable.length - 1]) {
            event.preventDefault();
            focusable[0].focus();
        }
    }
});
attendanceImportForm.addEventListener("submit", event => {
    event.preventDefault();
    submitAttendanceImport();
});
document.addEventListener("toggle", event => {
    const details = event.target;
    if (details.matches?.("details.arrangement-participants-overview[data-arrangement-id]")) {
        if (details.open) expandedParticipantOverviewIds.add(details.dataset.arrangementId);
        else expandedParticipantOverviewIds.delete(details.dataset.arrangementId);
        return;
    }
    if (details.matches?.("details.arrangement-attendance-summary")) {
        const arrangementId = details.dataset.arrangementId;
        if (details.open) expandedAttendanceIds.add(arrangementId);
        else expandedAttendanceIds.delete(arrangementId);
        return;
    }
    if (!details.matches?.("details.arrangement-attendee-row[data-person-id]")) return;
    const arrangementId = details.closest(".arrangement-attendance-summary")?.dataset.arrangementId;
    const key = `${arrangementId}:${details.dataset.personId}`;
    if (details.open) expandedAttendanceRowIds.add(key);
    else expandedAttendanceRowIds.delete(key);
}, true);
arrangementsGrid.addEventListener("click", event => {
    const button = event.target.closest("[data-show-experience]");
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    const arrangement = arrangements.find(item => item.id === button.dataset.showExperience);
    if (!arrangement) return;
    experienceDialogTrigger = button;
    document.getElementById("arrangementExperienceDialogTitle").textContent = `Erfarenheter: ${arrangement.title}`;
    document.getElementById("arrangementExperienceDialogBody").textContent = String(arrangement.experience || arrangement.after_notes || "").trim();
    document.getElementById("arrangementExperienceModal").classList.remove("hidden");
    document.getElementById("closeArrangementExperienceModal").focus();
});
const arrangementExperienceModal = document.getElementById("arrangementExperienceModal");
function closeArrangementExperienceDialog() {
    arrangementExperienceModal.classList.add("hidden");
    if (experienceDialogTrigger?.isConnected) experienceDialogTrigger.focus();
}
document.getElementById("closeArrangementExperienceModal").addEventListener("click", closeArrangementExperienceDialog);
arrangementExperienceModal.addEventListener("click", event => {
    if (event.target === arrangementExperienceModal) closeArrangementExperienceDialog();
});
document.getElementById("closeArrangementModal").addEventListener("click", () => arrangementModal.classList.add("hidden"));
document.getElementById("cancelArrangementBtn").addEventListener("click", () => arrangementModal.classList.add("hidden"));
arrangementModal.addEventListener("click", event => {
    if (event.target === arrangementModal) arrangementModal.classList.add("hidden");
});
document.getElementById("closeArrangementNotesModal").addEventListener("click", closeArrangementNotesDialog);
document.getElementById("cancelArrangementNotesBtn").addEventListener("click", closeArrangementNotesDialog);
arrangementNotesModal.addEventListener("click", event => {
    if (event.target === arrangementNotesModal) closeArrangementNotesDialog();
});

document.getElementById("arrangementCoordinatesBtn").addEventListener("click", event => openArrangementCoordinatesDialog(event.currentTarget));
document.getElementById("closeArrangementCoordinatesModal").addEventListener("click", closeArrangementCoordinatesDialog);
document.getElementById("cancelArrangementCoordinatesBtn").addEventListener("click", closeArrangementCoordinatesDialog);
document.getElementById("arrangementCoordinates").addEventListener("input", updateArrangementCoordinatesMapLink);
arrangementCoordinatesModal.addEventListener("click", event => {
    if (event.target === arrangementCoordinatesModal) closeArrangementCoordinatesDialog();
});
arrangementCoordinatesForm.addEventListener("submit", event => {
    event.preventDefault();
    const input = document.getElementById("arrangementCoordinates");
    const status = document.getElementById("arrangementCoordinatesDialogStatus");
    if (input.value.trim() && !window.GTScoutSunTimes?.parseCoordinates(input.value)) {
        status.textContent = "Koordinaterna har fel format. Ange till exempel 56.6994, 12.7439.";
        return;
    }
    closeArrangementCoordinatesDialog();
    const coordinatesBtn = document.getElementById("arrangementCoordinatesBtn");
    if (input.value.trim()) {
        coordinatesBtn.classList.remove("arrangement-coordinates-btn--missing");
        coordinatesBtn.title = "Koordinater för soluppgång och solnedgång – annars används kårens hemmaplats";
    }
    document.getElementById("arrangementStartDate").oninput?.();
});
document.getElementById("closeShareArrangementModal").addEventListener("click", () => shareArrangementModal.classList.add("hidden"));
document.getElementById("closeShareArrangementBtn").addEventListener("click", () => shareArrangementModal.classList.add("hidden"));
shareArrangementModal.addEventListener("click", event => {
    if (event.target === shareArrangementModal) shareArrangementModal.classList.add("hidden");
});
document.getElementById("copyShareArrangementBtn").addEventListener("click", async () => {
    const urlInput = document.getElementById("shareArrangementUrl");
    const status = document.getElementById("shareArrangementStatus");
    try {
        await navigator.clipboard.writeText(urlInput.value);
        shareArrangementModal.classList.add("hidden");
    } catch {
        urlInput.select();
        status.textContent = "Kopieringen misslyckades. Markera länken och kopiera den manuellt.";
    }
});
arrangementNotesForm.addEventListener("submit", async event => {
    event.preventDefault();
    const arrangement = arrangements.find(item => item.id === activeNotesArrangementId);
    const status = document.getElementById("arrangementNotesDialogStatus");
    const saveButton = document.getElementById("saveArrangementNotesBtn");
    if (!arrangement || !isArrangementDetailEditable(arrangement)) {
        status.textContent = "Arrangemanget kan inte redigeras.";
        return;
    }
    saveButton.disabled = true;
    status.textContent = "Sparar...";
    try {
        const result = await window.GTScoutArrangements.save({
            ...arrangement,
            notes: document.getElementById("arrangementNotesDialogText").value.trim()
        });
        arrangementSyncStatus.textContent = result.localOnly
            ? result.error ? "Kunde inte nå databasen · ändringen finns bara på den här enheten" : "Endast på den här enheten – delas inte med kåren"
            : "Sparat i databasen";
        closeArrangementNotesDialog();
        const message = result.error
            ? "Anteckningarna sparades på den här enheten men kunde inte synkas."
            : result.localOnly ? "Anteckningarna sparades endast på den här enheten." : "Anteckningarna har sparats.";
        showArrangementToast(message, result.error ? "error" : result.localOnly ? "info" : "success");
    } catch (error) {
        status.textContent = error.message || "Kunde inte spara anteckningarna.";
    } finally {
        saveButton.disabled = false;
    }
});
document.getElementById("closeResponsibilityModal").addEventListener("click", closeResponsibilityDialog);
document.getElementById("cancelResponsibilityBtn").addEventListener("click", closeResponsibilityDialog);
responsibilityModal.addEventListener("click", event => {
    if (event.target === responsibilityModal) closeResponsibilityDialog();
});
const closeAgendaEntryDialog = () => {
    if (agendaEntrySaveInFlight) return;
    const trigger = agendaEntryDialogTrigger;
    const arrangementId = activeAgendaArrangementId;
    const entryId = activeAgendaEntryId;
    agendaEntryModal.classList.add("hidden");
    activeAgendaArrangementId = "";
    activeAgendaEntryId = "";
    activeAgendaEntryIsCopy = false;
    activeAgendaEntryIsNew = false;
    agendaEntryDialogTrigger = null;
    if (agendaAttendanceSaveHold) {
        agendaAttendanceSaveHold = null;
        syncAttendanceArrangements(arrangements);
    }
    if (trigger?.isConnected) {
        trigger.focus();
        return;
    }
    const agendaTrigger = [...arrangementsGrid.querySelectorAll("[data-edit-agenda]")].find(button => button.dataset.arrangementId === arrangementId && button.dataset.editAgenda === entryId);
    const arrangementTrigger = [...arrangementsGrid.querySelectorAll("[data-edit-arrangement]")].find(button => button.dataset.editArrangement === arrangementId);
    (agendaTrigger || arrangementTrigger)?.focus();
};
document.getElementById("closeAgendaEntryModal").addEventListener("click", closeAgendaEntryDialog);
document.getElementById("cancelAgendaEntryBtn").addEventListener("click", closeAgendaEntryDialog);
agendaEntryModal.addEventListener("click", event => {
    if (event.target === agendaEntryModal) closeAgendaEntryDialog();
});
const closeAgendaEntryDetail = () => {
    agendaEntryDetailModal.classList.add("hidden");
    if (agendaEntryDetailTrigger?.isConnected) agendaEntryDetailTrigger.focus();
    agendaEntryDetailTrigger = null;
    agendaEntryDetailItem = null;
    agendaEntryDetailEntry = null;
};
document.getElementById("closeAgendaEntryDetail").addEventListener("click", closeAgendaEntryDetail);
agendaEntryDetailModal.addEventListener("click", event => {
    if (event.target === agendaEntryDetailModal) closeAgendaEntryDetail();
});
document.getElementById("agendaEntryDetailBody").addEventListener("click", event => {
    const attendeeButton = event.target.closest("[data-agenda-attendee-detail]");
    if (attendeeButton && agendaEntryDetailItem && agendaEntryDetailEntry) {
        event.preventDefault();
        openAgendaAttendeeDetails(attendeeButton, agendaEntryDetailItem.id, agendaEntryDetailEntry.id);
        return;
    }
    const recipeButton = event.target.closest("[data-agenda-detail-recipe]");
    if (!recipeButton || !agendaEntryDetailItem || !agendaEntryDetailEntry) return;
    const recipeId = recipeButton.dataset.agendaDetailRecipe;
    const recipe = recipes.find(candidate => String(candidate.id) === recipeId);
    if (!recipe) return;
    const url = new URL(getArrangementRecipeUrl(agendaEntryDetailItem, recipeId, agendaEntryDetailEntry), window.location.href);
    url.searchParams.set("embedded", "1");
    mealRecipeDialogTrigger = recipeButton;
    const frame = document.getElementById("mealRecipeFrame");
    frame.title = recipe.namn;
    frame.src = url.href;
    const modal = document.getElementById("mealRecipeModal");
    modal.classList.toggle("meal-recipe-modal--above-detail", !agendaEntryDetailModal.classList.contains("hidden"));
    [...document.body.children].filter(element => element !== modal && element.tagName !== "SCRIPT").forEach(element => {
        mealRecipeInertState.set(element, element.inert);
        element.inert = true;
    });
    modal.classList.remove("hidden");
    document.getElementById("closeMealRecipeModal").focus();
});
document.getElementById("closeAgendaAttendeeModal").addEventListener("click", () => closeAgendaAttendeeDetails());
document.getElementById("closeAgendaAttendeeBtn").addEventListener("click", () => closeAgendaAttendeeDetails());
agendaAttendeeModal.addEventListener("click", event => {
    if (event.target === agendaAttendeeModal) closeAgendaAttendeeDetails();
});
agendaAttendeeModal.addEventListener("keydown", event => {
    if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeAgendaAttendeeDetails();
    } else if (event.key === "Tab") {
        const first = document.getElementById("closeAgendaAttendeeModal");
        const last = document.getElementById("closeAgendaAttendeeBtn");
        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        }
    }
});
document.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    if (!arrangementExperienceModal.classList.contains("hidden")) {
        event.preventDefault();
        closeArrangementExperienceDialog();
    } else if (!agendaEntryDetailModal.classList.contains("hidden")) {
        event.preventDefault();
        closeAgendaEntryDetail();
    } else if (!arrangementNotesModal.classList.contains("hidden")) {
        event.preventDefault();
        closeArrangementNotesDialog();
    } else if (!arrangementCoordinatesModal.classList.contains("hidden")) {
        event.preventDefault();
        closeArrangementCoordinatesDialog();
    } else if (!responsibilityModal.classList.contains("hidden")) {
        event.preventDefault();
        closeResponsibilityDialog();
    } else if (!agendaEntryModal.classList.contains("hidden")) {
        event.preventDefault();
        closeAgendaEntryDialog();
    } else if (!arrangementModal.classList.contains("hidden")) {
        event.preventDefault();
        const arrangementId = arrangementForm.dataset.arrangementId;
        arrangementModal.classList.add("hidden");
        const trigger = [...arrangementsGrid.querySelectorAll("[data-edit-arrangement]")].find(button => button.dataset.editArrangement === arrangementId);
        (trigger || document.getElementById("addArrangementBtn")).focus();
    }
});

document.getElementById("addResponsibilityBtn").addEventListener("click", () => {
    syncDraftResponsibilities();
    const nextRole = getNextUnassignedRole();
    draftResponsibilities.push({
        id: crypto.randomUUID(),
        person: "",
        role: nextRole?.name || "",
        role_description: nextRole?.description || "",
        description: nextRole?.description || ""
    });
    renderResponsibilityList();
    arrangementResponsibilitiesList.querySelector(".arrangement-responsibility-entry:last-child [data-responsibility-field='role']")?.focus();
});

arrangementResponsibilitiesList.addEventListener("input", () => {
    syncDraftResponsibilities();
    refreshAssignedRoleLabels();
});
arrangementResponsibilitiesList.addEventListener("change", event => {
    const roleSelect = event.target.closest('[data-responsibility-field="role"]');
    if (!roleSelect) return;
    syncDraftResponsibilities();
    const row = roleSelect.closest(".arrangement-responsibility-entry");
    const responsibility = draftResponsibilities.find(entry => entry.id === row.dataset.responsibilityId);
    if (!responsibility) return;
    const definition = getRoleDefinition(responsibility.role);
    responsibility.role_description = definition?.description || "";
    responsibility.description = definition?.description || "";
    row.dataset.roleDescription = responsibility.role_description;
    row.querySelector('[data-responsibility-field="description"]').value = responsibility.description;
    row.querySelector(".arrangement-responsibility-entry-top strong").textContent = `${responsibility.person || "Ny ansvarspost"}${responsibility.role ? ` · ${responsibility.role}` : ""}`;
    refreshAssignedRoleLabels();
});
arrangementResponsibilitiesList.addEventListener("click", event => {
    const removeButton = event.target.closest("[data-remove-responsibility]");
    if (!removeButton) return;
    syncDraftResponsibilities();
    draftResponsibilities = draftResponsibilities.filter(entry => entry.id !== removeButton.dataset.removeResponsibility);
    renderResponsibilityList();
});

const customRoleForm = document.getElementById("customRoleForm");
const toggleRoleLibraryBtn = document.getElementById("toggleRoleLibraryBtn");
toggleRoleLibraryBtn.addEventListener("click", () => {
    const shouldShow = customRoleForm.classList.contains("hidden");
    customRoleForm.classList.toggle("hidden", !shouldShow);
    toggleRoleLibraryBtn.setAttribute("aria-expanded", String(shouldShow));
    document.getElementById("customRoleStatus").textContent = "";
    if (shouldShow) document.getElementById("customRoleName").focus();
});

document.getElementById("cancelCustomRoleBtn").addEventListener("click", () => {
    customRoleForm.classList.add("hidden");
    toggleRoleLibraryBtn.setAttribute("aria-expanded", "false");
});

document.getElementById("saveCustomRoleBtn").addEventListener("click", () => {
    const name = document.getElementById("customRoleName").value.trim();
    const description = document.getElementById("customRoleDescription").value.trim();
    const status = document.getElementById("customRoleStatus");
    if (!name) {
        status.textContent = "Skriv ett namn på rollen.";
        document.getElementById("customRoleName").focus();
        return;
    }
    if (getRoleDefinitions().some(role => role.name.toLocaleLowerCase("sv") === name.toLocaleLowerCase("sv"))) {
        status.textContent = "Rollen finns redan i listan.";
        document.getElementById("customRoleName").focus();
        return;
    }
    const customRoles = [...getCustomRoleDefinitions(), { name, description }];
    localStorage.setItem(roleLibraryStorageKey, JSON.stringify(customRoles));
    syncDraftResponsibilities();
    renderResponsibilityList();
    customRoleForm.classList.add("hidden");
    toggleRoleLibraryBtn.setAttribute("aria-expanded", "false");
    document.getElementById("customRoleName").value = "";
    document.getElementById("customRoleDescription").value = "";
});

document.getElementById("addAgendaEntryBtn").addEventListener("click", () => {
    syncDraftAgenda();
    const startDate = document.getElementById("arrangementStartDate").value || new Date().toISOString().slice(0, 10);
    draftAgenda.push({ id: crypto.randomUUID(), date: startDate, time: "", end_time: "", kind: "program", leaders_only: false, meal_type: "", source_type: "", source_id: "", recipe_ids: [], shared: true, departments: [], title: "", notes: "" });
    renderAgendaEditor();
});

document.getElementById("arrangementDepartments").addEventListener("change", () => {
    syncDraftAgenda();
    renderAgendaEditor();
});

document.getElementById("participantsDialogFields").addEventListener("input", () => {
    const item = arrangements.find(arrangement => arrangement.id === activeParticipantsArrangementId);
    if (item) updateParticipantInputTotals(document.getElementById("participantsDialogFields"), item.departments);
    if (item) {
        const container = document.getElementById("participantsDialogDays");
        renderParticipantDaysEditor(container, item, readParticipantInputs(document.getElementById("participantsDialogFields")), readParticipantDays(container));
    }
});
{
    const container = document.getElementById("participantsDialogDays");
    const current = () => arrangements.find(item => item.id === activeParticipantsArrangementId);
    const base = () => readParticipantInputs(document.getElementById("participantsDialogFields"));
    container.addEventListener("input", event => {
        const row = event.target.closest("[data-participant-date]");
        if (row && current()) updateParticipantDay(row, current(), base());
    });
    container.addEventListener("click", event => {
        const button = event.target.closest("[data-reset-participant-day]");
        if (!button || !current()) return;
        const row = button.closest("[data-participant-date]");
        row.querySelectorAll("input").forEach(input => { input.value = ""; });
        updateParticipantDay(row, current(), base());
    });
}
document.getElementById("closeParticipantsModal").addEventListener("click", closeParticipantsDialog);
document.getElementById("cancelParticipantsBtn").addEventListener("click", closeParticipantsDialog);
document.getElementById("participantsModal").addEventListener("click", event => {
    if (event.target.id === "participantsModal") closeParticipantsDialog();
});
document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !document.getElementById("participantsModal").classList.contains("hidden")) closeParticipantsDialog();
});
document.getElementById("participantsForm").addEventListener("submit", async event => {
    event.preventDefault();
    const item = arrangements.find(arrangement => arrangement.id === activeParticipantsArrangementId);
    if (!item || !isArrangementDetailEditable(item) || !event.currentTarget.reportValidity()) return;
    const status = document.getElementById("participantsDialogStatus");
    const saveButton = document.getElementById("saveParticipantsBtn");
    saveButton.disabled = true;
    status.textContent = "Sparar...";
    try {
        const result = await window.GTScoutArrangements.save({ ...item, participants: readParticipantInputs(document.getElementById("participantsDialogFields")), participant_days: readParticipantDays(document.getElementById("participantsDialogDays")) });
        closeParticipantsDialog();
        const card = [...arrangementsGrid.querySelectorAll(".arrangement-card")].find(element => element.dataset.arrangementId === item.id);
        const overview = card?.querySelector(".arrangement-participants-overview");
        if (overview) overview.open = true;
        const estimates = card?.querySelector(".arrangement-participant-estimates");
        if (estimates) estimates.open = true;
        card?.querySelector("[data-edit-participants]")?.focus();
        showArrangementToast(result.error ? "Deltagarantalet finns på den här enheten men kunde inte synkas." : "Deltagarantalet är sparat.", result.error ? "error" : "success");
    } catch (error) {
        status.textContent = error.message || "Kunde inte spara deltagarantalet.";
    } finally {
        saveButton.disabled = false;
    }
});

arrangementAgendaList.addEventListener("input", event => {
    if (!campfirePicker.input(event) && event.target.matches(".agenda-recipe-search")) updateMealRecipePicker(event.target.closest(".agenda-recipe-picker"));
    if (event.target.matches('[data-agenda-field="time"]')) {
        const row = event.target.closest(".arrangement-agenda-entry");
        const entry = draftAgenda.find(item => item.id === row?.dataset.agendaId);
        const endInput = row?.querySelector('[data-agenda-field="end_time"]');
        if (endInput) updateAgendaEndTimeFromStart(event.target, endInput, entry?.time || "");
    }
    syncDraftAgenda();
});
arrangementAgendaList.addEventListener("keydown", event => campfirePicker.keydown(event));
arrangementAgendaList.addEventListener("change", event => {
    const row = event.target.closest(".arrangement-agenda-entry");
    if (!row) return;
    if (chooseCampfirePlan(event)) {
        syncDraftAgenda();
        return;
    }
    if (changeCampfireSelection(event)) {
        syncDraftAgenda();
        return;
    }
    syncDraftAgenda();
    const item = draftAgenda.find(entry => entry.id === row.dataset.agendaId);
    let shouldRender = false;
    if (item && event.target.dataset.agendaField === "kind") {
        item.source_id = "";
        item.source_type = "";
        item.recipe_ids = [];
        item.title = "";
        item.meal_type = "";
        if (item.kind === "meal") item.leaders_only = false;
        shouldRender = true;
    }
    if (item && event.target.dataset.agendaField === "leaders_only") {
        item.leaders_only = event.target.checked;
        shouldRender = true;
    }
    if (item && event.target.dataset.agendaField === "shared") {
        shouldRender = true;
    }
    if (item && event.target.dataset.agendaField === "source") {
        const selected = event.target.value;
        const [sourceType = "", ...sourceParts] = selected.split(":");
        item.source_type = sourceParts.length ? sourceType : "";
        item.source_id = sourceParts.join(":");
        const source = item.source_type === "recipe" ? recipes.find(recipe => String(recipe.id) === item.source_id)
            : item.source_type === "activity" ? activities.find(activity => String(activity.id) === item.source_id) : null;
        if (source) item.title = source.namn || "";
        shouldRender = true;
    }
    if (item && event.target.matches(".agenda-recipe-target")) {
        updateMealRecipePicker(row.querySelector(".agenda-recipe-picker"));
    }
    if (shouldRender) renderAgendaEditor();
});

arrangementAgendaList.addEventListener("click", event => {
    if (handleCampfireAction(event)) {
        syncDraftAgenda();
        return;
    }
    const clearRecipesButton = event.target.closest("[data-clear-agenda-recipes]");
    if (clearRecipesButton) {
        const row = clearRecipesButton.closest(".arrangement-agenda-entry");
        if (!row) return;
        row.querySelectorAll(".agenda-recipe-target").forEach(input => { input.checked = false; });
        syncDraftAgenda();
        updateMealRecipePicker(row.querySelector(".agenda-recipe-picker"));
        return;
    }
    const removeButton = event.target.closest("[data-remove-agenda]");
    if (!removeButton) return;
    syncDraftAgenda();
    draftAgenda = draftAgenda.filter(entry => entry.id !== removeButton.dataset.removeAgenda);
    renderAgendaEditor();
});

async function saveAgendaEntryChanges(arrangement, agenda, completionMessage, attendanceData = null) {
    const saveButton = document.getElementById("saveAgendaEntryBtn");
    const status = document.getElementById("agendaEntryDialogStatus");
    if (agendaEntrySaveInFlight) return;
    if (!isArrangementDetailEditable(arrangement)) {
        status.textContent = "Aktivera redigering för att ändra arrangemanget.";
        return;
    }
    if (attendanceData && attendanceSaveInFlight) {
        status.textContent = "En ändring i deltagarlistan sparas redan. Försök igen när den är klar.";
        return;
    }
    const attendanceSession = attendanceData ? {
        userId: window.GTScoutAuth?.getUser?.()?.id,
        karId: window.GTScoutAuth?.getState?.()?.karId
    } : null;
    if (attendanceData && !agendaAttendanceSaveHold && !arrangement.local_only) {
        agendaAttendanceSaveHold = {
            arrangementId: arrangement.id,
            ...attendanceSession
        };
    }
    agendaEntrySaveInFlight = true;
    if (attendanceData) attendanceSaveInFlight = true;
    saveButton.disabled = true;
    const closeButtons = ["closeAgendaEntryModal", "cancelAgendaEntryBtn"].map(id => document.getElementById(id));
    closeButtons.forEach(button => { button.disabled = true; });
    status.textContent = "Sparar...";
    try {
        const result = await window.GTScoutArrangements.save({ ...arrangement, agenda });
        if ((activeAgendaEntryIsNew || activeAgendaEntryIsCopy) && agenda.some(entry => entry.id === activeAgendaEntryId)) {
            activeAgendaEntryIsNew = false;
            activeAgendaEntryIsCopy = false;
        }
        if (attendanceData) {
            if (!attendanceSession.userId || !attendanceSession.karId
                || window.GTScoutAuth?.getUser?.()?.id !== attendanceSession.userId
                || window.GTScoutAuth?.getState?.()?.karId !== attendanceSession.karId
                || !window.GTScoutArrangementAttendance?.canWrite?.()) {
                throw new Error("Inloggning eller kår ändrades innan deltagarlistan hann sparas.");
            }
            if (result.localOnly) {
                throw new Error("Arrangemanget kunde inte synkas. Namngivna deltagare och kommentarer sparas inte lokalt.");
            }
            await window.GTScoutArrangementAttendance.save(arrangement.id, attendanceData);
        }
        agendaEntrySaveInFlight = false;
        closeAgendaEntryDialog();
        const errorDetails = result.error
            ? [result.error.code, result.error.message].filter(Boolean).join(": ") || "Okänt databasfel"
            : "";
        const storageFeedback = result.localOnly
            ? result.error ? `Kunde inte synka, men ändringen finns sparad på den här enheten. ${errorDetails}` : "Ändringen sparas endast på den här enheten."
            : "Ändringen har sparats i databasen.";
        showArrangementToast(`${completionMessage} ${storageFeedback}`, result.error ? "error" : result.localOnly ? "info" : "success");
        arrangementSyncStatus.textContent = result.localOnly
            ? result.error ? `Kunde inte synka · ändringen finns bara på den här enheten · ${errorDetails}` : "Endast på den här enheten – delas inte med kåren"
            : "Sparat i databasen";
    } catch (error) {
        const message = error.message || "Kunde inte spara programpunkten.";
        status.textContent = message;
        showArrangementToast(message, "error");
    } finally {
        agendaEntrySaveInFlight = false;
        if (attendanceData) attendanceSaveInFlight = false;
        saveButton.disabled = false;
        closeButtons.forEach(button => { button.disabled = false; });
    }
}

document.getElementById("responsibilityDialogRole").addEventListener("change", event => {
    const definition = getRoleDefinition(event.target.value);
    document.getElementById("responsibilityDialogDescription").value = definition?.description || "";
});

const responsibilityCustomRoleForm = document.getElementById("responsibilityCustomRoleForm");
const toggleResponsibilityRoleForm = document.getElementById("toggleResponsibilityRoleForm");
toggleResponsibilityRoleForm.addEventListener("click", () => {
    const shouldShow = responsibilityCustomRoleForm.classList.contains("hidden");
    responsibilityCustomRoleForm.classList.toggle("hidden", !shouldShow);
    toggleResponsibilityRoleForm.setAttribute("aria-expanded", String(shouldShow));
    document.getElementById("responsibilityRoleStatus").textContent = "";
    if (shouldShow) document.getElementById("responsibilityCustomRoleName").focus();
});

document.getElementById("cancelResponsibilityRoleBtn").addEventListener("click", () => {
    responsibilityCustomRoleForm.classList.add("hidden");
    toggleResponsibilityRoleForm.setAttribute("aria-expanded", "false");
});

document.getElementById("saveResponsibilityRoleBtn").addEventListener("click", () => {
    const name = document.getElementById("responsibilityCustomRoleName").value.trim();
    const description = document.getElementById("responsibilityCustomRoleDescription").value.trim();
    const status = document.getElementById("responsibilityRoleStatus");
    if (!name) {
        status.textContent = "Skriv ett namn på rollen.";
        document.getElementById("responsibilityCustomRoleName").focus();
        return;
    }
    if (getRoleDefinitions().some(role => role.name.toLocaleLowerCase("sv") === name.toLocaleLowerCase("sv"))) {
        status.textContent = "Rollen finns redan i listan.";
        document.getElementById("responsibilityCustomRoleName").focus();
        return;
    }
    localStorage.setItem(roleLibraryStorageKey, JSON.stringify([...getCustomRoleDefinitions(), { name, description }]));
    const option = document.createElement("option");
    option.value = name;
    option.textContent = name;
    const roleSelect = document.getElementById("responsibilityDialogRole");
    roleSelect.append(option);
    roleSelect.value = name;
    document.getElementById("responsibilityDialogDescription").value = description;
    responsibilityCustomRoleForm.classList.add("hidden");
    toggleResponsibilityRoleForm.setAttribute("aria-expanded", "false");
    document.getElementById("responsibilityCustomRoleName").value = "";
    document.getElementById("responsibilityCustomRoleDescription").value = "";
});

responsibilityForm.addEventListener("submit", async event => {
    event.preventDefault();
    const arrangement = arrangements.find(item => item.id === activeResponsibilityArrangementId);
    const status = document.getElementById("responsibilityDialogStatus");
    const person = document.getElementById("responsibilityDialogPerson").value.trim();
    const role = document.getElementById("responsibilityDialogRole").value.trim();
    const description = document.getElementById("responsibilityDialogDescription").value.trim();
    const isEditing = Boolean(activeResponsibilityId);
    const existingResponsibility = (arrangement?.responsibilities || []).find(entry => entry.id === activeResponsibilityId);
    if (!arrangement || !isArrangementDetailEditable(arrangement)) {
        status.textContent = "Arrangemanget kan inte redigeras.";
        return;
    }
    if (isEditing && !existingResponsibility) {
        status.textContent = "Ansvarsposten finns inte längre.";
        return;
    }
    if (!role && !description) {
        status.textContent = "Välj en roll eller fyll i en ansvarsbeskrivning.";
        return;
    }
    const definition = getRoleDefinition(role);
    const responsibility = {
        ...existingResponsibility,
        id: existingResponsibility?.id || crypto.randomUUID(),
        person,
        role,
        role_description: definition?.description || (role === existingResponsibility?.role ? existingResponsibility.role_description || "" : ""),
        description: description || definition?.description || ""
    };
    const responsibilities = arrangement.responsibilities || [];
    const updatedResponsibilities = existingResponsibility
        ? responsibilities.map(entry => entry.id === existingResponsibility.id ? responsibility : entry)
        : [...responsibilities, responsibility];
    const saveButton = document.getElementById("saveResponsibilityBtn");
    saveButton.disabled = true;
    status.textContent = "Sparar...";
    try {
        const result = await window.GTScoutArrangements.save({
            ...arrangement,
            responsibilities: updatedResponsibilities
        });
        closeResponsibilityDialog();
        const message = result.error
            ? `Ansvarig ${isEditing ? "uppdaterad" : "tillagd"} på den här enheten men kunde inte synkas.`
            : result.localOnly ? `Ansvarig ${isEditing ? "uppdaterad" : "tillagd"} endast på den här enheten.` : `Ansvarig har ${isEditing ? "uppdaterats" : "lagts till"}.`;
        showArrangementToast(message, result.error ? "error" : result.localOnly ? "info" : "success");
        arrangementSyncStatus.textContent = result.localOnly
            ? result.error ? "Kunde inte nå databasen · ändringen finns bara på den här enheten" : "Endast på den här enheten – delas inte med kåren"
            : "Sparat i databasen";
        const card = [...arrangementsGrid.querySelectorAll(".arrangement-card")]
            .find(element => element.dataset.arrangementId === arrangement.id);
        const overview = card?.querySelector(".arrangement-responsibilities-summary");
        if (overview) overview.open = true;
        const newRow = [...(overview?.querySelectorAll(".arrangement-responsibility-summary-item") || [])]
            .find(element => element.dataset.responsibilityId === responsibility.id);
        if (newRow) {
            newRow.open = true;
            newRow.querySelector(":scope > summary")?.focus();
        }
    } catch (error) {
        const message = error.message || "Kunde inte spara ansvarig.";
        status.textContent = message;
        showArrangementToast(message, "error");
    } finally {
        saveButton.disabled = false;
    }
});

agendaEntryDialogFields.addEventListener("change", event => {
    if (event.target.matches("[data-agenda-attendee-department], [data-agenda-attendee-status]")) {
        updateAgendaAttendanceAdditionSummary(event.target.closest("[data-agenda-attendance-addition]"));
    }
    const arrangement = arrangements.find(item => item.id === activeAgendaArrangementId);
    if (!arrangement) return;
    if (chooseCampfirePlan(event)) return;
    if (changeCampfireSelection(event)) return;
    const entry = readAgendaEntryDialog();
    const field = event.target.dataset.agendaField;
    if (event.target.name === "agendaParticipantMode") {
        updateAgendaParticipantEditor(arrangement);
        return;
    }
    if (field === "kind") {
        entry.source_id = "";
        entry.source_type = "";
        entry.recipe_ids = [];
        entry.title = "";
        entry.meal_type = "";
        renderAgendaEntryDialog(arrangement, entry, "kind");
    } else if (field === "shared") {
        renderAgendaEntryDialog(arrangement, entry, "shared");
    } else if (field === "source") {
        const source = entry.source_type === "recipe" ? recipes.find(recipe => String(recipe.id) === entry.source_id)
            : entry.source_type === "activity" ? activities.find(activity => String(activity.id) === entry.source_id) : null;
        if (source) entry.title = source.namn || "";
        renderAgendaEntryDialog(arrangement, entry, "source");
    } else if (field === "date") {
        agendaEntryDialogFields.querySelector(".agenda-participants-editor").outerHTML = renderAgendaParticipantEditor(arrangement, entry);
    } else if (event.target.matches(".agenda-recipe-target")) {
        updateMealRecipePicker(agendaEntryDialogFields.querySelector(".agenda-recipe-picker"));
    }
});

agendaEntryDialogFields.addEventListener("input", event => {
    if (!campfirePicker.input(event) && event.target.matches(".agenda-recipe-search")) updateMealRecipePicker(event.target.closest(".agenda-recipe-picker"));
    if (event.target.matches("[data-agenda-attendee-allergy-details]")) {
        updateAgendaAttendanceAdditionSummary(event.target.closest("[data-agenda-attendance-addition]"));
    }
    if (event.target.matches("[data-agenda-attendee-name]")) {
        updateAgendaAttendanceAdditionSummary(event.target.closest("[data-agenda-attendance-addition]"));
        updateAgendaAttendanceCount(event.target.closest("[data-agenda-attendance-editor]"));
    }
    if (event.target.matches('[data-agenda-field="time"]')) {
        const endInput = agendaEntryDialogFields.querySelector('[data-agenda-field="end_time"]');
        if (endInput) updateAgendaEndTimeFromStart(event.target, endInput, event.target.dataset.previousValue || "");
        event.target.dataset.previousValue = event.target.value;
    }
    if (event.target.matches("[data-participant-field]")) {
        const arrangement = arrangements.find(item => item.id === activeAgendaArrangementId);
        if (arrangement) {
            const fields = agendaEntryDialogFields.querySelector("[data-agenda-participant-fields]");
            const hasOverride = [...fields.querySelectorAll("[data-participant-field]")].some(input => input.value !== "");
            agendaEntryDialogFields.querySelector('[name="agendaParticipantMode"][value="own"]').checked = hasOverride;
            agendaEntryDialogFields.querySelector('[name="agendaParticipantMode"][value="day"]').checked = !hasOverride;
            updateAgendaParticipantEditor(arrangement);
        }
    }
});
agendaEntryDialogFields.addEventListener("keydown", event => campfirePicker.keydown(event));
agendaEntryDialogFields.addEventListener("click", event => {
    if (handleCampfireAction(event)) return;
    const toggle = event.target.closest("[data-toggle-agenda-participants]");
    if (toggle) {
        const fields = agendaEntryDialogFields.querySelector("[data-agenda-participant-fields]");
        const expanded = fields.classList.contains("hidden");
        fields.classList.toggle("hidden", !expanded);
        toggle.setAttribute("aria-expanded", String(expanded));
        const own = agendaEntryDialogFields.querySelector('[name="agendaParticipantMode"]:checked')?.value === "own";
        toggle.textContent = expanded ? "Dölj antal" : own ? "Redigera antal" : "Anpassa antal";
        return;
    }
    if (!event.target.closest("[data-reset-agenda-participants]")) return;
    agendaEntryDialogFields.querySelectorAll("[data-agenda-participant-fields] input").forEach(input => { input.value = ""; });
    agendaEntryDialogFields.querySelector('[name="agendaParticipantMode"][value="day"]').checked = true;
    const fields = agendaEntryDialogFields.querySelector("[data-agenda-participant-fields]");
    fields.classList.add("hidden");
    const resetToggle = agendaEntryDialogFields.querySelector("[data-toggle-agenda-participants]");
    resetToggle.setAttribute("aria-expanded", "false");
    const arrangement = arrangements.find(item => item.id === activeAgendaArrangementId);
    if (arrangement) updateAgendaParticipantEditor(arrangement);
});

agendaEntryDialogFields.addEventListener("click", event => {
    if (!event.target.closest("[data-clear-agenda-recipes]")) return;
    agendaEntryDialogFields.querySelectorAll(".agenda-recipe-target").forEach(input => { input.checked = false; });
    updateMealRecipePicker(agendaEntryDialogFields.querySelector(".agenda-recipe-picker"));
});

agendaEntryDialogFields.addEventListener("click", event => {
    const attendeeButton = event.target.closest("[data-agenda-attendee-detail]");
    if (attendeeButton) {
        event.preventDefault();
        event.stopPropagation();
        openAgendaAttendeeDetails(attendeeButton, activeAgendaArrangementId, activeAgendaEntryId);
        return;
    }
    const addButton = event.target.closest("[data-add-agenda-attendee]");
    if (addButton) {
        event.preventDefault();
        const container = agendaEntryDialogFields.querySelector(".agenda-attendance-additions");
        const person = { id: crypto.randomUUID(), name: "", department: "Gäst", status: "planned", comment: "" };
        container?.insertAdjacentHTML("beforeend", renderAgendaAttendanceAddition(person, true));
        container?.lastElementChild?.querySelector("[data-agenda-attendee-name]")?.focus();
        return;
    }
    const removeButton = event.target.closest("[data-remove-agenda-attendee]");
    if (removeButton) {
        event.preventDefault();
        const editor = removeButton.closest("[data-agenda-attendance-editor]");
        removeButton.closest("[data-agenda-attendance-addition]")?.remove();
        updateAgendaAttendanceCount(editor);
    }
});

agendaEntryForm.addEventListener("invalid", event => {
    const addition = event.target.closest("[data-agenda-attendance-addition]");
    if (!addition) return;
    addition.closest("[data-agenda-attendance-editor]").open = true;
    addition.open = true;
}, true);

agendaEntryForm.addEventListener("submit", async event => {
    event.preventDefault();
    const arrangement = arrangements.find(item => item.id === activeAgendaArrangementId);
    const entry = readAgendaEntryDialog();
    const status = document.getElementById("agendaEntryDialogStatus");
    if (!arrangement || !isArrangementDetailEditable(arrangement)) {
        status.textContent = "Arrangemanget kan inte redigeras.";
        return;
    }
    const activeDepartments = arrangement.departments?.length ? arrangement.departments : departments;
    if (!entry.title || entry.date < arrangement.start_date || entry.date > arrangement.end_date || !agendaHasTargets(entry, activeDepartments) || entry.departments.some(department => !departments.includes(department)) || entry.excluded_departments.some(department => !departments.includes(department))) {
        status.textContent = "Kontrollera namn, datum och avdelningar för programpunkten.";
        return;
    }
    const entryExists = arrangement.agenda.some(item => item.id === entry.id);
    const shouldAddEntry = activeAgendaEntryIsCopy || activeAgendaEntryIsNew;
    if (shouldAddEntry ? entryExists : !entryExists) {
        status.textContent = "Programpunkten kunde inte hittas längre.";
        return;
    }
    const agenda = shouldAddEntry
        ? [...arrangement.agenda, entry]
        : arrangement.agenda.map(item => item.id === entry.id ? entry : item);
    const completionMessage = activeAgendaEntryIsCopy ? "Kopian är tillagd." : activeAgendaEntryIsNew ? "Programpunkten är tillagd." : "Programpunkten är sparad.";
    const attendanceData = readAgendaAttendance(arrangement.id, entry.id);
    if (agendaEntryDialogFields.querySelector("[data-agenda-attendance-editor]") && !attendanceData) {
        status.textContent = "Deltagarlistan är inte tillgänglig. Vänta tills den har laddats och försök igen.";
        return;
    }
    await saveAgendaEntryChanges(arrangement, agenda, completionMessage, attendanceData);
});

document.getElementById("copyAgendaEntryBtn").addEventListener("click", () => {
    const arrangement = arrangements.find(item => item.id === activeAgendaArrangementId);
    if (!arrangement || !isArrangementDetailEditable(arrangement)) return;
    const copy = { ...readAgendaEntryDialog(), id: crypto.randomUUID() };
    activeAgendaEntryIsCopy = true;
    activeAgendaEntryIsNew = false;
    renderAgendaEntryDialog(arrangement, copy);
});

document.getElementById("deleteAgendaEntryBtn").addEventListener("click", async () => {
    const arrangement = arrangements.find(item => item.id === activeAgendaArrangementId);
    const entry = arrangement?.agenda.find(item => item.id === activeAgendaEntryId);
    if (!arrangement || !entry || !isArrangementDetailEditable(arrangement) || !confirm(`Ta bort programpunkten "${entry.title}"?`)) return;
    const attendance = window.GTScoutArrangementAttendance;
    const attendanceData = attendance?.canRead?.() && !attendance.isLoading?.() && !attendance.getError?.()
        ? getAgendaAttendanceData(arrangement.id)
        : null;
    if (attendanceData) {
        attendanceData.attendees = attendanceData.attendees.filter(person => person.scope !== "agenda" || person.agenda_id !== entry.id);
        delete attendanceData.agenda_overrides[entry.id];
    }
    await saveAgendaEntryChanges(arrangement, arrangement.agenda.filter(item => item.id !== entry.id), "Programpunkten är borttagen.", attendanceData);
});

for (const fieldId of ["arrangementStartDate", "arrangementEndDate"]) {
    document.getElementById(fieldId).addEventListener("change", () => {
        const startDateInput = document.getElementById("arrangementStartDate");
        const endDateInput = document.getElementById("arrangementEndDate");
        if (fieldId === "arrangementStartDate" && startDateInput.value) {
            const previousStartDate = startDateInput.dataset.previousValue || startDateInput.value;
            const previousEndDate = endDateInput.value || previousStartDate;
            const duration = getArrangementDateSpan(previousStartDate, previousEndDate);
            endDateInput.value = addDaysToArrangementDate(startDateInput.value, duration);
            startDateInput.dataset.previousValue = startDateInput.value;
        }
        syncDraftAgenda();
        const startDate = startDateInput.value;
        const endDate = endDateInput.value || startDate;
        if (startDate && endDate >= startDate) {
            draftAgenda.forEach(entry => {
                if (entry.date < startDate) entry.date = startDate;
                if (entry.date > endDate) entry.date = endDate;
            });
        }
        renderAgendaEditor();
    });
}

arrangementForm.addEventListener("submit", async event => {
    event.preventDefault();
    const payload = readFormPayload();
    const status = document.getElementById("arrangementFormStatus");
    if (!payload.departments.length) {
        status.textContent = "Välj minst en avdelning.";
        return;
    }
    if (payload.end_date < payload.start_date) {
        status.textContent = "Slutdatum kan inte vara före startdatum.";
        return;
    }
    if (payload.agenda.some(entry => !entry.title || entry.date < payload.start_date || entry.date > payload.end_date || !agendaHasTargets(entry, payload.departments) || entry.departments.some(department => !departments.includes(department)) || entry.excluded_departments.some(department => !departments.includes(department)))) {
        status.textContent = "Kontrollera namn, tider och avdelningar för varje programpunkt.";
        return;
    }
    if (payload.responsibilities.some(entry => entry.role ? !entry.person : !entry.description)) {
        status.textContent = "Fyll i ansvarig för vald roll eller skriv en fritextbeskrivning.";
        return;
    }
    const existing = arrangements.find(item => item.id === payload.id);
    payload.notes = existing?.notes || "";
    if (existing) payload.created_by = existing.created_by;
    document.getElementById("saveArrangementBtn").disabled = true;
    status.textContent = "Sparar...";
    try {
        const result = await window.GTScoutArrangements.save(payload);
        arrangementModal.classList.add("hidden");
        arrangementSyncStatus.textContent = result.localOnly
            ? result.error ? "Kunde inte nå databasen · ändringen finns bara på den här enheten" : "Endast på den här enheten – delas inte med kåren"
            : "Sparat i databasen";
    } catch (error) {
        status.textContent = error.message || "Kunde inte spara arrangemanget.";
    } finally {
        document.getElementById("saveArrangementBtn").disabled = false;
    }
});

document.getElementById("deleteArrangementBtn").addEventListener("click", async () => {
    const item = arrangements.find(arrangement => arrangement.id === arrangementForm.dataset.arrangementId);
    if (!item || !isArrangementDetailEditable(item) || !confirm(`Ta bort ${item.title}?`)) return;
    try {
        await window.GTScoutArrangements.remove(item.id);
        arrangementModal.classList.add("hidden");
    } catch (error) {
        document.getElementById("arrangementFormStatus").textContent = error.message || "Kunde inte ta bort arrangemanget.";
    }
});

window.GTScoutSongCatalog.load()
    .then(data => {
        campfireSongs = data;
        campfireCatalogState = "loaded";
    })
    .catch(error => {
        console.error("Kunde inte hämta lägerbålsbiblioteket", error);
        campfireCatalogState = "error";
    })
    .then(() => {
        [arrangementAgendaList, agendaEntryDialogFields].forEach(container => {
            container.querySelectorAll(".agenda-campfire-picker").forEach(picker => {
                campfirePicker.refresh(picker);
            });
        });
        if (!agendaEntryDetailModal.classList.contains("hidden") && agendaEntryDetailItem && agendaEntryDetailEntry?.kind === "campfire") {
            showReadonlyAgendaEntryDetail(agendaEntryDetailItem, agendaEntryDetailEntry, agendaEntryDetailTrigger);
        }
    });

if (!isSharedArrangementView) {
    window.GTScoutCampfirePlans.init({ onChange(nextPlans, state) {
        campfirePlans = nextPlans;
        campfirePlansState = state;
        [arrangementAgendaList, agendaEntryDialogFields].forEach(container => {
            container.querySelectorAll(".campfire-plan-choice").forEach(choice => {
                choice.outerHTML = renderCampfirePlanChoice();
            });
        });
    } });
}

window.GTScoutActivities?.init({ onChange(state) {
    activities = state.activities || [];
    if (!arrangementModal.classList.contains("hidden")) {
        syncDraftAgenda();
        renderAgendaEditor();
    }
    if (!agendaEntryModal.classList.contains("hidden") && !agendaAttendanceSaveHold) {
        const arrangement = arrangements.find(item => item.id === activeAgendaArrangementId);
        if (arrangement) renderAgendaEntryDialog(arrangement, readAgendaEntryDialog(), "source");
    }
} });
window.GTScoutCookbook?.init({ onChange(nextRecipes) {
    recipes = nextRecipes || [];
    if (!arrangementModal.classList.contains("hidden")) {
        syncDraftAgenda();
        renderAgendaEditor();
    }
    if (!agendaEntryModal.classList.contains("hidden") && !agendaAttendanceSaveHold) {
        const arrangement = arrangements.find(item => item.id === activeAgendaArrangementId);
        if (arrangement) renderAgendaEntryDialog(arrangement, readAgendaEntryDialog(), "source");
    }
} });
window.GTScoutArrangementAttendance?.init({
    onChange() {
        if (agendaAttendeeContext && !window.GTScoutArrangementAttendance.canRead()) closeAgendaAttendeeDetails(true);
        renderArrangements();
        if (!agendaEntryModal.classList.contains("hidden")
            && !(agendaAttendanceSaveHold && window.GTScoutArrangementAttendance.canRead())) {
            const arrangement = arrangements.find(item => item.id === activeAgendaArrangementId);
            if (arrangement) {
                const focusedField = agendaEntryDialogFields.contains(document.activeElement)
                    ? document.activeElement.dataset?.agendaField || ""
                    : "";
                renderAgendaEntryDialog(arrangement, readAgendaEntryDialog(), focusedField);
            }
        }
        if (!agendaEntryDetailModal.classList.contains("hidden") && agendaEntryDetailItem && agendaEntryDetailEntry) {
            const focusedId = document.activeElement?.id || "";
            showReadonlyAgendaEntryDetail(agendaEntryDetailItem, agendaEntryDetailEntry, agendaEntryDetailTrigger);
            if (focusedId) document.getElementById(focusedId)?.focus();
        }
    }
});
window.GTScoutArrangements.init({
    onChange(nextArrangements) {
        arrangements = nextArrangements || [];
        syncAttendanceArrangements(arrangements);
        renderArrangements();
        updateSyncStatus();
    }
});
window.GTScoutAuth?.onChange(() => {
    loadArrangementTrailers();
    const userId = window.GTScoutAuth.getUser?.()?.id;
    const karId = window.GTScoutAuth.getState?.()?.karId;
    for (const [key, draft] of attendanceDrafts) {
        if (!window.GTScoutArrangementAttendance?.canWrite?.() || draft.userId !== userId || draft.karId !== karId) {
            attendanceDrafts.delete(key);
        }
    }
    if (agendaAttendanceSaveHold && (!window.GTScoutArrangementAttendance?.canRead?.()
        || window.GTScoutAuth.getUser?.()?.id !== agendaAttendanceSaveHold.userId
        || window.GTScoutAuth.getState?.()?.karId !== agendaAttendanceSaveHold.karId)) {
        agendaAttendanceSaveHold = null;
        syncAttendanceArrangements(arrangements);
    }
    if (agendaAttendeeContext && (!window.GTScoutArrangementAttendance?.canRead?.()
        || window.GTScoutAuth.getUser?.()?.id !== agendaAttendeeContext.userId
        || window.GTScoutAuth.getState?.()?.karId !== agendaAttendeeContext.karId)) {
        closeAgendaAttendeeDetails(true);
    }
    if (attendanceImportContext && (window.GTScoutAuth.getUser?.()?.id !== attendanceImportContext.userId
        || window.GTScoutAuth.getState?.()?.karId !== attendanceImportContext.karId)) {
        closeAttendanceImport(true);
    }
    updateSyncStatus();
});
window.addEventListener("beforeunload", event => {
    if (!attendanceDrafts.size) return;
    event.preventDefault();
    event.returnValue = "";
});
updateSyncStatus();
