// Mapa de puntos del panel de mantenimiento: todos los puntos con su estado
// y los reportes abiertos de cada uno. Los datos salen del API (/bebederos y /reportes).
(function () {
	"use strict";

	const API_BASE = (window.KDA_CONFIG && window.KDA_CONFIG.API_BASE) || "";
	const $ = (id) => document.getElementById(id);
	const token = () => sessionStorage.getItem("kda_token");

	// Sin sesión no hay mapa de mantenimiento: se vuelve al acceso.
	if (!token()) { location.replace("admin.html"); return; }

	// ---------- Barra superior (misma sesión que el panel) ----------
	$("sesion-correo").textContent = sessionStorage.getItem("kda_correo") || "";
	$("nav-usuarios").hidden = sessionStorage.getItem("kda_rol") !== "ADMIN";
	const cerrarSesion = () => {
		["kda_token", "kda_correo", "kda_rol"].forEach((k) => sessionStorage.removeItem(k));
		location.href = "admin.html";
	};
	$("btn-salir").addEventListener("click", cerrarSesion);

	// ---------- Utilidades ----------
	const ESTADOS = {
		"ACTIVO": { clave: "funciona", texto: "Funciona", pill: "func" },
		"MANTENIMIENTO": { clave: "mantenimiento", texto: "Mantenimiento", pill: "mant" },
		"FUERA DE SERVICIO": { clave: "fuera", texto: "Fuera de servicio", pill: "fuera" }
	};
	const estadoDe = (p) => ESTADOS[p.estado] || ESTADOS["ACTIVO"];
	const esBano = (p) => /^BA[ÑN]/i.test(p.codigo || "");
	const pabellon = (p) => (p.pabellon && p.pabellon.nombre) || "Sin pabellón";
	const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

	function el(tag, clase, texto) {
		const e = document.createElement(tag);
		if (clase) e.className = clase;
		if (texto !== undefined) e.textContent = texto;
		return e;
	}

	function hace(fecha) {
		const min = Math.max(1, Math.round((Date.now() - new Date(fecha).getTime()) / 60000));
		if (min < 60) return `hace ${min} min`;
		const h = Math.round(min / 60);
		if (h < 24) return `hace ${h} h`;
		const d = Math.round(h / 24);
		return `hace ${d} ${d === 1 ? "día" : "días"}`;
	}

	// ---------- Datos ----------
	let puntos = [];          // bebederos/baños del API
	let abiertos = new Map(); // bebedero_id -> { n, masAntiguo }
	let totales = new Map();  // bebedero_id -> reportes (cualquier estado)

	async function pedir(ruta, conSesion) {
		const res = await fetch(`${API_BASE}${ruta}`, conSesion ? { headers: { Authorization: `Bearer ${token()}` } } : undefined);
		if (res.status === 401 && conSesion) { cerrarSesion(); throw new Error("Sesión expirada"); }
		if (!res.ok) throw new Error(`El servidor respondió ${res.status}`);
		return res.json();
	}

	async function traerReportes() {
		const todos = [];
		let pagina = 1, paginas = 1;
		do {
			const { data, meta } = await pedir(`/api/v1/reportes?page=${pagina}&limit=100`, true);
			todos.push(...(data || []));
			paginas = (meta && meta.paginas) || 1;
			pagina++;
		} while (pagina <= paginas && pagina <= 50);
		return todos;
	}

	// ---------- Mapa ----------
	const map = L.map("bm-el-mapa", { center: [-12.0695, -77.0798], zoom: 17, minZoom: 15, maxZoom: 19, zoomControl: false });
	L.control.zoom({ position: "bottomright" }).addTo(map);
	L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
		maxZoom: 19,
		attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
	}).addTo(map);

	const grupo = L.markerClusterGroup({
		showCoverageOnHover: false,
		maxClusterRadius: 42,
		spiderfyOnMaxZoom: true,
		iconCreateFunction: (c) => L.divIcon({ className: "", html: `<div class="cluster"><span>${c.getChildCount()}</span></div>`, iconSize: [40, 40] })
	});
	map.addLayer(grupo);

	const marcadores = new Map(); // id -> marker
	let elegido = null;           // id del punto elegido

	function icono(p) {
		const est = estadoDe(p).clave;
		const tipo = esBano(p) ? "bano" : "bebedero";
		const wc = esBano(p) ? "<b>WC</b>" : "";
		const rep = abiertos.has(p.id) ? '<i class="rep-marca pin-rep" title="Reporte abierto">!</i>' : "";
		return L.divIcon({
			className: "",
			html: `<div class="pin estado-${est}${p.id === elegido ? " elegido" : ""}"><img src="assets/pin-${tipo}-${est}.svg" alt="">${wc}${rep}</div>`,
			iconSize: [32, 42],
			iconAnchor: [16, 42],
			popupAnchor: [0, -40]
		});
	}

	// ---------- Filtros ----------
	const filtro = { tipo: "", estados: new Set(["funciona", "mantenimiento", "fuera"]), soloReporte: false };

	const delTipo = (p) => !filtro.tipo || (filtro.tipo === "bano") === esBano(p);
	const visible = (p) =>
		delTipo(p) && filtro.estados.has(estadoDe(p).clave) && (!filtro.soloReporte || abiertos.has(p.id));

	function contadores() {
		const base = puntos.filter(delTipo);
		$("n-func").textContent = base.filter((p) => estadoDe(p).clave === "funciona").length;
		$("n-mant").textContent = base.filter((p) => estadoDe(p).clave === "mantenimiento").length;
		$("n-fuera").textContent = base.filter((p) => estadoDe(p).clave === "fuera").length;
		$("n-rep").textContent = base.filter((p) => abiertos.has(p.id)).length;
		const beb = puntos.filter((p) => !esBano(p)).length, ban = puntos.length - beb;
		$("bm-conteo").textContent = `${plural(beb, "bebedero", "bebederos")} · ${plural(ban, "baño", "baños")}`;
	}

	function pintarMapa() {
		grupo.clearLayers();
		const vis = puntos.filter(visible);
		vis.forEach((p) => {
			let m = marcadores.get(p.id);
			if (!m) {
				m = L.marker([p.latitud, p.longitud], { title: p.codigo, keyboard: true });
				m.on("click", () => elegir(p.id, { centrar: false }));
				marcadores.set(p.id, m);
			}
			m.setIcon(icono(p));
			grupo.addLayer(m);
		});
		if (elegido && !vis.some((p) => p.id === elegido)) cerrarTarjeta();
		const aviso = $("bm-estado");
		if (!vis.length && puntos.length) {
			aviso.textContent = "Ningún punto coincide con estos filtros.";
			aviso.hidden = false;
		} else aviso.hidden = true;
	}

	// ---------- Lista lateral ----------
	function pintarLista() {
		const lista = $("bm-lista");
		lista.textContent = "";
		const conRep = puntos
			.filter((p) => abiertos.has(p.id) && visible(p))
			.sort((a, b) => abiertos.get(a.id).masAntiguo - abiertos.get(b.id).masAntiguo);

		const n = conRep.length;
		$("bm-lista-t").textContent = "CON REPORTES ABIERTOS";
		$("bm-sheet-t").textContent = n ? `${plural(n, "punto", "puntos")} con ${n === 1 ? "reporte abierto" : "reportes abiertos"}` : "Sin reportes abiertos";

		if (!n) {
			lista.appendChild(el("p", "bm-vacio", "No hay puntos con reportes abiertos con estos filtros."));
			return;
		}
		conRep.forEach((p) => {
			const info = abiertos.get(p.id);
			const e = estadoDe(p);
			const item = el("button", `bm-item${p.id === elegido ? " activo" : ""}`);
			item.type = "button";
			item.dataset.id = p.id;
			const texto = el("div", "bm-item-t");
			texto.append(el("b", "", p.codigo), el("small", "", `${pabellon(p)} · ${plural(info.n, "reporte", "reportes")} · ${hace(info.masAntiguo)}`));
			item.append(texto, el("span", `pill punto ${e.pill}`, e.texto));
			item.addEventListener("click", () => elegir(p.id, { centrar: true }));
			lista.appendChild(item);
		});
	}

	// ---------- Tarjeta del punto ----------
	function contenidoTarjeta(p) {
		const e = estadoDe(p);
		const info = abiertos.get(p.id);
		const caja = el("div", "bm-card");
		caja.append(
			el("b", "bm-card-cod", p.codigo),
			el("span", "bm-card-sub", `${esBano(p) ? "Baño" : "Bebedero"} · ${pabellon(p)}`),
			el("span", `pill punto ${e.pill}`, e.texto),
			el("p", "bm-card-rep", info
				? `${plural(info.n, "reporte abierto", "reportes abiertos")} · el más antiguo ${hace(info.masAntiguo)}`
				: "Sin reportes abiertos")
		);
		caja.appendChild(selectorEstado(p));
		return caja;
	}

	// Cambio de estado del punto, con o sin reportes (PUT /bebederos/:id, solo ADMIN).
	function selectorEstado(p) {
		const bloque = el("div", "bm-estado-edit");
		if (sessionStorage.getItem("kda_rol") !== "ADMIN") return bloque;
		const etiqueta = el("label", "sel-punto");
		const sel = document.createElement("select");
		sel.setAttribute("aria-label", "Estado del punto");
		Object.entries(ESTADOS).forEach(([valor, e]) => {
			const o = el("option", "", e.texto);
			o.value = valor;
			sel.appendChild(o);
		});
		sel.value = ESTADOS[p.estado] ? p.estado : "ACTIVO";
		etiqueta.appendChild(sel);
		if (window.KDA_DD) window.KDA_DD.enganchar(sel);

		const guardar = el("button", "btn-principal chico", "Guardar estado");
		guardar.type = "button";
		guardar.disabled = true;
		const error = el("p", "bm-card-error");
		error.hidden = true;
		error.setAttribute("role", "alert");

		sel.addEventListener("change", () => { guardar.disabled = sel.value === (ESTADOS[p.estado] ? p.estado : "ACTIVO"); error.hidden = true; });
		guardar.addEventListener("click", async () => {
			guardar.disabled = true;
			guardar.textContent = "Guardando…";
			try {
				const res = await fetch(`${API_BASE}/api/v1/bebederos/${p.id}`, {
					method: "PUT",
					headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
					body: JSON.stringify({ estado: sel.value })
				});
				if (res.status === 401) { cerrarSesion(); return; }
				if (!res.ok) throw new Error(res.status === 403 ? "Tu cuenta no puede cambiar el estado de los puntos." : `El servidor respondió ${res.status}`);
				p.estado = sel.value;
				todo();
				const m = marcadores.get(p.id);
				if (m && visible(p)) abrirTarjeta(p, m);
			} catch (err) {
				error.textContent = `No se pudo guardar. ${err.message}`;
				error.hidden = false;
				guardar.textContent = "Guardar estado";
				guardar.disabled = false;
			}
		});
		bloque.append(etiqueta, guardar, error);
		return bloque;
	}

	const tarjeta = L.popup({ className: "bm-pop", closeButton: false, minWidth: 260, maxWidth: 300, offset: [0, -44], autoPanPaddingTopLeft: [24, 84], autoPanPaddingBottomRight: [24, 24] });
	tarjeta.on("remove", () => { if (elegido !== null) { const id = elegido; elegido = null; refrescarPin(id); marcarLista(); } });

	function refrescarPin(id) {
		const p = puntos.find((x) => x.id === id), m = marcadores.get(id);
		if (p && m) m.setIcon(icono(p));
	}
	function marcarLista() {
		document.querySelectorAll(".bm-item").forEach((i) => i.classList.toggle("activo", Number(i.dataset.id) === elegido));
	}
	function cerrarTarjeta() { map.closePopup(tarjeta); }

	function abrirTarjeta(p, m) {
		const previo = elegido;
		elegido = p.id;
		if (previo !== null && previo !== p.id) refrescarPin(previo);
		refrescarPin(p.id);
		tarjeta.setLatLng(m.getLatLng()).setContent(contenidoTarjeta(p));
		tarjeta.openOn(map);
		elegido = p.id; // openOn cierra la tarjeta anterior y dispara "remove"
		refrescarPin(p.id);
		marcarLista();
	}

	function elegir(id, { centrar }) {
		const p = puntos.find((x) => x.id === id), m = marcadores.get(id);
		if (!p || !m) return;
		if (window.matchMedia("(max-width: 720px)").matches) $("bm-panel").classList.remove("abierto");
		if (centrar) {
			grupo.zoomToShowLayer(m, () => { map.panTo(m.getLatLng(), { animate: true }); abrirTarjeta(p, m); });
		} else abrirTarjeta(p, m);
	}

	// ---------- Interacción ----------
	$("bm-tipo").addEventListener("change", (e) => { filtro.tipo = e.target.value; todo(); });
	$("bm-chips").addEventListener("click", (e) => {
		const chip = e.target.closest(".chip");
		if (!chip) return;
		const f = chip.dataset.f;
		const activo = chip.getAttribute("aria-pressed") !== "true";
		chip.setAttribute("aria-pressed", String(activo));
		if (f === "reporte") filtro.soloReporte = activo;
		else if (activo) filtro.estados.add(f); else filtro.estados.delete(f);
		todo();
	});

	const ley = { btn: $("ley-btn"), caja: $("ley-caja") };
	function leyenda(abrir) {
		ley.caja.hidden = !abrir;
		ley.btn.hidden = abrir;
		ley.btn.setAttribute("aria-expanded", String(abrir));
	}
	ley.btn.addEventListener("click", () => leyenda(true));
	$("ley-cerrar").addEventListener("click", () => leyenda(false));

	const hoja = $("bm-panel");
	const alternarHoja = () => hoja.classList.toggle("abierto");
	$("bm-handle").addEventListener("click", alternarHoja);
	$("bm-handle").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); alternarHoja(); } });

	function todo() { contadores(); pintarMapa(); pintarLista(); }

	// ---------- Carga ----------
	function ajustarVista() {
		const coords = puntos.filter((p) => p.latitud != null && p.longitud != null).map((p) => [p.latitud, p.longitud]);
		if (coords.length) map.fitBounds(L.latLngBounds(coords).pad(0.1));
	}

	async function cargar() {
		const aviso = $("bm-estado");
		aviso.textContent = "Cargando puntos…";
		aviso.className = "bm-estado";
		aviso.hidden = false;
		try {
			const [bebederos, reportes] = await Promise.all([
				pedir("/api/v1/bebederos", false),
				traerReportes().catch((err) => { if (err.message === "Sesión expirada") throw err; return null; })
			]);
			puntos = (bebederos.data || []).filter((p) => p.latitud != null && p.longitud != null);
			abiertos = new Map(); totales = new Map();
			(reportes || []).forEach((r) => {
				totales.set(r.bebedero_id, (totales.get(r.bebedero_id) || 0) + 1);
				if (r.tipo === "RESUELTO") return;
				const t = new Date(r.createdAt).getTime();
				const a = abiertos.get(r.bebedero_id) || { n: 0, masAntiguo: Infinity };
				a.n++; a.masAntiguo = Math.min(a.masAntiguo, t);
				abiertos.set(r.bebedero_id, a);
			});
			todo();
			ajustarVista();
			// Llegada desde "Ver en el mapa" (?punto=ID): centra y abre la tarjeta de ese punto.
			const pedido = Number(new URLSearchParams(location.search).get("punto"));
			if (pedido && puntos.some((p) => p.id === pedido)) setTimeout(() => elegir(pedido, { centrar: true }), 150);
			if (reportes === null) {
				aviso.textContent = "No se pudieron cargar los reportes: el mapa muestra solo el estado de los puntos.";
				aviso.className = "bm-estado aviso";
				aviso.hidden = false;
			}
		} catch (err) {
			if (err.message === "Sesión expirada") return;
			aviso.textContent = "";
			aviso.className = "bm-estado error";
			aviso.append(el("span", "", `No se pudieron cargar los puntos. ${err.message}`));
			const b = el("button", "btn-link", "Reintentar");
			b.type = "button";
			b.addEventListener("click", cargar);
			aviso.append(b);
			aviso.hidden = false;
			$("bm-conteo").textContent = "Sin datos";
		}
	}

	cargar();
})();
