'use strict';
/* =========================================================
   Utilidades compartidas
   ========================================================= */
const $ = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

const TIPOS_CONTACTO = [
  'Contacto sin acuerdo', 'Acuerdo', 'No contacto', 'Mensaje de voz', 'WhatsApp', 'Correo', 'Investigación'
];
const PLANTILLA_WA = 'Hola {nombre}, le saludamos de parte de {empresa}. Le recordamos que tiene una obligación pendiente por {total}. Responda este mensaje para acordar su pago. Gracias.';
const IVA = 0.19;
/** Estado judicial del cliente y porcentaje de honorarios sobre el capital. */
const ESTADOS = {
  prejuridico: { nombre: 'Prejurídico', pct: 0.15 },
  juridico: { nombre: 'Jurídico', pct: 0.20 }
};
const nombreEstado = e => ESTADOS[e]?.nombre || 'Sin definir';
const etiquetaEstado = e =>
  `<span class="etiqueta ${ESTADOS[e] ? 'est-' + e : 't-ninguna'}">${esc(nombreEstado(e))}</span>`;
const calcHonorarios = (capital, estado) => ESTADOS[estado] ? Math.round((Number(capital) || 0) * ESTADOS[estado].pct) : 0;
/** Convierte el texto de un archivo ("Pre-jurídico", "JURIDICO"...) a la clave del estado, o '' si no se reconoce. */
function leerEstado(v) {
  const s = normalizar(v).replace(/[^a-z]/g, '');
  if (s.startsWith('pre')) return 'prejuridico';
  if (s.startsWith('jur')) return 'juridico';
  return '';
}

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const _fmtMoneda = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });
const moneda = n => _fmtMoneda.format(Number(n) || 0);
const totalCliente = c => (Number(c.capital) || 0) + (Number(c.honorarios) || 0) + (Number(c.iva) || 0);

const pad = n => String(n).padStart(2, '0');
const mesActual = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const enMes = (iso, mes) => !!iso && mesActual(new Date(iso)) === mes;
function nombreMes(mes) {
  const [a, m] = mes.split('-').map(Number);
  return new Date(a, m - 1, 1).toLocaleDateString('es-CO', { month: 'long', year: 'numeric' });
}
const fechaHora = iso => iso
  ? new Date(iso).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })
  : 'Sin gestión';
const fechaCorta = ymd => ymd
  ? new Date(ymd + 'T00:00:00').toLocaleDateString('es-CO', { dateStyle: 'medium' })
  : '';
const hoyArchivo = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

const normalizar = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const slug = s => normalizar(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'archivo';
const claseTipo = tipo => 't-' + (tipo ? slug(tipo) : 'ninguna');
const etiquetaTipo = tipo => `<span class="etiqueta ${claseTipo(tipo)}">${esc(tipo || 'Sin gestión')}</span>`;
const limpiarCedula = v => String(v ?? '').replace(/[\s.,]/g, '').trim();

/** Convierte "1.500.000", "1500000,50", "$ 1,500,000.50" a número. */
function parseNumero(v) {
  if (typeof v === 'number') return v;
  let s = String(v ?? '').replace(/[^\d.,-]/g, '');
  if (!s) return 0;
  const p = s.includes('.'), c = s.includes(',');
  if (p && c) {
    s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (c) {
    s = (/,\d{1,2}$/.test(s) && s.split(',').length === 2) ? s.replace(',', '.') : s.replace(/,/g, '');
  } else if (p) {
    if (s.split('.').length > 2 || /\.\d{3}$/.test(s)) s = s.replace(/\./g, '');
  }
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : 0;
}

/* ===== CSV ===== */
function parseCSV(texto) {
  texto = texto.replace(/^﻿/, '');
  const primera = texto.split(/\r?\n/)[0] || '';
  const cuenta = ch => primera.split(ch).length - 1;
  const sep = [';', ',', '\t'].sort((a, b) => cuenta(b) - cuenta(a))[0];
  const filas = [];
  let fila = [], campo = '', comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (comillas) {
      if (ch === '"') {
        if (texto[i + 1] === '"') { campo += '"'; i++; } else comillas = false;
      } else campo += ch;
    } else if (ch === '"') comillas = true;
    else if (ch === sep) { fila.push(campo); campo = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && texto[i + 1] === '\n') i++;
      fila.push(campo); filas.push(fila); fila = []; campo = '';
    } else campo += ch;
  }
  if (campo !== '' || fila.length) { fila.push(campo); filas.push(fila); }
  return filas.filter(f => f.some(x => x.trim() !== ''));
}

