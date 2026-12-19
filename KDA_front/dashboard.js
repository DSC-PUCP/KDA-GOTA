// Dashboard de mantenimiento: indicadores, gráfico semanal y rankings.
// Todo se calcula en el navegador con los datos que ya expone el API
// (/reportes y /bebederos); no hay endpoints nuevos.
(function () {
	"use strict";

	const A = window.KDA_ADMIN; // helpers que expone admin.js
	if (!A) return;
	const $ = (id) => document.getElementById(id);
	const DIA = 86400000;
	const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

	let reportes = [];
	let puntos = [];
	let cargado = false;
	let actualizado = null;
	let periodo;
	let popDisparador = null;
	const filtros = { pabellon: "", tipo: "" };

	// ---------- Fechas ----------
	const inicioDia = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
	const finDia = (d) => { const x = new Date(d); x.setHours(23, 59, 59, 999); return x; };
	const diaMes = (d) => `${d.getDate()} ${MESES[d.getMonth()]}`;
	const dmaTxt = (d) => `${diaMes(d)} ${d.getFullYear()}`;
	const isoLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
	const desdeIso = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };

	function rangoTxt(p) {
		if (p.clave === "todo") return "desde el primer reporte";
		const a = p.desde, b = p.hasta;
		if (a.getFullYear() === b.getFullYear()) {
			return a.getMonth() === b.getMonth()
				? `${a.getDate()} – ${dmaTxt(b)}`
				: `${diaMes(a)} – ${dmaTxt(b)}`;
		}
		return `${dmaTxt(a)} – ${dmaTxt(b)}`;
	}

	function cicloActual(hoy) {
		// Ciclo 1: marzo–julio. Ciclo 2: agosto–diciembre. Enero y febrero: vacaciones (cuentan al ciclo 2 previo).
		const m = hoy.getMonth(), y = hoy.getFullYear();
		if (m >= 2 && m <= 6) return { n: 1, desde: new Date(y, 2, 1), y };
		if (m >= 7) return { n: 2, desde: new Date(y, 7, 1), y };
		return { n: 2, desde: new Date(y - 1, 7, 1), y: y - 1 };
	}

	function periodoPreset(clave) {
		const hoy = new Date();
		const hasta = finDia(hoy);
		const base = { clave, hasta };
		if (clave === "7d") return { ...base, desde: inicioDia(new Date(hoy.getTime() - 7 * DIA)), nombre: "Últimos 7 días", corto: "estos 7 días", largo: "los últimos 7 días" };
		if (clave === "30d") return { ...base, desde: inicioDia(new Date(hoy.getTime() - 30 * DIA)), nombre: "Últimos 30 días", corto: "estos 30 días", largo: "los últimos 30 días" };
		if (clave === "ciclo") {
			const c = cicloActual(hoy);
			return { ...base, desde: c.desde, nombre: `Este ciclo (${c.y}-${c.n})`, corto: "este ciclo", largo: "este ciclo" };
		}
		if (clave === "todo") return { ...base, desde: new Date(2000, 0, 1), nombre: "Todo el historial", corto: "el historial", largo: "todo el historial" };
		const d = new Date(hoy); d.setMonth(d.getMonth() - 3);
		return { ...base, clave: "3m", desde: inicioDia(d), nombre: "Últimos 3 meses", corto: "estos 3 meses", largo: "los últimos 3 meses" };
	}

	const PREVIO = { "7d": "los 7 días anteriores", "30d": "los 30 días anteriores", "3m": "los 3 meses anteriores" };
	periodo = periodoPreset("3m");

	// ---------- Datos ----------
	async function cargar() {
		estado("cargando");
		try {
			const [rs, ps] = await Promise.all([A.traerTodos(), A.api("/api/v1/bebederos")]);
			reportes = rs;
			puntos = (ps && ps.data) || [];
			cargado = true;
			actualizado = new Date();
			armarPabellones();
			pintar();
		} catch (err) {
			if (err.message === "Sesión expirada") return;
			console.error("Dashboard:", err);
			estado("error");
		}
	}

	function estado(cual) {
		// Mensaje de estado en la barra de filtros (y en el subtítulo del celular).
		const msg = cual === "cargando" ? "Cargando datos…" : cual === "error" ? "No se pudo actualizar" : "";
		if (msg) { $("d-actualizado").textContent = msg; $("d-sub-act").textContent = msg; }
		const avisoVolumen = $("dash-aviso-volumen");
		avisoVolumen.textContent = A.mensajeVolumen();
		avisoVolumen.hidden = cual === "cargando" || !avisoVolumen.textContent;
		$("dash-cargando").hidden = cual !== "cargando";
		$("dash-error").hidden = cual !== "error";
		$("dash-contenido").hidden = cual !== "listo" && cual !== "vacio";
		$("dash-vacio").hidden = cual !== "vacio";
		$("dash-graficos").hidden = cual !== "listo";
	}

	function armarPabellones() {
		const sel = $("d-pabellon");
		const nombres = new Set(puntos.map((p) => (p.pabellon && p.pabellon.nombre) || "").filter(Boolean));
		reportes.forEach((r) => nombres.add(A.nombrePabellon(r.bebedero)));
		nombres.delete("Sin pabellón");
		const actual = filtros.pabellon;
		sel.textContent = "";
		sel.appendChild(new Option("Todos", ""));
		[...nombres].sort((a, b) => a.localeCompare(b, "es")).forEach((n) => sel.appendChild(new Option(n, n)));
		sel.value = [...sel.options].some((o) => o.value === actual) ? actual : "";
		filtros.pabellon = sel.value;
	}

	const esBanoPunto = (p) => /^BA[ÑN]/i.test((p && p.codigo) || "");
	const pabellonDe = (p) => (p && p.pabellon && p.pabellon.nombre) || "Sin pabellón";

	function pasa(b) {
		if (filtros.pabellon && pabellonDe(b) !== filtros.pabellon) return false;
		if (filtros.tipo === "bano" && !esBanoPunto(b)) return false;
		if (filtros.tipo === "bebedero" && esBanoPunto(b)) return false;
		return true;
	}

	// ---------- Utilidades de formato ----------
	const num = (n) => String(n);
	const pct = (n, total) => (total ? Math.round((n / total) * 100) : 0);
	const dec = (n) => (Math.round(n * 10) / 10).toString().replace(".", ",");

	function duracion(ms) {
		const d = ms / DIA;
		if (d >= 1) return `${dec(d)} ${Math.round(d * 10) / 10 === 1 ? "día" : "días"}`;
		const h = ms / 3600000;
		if (h >= 1) return `${Math.round(h)} h`;
		return `${Math.max(1, Math.round(ms / 60000))} min`;
	}

	function el(tag, clase, texto) {
		const e = document.createElement(tag);
		if (clase) e.className = clase;
		if (texto !== undefined) e.textContent = texto;
		return e;
	}

	// ---------- Cálculo ----------
	function calcular() {
		const dentro = (r, p) => { const t = new Date(r.createdAt).getTime(); return t >= p.desde.getTime() && t <= p.hasta.getTime(); };
		const base = reportes.filter((r) => pasa(r.bebedero));
		const actuales = base.filter((r) => dentro(r, periodo));

		let previos = null;
		if (periodo.clave !== "todo") {
			const largo = periodo.hasta.getTime() - periodo.desde.getTime();
			const ant = { desde: new Date(periodo.desde.getTime() - largo - 1), hasta: new Date(periodo.desde.getTime() - 1) };
			previos = base.filter((r) => dentro(r, ant));
		}

		const resueltos = actuales.filter((r) => r.tipo === "RESUELTO");
		const tiempos = (lista) => {
			const t = lista.filter((r) => r.tipo === "RESUELTO").map((r) => new Date(r.updatedAt) - new Date(r.createdAt)).filter((x) => x >= 0);
			return t.length ? t.reduce((a, b) => a + b, 0) / t.length : null;
		};

		const pts = puntos.filter(pasa);
		return {
			actuales, previos, resueltos,
			abiertos: actuales.filter((r) => r.tipo !== "RESUELTO"),
			pendientes: actuales.filter((r) => r.tipo === "PENDIENTE").length,
			revision: actuales.filter((r) => r.tipo === "REVISION").length,
			tiempo: tiempos(actuales),
			tiempoPrevio: previos ? tiempos(previos) : null,
			pts,
			fuera: pts.filter((p) => p.estado === "FUERA DE SERVICIO").length,
			mant: pts.filter((p) => p.estado === "MANTENIMIENTO").length,
			funciona: pts.filter((p) => p.estado === "ACTIVO").length,
			desconocido: pts.filter((p) => !["ACTIVO", "MANTENIMIENTO", "FUERA DE SERVICIO"].includes(p.estado)).length
		};
	}

	// ---------- Pintado ----------
	function kpi(id, valor, detalle) {
		$(id).textContent = valor;
		$(`${id}-d`).textContent = detalle;
	}

	function pintar() {
		if (!cargado) return;
		pintarFiltros();
		const c = calcular();
		const n = c.actuales.length;

		// KPIs
		let det;
		if (!n) det = `Sin reportes en ${periodo.corto}`;
		else if (!c.previos) det = "En todo el historial";
		else {
			const dif = n - c.previos.length;
			det = `${dif > 0 ? "+" : dif < 0 ? "−" : ""}${dif === 0 ? "Igual que" : Math.abs(dif)} ${dif === 0 ? "" : "vs. "}${PREVIO[periodo.clave] || "el periodo anterior"}`.replace("  ", " ");
		}
		kpi("k-recibidos", num(n), det);
		kpi("dash-k-abiertos", num(c.abiertos.length), c.abiertos.length ? `${c.pendientes} ${c.pendientes === 1 ? "pendiente" : "pendientes"} · ${c.revision} en revisión` : "Nada pendiente");
		kpi("k-resueltos", num(c.resueltos.length), n ? `${pct(c.resueltos.length, n)} % de los reportes recibidos` : "—");

		if (c.tiempo === null) kpi("k-tiempo", "—", "Sin datos suficientes");
		else {
			let d = "Sin datos del periodo anterior";
			if (c.tiempoPrevio !== null) {
				const dif = c.tiempoPrevio - c.tiempo;
				if (Math.abs(dif) < 3600000) d = "Igual que antes";
				else d = `${duracion(Math.abs(dif))} ${dif > 0 ? "menos" : "más"} que antes`;
			}
			kpi("k-tiempo", duracion(c.tiempo), d);
		}

		const total = c.pts.length;
		const donde = filtros.pabellon ? `del ${filtros.pabellon}` : "";
		let dp;
		if (!total) dp = "Sin puntos con estos filtros";
		else if (!c.fuera && !c.mant && !c.desconocido) dp = filtros.pabellon ? `Todos los puntos ${donde} funcionan` : "Todos los puntos funcionan";
		else {
			const detalles = [];
			if (c.fuera) detalles.push(`${c.fuera} fuera de servicio`);
			if (c.mant) detalles.push(`${c.mant} en mantenimiento`);
			if (c.desconocido) detalles.push(`${c.desconocido} con estado desconocido`);
			dp = detalles.join(" · ");
		}
		kpi("k-fuera", `${c.fuera} de ${total}`, dp);

		$("d-actualizado").textContent = `Actualizado ${actualizado.toDateString() === new Date().toDateString() ? "hoy" : diaMes(actualizado)}, ${actualizado.toLocaleTimeString("es-PE", { hour: "numeric", minute: "2-digit", hour12: true })}`;
		$("d-sub-act").textContent = $("d-actualizado").textContent;

		if (!n) {
			pintarVacio();
			estado("vacio");
			return;
		}
		estado("listo");
		pintarGrafico(c);
		pintarEstados(c);
		pintarBarras("barras-problema", agruparProblemas(c.actuales), 6);
		$("sub-problema").textContent = `${n} ${n === 1 ? "reporte" : "reportes"} en el periodo`;
		pintarBarras("barras-pabellon", agruparPor(c.actuales, (r) => A.nombrePabellon(r.bebedero)), 10);
		pintarTop(c.actuales);
	}

	function pintarFiltros() {
		$("d-fecha-nombre").textContent = periodo.nombre;
		$("d-fecha-rango").textContent = rangoTxt(periodo);
		$("d-pabellon").value = filtros.pabellon;
		$("d-tipo").value = filtros.tipo;
		// Vista celular: un solo botón de filtros con el resumen del periodo.
		$("d-resumen").textContent = `${periodo.nombre} · ${rangoTxt(periodo)}`;
		$("d-sub-periodo").textContent = $("d-resumen").textContent;
		const activos = (filtros.pabellon ? 1 : 0) + (filtros.tipo ? 1 : 0) + (periodo.clave !== "3m" ? 1 : 0);
		$("d-badge").textContent = activos;
		$("d-badge").hidden = !activos;
		$("d-filtros-icono").setAttribute("aria-label", activos ? `Filtros (${activos} activos)` : "Filtros");
	}

	function pintarVacio() {
		const hayFiltros = filtros.pabellon || filtros.tipo || periodo.clave !== "3m";
		const donde = filtros.pabellon ? ` en el ${filtros.pabellon}` : filtros.tipo ? ` en ${filtros.tipo === "bano" ? "los baños" : "los bebederos"}` : "";
		$("dash-vacio-texto").textContent = reportes.length
			? `En ${periodo.largo} nadie reportó problemas${donde}. Prueba con un periodo más largo o con todos los pabellones.`
			: "Todavía no hay reportes. Cuando alguien reporte un problema, aparecerá aquí.";
		$("vacio-limpiar").hidden = !hayFiltros;
		$("vacio-3m").hidden = periodo.clave === "3m" || !reportes.length;
	}

	// ----- Estado (barras apiladas) -----
	function pintarEstados(c) {
		const n = c.actuales.length;
		$("n-reportes").textContent = `${n} ${n === 1 ? "reporte" : "reportes"}`;
		apilada("barra-reportes", [["#f57c00", c.pendientes], ["#1e88e5", c.revision], ["#2e7d32", c.resueltos.length]]);
		fila("e-pend", c.pendientes, n); fila("e-rev", c.revision, n); fila("e-res", c.resueltos.length, n);

		const t = c.pts.length;
		$("n-puntos").textContent = `${t} ${t === 1 ? "punto" : "puntos"}`;
		apilada("barra-puntos", [["#2e7d32", c.funciona], ["#f9a825", c.mant], ["#c62828", c.fuera], ["#607d8b", c.desconocido]]);
		fila("e-func", c.funciona, t); fila("e-mant", c.mant, t); fila("e-fuera", c.fuera, t); fila("e-desconocido", c.desconocido, t);
	}

	function apilada(id, partes) {
		const caja = $(id);
		caja.textContent = "";
		const total = partes.reduce((a, [, v]) => a + v, 0);
		const visibles = partes.filter(([, v]) => v > 0);
		visibles.forEach(([color, v], i) => {
			const s = el("i");
			s.style.flex = `${v} 1 0`;
			s.style.background = color;
			s.style.borderRadius = `${i === 0 ? "4px" : "0"} ${i === visibles.length - 1 ? "4px 4px" : "0 0"} ${i === 0 ? "4px" : "0"}`;
			caja.appendChild(s);
		});
		if (!total) caja.appendChild(Object.assign(el("i"), { style: "flex:1;background:#eef2f6;border-radius:4px" }));
	}

	function fila(id, v, total) { $(id).textContent = `${v}  ·  ${pct(v, total)} %`; }

	// ----- Barras horizontales -----
	function agruparPor(lista, clave) {
		const m = new Map();
		lista.forEach((r) => { const k = clave(r); m.set(k, (m.get(k) || 0) + 1); });
		return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "es"));
	}

	function agruparProblemas(lista) {
		return agruparPor(lista, (r) => A.problemaTxt(r.estado));
	}

	function pintarBarras(id, filas, maximo) {
		const caja = $(id);
		caja.textContent = "";
		let datos = filas;
		if (filas.length > maximo) {
			const resto = filas.slice(maximo - 1).reduce((a, [, v]) => a + v, 0);
			datos = [...filas.slice(0, maximo - 1), ["Otro", resto]];
		}
		const max = Math.max(1, ...datos.map(([, v]) => v));
		datos.forEach(([nombre, v]) => {
			const f = el("div", "bar-fila");
			const barra = el("div", "bar-pista");
			const relleno = el("i");
			relleno.style.width = `${(v / max) * 100}%`;
			barra.appendChild(relleno);
			const etiqueta = el("span", "bar-nombre", nombre);
			etiqueta.title = nombre;
			f.append(etiqueta, barra, el("b", "", String(v)));
			caja.appendChild(f);
		});
	}

	// ----- Puntos con más reportes -----
	function pintarTop(lista) {
		const m = new Map();
		lista.forEach((r) => {
			const g = m.get(r.bebedero_id) || { b: r.bebedero || {}, n: 0, probs: new Map(), ultimo: 0 };
			g.n++;
			g.probs.set(A.problemaTxt(r.estado), (g.probs.get(A.problemaTxt(r.estado)) || 0) + 1);
			g.ultimo = Math.max(g.ultimo, new Date(r.createdAt).getTime());
			m.set(r.bebedero_id, g);
		});
		const top = [...m.values()].sort((a, b) => b.n - a.n || b.ultimo - a.ultimo).slice(0, 5);
		const max = Math.max(1, ...top.map((g) => g.n));
		const caja = $("top-filas");
		caja.textContent = "";
		top.forEach((g, i) => {
			const prob = [...g.probs.entries()].sort((a, b) => b[1] - a[1])[0][0];
			const [textoEst, claseEst] = estadoPunto(g.b.estado);
			const f = el("div", "top-fila");

			const punto = el("div", "top-punto");
			punto.append(el("b", "", g.b.codigo || "Punto"), el("small", "", `${esBanoPunto(g.b) ? "Baño" : "Bebedero"} · ${pabellonDe(g.b)}`));

			const rep = el("div", "top-rep");
			const pista = el("div", "bar-pista chica"); const rel = el("i"); rel.style.width = `${(g.n / max) * 100}%`; pista.appendChild(rel);
			rep.append(pista, el("b", "", String(g.n)), el("span", "solo-cel", g.n === 1 ? "reporte" : "reportes"));

			const hace = A.hace(new Date(g.ultimo));
			f.append(
				el("span", "top-n", String(i + 1)),
				punto,
				rep,
				Object.assign(el("div", "top-prob"), { textContent: prob }),
				Object.assign(el("div", "top-ult"), { textContent: hace }),
				(() => { const d = el("div", "top-est"); d.appendChild(el("span", `pill punto ${claseEst}`, textoEst)); return d; })()
			);
			// En celular la fila es una tarjeta compacta: el detalle va debajo del punto.
			punto.appendChild(el("small", "solo-cel", `${hace} · Más frecuente: ${prob}`));
			caja.appendChild(f);
		});
	}

	function estadoPunto(e) {
		if (e === "FUERA DE SERVICIO") return ["Fuera de servicio", "fuera"];
		if (e === "MANTENIMIENTO") return ["Mantenimiento", "mant"];
		if (e === "ACTIVO") return ["Funciona", "func"];
		return ["Estado desconocido", "desconocido"];
	}

	// ---------- Gráfico de líneas ----------
	function cubetas(c) {
		let desde = periodo.desde, hasta = periodo.hasta;
		if (periodo.clave === "todo") {
			const t = c.actuales.map((r) => new Date(r.createdAt).getTime());
			desde = inicioDia(new Date(Math.min(...t, Date.now())));
		}
		const dias = Math.round((hasta - desde) / DIA);
		const porDia = dias <= 31;
		const paso = porDia ? 1 : 7;
		let ini = inicioDia(desde);
		if (!porDia) { const dow = (ini.getDay() + 6) % 7; ini = new Date(ini.getTime() - dow * DIA); } // lunes
		const lista = [];
		for (let t = ini.getTime(); t <= hasta.getTime(); t += paso * DIA) lista.push({ ini: t, fin: t + paso * DIA, rec: 0, res: 0 });
		const ubicar = (ms) => lista.find((b) => ms >= b.ini && ms < b.fin);
		c.actuales.forEach((r) => {
			const b = ubicar(new Date(r.createdAt).getTime()); if (b) b.rec++;
			if (r.tipo === "RESUELTO") { const q = ubicar(new Date(r.updatedAt).getTime()); if (q) q.res++; }
		});
		return { lista, porDia };
	}

	let datosGrafico = null;

	function pintarGrafico(c) {
		const { lista, porDia } = cubetas(c);
		datosGrafico = { lista, porDia };
		$("sub-tiempo").textContent = porDia ? "Por día" : "Por semana";
		pintarTablaGrafico(lista, porDia);
		dibujarGrafico();
	}

	function pintarTablaGrafico(lista, porDia) {
		const cuerpo = $("grafico-tabla");
		cuerpo.textContent = "";
		lista.forEach((dato) => {
			const fila = el("tr");
			const periodoFila = el("th", "", `${porDia ? "Día" : "Semana"} del ${dmaTxt(new Date(dato.ini))}`);
			periodoFila.scope = "row";
			fila.append(periodoFila, el("td", "", String(dato.rec)), el("td", "", String(dato.res)));
			cuerpo.appendChild(fila);
		});
	}

	function dibujarGrafico() {
		if (!datosGrafico) return;
		const { lista, porDia } = datosGrafico;
		const caja = $("grafico");
		const ancho = Math.max(240, caja.clientWidth);
		const alto = ancho < 420 ? 180 : ancho < 800 ? 200 : 220;
		const pad = { i: 30, d: 12, s: 8, b: 24 };
		const w = ancho - pad.i - pad.d, h = alto - pad.s - pad.b;
		const max = Math.max(1, ...lista.map((b) => Math.max(b.rec, b.res)));
		const paso = Math.max(1, Math.ceil(max / 4));
		const ymax = paso * 4;
		const x = (i) => pad.i + (lista.length === 1 ? w / 2 : (i / (lista.length - 1)) * w);
		const y = (v) => pad.s + h - (v / ymax) * h;
		const NS = "http://www.w3.org/2000/svg";
		const s = (tag, attrs, texto) => { const e = document.createElementNS(NS, tag); Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v)); if (texto !== undefined) e.textContent = texto; return e; };

		const svg = s("svg", { width: ancho, height: alto, viewBox: `0 0 ${ancho} ${alto}`, role: "img", "aria-label": "Reportes recibidos y resueltos en el tiempo" });
		for (let k = 0; k <= 4; k++) {
			const yy = y(k * paso);
			svg.appendChild(s("line", { x1: pad.i, x2: ancho - pad.d, y1: yy, y2: yy, stroke: "#e6ecf2", "stroke-width": 1 }));
			svg.appendChild(s("text", { x: pad.i - 8, y: yy + 4, "text-anchor": "end", fill: "#5b6b7a", "font-size": 12 }, String(k * paso)));
		}
		const cada = Math.max(1, Math.ceil(lista.length / Math.max(2, Math.floor(w / 64))));
		lista.forEach((b, i) => {
			if (i % cada) return;
			svg.appendChild(s("text", { x: x(i), y: alto - 6, "text-anchor": i === 0 ? "start" : "middle", fill: "#5b6b7a", "font-size": 12 }, diaMes(new Date(b.ini))));
		});
		const linea = (clave, color) => {
			const pts = lista.map((b, i) => `${x(i)},${y(b[clave])}`).join(" ");
			svg.appendChild(s("polyline", { points: pts, fill: "none", stroke: color, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }));
			lista.forEach((b, i) => svg.appendChild(s("circle", { cx: x(i), cy: y(b[clave]), r: lista.length > 40 ? 0 : 3, fill: color })));
		};
		linea("rec", "#1e88e5");
		linea("res", "#00897b");

		const guia = s("line", { y1: pad.s, y2: pad.s + h, stroke: "#9aa8b5", "stroke-dasharray": "3 3", visibility: "hidden" });
		svg.appendChild(guia);
		const foco = [s("circle", { r: 5, fill: "#fff", stroke: "#1e88e5", "stroke-width": 2, visibility: "hidden" }), s("circle", { r: 5, fill: "#fff", stroke: "#00897b", "stroke-width": 2, visibility: "hidden" })];
		foco.forEach((f) => svg.appendChild(f));
		caja.querySelector("svg")?.remove();
		caja.prepend(svg);

		const tip = $("grafico-tip");
		const mostrar = (clientX) => {
			const r = svg.getBoundingClientRect();
			const px = clientX - r.left;
			let i = Math.round(((px - pad.i) / w) * (lista.length - 1));
			i = Math.max(0, Math.min(lista.length - 1, lista.length === 1 ? 0 : i));
			const b = lista[i];
			guia.setAttribute("x1", x(i)); guia.setAttribute("x2", x(i)); guia.setAttribute("visibility", "visible");
			foco[0].setAttribute("cx", x(i)); foco[0].setAttribute("cy", y(b.rec)); foco[0].setAttribute("visibility", "visible");
			foco[1].setAttribute("cx", x(i)); foco[1].setAttribute("cy", y(b.res)); foco[1].setAttribute("visibility", "visible");
			tip.querySelector("b").textContent = `${porDia ? "Día del" : "Semana del"} ${diaMes(new Date(b.ini))}`;
			tip.querySelector(".t-rec").textContent = String(b.rec);
			tip.querySelector(".t-res").textContent = String(b.res);
			tip.hidden = false;
			const tw = tip.offsetWidth;
			let left = x(i) + 12;
			if (left + tw > ancho - 4) left = x(i) - tw - 12;
			tip.style.left = `${Math.max(4, left)}px`;
			tip.style.top = `${pad.s + 4}px`;
		};
		const ocultar = () => { guia.setAttribute("visibility", "hidden"); foco.forEach((f) => f.setAttribute("visibility", "hidden")); tip.hidden = true; };
		svg.addEventListener("pointermove", (e) => mostrar(e.clientX));
		svg.addEventListener("pointerdown", (e) => mostrar(e.clientX));
		svg.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") ocultar(); });
	}

	// ---------- Filtros ----------
	$("d-pabellon").addEventListener("change", (e) => { filtros.pabellon = e.target.value; pintar(); });
	$("d-tipo").addEventListener("change", (e) => { filtros.tipo = e.target.value; pintar(); });

	function limpiar() {
		filtros.pabellon = ""; filtros.tipo = ""; periodo = periodoPreset("3m");
		pintar();
	}
	$("d-limpiar").addEventListener("click", limpiar);
	$("vacio-limpiar").addEventListener("click", limpiar);
	$("vacio-3m").addEventListener("click", () => { periodo = periodoPreset("3m"); pintar(); });
	$("dash-reintentar").addEventListener("click", cargar);

	// ----- Selector de fechas -----
	const pop = $("d-fecha-pop");
	const enCelular = () => window.matchMedia("(max-width: 720px)").matches;
	const disparador = () => (enCelular() ? $("d-filtros-icono") : $("d-fecha-btn"));
	function posicionarPop() {
		if (enCelular()) { ["width", "left", "top"].forEach((k) => pop.style.removeProperty(k)); return; }
		const r = $("d-fecha-btn").getBoundingClientRect();
		const ancho = Math.min(300, window.innerWidth - 24);
		pop.style.width = `${ancho}px`;
		pop.style.left = `${Math.max(12, Math.min(r.left, window.innerWidth - ancho - 12))}px`;
		pop.style.top = `${r.bottom + 6}px`;
	}
	function abrirPop() {
		const c = periodo.clave;
		popDisparador = disparador();
		pop.querySelectorAll('input[name="d-per"]').forEach((i) => { i.checked = i.value === c; });
		$("d-rango").hidden = c !== "custom";
		$("d-desde").value = isoLocal(periodo.clave === "todo" ? inicioDia(new Date(Date.now() - 90 * DIA)) : periodo.desde);
		$("d-hasta").value = isoLocal(periodo.hasta);
		$("d-pop-error").hidden = true;
		const ciclo = cicloActual(new Date());
		$("d-lbl-ciclo").textContent = `Este ciclo (${ciclo.y}-${ciclo.n})`;
		if (enCelular()) {
			const sp = $("dh-pabellon");
			sp.textContent = "";
			[...$("d-pabellon").options].forEach((o) => sp.appendChild(new Option(o.text, o.value)));
			sp.value = filtros.pabellon;
			$("dh-tipo").value = filtros.tipo;
			$("d-velo").hidden = false;
		}
		pop.hidden = false;
		disparador().setAttribute("aria-expanded", "true");
		pop.setAttribute("aria-modal", String(enCelular()));
		posicionarPop();
		if (enCelular()) $("dh-pabellon").focus();
	}
	function cerrarPop(restaurarFoco = true) {
		pop.hidden = true;
		$("d-velo").hidden = true;
		$("d-fecha-btn").setAttribute("aria-expanded", "false");
		$("d-filtros-icono").setAttribute("aria-expanded", "false");
		pop.removeAttribute("aria-modal");
		if (restaurarFoco && popDisparador && popDisparador.isConnected) popDisparador.focus();
		popDisparador = null;
	}
	$("d-fecha-btn").addEventListener("click", () => (pop.hidden ? abrirPop() : cerrarPop()));
	$("d-filtros-icono").addEventListener("click", () => (pop.hidden ? abrirPop() : cerrarPop()));
	$("d-pop-cancelar").addEventListener("click", cerrarPop);
	document.addEventListener("mousedown", (e) => { if (!pop.hidden && !pop.contains(e.target) && !$("d-fecha-btn").contains(e.target) && !$("d-filtros-icono").contains(e.target) && !(e.target.closest && e.target.closest(".dd-menu"))) cerrarPop(false); });
	document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !pop.hidden) { e.stopPropagation(); cerrarPop(); } }, true);
	$("d-velo").addEventListener("click", () => cerrarPop());
	window.addEventListener("resize", () => { if (!pop.hidden) posicionarPop(); dibujarGrafico(); });
	// Las fechas solo aparecen al elegir "Personalizado".
	pop.querySelectorAll('input[name="d-per"]').forEach((i) => i.addEventListener("change", () => {
		$("d-pop-error").hidden = true;
		$("d-rango").hidden = i.value !== "custom";
		if (i.value === "custom") $("d-desde").focus();
	}));

	$("d-pop-aplicar").addEventListener("click", () => {
		const elegido = pop.querySelector('input[name="d-per"]:checked');
		if (elegido && elegido.value !== "custom") periodo = periodoPreset(elegido.value);
		else {
			const d = $("d-desde").value, h = $("d-hasta").value;
			const err = $("d-pop-error");
			if (!d || !h) { err.textContent = "Elige las dos fechas."; err.hidden = false; return; }
			const desde = inicioDia(desdeIso(d)), hasta = finDia(desdeIso(h));
			if (desde > hasta) { err.textContent = "La fecha inicial no puede ser posterior a la final."; err.hidden = false; return; }
			const largo = Math.round((hasta - desde) / DIA) + 1;
			periodo = { clave: "custom", desde, hasta, nombre: "Personalizado", corto: "este periodo", largo: `el periodo del ${diaMes(desde)} al ${dmaTxt(hasta)}`, dias: largo };
		}
		if (enCelular()) { filtros.pabellon = $("dh-pabellon").value; filtros.tipo = $("dh-tipo").value; }
		cerrarPop();
		pintar();
	});

	// ---------- CSV ----------
	$("d-csv").addEventListener("click", () => {
		if (!cargado) return;
		const c = calcular();
		const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
		const cab = ["id", "fecha_reporte", "problema", "estado_reporte", "punto", "tipo_punto", "pabellon", "estado_punto", "fecha_resuelto"];
		const filas = c.actuales.slice().sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)).map((r) => [
			r.id, new Date(r.createdAt).toISOString(), A.problemaTxt(r.estado), r.tipo,
			(r.bebedero && r.bebedero.codigo) || "", esBanoPunto(r.bebedero) ? "Baño" : "Bebedero", pabellonDe(r.bebedero),
			(r.bebedero && r.bebedero.estado) || "", r.tipo === "RESUELTO" ? new Date(r.updatedAt).toISOString() : ""
		]);
		// Sin correos ni fotos: los datos abiertos son anónimos.
		const csv = "\uFEFF" + [cab, ...filas].map((f) => f.map(esc).join(",")).join("\r\n");
		const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
		const a = Object.assign(document.createElement("a"), { href: url, download: `kda-reportes-${isoLocal(new Date())}.csv` });
		document.body.appendChild(a); a.click(); a.remove();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	});

	$("top-ver").addEventListener("click", (e) => { e.preventDefault(); history.replaceState(null, "", "#reportes"); A.irA("reportes"); });

	// ---------- API pública para admin.js ----------
	window.KDA_DASH = {
		abrir() { cargar(); },
		reiniciar() { cargado = false; reportes = []; puntos = []; }
	};

	// Si la sesión ya estaba abierta en #dashboard, admin.js llegó primero: cargamos ahora.
	if (!$("vista-dashboard").hidden) cargar();
})();
