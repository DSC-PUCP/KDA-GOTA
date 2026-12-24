// Grilla administrativa de bebederos, reportes abiertos y códigos QR.
(function () {
	"use strict";

	const API_BASE = (window.KDA_CONFIG && window.KDA_CONFIG.API_BASE) || "";
	const $ = (id) => document.getElementById(id);
	const token = () => sessionStorage.getItem("kda_token");
	const MAX_PAGINAS_REPORTES = 50;
	const MAX_FOTO_REFERENCIA_BYTES = 5 * 1024 * 1024;
	const TIPOS_FOTO_REFERENCIA = new Set(["image/jpeg", "image/png", "image/webp"]);
	const ESTADOS = {
		"ACTIVO": { texto: "Funciona", clase: "funciona" },
		"MANTENIMIENTO": { texto: "Mantenimiento", clase: "mantenimiento" },
		"FUERA DE SERVICIO": { texto: "Fuera de servicio", clase: "fuera" }
	};

	if (!token()) { location.replace("admin.html"); return; }

	$("sesion-correo").textContent = sessionStorage.getItem("kda_correo") || "";
	const esAdmin = sessionStorage.getItem("kda_rol") === "ADMIN";
	$("nav-usuarios").hidden = !esAdmin;
	$("bm-create-open").hidden = !esAdmin;

	function cerrarSesion() {
		["kda_token", "kda_correo", "kda_rol"].forEach((key) => sessionStorage.removeItem(key));
		location.href = "admin.html";
	}
	$("btn-salir").addEventListener("click", cerrarSesion);

	const puntos = [];
	let reportesPorBebedero = new Map();
	let codigosPorBebedero = new Map();
	let fotosPorCodigo = new Map();
	let reportesDisponibles = false;
	let codigosDisponibles = false;
	let reportesParciales = false;
	let puntoActivo = null;
	let disparadorDetalle = null;
	let botonAmpliarFoto = null;
	let disparadorCreacion = null;
	let guardandoCreacion = false;
	let puntoEnEdicion = null; // null: el formulario crea; si no, edita este punto
	let vistaPreviaFotoCreacion = null;
	const seleccionQr = new Set();
	const fotosLocalesPorBebedero = new Map();

	function elemento(tag, clase, texto) {
		const nodo = document.createElement(tag);
		if (clase) nodo.className = clase;
		if (texto !== undefined) nodo.textContent = texto;
		return nodo;
	}

	function estadoValido(estado) {
		return Object.prototype.hasOwnProperty.call(ESTADOS, estado);
	}

	function estadoDe(punto) {
		const estado = punto && punto.estado;
		return estadoValido(estado) ? ESTADOS[estado] : { texto: "Estado desconocido", clase: "desconocido" };
	}

	function nombrePabellon(punto) {
		return (punto && punto.pabellon && punto.pabellon.nombre) || "Sin pabellón";
	}

	function codigoNormalizado(valor) {
		return String(valor == null ? "" : valor).trim().toUpperCase();
	}

	function cerrarSesionSiExpirada(error) {
		if (error && error.message === "Sesión expirada") {
			cerrarSesion();
			return true;
		}
		return false;
	}

	async function pedir(ruta, conSesion) {
		const opciones = conSesion ? { headers: { Authorization: `Bearer ${token()}` } } : undefined;
		const respuesta = await fetch(`${API_BASE}${ruta}`, opciones);
		if (respuesta.status === 401 && conSesion) throw new Error("Sesión expirada");
		const cuerpo = await respuesta.json().catch(() => ({}));
		if (!respuesta.ok) throw new Error(cuerpo.error || `El servidor respondió ${respuesta.status}`);
		return cuerpo;
	}

	async function traerReportes() {
		const reportes = [];
		let total = 0;
		let paginas = 1;
		let pagina = 1;
		do {
			const respuesta = await pedir(`/api/v1/reportes?page=${pagina}&limit=100`, true);
			reportes.push(...(respuesta.data || []));
			total = Number((respuesta.meta && respuesta.meta.total) || reportes.length);
			paginas = Math.max(1, Number((respuesta.meta && respuesta.meta.paginas) || 1));
			pagina++;
		} while (pagina <= paginas && pagina <= MAX_PAGINAS_REPORTES);
		return { reportes, parcial: total > reportes.length, total };
	}

	async function cargarFotosReferencia() {
		const respuesta = await fetch("assets/bebederos/manifest.json");
		if (!respuesta.ok) throw new Error(`El manifiesto respondió ${respuesta.status}`);
		const manifiesto = await respuesta.json();
		if (!Array.isArray(manifiesto.imagenes)) throw new Error("El manifiesto no contiene una lista de imágenes.");

		const fotos = new Map();
		manifiesto.imagenes.forEach((entrada) => {
			if (entrada.estado_asignacion !== "emparejado" || !entrada.match || !entrada.match.codigo) return;
			const codigo = codigoNormalizado(entrada.match.codigo);
			if (!codigo) return;

			const archivo = String(entrada.archivo_imagen || "");
			const imagen = /^[a-z0-9-]+\.png$/i.test(archivo) ? `assets/bebederos/${archivo}` : "";
			const anterior = fotos.get(codigo);
			if (anterior && anterior.imagen !== imagen) {
				fotos.set(codigo, null);
				return;
			}
			if (!fotos.has(codigo)) fotos.set(codigo, { imagen });
		});
		return fotos;
	}

	function contarReportes(reportes) {
		const conteos = new Map();
		reportes.forEach((reporte) => {
			if (reporte.tipo === "RESUELTO") return;
			const anterior = conteos.get(reporte.bebedero_id) || 0;
			conteos.set(reporte.bebedero_id, anterior + 1);
		});
		return conteos;
	}

	function poblarPabellones() {
		const select = $("bm-filter-pavilion");
		const actual = select.value;
		const pabellones = [...new Set(puntos.map(nombrePabellon))].sort((a, b) => a.localeCompare(b, "es"));
		select.replaceChildren(new Option("Todos", ""));
		pabellones.forEach((nombre) => select.add(new Option(nombre, nombre)));
		select.value = pabellones.includes(actual) ? actual : "";
	}

	function aplicarFiltros(punto) {
		const busqueda = $("bm-search").value.trim().toLocaleLowerCase("es");
		const codigo = String(punto.codigo || "").toLocaleLowerCase("es");
		const pabellon = nombrePabellon(punto);
		if (busqueda && !codigo.includes(busqueda) && !pabellon.toLocaleLowerCase("es").includes(busqueda)) return false;

		const filtroEstado = $("bm-filter-state").value;
		if (filtroEstado && (filtroEstado === "desconocido" ? estadoDe(punto).clase !== "desconocido" : punto.estado !== filtroEstado)) return false;

		const filtroPabellon = $("bm-filter-pavilion").value;
		if (filtroPabellon && pabellon !== filtroPabellon) return false;

		const filtroReportes = $("bm-filter-reports").value;
		if (filtroReportes && reportesDisponibles && !reportesParciales) {
			const tieneAbiertos = (reportesPorBebedero.get(punto.id) || 0) > 0;
			if ((filtroReportes === "yes") !== tieneAbiertos) return false;
		}
		return true;
	}

	function textoReportes(punto) {
		if (!reportesDisponibles) return "Reportes abiertos: no disponibles";
		const numero = reportesPorBebedero.get(punto.id) || 0;
		if (reportesParciales) return `Reportes abiertos: al menos ${numero}`;
		return `${numero} ${numero === 1 ? "reporte abierto" : "reportes abiertos"}`;
	}

	function actualizarSeleccion() {
		const idsValidos = [...seleccionQr].filter((id) => codigosPorBebedero.has(id));
		const idsFiltrados = puntos.filter(aplicarFiltros)
			.filter((punto) => codigosPorBebedero.has(punto.id))
			.map((punto) => punto.id);
		const todosFiltradosSeleccionados = idsFiltrados.length > 0
			&& idsFiltrados.every((id) => seleccionQr.has(id));
		const seleccionarTodo = $("bm-select-all");
		seleccionarTodo.disabled = idsFiltrados.length === 0;
		seleccionarTodo.textContent = todosFiltradosSeleccionados ? "Deseleccionar todo" : "Seleccionar todo";
		seleccionarTodo.setAttribute(
			"aria-label",
			`${todosFiltradosSeleccionados ? "Deseleccionar" : "Seleccionar"} todos los bebederos filtrados con QR en todas las páginas`
		);
		$("bm-print-selected").textContent = `Imprimir QR seleccionados (${idsValidos.length})`;
		$("bm-print-selected").disabled = idsValidos.length === 0;
		$("bm-clear-selection").disabled = idsValidos.length === 0;
		$("bm-selection-count").textContent = `${idsValidos.length} ${idsValidos.length === 1 ? "seleccionado" : "seleccionados"}.`;
	}

	function alternarSeleccionFiltrada() {
		const idsFiltrados = puntos.filter(aplicarFiltros)
			.filter((punto) => codigosPorBebedero.has(punto.id))
			.map((punto) => punto.id);
		if (!idsFiltrados.length) return;
		const todosSeleccionados = idsFiltrados.every((id) => seleccionQr.has(id));
		idsFiltrados.forEach((id) => {
			if (todosSeleccionados) seleccionQr.delete(id);
			else seleccionQr.add(id);
		});
		render();
	}

	function crearTarjeta(punto) {
		const estado = estadoDe(punto);
		const codigo = codigosPorBebedero.get(punto.id);
		const foto = fotosPorCodigo.get(codigoNormalizado(punto.codigo));
		const tarjeta = elemento("article", "bm-card");
		const zonaFoto = elemento("div", "bm-card-photo", "Foto de referencia no disponible");
		if (foto && foto.imagen) {
			const imagen = elemento("img");
			imagen.src = foto.imagen;
			imagen.alt = `Foto de referencia del bebedero ${punto.codigo}`;
			imagen.loading = "lazy";
			imagen.addEventListener("error", () => { zonaFoto.textContent = "Foto de referencia no disponible"; }, { once: true });
			zonaFoto.replaceChildren(imagen);
		}

		const cuerpo = elemento("div", "bm-card-body");
		const encabezado = elemento("div", "bm-card-heading");
		encabezado.append(
			elemento("h2", "", punto.codigo || `Bebedero #${punto.id}`),
			elemento("span", `bm-status bm-status-${estado.clase}`, estado.texto)
		);
		cuerpo.append(encabezado, elemento("p", "bm-card-pavilion", nombrePabellon(punto)));
		const reportes = elemento("p", "bm-card-reports", textoReportes(punto));
		cuerpo.appendChild(reportes);

		const acciones = elemento("div", "bm-card-actions");
		const etiqueta = elemento("label", "bm-qr-select");
		const checkbox = document.createElement("input");
		checkbox.type = "checkbox";
		checkbox.disabled = !codigo;
		checkbox.checked = seleccionQr.has(punto.id);
		checkbox.setAttribute("aria-label", `Seleccionar QR de ${punto.codigo || `bebedero ${punto.id}`}`);
		const etiquetaTexto = elemento("span", "", codigo ? "Seleccionar QR" : codigosDisponibles ? "Sin QR activo" : "QR no disponible");
		etiqueta.append(checkbox, etiquetaTexto);
		checkbox.addEventListener("change", () => {
			if (checkbox.checked) seleccionQr.add(punto.id);
			else seleccionQr.delete(punto.id);
			actualizarSeleccion();
		});

		const botones = elemento("div", "bm-card-buttons");
		if (sessionStorage.getItem("kda_rol") === "ADMIN") {
			const cambiarEstado = elemento("button", "bm-card-state", "Cambiar estado");
			cambiarEstado.type = "button";
			cambiarEstado.setAttribute("aria-label", `Cambiar estado operativo de ${punto.codigo || `bebedero ${punto.id}`}`);
			cambiarEstado.addEventListener("click", () => abrirDetalle(punto, cambiarEstado, true));
			botones.appendChild(cambiarEstado);
		}

		const abrir = elemento("button", "bm-card-open", "Ver detalle");
		abrir.type = "button";
		abrir.dataset.puntoId = String(punto.id);
		abrir.addEventListener("click", () => abrirDetalle(punto, abrir));
		botones.appendChild(abrir);
		acciones.append(etiqueta, botones);
		cuerpo.appendChild(acciones);
		tarjeta.append(zonaFoto, cuerpo);
		return tarjeta;
	}

	function render() {
		const visibles = puntos.filter(aplicarFiltros);
		const pagina = paginador.actualizar(visibles.length);
		const grid = $("bm-grid");
		grid.replaceChildren(...visibles.slice(pagina.inicio, pagina.fin).map(crearTarjeta));
		grid.setAttribute("aria-busy", "false");
		$("bm-empty").hidden = visibles.length !== 0;
		$("bm-summary").textContent = `${visibles.length} de ${puntos.length} ${puntos.length === 1 ? "bebedero" : "bebederos"}`;
		actualizarSeleccion();
	}

	const paginador = window.crearPaginador($("bm-paginacion"), "bebederos", 8, render);

	function actualizarAvisos(resultados) {
		const avisos = [];
		const resultadoReportes = resultados.reportes;
		if (resultadoReportes.status === "rejected") {
			if (cerrarSesionSiExpirada(resultadoReportes.reason)) return;
			reportesDisponibles = false;
			$("bm-filter-reports").disabled = true;
			$("bm-filter-reports").value = "";
			avisos.push(`No se pudieron cargar los reportes abiertos (${resultadoReportes.reason.message}); su filtro y conteo están desactivados.`);
		} else if (resultadoReportes.value.parcial) {
			reportesDisponibles = true;
			reportesParciales = true;
			$("bm-filter-reports").disabled = true;
			$("bm-filter-reports").value = "";
			avisos.push(`La consulta alcanzó el límite de ${MAX_PAGINAS_REPORTES * 100} reportes; los conteos mostrados son mínimos y se desactivó el filtro por reportes abiertos.`);
		} else {
			reportesDisponibles = true;
			reportesParciales = false;
			$("bm-filter-reports").disabled = false;
		}

		const resultadoQr = resultados.qr;
		codigosDisponibles = resultadoQr.status === "fulfilled";
		if (!codigosDisponibles) avisos.push(`No se pudieron cargar los códigos QR (${resultadoQr.reason.message}); la selección para imprimir no está disponible.`);

		const resultadoFotos = resultados.fotos;
		if (resultadoFotos.status === "rejected") {
			console.warn("No se pudo cargar el mapeo de fotos y ubicaciones:", resultadoFotos.reason);
			avisos.push(`No se pudo cargar el mapeo de fotos de referencia y ubicaciones (${resultadoFotos.reason.message}).`);
		}
		$("bm-notice").textContent = avisos.join(" ");
		$("bm-notice").hidden = avisos.length === 0;
	}

	async function cargar() {
		$("bm-load-error").hidden = true;
		$("bm-grid").setAttribute("aria-busy", "true");
		$("bm-summary").textContent = "Cargando bebederos…";

		const respuestas = await Promise.allSettled([
			pedir("/api/v1/bebederos", false),
			pedir("/api/v1/codigos", false),
			traerReportes(),
			cargarFotosReferencia()
		]);
		const resultados = {
			puntos: respuestas[0],
			qr: respuestas[1],
			reportes: respuestas[2],
			fotos: respuestas[3]
		};
		if (resultados.reportes.status === "rejected" && cerrarSesionSiExpirada(resultados.reportes.reason)) return false;

		if (resultados.puntos.status === "rejected") {
			$("bm-grid").setAttribute("aria-busy", "false");
			$("bm-summary").textContent = "No se pudieron cargar los bebederos.";
			if (cerrarSesionSiExpirada(resultados.puntos.reason)) return false;
			const retry = elemento("button", "btn-link", "Reintentar");
			retry.type = "button";
			retry.addEventListener("click", cargar);
			$("bm-load-error").replaceChildren(
				elemento("span", "", `No se pudieron cargar los bebederos. ${resultados.puntos.reason.message}`),
				retry
			);
			$("bm-load-error").hidden = false;
			return false;
		}

		puntos.splice(0, puntos.length, ...(resultados.puntos.value.data || []));
		if (resultados.qr.status === "fulfilled") {
			codigosPorBebedero = new Map();
			(resultados.qr.value.data || []).forEach((qr) => {
				if (qr.activo !== false && qr.bebedero_id != null) codigosPorBebedero.set(Number(qr.bebedero_id), qr);
			});
		} else codigosPorBebedero = new Map();

		if (resultados.reportes.status === "fulfilled") {
			reportesPorBebedero = contarReportes(resultados.reportes.value.reportes);
			reportesParciales = resultados.reportes.value.parcial;
		} else {
			reportesPorBebedero = new Map();
			reportesParciales = false;
		}
		fotosPorCodigo = resultados.fotos.status === "fulfilled" ? resultados.fotos.value : new Map();
		actualizarAvisos(resultados);
		poblarPabellones();
		render();
		const parametroPunto = new URLSearchParams(location.search).get("punto");
		if (parametroPunto !== null) {
			const idSolicitado = Number(parametroPunto);
			const puntoSolicitado = Number.isSafeInteger(idSolicitado) && idSolicitado > 0
				? puntos.find((punto) => punto.id === idSolicitado)
				: null;
			if (puntoSolicitado) {
				const disparador = [...document.querySelectorAll(".bm-card-open")]
					.find((boton) => boton.dataset.puntoId === String(idSolicitado));
				abrirDetalle(puntoSolicitado, disparador || $("bm-search"));
			} else $("bm-summary").textContent = "No se encontró el bebedero indicado en el enlace.";
			history.replaceState(null, "", location.pathname); // solo se abre la primera vez
		}
		return true;
	}

	function mostrarEstadoCreacion(mensaje, esError) {
		const aviso = esError ? $("bm-create-error") : $("bm-create-status");
		const otro = esError ? $("bm-create-status") : $("bm-create-error");
		otro.textContent = "";
		otro.hidden = true;
		aviso.textContent = mensaje || "";
		aviso.hidden = !mensaje;
	}

	function validarFotoReferencia(file) {
		if (!TIPOS_FOTO_REFERENCIA.has(file.type)) return "Formato no admitido. Usa una imagen JPEG, PNG o WebP.";
		if (!file.size || file.size > MAX_FOTO_REFERENCIA_BYTES) return "La imagen debe pesar más de 0 y como máximo 5 MB.";
		return "";
	}

	function comprobarImagenLocal(url) {
		return new Promise((resolve, reject) => {
			const imagen = new Image();
			imagen.onload = resolve;
			imagen.onerror = () => reject(new Error("El archivo no contiene una imagen que se pueda mostrar."));
			imagen.src = url;
		});
	}

	function mostrarEstadoFotoCreacion(mensaje, esError) {
		const aviso = esError ? $("bm-create-photo-error") : $("bm-create-photo-status");
		const otro = esError ? $("bm-create-photo-status") : $("bm-create-photo-error");
		otro.textContent = "";
		otro.hidden = true;
		aviso.textContent = mensaje || "";
		aviso.hidden = !mensaje;
	}

	function limpiarFotoCreacion(mensaje = "") {
		if (vistaPreviaFotoCreacion) URL.revokeObjectURL(vistaPreviaFotoCreacion.url);
		vistaPreviaFotoCreacion = null;
		const imagen = $("bm-create-photo-image");
		imagen.onload = null;
		imagen.onerror = null;
		imagen.removeAttribute("src");
		$("bm-create-photo-file").value = "";
		$("bm-create-photo-preview").hidden = true;
		mostrarEstadoFotoCreacion(mensaje, false);
	}

	async function seleccionarFotoCreacion() {
		const input = $("bm-create-photo-file");
		const file = input.files && input.files[0];
		input.value = "";
		if (!file) return;
		const error = validarFotoReferencia(file);
		if (error) {
			mostrarEstadoFotoCreacion(error, true);
			return;
		}

		let url;
		try {
			url = URL.createObjectURL(file);
			await comprobarImagenLocal(url);
		} catch (errorImagen) {
			if (url) URL.revokeObjectURL(url);
			mostrarEstadoFotoCreacion(errorImagen.message, true);
			return;
		}

		if (vistaPreviaFotoCreacion) URL.revokeObjectURL(vistaPreviaFotoCreacion.url);
		vistaPreviaFotoCreacion = { url, nombre: file.name };
		const imagen = $("bm-create-photo-image");
		imagen.alt = `Vista previa local de ${file.name}`;
		imagen.src = url;
		$("bm-create-photo-preview").hidden = false;
		mostrarEstadoFotoCreacion(
			`Vista previa local de ${file.name}. No se enviará ni guardará en el servidor.`,
			false
		);
	}

	async function cargarPabellonesCreacion() {
		const select = $("bm-create-pavilion");
		const submit = $("bm-create-submit");
		select.disabled = true;
		submit.disabled = true;
		select.replaceChildren(new Option("Cargando pabellones…", ""));
		mostrarEstadoCreacion("Cargando pabellones disponibles…", false);
		try {
			const respuesta = await pedir("/api/v1/pabellones", false);
			const pabellones = (respuesta.data || []).filter((pabellon) =>
				pabellon && pabellon.activo !== false
				&& Number.isSafeInteger(Number(pabellon.id)) && Number(pabellon.id) > 0
				&& typeof pabellon.nombre === "string" && pabellon.nombre.trim()
			);
			select.replaceChildren(new Option("Selecciona un pabellón", ""));
			pabellones.forEach((pabellon) => {
				select.add(new Option(`${pabellon.nombre.trim()} (#${pabellon.id})`, String(pabellon.id)));
			});
			if (puntoEnEdicion) select.value = String(puntoEnEdicion.pabellon_id);
			select.disabled = pabellones.length === 0;
			submit.disabled = pabellones.length === 0;
			if (pabellones.length) mostrarEstadoCreacion("", false);
			else mostrarEstadoCreacion("No hay pabellones activos disponibles para asociar el nuevo bebedero.", true);
		} catch (error) {
			select.replaceChildren(new Option("Pabellones no disponibles", ""));
			mostrarEstadoCreacion(`No se pudieron cargar los pabellones. ${error.message}`, true);
		}
	}

	const textoGuardar = () => (puntoEnEdicion ? "Guardar cambios" : "Crear bebedero");

	function abrirFormulario(disparador, punto = null) {
		const dialogo = $("bm-create-dialog");
		if (typeof dialogo.showModal !== "function") {
			$("bm-summary").textContent = "Este navegador no admite el diálogo para crear bebederos.";
			return;
		}
		if (dialogo.open) return;
		disparadorCreacion = disparador;
		puntoEnEdicion = punto;
		limpiarFotoCreacion();
		$("bm-create-form").reset();
		$("bm-create-code").setCustomValidity("");
		$("bm-create-state").value = "ACTIVO";
		$("bm-create-pavilion").replaceChildren(new Option("Cargando pabellones…", ""));
		$("bm-create-pavilion").disabled = true;
		$("bm-create-submit").disabled = true;
		$("bm-create-submit").textContent = textoGuardar();
		$("bm-create-title").textContent = punto ? `Editar ${punto.codigo}` : "Nuevo bebedero";
		// El código identifica la foto y va impreso en la etiqueta: no se edita.
		$("bm-create-code").readOnly = Boolean(punto);
		$("bm-create-state-field").hidden = Boolean(punto); // el estado se cambia en el detalle
		$("bm-create-photo").hidden = Boolean(punto);
		if (punto) {
			$("bm-create-code").value = punto.codigo;
			$("bm-create-latitude").value = punto.latitud;
			$("bm-create-longitude").value = punto.longitud;
		}
		mostrarEstadoCreacion("", false);
		dialogo.showModal();
		$(punto ? "bm-create-latitude" : "bm-create-code").focus();
		void cargarPabellonesCreacion();
	}

	function mensajeErrorCreacion(status, cuerpo) {
		if (status === 400) return cuerpo.error || "Revisa el código, estado, pabellón y coordenadas.";
		if (status === 403) return "Tu cuenta no tiene permiso para gestionar bebederos.";
		if (status === 404) return puntoEnEdicion ? "Este bebedero ya no existe. Recarga la página." : "El pabellón seleccionado ya no existe o no está activo. Recarga el formulario.";
		if (status === 409) return "Ya existe un bebedero con ese código. Elige otro código.";
		return cuerpo.error || `El servidor respondió ${status}.`;
	}

	async function crearBebedero(evento) {
		evento.preventDefault();
		if (guardandoCreacion) return;
		const formulario = $("bm-create-form");
		const codigoInput = $("bm-create-code");
		const codigo = codigoInput.value.trim().toUpperCase();
		codigoInput.value = codigo;
		codigoInput.setCustomValidity(
			/^BEB-[A-Z0-9]+(?:-[A-Z0-9]+)*$/.test(codigo) ? "" : "Usa el formato BEB- seguido de letras o números, por ejemplo BEB-GYM-01."
		);
		if (!formulario.reportValidity()) return;

		const latitud = Number($("bm-create-latitude").value);
		const longitud = Number($("bm-create-longitude").value);
		const pabellonId = Number($("bm-create-pavilion").value);
		if (!Number.isFinite(latitud) || latitud < -90 || latitud > 90
			|| !Number.isFinite(longitud) || longitud < -180 || longitud > 180
			|| !Number.isSafeInteger(pabellonId) || pabellonId < 1) {
			mostrarEstadoCreacion("Ingresa coordenadas dentro de rango y selecciona un pabellón válido.", true);
			return;
		}

		const submit = $("bm-create-submit");
		guardandoCreacion = true;
		submit.disabled = true;
		submit.textContent = "Guardando…";
		$("bm-create-close").disabled = true;
		$("bm-create-cancel").disabled = true;
		mostrarEstadoCreacion(puntoEnEdicion ? "Guardando los cambios…" : "Guardando el nuevo bebedero…", false);
		try {
			const respuesta = await fetch(`${API_BASE}/api/v1/bebederos${puntoEnEdicion ? `/${puntoEnEdicion.id}` : ""}`, {
				method: puntoEnEdicion ? "PUT" : "POST",
				headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
				body: JSON.stringify({
					latitud,
					longitud,
					pabellon_id: pabellonId,
					...(puntoEnEdicion ? {} : { codigo, estado: $("bm-create-state").value })
				})
			});
			if (respuesta.status === 401) {
				cerrarSesion();
				return;
			}
			const cuerpo = await respuesta.json().catch(() => ({}));
			if (!respuesta.ok) {
				const error = new Error(mensajeErrorCreacion(respuesta.status, cuerpo));
				error.status = respuesta.status;
				throw error;
			}

			if (puntoEnEdicion) {
				const actualizada = await cargar();
				$("bm-create-dialog").close();
				$("bm-summary").textContent = actualizada
					? `Cambios de ${codigo} guardados.`
					: `Cambios de ${codigo} guardados, pero no se pudo actualizar la grilla.`;
				return;
			}

			const fotoNoPersistida = Boolean(vistaPreviaFotoCreacion);
			$("bm-search").value = codigo;
			$("bm-filter-state").value = "";
			$("bm-filter-pavilion").value = "";
			$("bm-filter-reports").value = "";
			paginador.reiniciar();
			const listaActualizada = await cargar();
			const visible = listaActualizada && puntos.some((punto) => codigoNormalizado(punto.codigo) === codigo);
			$("bm-create-form").reset();
			$("bm-create-dialog").close();
			$("bm-summary").textContent = visible
				? `Bebedero ${codigo} creado y visible en la grilla.${fotoNoPersistida ? " La foto no se envió; vincúlala mediante manifest.json para persistirla." : ""}`
				: listaActualizada
					? `El servidor creó ${codigo}, pero no apareció al actualizar la grilla.${fotoNoPersistida ? " La foto no se envió; vincúlala mediante manifest.json para persistirla." : ""}`
					: `El servidor creó ${codigo}, pero no se pudo actualizar la grilla. Usa «Reintentar» para volver a cargarla.${fotoNoPersistida ? " La foto no se envió; vincúlala mediante manifest.json para persistirla." : ""}`;
		} catch (error) {
			if (error.status === undefined) {
				mostrarEstadoCreacion(`No se pudo conectar con el servidor. ${error.message}`, true);
			} else {
				mostrarEstadoCreacion(error.message, true);
			}
		} finally {
			guardandoCreacion = false;
			if ($("bm-create-dialog").open) {
				$("bm-create-close").disabled = false;
				$("bm-create-cancel").disabled = false;
				submit.disabled = $("bm-create-pavilion").disabled || !$("bm-create-pavilion").value;
				submit.textContent = textoGuardar();
			}
		}
	}

	function mostrarEstadoDetalle(mensaje, esError) {
		const aviso = esError ? $("bm-state-error") : $("bm-state-status");
		const otro = esError ? $("bm-state-status") : $("bm-state-error");
		otro.textContent = "";
		otro.hidden = true;
		aviso.textContent = mensaje || "";
		aviso.hidden = !mensaje;
	}

	function advertenciaActivacion() {
		if (!puntoActivo || puntoActivo.estado === "ACTIVO" || $("bm-state-select").value !== "ACTIVO") return "";
		const abiertos = reportesPorBebedero.get(puntoActivo.id) || 0;
		if (reportesDisponibles && abiertos > 0) {
			const cantidad = reportesParciales ? `al menos ${abiertos}` : String(abiertos);
			return `Advertencia: este bebedero tiene ${cantidad} reportes abiertos. Cambiarlo a Funciona no cierra esos reportes.`;
		}
		if (!reportesDisponibles || reportesParciales) {
			return "Advertencia: no se pudo confirmar que no haya reportes abiertos. Cambiar el estado no cierra ningún reporte.";
		}
		return "";
	}

	function actualizarAdvertenciaEstado() {
		const mensaje = advertenciaActivacion();
		$("bm-state-warning").textContent = mensaje;
		$("bm-state-warning").hidden = !mensaje;
	}

	function actualizarAyudaEstado() {
		const select = $("bm-state-select");
		const sinCambios = puntoActivo && estadoValido(puntoActivo.estado)
			&& !select.disabled && select.value === puntoActivo.estado;
		$("bm-state-hint").hidden = !sinCambios;
	}

	function puedeGuardarEstado(punto, siguiente) {
		return sessionStorage.getItem("kda_rol") === "ADMIN"
			&& Boolean(punto)
			&& estadoValido(punto.estado)
			&& estadoValido(siguiente)
			&& siguiente !== punto.estado;
	}

	function actualizarDisponibilidadGuardar(punto = puntoActivo) {
		$("bm-state-save").disabled = !puedeGuardarEstado(punto, $("bm-state-select").value);
	}

	function mostrarAvisoQr(mensaje, esError) {
		const aviso = esError ? $("bm-qr-error") : $("bm-qr-status");
		const otro = esError ? $("bm-qr-status") : $("bm-qr-error");
		otro.textContent = "";
		otro.hidden = true;
		aviso.textContent = mensaje || "";
		aviso.hidden = !mensaje;
	}

	function configurarEditor(punto) {
		const editor = $("bm-state-editor");
		const esAdmin = sessionStorage.getItem("kda_rol") === "ADMIN";
		editor.hidden = !esAdmin;
		$("bm-state-permission").hidden = esAdmin;
		mostrarEstadoDetalle("", false);
		mostrarEstadoDetalle("", true);
		$("bm-state-warning").hidden = true;
		$("bm-state-reload").hidden = true;
		const select = $("bm-state-select");
		if (!esAdmin) {
			select.disabled = true;
			actualizarDisponibilidadGuardar(punto);
			return;
		}

		const valido = estadoValido(punto.estado);
		select.value = valido ? punto.estado : "";
		select.disabled = !valido;
		actualizarDisponibilidadGuardar(punto);
		$("bm-state-save").textContent = "Guardar estado";
		actualizarAyudaEstado();
		actualizarAdvertenciaEstado();
		if (!valido) {
			mostrarEstadoDetalle("Estado desconocido. Las acciones están bloqueadas hasta validar el dato con el servidor.", true);
			$("bm-state-reload").hidden = false;
		}
	}

	function mostrarQr(punto) {
		const qr = codigosPorBebedero.get(punto.id);
		const imagen = $("bm-qr-image");
		imagen.onload = null;
		imagen.onerror = null;
		imagen.removeAttribute("src");
		imagen.hidden = true;
		$("bm-qr-url").hidden = true;
		$("bm-qr-url").textContent = "";
		mostrarAvisoQr("", false);
		mostrarAvisoQr("", true);
		$("bm-qr-fallback").hidden = Boolean(qr);
		$("bm-qr-fallback").textContent = qr
			? "Cargando código QR…"
			: codigosDisponibles
				? "Este bebedero no tiene un QR activo."
				: "No se pudo verificar si este bebedero tiene un QR activo.";
		$("bm-qr-print").hidden = !qr;
		$("bm-qr-copy").hidden = !qr;
		if (!qr) return;

		const urlImagen = `${API_BASE}/api/v1/codigos/${encodeURIComponent(qr.codigo)}/imagen.svg`;
		imagen.alt = `Código QR del bebedero ${punto.codigo}`;
		imagen.onload = () => {
			imagen.hidden = false;
			$("bm-qr-fallback").hidden = true;
		};
		imagen.onerror = () => {
			imagen.hidden = true;
			$("bm-qr-fallback").textContent = "No se pudo cargar el código QR.";
			$("bm-qr-fallback").hidden = false;
			$("bm-qr-print").hidden = true;
		};
		imagen.src = urlImagen;
		if (qr.url) {
			$("bm-qr-url").textContent = qr.url;
			$("bm-qr-url").hidden = false;
		}
	}

	function mostrarEstadoFotoEdicion(mensaje, esError) {
		const aviso = esError ? $("bm-photo-edit-error") : $("bm-photo-edit-status");
		const otro = esError ? $("bm-photo-edit-status") : $("bm-photo-edit-error");
		otro.textContent = "";
		otro.hidden = true;
		aviso.textContent = mensaje || "";
		aviso.hidden = !mensaje;
	}

	function mostrarFotoEnVisor(url, textoAlternativo) {
		const imagen = $("bm-photo-viewer-image");
		const fallback = $("bm-photo-viewer-fallback");
		imagen.onload = null;
		imagen.onerror = null;
		imagen.hidden = true;
		fallback.hidden = true;
		if (!url) {
			imagen.removeAttribute("src");
			fallback.hidden = false;
			return;
		}
		imagen.alt = textoAlternativo;
		imagen.onload = () => { imagen.hidden = false; fallback.hidden = true; };
		imagen.onerror = () => { imagen.hidden = true; fallback.hidden = false; };
		imagen.src = url;
	}

	function mostrarFotoReferencia(punto) {
		const imagen = $("bm-reference-photo");
		const expandir = $("bm-photo-expand");
		const fallback = $("bm-photo-fallback");
		const mapeo = fotosPorCodigo.get(codigoNormalizado(punto.codigo));
		const fotoLocal = fotosLocalesPorBebedero.get(punto.id);
		const origen = fotoLocal ? fotoLocal.url : mapeo && mapeo.imagen;
		const notaLocal = $("bm-photo-local-note");
		imagen.onload = null;
		imagen.onerror = null;
		imagen.removeAttribute("src");
		imagen.hidden = true;
		expandir.hidden = true;
		expandir.disabled = true;
		fallback.hidden = false;
		fallback.textContent = "Foto de referencia no disponible.";
		notaLocal.hidden = !fotoLocal;
		notaLocal.textContent = fotoLocal
			? "Vista previa local; no está guardada en el servidor."
			: "";
		if (!origen) return;

		imagen.alt = `Foto de referencia de ${punto.codigo}, ${nombrePabellon(punto)}.${fotoLocal ? " Vista previa local." : ""}`;
		imagen.onload = () => {
			imagen.hidden = false;
			fallback.hidden = true;
			expandir.hidden = false;
			expandir.disabled = false;
		};
		imagen.onerror = () => {
			imagen.removeAttribute("src");
			imagen.hidden = true;
			expandir.hidden = true;
			fallback.textContent = "No se pudo cargar la foto de referencia.";
			fallback.hidden = false;
			if (fotoLocal) mostrarEstadoFotoEdicion("No se pudo mostrar la vista previa local de la foto.", true);
		};
		imagen.src = origen;
	}

	async function seleccionarFotoEdicion() {
		const input = $("bm-photo-edit-file");
		const file = input.files && input.files[0];
		input.value = "";
		if (!file || !puntoActivo) return;
		const error = validarFotoReferencia(file);
		if (error) {
			mostrarEstadoFotoEdicion(error, true);
			return;
		}

		let url;
		try {
			url = URL.createObjectURL(file);
			await comprobarImagenLocal(url);
		} catch (errorImagen) {
			if (url) URL.revokeObjectURL(url);
			mostrarEstadoFotoEdicion(errorImagen.message, true);
			return;
		}
		if (!puntoActivo) {
			URL.revokeObjectURL(url);
			return;
		}

		const anterior = fotosLocalesPorBebedero.get(puntoActivo.id);
		fotosLocalesPorBebedero.set(puntoActivo.id, { url, nombre: file.name });
		mostrarFotoReferencia(puntoActivo);
		$("bm-photo-viewer-revert").hidden = false;
		if (!$("bm-photo-viewer").hidden) {
			mostrarFotoEnVisor(url, $("bm-reference-photo").alt);
		}
		if (anterior) URL.revokeObjectURL(anterior.url);
		mostrarEstadoFotoEdicion(
			`Vista previa local de ${file.name}. No se guardó en el servidor; vincúlala mediante manifest.json para persistirla.`,
			false
		);
	}

	function restaurarFotoOriginal() {
		if (!puntoActivo) return;
		const fotoLocal = fotosLocalesPorBebedero.get(puntoActivo.id);
		if (!fotoLocal) return;
		fotosLocalesPorBebedero.delete(puntoActivo.id);
		URL.revokeObjectURL(fotoLocal.url);
		mostrarFotoReferencia(puntoActivo);
		$("bm-photo-viewer-revert").hidden = true;
		if (!$("bm-photo-viewer").hidden) {
			const mapeo = fotosPorCodigo.get(codigoNormalizado(puntoActivo.codigo));
			mostrarFotoEnVisor(mapeo && mapeo.imagen, $("bm-reference-photo").alt);
		}
		mostrarEstadoFotoEdicion("Se quitó la vista previa local y se restauró la foto de manifest.json.", false);
	}

	function abrirDetalle(punto, disparador, enfocarEstado = false) {
		if (typeof $("bm-detail").showModal !== "function") {
			$("bm-summary").textContent = "Este navegador no admite el diálogo de detalle.";
			return;
		}
		puntoActivo = punto;
		disparadorDetalle = disparador;
		$("bm-detail-title").textContent = punto.codigo || `Bebedero #${punto.id}`;
		$("bm-detail-state").textContent = estadoDe(punto).texto;
		$("bm-detail-state").className = `bm-status bm-status-${estadoDe(punto).clase}`;
		$("bm-detail-pavilion").textContent = nombrePabellon(punto);
		const conteo = reportesPorBebedero.get(punto.id) || 0;
		$("bm-detail-reports").textContent = reportesDisponibles
			? (reportesParciales ? `Al menos ${conteo}` : String(conteo))
			: "No disponible";

		// Con las coordenadas guardadas, para que refleje las ediciones.
		$("bm-maps-link").href = `https://www.google.com/maps?q=${punto.latitud},${punto.longitud}`;
		$("bm-maps-link").hidden = false;
		$("bm-point-actions").hidden = sessionStorage.getItem("kda_rol") !== "ADMIN";
		$("bm-point-error").hidden = true;

		$("bm-detail-content").hidden = false;
		$("bm-photo-viewer").hidden = true;
		mostrarFotoReferencia(punto);
		mostrarQr(punto);
		configurarEditor(punto);
		$("bm-detail").showModal();
		if (enfocarEstado && sessionStorage.getItem("kda_rol") === "ADMIN") {
			(estadoValido(punto.estado) ? $("bm-state-select") : $("bm-state-reload")).focus();
		} else $("bm-detail-close").focus();
	}

	function editarPunto() {
		const punto = puntoActivo;
		const disparador = disparadorDetalle;
		if (!punto) return;
		cerrarDetalle();
		abrirFormulario(disparador, punto);
	}

	async function eliminarPunto() {
		const punto = puntoActivo;
		if (!punto) return;
		const abiertos = reportesPorBebedero.get(punto.id) || 0;
		const confirmado = await window.confirmarAccion({
			titulo: `Eliminar ${punto.codigo}`,
			mensaje: `Dejará de verse en el mapa y su QR dejará de funcionar.${abiertos ? ` Tiene ${abiertos} ${abiertos === 1 ? "reporte abierto" : "reportes abiertos"}.` : ""}\n\nPara recuperarlo, vuelve a crearlo con el mismo código.`
		});
		if (!confirmado) return;

		const boton = $("bm-point-delete");
		boton.disabled = true;
		boton.textContent = "Eliminando…";
		$("bm-point-error").hidden = true;
		try {
			const respuesta = await fetch(`${API_BASE}/api/v1/bebederos/${punto.id}`, {
				method: "DELETE",
				headers: { Authorization: `Bearer ${token()}` }
			});
			if (respuesta.status === 401) { cerrarSesion(); return; }
			// 404: otra persona ya lo eliminó; el resultado es el mismo.
			if (!respuesta.ok && respuesta.status !== 404) {
				const cuerpo = await respuesta.json().catch(() => ({}));
				throw new Error(respuesta.status === 403 ? "Tu cuenta no tiene permiso para eliminar bebederos." : cuerpo.error || `El servidor respondió ${respuesta.status}.`);
			}
			seleccionQr.delete(punto.id);
			cerrarDetalle();
			if (await cargar()) $("bm-summary").textContent = `${punto.codigo} eliminado.`;
		} catch (error) {
			$("bm-point-error").textContent = `No se pudo eliminar. ${error.message}`;
			$("bm-point-error").hidden = false;
		} finally {
			boton.disabled = false;
			boton.textContent = "Eliminar";
		}
	}

	function cerrarDetalle() {
		if ($("bm-detail").open) $("bm-detail").close();
	}

	function abrirFotoAmpliada() {
		if (!puntoActivo || $("bm-reference-photo").hidden) return;
		botonAmpliarFoto = $("bm-photo-expand");
		$("bm-detail-content").hidden = true;
		$("bm-photo-viewer").hidden = false;
		$("bm-detail").querySelector(".bm-dialog-panel").classList.add("bm-photo-mode");
		$("bm-photo-viewer-title").textContent = `Foto de referencia · ${puntoActivo.codigo}`;
		mostrarFotoEnVisor(
			$("bm-reference-photo").currentSrc || $("bm-reference-photo").src,
			$("bm-reference-photo").alt
		);
		$("bm-photo-viewer-revert").hidden = !fotosLocalesPorBebedero.has(puntoActivo.id);
		mostrarEstadoFotoEdicion("", false);
		$("bm-photo-viewer-close").focus();
	}

	function cerrarFotoAmpliada() {
		$("bm-photo-viewer").hidden = true;
		$("bm-detail").querySelector(".bm-dialog-panel").classList.remove("bm-photo-mode");
		$("bm-detail-content").hidden = false;
		$("bm-photo-viewer-image").removeAttribute("src");
		if (botonAmpliarFoto && botonAmpliarFoto.isConnected) botonAmpliarFoto.focus();
		botonAmpliarFoto = null;
	}

	function actualizarPunto(punto) {
		const indice = puntos.findIndex((item) => item.id === punto.id);
		if (indice !== -1) puntos[indice] = punto;
		puntoActivo = punto;
		render();
		$("bm-detail-state").textContent = estadoDe(punto).texto;
		$("bm-detail-state").className = `bm-status bm-status-${estadoDe(punto).clase}`;
		$("bm-state-select").value = estadoValido(punto.estado) ? punto.estado : "";
		$("bm-state-select").disabled = !estadoValido(punto.estado);
		actualizarDisponibilidadGuardar(punto);
		$("bm-state-save").textContent = "Guardar estado";
		$("bm-state-reload").hidden = estadoValido(punto.estado);
		actualizarAyudaEstado();
		actualizarAdvertenciaEstado();
	}

	async function recargarEstado() {
		if (!puntoActivo) return;
		const boton = $("bm-state-reload");
		boton.disabled = true;
		boton.textContent = "Recargando…";
		try {
			const respuesta = await pedir(`/api/v1/bebederos/${puntoActivo.id}`, false);
			if (!respuesta.data) throw new Error("El servidor no devolvió los datos del bebedero.");
			const actualizado = { ...puntoActivo, ...respuesta.data };
			actualizarPunto(actualizado);
			mostrarEstadoDetalle(
				estadoValido(actualizado.estado) ? "Estado validado desde el servidor." : "El estado sigue siendo desconocido.",
				!estadoValido(actualizado.estado)
			);
		} catch (error) {
			mostrarEstadoDetalle(`No se pudo validar el estado. ${error.message}`, true);
		} finally {
			boton.disabled = false;
			boton.textContent = "Reintentar recarga";
		}
	}

	async function guardarEstado() {
		if (!puntoActivo) return;
		const select = $("bm-state-select");
		const guardar = $("bm-state-save");
		const siguiente = select.value;
		if (!estadoValido(puntoActivo.estado) || !estadoValido(siguiente)) {
			mostrarEstadoDetalle("Estado no válido. Recarga los datos antes de cambiarlo.", true);
			actualizarDisponibilidadGuardar();
			return;
		}
		if (siguiente === puntoActivo.estado) {
			actualizarDisponibilidadGuardar();
			mostrarEstadoDetalle("No hay cambios que guardar. Selecciona un estado distinto al actual.", false);
			return;
		}
		const advertencia = advertenciaActivacion();
		const confirmacion = advertencia
			? `${advertencia}\n\n¿Deseas continuar y marcarlo como ${ESTADOS[siguiente].texto}?`
			: `¿Cambiar el estado de ${puntoActivo.codigo} a «${ESTADOS[siguiente].texto}»?`;
		let confirmado;
		try {
			if (typeof window.confirmarAccion !== "function") {
				throw new Error("El diálogo de confirmación no está disponible.");
			}
			confirmado = await window.confirmarAccion({
				titulo: "Confirmar cambio de estado",
				mensaje: confirmacion
			});
		} catch (error) {
			actualizarDisponibilidadGuardar();
			guardar.textContent = "Guardar estado";
			const detalle = error && error.message ? ` ${error.message}` : "";
			mostrarEstadoDetalle(`No se pudo abrir la confirmación; el cambio no se guardó.${detalle}`, true);
			$("bm-state-error").focus();
			return;
		}
		if (!confirmado) {
			select.value = puntoActivo.estado;
			actualizarDisponibilidadGuardar();
			actualizarAdvertenciaEstado();
			actualizarAyudaEstado();
			select.focus();
			return;
		}

		guardar.disabled = true;
		guardar.textContent = "Guardando…";
		mostrarEstadoDetalle(`Guardando el estado de ${puntoActivo.codigo}…`, false);
		$("bm-state-status").focus();
		try {
			const respuesta = await fetch(`${API_BASE}/api/v1/bebederos/${puntoActivo.id}`, {
				method: "PUT",
				headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
				body: JSON.stringify({ estado: siguiente })
			});
			if (respuesta.status === 401) { cerrarSesion(); return; }
			const cuerpo = await respuesta.json().catch(() => ({}));
			if (!respuesta.ok) {
				const mensaje = respuesta.status === 403
					? "Tu cuenta no puede cambiar el estado de los puntos."
					: respuesta.status === 404
						? "No se encontró el bebedero o ya fue desactivado. Se actualizará la grilla."
						: respuesta.status === 409
							? cuerpo.error
								? `El servidor detectó un conflicto al guardar: ${cuerpo.error}`
								: "El servidor detectó un conflicto al guardar. Verifica los datos y vuelve a intentarlo."
							: respuesta.status === 400
								? cuerpo.error || "El estado enviado no es válido. Selecciona una opción permitida."
								: cuerpo.error || `El servidor respondió ${respuesta.status}`;
				const error = new Error(mensaje);
				error.status = respuesta.status;
				throw error;
			}
			if (!cuerpo.data || !estadoValido(cuerpo.data.estado)) {
				const error = new Error("No se pudo validar el estado devuelto por el servidor. Recarga antes de continuar.");
				error.status = 0;
				throw error;
			}

			const actualizado = { ...puntoActivo, ...cuerpo.data };
			const coincideConFiltros = aplicarFiltros(actualizado);
			actualizarPunto(actualizado);
			const mensajeEstado = coincideConFiltros
				? `Estado de ${actualizado.codigo} actualizado.`
				: `Estado de ${actualizado.codigo} actualizado, pero el bebedero quedó oculto por los filtros. Usa «Limpiar filtros» para volver a mostrarlo.`;
			mostrarEstadoDetalle(mensajeEstado, false);
		} catch (error) {
			if (error.status === undefined) {
				select.disabled = true;
				guardar.disabled = true;
				$("bm-state-reload").hidden = false;
				mostrarEstadoDetalle(`No se pudo conectar con el servidor. ${error.message} Recarga el estado para confirmar si se guardó.`, true);
			} else if (error.status === 404) {
				select.disabled = true;
				guardar.disabled = true;
				$("bm-state-reload").hidden = true;
				mostrarEstadoDetalle(error.message, true);
				cargar();
			} else if (error.status === 0 || error.status === 409) {
				select.disabled = true;
				guardar.disabled = true;
				$("bm-state-reload").hidden = false;
				mostrarEstadoDetalle(error.message, true);
			} else {
				actualizarDisponibilidadGuardar();
				mostrarEstadoDetalle(error.message, true);
			}
			guardar.textContent = "Guardar estado";
			$("bm-state-error").focus();
		}
	}

	async function copiarCodigoQr() {
		if (!puntoActivo) return;
		const qr = codigosPorBebedero.get(puntoActivo.id);
		if (!qr) return;
		try {
			if (!navigator.clipboard || !navigator.clipboard.writeText) throw new Error("El portapapeles no está disponible en este navegador.");
			await navigator.clipboard.writeText(qr.codigo);
			mostrarAvisoQr(`Código QR ${qr.codigo} copiado.`, false);
		} catch (error) {
			mostrarAvisoQr(`No se pudo copiar el código QR. ${error.message}`, true);
		}
	}

	async function imprimirQr(punto) {
		const qr = codigosPorBebedero.get(punto.id);
		if (!qr) return;
		mostrarAvisoQr("", false);
		mostrarAvisoQr("", true);
		const raiz = $("bm-print-root");
		const etiqueta = elemento("div", "bm-print-label");
		const imagen = elemento("img");
		imagen.alt = `Código QR del bebedero ${punto.codigo}`;
		imagen.src = `${API_BASE}/api/v1/codigos/${encodeURIComponent(qr.codigo)}/imagen.svg`;
		etiqueta.append(
			elemento("h1", "", "KDA GOTA · Reporta un problema"),
			imagen,
			elemento("p", "", punto.codigo),
			elemento("p", "", nombrePabellon(punto)),
			elemento("p", "", qr.url || qr.codigo)
		);
		raiz.replaceChildren(etiqueta);
		try {
			await new Promise((resolve, reject) => {
				if (imagen.complete) {
					if (imagen.naturalWidth) resolve();
					else reject(new Error("No se pudo cargar el QR."));
					return;
				}
				imagen.onload = resolve;
				imagen.onerror = () => reject(new Error("No se pudo cargar el QR."));
			});
			raiz.hidden = false;
			window.addEventListener("afterprint", () => { raiz.hidden = true; }, { once: true });
			window.print();
		} catch (error) {
			raiz.hidden = true;
			mostrarAvisoQr(error.message, true);
		}
	}

	function irAImprimirSeleccion() {
		const ids = [...seleccionQr].filter((id) => codigosPorBebedero.has(id));
		if (!ids.length) return;
		const url = `etiquetas.html?ids=${encodeURIComponent(ids.join(","))}`;
		const ventana = window.open(url, "_blank");
		if (ventana) ventana.opener = null;
		else location.href = url;
	}

	// Solo "input": con "change" la grilla se redibuja al salir del campo y se pierde el clic en la tarjeta.
	$("bm-search").addEventListener("input", () => paginador.reiniciar());
	["input", "change"].forEach((evento) => {
		$("bm-filter-state").addEventListener(evento, () => paginador.reiniciar());
		$("bm-filter-pavilion").addEventListener(evento, () => paginador.reiniciar());
		$("bm-filter-reports").addEventListener(evento, () => paginador.reiniciar());
	});
	$("bm-clear-filters").addEventListener("click", () => {
		$("bm-search").value = "";
		$("bm-filter-state").value = "";
		$("bm-filter-pavilion").value = "";
		$("bm-filter-reports").value = "";
		paginador.reiniciar();
		$("bm-search").focus();
	});
	$("bm-clear-selection").addEventListener("click", () => {
		seleccionQr.clear();
		render();
	});
	$("bm-select-all").addEventListener("click", alternarSeleccionFiltrada);
	$("bm-print-selected").addEventListener("click", irAImprimirSeleccion);
	$("bm-create-open").addEventListener("click", (evento) => abrirFormulario(evento.currentTarget));
	$("bm-point-edit").addEventListener("click", editarPunto);
	$("bm-point-delete").addEventListener("click", eliminarPunto);
	$("bm-create-close").addEventListener("click", () => $("bm-create-dialog").close());
	$("bm-create-cancel").addEventListener("click", () => $("bm-create-dialog").close());
	$("bm-create-dialog").addEventListener("click", (evento) => {
		if (!guardandoCreacion && evento.target === $("bm-create-dialog")) $("bm-create-dialog").close();
	});
	$("bm-create-dialog").addEventListener("cancel", (evento) => {
		if (guardandoCreacion) evento.preventDefault();
	});
	$("bm-create-dialog").addEventListener("close", () => {
		limpiarFotoCreacion();
		if (disparadorCreacion && disparadorCreacion.isConnected) disparadorCreacion.focus();
		disparadorCreacion = null;
	});
	$("bm-create-photo-file").addEventListener("change", seleccionarFotoCreacion);
	$("bm-create-photo-remove").addEventListener("click", () => limpiarFotoCreacion("Se quitó la foto seleccionada."));
	$("bm-create-form").addEventListener("submit", crearBebedero);
	$("bm-detail-close").addEventListener("click", cerrarDetalle);
	$("bm-detail").addEventListener("close", () => {
		$("bm-photo-viewer").hidden = true;
		$("bm-detail").querySelector(".bm-dialog-panel").classList.remove("bm-photo-mode");
		$("bm-photo-viewer-image").removeAttribute("src");
		$("bm-detail-content").hidden = false;
		const destino = disparadorDetalle && disparadorDetalle.isConnected ? disparadorDetalle : $("bm-search");
		if (destino) destino.focus();
		disparadorDetalle = null;
		puntoActivo = null;
	});
	$("bm-detail").addEventListener("click", (evento) => {
		if (evento.target === $("bm-detail")) cerrarDetalle();
	});
	$("bm-detail").addEventListener("cancel", (evento) => {
		if (!$("bm-photo-viewer").hidden) {
			evento.preventDefault();
			cerrarFotoAmpliada();
		}
	});
	$("bm-photo-expand").addEventListener("click", abrirFotoAmpliada);
	$("bm-photo-viewer-close").addEventListener("click", cerrarFotoAmpliada);
	$("bm-photo-viewer-edit").addEventListener("click", () => $("bm-photo-edit-file").click());
	$("bm-photo-edit-file").addEventListener("change", seleccionarFotoEdicion);
	$("bm-photo-viewer-revert").addEventListener("click", restaurarFotoOriginal);
	$("bm-state-select").addEventListener("change", () => {
		mostrarEstadoDetalle("", false);
		mostrarEstadoDetalle("", true);
		actualizarDisponibilidadGuardar();
		actualizarAyudaEstado();
		actualizarAdvertenciaEstado();
	});
	$("bm-state-save").addEventListener("click", guardarEstado);
	$("bm-state-reload").addEventListener("click", recargarEstado);
	$("bm-qr-copy").addEventListener("click", copiarCodigoQr);
	$("bm-qr-print").addEventListener("click", () => { if (puntoActivo) imprimirQr(puntoActivo); });

	window.addEventListener("pagehide", (evento) => {
		if (evento.persisted) return;
		limpiarFotoCreacion();
		for (const foto of fotosLocalesPorBebedero.values()) URL.revokeObjectURL(foto.url);
		fotosLocalesPorBebedero.clear();
	});

	cargar();
})();