function celdaCSV(v) {
  if (typeof v === 'number') return String(Math.round(v * 100) / 100).replace('.', ',');
  let s = String(v ?? '');
  if (/^[=+\-@]/.test(s)) s = "'" + s; // evita fórmulas al abrir en Excel
  return /[;"\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
/** CSV con ; y BOM para que Excel en español lo abra con tildes y columnas correctas. */
const aCSV = filas => '﻿' + filas.map(f => f.map(celdaCSV).join(';')).join('\r\n');

function descargar(nombre, contenido, tipo = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([contenido], { type: tipo }));
  const a = document.createElement('a');
  a.href = url; a.download = nombre;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

async function leerTexto(file) {
  const buf = await file.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
  catch { return new TextDecoder('windows-1252').decode(buf); } // CSV de Excel en Windows
}

/** Lee .xls, .xlsx, .ods o .csv y devuelve una matriz de filas (primera hoja del libro). */
async function leerFilasArchivo(file) {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (ext === 'csv' || ext === 'txt') return parseCSV(await leerTexto(file));
  if (!['xls', 'xlsx', 'xlsm', 'ods'].includes(ext)) {
    throw new Error('Formato no admitido. Use un archivo .xls, .xlsx o .csv.');
  }
  if (!window.XLSX) throw new Error('No se pudo cargar el lector de Excel. Recargue la página.');
  let libro;
  try {
    libro = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  } catch {
    throw new Error('No se pudo leer el archivo de Excel. Verifique que no esté dañado ni protegido con contraseña.');
  }
  const hoja = libro.Sheets[libro.SheetNames[0]];
  if (!hoja) throw new Error('El libro de Excel no tiene hojas.');
  // raw: los números llegan como número (sin formato de miles), el texto como texto.
  // range: 0 y blankrows: true mantienen la numeración de filas igual a la de Excel (para los avisos).
  return XLSX.utils.sheet_to_json(hoja, { header: 1, raw: true, defval: '', blankrows: true, range: 0 });
}

function leerImagen(file, max = 320) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) return reject(new Error('El archivo no es una imagen.'));
    if (file.size > 2 * 1024 * 1024) return reject(new Error('La imagen supera 2 MB.'));
    const lector = new FileReader();
    lector.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    lector.onload = () => {
      const url = lector.result;
      if (file.type === 'image/svg+xml') return resolve(url);
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const cv = document.createElement('canvas');
        cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        resolve(cv.toDataURL('image/png'));
      };
      img.onerror = () => reject(new Error('No se pudo leer la imagen.'));
      img.src = url;
    };
    lector.readAsDataURL(file);
  });
}

/* ===== WhatsApp ===== */
function telefonoWA(tel) {
  let d = String(tel ?? '').replace(/\D/g, '');
  if (!d) return '';
  if (d.length === 10 && d.startsWith('3')) d = '57' + d; // celular colombiano
  return d;
}
function aplicarPlantilla(tpl, c, cartera) {
  const v = {
    nombre: c.nombre, cedula: c.cedula, empresa: cartera?.nombre || '',
    capital: moneda(c.capital), honorarios: moneda(c.honorarios), iva: moneda(c.iva), total: moneda(totalCliente(c))
  };
  return (tpl || PLANTILLA_WA).replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m));
}
const enlaceWA = (tel, texto) => `https://wa.me/${tel}?text=${encodeURIComponent(texto)}`;

/* ===== Avisos accesibles ===== */
const _timers = {};
function _mostrarToast(id, msg) {
  const el = document.getElementById(id);
  el.textContent = '';
  el.classList.remove('visible');
  // pequeño retraso para que el lector de pantalla anuncie mensajes repetidos
  setTimeout(() => { el.textContent = msg; el.classList.add('visible'); }, 60);
  clearTimeout(_timers[id]);
  _timers[id] = setTimeout(() => el.classList.remove('visible'), 7000);
}
const avisar = msg => _mostrarToast('aviso', msg);
const alerta = msg => _mostrarToast('alerta', msg);

/* ===== Validación de formularios ===== */
function limpiarErrores(form) {
  $$('[aria-invalid="true"]', form).forEach(el => el.removeAttribute('aria-invalid'));
  $$('.error-campo', form).forEach(el => { el.textContent = ''; });
}
function marcarError(input, msg) {
  input.setAttribute('aria-invalid', 'true');
  const id = input.id + '-error';
  let p = document.getElementById(id);
  if (!p) {
    p = document.createElement('p');
    p.id = id; p.className = 'error-campo';
    (input.closest('.input-con-boton') || input).insertAdjacentElement('afterend', p);
    const d = input.getAttribute('aria-describedby');
    input.setAttribute('aria-describedby', d ? `${id} ${d}` : id);
  }
  p.textContent = msg;
}
/** errores: [[input, mensaje], ...]. Marca todos y enfoca el primero. */
function mostrarErrores(errores) {
  errores.forEach(([el, m]) => marcarError(el, m));
  if (errores.length) errores[0][0].focus();
  return errores.length > 0;
}

/* ===== Cabecera de cartera (logo + indicadores) ===== */
function cabeceraCartera(cartera, filas) {
  const saldo = filas.reduce((s, f) => s + f.total, 0);
  const gestionados = filas.filter(f => f.gestionesMes > 0).length;
  return `
    ${cartera.logo ? `<img class="logo-cartera" src="${esc(cartera.logo)}" alt="Logo de ${esc(cartera.nombre)}">` : ''}
    <div>
      <p class="cartera-nombre">${esc(cartera.nombre)}</p>
      ${cartera.nit ? `<p class="ayuda">NIT ${esc(cartera.nit)}</p>` : ''}
    </div>
    <dl class="stats">
      <div class="stat"><dt>Clientes</dt><dd>${filas.length}</dd></div>
      <div class="stat stat-verde"><dt>Saldo total</dt><dd>${moneda(saldo)}</dd></div>
      <div class="stat stat-morado"><dt>Gestionados este mes</dt><dd>${gestionados} de ${filas.length}</dd>
        <span class="barra" aria-hidden="true"><span style="width:${filas.length ? Math.round(gestionados * 100 / filas.length) : 0}%"></span></span></div>
    </dl>`;
}

