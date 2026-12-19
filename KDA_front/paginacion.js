(function () {
	"use strict";

	window.crearPaginador = function (contenedor, vista, pageSize, alCambiar) {
		if (!contenedor || !Number.isInteger(pageSize) || pageSize < 1) {
			throw new TypeError("El paginador requiere un contenedor y un tamaño de página válido.");
		}

		let pagina = 1;
		let totalElementos = 0;
		const nav = document.createElement("nav");
		nav.className = "paginacion";
		nav.setAttribute("aria-label", `Paginación de ${vista}`);

		const anterior = document.createElement("button");
		anterior.type = "button";
		anterior.className = "paginacion-boton";
		anterior.textContent = "Anterior";

		const resumen = document.createElement("span");
		resumen.className = "paginacion-resumen";
		resumen.setAttribute("aria-live", "polite");
		resumen.setAttribute("aria-atomic", "true");
		const paginaActual = document.createElement("span");
		paginaActual.setAttribute("aria-current", "page");
		const rango = document.createElement("span");
		resumen.append(paginaActual, document.createTextNode(" · "), rango);

		const siguiente = document.createElement("button");
		siguiente.type = "button";
		siguiente.className = "paginacion-boton";
		siguiente.textContent = "Siguiente";
		nav.append(anterior, resumen, siguiente);
		contenedor.replaceChildren(nav);

		function actualizar(total) {
			totalElementos = Math.max(0, Number(total) || 0);
			const paginas = Math.max(1, Math.ceil(totalElementos / pageSize));
			pagina = Math.min(Math.max(1, pagina), paginas);
			const desde = totalElementos ? (pagina - 1) * pageSize + 1 : 0;
			const hasta = Math.min(pagina * pageSize, totalElementos);
			paginaActual.textContent = `Página ${pagina} de ${paginas}`;
			rango.textContent = `Mostrando ${desde}–${hasta} de ${totalElementos.toLocaleString("es-PE")}`;
			anterior.disabled = pagina <= 1;
			siguiente.disabled = pagina >= paginas;
			return { inicio: (pagina - 1) * pageSize, fin: pagina * pageSize };
		}

		anterior.addEventListener("click", () => {
			if (pagina <= 1) return;
			pagina--;
			alCambiar();
		});
		siguiente.addEventListener("click", () => {
			if (pagina >= Math.max(1, Math.ceil(totalElementos / pageSize))) return;
			pagina++;
			alCambiar();
		});

		return {
			actualizar,
			reiniciar() {
				pagina = 1;
				alCambiar();
			},
			mostrar(mostrar) {
				nav.hidden = !mostrar;
			}
		};
	};
})();
