(function () {
	"use strict";

	const API_BASE = (window.KDA_CONFIG && window.KDA_CONFIG.API_BASE) || "";
	const CLAVE_TOKEN = "kda_token";
	const CLAVE_CORREO = "kda_correo";
	const CLAVE_ROL = "kda_rol";
	const $ = (id) => document.getElementById(id);

	const FLUJO = { PENDIENTE: "Pendiente", REVISION: "En revisión", RESUELTO: "Resuelto" };
	const CLASE_FLUJO = { PENDIENTE: "pendiente", REVISION: "revision", RESUELTO: "resuelto" };
	const PUNTO = {
		"ACTIVO": ["Funciona", "func"],
		"MANTENIMIENTO": ["Mantenimiento", "mant"],
		"FUERA DE SERVICIO": ["Fuera de servicio", "fuera"]
	};
	const DIA = 86400000;
	const MAX_PAGINAS_REPORTES = 50;
	// El servidor guarda el problema como código (FUERA_DE_SERVICIO); aquí se muestra legible.
	const problemaTxt = (p) => {
		if (!p) return "—";
		const t = String(p).replace(/_/g, " ").toLowerCase();
		return t.charAt(0).toUpperCase() + t.slice(1);
	};

	let reportes = [];          // todos los reportes activos, ya traídos del servidor
	let totalReportes = 0;
	let reportesTruncados = false;
	let estadoCargaVerificado = false;
	let vista = "abiertos";     // abiertos | resueltos | todos
	let usuarios = [];
	let paginadorReportes;
	let paginadorUsuarios;
	let grupoAbierto = null;    // bebedero_id con el detalle abierto
	let expandidos = new Set(); // grupos con la lista de reportes desplegada
	let detalleDisparador = null;
	let dialogoDisparador = null;
	let altaDisparador = null;
	let usuarioEditando = null;
	let filtrosDisparador = null;

	// ---------- Utilidades ----------
	const token = () => sessionStorage.getItem(CLAVE_TOKEN);

	function el(tag, clase, texto) {
		const e = document.createElement(tag);
		if (clase) e.className = clase;
		if (texto !== undefined) e.textContent = texto;
		return e;
	}

	function hace(fecha) {
		const ms = Date.now() - new Date(fecha).getTime();
		const min = Math.max(1, Math.round(ms / 60000));
		if (min < 60) return `hace ${min} min`;
		const h = Math.round(min / 60);
		if (h < 24) return `hace ${h} h`;
		const d = Math.round(h / 24);
		return `hace ${d} ${d === 1 ? "día" : "días"}`;
	}

	function fechaCorta(fecha) {
		const f = new Date(fecha);
		const dia = f.toLocaleDateString("es-PE", { day: "2-digit", month: "2-digit" });
		const hora = f.toLocaleTimeString("es-PE", { hour: "numeric", minute: "2-digit", hour12: true })
			.replace("a. m.", "a. m.").replace("p. m.", "p. m.");
		return `${dia}, ${hora}`;
	}

	const esAbierto = (r) => r.tipo !== "RESUELTO";
	const esBano = (b) => /^BA[ÑN]/i.test((b && b.codigo) || "");
	const nombrePabellon = (b) => (b && b.pabellon && b.pabellon.nombre) || "Sin pabellón";
	const claseEstadoPunto = (b) => PUNTO[b && b.estado] || ["Estado desconocido", "desconocido"];

	function mensajeVolumen() {
		return reportesTruncados
			? `Mostrando ${reportes.length.toLocaleString("es-PE")} de ${totalReportes.toLocaleString("es-PE")} reportes activos. Los más antiguos no están incluidos en filtros, resumen ni exportación.`
			: "";
	}

	function mostrarAviso(id, mensaje) {
		const caja = $(id);
		caja.textContent = mensaje || "";
		caja.hidden = !mensaje;
		// Login: el campo se marca con borde rojo (.campo.error) mientras haya un error.
		if (id === "aviso-login") {
			document.querySelectorAll("#form-login .campo, #form-login .caja-pass").forEach((c) => c.classList.toggle("error", !!mensaje));
		}
	}

	// ---------- Sesión ----------
	const esAdmin = () => sessionStorage.getItem(CLAVE_ROL) === "ADMIN";

	function entrarUI(correo) {
		$("sesion-correo").textContent = correo || "";
		$("nav-usuarios").hidden = !esAdmin();
		irA(location.hash.slice(1));
		$("vista-login").hidden = true;
		$("vista-panel").hidden = false;
	}

	function salirUI() {
		sessionStorage.removeItem(CLAVE_TOKEN);
		sessionStorage.removeItem(CLAVE_CORREO);
		sessionStorage.removeItem(CLAVE_ROL);
		cerrarDetalle(false);
		reportes = [];
		$("vista-panel").hidden = true;
		$("vista-login").hidden = false;
	}

	async function api(ruta, opciones = {}) {
		const res = await fetch(`${API_BASE}${ruta}`, {
			...opciones,
			headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}`, ...(opciones.headers || {}) }
		});
		if (res.status === 401) {
			salirUI();
			mostrarAviso("aviso-login", "Tu sesión expiró. Vuelve a entrar.");
			throw new Error("Sesión expirada");
		}
		const json = await res.json().catch(() => ({}));
		if (!res.ok) {
			const error = new Error(json.error || `El servidor respondió ${res.status}`);
			error.status = res.status;
			throw error;
		}
		return json;
	}

	// ---------- Login ----------
	["correo", "password"].forEach((id) => $(id).addEventListener("input", () => { if (!$("aviso-login").hidden) mostrarAviso("aviso-login", ""); }));

	$("btn-ver-pass").addEventListener("click", () => {
		const campo = $("password");
		const oculto = campo.type === "password";
		campo.type = oculto ? "text" : "password";
		$("btn-ver-pass").textContent = oculto ? "Ocultar" : "Mostrar";
	});

	$("form-login").addEventListener("submit", async (e) => {
		e.preventDefault();
		mostrarAviso("aviso-login", "");
		const correo = $("correo").value.trim();
		const password = $("password").value;
		if (!correo || !password) return mostrarAviso("aviso-login", "Escribe tu correo y contraseña.");

		const btn = $("btn-entrar");
		btn.disabled = true; btn.textContent = "Entrando…";
		try {
			const res = await fetch(`${API_BASE}/api/v1/auth/sign-in`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ correo, password })
			});
			const json = await res.json().catch(() => ({}));
			// Mismo mensaje para correo inexistente y contraseña mala: no confirmamos qué cuentas existen.
			if (!res.ok) throw new Error(res.status === 401 || res.status === 404
				? "Correo o contraseña incorrectos."
				: (json.error || `El servidor respondió ${res.status}`));
			sessionStorage.setItem(CLAVE_TOKEN, json.data.token);
			sessionStorage.setItem(CLAVE_CORREO, json.data.user.correo);
			sessionStorage.setItem(CLAVE_ROL, json.data.user.role || "USER");
			$("password").value = "";
			entrarUI(json.data.user.correo);
			await cargar();
		} catch (err) {
			mostrarAviso("aviso-login", err.message);
		} finally {
			btn.disabled = false; btn.textContent = "Entrar";
		}
	});
	$("btn-salir").addEventListener("click", salirUI);

	// ---------- Datos ----------
	async function traerTodos() {
		const todos = [];
		let pagina = 1, paginas = 1;
		totalReportes = 0;
		reportesTruncados = false;
		do {
			const { data, meta } = await api(`/api/v1/reportes?page=${pagina}&limit=100`);
			todos.push(...(data || []));
			paginas = (meta && meta.paginas) || 1;
			totalReportes = (meta && Number.isFinite(meta.total)) ? meta.total : todos.length;
			pagina++;
		} while (pagina <= paginas && pagina <= MAX_PAGINAS_REPORTES);
		reportesTruncados = paginas > MAX_PAGINAS_REPORTES;
		return todos;
	}

	function estadoTabla(cual) {
		$("est-cargando").hidden = cual !== "cargando";
		$("est-vacio").hidden = cual !== "vacio";
		$("est-error").hidden = cual !== "error";
		$("filas").hidden = cual !== "lista";
		if (paginadorReportes) paginadorReportes.mostrar(cual !== "cargando" && cual !== "error");
		$("aviso-volumen").hidden = (cual !== "lista" && cual !== "vacio") || !reportesTruncados;
		if (cual !== "lista") $("info-lista").textContent = "";
	}

	async function cargar() {
		estadoCargaVerificado = false;
		estadoTabla("cargando");
		try {
			reportes = await traerTodos();
			estadoCargaVerificado = true;
			armarFiltros();
			pintar();
			if (grupoAbierto !== null) pintarDetalle();
			if (!$("aviso-volumen").hidden) $("aviso-volumen").textContent = mensajeVolumen();
			return true;
		} catch (err) {
			if (err.message === "Sesión expirada") return false;
			$("error-texto").textContent = err.message || "Revisa tu conexión e inténtalo otra vez.";
			estadoTabla("error");
			if (grupoAbierto !== null) {
				pintarDetalle();
				mostrarAviso("dr-error", `No se pudo validar el estado desde el servidor. Las acciones están bloqueadas. ${err.message}`);
			}
			return false;
		}
	}
	$("btn-reintentar").addEventListener("click", cargar);

	function armarFiltros() {
		const llenar = (id, valores) => {
			const sel = $(id), actual = sel.value;
			sel.textContent = "";
			sel.appendChild(new Option("Todos", ""));
			[...valores].sort((a, b) => a.localeCompare(b, "es")).forEach((v) => sel.appendChild(new Option(id === "f-problema" ? problemaTxt(v) : v, v)));
			sel.value = [...sel.options].some((o) => o.value === actual) ? actual : "";
		};
		llenar("f-problema", new Set(reportes.map((r) => r.estado).filter(Boolean)));
		llenar("f-pabellon", new Set(reportes.map((r) => nombrePabellon(r.bebedero))));
	}

	// ---------- Filtrado y agrupación ----------
	function pasaFiltros(r) {
		const b = r.bebedero || {};
		const q = $("f-buscar").value.trim().toLowerCase();
		if (q && !`${b.codigo || ""} ${nombrePabellon(b)}`.toLowerCase().includes(q)) return false;
		const tipo = $("f-tipo").value;
		if (tipo === "bano" && !esBano(b)) return false;
		if (tipo === "bebedero" && esBano(b)) return false;
		if ($("f-problema").value && r.estado !== $("f-problema").value) return false;
		if ($("f-pabellon").value && nombrePabellon(b) !== $("f-pabellon").value) return false;
		const dias = Number($("f-fecha").value);
		if (dias && Date.now() - new Date(r.createdAt).getTime() > dias * DIA) return false;
		return true;
	}

	function agrupar(lista) {
		const mapa = new Map();
		for (const r of lista) {
			const g = mapa.get(r.bebedero_id) || { id: r.bebedero_id, bebedero: r.bebedero || {}, reportes: [] };
			g.reportes.push(r);
			mapa.set(r.bebedero_id, g);
		}
		const grupos = [...mapa.values()];
		grupos.forEach((g) => g.reportes.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)));
		// Lo más antiguo primero (lo que lleva más tiempo esperando).
		grupos.sort((a, b) => new Date(a.reportes[0].createdAt) - new Date(b.reportes[0].createdAt));
		return grupos;
	}

	function estadoGrupo(g) {
		if (g.reportes.some((r) => r.tipo === "PENDIENTE")) return "PENDIENTE";
		if (g.reportes.some((r) => r.tipo === "REVISION")) return "REVISION";
		return "RESUELTO";
	}

	// ---------- KPIs ----------
	function pintarResumen() {
		const abiertos = reportes.filter(esAbierto);
		$("k-abiertos").textContent = abiertos.length;
		const viejos = abiertos.filter((r) => Date.now() - new Date(r.createdAt) > 2 * DIA).length;
		$("k-abiertos-sub").textContent = abiertos.length ? `${viejos} con más de 2 días` : "Nada pendiente";
		$("k-pend").textContent = reportes.filter((r) => r.tipo === "PENDIENTE").length;
		$("k-rev").textContent = reportes.filter((r) => r.tipo === "REVISION").length;

		const res = reportes.filter((r) => r.tipo === "RESUELTO");
		const sem = res.filter((r) => Date.now() - new Date(r.updatedAt) <= 7 * DIA).length;
		const prev = res.filter((r) => { const t = Date.now() - new Date(r.updatedAt); return t > 7 * DIA && t <= 14 * DIA; }).length;
		$("k-res").textContent = sem;
		const d = sem - prev;
		$("k-res-sub").textContent = `${d >= 0 ? "+" : "−"}${Math.abs(d)} vs. la semana pasada`;

		const ul = $("top-lista");
		ul.textContent = "";
		const cuenta = new Map();
		for (const r of reportes) {
			if (Date.now() - new Date(r.createdAt) > 30 * DIA) continue;
			const c = cuenta.get(r.bebedero_id) || { b: r.bebedero || {}, n: 0 };
			c.n++; cuenta.set(r.bebedero_id, c);
		}
		const top = [...cuenta.values()].sort((a, b) => b.n - a.n).slice(0, 3);
		if (!top.length) { ul.appendChild(el("li", "nada", "Todavía no hay reportes en los últimos 30 días.")); return; }
		const max = top[0].n;
		for (const t of top) {
			const li = el("li");
			li.append(
				el("span", "n", `${t.b.codigo || "Punto"} · ${nombrePabellon(t.b)}`),
				(() => { const b = el("span", "b"); const i = el("i"); i.style.width = `${(t.n / max) * 100}%`; b.appendChild(i); return b; })(),
				el("span", "c", `${t.n} ${t.n === 1 ? "reporte" : "reportes"}`)
			);
			ul.appendChild(li);
		}
	}

	// ---------- Tabla ----------
	function celda(clase, ...hijos) { const d = el("div", clase); d.append(...hijos); return d; }

	function miniatura(g) {
		const conFoto = g.reportes.find((r) => r.foto_url);
		const m = el("div", "miniatura");
		if (conFoto) m.style.backgroundImage = `url("${conFoto.foto_url}")`;
		else { const i = el("img"); i.src = "assets/adm-camara.svg"; i.alt = ""; i.width = 20; i.height = 20; m.appendChild(i); }
		return m;
	}

	function pill(clase, texto) { return el("span", `pill ${clase}`, texto); }

	function filaGrupo(g) {
		const b = g.bebedero;
		const abiertosG = g.reportes.filter(esAbierto);
		const base = abiertosG.length ? abiertosG : g.reportes;
		const principal = base[0];
		const estado = estadoGrupo(g);
		const multi = g.reportes.length > 1;

		const fila = el("div", "fila dato");
		fila.dataset.bebederoId = String(g.id);
		fila.tabIndex = 0;

		const punto = celda("c-punto");
		punto.append(el("b", "", b.codigo || `Punto #${g.id}`), el("small", "", `${esBano(b) ? "Baño" : "Bebedero"} · ${nombrePabellon(b)}`));

		const prob = celda("c-prob");
		prob.append(el("b", "", problemaTxt(principal.estado)));
		if (principal.observacion) prob.appendChild(el("small", "", `“${principal.observacion}”`));

		const edad = Date.now() - new Date(principal.createdAt);
		const ant = el("span", `ant${abiertosG.length && edad > 2 * DIA ? " viejo" : ""}`, hace(principal.createdAt));

		let cont;
		if (multi) {
			cont = el("button", `cont multi${expandidos.has(g.id) ? " abierto" : ""}`, `${g.reportes.length} reportes`);
			cont.type = "button";
			cont.addEventListener("click", (e) => {
				e.stopPropagation();
				expandidos.has(g.id) ? expandidos.delete(g.id) : expandidos.add(g.id);
				pintarTabla();
			});
		} else cont = el("span", "cont", "1 reporte");

		const [textoPunto, clasePunto] = claseEstadoPunto(b);
		fila.append(
			celda("c-foto", miniatura(g)), punto, prob,
			celda("c-ant", ant), celda("c-cant", cont),
			celda("c-erep", pill(CLASE_FLUJO[estado], FLUJO[estado])),
			celda("c-epun", pill(`punto ${clasePunto}`, textoPunto)),
			celda("c-fl", el("span", "flecha"))
		);
		const abrir = () => abrirDetalle(g.id, fila);
		fila.addEventListener("click", abrir);
		fila.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); abrir(); } });
		return fila;
	}

	function filasAgrupadas(g) {
		const caja = el("div", "agrupados");
		for (const r of g.reportes) {
			const f = el("div", "agr");
			const ver = el("button", "", "Ver"); ver.type = "button";
			ver.addEventListener("click", () => abrirDetalle(g.id, ver));
			f.append(
				el("span", "f", `${hace(r.createdAt)[0].toUpperCase()}${hace(r.createdAt).slice(1)} · ${fechaCorta(r.createdAt)}`),
				el("span", "p", problemaTxt(r.estado)),
				el("span", "t", r.observacion ? `“${r.observacion}”` : "Sin comentario"),
				ver
			);
			caja.appendChild(f);
		}
		return caja;
	}

	function pintarTabla() {
		const visibles = reportes.filter(pasaFiltros).filter((r) =>
			vista === "todos" ? true : vista === "abiertos" ? esAbierto(r) : !esAbierto(r));
		const grupos = agrupar(visibles);
		const pagina = paginadorReportes.actualizar(grupos.length);

		const cont = $("filas");
		cont.textContent = "";
		if (!grupos.length) {
			const hayFiltros = $("f-buscar").value || $("f-tipo").value || $("f-problema").value || $("f-pabellon").value;
			$("vacio-titulo").textContent = hayFiltros ? "Sin resultados" : (vista === "abiertos" ? "Todo al día" : "No hay reportes");
			$("vacio-texto").textContent = hayFiltros
				? "No hay reportes con esos filtros. Prueba quitando alguno."
				: vista === "abiertos" ? "No hay reportes abiertos. Cuando alguien reporte un problema, aparecerá aquí." : "Todavía no hay reportes en esta vista.";
			estadoTabla("vacio");
			return;
		}
		estadoTabla("lista");
		for (const g of grupos.slice(pagina.inicio, pagina.fin)) {
			cont.appendChild(filaGrupo(g));
			if (g.reportes.length > 1 && expandidos.has(g.id)) cont.appendChild(filasAgrupadas(g));
		}
		const n = visibles.length;
		$("info-lista").textContent = `${n} ${n === 1 ? "reporte" : "reportes"} ${vista === "abiertos" ? "abiertos" : vista === "resueltos" ? "resueltos" : "en total"} · ${grupos.length} ${grupos.length === 1 ? "punto" : "puntos"}`;
	}

	paginadorReportes = window.crearPaginador($("paginacion-reportes"), "reportes", 10, pintarTabla);

	function pintar() {
		pintarResumen();
		const nAbiertos = reportes.filter(esAbierto).length;
		$("op-abiertos").textContent = `Abiertos · ${nAbiertos}`;
		pintarTabla();
	}

	// ---------- Eventos de filtros ----------
	const pestanasVista = [...document.querySelectorAll("#selector-vista [role='tab']")];
	function seleccionarVista(b, moverFoco = false) {
		vista = b.dataset.vista;
		pestanasVista.forEach((x) => {
			const activa = x === b;
			x.classList.toggle("on", activa);
			x.setAttribute("aria-selected", String(activa));
			x.tabIndex = activa ? 0 : -1;
		});
		$("tabla").setAttribute("aria-labelledby", b.id);
		if (moverFoco) b.focus();
		paginadorReportes.reiniciar();
	}
	pestanasVista.forEach((b, indice) => {
		b.addEventListener("click", () => seleccionarVista(b));
		b.addEventListener("keydown", (e) => {
			let siguiente = indice;
			if (e.key === "ArrowRight") siguiente = (indice + 1) % pestanasVista.length;
			else if (e.key === "ArrowLeft") siguiente = (indice - 1 + pestanasVista.length) % pestanasVista.length;
			else if (e.key === "Home") siguiente = 0;
			else if (e.key === "End") siguiente = pestanasVista.length - 1;
			else return;
			e.preventDefault();
			seleccionarVista(pestanasVista[siguiente], true);
		});
	});
	["f-buscar", "f-tipo", "f-problema", "f-pabellon", "f-fecha"].forEach((id) =>
		$(id).addEventListener(id === "f-buscar" ? "input" : "change", () => paginadorReportes.reiniciar()));
	$("btn-limpiar").addEventListener("click", () => {
		$("f-buscar").value = ""; $("f-tipo").value = ""; $("f-problema").value = ""; $("f-pabellon").value = ""; $("f-fecha").value = "30";
		paginadorReportes.reiniciar();
		contarFiltros();
	});

	// Celular: los filtros se reúnen en una hoja inferior que se abre con el ícono.
	const CAMPOS_FILTRO = [["f-tipo", "fh-tipo"], ["f-problema", "fh-problema"], ["f-pabellon", "fh-pabellon"], ["f-fecha", "fh-fecha"]];
	function contarFiltros() {
		const n = ($("f-tipo").value ? 1 : 0) + ($("f-problema").value ? 1 : 0) + ($("f-pabellon").value ? 1 : 0) + ($("f-fecha").value !== "30" ? 1 : 0);
		$("f-badge").textContent = n;
		$("f-badge").hidden = !n;
		$("f-icono").setAttribute("aria-label", n ? `Filtros (${n} activos)` : "Filtros");
	}
	function abrirHojaFiltros() {
		filtrosDisparador = $("f-icono");
		CAMPOS_FILTRO.forEach(([origen, hoja]) => {
			const s = $(hoja);
			s.textContent = "";
			[...$(origen).options].forEach((o) => s.appendChild(new Option(o.text, o.value)));
			s.value = $(origen).value;
		});
		$("f-hoja").hidden = false;
		$("f-velo").hidden = false;
		$("f-icono").setAttribute("aria-expanded", "true");
		$("fh-tipo").focus();
	}
	function cerrarHojaFiltros() {
		$("f-hoja").hidden = true;
		$("f-velo").hidden = true;
		$("f-icono").setAttribute("aria-expanded", "false");
		if (filtrosDisparador && filtrosDisparador.isConnected) filtrosDisparador.focus();
		filtrosDisparador = null;
	}
	$("f-icono").addEventListener("click", () => ($("f-hoja").hidden ? abrirHojaFiltros() : cerrarHojaFiltros()));
	$("f-velo").addEventListener("click", cerrarHojaFiltros);
	$("fh-aplicar").addEventListener("click", () => {
		CAMPOS_FILTRO.forEach(([origen, hoja]) => {
			if ($(origen).value !== $(hoja).value) { $(origen).value = $(hoja).value; $(origen).dispatchEvent(new Event("change", { bubbles: true })); }
		});
		cerrarHojaFiltros();
		contarFiltros();
	});
	$("fh-limpiar").addEventListener("click", () => { $("btn-limpiar").click(); cerrarHojaFiltros(); });
	document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("f-hoja").hidden) cerrarHojaFiltros(); });
	CAMPOS_FILTRO.forEach(([origen]) => $(origen).addEventListener("change", contarFiltros));
	contarFiltros();

	// ---------- Detalle ----------
	function grupoActual() {
		return agrupar(reportes.filter((r) => r.bebedero_id === grupoAbierto))[0] || null;
	}

	function abrirDetalle(id, disparador = document.activeElement) {
		detalleDisparador = disparador;
		grupoAbierto = id;
		mostrarAviso("dr-status", "");
		pintarDetalle();
		$("velo").hidden = false;
		$("drawer").hidden = false;
		$("dr-cerrar").focus();
	}

	function cerrarDetalle(restaurarFoco = true) {
		const id = grupoAbierto;
		grupoAbierto = null;
		$("velo").hidden = true;
		$("drawer").hidden = true;
		mostrarAviso("dr-error", "");
		mostrarAviso("dr-status", "");
		if (restaurarFoco) {
			let destino = detalleDisparador;
			if ((!destino || !destino.isConnected) && id !== null) {
				destino = [...document.querySelectorAll(".fila.dato")].find((fila) => fila.dataset.bebederoId === String(id));
			}
			if (!destino || !destino.isConnected) destino = $("f-buscar");
			if (destino && destino.isConnected) destino.focus();
		}
		detalleDisparador = null;
	}
	$("velo").addEventListener("click", cerrarDetalle);
	$("dr-cerrar").addEventListener("click", cerrarDetalle);
	document.addEventListener("keydown", (e) => {
		if (e.key !== "Escape") return;
		if (!$("dlg-velo").hidden) cerrarDialogo(); else if (!$("drawer").hidden) cerrarDetalle();
	});

	// Qué tan grave es un problema, para destacar el peor de un punto.
	function gravedad(estado) {
		const t = String(estado || "").toLowerCase();
		if (/fuera|no.sale/.test(t)) return 4;
		if (/fuga/.test(t)) return 3;
		if (/da[ñn]o|vandal/.test(t)) return 2;
		return 1;
	}

	// Duración corta: "3 días", "11 h", "20 min".
	function duracion(fecha) {
		const min = Math.max(1, Math.round((Date.now() - new Date(fecha).getTime()) / 60000));
		if (min < 60) return `${min} min`;
		const h = Math.round(min / 60);
		if (h < 24) return `${h} h`;
		const d = Math.round(h / 24);
		return `${d} ${d === 1 ? "día" : "días"}`;
	}

	function dato(valor, texto, clase) {
		const d = el("div", "dr-dato");
		d.append(el("b", clase || "", valor), el("span", "", texto));
		return d;
	}

	function pintarResumen_detalle(g, abiertosG) {
		const caja = $("dr-resumen");
		caja.textContent = "";
		const n = abiertosG.length;
		caja.appendChild(dato(String(n), n === 1 ? "reporte abierto" : "reportes abiertos"));
		if (!n) {
			caja.append(dato("—", "el más antiguo"), dato("—", "el más grave"));
			return;
		}
		const viejo = abiertosG[0];
		const mucho = Date.now() - new Date(viejo.createdAt) > 2 * DIA;
		caja.appendChild(dato(duracion(viejo.createdAt), "el más antiguo", mucho ? "rojo" : ""));
		const grave = abiertosG.reduce((a, r) => (gravedad(r.estado) > gravedad(a.estado) ? r : a), abiertosG[0]);
		caja.appendChild(dato(problemaTxt(grave.estado), "el más grave", gravedad(grave.estado) >= 4 ? "rojo chico" : "chico"));
	}

	function tarjetaReporte(r, numero, total) {
		const abierto = esAbierto(r);
		const viejo = abierto && Date.now() - new Date(r.createdAt) > 2 * DIA;
		const color = !abierto ? "verde" : r.tipo === "REVISION" ? "azul" : viejo ? "rojo" : "naranja";

		const fila = el("div", "tl-rep");
		const linea = el("div", "tl-linea");
		linea.appendChild(el("i", `tl-punto ${color}`));
		if (numero < total) linea.appendChild(el("span", "tl-trazo"));

		const tarjeta = el("div", "tl-tarjeta");
		const tipo = el("div", "tl-tipo");
		tipo.appendChild(el("b", "", problemaTxt(r.estado)));
		tipo.appendChild(el("span", "esp"));
		if (r.tipo !== "PENDIENTE") tipo.appendChild(pill(CLASE_FLUJO[r.tipo] || "pendiente", FLUJO[r.tipo] || r.tipo));
		tipo.appendChild(el("small", "", `#${numero}`));
		tarjeta.appendChild(tipo);
		tarjeta.appendChild(el("p", `tl-hora${viejo ? " rojo" : ""}`, `${hace(r.createdAt)} · ${fechaCorta(r.createdAt)}`));

		const cont = el("div", "tl-cont");
		if (r.foto_url) {
			const foto = el("a", "tl-foto");
			foto.href = r.foto_url; foto.target = "_blank"; foto.rel = "noopener";
			foto.style.backgroundImage = `url("${r.foto_url}")`;
			foto.setAttribute("aria-label", "Ver la foto del reporte");
			cont.appendChild(foto);
		}
		const texto = el("div", "tl-texto");
		texto.appendChild(el("p", "", r.observacion ? `“${r.observacion}”` : "Sin comentario"));
		const contacto = r.tiene_correo ? `${r.correo_reporte || "Correo oculto"} (quiere aviso)` : "Anónimo";
		texto.appendChild(el("small", "", `${r.foto_url ? "Con foto" : "Sin foto"} · ${contacto}`));
		cont.appendChild(texto);
		tarjeta.appendChild(cont);

		fila.append(linea, tarjeta);
		return fila;
	}

	function pintarFicha(r, cuerpo) {
		cuerpo.appendChild(el("h3", "", "REPORTE"));
		const fila = (k, v, fuerte) => { const f = el("div", "sg-fila"); f.append(el("span", "", k), el("span", fuerte ? "fuerte" : "", v)); cuerpo.appendChild(f); };
		fila("Problema", problemaTxt(r.estado), true);
		fila("Comentario", r.observacion ? `“${r.observacion}”` : "Sin comentario");
		fila("Recibido", `${hace(r.createdAt)[0].toUpperCase()}${hace(r.createdAt).slice(1)} · ${fechaCorta(r.createdAt)}`);
		fila("Contacto", r.tiene_correo ? `${r.correo_reporte || "Correo oculto"} (dejó su correo para el aviso)` : "Anónimo");
	}

	function pintarHistorial(g) {
		const hist = $("dr-hist");
		hist.textContent = "";
		const eventos = [];
		for (const r of g.reportes) {
			eventos.push(["", `Reporte recibido · ${problemaTxt(r.estado)}`, r.createdAt]);
			if (r.tipo === "REVISION") eventos.push(["az", "Pasó a En revisión", r.updatedAt]);
			if (r.tipo === "RESUELTO") eventos.push(["vd", "Marcado como resuelto", r.updatedAt]);
		}
		eventos.sort((x, y) => new Date(x[2]) - new Date(y[2]));
		for (const [clase, titulo, fecha] of eventos) {
			const li = el("li"); const d = el("div");
			d.append(el("b", "", titulo), el("small", "", fechaCorta(fecha)));
			li.append(el("i", clase), d); hist.appendChild(li);
		}
	}

	function pintarDetalle() {
		const g = grupoActual();
		if (!g) return cerrarDetalle();
		const b = g.bebedero;
		const abiertosG = g.reportes.filter(esAbierto);
		const estado = estadoGrupo(g);

		$("dr-titulo").textContent = b.codigo || `Punto #${g.id}`;
		$("dr-sub").textContent = `${esBano(b) ? "Baño" : "Bebedero"} · ${nombrePabellon(b)}`;

		const [tp, cp] = claseEstadoPunto(b);
		const est = $("dr-estados");
		est.textContent = "";
		est.append(pill(CLASE_FLUJO[estado], FLUJO[estado]), pill(`punto ${cp}`, tp));
		const estadoCatalogado = Boolean(PUNTO[b.estado]);
		const estadoPuntoValido = estadoCargaVerificado && estadoCatalogado;

		// Un solo reporte: ficha con foto grande e historial. Varios: resumen + línea de tiempo.
		const unico = g.reportes.length === 1;
		$("dr-resumen").hidden = unico;
		$("dr-hist-bloque").hidden = !unico;
		const foto = $("dr-foto");
		const conFoto = unico && g.reportes[0].foto_url;
		foto.hidden = !conFoto;
		if (conFoto) { foto.style.backgroundImage = `url("${conFoto}")`; foto.href = conFoto; }

		const cuerpo = $("dr-reportes");
		cuerpo.textContent = "";
		if (unico) {
			pintarFicha(g.reportes[0], cuerpo);
			pintarHistorial(g);
		} else {
			pintarResumen_detalle(g, abiertosG);
			const enc = el("div", "tl-enc");
			enc.append(el("h3", "", `REPORTES DE ESTE PUNTO (${g.reportes.length})`), el("small", "", "Más antiguo primero"));
			cuerpo.appendChild(enc);
			g.reportes.forEach((r, i) => cuerpo.appendChild(tarjetaReporte(r, i + 1, g.reportes.length)));
		}

		$("dr-pabellon").textContent = nombrePabellon(b);
		$("dr-mapa").href = `bebederos.html?punto=${g.id}`;
		$("dr-pin").hidden = !estadoPuntoValido;
		if (estadoPuntoValido) {
			const clase = b.estado === "FUERA DE SERVICIO" ? "fuera" : b.estado === "MANTENIMIENTO" ? "mantenimiento" : "funciona";
			$("dr-pin").src = `assets/pin-${esBano(b) ? "bano" : "bebedero"}-${clase}.svg`;
		}

		const sel = $("dr-estado-punto");
		[...sel.options].forEach((o) => { o.dataset.actual = o.value === b.estado ? "1" : "0"; });
		sel.value = "";
		sel.disabled = !estadoPuntoValido;
		$("dr-revision").hidden = !g.reportes.some((r) => r.tipo === "PENDIENTE");
		$("dr-revision").disabled = !estadoPuntoValido;
		const resolver = $("dr-resolver");
		resolver.hidden = abiertosG.length === 0;
		resolver.disabled = !estadoPuntoValido;
		resolver.textContent = abiertosG.length > 1 ? `Marcar resueltos (${abiertosG.length})` : "Marcar resuelto";
		$("dr-recargar").hidden = estadoPuntoValido;
		mostrarAviso("dr-error", estadoPuntoValido
			? ""
			: estadoCatalogado
				? "No se pudo validar el estado operativo. Las acciones están bloqueadas; recarga los datos antes de continuar."
				: "El estado operativo no es reconocido. Las acciones están bloqueadas; recarga los datos antes de continuar.");
	}

	$("dr-estado-punto").addEventListener("change", async (e) => {
		const g = grupoActual(); if (!g) return;
		const sel = e.target;
		sel.disabled = true; mostrarAviso("dr-error", ""); mostrarAviso("dr-status", "Guardando estado del punto…");
		try {
			await api(`/api/v1/bebederos/${g.id}`, { method: "PUT", body: JSON.stringify({ estado: sel.value }) });
			const confirmado = await cargar();
			mostrarAviso("dr-status", confirmado
				? "Estado del punto guardado y confirmado."
				: "Estado guardado, pero no se pudo verificar. Reintenta la carga.");
		} catch (err) {
			sel.value = "";
			mostrarAviso("dr-status", "");
			if (err.message !== "Sesión expirada") mostrarAviso("dr-error", `No se pudo cambiar el estado del punto. ${err.message}`);
		} finally {
			const actual = grupoActual();
			sel.disabled = !actual || !PUNTO[actual.bebedero.estado];
		}
	});

	$("dr-recargar").addEventListener("click", async () => {
		const btn = $("dr-recargar");
		btn.disabled = true;
		btn.textContent = "Recargando…";
		mostrarAviso("dr-status", "Recargando los datos del punto…");
		const confirmado = await cargar();
		if (token()) mostrarAviso("dr-status", confirmado ? "Datos recargados desde el servidor." : "No se pudo verificar el estado. Reintenta la carga.");
		btn.disabled = false;
		btn.textContent = "Recargar datos";
	});

	async function actualizarReportesEnGrupo(ids, tipo) {
		const resultados = await Promise.allSettled(ids.map((id) =>
			api(`/api/v1/reportes/${id}`, { method: "PUT", body: JSON.stringify({ tipo }) })
		));
		if (!token()) return { sesionExpirada: true, guardados: [], fallidos: [], confirmado: false };

		const guardados = [];
		const fallidos = [];
		let sinAviso = 0;
		resultados.forEach((resultado, indice) => {
			if (resultado.status === "fulfilled") {
				guardados.push(ids[indice]);
				if (resultado.value.data?.aviso_enviado === false) sinAviso += 1;
			}
			else fallidos.push({ id: ids[indice], mensaje: resultado.reason && resultado.reason.message ? resultado.reason.message : "Error inesperado" });
		});
		return { sesionExpirada: false, guardados, fallidos, sinAviso };
	}

	$("dr-revision").addEventListener("click", async () => {
		const g = grupoActual(); if (!g) return;
		const ids = g.reportes.filter((r) => r.tipo === "PENDIENTE").map((r) => r.id);
		const btn = $("dr-revision"); btn.disabled = true; btn.textContent = "Guardando…";
		mostrarAviso("dr-error", ""); mostrarAviso("dr-status", `Guardando ${ids.length} reportes en revisión…`);
		try {
			const resultado = await actualizarReportesEnGrupo(ids, "REVISION");
			if (resultado.sesionExpirada) return;
			const confirmado = await cargar();
			const resumen = `Se guardaron ${resultado.guardados.length} de ${ids.length} reportes en revisión.`;
			if (resultado.fallidos.length) {
				const detalle = resultado.fallidos.map((item) => `#${item.id} (${item.mensaje})`).join(", ");
				mostrarAviso("dr-error", `${resumen} Fallaron: ${detalle}.${confirmado ? "" : " No se pudo confirmar la recarga; reintenta."}`);
				mostrarAviso("dr-status", "");
			} else {
				mostrarAviso("dr-status", confirmado ? resumen : `${resumen} No se pudo verificar la recarga; reintenta.`);
			}
		} catch (err) {
			if (err.message !== "Sesión expirada") mostrarAviso("dr-error", `No se pudo actualizar. ${err.message}`);
		} finally {
			const actual = grupoActual();
			btn.disabled = !actual || !PUNTO[actual.bebedero.estado] || !actual.reportes.some((r) => r.tipo === "PENDIENTE");
			btn.textContent = "Pasar a En revisión";
		}
	});

	// ---------- Diálogo: marcar resuelto ----------
	$("dr-resolver").addEventListener("click", () => {
		const g = grupoActual(); if (!g) return;
		const abiertosG = g.reportes.filter(esAbierto);
		const codigo = g.bebedero.codigo || `Punto #${g.id}`;
		const varios = abiertosG.length > 1;
		$("dlg-titulo").textContent = varios ? `¿Resolver los ${abiertosG.length} reportes de ${codigo}?` : "¿Marcar como resuelto?";
		$("dlg-texto").textContent = varios
			? "Se cerrarán todos los reportes abiertos de este punto."
			: `El reporte de ${codigo} pasará a Resuelto.`;
		const lista = $("dlg-lista");
		lista.textContent = "";
		if (varios) abiertosG.forEach((r) => { const li = el("li"); li.append(el("b", "", problemaTxt(r.estado)), el("span", "", ` · ${hace(r.createdAt)}`)); lista.appendChild(li); });
		lista.hidden = !varios;
		$("dlg-estado").value = g.bebedero.estado;
		dialogoDisparador = document.activeElement;
		mostrarAviso("dlg-error", "");
		mostrarAviso("dlg-status", "");
		$("dlg-ok").textContent = varios ? "Sí, resolver todos" : "Sí, marcar resuelto";
		$("dlg-velo").hidden = false;
		$("dlg-ok").focus();
	});

	function cerrarDialogo(restaurarFoco = true) {
		$("dlg-velo").hidden = true;
		if (restaurarFoco) {
			if (dialogoDisparador && dialogoDisparador.isConnected && !dialogoDisparador.hidden) dialogoDisparador.focus();
			else if (!$("drawer").hidden) $("dr-cerrar").focus();
		}
		dialogoDisparador = null;
	}
	$("dlg-cancelar").addEventListener("click", cerrarDialogo);
	$("dlg-velo").addEventListener("click", (e) => { if (e.target === $("dlg-velo")) cerrarDialogo(); });

	$("dlg-ok").addEventListener("click", async () => {
		const g = grupoActual(); if (!g) return cerrarDialogo();
		const ids = g.reportes.filter(esAbierto).map((r) => r.id);
		const estadoPunto = $("dlg-estado").value;
		const btn = $("dlg-ok"); btn.disabled = true; btn.textContent = "Guardando…";
		mostrarAviso("dlg-error", ""); mostrarAviso("dlg-status", `Guardando ${ids.length} reportes…`);
		try {
			const resultado = await actualizarReportesEnGrupo(ids, "RESUELTO");
			if (resultado.sesionExpirada) return;

			let errorEstadoPunto = "";
			if (!resultado.fallidos.length && resultado.guardados.length && g.bebedero.estado !== estadoPunto) {
				try {
					await api(`/api/v1/bebederos/${g.id}`, { method: "PUT", body: JSON.stringify({ estado: estadoPunto }) });
				} catch (err) {
					if (err.message === "Sesión expirada") return;
					errorEstadoPunto = err.message;
				}
			}
			const confirmado = await cargar();
			cerrarDialogo();
			if (resultado.fallidos.length) {
				const detalle = resultado.fallidos.map((item) => `#${item.id} (${item.mensaje})`).join(", ");
				mostrarAviso("dr-error", `Se guardaron ${resultado.guardados.length} de ${ids.length} reportes. Fallaron: ${detalle}.${confirmado ? "" : " No se pudo confirmar la recarga; reintenta."}`);
				mostrarAviso("dr-status", "");
			} else if (errorEstadoPunto) {
				mostrarAviso("dr-error", `Se resolvieron ${resultado.guardados.length} reportes, pero no se pudo actualizar el estado del punto: ${errorEstadoPunto}`);
				mostrarAviso("dr-status", confirmado ? "Los reportes se recargaron desde el servidor." : "No se pudo confirmar la recarga.");
			} else {
				mostrarAviso("dr-status", confirmado
					? `Se resolvieron ${resultado.guardados.length} reportes y se recargaron los datos.`
					: `Se resolvieron ${resultado.guardados.length} reportes, pero no se pudo verificar la recarga.`);
				if (resultado.sinAviso) mostrarAviso("dr-error", `No se pudo enviar el aviso por correo de ${resultado.sinAviso} reportes.`);
			}
		} catch (err) {
			if (err.message !== "Sesión expirada") mostrarAviso("dlg-error", `No se pudo guardar. ${err.message}`);
		} finally { btn.disabled = false; btn.textContent = ids.length > 1 ? "Sí, resolver todos" : "Sí, marcar resuelto"; }
	});

	// ---------- Usuarios (solo ADMIN) ----------
	function irA(seccion) {
		if (seccion === "usuarios" && !esAdmin()) seccion = "reportes";
		if (seccion !== "usuarios" && seccion !== "dashboard") seccion = "reportes";
		paginadorReportes.reiniciar();
		paginadorUsuarios.reiniciar();
		for (const s of ["reportes", "dashboard", "usuarios"]) {
			$(`vista-${s}`).hidden = s !== seccion;
			$(`nav-${s}`).classList.toggle("activa", s === seccion);
			if (s === seccion) $(`nav-${s}`).setAttribute("aria-current", "page"); else $(`nav-${s}`).removeAttribute("aria-current");
		}
		$("nav-bebederos").classList.remove("activa");
		$("nav-bebederos").removeAttribute("aria-current");
		if (seccion === "usuarios") cargarUsuarios();
		if (seccion === "dashboard" && window.KDA_DASH) window.KDA_DASH.abrir();
	}
	// Lo que necesita dashboard.js (se carga después de este archivo).
	window.KDA_ADMIN = { api, traerTodos, nombrePabellon, problemaTxt, hace, irA, mensajeVolumen };
	$("nav-reportes").addEventListener("click", (e) => { e.preventDefault(); history.replaceState(null, "", "#reportes"); irA("reportes"); });
	$("nav-dashboard").addEventListener("click", (e) => { e.preventDefault(); history.replaceState(null, "", "#dashboard"); irA("dashboard"); });
	$("nav-usuarios").addEventListener("click", (e) => { e.preventDefault(); history.replaceState(null, "", "#usuarios"); irA("usuarios"); });

	const ROL_TXT = { ADMIN: "Administrador", USER: "Mantenimiento" };

	function mensajeErrorEliminacion(error) {
		if (error.status === 400) return error.message || "El servidor rechazó la eliminación. No se puede eliminar la cuenta activa.";
		if (error.status === 403) return "No tienes permiso para eliminar cuentas de usuario.";
		if (error.status === 404) return "La cuenta ya no existe o ya fue eliminada. Actualiza la lista.";
		if (error.status === 409) return `No se pudo eliminar la cuenta por un conflicto. ${error.message}`;
		if (error.status) return `No se pudo eliminar la cuenta (HTTP ${error.status}). ${error.message}`;
		return `No se pudo conectar con el servidor. ${error.message}`;
	}

	async function eliminarUsuario(usuario, disparador) {
		if (usuario.correo.toLowerCase() === (sessionStorage.getItem(CLAVE_CORREO) || "").toLowerCase()) {
			mostrarAviso("aviso-usuarios", "No puedes eliminar la cuenta de tu sesión actual.");
			return;
		}
		if (typeof window.confirmarAccion !== "function") {
			mostrarAviso("aviso-usuarios", "No se pudo abrir la confirmación de eliminación. Recarga la página e inténtalo de nuevo.");
			return;
		}

		let confirmado;
		try {
			confirmado = await window.confirmarAccion({
				titulo: "Eliminar cuenta",
				mensaje: `¿Seguro que quieres realizar esta acción?\n\nSe eliminará la cuenta ${usuario.correo}.\nRol: ${ROL_TXT[usuario.role] || usuario.role}.`
			});
		} catch (error) {
			mostrarAviso("aviso-usuarios", `No se pudo abrir la confirmación de eliminación. ${error.message}`);
			return;
		}
		if (!confirmado) return;
		const textoOriginal = disparador.textContent;
		disparador.disabled = true;
		disparador.textContent = "Eliminando…";
		mostrarAviso("aviso-usuarios", "");
		$("ok-usuarios").textContent = `Eliminando la cuenta ${usuario.correo}…`;
		$("ok-usuarios").hidden = false;
		let restaurarFoco = false;
		try {
			await api(`/api/v1/users/${usuario.id}`, { method: "DELETE" });
			const recargado = await cargarUsuarios();
			$("ok-usuarios").textContent = recargado
				? `Cuenta eliminada: ${usuario.correo}`
				: `Cuenta eliminada: ${usuario.correo}. No se pudo actualizar la lista; vuelve a cargarla.`;
			$("ok-usuarios").hidden = false;
			if (recargado) {
				const siguienteControl = $("filas-usuarios").querySelector("button:not(:disabled)");
				(siguienteControl || $("u-nueva")).focus();
			} else if (disparador && disparador.isConnected) {
				restaurarFoco = true;
			}
		} catch (err) {
			$("ok-usuarios").hidden = true;
			if (err.message !== "Sesión expirada") mostrarAviso("aviso-usuarios", mensajeErrorEliminacion(err));
			restaurarFoco = true;
		} finally {
			if (disparador && disparador.isConnected) {
				disparador.disabled = false;
				disparador.textContent = textoOriginal;
				if (restaurarFoco && token()) disparador.focus();
			}
		}
	}

	function pintarUsuarios() {
		const cont = $("filas-usuarios");
		const pagina = paginadorUsuarios.actualizar(usuarios.length);
		cont.replaceChildren(...usuarios.slice(pagina.inicio, pagina.fin).map((u) => {
			const fila = el("div", "fila dato usr-fila");
			fila.dataset.userId = String(u.id);
			const acciones = el("div", "usr-acciones");
			const editar = el("button", "btn-editar", "Editar");
			editar.type = "button";
			editar.setAttribute("aria-label", `Editar cuenta ${u.correo}`);
			editar.addEventListener("click", () => abrirEdicion(u, editar));
			const quitar = el("button", "btn-quitar", "Eliminar");
			quitar.type = "button";
			const propia = u.correo.toLowerCase() === (sessionStorage.getItem(CLAVE_CORREO) || "").toLowerCase();
			quitar.disabled = propia;
			quitar.title = propia ? "No puedes eliminar la cuenta de tu sesión actual." : `Eliminar cuenta ${u.correo}`;
			quitar.setAttribute("aria-label", propia ? "No puedes eliminar tu propia cuenta" : `Eliminar cuenta ${u.correo}`);
			quitar.addEventListener("click", () => eliminarUsuario(u, quitar));
			acciones.append(editar, quitar);
			fila.append(
				el("b", "", u.correo),
				el("span", "", ROL_TXT[u.role] || u.role),
				el("span", "", u.latest_login ? fechaCorta(u.latest_login) : "Nunca"),
				acciones
			);
			return fila;
		}));
	}

	paginadorUsuarios = window.crearPaginador($("paginacion-usuarios"), "usuarios", 10, pintarUsuarios);

	async function cargarUsuarios() {
		mostrarAviso("aviso-usuarios", "");
		try {
			const { data } = await api("/api/v1/users");
			usuarios = data || [];
			pintarUsuarios();
			return true;
		} catch (err) {
			if (err.message !== "Sesión expirada") mostrarAviso("aviso-usuarios", err.message);
			return false;
		}
	}

	// Alta de cuenta en un diálogo.
	function verPassAlta(ver) {
		$("u-password").type = ver ? "text" : "password";
		$("u-ver-pass").textContent = ver ? "Ocultar" : "Mostrar";
		$("u-ver-pass").setAttribute("aria-pressed", String(ver));
	}
	$("u-ver-pass").addEventListener("click", () => {
		verPassAlta($("u-password").type === "password");
		$("u-password").focus();
	});

	function abrirAlta() {
		altaDisparador = document.activeElement;
		usuarioEditando = null;
		$("form-usuario").reset();
		$("usr-titulo").textContent = "Nueva cuenta";
		$("u-password-label").textContent = "Contraseña (mín. 8)";
		$("u-password").required = true;
		$("u-crear").textContent = "Crear cuenta";
		$("u-rol").disabled = false;
		$("u-rol-ayuda").hidden = true;
		verPassAlta(false);
		$("u-rol").dispatchEvent(new Event("change", { bubbles: true }));
		mostrarAviso("u-error", "");
		$("usr-velo").hidden = false;
		$("u-correo").focus();
	}
	function abrirEdicion(usuario, disparador) {
		altaDisparador = disparador;
		usuarioEditando = usuario;
		$("form-usuario").reset();
		$("usr-titulo").textContent = "Editar cuenta";
		$("u-correo").value = usuario.correo;
		$("u-password-label").textContent = "Nueva contraseña (opcional; mín. 8)";
		$("u-password").required = false;
		$("u-crear").textContent = "Guardar cambios";
		$("u-rol").value = usuario.role;
		const propia = usuario.correo === sessionStorage.getItem(CLAVE_CORREO);
		$("u-rol").disabled = propia;
		$("u-rol-ayuda").hidden = !propia;
		verPassAlta(false);
		mostrarAviso("u-error", "");
		$("usr-velo").hidden = false;
		$("u-correo").focus();
	}
	function cerrarAlta(restaurarFoco = true) {
		$("usr-velo").hidden = true;
		if (restaurarFoco && altaDisparador && altaDisparador.isConnected) altaDisparador.focus();
		altaDisparador = null;
		usuarioEditando = null;
		$("u-rol").disabled = false;
		$("u-rol-ayuda").hidden = true;
		$("u-password").required = false;
	}
	$("u-nueva").addEventListener("click", abrirAlta);
	$("u-cancelar").addEventListener("click", cerrarAlta);
	$("usr-velo").addEventListener("click", (e) => { if (e.target === $("usr-velo")) cerrarAlta(); });
	document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("usr-velo").hidden) cerrarAlta(); });

	$("form-usuario").addEventListener("submit", async (e) => {
		e.preventDefault();
		mostrarAviso("u-error", ""); mostrarAviso("aviso-usuarios", ""); $("ok-usuarios").hidden = true;
		const correo = $("u-correo").value.trim();
		const password = $("u-password").value;
		const editando = usuarioEditando !== null;
		$("u-correo").value = correo;
		if (!correo || !$("u-correo").checkValidity()) return mostrarAviso("u-error", "Escribe un correo válido.");
		if ((!editando && password.length < 8) || (password && password.length < 8)) {
			return mostrarAviso("u-error", "La contraseña debe tener al menos 8 caracteres.");
		}
		const btn = $("u-crear");
		btn.disabled = true;
		try {
			if (editando) {
				const usuario = usuarioEditando;
				const correoAnterior = usuario.correo;
				const cuerpo = { correo, role: $("u-rol").value };
				if (password) cuerpo.password = password;
				await api(`/api/v1/users/${usuario.id}`, { method: "PUT", body: JSON.stringify(cuerpo) });
				if (correoAnterior === sessionStorage.getItem(CLAVE_CORREO)) {
					sessionStorage.setItem(CLAVE_CORREO, correo);
					$("sesion-correo").textContent = correo;
				}
				cerrarAlta();
				$("ok-usuarios").textContent = `Cuenta actualizada: ${correo}`;
				$("ok-usuarios").hidden = false;
				await cargarUsuarios();
				const filaActualizada = [...$("filas-usuarios").querySelectorAll("[data-user-id]")]
					.find((fila) => fila.dataset.userId === String(usuario.id));
				const controlEditar = filaActualizada && filaActualizada.querySelector(".btn-editar");
				(controlEditar || $("u-nueva")).focus();
			} else {
				await api("/api/v1/auth/sign-up", { method: "POST", body: JSON.stringify({ correo, password, role: $("u-rol").value }) });
				cerrarAlta();
				$("ok-usuarios").textContent = `Cuenta creada: ${correo}`;
				$("ok-usuarios").hidden = false;
				cargarUsuarios();
			}
		} catch (err) {
			if (err.message !== "Sesión expirada") mostrarAviso("u-error", err.message);
		} finally {
			btn.disabled = false;
			btn.textContent = usuarioEditando ? "Guardar cambios" : "Crear cuenta";
		}
	});

	// ---------- Arranque ----------
	if (token()) {
		entrarUI(sessionStorage.getItem(CLAVE_CORREO));
		// "Ver reportes de este punto" (mapa de Bebederos) deja el código para buscarlo aquí.
		const buscar = sessionStorage.getItem("kda_buscar");
		sessionStorage.removeItem("kda_buscar");
		cargar().then(() => {
			if (!buscar) return;
			$("f-buscar").value = buscar;
			$("f-fecha").value = "";
			$("f-fecha").dispatchEvent(new Event("change", { bubbles: true }));
			$("f-buscar").dispatchEvent(new Event("input", { bubbles: true }));
		});
	}
	window.addEventListener("hashchange", () => { if (token()) irA(location.hash.slice(1)); });
})();
