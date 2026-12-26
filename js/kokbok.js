const recipeGrid = document.getElementById("recipeGrid");
const recipeEmpty = document.getElementById("recipeEmpty");
const recipeSearch = document.getElementById("recipeSearch");
const recipeCategoryFilter = document.getElementById("recipeCategoryFilter");
const recipeDifficultyFilter = document.getElementById("recipeDifficultyFilter");
const recipeModal = document.getElementById("recipeModal");
const recipeForm = document.getElementById("recipeForm");
const recipeFormStatus = document.getElementById("recipeFormStatus");
const recipeSyncStatus = document.getElementById("recipeSyncStatus");
const recipeShareModal = document.getElementById("recipeShareModal");
const recipeShareUrl = document.getElementById("recipeShareUrl");
const recipeShareStatus = document.getElementById("recipeShareStatus");
let editingRecipeId = null;
let recipes = [];
const recipeUrlParams = new URLSearchParams(window.location.search);
const sharedRecipeIdFromUrl = recipeUrlParams.get("recipe");
const shoppingArrangementId = recipeUrlParams.get("shopping");
const isShoppingListView = Boolean(shoppingArrangementId);
const isKitchenPacketView = isShoppingListView && recipeUrlParams.get("kitchen") === "1";
const isKitchenPrintPreview = isKitchenPacketView && recipeUrlParams.get("printPreview") === "1" && window.parent !== window;
let shoppingArrangement = null;
let shoppingArrangements = [];
let shoppingServings = null;
let useUniformShoppingCount = false;
const checkedShoppingItems = new Set();
if (isShoppingListView) {
    document.body.classList.add("shopping-list-view");
    document.getElementById("shoppingView").classList.toggle("hidden", isKitchenPacketView);
    document.getElementById("kitchenView").classList.toggle("hidden", !isKitchenPacketView);
    if (isKitchenPacketView) {
        document.body.classList.add("kitchen-packet-view");
        if (isKitchenPrintPreview) document.body.classList.add("kitchen-print-preview");
        const pageStyle = document.createElement("style");
        pageStyle.textContent = "@page { size: A4 portrait; }";
        document.head.append(pageStyle);
        document.title = "Kökets recept - GTScout";
    } else {
        document.title = "Inköpslista - GTScout";
    }
}
const isEmbeddedRecipeView = recipeUrlParams.get("embedded") === "1" && Boolean(sharedRecipeIdFromUrl);
if (isEmbeddedRecipeView) {
    document.body.classList.add("recipe-embedded-view");
    document.addEventListener("keydown", event => {
        if (event.key === "Escape") window.parent.postMessage({ type: "gtscout-close-recipe" }, "*");
    });
}
const RECIPE_SCALE_OPTIONS = [4, 10, 25, 50, 100];
const recipeServingSelections = new Map();
const requestedRecipeServings = Number(recipeUrlParams.get("servings"));
if (sharedRecipeIdFromUrl && recipeUrlParams.has("servings") && Number.isSafeInteger(requestedRecipeServings) && requestedRecipeServings >= 0) {
    recipeServingSelections.set(sharedRecipeIdFromUrl, requestedRecipeServings);
}
if (isShoppingListView && Number.isSafeInteger(requestedRecipeServings) && requestedRecipeServings > 0) shoppingServings = requestedRecipeServings;
const RECIPE_MEAL_TYPES = ["Frukost", "Lunch", "Mellanmål", "Middag", "Kvällsmål", "Tillbehör", "Snacks"];
const collapsedRecipeMealTypes = new Set();
const collapseAllRecipeButtons = document.querySelectorAll('[data-collapse-all="recipes"]');

function updateCollapseAllRecipeButtons() {
    const groups = [...recipeGrid.querySelectorAll(".recipe-meal-group")];
    const allCollapsed = groups.length > 0 && groups.every(group => !group.open);
    collapseAllRecipeButtons.forEach(button => {
        const isMobileButton = button.classList.contains("section-collapse-toggle");
        button.textContent = isMobileButton
            ? (allCollapsed ? "Visa" : "Fäll ihop")
            : (allCollapsed ? "Visa alla receptgrupper" : "Fäll ihop alla receptgrupper");
        button.setAttribute("aria-expanded", String(!allCollapsed));
        button.disabled = groups.length === 0;
    });
}

function toggleAllRecipeGroups() {
    const groups = [...recipeGrid.querySelectorAll(".recipe-meal-group")];
    const collapse = groups.some(group => group.open);
    groups.forEach(group => {
        group.open = !collapse;
        if (collapse) collapsedRecipeMealTypes.add(group.dataset.mealType);
        else collapsedRecipeMealTypes.delete(group.dataset.mealType);
    });
    updateCollapseAllRecipeButtons();
}

function getRecipeMealType(recipe) {
    const category = recipe.kategori?.trim() || "Övrigt";
    return RECIPE_MEAL_TYPES.find(mealType => mealType.toLocaleLowerCase("sv-SE") === category.toLocaleLowerCase("sv-SE")) || category;
}

function compareRecipeMealTypes(left, right) {
    const leftIndex = RECIPE_MEAL_TYPES.indexOf(left);
    const rightIndex = RECIPE_MEAL_TYPES.indexOf(right);
    const leftOrder = leftIndex < 0 ? RECIPE_MEAL_TYPES.length : leftIndex;
    const rightOrder = rightIndex < 0 ? RECIPE_MEAL_TYPES.length : rightIndex;
    return leftOrder - rightOrder || left.localeCompare(right, "sv", { sensitivity: "base" });
}

function escapeRecipeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[char]));
}

function setRecipeStatus(text, error = false) {
    recipeSyncStatus.textContent = text || "";
    recipeSyncStatus.classList.toggle("hidden", !text);
    recipeSyncStatus.classList.toggle("planning-sync-status--error", error);
    recipeSyncStatus.classList.toggle("detail-note-warning", !error && /lokalt|webbläsaren/.test(text || ""));
}

function updateRecipeSyncStatus() {
    const auth = window.GTScoutAuth;
    const cookbook = window.GTScoutCookbook;
    const syncState = cookbook.getSyncState();
    if (auth?.getState().loading) return setRecipeStatus("Kontrollerar inloggning...");
    if (syncState.loading) return setRecipeStatus("Hämtar recept...");
    if (syncState.error) return setRecipeStatus("Kunde inte hämta från databasen – använder lokal data.", true);
    if (!auth?.isOnline()) return setRecipeStatus("Recept sparas lokalt i den här webbläsaren.");
    if (cookbook.canEdit()) return setRecipeStatus(`Synkad med databasen (${recipes.length} recept)`);
    setRecipeStatus(`Receptbiblioteket visas (${recipes.length} st) – nya recept sparas endast på den här enheten.`);
}

