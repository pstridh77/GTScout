(function () {
    const STORAGE_KEY = "gtscout-theme";
    const THEMES = [
        { id: "scouterna-2026", label: "Scouterna 2026" },
        { id: "classic", label: "Klassisk" }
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

    function currentTheme() {
        return document.documentElement.dataset.theme || readTheme();
    }

    applyTheme(readTheme());

    function findViewSection(menu) {
        const sections = menu.querySelectorAll(".site-menu-section");
        return Array.from(sections).find(section => section.querySelector("summary")?.textContent.trim() === "Visa");
    }

    function renderPicker() {
        const menu = document.getElementById("planningActionsDropdown") || document.getElementById("siteMenuDropdown");
        if (!menu || menu.querySelector(".theme-menu-group")) return;
        let section = findViewSection(menu);
        if (!section) {
            section = document.createElement("details");
            section.className = "site-menu-section";
            const summary = document.createElement("summary");
            summary.className = "planning-menu-section-label";
            summary.textContent = "Visa";
            section.append(summary);
            const divider = menu.querySelector(".planning-menu-divider");
            menu.insertBefore(section, divider);
        }
        const group = document.createElement("div");
        group.className = "theme-menu-group";
        group.setAttribute("role", "group");
        group.setAttribute("aria-label", "Stil");
        const buttons = THEMES.map(theme => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "planning-menu-item";
            button.setAttribute("role", "menuitemradio");
            button.textContent = `Stil: ${theme.label}`;
            button.addEventListener("click", () => {
                applyTheme(theme.id);
                try {
                    localStorage.setItem(STORAGE_KEY, theme.id);
                } catch (error) {
                    console.error("Kunde inte spara valt tema", error);
                }
                sync();
            });
            return { theme, button };
        });
        function sync() {
            const current = currentTheme();
            buttons.forEach(({ theme, button }) => button.setAttribute("aria-checked", String(theme.id === current)));
        }
        buttons.forEach(({ button }) => group.append(button));
        section.append(group);
        sync();
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", renderPicker);
    } else {
        renderPicker();
    }

    window.GTScoutTheme = { THEMES, applyTheme, readTheme };
})();
