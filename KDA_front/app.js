// Mapa estudiantil KDA GOTA: bebederos (en vivo desde el backend) y baños.
// Por decisión del proyecto solo existen estas dos capas.

// Estados internos (los entrega api.js) -> estado visual del diseño.
const ESTADO_VISUAL = {
	operativo:      { clave: "funciona",      label: "Funciona" },
	filtro:         { clave: "mantenimiento", label: "Mantenimiento" },
	revision:       { clave: "mantenimiento", label: "Mantenimiento" },
	fuera_servicio: { clave: "fuera",         label: "Fuera de servicio" },
	desconocido:    { clave: "desconocido",   label: "Estado no disponible" }
};
const TIPO_POR_CAPA = { "Bebederos": "Bebedero", "Baños": "Baño" };

// El mapa queda limitado al campus: no se puede arrastrar ni alejar hasta perderlo.
// Estos límites son los de arranque; al cargar los puntos se ajustan a su extensión real.
const CENTRO_CAMPUS = [-12.0695, -77.0798];
const LIMITES_CAMPUS = L.latLngBounds([-12.0750, -77.0880], [-12.0640, -77.0720]);

const map = L.map("el-mapa", {
	center: CENTRO_CAMPUS,
	zoom: 17,
	minZoom: 16,
	maxZoom: 19,
	maxBounds: LIMITES_CAMPUS,
	maxBoundsViscosity: 1,
	zoomControl: false
});
L.control.zoom({ position: "bottomright" }).addTo(map);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
	maxZoom: 19,
	attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
}).addTo(map);

// Pines cercanos se agrupan en un círculo con el conteo; se abren al acercar el zoom.
const grupo = L.markerClusterGroup({
	showCoverageOnHover: false,
	maxClusterRadius: 42,
	spiderfyOnMaxZoom: true,
	iconCreateFunction: (c) => L.divIcon({
		className: "",
		html: `<div class="cluster"><span>${c.getChildCount()}</span></div>`,
		iconSize: [40, 40]
	})
});
map.addLayer(grupo);

function ajustarAlCampus(puntos) {
	const coords = puntos.filter(p => p.lat != null && p.lng != null).map(p => [p.lat, p.lng]);
	if (coords.length < 2) return;
	const area = L.latLngBounds(coords);
	const limites = area.pad(0.35);
	map.setMinZoom(Math.min(map.getBoundsZoom(limites), 17));
	map.setMaxBounds(limites);
	map.fitBounds(area.pad(0.08));
}

const $ = (id) => document.getElementById(id);
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const estadoDe = (p) => ESTADO_VISUAL[p.estado] || ESTADO_VISUAL.desconocido;
const claveAsset = (tipo, estado) => estado === "desconocido"
	? "assets/pin-desconocido.svg"
	: `assets/pin-${tipo === "Baños" ? "bano" : "bebedero"}-${estado}.svg`;
function ubicacionPublica(p) {
	const ubicacion = String(p.ubicacion || "")
		.replace(/\bBEB-[A-Z0-9]+(?:-[A-Z0-9]+)*(?:\s+\d{2})?\b/gi, " ")
		.replace(/[()[\]]/g, " ")
		.replace(/\s+/g, " ")
		.replace(/\s+([,.;])/g, "$1")
		.replace(/^[,.;\s]+|[,.;\s]+$/g, "")
		.trim();
	return ubicacion || "Campus PUCP";
}
const nombrePuntoVisible = (p) => {
	const tipo = p.tipo === "Baños" ? "Baño" : "Bebedero";
	return `${tipo} en ${ubicacionPublica(p)}`;
};

function crearIcono(p) {
	const est = estadoDe(p).clave;
	const wc = p.tipo === "Baños" ? "<b>WC</b>" : "";
	return L.divIcon({
		className: "",
		html: `<div class="pin estado-${est}"><img src="${claveAsset(p.tipo, est)}" alt="">${wc}</div>`,
		iconSize: [32, 42],
		iconAnchor: [16, 42]
	});
}

// ---------- Estado ----------
const marcadores = [];            // { punto, marker }
const capasActivas = new Set(["Bebederos"]);
let seleccionado = null;