function populateRecipeFilters() {
    const selected = recipeCategoryFilter.value;
    const categories = [...new Set(recipes.map(getRecipeMealType))].sort(compareRecipeMealTypes);
    recipeCategoryFilter.replaceChildren(new Option("Alla kategorier", "Alla"), ...categories.map(category => new Option(category, category)));
    recipeCategoryFilter.value = categories.includes(selected) ? selected : "Alla";
    document.getElementById("recipeCategories").replaceChildren(...categories.map(category => { const option = document.createElement("option"); option.value = category; return option; }));
}

function visibleRecipes() {
    const query = recipeSearch.value.trim().toLocaleLowerCase("sv-SE");
    return recipes.filter(recipe => {
        const mealType = getRecipeMealType(recipe);
        const haystack = [recipe.namn, mealType, recipe.beskrivning, ...recipe.ingredienser].join(" ").toLocaleLowerCase("sv-SE");
        return (!isEmbeddedRecipeView || recipe.id === sharedRecipeIdFromUrl) && (!query || haystack.includes(query)) && (recipeCategoryFilter.value === "Alla" || mealType === recipeCategoryFilter.value) && (recipeDifficultyFilter.value === "Alla" || recipe.svarighet === recipeDifficultyFilter.value);
    });
}

function parseAmount(value) {
    const match = String(value || "").trim().match(/^(\d+(?:[.,]\d+)?(?:\s+\d+\/\d+)?|\d+\/\d+)\s*(ml|cl|dl|l|liter|mg|g|gram|kg|krm|tsk|msk|st)?\b/i);
    if (!match) return null;
    const parts = match[1].replace(",", ".").split(/\s+/);
    let quantity = 0;
    parts.forEach(part => {
        if (part.includes("/")) {
            const [numerator, denominator] = part.split("/").map(Number);
            if (denominator) quantity += numerator / denominator;
        } else quantity += Number(part);
    });
    const unit = (match[2] || "").toLowerCase() === "liter" ? "l" : (match[2] || "").toLowerCase();
    return Number.isFinite(quantity) && quantity > 0 ? { quantity, unit } : null;
}

function formatAmount(quantity, unit) {
    let normalizedQuantity = quantity;
    let normalizedUnit = unit;
    if (unit === "ml" && quantity >= 1000) { normalizedQuantity = quantity / 1000; normalizedUnit = "l"; }
    if (unit === "cl" && quantity >= 100) { normalizedQuantity = quantity / 100; normalizedUnit = "l"; }
    if (unit === "dl" && quantity > 10) { normalizedQuantity = quantity / 10; normalizedUnit = "l"; }
    if (unit === "mg" && quantity >= 1000) { normalizedQuantity = quantity / 1000; normalizedUnit = "g"; }
    if (["g", "gram"].includes(unit) && quantity >= 1000) { normalizedQuantity = quantity / 1000; normalizedUnit = "kg"; }
    if (normalizedUnit === "gram") normalizedUnit = "g";
    const rounded = normalizedUnit === "g"
        ? Math.round(normalizedQuantity / 10) * 10
        : ["krm", "tsk", "msk"].includes(normalizedUnit)
            ? Math.round(normalizedQuantity * 2) / 2
            : Math.round(normalizedQuantity * 10) / 10;
    return `${String(rounded).replace(".", ",")}${normalizedUnit ? ` ${normalizedUnit}` : ""}`;
}

function scaleAmount(amount, baseAmount, baseServings, targetServings) {
    const explicit = parseAmount(amount);
    if (explicit) return formatAmount(explicit.quantity, explicit.unit);
    const base = parseAmount(baseAmount);
    if (!base || !baseServings || !targetServings) return amount || "";
    return formatAmount(base.quantity * targetServings / baseServings, base.unit);
}

function toComparableAmount(parsed) {
    const unit = parsed.unit;
    const culinaryVolumeFactors = { krm: 1, tsk: 5, msk: 15, ml: 1, cl: 10, dl: 100, l: 1000 };
    const weightFactors = { mg: 1, g: 1000, gram: 1000, kg: 1000000 };
    if (culinaryVolumeFactors[unit]) return { category: "culinary-volume", value: parsed.quantity * culinaryVolumeFactors[unit], unit };
    if (weightFactors[unit]) return { category: "weight", value: parsed.quantity * weightFactors[unit], unit };
    return { category: `unit:${unit}`, value: parsed.quantity, unit };
}

function formatComparableAmount(value, comparable) {
    if (comparable.category === "culinary-volume") {
        const displayUnit = value >= 1000 ? "l" : value > 50 ? "dl" : value >= 15 ? "msk" : value >= 5 ? "tsk" : "krm";
        const displayFactors = { krm: 1, tsk: 5, msk: 15, dl: 100, l: 1000 };
        return formatAmount(value / displayFactors[displayUnit], displayUnit);
    }
    const volumeFactors = { ml: 1, cl: 10, dl: 100, l: 1000 };
    const weightFactors = { mg: 1, g: 1000, gram: 1000, kg: 1000000 };
    const factors = comparable.category === "volume" ? volumeFactors : comparable.category === "weight" ? weightFactors : null;
    const quantity = factors ? value / factors[comparable.unit] : value;
    return formatAmount(quantity, comparable.unit);
}

function scaleIngredientAmount(row, recipe, targetServings) {
    if (targetServings === 0) return "0";
    const exactAmount = row.mangder?.[String(targetServings)];
    const exactParsed = parseAmount(exactAmount);
    if (exactAmount) return exactParsed ? formatComparableAmount(toComparableAmount(exactParsed).value, toComparableAmount(exactParsed)) : exactAmount;

    const points = RECIPE_SCALE_OPTIONS
        .map(servings => {
            const parsed = parseAmount(row.mangder?.[String(servings)]);
            return parsed ? { servings, parsed, comparable: toComparableAmount(parsed) } : null;
        })
        .filter(point => point?.comparable)
        .filter((point, _, all) => point.comparable.category === all[0].comparable.category);
    if (!points.length) return "";

    if (points.length === 1 || targetServings < points[0].servings) {
        const point = points[0];
        return formatComparableAmount(point.comparable.value * targetServings / point.servings, point.comparable);
    }

    let lower = points[0];
    let upper = points[1];
    if (targetServings <= points[0].servings) {
        [lower, upper] = points.slice(0, 2);
    } else if (targetServings >= points[points.length - 1].servings) {
        [lower, upper] = points.slice(-2);
    } else {
        for (let index = 1; index < points.length; index += 1) {
            if (points[index].servings >= targetServings) {
                lower = points[index - 1];
                upper = points[index];
                break;
            }
        }
    }

    const ratio = (targetServings - lower.servings) / (upper.servings - lower.servings);
    const value = lower.comparable.value + (upper.comparable.value - lower.comparable.value) * ratio;
    return formatComparableAmount(value, lower.comparable);
}

