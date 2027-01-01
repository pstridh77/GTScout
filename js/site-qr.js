(function () {
    function init() {
        const menu = document.getElementById("planningActionsDropdown");
        if (!menu || document.getElementById("showSiteQrBtn")) return;
        const menuButton = document.getElementById("planningActionsBtn");

        let section = Array.from(menu.querySelectorAll(".site-menu-section"))
            .find(item => item.querySelector("summary")?.textContent.trim() === "Visa");
        if (!section) {
            section = document.createElement("details");
            section.className = "site-menu-section";
            section.innerHTML = '<summary class="planning-menu-section-label">Visa</summary>';
            menu.insertBefore(section, menu.querySelector(".planning-menu-divider"));
        }

        const button = document.createElement("button");
        button.id = "showSiteQrBtn";
        button.className = "planning-menu-item";
        button.type = "button";
        button.setAttribute("role", "menuitem");
        button.textContent = "Dela...";
        section.append(button);

        const dialog = document.createElement("dialog");
        dialog.id = "siteQrDialog";
        dialog.className = "site-qr-dialog";
        dialog.setAttribute("aria-labelledby", "siteQrDialogTitle");
        dialog.innerHTML = '<button id="closeSiteQrDialog" class="close-popup" type="button" aria-label="Stäng QR-kod">&times;</button>'
            + '<h2 id="siteQrDialogTitle">QR-kod till sidan</h2>'
            + '<img src="images/qrcode_pstridh77.github.io.png" alt="QR-kod som leder till pstridh77.github.io">'
            + "<p>pstridh77.github.io</p>";
        document.body.append(dialog);

        const close = () => {
            dialog.close();
            window.setTimeout(() => menuButton?.focus(), 100);
        };
        button.addEventListener("click", () => {
            menu.classList.add("hidden");
            menuButton?.setAttribute("aria-expanded", "false");
            dialog.showModal();
            dialog.querySelector("#closeSiteQrDialog").focus();
        });
        dialog.querySelector("#closeSiteQrDialog").addEventListener("click", close);
        dialog.addEventListener("click", event => {
            if (event.target === dialog) close();
        });
        dialog.addEventListener("cancel", event => {
            event.preventDefault();
            close();
        });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})();
