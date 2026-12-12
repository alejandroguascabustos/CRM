'use strict';
/* =========================================================
   Arranque, ingreso y cambio de vistas
   ========================================================= */
const CLAVE_INICIAL = 'admin123';

const Sesion = {
  get() { try { return JSON.parse(sessionStorage.getItem('crm_sesion')); } catch { return null; } },
  set(s) { sessionStorage.setItem('crm_sesion', JSON.stringify(s)); },
  borrar() { sessionStorage.removeItem('crm_sesion'); }
};

async function mostrarVista(enfocar = false) {
  const s = Sesion.get();
  $('#vista-login').hidden = !!s;
  $('#vista-admin').hidden = !(s && s.vista === 'admin');
  $('#vista-gestor').hidden = !(s && s.vista === 'gestor');
  $('#sesion').hidden = !s;
  $('#nav-vistas').hidden = !(s && s.rol === 'admin');
  $('#subnav-admin').hidden = !(s && s.vista === 'admin');
  document.body.classList.toggle('con-sesion', !!s);

  if (!s) {
    document.title = 'Ingreso · Gestionador';
    $('#login-clave-ayuda').hidden = await DB.leerConfig('claveCambiada', false);
    $('#login-nombre').value = localStorage.getItem('crm_ultimo_nombre') || '';
    actualizarCampoClave();
    if (enfocar) $('#titulo-login').focus();
    return;
  }
  $('#sesion-info').textContent = `${s.nombre} (${s.rol === 'admin' ? 'Administrador' : 'Gestionador'})`;
  $$('#nav-vistas button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.vista === s.vista)));

  if (s.vista === 'admin') {
    document.title = 'Administración · Gestionador';
    await Admin.refrescar();
    if (enfocar) $('#titulo-admin').focus();
  } else {
    document.title = 'Gestión de cartera · Gestionador';
    await Gestor.refrescar();
    if (enfocar) $('#titulo-gestor').focus();
  }
}

function actualizarCampoClave() {
  $('#campo-clave').hidden = !$('#rol-admin').checked;
}

async function ingresar(e) {
  e.preventDefault();
  const f = e.target;
  limpiarErrores(f);
  const nombre = $('#login-nombre').value.trim();
  const rol = $('#rol-admin').checked ? 'admin' : 'gestor';
  if (mostrarErrores(nombre ? [] : [[$('#login-nombre'), 'Escriba su nombre.']])) return;
  if (rol === 'admin') {
    const clave = await DB.leerConfig('claveAdmin', CLAVE_INICIAL);
    if ($('#login-clave').value !== clave) {
      mostrarErrores([[$('#login-clave'), 'La clave no es correcta.']]);
      return;
    }
  }
  localStorage.setItem('crm_ultimo_nombre', nombre);
  Sesion.set({ nombre, rol, vista: rol });
  $('#login-clave').value = '';
  await mostrarVista(true);
  avisar(`Bienvenido(a), ${nombre}.`);
}

window.addEventListener('unhandledrejection', e => {
  console.error(e.reason);
  alerta('Ocurrió un error: ' + (e.reason?.message || e.reason));
});

document.addEventListener('DOMContentLoaded', async () => {
  $('#form-login').addEventListener('submit', ingresar);
  $$('input[name="rol"]').forEach(r => r.addEventListener('change', actualizarCampoClave));
  $('#btn-salir').addEventListener('click', async () => {
    Sesion.borrar();
    await mostrarVista(true);
    avisar('Sesión cerrada.');
  });
  $('#nav-vistas').addEventListener('click', async e => {
    const b = e.target.closest('button[data-vista]');
    const s = Sesion.get();
    if (!b || !s || s.rol !== 'admin') return;
    s.vista = b.dataset.vista;
    Sesion.set(s);
    await mostrarVista(true);
  });

  try {
    await abrirDB();
  } catch (err) {
    alerta('No fue posible abrir la base de datos: ' + err.message);
    return;
  }
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});

  Admin.iniciar();
  Gestor.iniciar();
  await mostrarVista(false);
});