function agregarPuntos(puntos) {
	puntos.forEach(p => {
		if (!TIPO_POR_CAPA[p.tipo] || p.lat == null || p.lng == null) return;
		const marker = L.marker([p.lat, p.lng], {
			icon: crearIcono(p),
			title: `${nombrePuntoVisible(p)} · ${estadoDe(p).label}`,
			keyboard: true
		});
		marker.on("click", () => elegir(p));
		// Con los clusters el elemento del pin se recrea al aparecer: reaplicamos la selección.
		marker.on("add", () => { if (seleccionado === p) marcarElegido(marker); });
		marcadores.push({ punto: p, marker });
	});
}

function aplicarCapas() {
	marcadores.forEach(({ punto, marker }) => {
		const mostrar = capasActivas.has(punto.tipo);
		if (mostrar && !grupo.hasLayer(marker)) grupo.addLayer(marker);
		if (!mostrar && grupo.hasLayer(marker)) grupo.removeLayer(marker);
	});
	if (seleccionado && !marcadorVisible(seleccionado)) limpiarSeleccion();
	actualizarVacio();
}

function marcadorVisible(p) {
	return capasActivas.has(p.tipo);
}

// Aviso breve sobre el mapa (en celular el panel con el mensaje de "vacío" no se ve).
let toastTimer = 0;
function avisar(texto) {
	const t = $("toast");
	t.textContent = texto;
	t.hidden = false;
	requestAnimationFrame(() => t.classList.add("visible"));
	clearTimeout(toastTimer);
	toastTimer = setTimeout(() => {
		t.classList.remove("visible");
		setTimeout(() => { t.hidden = true; }, 250);
	}, 3800);
}
function ocultarAviso() { clearTimeout(toastTimer); $("toast").classList.remove("visible"); $("toast").hidden = true; }

function actualizarVacio() {
	const sinBanos = capasActivas.has("Baños") && !marcadores.some(m => m.punto.tipo === "Baños");
	$("vacio-titulo").textContent = sinBanos ? "Todavía no hay baños en el mapa" : "Elige un punto en el mapa";
	$("vacio-texto").textContent = sinBanos
		? "Estamos sumando los baños del campus. Mientras tanto, cambia a Bebederos para ver su estado y reportar un problema."
		: "Verás si funciona, dónde está y podrás reportar un problema.";
	$("vacio-icono").hidden = sinBanos;
	if (sinBanos && window.matchMedia("(max-width: 640px)").matches) avisar("Todavía no hay baños en el mapa. Estamos sumándolos.");
	else ocultarAviso();
}

// ---------- Ficha del punto ----------
function nombreCorto(p) { return p.title.replace(/^Bebedero\s*-\s*/, ""); }

const fotosReferencia = {
	porId: new Map(),
	porCodigo: new Map(),
	porNombre: new Map()
};
let solicitudFoto = 0;

function normalizarClaveFoto(valor) {
	return String(valor == null ? "" : valor)
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]/g, "");
}

function agregarAliasFoto(indice, valor, foto) {
	const clave = normalizarClaveFoto(valor);
	if (!clave) return;
	if (!indice.has(clave)) indice.set(clave, foto);
	else if (indice.get(clave) !== foto) indice.set(clave, null);
}

async function cargarFotosReferencia() {
	try {
		const respuesta = await fetch("assets/bebederos/manifest.json");
		if (!respuesta.ok) throw new Error(`El manifiesto respondió ${respuesta.status}`);
		const manifiesto = await respuesta.json();
		if (!Array.isArray(manifiesto.imagenes)) throw new Error("El manifiesto no contiene una lista de imágenes.");

		manifiesto.imagenes.forEach((entrada) => {
			if (entrada.estado_asignacion !== "emparejado" || !entrada.match) return;
			const archivo = String(entrada.archivo_imagen || "");
			if (!/^[a-z0-9-]+\.png$/i.test(archivo)) return;
			const foto = { src: `assets/bebederos/${archivo}` };
			agregarAliasFoto(fotosReferencia.porId, entrada.match.id, foto);
			agregarAliasFoto(fotosReferencia.porCodigo, entrada.match.codigo, foto);
			agregarAliasFoto(fotosReferencia.porCodigo, entrada.nombre_detectado, foto);
			agregarAliasFoto(fotosReferencia.porNombre, entrada.match.nombre, foto);
			agregarAliasFoto(fotosReferencia.porNombre, entrada.match.ubicacion, foto);
			agregarAliasFoto(fotosReferencia.porNombre, entrada.nombre_detectado, foto);
		});
	} catch (error) {
		console.warn("No se pudieron cargar las fotos de referencia:", error);
	}

	if (seleccionado) actualizarFotoReferencia(seleccionado);
}