function parseLegacyIngredient(value) {
    const text = String(value || "").trim();
    const match = text.match(/^(\d+(?:[.,]\d+)?(?:\s+\d+\/\d+)?|\d+\/\d+)\s*(ml|cl|dl|l|liter|mg|g|gram|kg|krm|tsk|msk|st)?\s+(.+)$/i);
    if (!match) return { namn: text, mangder: {} };
    return { namn: match[3].trim(), mangder: { "4": `${match[1]}${match[2] ? ` ${match[2]}` : ""}` } };
}

function getIngredientRows(recipe) {
    if (Array.isArray(recipe.ingredienser_skalningar) && recipe.ingredienser_skalningar.length) {
        return recipe.ingredienser_skalningar.map(row => ({ namn: row.namn, mangder: { ...row.mangder } }));
    }
    return recipe.ingredienser.map(parseLegacyIngredient).filter(row => row.namn);
}

function getMealAllergyState(arrangement, meal) {
    if (Object.prototype.hasOwnProperty.call(arrangement || {}, "kitchen_allergies_by_meal")) {
        return {
            available: !arrangement.kitchen_allergies_unavailable,
            loading: false,
            message: arrangement.kitchen_allergies_unavailable || "",
            attendees: arrangement.kitchen_allergies_by_meal?.[meal.id] || []
        };
    }
    if (arrangement?.local_only) return { available: false, loading: false, message: "Deltagarlistan finns inte för lokala arrangemang.", attendees: [] };
    if (arrangement?.archived_at) return { available: false, loading: false, message: "Arrangemanget är arkiverat och allergiuppgifterna har raderats.", attendees: [] };
    const attendance = window.GTScoutArrangementAttendance;
    if (!attendance) {
        const failed = window.GTScoutArrangementAttendanceLoadError === true;
        return {
            available: false,
            loading: !failed,
            message: failed ? "Allergiuppgifterna kunde inte hämtas." : "",
            attendees: []
        };
    }
    if (!attendance?.canRead?.()) return { available: false, loading: false, message: "Logga in med kårtillhörighet för att kontrollera allergier.", attendees: [] };
    if (attendance.isLoading?.()) return { available: false, loading: true, message: "", attendees: [] };
    if (attendance.getError?.()) return { available: false, loading: false, message: attendance.getError(), attendees: [] };
    if (typeof attendance.getEffectiveAttendees !== "function") {
        return { available: false, loading: false, message: "Deltagarlistan kunde inte kontrolleras.", attendees: [] };
    }
    return {
        available: true,
        loading: false,
        message: "",
        attendees: attendance.getEffectiveAttendees(arrangement.id, meal.id).filter(person => person.has_allergy)
    };
}

function renderMealAllergyPerson(person) {
    return `<strong>${escapeRecipeHtml(person.name)}</strong> (${escapeRecipeHtml(person.department)}): ${escapeRecipeHtml(person.allergy_details || "Allergi ej specificerad")}`;
}

function renderMealAllergyPeople(attendees) {
    return attendees.map(person => `<li>${renderMealAllergyPerson(person)}</li>`).join("");
}

function renderShoppingAllergyNotice(data) {
    if (data.loading) return "<strong>Hämtar allergiuppgifter...</strong>";
    if (data.unavailableMessage) {
        return `<strong>Allergiuppgifter kunde inte kontrolleras.</strong> ${escapeRecipeHtml(data.unavailableMessage)}`;
    }
    const warnings = data.states.flatMap((state, index) => state.attendees.map(person => ({
        meal: data.meals[index],
        person
    })));
    if (!warnings.length) return "";
    return `<strong>MATALLERGI – kontrollera innehåll och risk för spår innan servering.</strong><ul>${warnings.map(({ meal, person }) =>
        `<li>${escapeRecipeHtml(formatKitchenDate(meal.date))} · ${escapeRecipeHtml(meal.meal_type || meal.title || "Måltid")}: ${renderMealAllergyPerson(person)}</li>`
    ).join("")}</ul>`;
}

function getShoppingAllergyData(arrangement) {
    const meals = (arrangement?.agenda || []).filter(entry => entry.kind === "meal")
        .sort((left, right) => String(left.date || "").localeCompare(String(right.date || "")) || String(left.time || "").localeCompare(String(right.time || "")));
    const states = meals.map(meal => getMealAllergyState(arrangement, meal));
    const unavailable = states.find(state => !state.available && !state.loading);
    return {
        meals,
        states,
        loading: states.some(state => state.loading),
        unavailableMessage: unavailable?.message || ""
    };
}

