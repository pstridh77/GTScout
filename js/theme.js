(function () {
    const STORAGE_KEY = "gtscout-theme";
    const THEMES = [
        { id: "classic", label: "Klassisk" },
        { id: "scouterna-2026", label: "Scouterna 2026" }
    ];

    function readTheme() {
        try {
            const saved = localStorage.getItem(STORAGE_KEY);
            return THEMES.some(theme => theme.id === saved) ? saved : THEMES[0].id;
        } catch (error) {
            return THEMES[0].id;
        }
    }

    function applyTheme(id) {
        document.documentElement.dataset.theme = id;
    }

    applyTheme(readTheme());

    function renderPicker() {
        const bar = document.querySelector(".utility-bar");
        if (!bar || bar.querySelector(".theme-picker")) return;
        const label = document.createElement("label");
        label.className = "theme-picker";
        label.textContent = "Stil ";
        const select = document.createElement("select");
        select.setAttribute("aria-label", "Välj stil");
        THEMES.forEach(theme => select.add(new Option(theme.label, theme.id)));
        select.value = readTheme();
        select.addEventListener("change", () => {
            applyTheme(select.value);
            try {
                localStorage.setItem(STORAGE_KEY, select.value);
            } catch (error) {
                console.error("Kunde inte spara valt tema", error);
            }
        });
        label.append(select);
        bar.insertBefore(label, bar.firstChild);
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", renderPicker);
    } else {
        renderPicker();
    }

    window.GTScoutTheme = { THEMES, applyTheme, readTheme };
})();