function buscarFotoReferencia(p) {
	const porId = fotosReferencia.porId.get(normalizarClaveFoto(p.id));
	if (porId) return porId;
	const porCodigo = fotosReferencia.porCodigo.get(normalizarClaveFoto(p.codigo));
	if (porCodigo) return porCodigo;
	for (const nombre of [p.ubicacion, p.title, nombrePuntoVisible(p)]) {
		const porNombre = fotosReferencia.porNombre.get(normalizarClaveFoto(nombre));
		if (porNombre) return porNombre;
	}
	return null;
}

function actualizarFotoReferencia(p) {
	const contenido = $("ficha-foto-contenido");
	const imagen = $("ficha-imagen");
	const fallback = $("ficha-foto-fallback");
	const ampliar = $("ficha-foto-ampliar");
	const solicitud = ++solicitudFoto;
	imagen.onload = null;
	imagen.onerror = null;
	imagen.removeAttribute("src");
	contenido.hidden = true;
	imagen.hidden = true;
	ampliar.hidden = true;
	ampliar.disabled = true;
	imagen.alt = "";
	fallback.hidden = false;

	const foto = buscarFotoReferencia(p);
	if (!foto) return;

	imagen.alt = `Foto de referencia de ${nombrePuntoVisible(p)}.`;
	imagen.onload = () => {
		if (solicitud !== solicitudFoto) return;
		contenido.hidden = false;
		imagen.hidden = false;
		fallback.hidden = true;
		ampliar.hidden = false;
		ampliar.disabled = false;
	};
	imagen.onerror = () => {
		if (solicitud !== solicitudFoto) return;
		imagen.onerror = null;
		imagen.removeAttribute("src");
		contenido.hidden = true;
		imagen.hidden = true;
		ampliar.hidden = true;
		ampliar.disabled = true;
		fallback.hidden = false;
		console.warn("No se pudo mostrar la foto de referencia del punto seleccionado.");
	};
	imagen.src = foto.src;
}

cargarFotosReferencia();

function elegir(p, { centrar = false } = {}) {
	limpiarSeleccionVisual();
	seleccionado = p;
	const m = marcadores.find(x => x.punto === p);
	if (m) {
		marcarElegido(m.marker);
		if (centrar) grupo.zoomToShowLayer(m.marker, () => { map.panTo([p.lat, p.lng]); marcarElegido(m.marker); });
	}
	const est = estadoDe(p);
	const esBano = p.tipo === "Baños";
	$("vacio").hidden = true;
	$("ficha").hidden = false;
	$("app").classList.add("con-ficha");
	$("ficha-tipo").textContent = esBano ? "Baño" : "Bebedero";
	const tagEstado = $("ficha-estado");
	tagEstado.className = `tag tag-estado ${est.clave}`;
	$("ficha-estado-texto").textContent = est.label;
	$("ficha-titulo").textContent = ubicacionPublica(p);
	actualizarFotoReferencia(p);
}

function marcarElegido(marker) {
	marker.getElement()?.querySelector(".pin")?.classList.add("elegido");
}
function limpiarSeleccionVisual() {
	document.querySelectorAll(".pin.elegido").forEach(el => el.classList.remove("elegido"));
}
function limpiarSeleccion() {
	limpiarSeleccionVisual();
	seleccionado = null;
	$("ficha").hidden = true;
	$("vacio").hidden = false;
	$("app").classList.remove("con-ficha");
}
map.on("click", limpiarSeleccion);