function buildArrangementShoppingList(arrangement, catalog, targetServings, uniformCount = false) {
    const ingredients = new Map();
    const warnings = [];
    const mealColumns = [];
    const meals = (arrangement.agenda || []).filter(entry => entry.kind === "meal")
        .sort((left, right) => String(left.date || "").localeCompare(String(right.date || "")) || String(left.time || "").localeCompare(String(right.time || "")));
    meals.forEach((meal, mealIndex) => {
        const effective = window.GTScoutParticipants.resolve(arrangement, meal.date, meal);
        const hasMealCount = effective.totals.hasCounts;
        const mealCount = uniformCount ? targetServings : hasMealCount ? effective.totals.total : targetServings;
        const mealLabel = `${meal.date}: ${meal.meal_type || meal.title || "Måltid"}`;
        const recipeIds = Array.isArray(meal.recipe_ids)
            ? [...new Set(meal.recipe_ids.map(String))]
            : meal.source_type === "recipe" && meal.source_id ? [String(meal.source_id)] : [];
        mealColumns.push({
            date: meal.date || "", time: meal.time || "", name: meal.meal_type || meal.title || "Måltid",
            servings: mealCount ?? null,
            recipes: recipeIds.map(id => catalog.find(recipe => String(recipe.id) === id)?.namn).filter(Boolean)
        });
        if (!recipeIds.length) warnings.push(`${mealLabel} saknar länkat recept.`);
        if (!uniformCount && hasMealCount && !effective.totals.complete) warnings.push(`${mealLabel}: preliminärt deltagarantal.`);
        if (!uniformCount && hasMealCount && mealCount === 0) return;
        recipeIds.forEach(id => {
            const recipe = catalog.find(item => String(item.id) === id);
            if (!recipe) {
                warnings.push(`${mealLabel}: ett recept kunde inte hittas.`);
                return;
            }
            const rows = getIngredientRows(recipe);
            if (!rows.length) warnings.push(`${mealLabel}: ${recipe.namn} saknar ingredienser.`);
            const servings = mealCount > 0 ? mealCount : Number(recipe.portioner) || 4;
            rows.forEach(row => {
                const name = String(row.namn || "").trim().replace(/\s+/g, " ");
                if (!name) return;
                const amount = scaleIngredientAmount(row, recipe, servings);
                const parsed = parseAmount(amount);
                const comparable = parsed ? toComparableAmount(parsed) : null;
                const key = `${name.toLocaleLowerCase("sv-SE")}\u0000${comparable?.category || `text:${amount}`}`;
                if (!ingredients.has(key)) ingredients.set(key, { name, value: 0, comparable, amount, contributions: new Map() });
                const ingredient = ingredients.get(key);
                if (comparable) ingredient.value += comparable.value;
                const contribution = ingredient.contributions.get(mealIndex);
                if (contribution && comparable) contribution.value += comparable.value;
                else if (!contribution) ingredient.contributions.set(mealIndex, { value: comparable?.value || 0, amount });
                if (!comparable) warnings.push(`${recipe.namn}: kontrollera mängden för ${name}${amount ? ` (${amount})` : ""}.`);
            });
        });
    });
    return {
        mealCount: meals.length,
        meals: mealColumns,
        ingredients: [...ingredients.values()].map(ingredient => ({
            name: ingredient.name,
            amount: ingredient.comparable ? formatComparableAmount(ingredient.value, ingredient.comparable) : ingredient.amount || "Mängd ej angiven",
            contributions: meals.map((meal, mealIndex) => {
                const contribution = ingredient.contributions.get(mealIndex);
                if (!contribution) return null;
                return ingredient.comparable ? formatComparableAmount(contribution.value, ingredient.comparable) : contribution.amount || "Mängd ej angiven";
            })
        })).sort((left, right) => left.name.localeCompare(right.name, "sv-SE")),
        warnings: [...new Set(warnings)]
    };
}

function renderShoppingIngredientGrid(list, expanded) {
    const headers = expanded ? list.meals.map(meal => {
        const parsedDate = new Date(`${meal.date}T12:00:00`);
        const day = Number.isNaN(parsedDate.getTime()) ? "" : parsedDate.toLocaleDateString("sv-SE", { weekday: "long" });
        const allergyWarning = meal.allergies?.length
            ? `<small class="shopping-meal-allergy-warning">MATALLERGI · ${meal.allergies.map(person => `${escapeRecipeHtml(person.name)}: ${escapeRecipeHtml(person.allergy_details || "Ej specificerad")}`).join("; ")}</small>`
            : "";
        return `<th class="shopping-meal-cell" scope="col"><span>${escapeRecipeHtml(day)}</span><strong>${escapeRecipeHtml(meal.name)}</strong><small>${escapeRecipeHtml(meal.recipes.join(", "))}</small>${meal.servings !== null ? `<small>${meal.servings} deltagare</small>` : ""}${allergyWarning}</th>`;
    }).join("") : "";
    const columns = expanded ? list.meals.map(() => '<col class="shopping-meal-col">').join("") : "";
    const rows = list.ingredients.map(ingredient => {
        const key = `${ingredient.name}\u0000${ingredient.amount}`;
        const cells = expanded ? ingredient.contributions.map(amount => `<td class="shopping-meal-cell">${escapeRecipeHtml(amount ?? "–")}</td>`).join("") : "";
        return `<tr><th class="shopping-name-cell" scope="row"><label><input type="checkbox" data-shopping-key="${escapeRecipeHtml(JSON.stringify(key))}"${checkedShoppingItems.has(key) ? " checked" : ""}><span>${escapeRecipeHtml(ingredient.name)}</span></label></th><td class="shopping-total-cell"><strong>${escapeRecipeHtml(ingredient.amount)}</strong></td>${cells}</tr>`;
    }).join("");
    return `<colgroup><col class="shopping-name-col"><col class="shopping-total-col">${columns}</colgroup><thead><tr><th class="shopping-name-cell" scope="col">Ingrediens</th><th class="shopping-total-cell" scope="col">Totalt</th>${headers}</tr></thead><tbody>${rows}</tbody>`;
}

function renderShoppingList() {
    if (!isShoppingListView) return;
    const status = document.getElementById("shoppingStatus");
    const ingredients = document.getElementById("shoppingIngredients");
    if (!shoppingArrangement) {
        status.textContent = window.GTScoutAuth?.getState().loading ? "Kontrollerar inloggning..." : "Arrangemanget hämtas eller är inte tillgängligt.";
        ingredients.replaceChildren();
        checkedShoppingItems.clear();
        document.getElementById("shoppingWarningItems").replaceChildren();
        document.getElementById("shoppingWarnings").classList.add("hidden");
        document.getElementById("shoppingAllergyWarnings").classList.add("hidden");
        document.getElementById("shoppingAllergyWarnings").innerHTML = "";
        document.getElementById("shoppingCountNotice").classList.add("hidden");
        document.getElementById("shoppingEmpty").classList.add("hidden");
        document.getElementById("shoppingServings").value = "";
        document.getElementById("printShoppingBtn").disabled = true;
        return;
    }
    if (window.GTScoutCookbook.getSyncState().loading) {
        status.textContent = "Hämtar recept...";
        document.getElementById("printShoppingBtn").disabled = true;
        return;
    }
    const list = buildArrangementShoppingList(shoppingArrangement, recipes, shoppingServings, useUniformShoppingCount);
    const allergyData = getShoppingAllergyData(shoppingArrangement);
    list.meals.forEach((meal, index) => {
        meal.allergies = allergyData.states[index]?.available ? allergyData.states[index].attendees : [];
    });
    const allergyNotice = document.getElementById("shoppingAllergyWarnings");
    allergyNotice.innerHTML = renderShoppingAllergyNotice({ ...allergyData, meals: allergyData.meals });
    allergyNotice.classList.toggle("hidden", !allergyNotice.innerHTML);
    document.getElementById("printShoppingBtn").disabled = allergyData.loading;
    if (window.GTScoutCookbook.getSyncState().error) list.warnings.unshift("Recept kunde inte hämtas. Listan använder tillgängliga lokala recept.");
    status.textContent = `${shoppingArrangement.title} · ${list.mealCount} måltider${shoppingServings ? ` · ${shoppingServings} deltagare` : ""}`;
    document.getElementById("shoppingServings").value = shoppingServings || "";
    const notice = document.getElementById("shoppingCountNotice");
    document.getElementById("resetShoppingServings").classList.toggle("hidden", !useUniformShoppingCount);
    notice.textContent = useUniformShoppingCount ? "Tillfälligt gemensamt antal för alla måltider." : !shoppingServings
        ? "Deltagarantal saknas. Mängderna utgår från receptens grundantal."
        : recipeUrlParams.get("preliminary") === "1" ? "Preliminärt deltagarantal." : "";
    notice.classList.toggle("hidden", !notice.textContent);
    const expanded = document.getElementById("shoppingBreakdown").checked;
    const grid = document.getElementById("shoppingGrid");
    grid.classList.toggle("shopping-grid--expanded", expanded);
    grid.style.setProperty("--shopping-meal-count", list.mealCount);
    ingredients.innerHTML = renderShoppingIngredientGrid(list, expanded);
    document.getElementById("shoppingEmpty").classList.toggle("hidden", list.ingredients.length > 0);
    document.getElementById("shoppingWarnings").classList.toggle("hidden", list.warnings.length === 0);
    document.getElementById("shoppingWarningsTitle").textContent = `Kontrollera underlaget (${list.warnings.length})`;
    document.getElementById("shoppingWarningItems").innerHTML = list.warnings.map(warning => `<li>${escapeRecipeHtml(warning)}</li>`).join("");
}

function formatKitchenDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return "Datum saknas";
    return new Intl.DateTimeFormat("sv-SE", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${value}T12:00:00`));
}

function renderKitchenPacket() {
    if (!isKitchenPacketView) return;
    const status = document.getElementById("kitchenStatus");
    const pages = document.getElementById("kitchenRecipePages");
    const setReady = ready => {
        document.getElementById("printKitchenBtn").disabled = !ready;
        if (isKitchenPrintPreview) window.parent.postMessage({ type: "gtscout-kitchen-print-state", ready }, window.location.origin === "null" ? "*" : window.location.origin);
    };
    if (!shoppingArrangement || window.GTScoutAuth?.getState().loading) {
        setReady(false);
        status.textContent = window.GTScoutAuth?.getState().loading ? "Kontrollerar inloggning..." : "Arrangemanget hämtas eller är inte tillgängligt.";
        pages.replaceChildren();
        return;
    }
    const syncState = window.GTScoutCookbook.getSyncState();
    if (syncState.loading) {
        setReady(false);
        status.textContent = "Hämtar recept...";
        pages.replaceChildren();
        return;
    }
    const meals = (shoppingArrangement.agenda || []).filter(entry => entry.kind === "meal")
        .sort((left, right) => String(left.date || "").localeCompare(String(right.date || "")) || String(left.time || "").localeCompare(String(right.time || "")));
    const allergyData = getShoppingAllergyData(shoppingArrangement);
    if (allergyData.loading) {
        setReady(false);
        status.textContent = "Hämtar allergiuppgifter...";
        pages.replaceChildren();
        return;
    }
    status.textContent = `${shoppingArrangement.title} · ${meals.length} måltider`;
    const cards = meals.map((meal, index) => {
        const effective = window.GTScoutParticipants.resolve(shoppingArrangement, meal.date, meal);
        const servingCount = effective.totals.hasCounts ? effective.totals.total : null;
        const recipeIds = Array.isArray(meal.recipe_ids)
            ? [...new Set(meal.recipe_ids.map(String))]
            : meal.source_type === "recipe" && meal.source_id ? [String(meal.source_id)] : [];
        const recipeCards = recipeIds.length ? recipeIds.map(recipeId => {
            const recipe = recipes.find(item => String(item.id) === recipeId);
            if (!recipe) return `<p class="kitchen-warning">Receptet ${escapeRecipeHtml(recipeId)} finns inte i kokboken.</p>`;
            const servings = servingCount ?? (Number(recipe.portioner) || 4);
            const preliminary = effective.totals.hasCounts && !effective.totals.complete;
            const ingredients = getIngredientRows(recipe).map(row => {
                const amount = scaleIngredientAmount(row, recipe, servings);
                return `<li>${escapeRecipeHtml(amount || "Mängd ej angiven")} ${escapeRecipeHtml(row.namn)}</li>`;
            }).join("");
            return `<article class="kitchen-recipe-card"><div class="kitchen-recipe-heading"><h3>${escapeRecipeHtml(recipe.namn)}</h3><strong>${servings} portioner${preliminary ? " · preliminärt antal" : ""}</strong></div>${preliminary ? `<p class="kitchen-warning">Portionsantalet är preliminärt.</p>` : ""}${recipe.beskrivning ? `<p>${escapeRecipeHtml(recipe.beskrivning)}</p>` : ""}<div class="kitchen-recipe-content"><section><h4>Ingredienser</h4>${ingredients ? `<ul>${ingredients}</ul>` : `<p>Ingredienser saknas.</p>`}</section><section><h4>Gör så här</h4><p class="kitchen-instructions">${escapeRecipeHtml(recipe.instruktioner || "Instruktioner saknas.").replace(/\n/g, "<br>")}</p></section></div></article>`;
        }).join("") : `<p class="kitchen-warning">Inget recept är kopplat till den här måltiden.</p>`;
        const allergyState = allergyData.states[index];
        const allergyNotice = allergyState?.available && allergyState.attendees.length
            ? `<aside class="kitchen-allergy-warning"><strong>MATALLERGI – kontrollera innehåll och risk för spår innan servering</strong><ul>${renderMealAllergyPeople(allergyState.attendees)}</ul></aside>`
            : "";
        return `<section class="kitchen-meal-page"><header><p>${escapeRecipeHtml(formatKitchenDate(meal.date))}${meal.time ? ` · ${escapeRecipeHtml(meal.time)}` : ""}</p><h2>${escapeRecipeHtml(meal.meal_type || meal.title || "Måltid")}</h2></header>${allergyNotice}${recipeCards}</section>`;
    });
    if (allergyData.unavailableMessage) {
        cards.unshift(`<p class="kitchen-warning kitchen-allergy-warning"><strong>Allergiuppgifter kunde inte kontrolleras.</strong> ${escapeRecipeHtml(allergyData.unavailableMessage)}</p>`);
    }
    if (syncState.error) cards.unshift(`<p class="kitchen-warning">Recept kunde inte hämtas från databasen. Tillgängliga lokala recept visas.</p>`);
    pages.innerHTML = cards.length ? cards.join("") : `<p>Inga måltider är planerade.</p>`;
    setReady(true);
}

function renderIngredientEditor(rows) {
    const editor = document.getElementById("recipeIngredientsEditor");
    editor.replaceChildren(...rows.map((row, index) => {
        const element = document.createElement("div");
        element.className = "recipe-ingredient-row";
        element.innerHTML = `<input class="recipe-ingredient-name" data-ingredient-name type="text" placeholder="Ingrediens" value="${escapeRecipeHtml(row.namn)}" required><div class="recipe-ingredient-amounts">${RECIPE_SCALE_OPTIONS.map(servings => `<label><span>${servings}</span><input data-ingredient-amount="${servings}" type="text" placeholder="-" value="${escapeRecipeHtml(row.mangder?.[String(servings)] || "")}"></label>`).join("")}</div><div class="recipe-ingredient-actions"><button class="recipe-move-ingredient" data-move-ingredient="up" type="button" aria-label="Flytta ${escapeRecipeHtml(row.namn)} upp"${index === 0 ? " disabled" : ""}>&uarr;</button><button class="recipe-move-ingredient" data-move-ingredient="down" type="button" aria-label="Flytta ${escapeRecipeHtml(row.namn)} ner"${index === rows.length - 1 ? " disabled" : ""}>&darr;</button><button class="recipe-remove-ingredient" data-remove-ingredient type="button" aria-label="Ta bort ingrediens">&times;</button></div>`;
        return element;
    }));
}

function readIngredientRows() {
    return [...document.querySelectorAll("[data-ingredient-name]")].map(nameInput => {
        const row = nameInput.closest(".recipe-ingredient-row");
        const mangder = {};
        row.querySelectorAll("[data-ingredient-amount]").forEach(input => { if (input.value.trim()) mangder[input.dataset.ingredientAmount] = input.value.trim(); });
        return { namn: nameInput.value.trim(), mangder };
    }).filter(row => row.namn);
}

function getRecipeTargetServings(recipe) {
    const selected = recipeServingSelections.get(recipe.id);
    return Number.isSafeInteger(selected) && selected >= 0 ? selected : (Number(recipe.portioner) >= 1 ? Number(recipe.portioner) : 4);
}

function openSharedRecipeFromUrl() {
    if (!sharedRecipeIdFromUrl) return;
    const card = [...recipeGrid.querySelectorAll(".recipe-card")]
        .find(element => [...element.querySelectorAll("[data-share-recipe]")]
            .some(button => button.dataset.shareRecipe === sharedRecipeIdFromUrl));
    if (!card) return;
    const group = card.closest(".recipe-meal-group");
    if (group) {
        collapsedRecipeMealTypes.delete(group.dataset.mealType);
        group.open = true;
    }
    const details = card.querySelector("details");
    if (details && !details.open) {
        details.setAttribute("open", "");
        card.scrollIntoView({ block: "center" });
    }
}

async function shareRecipe(recipe) {
    const shareUrl = new URL("kokbok.html", window.location.href);
    shareUrl.searchParams.set("recipe", recipe.id);
    recipeShareUrl.value = shareUrl.href;
    recipeShareStatus.textContent = "";
    recipeShareModal.classList.remove("hidden");
    recipeShareUrl.select();
    try {
        await navigator.clipboard.writeText(shareUrl.href);
        recipeShareStatus.textContent = "Länken har kopierats. Du kan också kopiera den manuellt.";
    } catch {
        recipeShareStatus.textContent = "Markera länken och kopiera den manuellt.";
    }
}

function renderRecipes() {
    if (isShoppingListView) {
        if (isKitchenPacketView) renderKitchenPacket();
        else renderShoppingList();
        return;
    }
    const visible = visibleRecipes();
    recipeEmpty.classList.toggle("hidden", visible.length > 0);
    const groups = new Map();
    visible.forEach(recipe => {
        const mealType = getRecipeMealType(recipe);
        if (!groups.has(mealType)) groups.set(mealType, []);
        groups.get(mealType).push(recipe);
    });
    recipeGrid.replaceChildren(...[...groups].sort(([left], [right]) => compareRecipeMealTypes(left, right)).map(([mealType, groupRecipes]) => {
        const group = document.createElement("details");
        group.className = "recipe-meal-group";
        group.dataset.mealType = mealType;
        group.open = !collapsedRecipeMealTypes.has(mealType);
        group.innerHTML = `<summary class="recipe-meal-summary"><strong>${escapeRecipeHtml(mealType)}</strong><span>${groupRecipes.length} st.</span></summary><div class="recipe-meal-cards"></div>`;
        group.querySelector(".recipe-meal-cards").replaceChildren(...groupRecipes
            .sort((left, right) => left.namn.localeCompare(right.namn, "sv"))
            .map(createRecipeCard));
        group.addEventListener("toggle", () => {
            if (group.open) collapsedRecipeMealTypes.delete(mealType);
            else collapsedRecipeMealTypes.add(mealType);
            updateCollapseAllRecipeButtons();
        });
        return group;
    }));
    openSharedRecipeFromUrl();
    updateCollapseAllRecipeButtons();
}

function createRecipeCard(recipe) {
        const card = document.createElement("article");
        card.className = "recipe-card";
        if (recipe.local_only) card.classList.add("recipe-card--local");
        const targetServings = getRecipeTargetServings(recipe);
        const scaledIngredients = getIngredientRows(recipe).map(row => `${scaleIngredientAmount(row, recipe, targetServings)} ${row.namn}`.trim());
        const localBadge = recipe.local_only
            ? `<span class="recipe-local-badge" title="Endast på den här enheten – delas inte med kåren">Lokalt utkast</span>`
            : "";
                card.innerHTML = `<div class="recipe-card-top"><span class="recipe-category">${escapeRecipeHtml(recipe.kategori)}</span><span class="recipe-difficulty recipe-difficulty--${recipe.svarighet.toLocaleLowerCase("sv-SE")}">${escapeRecipeHtml(recipe.svarighet)}</span>${localBadge}</div><h2>${escapeRecipeHtml(recipe.namn)}</h2><p class="recipe-description">${escapeRecipeHtml(recipe.beskrivning || "Ett recept för scoutköket.")}</p><dl class="recipe-meta"></dl><label class="recipe-serving-control"><span>Visa recept för</span><input data-recipe-servings="${recipe.id}" aria-label="Visa ${escapeRecipeHtml(recipe.namn)} för antal personer" type="number" min="4" step="1" value="${targetServings}"></label><details><summary>Visa recept</summary><div class="recipe-details"><h3>Ingredienser</h3><ul>${scaledIngredients.map(item => `<li>${escapeRecipeHtml(item)}</li>`).join("")}</ul><h3>Gör så här</h3><p>${escapeRecipeHtml(recipe.instruktioner).replace(/\n/g, "<br>")}</p></div></details><div class="recipe-card-actions"><button class="btn-secondary recipe-share-icon-btn" type="button" data-share-recipe="${recipe.id}" aria-label="Dela recept" title="Dela recept"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M18,16.08C17.24,16.08 16.54,16.38 16,16.85L8.91,12.74C8.96,12.5 9,12.25 9,12C9,11.75 8.96,11.5 8.91,11.26L15.92,7.17C16.47,7.66 17.2,7.97 18,7.97C19.66,7.97 21,6.63 21,4.97C21,3.31 19.66,1.97 18,1.97C16.34,1.97 15,1.97 15,4.97C15,5.22 15.04,5.47 15.09,5.71L8.08,9.8C7.53,9.31 6.8,9 6,9C4.34,9 3,10.34 3,12C3,13.66 4.34,15 6,15C6.8,15 7.53,14.69 8.08,14.2L15.17,18.31C15.12,18.54 15,18.77 15,19C15,20.66 16.34,22 18,22C19.66,22 21,20.66 21,19C21,17.34 19.66,16.08 18,16.08Z" /></svg></button><button class="btn-secondary" type="button" data-edit-recipe="${recipe.id}">Redigera</button></div>`;
        card.querySelector("[data-recipe-servings]").min = "0";
        if (!window.GTScoutCookbook.canEditRecipe?.(recipe)) card.querySelector("[data-edit-recipe]")?.remove();
        card.addEventListener("click", event => {
            if (event.target.closest("button, input, summary") || event.target.closest(".recipe-card details")) return;
            const details = card.querySelector("details");
            if (details) details.open = !details.open;
        });
        return card;
}

