(function () {
	"use strict";

	const shell = document.querySelector(".app-layout");
	const sidebar = document.getElementById("app-sidebar");
	const toggle = document.getElementById("app-menu-toggle");
	const closeButton = document.getElementById("app-menu-close");
	const backdrop = document.getElementById("app-sidebar-backdrop");
	const nav = sidebar && sidebar.querySelector(".app-nav");
	if (!shell || !sidebar || !toggle || !backdrop || !nav) return;

	const isOpen = () => shell.classList.contains("sidebar-open");
	const links = () => Array.from(nav.querySelectorAll("a[href]")).filter((link) => !link.hidden);

	function close(restoreFocus) {
		shell.classList.remove("sidebar-open");
		document.body.classList.remove("sidebar-menu-open");
		backdrop.hidden = true;
		toggle.setAttribute("aria-expanded", "false");
		toggle.setAttribute("aria-label", "Abrir navegación");
		if (restoreFocus) toggle.focus();
	}

	function open() {
		shell.classList.add("sidebar-open");
		document.body.classList.add("sidebar-menu-open");
		backdrop.hidden = false;
		toggle.setAttribute("aria-expanded", "true");
		toggle.setAttribute("aria-label", "Cerrar navegación");
		const firstLink = links()[0];
		if (firstLink) firstLink.focus();
	}

	toggle.addEventListener("click", () => {
		if (isOpen()) close(true);
		else open();
	});
	closeButton.addEventListener("click", () => close(true));
	backdrop.addEventListener("click", () => close(true));
	nav.addEventListener("click", (event) => {
		if (event.target.closest("a") && isOpen()) close(true);
	});

	document.addEventListener("keydown", (event) => {
		const drawerOpen = isOpen();
		if (drawerOpen && event.key === "Escape") {
			event.preventDefault();
			close(true);
			return;
		}
		if (!drawerOpen && window.innerWidth <= 1024) return;

		const visibleLinks = links();
		const currentIndex = visibleLinks.indexOf(document.activeElement);
		if (currentIndex >= 0 && ["ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft", "Home", "End"].includes(event.key)) {
			event.preventDefault();
			if (event.key === "Home") visibleLinks[0].focus();
			else if (event.key === "End") visibleLinks[visibleLinks.length - 1].focus();
			else {
				const forward = event.key === "ArrowDown" || event.key === "ArrowRight";
				const nextIndex = (currentIndex + (forward ? 1 : -1) + visibleLinks.length) % visibleLinks.length;
				visibleLinks[nextIndex].focus();
			}
		} else if (currentIndex >= 0 && event.key === " ") {
			event.preventDefault();
			visibleLinks[currentIndex].click();
		}

		if (drawerOpen && event.key === "Tab") {
			const focusable = Array.from(sidebar.querySelectorAll("a[href], button"))
				.filter((element) => !element.hidden && !element.disabled && element.offsetParent !== null);
			const first = focusable[0];
			const last = focusable[focusable.length - 1];
			if (event.shiftKey && document.activeElement === first) {
				event.preventDefault();
				last.focus();
			} else if (!event.shiftKey && document.activeElement === last) {
				event.preventDefault();
				first.focus();
			}
		}
	});

	window.addEventListener("resize", () => {
		if (window.innerWidth > 1024 && isOpen()) close(false);
		else if (window.innerWidth <= 1024 && !isOpen() && sidebar.contains(document.activeElement)) open();
	});
})();
