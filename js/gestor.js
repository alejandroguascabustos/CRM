'use strict';
/* =========================================================
   Vista de GESTIONADOR
   ========================================================= */
const Gestor = (() => {
  let carteraId = null;
  let cartera = null;
  let filas = [];
  let clienteActual = null;

  function iniciar() {
    $('#opciones-tipo').innerHTML = TIPOS_CONTACTO.map((t, i) => `
      <div class="opcion">
        <input type="radio" name="tipo" id="tipo-${i}" value="${esc(t)}">
        <label for="tipo-${i}">${esc(t)}</label>
      </div>`).join('');
    $('#gestor-filtro').innerHTML = [
      '<option value="">Todos los clientes</option>',
      '<option value="__sin">Sin ninguna gestión</option>',
      '<option value="__sinmes">Sin gestión este mes</option>',
      ...TIPOS_CONTACTO.map(t => `<option value="${esc(t)}">${esc(t)}</option>`)
    ].join('');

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
      else if (b.dataset.accion === 'whatsapp') enviarWhatsApp(id, true);
    });

    const dlg = $('#dlg-gestion');
    $('#dlg-cerrar').addEventListener('click', () => dlg.close());
    dlg.addEventListener('close', () => {
      if (clienteActual) enfocarBoton('gestionar', clienteActual.id);
    });
    $('#form-gestion').addEventListener('change', e => {
      if (e.target.name === 'tipo') $('#campos-acuerdo').hidden = e.target.value !== 'Acuerdo';
    });
    $('#form-gestion').addEventListener('submit', guardarGestion);
    $('#dlg-wa').addEventListener('click', () => clienteActual && enviarWhatsApp(clienteActual.id, false));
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

  function renderTabla() {
    const q = normalizar($('#gestor-buscar').value);
    const filtro = $('#gestor-filtro').value;
    const lista = filas.filter(c => {
      if (q && !normalizar(c.nombre).includes(q) && !String(c.cedula).includes(q)) return false;
      if (filtro === '__sin') return !c.ultima;
      if (filtro === '__sinmes') return c.gestionesMes === 0;
      if (filtro) return c.ultima?.tipo === filtro;
      return true;
    });
    $('#gestor-conteo').textContent = `Mostrando ${lista.length} de ${filas.length} clientes.`;
    const cont = $('#gestor-tabla');
    if (!filas.length) { cont.innerHTML = '<p class="vacio" style="padding:1rem">Esta cartera aún no tiene clientes cargados.</p>'; return; }
    if (!lista.length) { cont.innerHTML = '<p class="vacio" style="padding:1rem">Ningún cliente coincide con la búsqueda o el filtro.</p>'; return; }
    cont.innerHTML = `
      <table>
        <caption class="visually-hidden">Clientes de ${esc(cartera.nombre)} con su última gestión</caption>
        <thead><tr>
          <th scope="col">Cédula</th><th scope="col">Cliente</th><th scope="col">Teléfono</th>
          <th scope="col" class="num">Saldo total</th><th scope="col">Última gestión</th>
          <th scope="col" class="num">Gestiones del mes</th><th scope="col">Acciones</th>
        </tr></thead>
        <tbody>${lista.map(c => {
          const n = esc(c.nombre);
          return `<tr>
            <td>${esc(c.cedula)}</td>
            <th scope="row">${n}</th>
            <td>${c.telefono ? esc(c.telefono) : '<span class="sin-dato">Sin teléfono</span>'}</td>
            <td class="num"><strong>${moneda(c.total)}</strong></td>
            <td>${etiquetaTipo(c.ultima?.tipo)}
              ${c.ultima ? `<span class="fecha-gestion">${esc(fechaHora(c.ultima.fecha))}</span>
              <p class="nota-corta" title="${esc(c.ultima.nota)}">${esc(c.ultima.nota)}</p>` : ''}</td>
            <td class="num">${c.gestionesMes}</td>
            <td><div class="acciones-fila">
              <button type="button" class="btn btn-sm" data-accion="gestionar" data-id="${c.id}">Gestionar<span class="visually-hidden"> a ${n}</span></button>
              <button type="button" class="btn btn-sm btn-wa" data-accion="whatsapp" data-id="${c.id}">WhatsApp<span class="visually-hidden"> a ${n}</span></button>
            </div></td>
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
    $('#dlg-cliente').innerHTML = `
      <dl>
        <div><dt>Cédula</dt><dd>${esc(c.cedula)}</dd></div>
        <div><dt>Teléfono</dt><dd>${esc(c.telefono || 'Sin teléfono')}</dd></div>
        <div><dt>Correo</dt><dd>${esc(c.correo || 'Sin correo')}</dd></div>
        <div><dt>Estado judicial</dt><dd>${etiquetaEstado(c.estado)}</dd></div>
        <div><dt>Capital</dt><dd>${moneda(c.capital)}</dd></div>
        <div><dt>Honorarios</dt><dd>${moneda(c.honorarios)}</dd></div>
        <div><dt>IVA</dt><dd>${moneda(c.iva)}</dd></div>
        <div><dt>Total a pagar</dt><dd>${moneda(c.total)}</dd></div>
        <div><dt>Gestiones este mes</dt><dd>${c.gestionesMes}</dd></div>
      </dl>`;
    const f = $('#form-gestion');
    f.reset(); limpiarErrores(f);
    $('#fs-tipo').removeAttribute('aria-invalid');
    $('#campos-acuerdo').hidden = true;
    await renderHistorial();
    $('#dlg-gestion').showModal();
    $('#tipo-0').focus();
  }

  async function renderHistorial() {
    const gs = await Datos.gestionesCliente(clienteActual.id);
    $('#dlg-historial').innerHTML = gs.length ? gs.map(g => `
      <li>
        <p class="meta">${etiquetaTipo(g.tipo)} <time datetime="${esc(g.fecha)}">${esc(fechaHora(g.fecha))}</time>${g.gestor ? ' · ' + esc(g.gestor) : ''}</p>
        <p class="nota">${esc(g.nota)}</p>
        ${g.fechaCompromiso || g.valorAcuerdo ? `<p><strong>Acuerdo:</strong> ${esc(fechaCorta(g.fechaCompromiso))}${g.valorAcuerdo ? ' · ' + moneda(g.valorAcuerdo) : ''}</p>` : ''}
      </li>`).join('') : '<li>Este cliente aún no tiene gestiones.</li>';
  }

  async function guardarGestion(e) {
    e.preventDefault();
    const f = e.target;
    limpiarErrores(f);
    $('#fs-tipo').removeAttribute('aria-invalid');
    const tipo = f.querySelector('input[name="tipo"]:checked')?.value;
    const nota = $('#gestion-nota').value.trim();
    if (!tipo) {
      $('#tipo-error').textContent = 'Seleccione el tipo de contacto.';
      $('#fs-tipo').setAttribute('aria-invalid', 'true');
    }
    const errores = nota ? [] : [[$('#gestion-nota'), 'Escriba la nota de la gestión.']];
    if (!tipo) { mostrarErrores(errores); $('#tipo-0').focus(); return; }
    if (mostrarErrores(errores)) return;

    const g = {
      clienteId: clienteActual.id, carteraId, tipo, nota,
      fecha: new Date().toISOString(),
      gestor: Sesion.get()?.nombre || ''
    };
    if (tipo === 'Acuerdo') {
      g.fechaCompromiso = $('#gestion-fecha-compromiso').value || '';
      const v = $('#gestion-valor').value.trim();
      if (v) g.valorAcuerdo = parseNumero(v);
    }
    await DB.agregar('gestiones', g);
    await cargar();
    clienteActual = filas.find(x => x.id === clienteActual.id);
    $('#dlg-gestion').close();
    avisar(`Gestión "${tipo}" guardada para ${clienteActual.nombre}.`);
  }

  /* ---------- WhatsApp con un clic ---------- */
  async function enviarWhatsApp(id, desdeTabla) {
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
    if (desdeTabla) enfocarBoton('whatsapp', id);
    else {
      clienteActual = filas.find(x => x.id === id);
      await renderHistorial();
    }
  }

  return { iniciar, refrescar };
})();
