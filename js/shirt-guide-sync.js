/**
 * Hanterar kårens skjortguide i Supabase.
 */
(function () {
    const BUCKET = "kar-shirt-guides";
    const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
    const MAX_IMAGE_DIMENSION = 6000;
    const IMAGE_EXTENSIONS = {
        "image/png": "png",
        "image/jpeg": "jpg",
        "image/webp": "webp"
    };
    const DEFAULT_DESCRIPTION = "Bilden visar kårens rekommendation för var märken placeras på scoutskjortan.";
    const SCOUTERNA_GUIDE_URL = "https://www.scouterna.se/scout-ledare-kar/jag-ar-scout/marken-scoutskjorta/";
    const TARGET_GROUP_ORDER = ["Familjescouter", "Spårare", "Upptäckare", "Äventyrare", "Utmanare", "Rover"];

    let guide = null;
    let loadedForKarId = null;
    let loadError = null;
    let loadRevision = 0;
    let initialized = false;
    let onChange = null;
    let getBadgeExamples = null;
    let getBadgeTargetGroups = null;
    let previewUrl = null;
    let displayedKarId = null;

    const auth = () => window.GTScoutAuth;
    const client = () => auth()?.getClient() || null;
    const karId = () => auth()?.getState().karId || null;
    const userId = () => auth()?.getUser()?.id || null;
    const canRead = () => Boolean(client() && auth()?.isSignedIn() && karId());
    const canManage = () => Boolean(canRead() && auth()?.isAdmin());

    function updateButtons() {
        document.getElementById("manageShirtGuideBtn")?.classList.toggle("hidden", !canManage());
        const dialog = document.getElementById("shirtGuideDialog");
        if (dialog?.open && displayedKarId !== (canRead() ? karId() : null)) {
            dialog.close();
            document.getElementById("manageShirtGuideDialog")?.close();
        }
        if (!canManage()) document.getElementById("manageShirtGuideDialog")?.close();
    }

    function notify() {
        updateButtons();
        onChange?.();
    }

    function currentContext(kar, user) {
        return canManage() && karId() === kar && userId() === user;
    }

    async function reload() {
        const currentKarId = karId();
        const revision = ++loadRevision;
        if (!canRead()) {
            guide = null;
            loadedForKarId = null;
            loadError = null;
            notify();
            return;
        }
        if (loadedForKarId !== currentKarId) {
            guide = null;
            loadedForKarId = null;
            loadError = null;
            notify();
        }

        try {
            const { data, error } = await client()
                .from("kar_shirt_guides")
                .select("image_path, description, updated_at")
                .eq("kar_id", currentKarId);
            if (error) throw error;
            if (revision !== loadRevision || !canRead() || karId() !== currentKarId) return;

            const row = Array.isArray(data) ? data[0] : data;
            if (row && (!String(row.image_path || "").startsWith(`${currentKarId}/`)
                || typeof row.image_path !== "string")) {
                throw new Error("Databasen returnerade en ogiltig sökväg till skjortbilden.");
            }
            guide = row ? { imagePath: row.image_path, description: row.description ?? DEFAULT_DESCRIPTION, updatedAt: row.updated_at || "" } : null;
            loadedForKarId = currentKarId;
            loadError = null;
        } catch (error) {
            if (revision !== loadRevision || !canRead() || karId() !== currentKarId) return;
            guide = null;
            loadedForKarId = currentKarId;
            loadError = error.message || "Okänt fel.";
            console.error("Kunde inte hämta kårens skjortbild", error);
        } finally {
            if (revision === loadRevision) notify();
        }
    }

    async function ensureLoaded() {
        if (!canRead()) throw new Error("Logga in i kåren för att visa dess skjortbild.");
        const currentKarId = karId();
        if (loadedForKarId === currentKarId) {
            if (loadError) throw new Error(`Kårens skjortbild kunde inte hämtas: ${loadError}`);
            return;
        }
        await reload();
        if (loadError) throw new Error(`Kårens skjortbild kunde inte hämtas: ${loadError}`);
    }

    async function signedImageUrl(imagePath) {
        const { data, error } = await client().storage.from(BUCKET).createSignedUrl(imagePath, 3600);
        if (error) throw new Error(error.message || "En tillfällig bildlänk kunde inte skapas.");
        if (!data?.signedUrl) throw new Error("En tillfällig bildlänk kunde inte skapas.");
        return data.signedUrl;
    }

    async function readImageDimensions(file) {
        if (typeof window.createImageBitmap === "function") {
            let bitmap;
            try {
                bitmap = await window.createImageBitmap(file);
                return { width: bitmap.width, height: bitmap.height };
            } catch {
                throw new Error("Bildfilen kunde inte läsas.");
            } finally {
                bitmap?.close();
            }
        }

        return new Promise((resolve, reject) => {
            const image = new Image();
            const url = URL.createObjectURL(file);
            image.onload = () => {
                URL.revokeObjectURL(url);
                resolve({ width: image.naturalWidth, height: image.naturalHeight });
            };
            image.onerror = () => {
                URL.revokeObjectURL(url);
                reject(new Error("Bildfilen kunde inte läsas."));
            };
            image.src = url;
        });
    }

    async function validateImage(file) {
        if (!file || !IMAGE_EXTENSIONS[file.type]) {
            throw new Error("Välj en PNG-, JPG- eller WebP-bild.");
        }
        if (file.size > MAX_IMAGE_BYTES) throw new Error("Skjortbilden får vara högst 5 MB.");
        const dimensions = await readImageDimensions(file);
        if (!dimensions.width || !dimensions.height
            || dimensions.width > MAX_IMAGE_DIMENSION || dimensions.height > MAX_IMAGE_DIMENSION) {
            throw new Error("Bildens bredd och höjd får vara högst 6000 pixlar.");
        }
    }

    async function removeStoredImage(imagePath, kar, user) {
        await window.GTScoutSyncRetry.withRetry(async () => {
            if (!currentContext(kar, user)) throw new Error("Inloggningen eller kåren ändrades. Åtgärden avbröts.");
            const { error } = await client().storage.from(BUCKET).remove([imagePath]);
            if (error) throw error;
        }, () => currentContext(kar, user));
    }

    async function saveGuide(file, description) {
        if (!canManage()) throw new Error("Endast kårens administratör kan hantera skjortbilden.");
        const currentKarId = karId();
        const currentUserId = userId();
        const previousPath = guide?.imagePath || null;
        if (!file && !previousPath) throw new Error("Välj en bild innan du sparar.");
        if (file) await validateImage(file);
        if (!currentContext(currentKarId, currentUserId)) throw new Error("Inloggningen eller kåren ändrades. Åtgärden avbröts.");
        const path = file ? `${currentKarId}/${crypto.randomUUID()}.${IMAGE_EXTENSIONS[file.type]}` : previousPath;
        const storage = client().storage.from(BUCKET);

        if (file) {
            try {
                await window.GTScoutSyncRetry.withRetry(async () => {
                    if (!currentContext(currentKarId, currentUserId)) throw new Error("Inloggningen eller kåren ändrades. Åtgärden avbröts.");
                    const { error } = await storage.upload(path, file, {
                        cacheControl: "3600",
                        contentType: file.type,
                        upsert: true
                    });
                    if (error) throw error;
                }, () => currentContext(currentKarId, currentUserId));
            } catch (error) {
                console.error("Kunde inte ladda upp kårens skjortbild", error);
                throw new Error(`Skjortbilden kunde inte laddas upp: ${error.message || "Okänt fel."}`);
            }
        }

        try {
            await window.GTScoutSyncRetry.withRetry(async () => {
                if (!currentContext(currentKarId, currentUserId)) throw new Error("Inloggningen eller kåren ändrades. Åtgärden avbröts.");
                const { error } = await client()
                    .from("kar_shirt_guides")
                    .upsert({
                        kar_id: currentKarId,
                        image_path: path,
                        description,
                        updated_by: currentUserId
                    }, { onConflict: "kar_id" });
                if (error) throw error;
            }, () => currentContext(currentKarId, currentUserId));
        } catch (error) {
            if (file && currentContext(currentKarId, currentUserId)) {
                try {
                    await removeStoredImage(path, currentKarId, currentUserId);
                } catch (cleanupError) {
                    console.error("Kunde inte rensa en misslyckad skjortbildsuppladdning", cleanupError);
                }
            }
            console.error("Kunde inte spara kårens skjortbild", error);
            throw new Error(`Skjortbilden kunde inte sparas: ${error.message || "Okänt fel."}`);
        }

        if (!currentContext(currentKarId, currentUserId)) throw new Error("Skjortguiden sparades, men inloggningen eller kåren ändrades.");
        ++loadRevision;
        guide = { imagePath: path, description, updatedAt: new Date().toISOString() };
        loadedForKarId = currentKarId;
        loadError = null;
        notify();

        if (previousPath && previousPath !== path) {
            try {
                await removeStoredImage(previousPath, currentKarId, currentUserId);
            } catch (error) {
                console.error("Skjortbilden sparades men föregående bild kunde inte rensas", error);
                throw new Error(`Skjortbilden sparades, men den gamla bildfilen kunde inte tas bort: ${error.message || "Okänt fel."}`);
            }
        }
    }

    async function removeGuide() {
        if (!canManage()) throw new Error("Endast kårens administratör kan hantera skjortbilden.");
        const currentKarId = karId();
        const currentUserId = userId();
        const oldPath = guide?.imagePath;
        if (!oldPath) return;

        await window.GTScoutSyncRetry.withRetry(async () => {
            if (!currentContext(currentKarId, currentUserId)) throw new Error("Inloggningen eller kåren ändrades. Åtgärden avbröts.");
            const { error } = await client().from("kar_shirt_guides")
                .delete()
                .eq("kar_id", currentKarId);
            if (error) throw error;
        }, () => currentContext(currentKarId, currentUserId));

        if (!currentContext(currentKarId, currentUserId)) throw new Error("Skjortguiden togs bort, men inloggningen eller kåren ändrades.");
        ++loadRevision;
        guide = null;
        loadedForKarId = currentKarId;
        loadError = null;
        notify();

        try {
            await removeStoredImage(oldPath, currentKarId, currentUserId);
        } catch (error) {
            console.error("Skjortbilden togs bort från kåren men bildfilen kunde inte rensas", error);
            throw new Error(`Skjortbilden togs bort, men bildfilen kunde inte rensas: ${error.message || "Okänt fel."}`);
        }
    }

    function setManageStatus(message, isError = false) {
        const status = document.getElementById("shirtGuideManageStatus");
        if (!status) return;
        status.textContent = message;
        status.classList.toggle("auth-message--error", isError);
    }

    function setPreview(url) {
        const image = document.getElementById("shirtGuidePreview");
        if (!image) return;
        image.classList.toggle("hidden", !url);
        if (url) image.src = url;
        else image.removeAttribute("src");
    }

    function escapeHtml(value) {
        return String(value ?? "").replace(/[&<>"']/g, char => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        })[char]);
    }

    function normalizeBadgeExamples(badges) {
        return (Array.isArray(badges) ? badges : []).map(badge => {
            const type = String(badge?.Typ || badge?.typ || "Intressemärke").trim();
            const name = String(badge?.namn || "").trim();
            const imageUrl = String(badge?.bild || "").trim();
            const targetGroups = getBadgeTargetGroups?.(badge) || badge?.malgrupp || [];
            if (!type || !name || !imageUrl) return null;
            return {
                type,
                name,
                imageUrl,
                targetGroups: (Array.isArray(targetGroups) ? targetGroups : [targetGroups])
                    .map(group => String(group || "").trim())
                    .filter(Boolean)
            };
        }).filter(Boolean);
    }

    function selectBadgeExamples(badges, targetGroup) {
        const byType = new Map();
        badges.forEach(badge => {
            if (targetGroup && !badge.targetGroups.includes(targetGroup)) return;
            if (!byType.has(badge.type)) byType.set(badge.type, badge);
        });
        return [...byType.values()]
            .sort((left, right) => left.type.localeCompare(right.type, "sv"))
            .slice(0, 4);
    }

    function renderBadgeExamplesMarkup(badgeExamples) {
        return badgeExamples.length ? `
            <section class="badge-examples" aria-labelledby="badge-examples-title">
                <h2 id="badge-examples-title">Exempel på märkestyper</h2>
                <div class="badge-examples-grid">${badgeExamples.map(badge => `
                    <article class="badge-example">
                        <img class="badge-example-image" src="${escapeHtml(badge.imageUrl)}" alt="${escapeHtml(badge.name)}">
                        <div>
                            <p class="badge-example-type">${escapeHtml(badge.type)}</p>
                            <p class="badge-example-name">${escapeHtml(badge.name)}</p>
                        </div>
                    </article>`).join("")}</div>
            </section>` : "";
    }

    function getSelectedBadgeExamples() {
        const targetGroup = document.getElementById("shirtGuideBadgeTargetGroup")?.value || "";
        return selectBadgeExamples(normalizeBadgeExamples(getBadgeExamples?.()), targetGroup);
    }

    function updateBadgeExamplesInGuide() {
        const showExamples = document.getElementById("shirtGuideShowBadgeExamples");
        const examplesContainer = document.getElementById("shirtGuideBadgeExamples");
        if (!showExamples || !examplesContainer) return;
        const examples = getSelectedBadgeExamples();
        const isVisible = showExamples.checked && examples.length > 0;
        examplesContainer.classList.toggle("hidden", !isVisible);
        examplesContainer.innerHTML = isVisible ? renderBadgeExamplesMarkup(examples) : "";
    }

    function setupBadgeExampleControls() {
        const controls = document.getElementById("shirtGuideBadgeControls");
        const showExamples = document.getElementById("shirtGuideShowBadgeExamples");
        const targetGroupSelect = document.getElementById("shirtGuideBadgeTargetGroup");
        if (!controls || !showExamples || !targetGroupSelect) return;

        const badges = normalizeBadgeExamples(getBadgeExamples?.());
        const groups = [...new Set(badges.flatMap(badge => badge.targetGroups))]
            .sort((left, right) => {
                const leftOrder = TARGET_GROUP_ORDER.indexOf(left);
                const rightOrder = TARGET_GROUP_ORDER.indexOf(right);
                if (leftOrder === -1 && rightOrder === -1) return left.localeCompare(right, "sv");
                if (leftOrder === -1) return 1;
                if (rightOrder === -1) return -1;
                return leftOrder - rightOrder;
            });
        const selectedGroup = targetGroupSelect.value || "Spårare";
        targetGroupSelect.innerHTML = `<option value="">Alla målgrupper</option>${groups.map(group => `<option value="${escapeHtml(group)}">${escapeHtml(group)}</option>`).join("")}`;
        targetGroupSelect.value = groups.includes(selectedGroup) ? selectedGroup : "";
        controls.classList.toggle("hidden", badges.length === 0);
        showExamples.disabled = badges.length === 0;
        targetGroupSelect.disabled = badges.length === 0;
        if (badges.length === 0) showExamples.checked = false;
        updateBadgeExamplesInGuide();
    }

    function buildPrintDocument({ title, description, context, imageUrl, imageAlt, badgeExamples }) {
        const examplesMarkup = renderBadgeExamplesMarkup(badgeExamples);
        return `<!DOCTYPE html><html lang="sv"><head><meta charset="UTF-8"><title>${escapeHtml(title)}</title><style>
            @page{size:A4 portrait;margin:12mm}
            *{box-sizing:border-box}
            body{margin:0;color:#003660;font:11pt/1.5 Arial,sans-serif}
            header{display:flex;align-items:center;gap:6mm;margin-bottom:8mm;padding-bottom:4mm;border-bottom:1px solid #cbd5e1}
            header img{width:24mm;height:24mm;flex:none;object-fit:contain}
            header p{margin:0 0 1mm;color:#536477;font-size:8pt}
            h1{margin:0;font-size:22pt;line-height:1.2}
            p{margin:0 0 4mm;white-space:pre-wrap;overflow-wrap:anywhere}
            .context{color:#536477;font-size:9pt}
            .guide-image{display:block;width:100%;max-height:230mm;margin:5mm auto 0;object-fit:contain}
            .badge-examples{margin:2mm 0 0;break-inside:avoid}
            .badge-examples h2{margin:0 0 2mm;font-size:11pt}
            .badge-examples-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:2mm}
            .badge-example{display:grid;grid-template-columns:12mm minmax(0,1fr);align-items:center;gap:1mm;min-height:15mm;padding:1mm;border:.3mm solid #cbd5e1;break-inside:avoid}
            .badge-example-image{width:11mm;height:11mm;object-fit:contain}
            .badge-example-type{margin:0;font-size:6.5pt;font-weight:bold;line-height:1.2}
            .badge-example-name{margin:1mm 0 0;font-size:7pt;font-weight:bold;line-height:1.2}
            .sheet--with-badge-examples .guide-image{max-height:140mm;margin-top:2mm}
            .source{margin-top:2mm;font-size:9pt}
            @media screen{body{padding:4mm}.sheet{width:186mm;margin:auto;zoom:var(--preview-scale,1);background:#fff;box-shadow:0 3px 14px rgba(0,0,0,.18);padding:10mm}}
            @media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
        </style></head><body><main class="sheet${badgeExamples.length ? " sheet--with-badge-examples" : ""}">
            <header><img src="images/icons/GTorp_250px.png" alt="Gullbrandstorps Scoutkår"><div><p>Gullbrandstorps Scoutkår</p><h1>${escapeHtml(title)}</h1></div></header>
            ${context ? `<p class="context">${escapeHtml(context)}</p>` : ""}
            ${description ? `<p>${escapeHtml(description)}</p>` : ""}
            <img class="guide-image" src="${escapeHtml(imageUrl)}" alt="${escapeHtml(imageAlt)}">
            ${examplesMarkup}
            <p class="source"><strong>Mer info:</strong> <a href="${SCOUTERNA_GUIDE_URL}">Scouternas placeringsguide</a></p>
            <p class="context" data-image-status role="status" aria-live="polite"></p>
        </main></body></html>`;
    }

    function openPrintPreview() {
        const image = document.getElementById("shirtGuideDialogImage");
        if (!image || image.hidden || !image.src || !image.complete || image.naturalWidth <= 0) return;

        document.getElementById("shirtGuidePrintPreview")?.remove();
        const previousFocus = document.getElementById("printShirtGuideBtn");
        const preview = document.createElement("dialog");
        preview.id = "shirtGuidePrintPreview";
        preview.className = "arrangement-print-preview shirt-guide-print-preview";
        preview.setAttribute("role", "dialog");
        preview.setAttribute("aria-modal", "true");
        preview.setAttribute("aria-label", "Förhandsvisning av märkesplaceringens utskrift");
        const badgeExamples = getSelectedBadgeExamples();
        const showExamplesByDefault = Boolean(document.getElementById("shirtGuideShowBadgeExamples")?.checked);
        preview.innerHTML = `<div class="arrangement-print-preview-toolbar"><div class="arrangement-print-preview-toolbar-heading"><strong>Märkesplacering · A4</strong>${badgeExamples.length ? `<label class="shirt-guide-print-examples-toggle"><input type="checkbox" data-include-badge-examples${showExamplesByDefault ? " checked" : ""}> Ta med exemplen i utskriften</label>` : ""}<div class="arrangement-print-preview-toolbar-actions"><button class="btn-secondary" type="button" data-close-print-preview>Stäng</button><button class="btn-primary" type="button" data-print-preview disabled>Skriv ut</button></div></div></div>`;

        const frame = document.createElement("iframe");
        frame.title = "Förhandsvisning av märkesplaceringens utskrift";
        frame.tabIndex = -1;
        const printButton = preview.querySelector("[data-print-preview]");
        const scalePreview = () => {
            const root = frame.contentDocument?.documentElement;
            if (!root) return;
            const pageWidth = 186 * 96 / 25.4;
            const padding = 8 * 96 / 25.4;
            root.style.setProperty("--preview-scale", String(Math.min(1, Math.max(0.1, (root.clientWidth - padding) / pageWidth))));
        };
        const resizeObserver = new ResizeObserver(scalePreview);
        const examplesToggle = preview.querySelector("[data-include-badge-examples]");
        const printDocument = () => {
            printButton.disabled = true;
            frame.srcdoc = buildPrintDocument({
                title: document.getElementById("shirtGuideDialogTitle").textContent,
                description: document.getElementById("shirtGuideDialogDescription").textContent.trim(),
                context: document.getElementById("shirtGuideDialogContext").textContent.trim(),
                imageUrl: image.src,
                imageAlt: image.alt,
                badgeExamples: examplesToggle?.checked ? badgeExamples : []
            });
        };
        const handleKey = event => {
            if (event.key === "Escape") {
                event.preventDefault();
                close();
            } else if (event.key === "Tab") {
                const buttons = [...preview.querySelectorAll("button:not(:disabled)")];
                const first = buttons[0];
                const last = buttons[buttons.length - 1];
                if (event.currentTarget === frame.contentDocument) {
                    event.preventDefault();
                    (event.shiftKey ? last : first).focus();
                } else if (event.shiftKey && document.activeElement === first) {
                    event.preventDefault();
                    last.focus();
                } else if (!event.shiftKey && document.activeElement === last) {
                    event.preventDefault();
                    first.focus();
                }
            }
        };
        const close = () => {
            if (preview.open) preview.close();
            preview.remove();
            resizeObserver.disconnect();
            document.body.classList.remove("shirt-guide-print-preview-open");
            document.removeEventListener("keydown", handleKey);
            previousFocus?.focus();
        };

        frame.addEventListener("load", () => {
            scalePreview();
            const printImage = frame.contentDocument.querySelector(".guide-image");
            const imageStatus = frame.contentDocument.querySelector("[data-image-status]");
            const images = [printImage, ...frame.contentDocument.querySelectorAll(".badge-example-image")];
            const updateImageStatus = () => {
                const loaded = images.every(printImage => printImage.complete && printImage.naturalWidth > 0);
                const failed = images.some(printImage => printImage.complete && printImage.naturalWidth <= 0);
                printButton.disabled = !loaded;
                imageStatus.textContent = loaded
                    ? ""
                    : failed
                        ? "En eller flera bilder kunde inte laddas. Stäng förhandsvisningen och försök igen."
                        : "Hämtar bilder...";
            };
            images.forEach(printImage => {
                printImage.addEventListener("load", updateImageStatus);
                printImage.addEventListener("error", updateImageStatus);
            });
            updateImageStatus();
            frame.contentDocument.addEventListener("keydown", handleKey);
        });
        printDocument();
        preview.append(frame);
        document.body.append(preview);
        preview.showModal();
        resizeObserver.observe(frame);
        document.body.classList.add("shirt-guide-print-preview-open");

        preview.querySelector("[data-close-print-preview]").addEventListener("click", close);
        preview.addEventListener("cancel", event => {
            event.preventDefault();
            close();
        });
        printButton.addEventListener("click", () => {
            frame.contentWindow.focus();
            frame.contentWindow.print();
        });
        examplesToggle?.addEventListener("change", () => {
            const showExamples = document.getElementById("shirtGuideShowBadgeExamples");
            if (showExamples && showExamples.checked !== examplesToggle.checked) {
                showExamples.checked = examplesToggle.checked;
                updateBadgeExamplesInGuide();
            }
            printDocument();
        });
        document.addEventListener("keydown", handleKey);
        preview.querySelector("[data-close-print-preview]").focus();
    }

    function clearPreviewUrl() {
        if (!previewUrl) return;
        URL.revokeObjectURL(previewUrl);
        previewUrl = null;
    }

    async function openManager() {
        if (!canManage()) throw new Error("Endast kårens administratör kan hantera skjortbilden.");
        const currentKarId = karId();
        const currentUserId = userId();
        await ensureLoaded();
        if (!currentContext(currentKarId, currentUserId)) throw new Error("Inloggningen eller kåren ändrades. Åtgärden avbröts.");

        const dialog = document.getElementById("manageShirtGuideDialog");
        const fileInput = document.getElementById("shirtGuideFile");
        const descriptionInput = document.getElementById("shirtGuideDescription");
        const removeButton = document.getElementById("removeShirtGuideBtn");
        fileInput.value = "";
        descriptionInput.value = guide ? guide.description : DEFAULT_DESCRIPTION;
        removeButton.classList.toggle("hidden", !guide?.imagePath);
        setManageStatus("");
        clearPreviewUrl();
        if (guide?.imagePath) setPreview(await signedImageUrl(guide.imagePath));
        else setPreview("");
        if (!currentContext(currentKarId, currentUserId)) throw new Error("Inloggningen eller kåren ändrades. Åtgärden avbröts.");
        if (!dialog.open) dialog.showModal();
        descriptionInput.focus();
    }

    async function openGuide() {
        const currentKarId = canRead() ? karId() : null;
        if (currentKarId) await ensureLoaded();
        if (currentKarId !== (canRead() ? karId() : null)) throw new Error("Inloggningen eller kåren ändrades. Försök igen.");
        const currentGuide = currentKarId ? guide : null;
        const image = document.getElementById("shirtGuideDialogImage");
        const status = document.getElementById("shirtGuideDialogStatus");
        const description = document.getElementById("shirtGuideDialogDescription");
        const context = document.getElementById("shirtGuideDialogContext");
        const title = document.getElementById("shirtGuideDialogTitle");
        const hasKarGuide = Boolean(currentGuide?.imagePath);
        const imageUrl = hasKarGuide ? await signedImageUrl(currentGuide.imagePath) : "images/Scouterna_Standard.png";
        if (currentKarId !== (canRead() ? karId() : null)) throw new Error("Inloggningen eller kåren ändrades. Försök igen.");
        title.textContent = hasKarGuide ? "Märkesplacering enligt kåren" : "Märkesplacering enligt Scouterna";
        if (hasKarGuide) {
            const ownDescription = String(currentGuide.description || "").trim();
            description.textContent = ownDescription && ownDescription !== DEFAULT_DESCRIPTION
                ? ownDescription
                : "";
            if (context) context.textContent = "";
        } else if (currentKarId) {
            description.textContent = "";
            if (context) context.textContent = "Kåren har inte lagt till en egen bild eller beskrivning. Här visas Scouternas standardguide.";
        } else {
            description.textContent = "";
            if (context) context.textContent = "Du ser Scouternas standardguide. Logga in och välj kår för att se eventuell kårinformation.";
        }
        status.textContent = "Hämtar skjortbild...";
        const printButton = document.getElementById("printShirtGuideBtn");
        if (printButton) printButton.disabled = true;
        image.classList.remove("hidden");
        image.alt = hasKarGuide
            ? "Kårens förslag på märkesplacering på scoutskjortan"
            : "Scouternas rekommendation för märkesplacering på scoutskjortan";
        image.onload = () => {
            status.textContent = "";
            if (printButton) printButton.disabled = image.naturalWidth <= 0;
        };
        image.onerror = () => {
            status.textContent = "Skjortbilden kunde inte visas.";
            if (printButton) printButton.disabled = true;
        };
        image.src = imageUrl;
        setupBadgeExampleControls();
        const dialog = document.getElementById("shirtGuideDialog");
        displayedKarId = currentKarId;
        updateButtons();
        if (!dialog.open) dialog.showModal();
    }

    function bindDialogEvents() {
        const manageButton = document.getElementById("manageShirtGuideBtn");
        const viewButton = document.getElementById("showKarShirtGuideBtn");
        const manageDialog = document.getElementById("manageShirtGuideDialog");
        const viewDialog = document.getElementById("shirtGuideDialog");
        const printButton = document.getElementById("printShirtGuideBtn");
        const showBadgeExamples = document.getElementById("shirtGuideShowBadgeExamples");
        const badgeTargetGroup = document.getElementById("shirtGuideBadgeTargetGroup");
        const fileInput = document.getElementById("shirtGuideFile");
        const form = document.getElementById("shirtGuideForm");

        manageButton?.addEventListener("click", async () => {
            try {
                await openManager();
            } catch (error) {
                window.alert(error.message || "Skjortbilden kunde inte öppnas.");
            }
        });
        viewButton?.addEventListener("click", async () => {
            viewButton.disabled = true;
            try {
                await openGuide();
            } catch (error) {
                window.alert(error.message || "Kårens skjortbild kunde inte visas.");
            } finally {
                viewButton.disabled = false;
            }
        });
        printButton?.addEventListener("click", openPrintPreview);
        showBadgeExamples?.addEventListener("change", updateBadgeExamplesInGuide);
        badgeTargetGroup?.addEventListener("change", updateBadgeExamplesInGuide);
        document.getElementById("closeManageShirtGuideDialog")?.addEventListener("click", () => manageDialog.close());
        document.getElementById("closeShirtGuideDialog")?.addEventListener("click", () => viewDialog.close());
        [manageDialog, viewDialog].forEach(dialog => dialog?.addEventListener("click", event => {
            if (event.target === dialog) dialog.close();
        }));

        fileInput?.addEventListener("change", async () => {
            clearPreviewUrl();
            const file = fileInput.files?.[0];
            if (!file) {
                if (!guide?.imagePath) {
                    setPreview("");
                    return;
                }
                try {
                    setPreview(await signedImageUrl(guide.imagePath));
                } catch (error) {
                    setManageStatus(error.message || "Förhandsvisningen kunde inte visas.", true);
                }
                return;
            }
            previewUrl = URL.createObjectURL(file);
            setPreview(previewUrl);
            setManageStatus("");
        });

        form?.addEventListener("submit", async event => {
            event.preventDefault();
            const file = fileInput.files?.[0];
            const saveButton = document.getElementById("saveShirtGuideBtn");
            const description = document.getElementById("shirtGuideDescription").value.trim();
            saveButton.disabled = true;
            setManageStatus("Sparar märkesplacering...");
            try {
                await saveGuide(file, description);
                fileInput.value = "";
                clearPreviewUrl();
                setManageStatus("Märkesplaceringen har sparats.");
                document.getElementById("removeShirtGuideBtn").classList.remove("hidden");
                setPreview(await signedImageUrl(guide.imagePath));
                await openGuide();
                manageDialog.close();
            } catch (error) {
                setManageStatus(error.message || "Skjortbilden kunde inte sparas.", true);
            } finally {
                saveButton.disabled = false;
            }
        });

        document.getElementById("removeShirtGuideBtn")?.addEventListener("click", async event => {
            const button = event.currentTarget;
            button.disabled = true;
            setManageStatus("Tar bort skjortbild...");
            try {
                await removeGuide();
                clearPreviewUrl();
                setPreview("");
                fileInput.value = "";
                button.classList.add("hidden");
                setManageStatus("Skjortbilden har tagits bort.");
                await openGuide();
            } catch (error) {
                setManageStatus(error.message || "Skjortbilden kunde inte tas bort.", true);
            } finally {
                button.disabled = false;
            }
        });
    }

    window.GTScoutShirtGuide = {
        init(config = {}) {
            if (initialized) return;
            initialized = true;
            onChange = typeof config.onChange === "function" ? config.onChange : null;
            getBadgeExamples = typeof config.getBadgeExamples === "function" ? config.getBadgeExamples : null;
            getBadgeTargetGroups = typeof config.getBadgeTargetGroups === "function" ? config.getBadgeTargetGroups : null;
            bindDialogEvents();
            auth()?.onChange(reload);
            reload();
        },
        canManage,
        hasGuide() {
            return Boolean(guide?.imagePath && loadedForKarId === karId());
        },
        getLoadError() {
            return loadError;
        },
        reload,
        openGuide
    };
})();