function openRecipeModal(recipe = null) {
    editingRecipeId = recipe?.id || null;
    document.getElementById("recipeModalTitle").textContent = recipe ? "Redigera recept" : "Lägg till recept";
    const isLocal = Boolean(recipe?.local_only) || !window.GTScoutCookbook.canEdit?.();
    const warning = document.getElementById("recipeCreateWarning");
    warning.textContent = "Endast på den här enheten – receptet delas inte med kåren.";
    warning.classList.toggle("hidden", !isLocal);
    document.getElementById("recipeName").value = recipe?.namn || "";
    document.getElementById("recipeCategory").value = recipe?.kategori || "";
    document.getElementById("recipeTime").value = recipe?.tid || "";
    document.getElementById("recipeDifficulty").value = recipe?.svarighet || "Enkel";
    document.getElementById("recipeDescription").value = recipe?.beskrivning || "";
    renderIngredientEditor(recipe ? getIngredientRows(recipe) : [{ namn: "", mangder: { "4": "" } }]);
    document.getElementById("recipeInstructions").value = recipe?.instruktioner || "";
    document.getElementById("deleteRecipeBtn").classList.toggle("hidden", !recipe);
    recipeFormStatus.textContent = "";
    recipeModal.classList.remove("hidden");
    document.getElementById("recipeName").focus();
}