// ---------- Chips de capa ----------
// Bebederos y Baños son excluyentes: siempre hay exactamente una capa activa.
function elegirCapa(tipo) {
	capasActivas.clear();
	capasActivas.add(tipo);
	document.querySelectorAll("#chips .chip[data-tipo]").forEach(c => {
		const on = c.dataset.tipo === tipo;
		c.classList.toggle("activo", on);
		c.setAttribute("aria-pressed", String(on));
	});
	// la gota del chip es blanca sobre azul (activo) y azul sobre blanco (inactivo)
	$("chip-gota").src = tipo === "Bebederos" ? "assets/icono-gota-blanca.svg" : "assets/icono-gota-chip.svg";
	aplicarCapas();
}
document.querySelectorAll("#chips .chip[data-tipo]").forEach(chip => {
	chip.addEventListener("click", () => elegirCapa(chip.dataset.tipo));
});

// ---------- Buscador ----------
(function buscador() {
	const input = $("buscador"), lista = $("sugerencias");
	let idx = -1;
	const cerrar = () => { lista.hidden = true; lista.innerHTML = ""; idx = -1; };

	function buscar() {
		const q = input.value.trim().toLowerCase();
		if (!q) return cerrar();
		const res = marcadores.filter(({ punto: p }) =>
			[p.title, p.codigo, p.ubicacion].some(t => t && t.toLowerCase().includes(q))).slice(0, 8);
		lista.innerHTML = "";
		if (!res.length) {
			lista.innerHTML = '<li class="sin-res">Sin resultados. Prueba con otro nombre o pabellón.</li>';
		}
		res.forEach(({ punto: p }) => {
			const li = document.createElement("li");
			li.innerHTML = `${escapeHtml(nombrePuntoVisible(p))}<small>${escapeHtml(estadoDe(p).label)}</small>`;
			li.addEventListener("click", () => ir(p));
			lista.appendChild(li);
		});
		lista.hidden = false;
		idx = -1;
	}
	function ir(p) {
		if (!capasActivas.has(p.tipo)) elegirCapa(p.tipo);
		elegir(p, { centrar: true });
		input.value = nombreCorto(p);
		cerrar();
	}
	input.addEventListener("input", buscar);
	input.addEventListener("keydown", e => {
		const items = [...lista.querySelectorAll("li:not(.sin-res)")];
		if (!items.length) return;
		if (e.key === "ArrowDown") idx = (idx + 1) % items.length;
		else if (e.key === "ArrowUp") idx = (idx - 1 + items.length) % items.length;
		else if (e.key === "Enter") { e.preventDefault(); items[Math.max(idx, 0)].click(); return; }
		else if (e.key === "Escape") return cerrar();
		else return;
		e.preventDefault();
		items.forEach((it, i) => it.classList.toggle("activa", i === idx));
	});
	document.addEventListener("click", e => { if (!e.target.closest(".buscador-wrap")) cerrar(); });
})();

// En celular el buscador es más angosto: texto corto, como en el diseño.
if (window.matchMedia("(max-width: 640px)").matches) $("buscador").placeholder = "Buscar en el campus";

// ---------- Panel plegable y leyenda ----------
$("btn-plegar").addEventListener("click", () => {
	const plegado = $("app").classList.toggle("plegado");
	$("btn-plegar").setAttribute("aria-expanded", String(!plegado));
	setTimeout(() => map.invalidateSize(), 300);
});
$("leyenda-btn").addEventListener("click", () => {
	const abierta = $("leyenda-card").hidden;
	$("leyenda-card").hidden = !abierta;
	$("leyenda-btn").setAttribute("aria-expanded", String(abierta));
});

// ---------- Diálogo de reporte ----------
const dlg = {
	velo: $("velo"), form: $("form-reporte"), punto: null, tipo: "", foto: null
};
const visorFoto = $("visor-foto");
let botonAbrirVisor = null;
const imagenVisor = $("visor-foto-imagen");
const fallbackVisor = $("visor-foto-fallback");

