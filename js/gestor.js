'use strict';
/* =========================================================
   Vista de GESTIONADOR
   ========================================================= */
const Gestor = (() => {
  let carteraId = null;
  let cartera = null;
  let filas = [];
  let clienteActual = null;
  let telMarcado = '';       // número indicado para la gestión que se está registrando
  let tipoConfirmado = null; // último resultado aceptado (para volver a él si se cancela el número)
  let telAceptado = false;

  function iniciar() {
    $('#opciones-tipo').innerHTML = TIPOS_CONTACTO.map((t, i) => `
      <div class="opcion">
        <input type="radio" name="tipo" id="tipo-${i}" value="${esc(t)}">
        <label for="tipo-${i}">${esc(t)}</label>
      </div>`).join('');
    $('#gestor-filtro').innerHTML = [
      '<option value="">Todos los clientes</option>',
      '<optgroup label="Estado de cobro">',
      ...Object.entries(GRUPOS_COBRO).map(([k, g]) => `<option value="__g:${k}">${esc(g.nombre)}</option>`),
      '</optgroup>',
      '<optgroup label="Otros">',
      '<option value="__sin">Sin ninguna gestión</option>',
      '<option value="__sinmes">Sin gestión este mes</option>',
      '</optgroup>',
      '<optgroup label="Última gestión">',
      ...TIPOS_CONTACTO.map(t => `<option value="${esc(t)}">${esc(t)}</option>`),
      '</optgroup>'
    ].join('');
    $('#gestor-orden').addEventListener('change', renderTabla);

    $('#gestor-cartera').addEventListener('change', async e => {
      carteraId = Number(e.target.value) || null;
      $('#gestor-buscar').value = '';
      await cargar();
    });
    $('#gestor-buscar').addEventListener('input', renderTabla);
    $('#gestor-filtro').addEventListener('change', renderTabla);
    $('#gestor-tabla').addEventListener('click', e => {
      const b = e.target.closest('button[data-accion]');
      if (!b) return;
      const id = Number(b.dataset.id);
      if (b.dataset.accion === 'gestionar') abrirGestion(id);
    });

    const dlg = $('#dlg-gestion');
    $('#dlg-cerrar').addEventListener('click', () => dlg.close());
    dlg.addEventListener('close', () => {
      if (clienteActual) enfocarBoton('gestionar', clienteActual.id);
    });
    $('#form-gestion').addEventListener('change', e => {
      if (e.target.name !== 'tipo') return;
      mostrarCamposTipo(e.target.value);
      // Si ya se indicó el número en otro resultado de llamada, se conserva; si no, se pide.
      if (TIPOS_LLAMADA.includes(e.target.value) && !telMarcado) pedirTelefono(e.target.value);
      else tipoConfirmado = e.target.value;
    });
    $('#form-gestion').addEventListener('submit', guardarGestion);

    $('#btn-cambiar-tel').addEventListener('click', () => {
      const tipo = tipoElegido();
      if (tipo) pedirTelefono(tipo);
    });
    $('#form-telefono').addEventListener('submit', aceptarTelefono);
    $('#btn-tel-cancelar').addEventListener('click', () => $('#dlg-telefono').close());
    $('#tel-conocidos').addEventListener('click', e => {
      const b = e.target.closest('button[data-tel]');
      if (!b) return;
      $('#tel-marcado').value = b.dataset.tel;
      $('#form-telefono').requestSubmit();
    });
    $('#dlg-telefono').addEventListener('close', telefonoCerrado);
    $('#dlg-wa').addEventListener('click', () => clienteActual && enviarWhatsApp(clienteActual.id));
  }

  async function refrescar() {
    const carteras = await Datos.carteras();
    const hay = carteras.length > 0;
    $('#gestor-sin-cartera').hidden = hay;
    $('#gestor-panel').hidden = !hay;
    if (!hay) { carteraId = null; return; }
    if (!carteras.some(c => c.id === carteraId)) carteraId = carteras[0].id;
    $('#gestor-cartera').innerHTML = carteras
      .map(c => `<option value="${c.id}"${c.id === carteraId ? ' selected' : ''}>${esc(c.nombre)}</option>`).join('');
    await cargar();
  }

  async function cargar() {
    if (!carteraId) return;
    cartera = await DB.obtener('carteras', carteraId);
    filas = await Datos.resumen(carteraId, mesActual());
    $('#gestor-cabecera').innerHTML = cabeceraCartera(cartera, filas);
    renderTabla();
  }

  const ORDENES = {
    prioridad: (a, b) => a.e.p - b.e.p || b.c.total - a.c.total,
    saldo: (a, b) => b.c.total - a.c.total,
    nombre: (a, b) => a.c.nombre.localeCompare(b.c.nombre, 'es')
  };

  function renderTabla() {
    const q = normalizar($('#gestor-buscar').value);
    const filtro = $('#gestor-filtro').value;
    const lista = filas.map(c => ({ c, e: estadoCobro(c) })).filter(({ c, e }) => {
      if (q && !normalizar(c.nombre).includes(q) && !String(c.cedula).includes(q)) return false;
      if (filtro.startsWith('__g:')) return e.grupo === filtro.slice(4);
      if (filtro === '__sin') return !c.ultima;
      if (filtro === '__sinmes') return c.gestionesMes === 0;
      if (filtro) return c.ultima?.tipo === filtro;
      return true;
    }).sort(ORDENES[$('#gestor-orden').value] || ORDENES.prioridad);
    $('#gestor-conteo').textContent = `Mostrando ${lista.length} de ${filas.length} clientes.`;
    const cont = $('#gestor-tabla');
    if (!filas.length) { cont.innerHTML = '<p class="vacio">Esta cartera aún no tiene clientes cargados.</p>'; return; }
    if (!lista.length) { cont.innerHTML = '<p class="vacio">Ningún cliente coincide con la búsqueda o el filtro.</p>'; return; }
    cont.innerHTML = `
      <table class="cola-cobro tabla-resp">
        <caption class="visually-hidden">Cola de cobro de ${esc(cartera.nombre)}</caption>
        <thead><tr>
          <th scope="col">Nombre</th><th scope="col">Cédula</th>
          <th scope="col" class="num">Total</th><th scope="col">Último resultado de gestión</th>
          <th scope="col"><span class="visually-hidden">Acción</span></th>
        </tr></thead>
        <tbody>${lista.map(({ c }) => {
          const n = esc(c.nombre);
          return `<tr>
            <th scope="row" class="celda-titulo">${n}</th>
            <td data-label="Cédula">${esc(c.cedula)}</td>
            <td class="num" data-label="Total"><span class="monto">${moneda(c.total)}</span></td>
            <td class="celda-ancha" data-label="Último resultado">${etiquetaTipo(c.ultima?.tipo)}${c.ultima ? `<span class="fecha-gestion">${esc(fechaHora(c.ultima.fecha))}</span>` : ''}</td>
            <td class="col-accion col-acciones"><button type="button" class="btn btn-sm" data-accion="gestionar" data-id="${c.id}">Gestionar<span class="visually-hidden"> a ${n}</span></button></td>
          </tr>`;
        }).join('')}</tbody>
      </table>`;
  }

  function enfocarBoton(accion, id) {
    const b = $(`#gestor-tabla button[data-accion="${accion}"][data-id="${id}"]`);
    if (b) b.focus(); else $('#gestor-buscar').focus();
  }

  /* ---------- Ventana de gestión ---------- */
  async function abrirGestion(id) {
    clienteActual = filas.find(f => f.id === id);
    if (!clienteActual) return;
    const c = clienteActual;
    $('#dlg-titulo').textContent = `Gestión: ${c.nombre}`;
    const e = estadoCobro(c);
    $('#dlg-cliente').innerHTML = `
      <div class="ficha">
        <div class="ficha-deudor">
          <p class="ficha-estado">${etiquetaCobro(c)} ${etiquetaEstado(c.estado)}</p>
          <dl class="ficha-datos">
            <div><dt>Cédula</dt><dd>${esc(c.cedula)}</dd></div>
            <div><dt>Celular</dt><dd>${esc(c.telefono || 'Sin teléfono')}</dd></div>
            ${(() => { const otros = telefonosCliente(c).filter(t => claveTelefono(t) !== claveTelefono(c.telefono));
              return otros.length ? `<div><dt>Otros números</dt><dd>${otros.map(esc).join('<br>')}</dd></div>` : ''; })()}
            <div><dt>Correo</dt><dd>${esc(c.correo || 'Sin correo')}</dd></div>
            <div><dt>Gestiones este mes</dt><dd>${c.gestionesMes}</dd></div>
          </dl>
          ${e.grupo === 'promesa' || e.grupo === 'vencida' ? `<p class="ficha-promesa ${GRUPOS_COBRO[e.grupo].clase}">
            <strong>${e.grupo === 'vencida' ? 'Promesa incumplida' : 'Promesa de pago'}:</strong>
            ${esc(fechaCorta(c.acuerdo.fechaCompromiso))}${c.acuerdo.valorAcuerdo ? ' · ' + moneda(c.acuerdo.valorAcuerdo) : ''}</p>` : ''}
        </div>
        <table class="estado-cuenta">
          <caption>Estado de cuenta</caption>
          <tbody>
            <tr><th scope="row">Capital</th><td class="num">${moneda(c.capital)}</td></tr>
            <tr><th scope="row">Honorarios de cobranza</th><td class="num">${moneda(c.honorarios)}</td></tr>
            <tr><th scope="row">IVA sobre honorarios</th><td class="num">${moneda(c.iva)}</td></tr>
          </tbody>
          <tfoot><tr><th scope="row">Total a pagar</th><td class="num">${moneda(c.total)}</td></tr></tfoot>
        </table>
      </div>`;
    const f = $('#form-gestion');
    f.reset(); limpiarErrores(f);
    $('#fs-tipo').removeAttribute('aria-invalid');
    telMarcado = ''; tipoConfirmado = null;
    mostrarCamposTipo(null);
    await renderHistorial();
    $('#dlg-gestion').showModal();
    $('#tipo-0').focus();
  }

  const tipoElegido = () => $('#form-gestion input[name="tipo"]:checked')?.value || null;

  /** Muestra los campos propios del resultado elegido y el número marcado si es una llamada. */
  function mostrarCamposTipo(tipo) {
    $('#campos-acuerdo').hidden = tipo !== 'Acuerdo';
    $('#campos-pago').hidden = tipo !== 'Ya pagó';
    if (tipo === 'Ya pagó' && !$('#gestion-fecha-pago').value) $('#gestion-fecha-pago').value = hoyYMD();
    const conTel = TIPOS_LLAMADA.includes(tipo) && !!telMarcado;
    $('#tel-elegido').hidden = !conTel;
    $('#tel-elegido-num').textContent = conTel ? telMarcado : '';
  }

  /** Ventana para indicar a qué número se llamó, con accesos rápidos a los números ya registrados. */
  async function pedirTelefono(tipo) {
    const ultimoUsado = (await Datos.gestionesCliente(clienteActual.id)).find(g => g.telefono)?.telefono;
    const conocidos = telefonosCliente(clienteActual);
    const f = $('#form-telefono');
    limpiarErrores(f);
    $('#dlg-tel-tipo').textContent = tipo;
    $('#tel-conocidos').innerHTML = conocidos.map(t =>
      `<button type="button" class="btn btn-sm btn-sec" data-tel="${esc(t)}">${esc(t)}</button>`).join('');
    $('#tel-marcado').value = telMarcado || ultimoUsado || conocidos[0] || '';
    telAceptado = false;
    $('#dlg-telefono').showModal();
    $('#tel-marcado').focus();
    $('#tel-marcado').select();
  }

  function aceptarTelefono(e) {
    e.preventDefault();
    const f = e.target;
    limpiarErrores(f);
    const input = $('#tel-marcado');
    const digitos = limpiarTelefono(input.value);
    if (!digitos) { mostrarErrores([[input, 'Escriba el número al que llamó.']]); return; }
    if (digitos.length < 7 || digitos.length > 15) {
      mostrarErrores([[input, 'El número debe tener entre 7 y 15 dígitos.']]); return;
    }
    telMarcado = input.value.trim();
    tipoConfirmado = tipoElegido();
    telAceptado = true;
    $('#dlg-telefono').close();
  }

  /** Al cerrar sin aceptar, se vuelve al resultado anterior para no guardar una llamada sin número. */
  function telefonoCerrado() {
    if (!telAceptado) {
      $$('#form-gestion input[name="tipo"]').forEach(r => { r.checked = r.value === tipoConfirmado; });
    }
    const tipo = tipoElegido();
    mostrarCamposTipo(tipo);
    const radio = $$('#form-gestion input[name="tipo"]').find(r => r.value === tipo) || $('#tipo-0');
    radio.focus();
  }

  /** Agrega el número a los números de contacto del cliente si aún no lo tiene. */
  async function registrarTelefonoCliente(clienteId, tel) {
    const c = await DB.obtener('clientes', clienteId);
    if (!c) return false;
    if (telefonosCliente(c).some(t => claveTelefono(t) === claveTelefono(tel))) return false;
    if (String(c.telefono || '').trim()) c.telefonos = [...(c.telefonos || []), tel];
    else c.telefono = tel; // sin teléfono principal: este pasa a serlo
    await DB.guardar('clientes', c);
    return true;
  }

  async function renderHistorial() {
    const gs = await Datos.gestionesCliente(clienteActual.id);
    $('#dlg-historial').innerHTML = gs.length ? gs.map(g => `
      <li class="${claseTipo(g.tipo)}-linea">
        <p class="meta">${etiquetaTipo(g.tipo)} <time datetime="${esc(g.fecha)}">${esc(fechaHora(g.fecha))}</time>${g.gestor ? ' · ' + esc(g.gestor) : ''}${g.telefono ? ' · Tel. ' + esc(g.telefono) : ''}</p>
        <p class="nota">${esc(g.nota)}</p>
        ${g.valorPagado ? `<p><strong>Pago:</strong> ${moneda(g.valorPagado)}${g.fechaPago ? ' · ' + esc(fechaCorta(g.fechaPago)) : ''}</p>` : ''}
        ${g.fechaCompromiso || g.valorAcuerdo ? `<p><strong>Acuerdo:</strong> ${esc(fechaCorta(g.fechaCompromiso))}${g.valorAcuerdo ? ' · ' + moneda(g.valorAcuerdo) : ''}</p>` : ''}
      </li>`).join('') : '<li class="historial-vacio">Este cliente aún no tiene gestiones. Esta será la primera.</li>';
  }

  async function guardarGestion(e) {
    e.preventDefault();
    const f = e.target;
    limpiarErrores(f);
    $('#fs-tipo').removeAttribute('aria-invalid');
    const tipo = f.querySelector('input[name="tipo"]:checked')?.value;
    const nota = $('#gestion-nota').value.trim();
    if (!tipo) {
      $('#tipo-error').textContent = 'Seleccione el resultado del contacto.';
      $('#fs-tipo').setAttribute('aria-invalid', 'true');
    }
    const errores = [];
    const valorPagado = parseNumero($('#gestion-valor-pagado').value.trim());
    if (tipo === 'Ya pagó' && !(valorPagado > 0)) errores.push([$('#gestion-valor-pagado'), 'Escriba el valor que pagó el cliente.']);
    if (!nota) errores.push([$('#gestion-nota'), 'Escriba la nota de la gestión.']);
    if (!tipo) { mostrarErrores(errores); $('#tipo-0').focus(); return; }
    if (mostrarErrores(errores)) return;
    const esLlamada = TIPOS_LLAMADA.includes(tipo);
    if (esLlamada && !telMarcado) { pedirTelefono(tipo); return; }

    const g = {
      clienteId: clienteActual.id, carteraId, tipo, nota,
      fecha: new Date().toISOString(),
      gestor: Sesion.get()?.nombre || ''
    };
    if (esLlamada) g.telefono = telMarcado;
    if (tipo === 'Acuerdo') {
      g.fechaCompromiso = $('#gestion-fecha-compromiso').value || '';
      const v = $('#gestion-valor').value.trim();
      if (v) g.valorAcuerdo = parseNumero(v);
    }
    if (tipo === 'Ya pagó') {
      g.valorPagado = valorPagado;
      g.fechaPago = $('#gestion-fecha-pago').value || hoyYMD();
    }
    await DB.agregar('gestiones', g);
    const telNuevo = esLlamada && await registrarTelefonoCliente(clienteActual.id, telMarcado);
    await cargar();
    clienteActual = filas.find(x => x.id === clienteActual.id);
    $('#dlg-gestion').close();
    avisar((tipo === 'Ya pagó'
      ? `Pago de ${moneda(g.valorPagado)} registrado para ${clienteActual.nombre}.`
      : `Gestión "${tipo}" guardada para ${clienteActual.nombre}.`)
      + (telNuevo ? ` El número ${telMarcado} se agregó a sus números de contacto.` : ''));
  }

  /* ---------- WhatsApp con un clic ---------- */
  async function enviarWhatsApp(id) {
    const c = filas.find(f => f.id === id);
    if (!c) return;
    const tel = telefonoWA(c.telefono);
    if (!tel || tel.length < 10) {
      alerta(`${c.nombre} no tiene un celular válido. Pida al administrador que lo registre.`);
      return;
    }
    const texto = aplicarPlantilla(cartera.plantilla, c, cartera);
    // Se abre de inmediato (antes de cualquier espera) para que el navegador no la bloquee.
    window.open(enlaceWA(tel, texto), '_blank', 'noopener');
    await DB.agregar('gestiones', {
      clienteId: c.id, carteraId, tipo: 'WhatsApp',
      nota: `Mensaje automático de WhatsApp enviado: ${texto}`,
      fecha: new Date().toISOString(),
      gestor: Sesion.get()?.nombre || '',
      automatica: true
    });
    await cargar();
    avisar(`WhatsApp abierto para ${c.nombre}. Quedó registrado como gestión.`);
    clienteActual = filas.find(x => x.id === id);
    await renderHistorial();
  }

  return { iniciar, refrescar };
})();
