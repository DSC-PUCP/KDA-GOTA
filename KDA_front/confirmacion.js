(function () {
	"use strict";

	let dialogo;
	let titulo;
	let mensaje;
	let cancelar;
	let confirmar;
	let resolver;
	let disparador;

	function terminar(resultado) {
		if (!resolver) return;
		const resolverActual = resolver;
		const disparadorActual = disparador;
		resolver = null;
		disparador = null;
		if (dialogo.open) dialogo.close();
		if (disparadorActual && disparadorActual.isConnected) disparadorActual.focus();
		resolverActual(resultado);
	}

	function crearDialogo() {
		dialogo = document.createElement("dialog");
		dialogo.className = "confirmacion";
		dialogo.setAttribute("role", "dialog");
		dialogo.setAttribute("aria-modal", "true");
		dialogo.setAttribute("aria-labelledby", "confirmacion-titulo");
		dialogo.setAttribute("aria-describedby", "confirmacion-mensaje");

		titulo = document.createElement("h2");
		titulo.id = "confirmacion-titulo";
		mensaje = document.createElement("p");
		mensaje.id = "confirmacion-mensaje";

		const acciones = document.createElement("div");
		acciones.className = "confirmacion-acciones";
		cancelar = document.createElement("button");
		cancelar.type = "button";
		cancelar.className = "btn-sec";
		cancelar.textContent = "Cancelar";
		confirmar = document.createElement("button");
		confirmar.type = "button";
		confirmar.className = "btn-principal";
		confirmar.textContent = "Confirmar";
		acciones.append(cancelar, confirmar);
		dialogo.append(titulo, mensaje, acciones);
		document.body.appendChild(dialogo);

		cancelar.addEventListener("click", () => terminar(false));
		confirmar.addEventListener("click", () => terminar(true));
		dialogo.addEventListener("cancel", (evento) => {
			evento.preventDefault();
			terminar(false);
		});
		dialogo.addEventListener("click", (evento) => {
			if (evento.target === dialogo) terminar(false);
		});
	}

	window.confirmarAccion = function (opciones) {
		if (!dialogo) crearDialogo();
		if (dialogo.open) return Promise.resolve(false);

		const config = opciones || {};
		titulo.textContent = config.titulo || "Confirmar acción";
		mensaje.textContent = config.mensaje || "¿Seguro que quieres realizar esta acción?";
		disparador = document.activeElement;
		return new Promise((resolve) => {
			resolver = resolve;
			dialogo.showModal();
			cancelar.focus();
		});
	};
})();