/* ===== Informes imprimibles (PDF desde el navegador) ===== */
const CSS_INFORME = `
  *{box-sizing:border-box}
  body{font-family:system-ui,"Segoe UI",Arial,sans-serif;color:#1b1f24;margin:24px;font-size:13px;line-height:1.45;
    -webkit-print-color-adjust:exact;print-color-adjust:exact}
  .enc{display:flex;gap:20px;align-items:center;border-bottom:3px solid #7a00d6;padding-bottom:12px;margin-bottom:16px}
  .enc img{max-height:80px;max-width:200px;object-fit:contain}
  h1{font-size:22px;margin:0 0 4px;color:#3d0475} p{margin:2px 0}
  h2{font-size:15px;margin:22px 0 8px;padding-left:10px;border-left:4px solid #7a00d6;color:#3d0475}
  table{width:100%;border-collapse:collapse;margin-top:8px}
  caption{text-align:left;font-weight:700;padding:4px 0 8px}
  th,td{border:1px solid #c6cdd7;padding:6px 8px;text-align:left;vertical-align:top}
  thead th{background:#7a00d6;color:#fff;font-weight:700;font-size:12px;border-color:#7a00d6}
  tbody tr:nth-child(even) td,tbody tr:nth-child(even) th{background:#f5f7fa}
  tfoot th,tfoot td{background:#e9eef5;font-weight:700}
  .num{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
  .nowrap{white-space:nowrap}
  .tabla-cliente td{font-size:13.5px;background:#fff}
  .tabla-gestiones .nota{min-width:240px}
  dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:6px 16px;margin:0}
  dt{font-size:11px;color:#4a5563;font-weight:600} dd{margin:0;font-weight:700}
  .nota{white-space:pre-wrap}
  .etiqueta{display:inline-block;padding:1px 8px;border-radius:999px;font-size:11px;font-weight:700;white-space:nowrap;border:1px solid transparent}
  .t-acuerdo{background:#e3f4e8;color:#145226;border-color:#b9e2c5}
  .t-contacto-sin-acuerdo{background:#fff2dc;color:#7a4100;border-color:#f5d39c}
  .t-no-contacto{background:#fde8e8;color:#8a1c22;border-color:#f4c0c2}
  .t-mensaje-de-voz{background:#efe9fb;color:#4b2a8a;border-color:#d5c7f3}
  .t-whatsapp{background:#ddf3ed;color:#075e54;border-color:#ade0d2}
  .t-correo{background:#e3edfa;color:#0b4f8a;border-color:#b9d0ee}
  .t-investigacion{background:#eceff3;color:#2f3742;border-color:#cfd5de}
  .t-ninguna{background:#fff;color:#4a5563;border-color:#dde3ec}
  .est-prejuridico{background:#fff4d6;color:#6b4500;border-color:#f0d08a}
  .est-juridico{background:#f3e8fb;color:#5b2185;border-color:#dcc4ef}
  .no-print{margin-top:20px}
  .no-print button{font:inherit;font-weight:600;padding:10px 18px;background:#7a00d6;color:#fff;border:0;border-radius:6px;cursor:pointer}
  .no-print button:focus-visible{outline:3px solid #000;outline-offset:2px}
  @page{margin:12mm}
  @media print{.no-print{display:none} body{margin:0;font-size:11.5px} thead{display:table-header-group} tr{page-break-inside:avoid}
    h2{page-break-after:avoid}}`;

function abrirInforme(titulo, cartera, cuerpo, subtitulo = '') {
  const w = window.open('', '_blank');
  if (!w) { alerta('El navegador bloqueó la ventana del informe. Permita ventanas emergentes para este sitio.'); return; }
  const generado = new Date().toLocaleString('es-CO', { dateStyle: 'long', timeStyle: 'short' });
  w.document.open();
  w.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${esc(titulo)} - ${esc(cartera.nombre)}</title><style>${CSS_INFORME}</style></head><body>
    <header class="enc">
      ${cartera.logo ? `<img src="${esc(cartera.logo)}" alt="Logo de ${esc(cartera.nombre)}">` : ''}
      <div><h1>${esc(titulo)}</h1>
        <p><strong>${esc(cartera.nombre)}</strong>${cartera.nit ? ' · NIT ' + esc(cartera.nit) : ''}</p>
        <p>${subtitulo ? esc(subtitulo) + ' · ' : ''}Generado el ${esc(generado)}</p></div>
    </header>
    <main>${cuerpo}</main>
    <p class="no-print"><button type="button" onclick="window.print()">Imprimir o guardar como PDF</button></p>
    </body></html>`);
  w.document.close();
  w.focus();
}