function closeRecipeModal() { recipeModal.classList.add("hidden"); editingRecipeId = null; }

async function saveRecipe(event) {
    event.preventDefault();
    const submitButton = recipeForm.querySelector('[type="submit"]');
    if (submitButton.disabled) return;
    const ingredienser_skalningar = readIngredientRows();
    const ingredienser = ingredienser_skalningar.map(row => `${row.mangder?.["4"] || ""} ${row.namn}`.trim());
    const recipe = { id: editingRecipeId || crypto.randomUUID(), namn: document.getElementById("recipeName").value.trim(), kategori: document.getElementById("recipeCategory").value.trim() || "Övrigt", portioner: 4, tid: document.getElementById("recipeTime").value.trim(), svarighet: document.getElementById("recipeDifficulty").value, beskrivning: document.getElementById("recipeDescription").value.trim(), ingredienser, ingredienser_skalningar, instruktioner: document.getElementById("recipeInstructions").value.trim() };
    if (!ingredienser_skalningar.length || !recipe.instruktioner) { recipeFormStatus.textContent = "Lägg till minst en ingrediens och fyll i instruktioner."; return; }
    submitButton.disabled = true;
    recipeFormStatus.textContent = "Sparar recept…";
    try {
        const result = await window.GTScoutCookbook.save(recipe);
        recipes = window.GTScoutCookbook.getAll();
        populateRecipeFilters(); renderRecipes(); closeRecipeModal();
        setRecipeStatus(result.localOnly ? "Sparat lokalt i den här webbläsaren." : "Receptet sparades i databasen.");
    } catch (error) { recipeFormStatus.textContent = error.message || "Receptet kunde inte sparas."; }
    finally { submitButton.disabled = false; }
}

async function deleteRecipe() {
    const recipe = recipes.find(item => item.id === editingRecipeId);
    if (!recipe || !window.confirm(`Ta bort receptet "${recipe.namn}"?`)) return;
    try { await window.GTScoutCookbook.remove(recipe.id); recipes = window.GTScoutCookbook.getAll(); populateRecipeFilters(); renderRecipes(); closeRecipeModal(); setRecipeStatus("Receptet togs bort."); } catch (error) { recipeFormStatus.textContent = error.message || "Receptet kunde inte tas bort."; }
}

