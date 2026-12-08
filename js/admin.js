'use strict';
/* =========================================================
   Vista de ADMINISTRADOR
   ========================================================= */
const Admin = (() => {
  let carteraId = null;
  let carteras = [];
  let resumen = [];
  let logoNuevo; // undefined: sin cambio | null: quitar | string: nuevo logo

  const carteraActual = () => carteras.find(c => c.id === carteraId);

  function iniciar() {
    $('#form-cartera').addEventListener('submit', guardarCartera);
    $('#cart-logo').addEventListener('change', cambiarLogo);
    $('#btn-quitar-logo').addEventListener('click', () => {
      logoNuevo = null; $('#cart-logo').value = ''; mostrarPreview(null);
      avisar('El logo se quitará al guardar la empresa.');
      $('#cart-logo').focus();
    });
    $('#btn-cancelar-cartera').addEventListener('click', () => resetCartera(true));
    $('#lista-carteras').addEventListener('click', accionCartera);
    $('#admin-cartera').addEventListener('change', e => seleccionar(Number(e.target.value) || null));

    $('#form-cliente').addEventListener('submit', guardarCliente);
    $('#form-cliente').addEventListener('input', actualizarTotal);
    $('#cli-capital').addEventListener('input', recalcularHonorarios);
    $('#cli-estado').addEventListener('change', recalcularHonorarios);
    $('#btn-calc-iva').addEventListener('click', () => {
      const hon = parseNumero($('#cli-honorarios').value);
      $('#cli-iva').value = Math.round(hon * IVA);
      actualizarTotal();
      avisar(`IVA calculado: ${moneda(Math.round(hon * IVA))}.`);
    });
    $('#btn-cancelar-cliente').addEventListener('click', () => resetCliente(true));

    $('#form-importar').addEventListener('submit', importar);
    $('#btn-plantilla').addEventListener('click', descargarPlantilla);
    $('#admin-buscar').addEventListener('input', renderTablaClientes);
    $('#admin-tabla-clientes').addEventListener('click', accionCliente);

    $('#inf-mes').value = mesActual();
    $('#inf-gen-csv').addEventListener('click', informeGeneralCSV);
    $('#inf-gen-pdf').addEventListener('click', informeGeneralPDF);
    $('#inf-empresa').addEventListener('change', renderClientesInforme);
    $('#inf-ind-csv').addEventListener('click', () => informeIndividual(Number($('#inf-cliente').value), 'csv'));
    $('#inf-ind-pdf').addEventListener('click', () => informeIndividual(Number($('#inf-cliente').value), 'pdf'));

    $('#form-clave').addEventListener('submit', cambiarClave);
    $('#btn-exportar').addEventListener('click', exportar);
    $('#form-restaurar').addEventListener('submit', restaurar);

    $('#cart-plantilla').value = PLANTILLA_WA;
  }

  async function refrescar() {
    carteras = await Datos.carteras();
    if (carteraId && !carteras.some(c => c.id === carteraId)) carteraId = null;
    if (!carteraId && carteras.length) carteraId = carteras[0].id;
    await renderCarteras();
    renderSelect();
    await cargarClientes();
  }

  async function seleccionar(id) {
    carteraId = id;
    // El informe individual sigue a la empresa que se acaba de elegir.
    if (id) $('#inf-empresa').value = String(id);
    resetCliente();
    $('#admin-buscar').value = '';
    await renderCarteras();
    renderSelect();
    await cargarClientes();
  }

  /* ---------- Empresas / carteras ---------- */
  async function renderCarteras() {
    const cont = $('#lista-carteras');
    if (!carteras.length) {
      cont.innerHTML = '<p class="vacio">Aún no hay empresas registradas. Cree la primera con el formulario.</p>';
      return;
    }
    const stats = new Map();
    (await DB.todos('clientes')).forEach(c => {
      const s = stats.get(c.carteraId) || { n: 0, saldo: 0 };
      s.n++; s.saldo += totalCliente(c);
      stats.set(c.carteraId, s);
    });
    cont.innerHTML = `
      <div class="tabla-wrap" tabindex="0" role="region" aria-label="Empresas registradas">
      <table>
        <caption>Empresas registradas (${carteras.length})</caption>
        <thead><tr>
          <th scope="col">Logo</th><th scope="col">Empresa</th><th scope="col">NIT</th>
          <th scope="col" class="num">Clientes</th><th scope="col" class="num">Saldo total</th><th scope="col">Acciones</th>
        </tr></thead>
        <tbody>
        ${carteras.map(c => {
          const s = stats.get(c.id) || { n: 0, saldo: 0 };
          const n = esc(c.nombre);
          return `<tr${c.id === carteraId ? ' class="activa" aria-current="true"' : ''}>
            <td>${c.logo ? `<img class="logo-mini" src="${esc(c.logo)}" alt="">` : '<span class="sin-logo">Sin logo</span>'}</td>
            <th scope="row">${n}</th>
            <td>${esc(c.nit || '—')}</td>
            <td class="num">${s.n}</td>
            <td class="num">${moneda(s.saldo)}</td>
            <td><div class="acciones-fila">
              <button type="button" class="btn btn-sm" data-accion="ver" data-id="${c.id}">Ver clientes<span class="visually-hidden"> de ${n}</span></button>
              <button type="button" class="btn btn-sm btn-sec" data-accion="editar" data-id="${c.id}">Editar<span class="visually-hidden"> ${n}</span></button>
              <button type="button" class="btn btn-sm btn-sec btn-peligro" data-accion="eliminar" data-id="${c.id}">Eliminar<span class="visually-hidden"> ${n}</span></button>
            </div></td>
          </tr>`;
        }).join('')}
        </tbody>
      </table></div>`;
  }

  function renderSelect() {
    const sel = $('#admin-cartera');
    sel.innerHTML = carteras.length
      ? carteras.map(c => `<option value="${c.id}"${c.id === carteraId ? ' selected' : ''}>${esc(c.nombre)}</option>`).join('')
      : '<option value="">No hay carteras</option>';
    sel.disabled = !carteras.length;
  }

  async function accionCartera(e) {
    const b = e.target.closest('button[data-accion]');
    if (!b) return;
    const id = Number(b.dataset.id);
    const c = carteras.find(x => x.id === id);
    if (!c) return;
    if (b.dataset.accion === 'ver') {
      await seleccionar(id);
      $('#sec-clientes').scrollIntoView();
      $('#h-clientes').focus();
    } else if (b.dataset.accion === 'editar') {
      editarCartera(c);
    } else if (b.dataset.accion === 'eliminar') {
      if (!confirm(`¿Eliminar la empresa "${c.nombre}" con TODOS sus clientes y gestiones? Esta acción no se puede deshacer.`)) return;
      await DB.eliminarCartera(id);
      if (carteraId === id) carteraId = null;
      if (Number($('#cart-id').value) === id) resetCartera();
      await refrescar();
      avisar(`Empresa "${c.nombre}" eliminada.`);
      $('#h-empresas').focus();
    }
  }

  function editarCartera(c) {
    resetCartera();
    $('#cart-id').value = c.id;
    $('#cart-nombre').value = c.nombre;
    $('#cart-nit').value = c.nit || '';
    $('#cart-plantilla').value = c.plantilla || PLANTILLA_WA;
    mostrarPreview(c.logo || null);
    $('#legend-cartera').textContent = `Editar empresa: ${c.nombre}`;
    $('#btn-cancelar-cartera').hidden = false;
    $('#form-cartera').scrollIntoView();
    $('#cart-nombre').focus();
  }

  function resetCartera(enfocar = false) {
    const f = $('#form-cartera');
    f.reset(); limpiarErrores(f);
    $('#cart-id').value = '';
    $('#cart-plantilla').value = PLANTILLA_WA;
    logoNuevo = undefined;
    mostrarPreview(null);
    $('#legend-cartera').textContent = 'Nueva empresa';
    $('#btn-cancelar-cartera').hidden = true;
    if (enfocar) $('#cart-nombre').focus();
  }

  function mostrarPreview(src) {
    const img = $('#cart-logo-preview');
    img.hidden = !src;
    if (src) img.src = src; else img.removeAttribute('src');
    $('#btn-quitar-logo').hidden = !src;
  }

  async function cambiarLogo(e) {
    const file = e.target.files[0];
    limpiarErrores($('#form-cartera'));
    if (!file) return;
    try {
      logoNuevo = await leerImagen(file);
      mostrarPreview(logoNuevo);
    } catch (err) {
      e.target.value = '';
      mostrarErrores([[e.target, err.message]]);
    }
  }

  async function guardarCartera(e) {
    e.preventDefault();
    const f = e.target;
    limpiarErrores(f);
    const nombre = $('#cart-nombre').value.trim();
    if (mostrarErrores(nombre ? [] : [[$('#cart-nombre'), 'Escriba el nombre de la empresa.']])) return;

    const id = Number($('#cart-id').value) || null;
    const base = id ? await DB.obtener('carteras', id) : { creada: new Date().toISOString() };
    const obj = {
      ...base, nombre,
      nit: $('#cart-nit').value.trim(),
      plantilla: $('#cart-plantilla').value.trim() || PLANTILLA_WA
    };
    if (logoNuevo !== undefined) obj.logo = logoNuevo;
    const nuevoId = await DB.guardar('carteras', obj);
    if (!id) carteraId = nuevoId;
    resetCartera();
    await refrescar();
    avisar(id ? `Empresa "${nombre}" actualizada.` : `Empresa "${nombre}" creada. Ya puede cargar sus clientes.`);
    $('#cart-nombre').focus();
  }

  /* ---------- Clientes ---------- */
  async function cargarClientes() {
    const hay = !!carteraId;
    $('#admin-panel-clientes').hidden = !hay;
    $('#inf-panel').hidden = !hay;
    $('#admin-sin-cartera').hidden = hay;
    $('#inf-sin-cartera').hidden = hay;
    if (!hay) { $('#admin-cabecera').innerHTML = ''; resumen = []; return; }
    resumen = await Datos.resumen(carteraId, mesActual());
    $('#admin-cabecera').innerHTML = cabeceraCartera(carteraActual(), resumen);
    renderTablaClientes();
    renderSelectInforme();
  }

  function renderTablaClientes() {
    const q = normalizar($('#admin-buscar').value);
    const lista = resumen.filter(c => !q || normalizar(c.nombre).includes(q) || String(c.cedula).includes(q));
    const cont = $('#admin-tabla-clientes');
    $('#admin-conteo').textContent = `Mostrando ${lista.length} de ${resumen.length} clientes.`;
    if (!resumen.length) {
      cont.innerHTML = '<p class="vacio">Esta cartera aún no tiene clientes. Agréguelos con el formulario o cargue un archivo CSV.</p>';
      return;
    }
    if (!lista.length) { cont.innerHTML = '<p class="vacio">Ningún cliente coincide con la búsqueda.</p>'; return; }
    cont.innerHTML = `
      <table>
        <caption class="visually-hidden">Clientes de ${esc(carteraActual().nombre)}</caption>
        <thead><tr>
          <th scope="col">Cédula</th><th scope="col">Nombre</th><th scope="col">Teléfono</th><th scope="col">Estado</th>
          <th scope="col" class="num">Capital</th><th scope="col" class="num">Honorarios</th>
          <th scope="col" class="num">IVA</th><th scope="col" class="num">Total</th>
          <th scope="col">Última gestión</th><th scope="col" class="num">Gestiones del mes</th><th scope="col">Acciones</th>
        </tr></thead>
        <tbody>${lista.map(c => {
          const n = esc(c.nombre);
          return `<tr>
            <td>${esc(c.cedula)}</td>
            <th scope="row">${n}</th>
            <td>${c.telefono ? esc(c.telefono) : '<span class="sin-dato">Sin teléfono</span>'}</td>
            <td>${etiquetaEstado(c.estado)}</td>
            <td class="num">${moneda(c.capital)}</td>
            <td class="num">${moneda(c.honorarios)}</td>
            <td class="num">${moneda(c.iva)}</td>
            <td class="num"><strong>${moneda(c.total)}</strong></td>
            <td>${etiquetaTipo(c.ultima?.tipo)}${c.ultima ? `<span class="fecha-gestion">${esc(fechaHora(c.ultima.fecha))}</span>` : ''}</td>
            <td class="num">${c.gestionesMes}</td>
            <td><div class="acciones-fila">
              <button type="button" class="btn btn-sm btn-sec" data-accion="informe" data-id="${c.id}">Informe<span class="visually-hidden"> de ${n}</span></button>
              <button type="button" class="btn btn-sm btn-sec" data-accion="editar" data-id="${c.id}">Editar<span class="visually-hidden"> ${n}</span></button>
              <button type="button" class="btn btn-sm btn-sec btn-peligro" data-accion="eliminar" data-id="${c.id}">Eliminar<span class="visually-hidden"> ${n}</span></button>
            </div></td>
          </tr>`;
        }).join('')}</tbody>
      </table>`;
  }

  async function accionCliente(e) {
    const b = e.target.closest('button[data-accion]');
    if (!b) return;
    const id = Number(b.dataset.id);
    const c = resumen.find(x => x.id === id);
    if (!c) return;
    if (b.dataset.accion === 'editar') editarCliente(c);
    else if (b.dataset.accion === 'informe') informeIndividual(id, 'pdf');
    else if (b.dataset.accion === 'eliminar') {
      if (!confirm(`¿Eliminar al cliente ${c.nombre} (cédula ${c.cedula}) y todas sus gestiones?`)) return;
      await DB.eliminarCliente(id);
      if (Number($('#cli-id').value) === id) resetCliente();
      await cargarClientes();
      await renderCarteras();
      avisar(`Cliente ${c.nombre} eliminado.`);
      $('#admin-buscar').focus();
    }
  }

  function editarCliente(c) {
    resetCliente();
    $('#cli-id').value = c.id;
    $('#cli-cedula').value = c.cedula;
    $('#cli-nombre').value = c.nombre;
    $('#cli-telefono').value = c.telefono || '';
    $('#cli-correo').value = c.correo || '';
    $('#cli-capital').value = c.capital;
    $('#cli-estado').value = ESTADOS[c.estado] ? c.estado : '';
    $('#cli-honorarios').value = c.honorarios || '';
    $('#cli-iva').value = c.iva || '';
    actualizarTotal();
    $('#legend-cliente').textContent = `Editar cliente: ${c.nombre}`;
    $('#btn-cancelar-cliente').hidden = false;
    $('#form-cliente').scrollIntoView();
    $('#cli-cedula').focus();
  }

  function resetCliente(enfocar = false) {
    const f = $('#form-cliente');
    f.reset(); limpiarErrores(f);
    $('#cli-id').value = '';
    $('#legend-cliente').textContent = 'Agregar cliente';
    $('#btn-cancelar-cliente').hidden = true;
    actualizarTotal();
    if (enfocar) $('#cli-cedula').focus();
  }

  /** Honorarios = capital × % del estado (15 % prejurídico, 20 % jurídico).
      Si el IVA estaba calculado sobre los honorarios anteriores, también se actualiza. */
  function recalcularHonorarios() {
    const estado = $('#cli-estado').value;
    if (!ESTADOS[estado]) return;
    const antes = parseNumero($('#cli-honorarios').value);
    const hon = calcHonorarios(parseNumero($('#cli-capital').value), estado);
    $('#cli-honorarios').value = hon || '';
    const ivaTxt = $('#cli-iva').value.trim();
    if (ivaTxt && parseNumero(ivaTxt) === Math.round(antes * IVA)) $('#cli-iva').value = Math.round(hon * IVA) || '';
    actualizarTotal();
  }

  function actualizarTotal() {
    const t = ['#cli-capital', '#cli-honorarios', '#cli-iva'].reduce((s, sel) => s + parseNumero($(sel).value), 0);
    $('#cli-total').textContent = moneda(t);
    ayudaHonorarios();
  }

  /** Muestra bajo el campo cómo se calcularon los honorarios, o si fueron ajustados a mano. */
  function ayudaHonorarios() {
    const ayuda = $('#cli-honorarios-ayuda');
    const estado = $('#cli-estado').value;
    if (!ESTADOS[estado]) { ayuda.textContent = 'Elija el estado judicial para calcularlos. Puede ajustarlos a mano.'; return; }
    const capital = parseNumero($('#cli-capital').value);
    const calc = calcHonorarios(capital, estado);
    const pct = `${Math.round(ESTADOS[estado].pct * 100)} %`;
    ayuda.textContent = parseNumero($('#cli-honorarios').value) === calc
      ? `${pct} de ${moneda(capital)} = ${moneda(calc)}.`
      : `Ajustado a mano. Con ${nombreEstado(estado).toLowerCase()} serían ${moneda(calc)} (${pct}).`;
  }

  async function guardarCliente(e) {
    e.preventDefault();
    const f = e.target;
    limpiarErrores(f);
    const cedula = limpiarCedula($('#cli-cedula').value);
    const nombre = $('#cli-nombre').value.trim().replace(/\s+/g, ' ');
    const capital = $('#cli-capital').value.trim();
    const correo = $('#cli-correo').value.trim();
    const errores = [];
    if (!cedula) errores.push([$('#cli-cedula'), 'Escriba la cédula del cliente.']);
    else if (!/^[0-9A-Za-z-]{3,20}$/.test(cedula)) errores.push([$('#cli-cedula'), 'La cédula debe tener entre 3 y 20 números o letras.']);
    if (!nombre) errores.push([$('#cli-nombre'), 'Escriba el nombre del cliente.']);
    if (correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) errores.push([$('#cli-correo'), 'El correo no es válido. Ejemplo: nombre@correo.com']);
    if (!capital) errores.push([$('#cli-capital'), 'Escriba el valor capital.']);
    else if (parseNumero(capital) < 0) errores.push([$('#cli-capital'), 'El valor capital no puede ser negativo.']);
    const estado = $('#cli-estado').value;
    if (!ESTADOS[estado]) errores.push([$('#cli-estado'), 'Seleccione el estado judicial: prejurídico o jurídico.']);
    if (mostrarErrores(errores)) return;

    const id = Number($('#cli-id').value) || null;
    const base = id ? await DB.obtener('clientes', id) : { creado: new Date().toISOString() };
    const obj = {
      ...base, carteraId, cedula, nombre, correo, estado,
      telefono: $('#cli-telefono').value.trim(),
      capital: parseNumero(capital),
      honorarios: parseNumero($('#cli-honorarios').value),
      iva: parseNumero($('#cli-iva').value)
    };
    try {
      await DB.guardar('clientes', obj);
    } catch (err) {
      if (err && err.name === 'ConstraintError') {
        mostrarErrores([[$('#cli-cedula'), 'Ya existe un cliente con esta cédula en la cartera.']]);
        return;
      }
      throw err;
    }
    resetCliente();
    await cargarClientes();
    await renderCarteras();
    avisar(id ? `Cliente ${nombre} actualizado.` : `Cliente ${nombre} agregado.`);
    $('#cli-cedula').focus();
  }

  /* ---------- Carga masiva ---------- */
  const ALIAS = {
    cedula: ['cedula', 'documento', 'identificacion', 'cc', 'nit', 'numero de documento'],
    nombre: ['nombre', 'nombres', 'cliente', 'deudor', 'razon social', 'nombre completo'],
    telefono: ['telefono', 'celular', 'movil', 'whatsapp', 'tel', 'cel'],
    correo: ['correo', 'email', 'e-mail', 'mail'],
    capital: ['capital', 'valor capital', 'saldo capital'],
    estado: ['estado', 'estado judicial', 'etapa', 'estado juridico'],
    honorarios: ['honorarios', 'valor honorarios'],
    iva: ['iva', 'valor iva']
  };
  const indiceColumna = (enc, k) =>
    enc.findIndex(h => ALIAS[k].some(a => h === a || (a.length > 3 && h.includes(a))));

  async function importar(e) {
    e.preventDefault();
    const f = e.target;
    limpiarErrores(f);
    const input = $('#imp-archivo');
    const file = input.files[0];
    if (mostrarErrores(file ? [] : [[input, 'Seleccione un archivo de Excel (.xls, .xlsx) o CSV.']])) return;

    let filas;
    try {
      filas = await leerFilasArchivo(file);
    } catch (err) {
      mostrarErrores([[input, err.message]]);
      return;
    }
    // El encabezado puede no estar en la primera fila (títulos arriba): se busca en las 15 primeras.
    let filaEnc = -1, ix = {};
    for (let r = 0; r < Math.min(filas.length, 15) && filaEnc < 0; r++) {
      const enc = filas[r].map(normalizar);
      const prueba = {};
      Object.keys(ALIAS).forEach(k => { prueba[k] = indiceColumna(enc, k); });
      if (prueba.cedula >= 0 && prueba.nombre >= 0) { filaEnc = r; ix = prueba; }
    }
    if (filaEnc < 0) {
      mostrarErrores([[input, 'No se encontraron las columnas "cedula" y "nombre". Descargue la plantilla para ver el formato.']]);
      return;
    }
    if (ix.capital < 0) {
      mostrarErrores([[input, 'Falta la columna obligatoria "capital". Descargue la plantilla para ver el formato.']]);
      return;
    }
    if (filas.length <= filaEnc + 1) { mostrarErrores([[input, 'El archivo no tiene clientes debajo del encabezado.']]); return; }
    const crudo = (fila, k) => (ix[k] >= 0 ? fila[ix[k]] ?? '' : '');
    const val = (fila, k) => String(crudo(fila, k)).trim();
    const num = (fila, k) => parseNumero(typeof crudo(fila, k) === 'number' ? crudo(fila, k) : val(fila, k));
    const calcIva = $('#imp-iva').checked;
    const porCedula = new Map();
    const omitidas = [];
    const ahora = new Date().toISOString();
    filas.slice(filaEnc + 1).forEach((fila, i) => {
      const cedula = limpiarCedula(val(fila, 'cedula'));
      const nombre = val(fila, 'nombre').replace(/\s+/g, ' ');
      if (!cedula && !nombre && fila.every(x => String(x ?? '').trim() === '')) return; // fila vacía
      if (!cedula || !nombre) { omitidas.push(filaEnc + i + 2); return; }
      const estado = leerEstado(val(fila, 'estado'));
      const capital = num(fila, 'capital');
      const honorarios = val(fila, 'honorarios') ? num(fila, 'honorarios') : calcHonorarios(capital, estado);
      porCedula.set(cedula, {
        carteraId, cedula, nombre, creado: ahora,
        telefono: val(fila, 'telefono'),
        correo: val(fila, 'correo'),
        capital, ...(estado ? { estado } : {}),
        honorarios,
        iva: val(fila, 'iva') ? num(fila, 'iva') : (calcIva ? Math.round(honorarios * IVA) : 0)
      });
    });
    if (!porCedula.size) { mostrarErrores([[input, 'No se encontró ningún cliente con cédula y nombre en el archivo.']]); return; }
    const r = await DB.agregarClientes([...porCedula.values()], $('#imp-actualizar').checked);
    f.reset();
    await cargarClientes();
    await renderCarteras();

    const partes = [`Carga terminada: ${r.nuevos} clientes nuevos`];
    if (r.actualizados) partes.push(`${r.actualizados} actualizados`);
    if (r.duplicados.length) partes.push(`${r.duplicados.length} omitidos porque ya existían`);
    if (omitidas.length) partes.push(`${omitidas.length} filas sin cédula o nombre (filas ${omitidas.slice(0, 8).join(', ')}${omitidas.length > 8 ? '…' : ''})`);
    avisar(partes.join(', ') + '.');
  }

  function descargarPlantilla() {
    const filas = [
      ['cedula', 'nombre', 'telefono', 'correo', 'capital', 'estado', 'honorarios', 'iva'],
      ['1023456789', 'María Pérez Gómez', '3001234567', 'maria@correo.com', 1500000, 'prejuridico', 225000, 42750],
      ['80123456', 'Carlos Rodríguez', '3109876543', '', 2350000, 'juridico', 470000, 89300]
    ];
    if (window.XLSX) {
      const hoja = XLSX.utils.aoa_to_sheet(filas);
      hoja['!cols'] = [{ wch: 14 }, { wch: 30 }, { wch: 14 }, { wch: 26 }, { wch: 14 }, { wch: 14 }, { wch: 12 }];
      const libro = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(libro, hoja, 'Clientes');
      XLSX.writeFile(libro, 'plantilla_cartera.xlsx');
    } else {
      descargar('plantilla_cartera.csv', aCSV(filas));
    }
    avisar('Plantilla descargada.');
  }

  /* ---------- Informes ---------- */
  const mesInforme = () => $('#inf-mes').value || mesActual();

  /** Llena el selector de empresa del informe individual (por defecto, la cartera activa) y sus clientes. */
  async function renderSelectInforme() {
    const selE = $('#inf-empresa');
    const previa = Number(selE.value);
    const elegida = carteras.some(c => c.id === previa) ? previa : carteraId;
    selE.innerHTML = carteras.map(c =>
      `<option value="${c.id}"${c.id === elegida ? ' selected' : ''}>${esc(c.nombre)}</option>`).join('');
    selE.disabled = !carteras.length;
    await renderClientesInforme();
  }

  async function renderClientesInforme() {
    const sel = $('#inf-cliente');
    const previo = Number(sel.value);
    const empresaId = Number($('#inf-empresa').value);
    const lista = empresaId ? await Datos.clientes(empresaId) : [];
    sel.innerHTML = lista.length
      ? lista.map(c => `<option value="${c.id}"${c.id === previo ? ' selected' : ''}>${esc(c.nombre)} - ${esc(c.cedula)}</option>`).join('')
      : '<option value="">La empresa no tiene clientes</option>';
    sel.disabled = !lista.length;
    $('#inf-ind-csv').disabled = $('#inf-ind-pdf').disabled = !lista.length;
  }

  async function datosGenerales() {
    const mes = mesInforme();
    return { cartera: carteraActual(), mes, filas: await Datos.resumen(carteraId, mes) };
  }

  async function informeGeneralCSV() {
    const { cartera, mes, filas } = await datosGenerales();
    if (!filas.length) { alerta('La cartera no tiene clientes para el informe.'); return; }
    const rows = [[
      'Cédula', 'Nombre', 'Teléfono', 'Correo', 'Estado judicial', 'Capital', 'Honorarios', 'IVA', 'Total',
      `Gestiones en ${nombreMes(mes)}`, 'Gestiones totales',
      'Fecha última gestión', 'Tipo última gestión', 'Nota última gestión', 'Gestor última gestión'
    ]];
    filas.forEach(f => rows.push([
      f.cedula, f.nombre, f.telefono || '', f.correo || '', nombreEstado(f.estado), f.capital, f.honorarios, f.iva, f.total,
      f.gestionesMes, f.totalGestiones,
      f.ultima ? fechaHora(f.ultima.fecha) : 'Sin gestión', f.ultima?.tipo || '', f.ultima?.nota || '', f.ultima?.gestor || ''
    ]));
    descargar(`informe_general_${slug(cartera.nombre)}_${mes}.csv`, aCSV(rows));
    avisar('Informe general descargado.');
  }

  async function informeGeneralPDF() {
    const { cartera, mes, filas } = await datosGenerales();
    if (!filas.length) { alerta('La cartera no tiene clientes para el informe.'); return; }
    const suma = k => filas.reduce((s, f) => s + (Number(f[k]) || 0), 0);
    const cuerpo = `
      <h2>Resumen</h2>
      <dl>
        <div><dt>Clientes</dt><dd>${filas.length}</dd></div>
        <div><dt>Saldo total</dt><dd>${moneda(suma('total'))}</dd></div>
        <div><dt>Gestiones en ${esc(nombreMes(mes))}</dt><dd>${suma('gestionesMes')}</dd></div>
        <div><dt>Clientes gestionados en el mes</dt><dd>${filas.filter(f => f.gestionesMes).length}</dd></div>
      </dl>
      <table>
        <caption>Clientes, última gestión y gestiones de ${esc(nombreMes(mes))}</caption>
        <thead><tr>
          <th scope="col">Cédula</th><th scope="col">Nombre</th><th scope="col">Estado</th><th scope="col" class="num">Capital</th>
          <th scope="col" class="num">Honorarios</th><th scope="col" class="num">IVA</th><th scope="col" class="num">Total</th>
          <th scope="col">Última gestión</th><th scope="col" class="num">Gestiones del mes</th>
        </tr></thead>
        <tbody>${filas.map(f => `<tr>
          <td>${esc(f.cedula)}</td><th scope="row">${esc(f.nombre)}</th><td>${etiquetaEstado(f.estado)}</td>
          <td class="num">${moneda(f.capital)}</td><td class="num">${moneda(f.honorarios)}</td>
          <td class="num">${moneda(f.iva)}</td><td class="num">${moneda(f.total)}</td>
          <td>${f.ultima
            ? `<strong>${esc(f.ultima.tipo)}</strong> · ${esc(fechaHora(f.ultima.fecha))}<br><span class="nota">${esc(f.ultima.nota)}</span>`
            : 'Sin gestión'}</td>
          <td class="num">${f.gestionesMes}</td></tr>`).join('')}
        </tbody>
        <tfoot><tr>
          <th scope="row" colspan="3">Totales</th>
          <td class="num">${moneda(suma('capital'))}</td><td class="num">${moneda(suma('honorarios'))}</td>
          <td class="num">${moneda(suma('iva'))}</td><td class="num">${moneda(suma('total'))}</td>
          <td></td><td class="num">${suma('gestionesMes')}</td>
        </tr></tfoot>
      </table>`;
    abrirInforme('Informe general de cartera', cartera, cuerpo, `Gestiones contadas en ${nombreMes(mes)}`);
  }

  async function informeIndividual(id, formato) {
    if (!id) { alerta('Seleccione un cliente.'); return; }
    const c = await DB.obtener('clientes', id);
    if (!c) { alerta('No se encontró el cliente.'); return; }
    const cartera = carteras.find(x => x.id === c.carteraId) || carteraActual();
    // Detalle en orden cronológico: la gestión 1 es la más antigua.
    const gs = (await Datos.gestionesCliente(id)).slice().reverse();
    const nombreArchivo = `informe_${slug(c.nombre)}_${c.cedula}_${hoyArchivo()}`;
    const fecha = iso => new Date(iso).toLocaleDateString('es-CO', { dateStyle: 'medium' });
    const hora = iso => new Date(iso).toLocaleTimeString('es-CO', { timeStyle: 'short' });
    const origen = g => g.automatica ? 'Automática (WhatsApp)' : 'Manual';

    const ENC_CLIENTE = ['Cédula', 'Nombre', 'Teléfono', 'Correo', 'Estado judicial', 'Capital', 'Honorarios', 'IVA', 'Total'];
    const ENC_GESTION = ['N.º', 'Fecha', 'Hora', 'Tipo de contacto', 'Nota', 'Gestor', 'Fecha de pago acordada', 'Valor acordado', 'Origen'];

    if (formato === 'csv') {
      const rows = [
        ['Informe individual de cliente'], ['Empresa', cartera.nombre, cartera.nit ? 'NIT ' + cartera.nit : ''],
        [],
        ENC_CLIENTE,
        [c.cedula, c.nombre, c.telefono || '', c.correo || '', nombreEstado(c.estado), c.capital, c.honorarios, c.iva, totalCliente(c)],
        [],
        [`Detalle de gestiones (${gs.length})`],
        ENC_GESTION
      ];
      gs.forEach((g, i) => rows.push([
        i + 1, fecha(g.fecha), hora(g.fecha), g.tipo, g.nota, g.gestor || '',
        fechaCorta(g.fechaCompromiso), g.valorAcuerdo ?? '', origen(g)
      ]));
      if (!gs.length) rows.push(['Este cliente aún no tiene gestiones.']);
      if (window.XLSX) {
        const hoja = XLSX.utils.aoa_to_sheet(rows);
        hoja['!cols'] = [{ wch: 14 }, { wch: 30 }, { wch: 14 }, { wch: 26 }, { wch: 60 }, { wch: 20 },
          { wch: 22 }, { wch: 16 }, { wch: 22 }];
        const libro = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(libro, hoja, 'Informe');
        XLSX.writeFile(libro, nombreArchivo + '.xls', { bookType: 'biff8' });
      } else {
        descargar(nombreArchivo + '.csv', aCSV(rows));
      }
      avisar(`Informe de ${c.nombre} descargado.`);
      return;
    }

    const th = (t, num) => `<th scope="col"${num ? ' class="num"' : ''}>${esc(t)}</th>`;
    const cuerpo = `
      <style>@page{size:landscape}</style>
      <h2>Datos del cliente</h2>
      <table class="tabla-cliente">
        <thead><tr>${ENC_CLIENTE.map((t, i) => th(t, i >= 5)).join('')}</tr></thead>
        <tbody><tr>
          <td>${esc(c.cedula)}</td><td>${esc(c.nombre)}</td><td>${esc(c.telefono || '—')}</td><td>${esc(c.correo || '—')}</td>
          <td>${etiquetaEstado(c.estado)}</td><td class="num">${moneda(c.capital)}</td><td class="num">${moneda(c.honorarios)}</td>
          <td class="num">${moneda(c.iva)}</td><td class="num"><strong>${moneda(totalCliente(c))}</strong></td>
        </tr></tbody>
      </table>
      <h2>Detalle de gestiones (${gs.length})</h2>
      ${gs.length ? `<table class="tabla-gestiones">
        <thead><tr>${ENC_GESTION.map((t, i) => th(t, i === 0 || i === 7)).join('')}</tr></thead>
        <tbody>${gs.map((g, i) => `<tr>
          <td class="num">${i + 1}</td><td class="nowrap">${esc(fecha(g.fecha))}</td><td class="nowrap">${esc(hora(g.fecha))}</td><td>${etiquetaTipo(g.tipo)}</td>
          <td class="nota">${esc(g.nota)}</td><td>${esc(g.gestor || '—')}</td>
          <td>${esc(fechaCorta(g.fechaCompromiso) || '—')}</td>
          <td class="num">${g.valorAcuerdo ? moneda(g.valorAcuerdo) : '—'}</td><td>${esc(origen(g))}</td>
        </tr>`).join('')}</tbody></table>` : '<p>Este cliente aún no tiene gestiones.</p>'}`;
    abrirInforme(`Informe del cliente ${c.nombre}`, cartera, cuerpo);
  }

  /* ---------- Configuración ---------- */
  async function cambiarClave(e) {
    e.preventDefault();
    const f = e.target;
    limpiarErrores(f);
    const n = $('#clave-nueva').value, c = $('#clave-confirmar').value;
    const errores = [];
    if (n.length < 6) errores.push([$('#clave-nueva'), 'La clave debe tener al menos 6 caracteres.']);
    else if (n !== c) errores.push([$('#clave-confirmar'), 'Las claves no coinciden.']);
    if (mostrarErrores(errores)) return;
    await DB.guardarConfig('claveAdmin', n);
    await DB.guardarConfig('claveCambiada', true);
    f.reset();
    avisar('Clave de administrador actualizada.');
  }

  async function exportar() {
    descargar(`respaldo_gestionador_${hoyArchivo()}.json`, JSON.stringify(await DB.exportar()), 'application/json');
    avisar('Respaldo descargado.');
  }

  async function restaurar(e) {
    e.preventDefault();
    const f = e.target;
    limpiarErrores(f);
    const input = $('#res-archivo');
    const file = input.files[0];
    if (mostrarErrores(file ? [] : [[input, 'Seleccione el archivo de respaldo.']])) return;
    let datos;
    try {
      datos = JSON.parse(await file.text());
      if (datos.app !== 'crm_cobranza' || !Array.isArray(datos.clientes)) throw new Error();
    } catch {
      mostrarErrores([[input, 'El archivo no es un respaldo válido de Gestionador.']]);
      return;
    }
    if (!confirm('Se reemplazarán TODOS los datos actuales por los del respaldo. ¿Continuar?')) return;
    await DB.importar(datos);
    f.reset();
    carteraId = null;
    await refrescar();
    avisar(`Respaldo restaurado: ${datos.carteras.length} carteras, ${datos.clientes.length} clientes, ${datos.gestiones.length} gestiones.`);
  }

  return { iniciar, refrescar };
})();