function abrirVisorFoto(event) {
	event.stopPropagation();
	const imagenFicha = $("ficha-imagen");
	if (dlg.velo.hidden === false || visorFoto.open || imagenFicha.hidden || !imagenFicha.naturalWidth) return;
	if (typeof visorFoto.showModal !== "function") {
		console.warn("Este navegador no admite el visor de fotos.");
		return;
	}

	botonAbrirVisor = event.currentTarget;
	$("visor-foto-ubicacion").textContent = $("ficha-titulo").textContent;
	imagenVisor.alt = imagenFicha.alt;
	imagenVisor.hidden = true;
	fallbackVisor.hidden = true;
	imagenVisor.onload = () => {
		imagenVisor.hidden = false;
		fallbackVisor.hidden = true;
	};
	imagenVisor.onerror = () => {
		imagenVisor.onload = null;
		imagenVisor.onerror = null;
		imagenVisor.removeAttribute("src");
		imagenVisor.hidden = true;
		fallbackVisor.hidden = false;
		console.warn("No se pudo cargar la foto ampliada.");
	};
	imagenVisor.src = imagenFicha.currentSrc || imagenFicha.src;
	visorFoto.showModal();
	$("visor-foto-cerrar").focus();
}

function cerrarVisorFoto(restaurarFoco = true) {
	if (!visorFoto.open) return;
	if (!restaurarFoco) botonAbrirVisor = null;
	visorFoto.close();
}

visorFoto.addEventListener("click", (event) => {
	if (event.target === visorFoto) cerrarVisorFoto();
});
visorFoto.addEventListener("cancel", (event) => {
	event.preventDefault();
	cerrarVisorFoto();
});
$("visor-foto-cerrar").addEventListener("click", cerrarVisorFoto);
visorFoto.addEventListener("close", () => {
	imagenVisor.onload = null;
	imagenVisor.onerror = null;
	imagenVisor.removeAttribute("src");
	imagenVisor.hidden = true;
	fallbackVisor.hidden = true;
	if (botonAbrirVisor && botonAbrirVisor.isConnected && !botonAbrirVisor.hidden && !botonAbrirVisor.disabled) {
		botonAbrirVisor.focus();
	}
	botonAbrirVisor = null;
});

const MAX_FOTO = 5 * 1024 * 1024;
const TIPOS_FOTO = ["image/jpeg", "image/png", "image/webp"];
const RE_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function abrirReporte(p) {
	if (visorFoto.open) cerrarVisorFoto(false);
	dlg.punto = p;
	dlg.form.reset();
	$("contador").textContent = "0/200";
	dlg.tipo = ""; dlg.foto = null;
	document.querySelectorAll(".opcion").forEach(o => o.setAttribute("aria-checked", "false"));
	$("foto-prev").hidden = true; $("subir").classList.remove("con-foto");
	["err-tipo", "err-foto", "err-correo", "err-envio", "correo-wrap", "dlg-ok"].forEach(id => $(id).hidden = true);
	$("dlg-form").hidden = false;
	dlg.form.classList.remove("con-error");
	$("link-correo").hidden = false;
	$("btn-enviar").disabled = false; $("btn-enviar").textContent = "Enviar reporte";
	$("dlg-sub").textContent = `${nombreCorto(p)} · ${p.tipo === "Baños" ? "Baño" : "Bebedero"}`;
	$("ok-nombre").textContent = nombreCorto(p);
	$("ok-pin").src = claveAsset(p.tipo, estadoDe(p).clave);
	dlg.velo.classList.remove("exito");
	dlg.velo.hidden = false;
	document.body.style.overflow = "hidden";
	document.querySelector(".opcion").focus();
}
function cerrarReporte() { dlg.velo.hidden = true; document.body.style.overflow = ""; }

$("btn-reportar").addEventListener("click", () => seleccionado && abrirReporte(seleccionado));
$("ficha-foto-ampliar").addEventListener("click", abrirVisorFoto);
$("dlg-cerrar").addEventListener("click", cerrarReporte);
$("dlg-cancelar").addEventListener("click", cerrarReporte);
$("ok-cerrar").addEventListener("click", cerrarReporte);
dlg.velo.addEventListener("mousedown", e => { if (e.target === dlg.velo) cerrarReporte(); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && !dlg.velo.hidden) cerrarReporte(); });

$("opciones").addEventListener("click", e => {
	const op = e.target.closest(".opcion");
	if (!op) return;
	document.querySelectorAll(".opcion").forEach(o => o.setAttribute("aria-checked", String(o === op)));
	dlg.tipo = op.dataset.valor;
	$("err-tipo").hidden = true;
	dlg.form.classList.remove("con-error");
});