document.getElementById("addRecipeBtn").addEventListener("click", () => window.GTScoutCookbook.canCreate() ? openRecipeModal() : setRecipeStatus("Recept kan inte skapas just nu.", true));
document.getElementById("closeRecipeModal").addEventListener("click", closeRecipeModal);
document.getElementById("cancelRecipeBtn").addEventListener("click", closeRecipeModal);
document.getElementById("deleteRecipeBtn").addEventListener("click", deleteRecipe);
document.getElementById("closeRecipeShareModal").addEventListener("click", () => recipeShareModal.classList.add("hidden"));
document.getElementById("cancelRecipeShareBtn").addEventListener("click", () => recipeShareModal.classList.add("hidden"));
recipeShareModal.addEventListener("click", event => { if (event.target === recipeShareModal) recipeShareModal.classList.add("hidden"); });
document.getElementById("copyRecipeShareBtn").addEventListener("click", async () => {
    recipeShareUrl.select();
    try { await navigator.clipboard.writeText(recipeShareUrl.value); recipeShareStatus.textContent = "Länken har kopierats."; } catch { recipeShareStatus.textContent = "Markera länken och kopiera den manuellt."; }
});
document.getElementById("addIngredientBtn").addEventListener("click", () => {
    const rows = readIngredientRows();
    rows.push({ namn: "", mangder: { "4": "" } });
    renderIngredientEditor(rows);
    document.querySelector("[data-ingredient-name]:last-of-type")?.focus();
});
document.getElementById("recipeIngredientsEditor").addEventListener("click", event => {
    const rows = readIngredientRows();
    const row = event.target.closest(".recipe-ingredient-row");
    const moveButton = event.target.closest("[data-move-ingredient]");
    if (moveButton && row) {
        const index = [...row.parentElement.children].indexOf(row);
        const nextIndex = moveButton.dataset.moveIngredient === "up" ? index - 1 : index + 1;
        if (nextIndex >= 0 && nextIndex < rows.length) [rows[index], rows[nextIndex]] = [rows[nextIndex], rows[index]];
        renderIngredientEditor(rows);
        return;
    }
    if (!event.target.closest("[data-remove-ingredient]") || !row) return;
    const index = [...row.parentElement.children].indexOf(row);
    rows.splice(index, 1);
    renderIngredientEditor(rows.length ? rows : [{ namn: "", mangder: { "4": "" } }]);
});
recipeForm.addEventListener("submit", saveRecipe);
[recipeSearch, recipeCategoryFilter, recipeDifficultyFilter].forEach(element => element.addEventListener("input", renderRecipes));
recipeGrid.addEventListener("change", event => {
    const select = event.target.closest("[data-recipe-servings]");
    if (!select) return;
    const card = select.closest(".recipe-card");
    const wasDetailsOpen = Boolean(card?.querySelector("details")?.open);
    if (select.value !== "" && !select.reportValidity()) return;
    if (select.value === "") recipeServingSelections.delete(select.dataset.recipeServings);
    else recipeServingSelections.set(select.dataset.recipeServings, Number(select.value));
    renderRecipes();
    if (wasDetailsOpen) {
        const updatedSelect = [...recipeGrid.querySelectorAll("[data-recipe-servings]")]
            .find(element => element.dataset.recipeServings === select.dataset.recipeServings);
        updatedSelect?.closest(".recipe-card")?.querySelector("details")?.setAttribute("open", "");
    }
});
recipeGrid.addEventListener("click", event => {
    const shareButton = event.target.closest("[data-share-recipe]");
    if (shareButton) {
        const recipe = recipes.find(item => item.id === shareButton.dataset.shareRecipe);
        if (recipe) shareRecipe(recipe);
        return;
    }
    const button = event.target.closest("[data-edit-recipe]");
    if (!button) return;
    const recipe = recipes.find(item => item.id === button.dataset.editRecipe);
    if (recipe && window.GTScoutCookbook.canEditRecipe(recipe)) openRecipeModal(recipe);
});
collapseAllRecipeButtons.forEach(button => button.addEventListener("click", toggleAllRecipeGroups));
document.getElementById("printShoppingBtn").addEventListener("click", () => window.print());
document.getElementById("printKitchenBtn").addEventListener("click", () => {
    if (shoppingArrangement) window.GTScoutArrangementPrint.openDocument(shoppingArrangement, "kitchen");
});
document.getElementById("shoppingBreakdown").addEventListener("change", renderShoppingList);
document.getElementById("shoppingServings").addEventListener("change", event => {
    if (!event.target.reportValidity()) return;
    shoppingServings = event.target.value ? Number(event.target.value) : null;
    useUniformShoppingCount = shoppingServings !== null;
    checkedShoppingItems.clear();
    recipeUrlParams.delete("preliminary");
    renderShoppingList();
});
document.getElementById("resetShoppingServings").addEventListener("click", () => {
    useUniformShoppingCount = false;
    shoppingServings = Number(recipeUrlParams.get("servings")) || null;
    checkedShoppingItems.clear();
    renderShoppingList();
});
document.getElementById("shoppingIngredients").addEventListener("change", event => {
    if (!event.target.matches("[data-shopping-key]")) return;
    const key = JSON.parse(event.target.dataset.shoppingKey);
    if (event.target.checked) checkedShoppingItems.add(key);
    else checkedShoppingItems.delete(key);
});
if (isKitchenPrintPreview) {
    window.addEventListener("message", event => {
        if (event.source !== window.parent || event.origin !== window.location.origin || event.data?.type !== "gtscout-kitchen-print-arrangement") return;
        if (event.data.arrangement?.id !== shoppingArrangementId) return;
        shoppingArrangement = event.data.arrangement;
        renderKitchenPacket();
    });
} else if (isShoppingListView) {
    const script = document.createElement("script");
    script.src = "js/arrangemang-sync.js?v=agenda-participants-1";
    script.onload = () => {
        window.GTScoutArrangements.init({ onChange(items) {
            shoppingArrangements = items;
            shoppingArrangement = items.find(item => item.id === shoppingArrangementId) || null;
            window.GTScoutArrangementAttendance?.setArrangements(items);
            if (isKitchenPacketView) renderKitchenPacket();
            else renderShoppingList();
        } });
        const attendanceScript = document.createElement("script");
        attendanceScript.src = "js/arrangemang-attendance-sync.js?v=attendance-official-1";
        attendanceScript.onload = () => {
            window.GTScoutArrangementAttendanceLoadError = false;
            window.GTScoutArrangementAttendance.init({
                onChange() {
                    if (isKitchenPacketView) renderKitchenPacket();
                    else renderShoppingList();
                }
            });
            window.GTScoutArrangementAttendance.setArrangements(shoppingArrangements);
        };
        attendanceScript.onerror = () => {
            window.GTScoutArrangementAttendanceLoadError = true;
            if (isKitchenPacketView) renderKitchenPacket();
            else renderShoppingList();
        };
        document.body.append(attendanceScript);
    };
    script.onerror = () => { document.getElementById(isKitchenPacketView ? "kitchenStatus" : "shoppingStatus").textContent = "Kunde inte hämta arrangemanget."; };
    document.body.append(script);
}
window.GTScoutCookbook.init({ onChange(nextRecipes) { recipes = nextRecipes; populateRecipeFilters(); renderRecipes(); updateRecipeSyncStatus(); } });
window.GTScoutAuth?.onChange(updateRecipeSyncStatus);
