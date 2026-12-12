'use strict';
/* =========================================================
   Base de datos (IndexedDB del navegador)
   Tablas: carteras, clientes, gestiones, config
   ========================================================= */
const DB_NOMBRE = 'crm_cobranza';
const DB_VERSION = 1;
let _dbPromesa = null;

function abrirDB() {
  if (_dbPromesa) return _dbPromesa;
  _dbPromesa = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('Este navegador no soporta bases de datos locales.'));
      return;
    }
    const req = indexedDB.open(DB_NOMBRE, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('carteras')) {
        db.createObjectStore('carteras', { keyPath: 'id', autoIncrement: true });
      }
      if (!db.objectStoreNames.contains('clientes')) {
        const s = db.createObjectStore('clientes', { keyPath: 'id', autoIncrement: true });
        s.createIndex('carteraId', 'carteraId');
        s.createIndex('carteraCedula', ['carteraId', 'cedula'], { unique: true });
      }
      if (!db.objectStoreNames.contains('gestiones')) {
        const s = db.createObjectStore('gestiones', { keyPath: 'id', autoIncrement: true });
        s.createIndex('clienteId', 'clienteId');
        s.createIndex('carteraId', 'carteraId');
      }
      if (!db.objectStoreNames.contains('config')) {
        db.createObjectStore('config', { keyPath: 'clave' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Cierre las otras pestañas de Gestionador y recargue la página.'));
  });
  return _dbPromesa;
}

/** Ejecuta fn dentro de una transacción. Si fn devuelve un IDBRequest, se resuelve con su resultado. */
async function operacion(stores, modo, fn) {
  const db = await abrirDB();
  return new Promise((resolve, reject) => {
    const t = db.transaction(stores, modo);
    let resultado;
    const r = fn(t);
    if (r instanceof IDBRequest) r.onsuccess = () => { resultado = r.result; };
    t.oncomplete = () => resolve(resultado);
    let fallo = null;
    // El error real viene en la solicitud que falló (t.error puede estar vacío en este punto).
    t.onerror = e => { fallo = fallo || e.target.error || t.error; };
    t.onabort = () => reject(fallo || t.error || new Error('La operación fue cancelada.'));
  });
}

function borrarPorIndice(store, indice, valor) {
  const req = store.index(indice).openKeyCursor(IDBKeyRange.only(valor));
  req.onsuccess = () => {
    const c = req.result;
    if (c) { store.delete(c.primaryKey); c.continue(); }
  };
}

const TABLAS = ['carteras', 'clientes', 'gestiones', 'config'];

const DB = {
  agregar: (store, obj) => operacion(store, 'readwrite', t => t.objectStore(store).add(obj)),
  guardar: (store, obj) => operacion(store, 'readwrite', t => t.objectStore(store).put(obj)),
  obtener: (store, id) => operacion(store, 'readonly', t => t.objectStore(store).get(id)),
  todos: store => operacion(store, 'readonly', t => t.objectStore(store).getAll()),
  porIndice: (store, indice, valor) =>
    operacion(store, 'readonly', t => t.objectStore(store).index(indice).getAll(IDBKeyRange.only(valor))),

  /** Elimina un cliente y todas sus gestiones. */
  eliminarCliente: id => operacion(['clientes', 'gestiones'], 'readwrite', t => {
    t.objectStore('clientes').delete(id);
    borrarPorIndice(t.objectStore('gestiones'), 'clienteId', id);
  }),

  /** Elimina una cartera con todos sus clientes y gestiones. */
  eliminarCartera: id => operacion(['carteras', 'clientes', 'gestiones'], 'readwrite', t => {
    t.objectStore('carteras').delete(id);
    borrarPorIndice(t.objectStore('clientes'), 'carteraId', id);
    borrarPorIndice(t.objectStore('gestiones'), 'carteraId', id);
  }),

  /** Carga masiva. Devuelve { nuevos, actualizados, duplicados[] }. */
  async agregarClientes(lista, actualizar = false) {
    const r = { nuevos: 0, actualizados: 0, duplicados: [] };
    await operacion('clientes', 'readwrite', t => {
      const s = t.objectStore('clientes');
      const idx = s.index('carteraCedula');
      lista.forEach(c => {
        const g = idx.get([c.carteraId, c.cedula]);
        g.onsuccess = () => {
          const existente = g.result;
          if (!existente) { s.add(c); r.nuevos++; }
          else if (actualizar) {
            s.put({ ...existente, ...c, id: existente.id, creado: existente.creado });
            r.actualizados++;
          } else r.duplicados.push(c.cedula);
        };
      });
    });
    return r;
  },

  async leerConfig(clave, defecto) {
    const r = await DB.obtener('config', clave);
    return r ? r.valor : defecto;
  },
  guardarConfig: (clave, valor) => DB.guardar('config', { clave, valor }),

  async exportar() {
    const datos = { app: 'crm_cobranza', version: DB_VERSION, fecha: new Date().toISOString() };
    for (const t of TABLAS) datos[t] = await DB.todos(t);
    return datos;
  },

  importar: datos => operacion(TABLAS, 'readwrite', t => {
    TABLAS.forEach(nombre => {
      const s = t.objectStore(nombre);
      s.clear();
      (datos[nombre] || []).forEach(item => s.put(item));
    });
  })
};

/* ===== Consultas de alto nivel ===== */
const Datos = {
  async carteras() {
    return (await DB.todos('carteras')).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  },
  async clientes(carteraId) {
    return (await DB.porIndice('clientes', 'carteraId', carteraId))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  },
  async gestionesCliente(clienteId) {
    return (await DB.porIndice('gestiones', 'clienteId', clienteId))
      .sort((a, b) => b.fecha.localeCompare(a.fecha));
  },
  /** Clientes de la cartera con total, última gestión y conteo de gestiones del mes. */
  async resumen(carteraId, mes = mesActual()) {
    const [clientes, gestiones] = await Promise.all([
      Datos.clientes(carteraId),
      DB.porIndice('gestiones', 'carteraId', carteraId)
    ]);
    const porCliente = new Map();
    gestiones.forEach(g => {
      if (!porCliente.has(g.clienteId)) porCliente.set(g.clienteId, []);
      porCliente.get(g.clienteId).push(g);
    });
    return clientes.map(c => {
      const gs = (porCliente.get(c.id) || []).sort((a, b) => b.fecha.localeCompare(a.fecha));
      return {
        ...c,
        total: totalCliente(c),
        ultima: gs[0] || null,
        acuerdo: gs.find(g => g.tipo === 'Acuerdo') || null,
        totalGestiones: gs.length,
        gestionesMes: gs.filter(g => enMes(g.fecha, mes)).length
      };
    });
  }
};