$("comentario").addEventListener("input", () => {
	$("contador").textContent = `${$("comentario").value.length}/200`;
});

$("link-correo").addEventListener("click", () => {
	$("link-correo").hidden = true; $("correo-wrap").hidden = false; $("correo").focus();
});

$("foto").addEventListener("change", e => {
	const f = e.target.files[0];
	$("err-foto").hidden = true;
	if (!f) return;
	if (!TIPOS_FOTO.includes(f.type)) return errorFoto("Usa una foto JPG, PNG o WebP.");
	if (f.size > MAX_FOTO) return errorFoto("La foto supera los 5 MB.");
	dlg.foto = f;
	$("foto-prev").src = URL.createObjectURL(f);
	$("foto-prev").hidden = false;
	$("subir").classList.add("con-foto");
});
function errorFoto(msg) {
	$("foto").value = ""; dlg.foto = null;
	$("foto-prev").hidden = true; $("subir").classList.remove("con-foto");
	$("err-foto").textContent = msg; $("err-foto").hidden = false;
}

dlg.form.addEventListener("submit", async e => {
	e.preventDefault();
	$("err-envio").hidden = true;
	const correo = $("correo").value.trim();
	let valido = true;
	if (!dlg.tipo) { $("err-tipo").hidden = false; dlg.form.classList.add("con-error"); valido = false; }
	if (correo && !RE_CORREO.test(correo)) { $("err-correo").hidden = false; valido = false; } else $("err-correo").hidden = true;
	if (!valido) return;
	if (!dlg.punto || !dlg.punto.id) {
		$("err-envio").textContent = "Este punto aún no se puede reportar desde el mapa.";
		$("err-envio").hidden = false;
		return;
	}
	const btn = $("btn-enviar");
	btn.disabled = true; btn.textContent = "Enviando…";
	try {
		await KDA_API.crearReporte({
			bebedero_id: dlg.punto.id,
			tipoProblema: dlg.tipo,
			descripcion: $("comentario").value.trim(),
			correo,
			foto: dlg.foto
		});
		const nombreProblema = document.querySelector(`.opcion[data-valor="${dlg.tipo}"]`).textContent;
		$("ok-detalle").textContent = `${nombreProblema} · Reportado ahora`;
		$("dlg-form").hidden = true;
		$("dlg-ok").hidden = false;
		dlg.velo.classList.add("exito");
	} catch (err) {
		console.error(err);
		btn.disabled = false; btn.textContent = "Enviar reporte";
		$("hoja-error-txt").textContent = err.status === 429
			? "Están llegando muchos reportes a la vez. Espera un minuto y reintenta; lo que escribiste no se perdió."
			: "Inténtalo de nuevo. Revisa tu conexión; lo que escribiste no se perdió.";
		$("hoja-error").hidden = false;
		$("hoja-reintentar").focus();
	}
});

$("hoja-reintentar").addEventListener("click", () => { $("hoja-error").hidden = true; dlg.form.requestSubmit(); });
$("hoja-cancelar").addEventListener("click", () => { $("hoja-error").hidden = true; });

// ---------- Pantallas a pantalla completa ----------
const mostrarPantalla = (id) => { $(id).hidden = false; };
const ocultarPantalla = (id) => { $(id).hidden = true; };
document.querySelectorAll("[data-cerrar]").forEach(b => b.addEventListener("click", () => {
	const id = b.dataset.cerrar;
	if (id === "pan-qr") detenerEscaner();
	ocultarPantalla(id);
}));
document.addEventListener("keydown", e => {
	if (e.key !== "Escape") return;
	["pan-codigo", "pan-qr-error", "pan-qr"].forEach(id => { if (!$(id).hidden) { if (id === "pan-qr") detenerEscaner(); ocultarPantalla(id); } });
});

// ---------- Escáner de QR ----------
const escaner = { stream: null, raf: 0, detector: null, procesando: false, codigos: null };

function estadoEscaner(estado, titulo, sub, aviso) {
	$("pan-qr").dataset.estado = estado;
	if (titulo) $("qr-titulo").textContent = titulo;
	if (sub) $("qr-sub").textContent = sub;
	if (aviso) $("qr-aviso-txt").textContent = aviso;
}

