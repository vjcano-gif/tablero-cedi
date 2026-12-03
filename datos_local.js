// Reemplaza el servicio local: los datos procesados viven en este navegador (IndexedDB) y las llamadas /api/* se responden aquí.
// Nada se envía a ningún servidor.
const DB = 'tablero-cedi', ALMACEN = 'datos';
const abrir = () => new Promise((ok, mal) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(ALMACEN); r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
export async function guardar(clave, valor) { const db = await abrir(); return new Promise((ok, mal) => { const t = db.transaction(ALMACEN, 'readwrite'); t.objectStore(ALMACEN).put(valor, clave); t.oncomplete = () => ok(); t.onerror = () => mal(t.error); }); }
export async function leer(clave) { const db = await abrir(); return new Promise((ok, mal) => { const r = db.transaction(ALMACEN).objectStore(ALMACEN).get(clave); r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); }); }
export async function borrarTodo() { const db = await abrir(); return new Promise((ok) => { const t = db.transaction(ALMACEN, 'readwrite'); t.objectStore(ALMACEN).clear(); t.oncomplete = () => ok(); }); }

export const bodegaActual = () => localStorage.getItem('cedi.bodega') || 'Mi bodega';
const claveLayout = () => 'cedi.layout.' + bodegaActual();
export const layoutActual = () => { try { return JSON.parse(localStorage.getItem(claveLayout()) || 'null'); } catch { return null; } };

let cache = null;   // { paquete, diarias, porSku }
async function datos() {
  if (cache) return cache;
  const paquete = await leer('paquete'); if (!paquete) return null;
  const diarias = (await leer('diarias')) || [], historial = (await leer('historial')) || null, porSku = new Map();
  for (const [sku, f, q] of diarias) { let l = porSku.get(sku); if (!l) porSku.set(sku, l = []); l.push([f, q]); }
  return cache = { paquete, diarias, porSku, historial };
}
export function olvidarCache() { cache = null; }

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });
/** Días con venta de cada artículo en los últimos 90 días de calendario (picking por ondas). */
function ondas(diarias) {
  if (!diarias.length) return { fechas: [], sku: [], dias: [] };
  const fin = diarias.reduce((m, d) => d[1] > m ? d[1] : m, ''), ini = new Date(Date.parse(fin) - 89 * 864e5).toISOString().slice(0, 10);
  const en = diarias.filter(d => d[1] >= ini && d[2] > 0), fechas = [...new Set(en.map(d => d[1]))].sort(), ix = new Map(fechas.map((f, i) => [f, i])), por = new Map();
  for (const [sku, f] of en) { let s = por.get(sku); if (!s) por.set(sku, s = new Set()); s.add(ix.get(f)); }
  const skus = [...por.keys()].sort(); return { fechas, sku: skus, dias: skus.map(s => [...por.get(s)].sort((a, b) => a - b)) };
}

const original = window.fetch.bind(window);
window.fetch = async (url, op = {}) => {
  const u = new URL(typeof url === 'string' ? url : url.url, location.href), m = u.pathname.match(/\/api\/(\w+)$/);
  if (!m) return original(url, op);
  const ruta = m[1], post = (op.method || 'GET').toUpperCase() === 'POST';
  if (ruta === 'layout') {
    if (post) { const o = JSON.parse(op.body); delete o.bodega; delete o.nueva; localStorage.setItem(claveLayout(), JSON.stringify(o)); return json({ ok: true }); }
    const l = layoutActual(); return json(l ? { ...l, bodega: bodegaActual() } : { usarPlano: false, modulas: false, muelles: false, nueva: true, bodega: bodegaActual() });
  }
  if (ruta === 'actualizar') { window.dispatchEvent(new Event('cedi:cargar')); return json({ ok: true }); }
  const d = await datos();
  if (ruta === 'datos') return d ? json(d.paquete) : json({ error: 'Todavía no hay datos cargados en este navegador.' }, 404);
  if (ruta === 'estado') return json({ ejecutando: false, firma: d && d.paquete.meta.firma, ultimo_intento: d && d.paquete.meta.generado, ultimo_resultado: d ? 'Datos cargados en este navegador' : 'Sin datos', ultima_completa: d && d.paquete.meta.generado });
  if (ruta === 'ventas') return json({ sku: u.searchParams.get('sku'), serie: (d && d.porSku.get(u.searchParams.get('sku'))) || [] });
  if (ruta === 'ondas') return json(d ? ondas(d.diarias) : { fechas: [], sku: [], dias: [] });
  if (ruta === 'historial') return json((d && d.historial) || { fechas: [], sku: [], total: [], disp: [] });
  return json({ error: 'No disponible en la versión web' }, 404);
};
