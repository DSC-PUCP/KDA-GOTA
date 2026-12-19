// Menú desplegable propio para los <select> del panel.
// El <select> sigue siendo el control real (valor, eventos "change", accesibilidad,
// asignaciones desde JS): solo se reemplaza la lista nativa, que no se puede estilizar.
(function () {
	"use strict";

	let abierto = null; // { select, menu, items, activo }

	function cerrar() {
		if (!abierto) return;
		abierto.select.setAttribute("aria-expanded", "false");
		abierto.menu.remove();
		abierto = null;
	}

	function marcarActivo(i, desplazar) {
		if (!abierto) return;
		const { items } = abierto;
		if (!items.length) return;
		abierto.activo = Math.max(0, Math.min(items.length - 1, i));
		items.forEach((it, n) => it.classList.toggle("activo", n === abierto.activo));
		if (desplazar) items[abierto.activo].scrollIntoView({ block: "nearest" });
	}

	function elegir(i) {
		if (!abierto) return;
		const { select } = abierto;
		const opcion = select.options[i];
		cerrar();
		if (!opcion || opcion.disabled || opcion.hidden || (select.selectedIndex === i && opcion.value !== "")) return select.focus();
		select.selectedIndex = i;
		select.dispatchEvent(new Event("input", { bubbles: true }));
		select.dispatchEvent(new Event("change", { bubbles: true }));
		select.focus();
	}

	function colocar(select, menu) {
		const ancla = (select.closest("label") || select).getBoundingClientRect();
		menu.style.minWidth = `${Math.max(ancla.width, 160)}px`;
		menu.style.left = `${ancla.left}px`;
		menu.style.maxHeight = "";
		const alto = Math.min(menu.scrollHeight, 288);
		const abajo = window.innerHeight - ancla.bottom - 12;
		const arriba = ancla.top - 12;
		if (abajo >= alto || abajo >= arriba) {
			menu.style.top = `${ancla.bottom + 6}px`;
			menu.style.maxHeight = `${Math.min(288, abajo)}px`;
		} else {
			menu.style.top = "auto";
			menu.style.bottom = `${window.innerHeight - ancla.top + 6}px`;
			menu.style.maxHeight = `${Math.min(288, arriba)}px`;
		}
		// Que no se salga por la derecha.
		const r = menu.getBoundingClientRect();
		if (r.right > window.innerWidth - 8) menu.style.left = `${Math.max(8, window.innerWidth - 8 - r.width)}px`;
	}

	function abrir(select) {
		if (select.disabled) return;
		if (abierto && abierto.select === select) return cerrar();
		cerrar();

		const menu = document.createElement("div");
		menu.className = "dd-menu";
		menu.setAttribute("role", "listbox");
		const items = [...select.options].map((op, i) => ({ op, i })).filter(({ op }) => !op.hidden).map(({ op, i }) => {
			const it = document.createElement("div");
			const actual = i === select.selectedIndex || op.dataset.actual === "1";
			it.className = "dd-item" + (op.disabled ? " off" : "") + (actual ? " sel" : "");
			it.dataset.i = String(i);
			it.setAttribute("role", "option");
			it.setAttribute("aria-selected", String(actual));
			it.textContent = op.textContent;
			// mousedown (no click) para elegir antes de que el foco cambie.
			it.addEventListener("mousedown", (e) => { e.preventDefault(); e.stopPropagation(); elegir(i); });
			const pos = menu.children.length;
			it.addEventListener("mousemove", () => { if (abierto && abierto.activo !== pos) marcarActivo(pos, false); });
			menu.appendChild(it);
			return it;
		});
		document.body.appendChild(menu);
		abierto = { select, menu, items, activo: 0 };
		select.setAttribute("aria-expanded", "true");
		colocar(select, menu);
		marcarActivo(Math.max(0, items.findIndex((it) => it.classList.contains("sel"))), true);
	}

	function enganchar(select) {
		if (select.hasAttribute("data-native-dropdown") || select.dataset.dd) return;
		select.dataset.dd = "1";
		select.setAttribute("aria-haspopup", "listbox");
		select.setAttribute("aria-expanded", "false");

		// Evita la lista nativa y abre la propia.
		select.addEventListener("mousedown", (e) => { if (e.button !== 0) return; e.preventDefault(); select.focus(); abrir(select); });
		// Clic en la etiqueta (texto "Fecha:", flecha, margen) también abre.
		const etiqueta = select.closest("label");
		if (etiqueta) etiqueta.addEventListener("click", (e) => {
			if (e.target === select) return e.preventDefault();
			e.preventDefault(); select.focus(); abrir(select);
		});

		select.addEventListener("keydown", (e) => {
			const k = e.key;
			if (!abierto || abierto.select !== select) {
				if (k === "ArrowDown" || k === "ArrowUp" || k === "Enter" || k === " ") { e.preventDefault(); abrir(select); }
				return;
			}
			if (k === "Escape") { e.preventDefault(); e.stopPropagation(); cerrar(); }
			else if (k === "ArrowDown") { e.preventDefault(); marcarActivo(abierto.activo + 1, true); }
			else if (k === "ArrowUp") { e.preventDefault(); marcarActivo(abierto.activo - 1, true); }
			else if (k === "Home") { e.preventDefault(); marcarActivo(0, true); }
			else if (k === "End") { e.preventDefault(); marcarActivo(abierto.items.length - 1, true); }
			else if (k === "Enter" || k === " ") { e.preventDefault(); const it = abierto.items[abierto.activo]; if (it) elegir(Number(it.dataset.i)); }
			else if (k === "Tab") cerrar();
		});
		select.addEventListener("blur", () => { if (abierto && abierto.select === select) setTimeout(() => { if (abierto && abierto.select === select && document.activeElement !== select) cerrar(); }, 0); });
	}

	document.addEventListener("mousedown", (e) => {
		if (abierto && !abierto.menu.contains(e.target) && e.target !== abierto.select && !(e.target.closest && e.target.closest("label") === abierto.select.closest("label") && abierto.select.closest("label"))) cerrar();
	}, true);
	window.addEventListener("resize", cerrar);
	window.addEventListener("scroll", (e) => { if (abierto && !abierto.menu.contains(e.target)) cerrar(); }, true);

	document.querySelectorAll("select").forEach(enganchar);
	// Para selects creados después de cargar la página (p. ej. dentro de una tarjeta del mapa).
	window.KDA_DD = { enganchar };
})();