function detenerEscaner() {
	cancelAnimationFrame(escaner.raf);
	if (escaner.stream) escaner.stream.getTracks().forEach(t => t.stop());
	escaner.stream = null;
	$("qr-video").srcObject = null;
	$("pan-qr").classList.remove("con-video");
}

function cargarJsQR() {
	if (window.jsQR) return Promise.resolve();
	return new Promise((ok, mal) => {
		const s = document.createElement("script");
		s.src = "https://unpkg.com/jsqr@1.4.0/dist/jsQR.js";
		s.onload = ok; s.onerror = mal;
		document.head.appendChild(s);
	});
}

async function abrirEscaner() {
	escaner.procesando = false;
	estadoEscaner("buscando", "Apunta al QR del punto", "Está en la etiqueta GOTA pegada junto al bebedero o en la puerta del baño.", "Se abre la ficha del punto con su estado");
	mostrarPantalla("pan-qr");
	if (!navigator.mediaDevices?.getUserMedia) return estadoEscaner("sin-permiso");
	try {
		escaner.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
	} catch (err) {
		console.warn("Cámara no disponible:", err);
		return estadoEscaner("sin-permiso");
	}
	const video = $("qr-video");
	video.srcObject = escaner.stream;
	await video.play().catch(() => {});
	$("pan-qr").classList.add("con-video");

	if ("BarcodeDetector" in window) {
		escaner.detector = new BarcodeDetector({ formats: ["qr_code"] });
	} else {
		try { await cargarJsQR(); } catch { escaner.detector = null; }
	}
	const lienzo = document.createElement("canvas");
	const ctx = lienzo.getContext("2d", { willReadFrequently: true });
	const ciclo = async () => {
		if (!escaner.stream) return;
		if (!escaner.procesando && video.readyState >= 2) {
			try {
				let texto = null;
				if (escaner.detector) {
					const r = await escaner.detector.detect(video);
					if (r.length) texto = r[0].rawValue;
				} else if (window.jsQR) {
					lienzo.width = video.videoWidth; lienzo.height = video.videoHeight;
					ctx.drawImage(video, 0, 0);
					const img = ctx.getImageData(0, 0, lienzo.width, lienzo.height);
					const r = window.jsQR(img.data, img.width, img.height);
					if (r) texto = r.data;
				}
				if (texto) { escaner.procesando = true; await procesarQR(texto); }
			} catch (e) { /* un fotograma fallido no detiene el escaneo */ }
		}
		escaner.raf = requestAnimationFrame(ciclo);
	};
	ciclo();
}

// Saca el código corto de la etiqueta: https://.../q/ABCD1234 (o el código suelto).
function extraerCodigo(texto) {
	const t = String(texto).trim();
	try {
		const u = new URL(t);
		const m = u.pathname.match(/^\/q\/([A-Za-z0-9]+)\/?$/);
		return m ? m[1].toUpperCase() : null;
	} catch { return /^[A-Za-z0-9]{6,12}$/.test(t) ? t.toUpperCase() : null; }
}

async function puntoDeCodigo(codigo) {
	if (!escaner.codigos) escaner.codigos = await KDA_API.getCodigos();
	const reg = escaner.codigos.find(c => c.codigo === codigo && c.activo);
	return reg ? marcadores.find(m => m.punto.id === reg.bebedero_id)?.punto || null : null;
}

function irAlPunto(p) {
	if (!capasActivas.has(p.tipo)) elegirCapa(p.tipo);
	elegir(p, { centrar: true });
}

async function procesarQR(texto) {
	const codigo = extraerCodigo(texto);
	let punto = null;
	try { punto = codigo ? await puntoDeCodigo(codigo) : null; } catch (e) { console.warn(e); }
	if (!punto) {
		detenerEscaner();
		ocultarPantalla("pan-qr");
		$("qr-err-titulo").textContent = codigo ? "Este código no está registrado" : "Este QR no es de GOTA";
		$("qr-err-txt").textContent = codigo
			? "La etiqueta que escaneaste ya no está activa. Igual puedes reportar: busca el punto en el mapa."
			: "Escanea la etiqueta GOTA pegada junto al bebedero o en la puerta del baño.";
		mostrarPantalla("pan-qr-error");
		return;
	}
	estadoEscaner("leido", "¡QR leído!", `${nombreCorto(punto)} · ${punto.tipo === "Baños" ? "Baño" : "Bebedero"}`, "Abriendo la ficha del punto…");
	detenerEscaner();
	setTimeout(() => { ocultarPantalla("pan-qr"); irAlPunto(punto); }, 900);
}

