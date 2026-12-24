// Capa de acceso al backend KDA. Traduce la forma de datos del API
// (Prisma/SQLite) a la que espera el mapa (app.js) y viceversa.
(function () {
	const API_BASE = (window.KDA_CONFIG && window.KDA_CONFIG.API_BASE) || "";

	// El backend maneja 3 estados; el mapa usa etiquetas más descriptivas.
	const ESTADO_BACKEND_A_FRONT = {
		"ACTIVO": "operativo",
		"MANTENIMIENTO": "revision",
		"FUERA DE SERVICIO": "fuera_servicio"
	};

	// Convierte un bebedero del API al punto que dibuja el mapa.
	function mapearBebedero(b) {
		const nombre = (b.pabellon && b.pabellon.nombre) || "Campus PUCP";
		return {
			id: b.id, // id numérico real del backend (se usa al reportar)
			title: `Bebedero - ${nombre}`,
			codigo: b.codigo || "",
			lat: b.latitud,
			lng: b.longitud,
			tipo: "Bebederos",
			estado: ESTADO_BACKEND_A_FRONT[b.estado] || "desconocido",
			ubicacion: nombre,
			ultimoReporte: b.updatedAt ? String(b.updatedAt).slice(0, 10) : "—",
			reportes: Array.isArray(b.reportes) ? b.reportes.length : 0
		};
	}

	async function getBebederos() {
		const res = await fetch(`${API_BASE}/api/v1/bebederos`);
		if (!res.ok) throw new Error(`API bebederos respondió ${res.status}`);
		const json = await res.json();
		return (json.data || []).map(mapearBebedero);
	}

	async function getBebedero(id) {
		const res = await fetch(`${API_BASE}/api/v1/bebederos/${encodeURIComponent(id)}`);
		const json = await res.json().catch(() => ({}));
		if (!res.ok) throw new Error(json.error || `API bebedero respondió ${res.status}`);
		return json.data;
	}

	// Crea un reporte real en el backend.
	// { bebedero_id, tipoProblema, descripcion, correo }
	// Con foto se envía multipart (campo "foto"); sin foto, JSON como antes.
	async function crearReporte({ bebedero_id, tipoProblema, descripcion, correo, foto }) {
		const campos = {
			tipo: "PENDIENTE",
			estado: tipoProblema,                 // Reporte.estado guarda el tipo de problema
			fecha_revision: new Date().toISOString(),
			bebedero_id: String(Number(bebedero_id))
		};
		if (descripcion) campos.observacion = descripcion;
		if (correo) campos.correo_reporte = correo;
		const opts = { method: "POST" };
		if (foto) {
			const fd = new FormData();
			Object.entries(campos).forEach(([k, v]) => fd.append(k, v));
			fd.append("foto", foto);
			opts.body = fd;
		} else {
			opts.headers = { "Content-Type": "application/json" };
			opts.body = JSON.stringify({ ...campos, bebedero_id: Number(bebedero_id) });
		}
		const res = await fetch(`${API_BASE}/api/v1/reportes`, opts);
		const json = await res.json().catch(() => ({}));
		if (!res.ok) throw Object.assign(new Error(json.error || `API reportes respondió ${res.status}`), { status: res.status });
		return json.data;
	}

	// Códigos de las etiquetas QR (lectura pública): [{ codigo, bebedero_id, activo }]
	async function getCodigos() {
		const res = await fetch(`${API_BASE}/api/v1/codigos`);
		if (!res.ok) throw new Error(`API códigos respondió ${res.status}`);
		const json = await res.json();
		return (json.data || []).map(c => ({ codigo: String(c.codigo).toUpperCase(), bebedero_id: c.bebedero_id, activo: c.activo !== false }));
	}

	window.KDA_API = { API_BASE, getBebederos, getBebedero, crearReporte, getCodigos };
})();