$("btn-qr").addEventListener("click", abrirEscaner);
$("qr-permitir").addEventListener("click", abrirEscaner);
$("qr-err-mapa").addEventListener("click", () => ocultarPantalla("pan-qr-error"));
$("qr-err-otro").addEventListener("click", () => { ocultarPantalla("pan-qr-error"); abrirEscaner(); });

// ---------- Escribir el código a mano ----------
let puntoManual = null;
function abrirCodigoManual() {
	detenerEscaner();
	ocultarPantalla("pan-qr");
	$("codigo-input").value = "";
	puntoManual = null;
	$("codigo-res").hidden = true;
	$("codigo-continuar").disabled = true;
	const ej = marcadores[0]?.punto.codigo;
	if (ej) $("codigo-ejemplo").textContent = ej;
	mostrarPantalla("pan-codigo");
	$("codigo-input").focus();
}
async function buscarCodigoManual() {
	const v = $("codigo-input").value.trim().toUpperCase();
	puntoManual = null;
	const res = $("codigo-res");
	if (v.length < 3) { res.hidden = true; $("codigo-continuar").disabled = true; return; }
	// Vale tanto el código legible (BEB-GYM-01) como el corto de la etiqueta QR.
	puntoManual = marcadores.find(m => (m.punto.codigo || "").toUpperCase() === v)?.punto || null;
	if (!puntoManual) { try { puntoManual = await puntoDeCodigo(v); } catch { /* sin red */ } }
	if ($("codigo-input").value.trim().toUpperCase() !== v) return;   // el usuario siguió escribiendo
	res.hidden = false;
	res.classList.toggle("mal", !puntoManual);
	res.innerHTML = puntoManual
		? `<img src="assets/icono-check-verde.svg" alt="">${escapeHtml(nombreCorto(puntoManual))} · ${puntoManual.tipo === "Baños" ? "Baño" : "Bebedero"}`
		: "No encontramos ese código. Revisa que esté bien escrito.";
	$("codigo-continuar").disabled = !puntoManual;
}
$("qr-manual").addEventListener("click", abrirCodigoManual);
$("codigo-input").addEventListener("input", buscarCodigoManual);
$("codigo-input").addEventListener("keydown", e => { if (e.key === "Enter" && !$("codigo-continuar").disabled) $("codigo-continuar").click(); });
$("codigo-continuar").addEventListener("click", () => {
	if (!puntoManual) return;
	ocultarPantalla("pan-codigo");
	irAlPunto(puntoManual);
});

// ---------- Carga de datos ----------
// Los bebederos vienen en vivo del backend. Los baños no tienen datos todavía.
KDA_API.getBebederos().catch(err => {
	console.warn("No se pudieron cargar los bebederos:", err);
	$("vacio-texto").textContent = "No pudimos cargar los bebederos. Revisa tu conexión e inténtalo otra vez.";
	return [];
}).then(bebederos => {
	agregarPuntos(bebederos);
	aplicarCapas();
	ajustarAlCampus(bebederos);
	// Un QR abre el mapa con ?reportar=<id>: seleccionamos el punto y abrimos el diálogo.
	const params = new URLSearchParams(location.search);
	const idReporte = params.get("reportar");
	const idPunto = params.get("punto");
	const buscar = (id) => id && marcadores.find(m => String(m.punto.id) === id)?.punto;
	const pr = buscar(idReporte);
	const pp = buscar(idPunto);
	if (pr) { elegir(pr, { centrar: true }); abrirReporte(pr); }
	else if (pp) irAlPunto(pp);
	else if (idPunto) { $("qr-err-titulo").textContent = "Este código no está registrado"; mostrarPantalla("pan-qr-error"); }
});
