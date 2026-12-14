// Motor del tablero en el navegador (Web Worker): lee los archivos que sube el usuario, los normaliza con el mapeo de columnas
// y arma el mismo paquete { meta, items, ubic, det } que antes armaba el servicio en Python. Nada sale del equipo.
const XLSX_URL = new URL('./vendor/xlsx.mjs', import.meta.url).href;   // SheetJS 0.20.3 incluida en el repositorio: no depende de un CDN que algunas redes bloquean
let XLSX = null;
const cargarXLSX = async () => XLSX || (XLSX = await import(XLSX_URL));

// ---------------------------------------------------------------- campos que entiende el tablero (sinónimos de encabezado)
export const CAMPOS = {
  inventario: {
    sku: ['numero de articulo', 'articulo', 'sku', 'item', 'codigo de articulo', 'referencia', 'producto', 'codigo'],
    desc: ['descripcion', 'nombre del articulo', 'nombre', 'desc'],
    ubic: ['ubicacion', 'location', 'posicion'],
    area: ['area', 'zona de almacen', 'bodega'],
    qty: ['cantidad almacen', 'cantidad', 'existencia', 'qty', 'saldo', 'unidades', 'stock'],
    estado: ['estado de inventario', 'estado del inventario', 'estado'],
    lpn: ['ilpn','ilpn id','lpn', 'licencia', 'pallet', 'estiba'],
    recogido: ['inventario recogido', 'recogido', 'comprometido'],
    retencion: ['en retencion', 'retencion', 'bloqueado'],
    f_rec: ['fecha de recepcion', 'fecha recepcion', 'fecha de ingreso', 'fecha ingreso', 'fecha entrada'],
    f_fifo: ['fecha fifo', 'fifo'],
    f_cad: ['fecha de caducidad', 'caducidad', 'vencimiento', 'fecha vencimiento'],
    f_mov: ['ultima fecha de movimiento', 'ultimo movimiento', 'fecha de movimiento', 'fecha movimiento'],
    est_ubic: ['estado de ubicacion'],
  },
  maestro: {
    elegible_slot: ['eligible for slotting','elegible para slotting'],
    zona_slot: ['zona slotting','slotting zone'],
    uom_slot: ['slotting uom','uom de slotting'],
    seguimiento_lpn: ['lpn tracked','rastreo por lpn'],
    por_recoger: ['to be picked','por recoger'],
    por_llenar: ['to be filled','por llenar'],
    cod: ['ubicacion', 'location', 'codigo de ubicacion', 'posicion'],
    area: ['area', 'zona de almacen', 'bodega'],
    estado_m: ['estado de ubicacion', 'estado'],
    alto: ['altura de ubicacion', 'altura', 'alto'],
    largo: ['longitud de ubicacion', 'longitud', 'largo', 'profundidad', 'fondo'],
    ancho: ['anchura de ubicacion', 'anchura', 'ancho', 'frente'],
    acceso: ['acceso de ubicacion', 'acceso'],
    categoria: ['categoria de tipo de ubicacion', 'tipo de ubicacion', 'categoria'],
    zona_rec: ['zona de recogida', 'zona de picking', 'zona'],
    f_conteo: ['fecha de recuento', 'fecha de conteo', 'ultimo conteo'],
    cap_max: ['capacidad maxima', 'capacidad volumetrica', 'volumen maximo'],
    cap_tipo: ['codigo de capacidad de ubicacion', 'tipo de capacidad'],
    asignada: ['asignacion', 'permanentemente asignado', 'ubicacion asignada', 'asignada'],
    utilizable: ['ubicacion utilizable', 'utilizable', 'ubicacion activa', 'habilitada'],
    recogible: ['recogible', 'pickeable'],   // desmarcada: no se puede recoger de ahí, no es picking
    reab_ok: ['reabastecimiento', 'acepta reabastecimiento'],   // la ubicación admite reglas de reabastecimiento
    cap_pend: ['capacidad pendiente'],   // > 0: hay un movimiento en camino hacia la ubicación
    repl_pend: ['repl_pnd_flg', 'reabastecimiento pendiente'],
    cnt_pend: ['cnt_pnd_flg', 'conteo pendiente', 'recuento en curso'],
  },
  articulos: {
    uom_demanda: ['demand uom','uom de demanda'],
    grupo_slot: ['merchandising group','merchandizing group','grupo slotting'],
    tipo_inventario: ['inventory type','tipo de inventario'],
    ancho_cm: ['unit width cm','ancho unitario cm'],
    largo_cm: ['unit length cm','largo unitario cm'],
    alto_cm: ['unit height cm','alto unitario cm'],
    ean: ['ean','gtin','codigo de barras del articulo'],
    sku: ['articulo', 'sku', 'item', 'codigo', 'referencia', 'producto'],
    costo: ['coste uni', 'costo unitario', 'costo', 'coste', 'precio costo'],
    valor: ['valor inventario', 'valor total', 'valor'],
    erp_total: ['total libros', 'saldo total', 'existencia contable', 'cantidad total'],
    erp_disp: ['saldos disponible', 'saldo disponible', 'disponible'],
    erp_reserv: ['saldo reservado', 'reservado'],
    erp_restr: ['saldo restringido', 'restringido'],
    sublinea: ['sublinea', 'linea', 'categoria', 'grupo'],
    marca: ['marca'],
    fam: ['familia', 'fam'],
    peso_u: ['peso'],
    vol_u: ['volumen'],
    f_alta: ['fecha alta', 'f alta', 'fecha de creacion'],
    lt: ['lead time', 'tiempo de reposicion', 'tiempo de entrega', 'dias de entrega', 'plazo de entrega', 'lt'],
    moq: ['lote minimo', 'cantidad minima', 'minimo de compra', 'moq'],
    u_caja: ['relacion', 'unidades por caja', 'und por caja', 'unidades por empaque', 'empaque'],
    en_orden: ['ordenes abiertas', 'en transito', 'pedido abierto', 'cantidad en orden', 'en orden', 'por recibir'],
  },
  historial: {
    sku: ['articulo', 'sku', 'item', 'codigo', 'referencia', 'producto'],
    qty: ['total libros', 'saldo total', 'existencia', 'cantidad', 'saldo', 'stock'],
    disp: ['saldos disponible', 'saldo disponible', 'disponible'],
  },
  reabasto: {   // operaciones de reabastecimiento del WMS: el slotting amarrado (artículo → ubicación fija de picking con máximo y mínimo)
    sku: ['numero de articulo', 'articulo', 'sku', 'item', 'codigo', 'referencia', 'producto'],
    ubic: ['ubicacion', 'location', 'posicion'],
    max_u: ['maximo de unidades', 'maximo', 'max', 'capacidad'],
    min_u: ['minimo de unidades', 'minimo', 'min', 'punto de reorden'],
    zona_mov: ['zona de movimiento', 'codigo de zona de movimiento'],
    pct: ['porcentaje'],   // marcado: el máximo y el mínimo están en % de la capacidad, no en unidades
  },
  salidas: {
    fecha: ['f contable', 'fecha contable', 'fecha de envio', 'f/h envio', 'fecha', 'date'],
    sku: ['articulo', 'sku', 'item', 'codigo', 'referencia', 'producto'],
    qty: ['cantidad', 'cant env', 'qty', 'unidades'],
    estado: ['estado satf', 'estado de la linea', 'estado del pedido', 'estado de linea', 'estado'],
    solic: ['cant solic', 'cantidad solicitada', 'cantidad pedida', 'cant pedida'],
    fecha_dem: ['f demanda', 'fecha de demanda', 'fecha del pedido', 'fecha pedido', 'fecha requerida'],
    pedido: ['nº ped', 'n° ped', 'no ped', 'nro pedido', 'numero de pedido', 'num pedido', 'pedido', 'orden de venta', 'documento'],
  },
};
export const REQUERIDOS = { inventario: ['sku', 'ubic', 'qty'], maestro: ['cod'], articulos: ['sku'], historial: ['sku', 'qty'], reabasto: ['sku', 'ubic'], salidas: ['fecha', 'sku', 'qty'] };

export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Mapeo automático: para cada campo, la columna cuyo encabezado coincide primero (exacto, luego contiene) con un sinónimo. */
export function adivinarMapeo(tipo, encabezado) {
  const enc = encabezado.map(norm), usado = new Set(), m = {};
  for (const [campo, sins] of Object.entries(CAMPOS[tipo])) {
    let k = -1;
    for (const s of sins) { k = enc.findIndex((e, i) => !usado.has(i) && e === s); if (k >= 0) break; }
    if (k < 0) for (const s of sins) { k = enc.findIndex((e, i) => !usado.has(i) && s.length > 3 && e.includes(s)); if (k >= 0) break; }
    if (k >= 0) { m[campo] = k; usado.add(k); }
  }
  return m;
}

// ---------------------------------------------------------------- lectura
/** Fila de encabezado: entre las primeras 15, la que tiene más celdas de texto no numérico. */
function filaEncabezado(filas) {
  let mejor = 0, pm = -1;
  filas.slice(0, 15).forEach((f, i) => { const p = f.filter(c => c != null && String(c).trim() !== '' && isNaN(+c)).length; if (p > pm) { pm = p; mejor = i; } });
  return mejor;
}
const sep = (linea) => [';', '\t', ',', '|'].map(s => [s, linea.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
function partirCSV(linea, s) {
  if (!linea.includes('"')) return linea.split(s);
  const out = []; let cur = '', q = false;
  for (let i = 0; i < linea.length; i++) { const c = linea[i];
    if (q) { if (c === '"') { if (linea[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true; else if (c === s) { out.push(cur); cur = ''; } else cur += c; }
  out.push(cur); return out;
}
/** Decodifica en UTF-8 y, si hay caracteres inválidos, en Windows-1252 (exportaciones de Excel en español). */
async function codificacion(file) {
  const b = new Uint8Array(await file.slice(0, 1 << 20).arrayBuffer());
  try { new TextDecoder('utf-8', { fatal: true }).decode(b.subarray(0, b.length - 4)); return 'utf-8'; } catch { return 'windows-1252'; }
}
/** Recorre un CSV por partes (sirve para archivos de varios GB). fn(celdas) por fila de datos. */
async function recorrerCSV(file, fn, alAvance) {
  const enc = await codificacion(file), dec = new TextDecoder(enc), lector = file.stream().getReader();
  let resto = '', s = null, leidos = 0, n = 0, salto = -1;
  for (;;) {
    const { done, value } = await lector.read();
    if (value) { leidos += value.length; resto += dec.decode(value, { stream: true }); }
    else if (done) resto += dec.decode();
    const lineas = resto.split(/\r?\n/); resto = done ? '' : lineas.pop();
    for (const l of lineas) { if (!l) continue; if (s == null) s = sep(l); n++; if (n <= salto) continue; fn(partirCSV(l, s), n); }
    if (alAvance) alAvance(leidos / file.size);
    if (done) break;
  }
}
export const FORMATOS = /\.(csv|txt|tsv|xlsx|xlsm|xls)$/i;   // lo que se puede leer (texto delimitado o Excel)
const esTexto = (file) => /\.(csv|txt|tsv)$/i.test(file.name);
/** Primeras 30 filas de un archivo y la fila que parece encabezado (para mostrar y adivinar el mapeo). */
export async function muestra(file) {
  if (esTexto(file)) {
    const enc = await codificacion(file), txt = new TextDecoder(enc).decode(await file.slice(0, 256 * 1024).arrayBuffer());
    const ls = txt.split(/\r?\n/).filter(Boolean).slice(0, 30), s = sep(ls[0] || ''), filas = ls.map(l => partirCSV(l, s));
    return { primeras: filas, filaEnc: filaEncabezado(filas) };
  }
  const X = await cargarXLSX(), wb = X.read(await file.arrayBuffer(), { type: 'array', cellDates: true, sheetRows: 30, dense: true });
  const filas = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: null });
  return { primeras: filas, filaEnc: filaEncabezado(filas) };
}
/** Columnas y filas de ejemplo según la fila de encabezado elegida (-1 = sin encabezado: Columna 1, 2…). */
export function vista(m, filaEnc) {
  const ancho = Math.max(...m.primeras.map(f => f.length)), enc = filaEnc >= 0 ? m.primeras[filaEnc] || [] : [];
  return { encabezado: Array.from({ length: ancho }, (_, j) => enc[j] != null && String(enc[j]).trim() !== '' ? String(enc[j]) : 'Columna ' + (j + 1)), filas: m.primeras.slice(filaEnc + 1, filaEnc + 6) };
}
/** Todas las filas de datos de un archivo como arreglos de celdas; filaEnc -1 = el archivo no tiene encabezado. */
async function filasDe(file, filaEnc, fn, alAvance) {
  if (esTexto(file)) return recorrerCSV(file, (c, n) => { if (n > filaEnc + 1) fn(c); }, alAvance);
  const X = await cargarXLSX(), wb = X.read(await file.arrayBuffer(), { type: 'array', cellDates: true, dense: true });
  const filas = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: null });
  for (let i = filaEnc + 1; i < filas.length; i++) fn(filas[i]);
  if (alAvance) alAvance(1);
}

// ---------------------------------------------------------------- valores
const txt = (v) => v == null ? null : (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).trim() || null);
const num = (v) => { if (v == null || v === '') return null; if (typeof v === 'number') return v;
  let s = String(v).trim().replace(/\s/g, ''); if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); else s = s.replace(',', '.');
  const x = parseFloat(s); return Number.isFinite(x) ? x : null; };
const verdad = (v) => v != null && /^(checked|si|sí|s|x|1|true|verdadero|yes|y)$/i.test(String(v).trim());
/** Fecha a 'aaaa-mm-dd'. orden: 'dmy' | 'mdy' para textos con barras (se detecta por columna). */
function fecha(v, orden) {
  if (v == null || v === '') return null;
  if (v instanceof Date) return isNaN(v) ? null : new Date(v.getTime() - v.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  if (typeof v === 'number' && v < 1e7) return v > 20000 && v < 80000 ? new Date(Date.UTC(1899, 11, 30) + v * 864e5).toISOString().slice(0, 10) : null;   // número de serie de Excel
  const s = String(v).trim(); let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^((?:19|20)\d\d)(\d\d)(\d\d)(\d{4}|\d{6})?$/);   // compacta del WMS: 20260922 o 20260922140527
  if (m) return +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31 ? `${m[1]}-${m[2]}-${m[3]}` : null;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/); if (!m) return null;
  const [a, b] = orden === 'mdy' ? [m[2], m[1]] : [m[1], m[2]], y = m[3].length === 2 ? '20' + m[3] : m[3];
  if (+b > 12 || +a > 31) return null; return `${y}-${b.padStart(2, '0')}-${a.padStart(2, '0')}`;
}
/** Día/mes o mes/día: si algún primer número pasa de 12 es día/mes; si algún segundo pasa de 12, mes/día. */
function ordenFechas(valores) {
  let dmy = 0, mdy = 0;
  for (const v of valores) { const m = typeof v === 'string' && v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-]/); if (!m) continue; if (+m[1] > 12) dmy++; if (+m[2] > 12) mdy++; }
  return mdy > dmy ? 'mdy' : 'dmy';
}
const diasEntre = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);
const sumarDias = (f, d) => new Date(Date.parse(f) + d * 864e5).toISOString().slice(0, 10);

/** Lee un archivo con su mapeo: fn({ campo: valor crudo }) por fila que pasa los filtros { col, valores[] }. Sin fn, devuelve el arreglo. */
/** Huella de 53 bits de una fila completa (para quitar filas repetidas idénticas sin guardar el texto). */
function huellaFila(c) { const t = c.join('␟'); let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < t.length; i++) { const k = t.charCodeAt(i); h1 = Math.imul(h1 ^ k, 2654435761); h2 = Math.imul(h2 ^ k, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0); }
/** conf.sinRepetidas: una fila idéntica en todas sus columnas a otra ya leída del mismo archivo se descarta (info.repetidas cuenta cuántas). */
async function leer(file, conf, alAvance, fn, info = {}) {
  const out = [], m = conf.mapeo, campos = Object.keys(m).filter(k => m[k] != null && m[k] !== ''), filtros = (conf.filtros || []).filter(f => f.col != null && f.col !== '' && f.valores && f.valores.length);
  const fs = filtros.map(f => ({ col: +f.col, val: new Set(f.valores.map(norm)) })), dar = fn || (o => out.push(o));
  const vistas = conf.sinRepetidas ? new Set() : null; info.repetidas = 0;
  await filasDe(file, conf.filaEnc || 0, (c) => {
    if (vistas) { const h = huellaFila(c); if (vistas.has(h)) { info.repetidas++; return; } vistas.add(h); }
    for (const f of fs) if (!f.val.has(norm(c[f.col]))) return;
    const o = {}; for (const k of campos) o[k] = c[+m[k]]; dar(o);
  }, alAvance);
  return out;
}

// ---------------------------------------------------------------- categorías e indicadores (misma lógica que el servicio Python)
const CATEGORIAS = ['DISP', 'RECOG', 'REST', 'CARGA', 'CADUC', 'NOVEND', 'OTRO'];
const NOMBRE_CAT = { DISP: 'Disponible', RECOG: 'Recogido / comprometido', REST: 'Restringido', CARGA: 'Carga', CADUC: 'Próximo a caducar', NOVEND: 'Disponible en área no vendible', OTRO: 'Otro estado (no interpretado)' };
const RANGOS_EDAD = [[0, 90, '0–90'], [91, 180, '91–180'], [181, 365, '181–365'], [366, 730, '366–730'], [731, 1e9, '>730']];
const TIPOS_ESTIBA = { '120x120': 'Estiba completa', '100x120': 'Estiba completa', '120x100': 'Estiba completa', '80x120': 'Estiba 80×120', '60x120': 'Media estiba', '40x120': 'Tercio de estiba', '30x120': 'Cuarto de estiba', '40x60': 'Canasta 60×40' };

function categoria(estado, recogido, area, cfg) {
  const e = norm(estado), pref = String(estado || '').split(' - ')[0].trim();
  if (pref === 'RS' || e.includes('restring') || e.includes('bloque') || e.includes('cuarentena')) return 'REST';
  if (pref.startsWith('CAR') || e.includes('carga')) return 'CARGA';
  if (pref === 'PC' || e.includes('caduc') || e.includes('vencid')) return 'CADUC';
  const disp = cfg.estadosDisponibles.length ? cfg.estadosDisponibles.includes(pref) : true;
  if (!disp) return 'OTRO';
  if (recogido) return 'RECOG';
  if (cfg.areasNoVendibles.some(p => norm(area).includes(p))) return 'NOVEND';
  return 'DISP';
}
export const PALABRAS_RESERVA = ['almacen', 'reabasto', 'respaldo', 'reserva', 'altura'];
/** Zona para el slotting según la zona de recogida. reserva: palabras que marcan reserva (se revisan antes que "picking": una zona
 * "Picking Alturas" que baja un montacargas es reserva). */
function zonaSlotting(zonaRec, area, cod, reserva = PALABRAS_RESERVA) {
  const z = norm(zonaRec), a = norm(area), c = String(cod || '');
  if (z.includes('aver') || a.includes('aver')) return 'Averías';   // antes que "todo nivel": hay picking a todo nivel de averías
  if (z.includes('todo nivel')) return 'Picking a todo nivel';
  if (z.includes('modula') || a.includes('modula') || c.startsWith('MOD')) return 'Modula';
  if (reserva.some(p => p && z.includes(norm(p)))) return 'Reserva';
  if (z.includes('picking') || z.includes('cluster') || z.includes('ptl') || a.includes('ptl') || z.includes('pick')) return 'Picking';
  return 'Otra / sin zona';
}
const estiba = (ancho, largo, zona) => zona === 'Modula' ? 'Bandeja Modula' : ancho == null || largo == null ? 'Sin medidas en el maestro'
  : TIPOS_ESTIBA[`${Math.round(ancho)}x${Math.round(largo)}`] || `Otro ${Math.round(ancho)}×${Math.round(largo)} cm`;
const cm = (v) => { const x = num(v); return x != null && x > 0 && x < 5000 ? x : null; };
function codificar(vals) { const cats = [...new Set(vals.map(v => v ?? '(sin dato)'))].sort(); const ix = new Map(cats.map((c, i) => [c, i])); return [vals.map(v => ix.get(v ?? '(sin dato)')), cats]; }

/** Código de artículo que no es un artículo: texto con espacios y sin dígitos (p. ej. “Artículos combinados”, LPN con varios artículos). */
export const sinArticulo = (sku) => /\s/.test(String(sku).trim()) && !/\d/.test(String(sku));
/** Lee y une todas las partes de una fuente (un archivo o los archivos de una carpeta), cada una con su propio mapeo. */
async function leerVarios(lista, msg, avance) {
  const out = [];
  for (const [k, x] of lista.entries()) {
    const m = lista.length > 1 ? `${msg} (${k + 1} de ${lista.length}: ${x.file.name})` : msg;
    for (const r of await leer(x.file, x.conf, p => avance(m, p))) out.push(r);
  }
  return out;
}
// Fotos de inventario de días anteriores: se guardan resumidas por artículo, así cada día solo se lee el archivo nuevo.
const idb = () => new Promise((ok, mal) => { const r = indexedDB.open('tablero-cedi', 1); r.onupgradeneeded = () => r.result.createObjectStore('datos'); r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
async function cacheFoto(clave, valor) {
  if (typeof indexedDB === 'undefined') return null;
  const db = await idb(), t = db.transaction('datos', valor === undefined ? 'readonly' : 'readwrite'), s = t.objectStore('datos');
  return new Promise((ok) => { if (valor === undefined) { const r = s.get(clave); r.onsuccess = () => ok(r.result || null); r.onerror = () => ok(null); } else { s.put(valor, clave); t.oncomplete = () => ok(valor); t.onerror = () => ok(null); } });
}
/** Existencia total y disponible por artículo de una foto diaria (uno o varios archivos del mismo día, sin ubicaciones). */
async function resumirFoto(lista, avance, msg) {
  const tot = new Map();
  for (const x of lista) {
    const clave = ['foto', x.file.name, x.file.size, x.file.lastModified, JSON.stringify(x.conf)].join('|');
    let r = await cacheFoto(clave);
    if (!r) { const m = new Map(), conDisp = x.conf.mapeo.disp != null;
      await leer(x.file, x.conf, p => avance(msg, p), (o) => { const sku = txt(o.sku), q = num(o.qty) || 0, d = conDisp ? num(o.disp) || 0 : q; if (!sku || (q <= 0 && d <= 0)) return;
        const v = m.get(sku) || [0, 0]; v[0] += q; v[1] += d; m.set(sku, v); });
      r = [...m]; await cacheFoto(clave, r); }
    for (const [sku, [t, d]] of r) { const v = tot.get(sku) || [0, 0]; v[0] += t; v[1] += d; tot.set(sku, v); }
  }
  return tot;
}

const fechaArchivos = (lista) => (lista || []).map(x => x.fecha).filter(Boolean).sort().at(-1) || null;   // la más reciente de los archivos de una fuente
const nombres = (lista) => lista.length > 1 ? `${lista.length} archivos (${lista.map(x => x.file.name).join(', ')})` : lista[0].file.name;

/** archivos: { inventario: [{file, conf}], maestro: [...], articulos: [...], salidas: [...], corte, corteArticulos }; cada fuente puede traer
 * varios archivos (una carpeta) que se unen. cfg: { bodega, estadosDisponibles, areasNoVendibles, patron } */
export async function construir(archivos, cfg, avance = () => {}) {
  const GEN = cfg.flujoResto || 'General';   // nombre del flujo que recoge todos los pedidos que no son de otro flujo
  const hoy = new Date().toISOString().slice(0, 10), rechazados = [], calidad = {};
  // ---------- inventario
  avance('Leyendo inventario…', 0);
  const inv = archivos.inventario || []; if (!inv.length) throw new Error('Falta el inventario.');
  const crudo = await leerVarios(inv, 'Leyendo inventario…', avance);
  const ordI = {}; for (const k of ['f_rec', 'f_fifo', 'f_cad', 'f_mov']) ordI[k] = ordenFechas(crudo.slice(0, 5000).map(r => r[k]));
  const corte = archivos.corte || hoy, limite = sumarDias(corte, 1);
  const w = [];
  for (const r of crudo) {
    const qty = num(r.qty), sku = txt(r.sku), ubic = txt(r.ubic); if (!(qty > 0) || !sku || !ubic) continue;
    const f_rec = fecha(r.f_rec, ordI.f_rec), f_fifo = fecha(r.f_fifo, ordI.f_fifo), f_cad = fecha(r.f_cad, ordI.f_cad), f_mov = fecha(r.f_mov, ordI.f_mov);
    const recOk = f_rec && f_rec <= limite && f_rec >= '2000-01-01', fifoOk = f_fifo && f_fifo <= limite && f_fifo >= '2000-01-01';
    const f_edad = recOk ? f_rec : fifoOk ? f_fifo : null, base = recOk ? 0 : fifoOk ? 1 : 2;
    const vida = f_cad && (f_rec || f_fifo) ? diasEntre(f_cad, f_rec || f_fifo) : null, dudosa = !!(f_cad && vida != null && vida <= 2);
    const area = txt(r.area), estado = txt(r.estado) || 'Disponible', recogido = verdad(r.recogido);
    w.push({ sku, desc: txt(r.desc), ubic, area, qty, estado, lpn: txt(r.lpn) || '', recogido, retencion: verdad(r.retencion), est_ubic: txt(r.est_ubic),
      f_rec_txt: r.f_rec, f_rec, f_edad, base, edad: f_edad ? Math.max(0, diasEntre(corte, f_edad)) : null,
      d_venc: f_cad && !dudosa ? diasEntre(f_cad, corte) : null, dudosa, d_mov: f_mov ? Math.max(0, diasEntre(corte, f_mov)) : null,
      cat: categoria(estado, recogido, area, cfg) });
  }
  if (!w.length) throw new Error('El inventario no tiene filas con artículo, ubicación y cantidad mayor que cero. Revise el mapeo de columnas.');
  calidad.fechas = { partidas: w.length, recepcion_ausente: w.filter(x => x.f_rec_txt == null || x.f_rec_txt === '').length,
    recepcion_futura: w.filter(x => x.f_rec && x.f_rec > limite).length, recepcion_invalida: w.filter(x => !x.f_rec && x.f_rec_txt != null && x.f_rec_txt !== '').length, fifo_futura: 0,
    usan_recepcion: w.filter(x => x.base === 0).length, usan_fifo_alternativa: w.filter(x => x.base === 1).length, sin_fecha_valida: w.filter(x => x.base === 2).length,
    unidades_sin_fecha_valida: w.filter(x => x.base === 2).reduce((t, x) => t + x.qty, 0) };
  const est = new Map(); for (const x of w) { const k = x.estado + '|' + x.cat; const e = est.get(k) || { estado: x.estado, categoria: NOMBRE_CAT[x.cat], partidas: 0, unidades: 0 }; e.partidas++; e.unidades += x.qty; est.set(k, e); }
  calidad.estados = [...est.values()]; calidad.estados_no_interpretados = [...new Set(w.filter(x => x.cat === 'OTRO').map(x => x.estado))].sort();
  const conCad = w.filter(x => x.d_venc != null);
  calidad.caducidad = { partidas_con_fecha: conCad.length, unidades_con_fecha: conCad.reduce((t, x) => t + x.qty, 0), unidades_vencidas_al_corte: conCad.filter(x => x.d_venc < 0).reduce((t, x) => t + x.qty, 0),
    partidas_sin_fecha: w.filter(x => x.d_venc == null && !x.dudosa).length, partidas_a_validar: w.filter(x => x.dudosa).length, unidades_a_validar: w.filter(x => x.dudosa).reduce((t, x) => t + x.qty, 0),
    regla_a_validar: 'Fecha de caducidad a 2 días o menos de la recepción' };
  calidad.unidades_medida_wms = {};

  // ---------- artículos
  const G = new Map();
  for (const x of w) {
    let g = G.get(x.sku); if (!g) G.set(x.sku, g = { sku: x.sku, desc: x.desc, exist: 0, ubics: new Set(), n_part: 0, q_retenido: 0, edq: 0, q_fecha: 0, edad_max: null, edad_min: null, q_fifo: 0, q_cad: 0, venc_min: null, q_vencido: 0, mov_min: null, r: [0, 0, 0, 0, 0], q: {} });
    g.exist += x.qty; g.ubics.add(x.ubic); g.n_part++; g.q[x.cat] = (g.q[x.cat] || 0) + x.qty; if (x.retencion) g.q_retenido += x.qty; if (!g.desc && x.desc) g.desc = x.desc;
    if (x.base < 2) { g.edq += x.edad * x.qty; g.q_fecha += x.qty; g.edad_max = Math.max(g.edad_max ?? -1, x.edad); g.edad_min = Math.min(g.edad_min ?? 1e9, x.edad);
      const k = RANGOS_EDAD.findIndex(([lo, hi]) => x.edad >= lo && x.edad <= hi); g.r[k] += x.qty; }
    if (x.base === 1) g.q_fifo += x.qty;
    if (x.d_venc != null) { g.q_cad += x.qty; g.venc_min = Math.min(g.venc_min ?? 1e9, x.d_venc); if (x.d_venc < 0) g.q_vencido += x.qty; }
    if (x.d_mov != null) g.mov_min = Math.min(g.mov_min ?? 1e9, x.d_mov);
  }
  // ---------- maestro de artículos (opcional): costo, valor, sublínea, peso, volumen
  let erpInfo = null; const art = new Map();
  if (archivos.articulos && archivos.articulos.length) {
    avance('Leyendo artículos…', 0);
    const a = archivos.articulos, filas = await leerVarios(a, 'Leyendo artículos…', avance), corteA = archivos.corteArticulos || corte;
    for (const r of filas) { const sku = txt(r.sku); if (!sku || art.has(sku)) continue;
      const o = {uom_demanda:txt(r.uom_demanda),grupo_slot:txt(r.grupo_slot),tipo_inventario:txt(r.tipo_inventario),ean:txt(r.ean),
        ancho_cm:num(r.ancho_cm),largo_cm:num(r.largo_cm),alto_cm:num(r.alto_cm), costo: num(r.costo), valor: num(r.valor), erp_total: num(r.erp_total), erp_disp: num(r.erp_disp), erp_reserv: num(r.erp_reserv), erp_restr: num(r.erp_restr),
        sublinea: txt(r.sublinea), marca: txt(r.marca), fam: txt(r.fam), peso_u: num(r.peso_u), vol_u: num(r.vol_u), f_alta: fecha(r.f_alta, 'dmy'), lt: num(r.lt), moq: num(r.moq), en_orden: num(r.en_orden), u_caja: num(r.u_caja) };
      if (o.valor == null && o.costo != null && o.erp_total != null) o.valor = o.costo * o.erp_total;
      art.set(sku, o); }
    const conWms = [...art.keys()].filter(s => G.has(s));
    erpInfo = { archivo: nombres(a), corte: corteA, rezago_dias: diasEntre(hoy, corteA), filas: filas.length, evidencia_corte: 'Fecha indicada al cargar el archivo',
      resumen: { articulos_contable: art.size, valor_total_contable: [...art.values()].reduce((t, o) => t + (o.valor || 0), 0), unidades_total_contable: [...art.values()].reduce((t, o) => t + (o.erp_total || 0), 0),
        articulos_con_existencia_wms: conWms.length, valor_articulos_con_existencia_wms: conWms.reduce((t, s) => t + (art.get(s).valor || 0), 0),
        articulos_con_saldo_sin_wms: [...art].filter(([s, o]) => o.erp_total > 0 && !G.has(s)).length, valor_con_saldo_sin_wms: [...art].filter(([s, o]) => o.erp_total > 0 && !G.has(s)).reduce((t, [, o]) => t + (o.valor || 0), 0),
        por_indicador: [], um: {}, familia_02_por_indicador: [], tipo_utlz_O_por_indicador: {} },
      consistencia: (() => { const v = [...art.values()], n = v.length || 1, cerca = (a, b) => a != null && b != null && Math.abs(a - b) <= Math.max(1, 1e-4 * Math.abs(b));
        return { total_igual_disp_mas_reserv_mas_restr: v.filter(o => cerca((o.erp_disp || 0) + (o.erp_reserv || 0) + (o.erp_restr || 0), o.erp_total)).length / n,
          valor_igual_total_por_costo: v.filter(o => cerca((o.erp_total || 0) * (o.costo || 0), o.valor)).length / n, valores_negativos: v.filter(o => o.valor < 0).length,
          costo_cero_con_saldo: v.filter(o => o.costo === 0 && o.erp_total > 0).length }; })(),
      moneda: 'La del archivo de artículos', campo_valor: 'Valor del archivo (o costo × cantidad)' };
  }

  // ---------- salidas (ventas y traslados): día → archivo dueño (el que más líneas trae ese día), sin duplicar exportaciones que se solapan
  let ventasInfo = { disponible: false }, serie = [], diarias = [];
  const LF = {};   // demanda por flujo: { flujo: { sku: { v30, v90, … } } }
  const L = {};
  if (archivos.salidas && archivos.salidas.length) {
    const porArchivo = [];
    for (const [k, s] of archivos.salidas.entries()) {
      const msg = `Leyendo salidas ${k + 1} de ${archivos.salidas.length}: ${s.file.name}…`; avance(msg, 0);
      // se agrupa mientras se lee (archivos de varios GB): la fecha queda cruda y se interpreta al final, con todos sus valores distintos
      const crudo = new Map(), lineasCrudo = new Map(), info = {}, otras = [], fechasOtras = new Set(); let filas = 0;
      const clave = (v) => v instanceof Date ? (isNaN(v) ? '' : new Date(v.getTime() - v.getTimezoneOffset() * 6e4).toISOString().slice(0, 10)) : String(v ?? '').trim().split(/[ T]/)[0];   // en hora local
      // archivo de estado de pedidos: cada estado va a un grupo (enviado = demanda; pendiente = demanda calificada; cancelado = venta no atendida)
      const EST = s.conf.estados || {}, enLista = (l, e) => (l || []).some(x => norm(x) === e), usaEstados = s.conf.mapeo.estado != null && (EST.enviado || []).length > 0;
      const FL = (cfg.flujos || []).filter(x => x.nombre && (x.prefijos || []).length && x.nombre !== GEN), usaFlujo = FL.length > 0;   // sin columna de pedido, todo el archivo es General
      const flujoDe = (ped) => { const t = String(ped ?? '').trim().toUpperCase(); const x = FL.find(z => z.prefijos.some(pf => pf && t.startsWith(String(pf).trim().toUpperCase()))); return x ? x.nombre : GEN; };
      const crudoF = new Map(), vistosPed = new Set();   // por flujo (prefijo del pedido): misma suma, separada
      const grupo = (v) => { const e = norm(v); return enLista(EST.enviado, e) ? 'env' : enLista(EST.pendiente, e) ? 'pend' : enLista(EST.cancelado, e) ? 'canc' : null; };
      await leer(s.file, s.conf, p => avance(msg, p), (r) => { filas++; const g = usaEstados ? grupo(r.estado) : 'env'; if (!g) return;
        if (g !== 'env') { const sku = txt(r.sku), sol = num(r.solic) ?? num(r.qty) ?? 0, q = Math.max(0, sol - (r.solic != null ? num(r.qty) || 0 : 0)); if (!sku || !(q > 0)) return;
          const fd = clave(r.fecha_dem ?? r.fecha); if (fd) fechasOtras.add(fd); otras.push([g, sku, fd, q]); return; }   // lo que falta por enviar de la línea
        const sku = txt(r.sku), q = num(r.qty), f = clave(r.fecha); if (!f) return;
        lineasCrudo.set(f, (lineasCrudo.get(f) || 0) + 1); if (!sku || !(q > 0)) return;
        // una línea = pedido + artículo en el día: un pedido que trae el mismo artículo en varias filas (p. ej. una por unidad) suma unidades, no visitas
        const ped = r.pedido == null ? '' : String(r.pedido).trim(), kp = ped && sku + '|' + f + '|' + ped, nueva = !kp || !vistosPed.has(kp) ? 1 : 0; if (kp) vistosPed.add(kp);
        const k = sku + '|' + f, o = crudo.get(k); if (o) { o.qty += q; o.lineas += nueva; } else crudo.set(k, { sku, f, qty: q, lineas: 1 });
        if (usaFlujo) { const fl = flujoDe(r.pedido), kf = k + '|' + fl, x = crudoF.get(kf); if (x) { x.qty += q; x.lineas += nueva; } else crudoF.set(kf, { sku, f, fl, qty: q, lineas: 1 }); } }, info);
      const todasF = [...new Set([...lineasCrudo.keys(), ...fechasOtras])], orden = ordenFechas(todasF), aFecha = new Map(todasF.map(f => [f, fecha(/^\d+(\.\d+)?$/.test(f) ? +f : f, orden)]));
      const ag = new Map(), lineasDia = new Map(); let malas = 0;
      for (const [f, n] of lineasCrudo) { const d = aFecha.get(f); if (d) lineasDia.set(d, (lineasDia.get(d) || 0) + n); else malas += n; }
      for (const o of crudo.values()) { const d = aFecha.get(o.f); if (!d) continue; const k = o.sku + '|' + d, x = ag.get(k);
        if (x) { x.qty += o.qty; x.lineas += o.lineas; } else ag.set(k, { sku: o.sku, fecha: d, qty: o.qty, lineas: o.lineas }); }
      const agF = new Map(); for (const o of crudoF.values()) { const d = aFecha.get(o.f); if (!d) continue; const k = o.sku + '|' + d + '|' + o.fl, x = agF.get(k);
        if (x) { x.qty += o.qty; x.lineas += o.lineas; } else agF.set(k, { sku: o.sku, fecha: d, fl: o.fl, qty: o.qty, lineas: o.lineas }); }
      porArchivo.push({ archivo: s.file.name, agF, ag, lineasDia, filas, malas, repetidas: info.repetidas, otras: otras.map(([g, sku, fd, q]) => [g, sku, fd ? aFecha.get(fd) || null : null, q]), estados: usaEstados ? EST : null });
    }
    const duenio = new Map(); for (const [i, a] of porArchivo.entries()) for (const [f, n] of a.lineasDia) { const d = duenio.get(f); if (!d || n > d.n) duenio.set(f, { i, n }); }
    const salidas = []; for (const [i, a] of porArchivo.entries()) for (const o of a.ag.values()) if (duenio.get(o.fecha).i === i) salidas.push(o);
    if (salidas.length) {
      const corteV = salidas.reduce((m, o) => o.fecha > m ? o.fecha : m, ''), ini30 = sumarDias(corteV, -29), ini84 = sumarDias(corteV,-83), ini90 = sumarDias(corteV, -89), prevIni = sumarDias(corteV, -59), prevFin = sumarDias(ini30, -1);
      for (const o of salidas) { const g = L[o.sku] || (L[o.sku] = { v30: 0, v90: 0, vprev30: 0, l30: 0, l90: 0, ult: null, sq90: 0 });
        // cada (artículo, día) es único: un día pertenece a un solo archivo
        if(o.fecha>=ini84){g.v84=(g.v84||0)+o.qty;g.l84=(g.l84||0)+o.lineas;} if (o.fecha >= ini90) { g.v90 += o.qty; g.l90 += o.lineas; g.sq90 += o.qty * o.qty; } if (o.fecha >= ini30) { g.v30 += o.qty; g.l30 += o.lineas; } if (o.fecha >= prevIni && o.fecha <= prevFin) g.vprev30 += o.qty;
        if (!g.ult || o.fecha > g.ult) g.ult = o.fecha; }
      // demanda por flujo (prefijo del pedido): mismas ventanas, con las salidas de los pedidos de cada flujo
      if (porArchivo.some(a => a.agF.size)) { for (const [i, a] of porArchivo.entries()) for (const o of a.agF.values()) { if (duenio.get(o.fecha).i !== i) continue;
        const M = LF[o.fl] || (LF[o.fl] = {}), g = M[o.sku] || (M[o.sku] = { v30: 0, v90: 0, vprev30: 0, l30: 0, l90: 0, sq90: 0 });
        if(o.fecha>=ini84){g.v84=(g.v84||0)+o.qty;g.l84=(g.l84||0)+o.lineas;} if (o.fecha >= ini90) { g.v90 += o.qty; g.l90 += o.lineas; g.sq90 += o.qty * o.qty; } if (o.fecha >= ini30) { g.v30 += o.qty; g.l30 += o.lineas; } if (o.fecha >= prevIni && o.fecha <= prevFin) g.vprev30 += o.qty; } }
      // pedidos pendientes (demanda calificada: ya vencidos o para el corte) y cancelados de los últimos 90 días
      const nuevoL = (sku) => L[sku] || (L[sku] = { v30: 0, v90: 0, vprev30: 0, l30: 0, l90: 0, ult: null, sq90: 0 }); let pendT = 0, califT = 0, cancT = 0, lcancT = 0;
      const maxF = porArchivo.map(a => [...a.lineasDia.keys()].sort().at(-1) || ''), ultimo = maxF.reduce((b, f, i) => f >= maxF[b] ? i : b, 0);   // exportaciones que se solapan no duplican pedidos abiertos
      for (const [ia, a] of porArchivo.entries()) for (const [g, sku, f, q] of a.otras) { const dueño = f && duenio.get(f) ? duenio.get(f).i : ultimo; if (dueño !== ia) continue; const x = nuevoL(sku);
        if (g === 'pend') { x.pend = (x.pend || 0) + q; pendT += q; if (!f || f <= corteV) { x.calif = (x.calif || 0) + q; califT += q; } }
        else if (f && f >= ini90 && f <= corteV) { x.canc90 = (x.canc90 || 0) + q; x.lcanc90 = (x.lcanc90 || 0) + 1; cancT += q; lcancT++; } }
      const resumenEstados = { pendiente: pendT, calificada: califT, cancelado90: cancT, lineasCanceladas90: lcancT, archivos: porArchivo.filter(a => a.estados).map(a => ({ archivo: a.archivo, ...a.estados })) };
      const dias = [...new Set(salidas.map(o => o.fecha))].sort(), inter = []; let a0 = dias[0], p = dias[0];
      const TOL = 4;   // días seguidos sin salidas que se toleran (fin de semana con festivo, Semana Santa); más es un hueco en los datos
      for (const d of dias.slice(1)) { if (diasEntre(d, p) > TOL + 1) { inter.push([a0, p]); a0 = d; } p = d; } inter.push([a0, p]);
      const cubre = (a, b) => inter.some(([i, f]) => i <= sumarDias(a, TOL) && f >= b);
      const sg = new Map(); for (const o of salidas) if (o.fecha >= ini90 && G.has(o.sku)) sg.set(o.fecha, (sg.get(o.fecha) || 0) + o.qty);
      for (let d = ini90; d <= corteV; d = sumarDias(d, 1)) serie.push([d, sg.get(d) || 0]);
      diarias = salidas.filter(o => o.fecha >= sumarDias(corteV, -119) && G.has(o.sku)).map(o => [o.sku, o.fecha, o.qty]);
      ventasInfo = { disponible: true, corte: corteV, ventanas: { v30: [ini30, corteV], v90: [ini90, corteV], vprev30: [prevIni, prevFin] },
        completa84: cubre(ini84,corteV), completa30: cubre(ini30, corteV), completa90: cubre(ini90, corteV), completa_prev30: cubre(prevIni, prevFin),
        intervalos_cubiertos: inter, bloque_continuo_desde: inter[inter.length - 1][0], dias_bloque_continuo: diasEntre(corteV, inter[inter.length - 1][0]) + 1,
        regla_demanda: 'Demanda = cantidades positivas de los archivos de salidas (ventas y traslados) que pasan los filtros de cada archivo.',
        clave_deduplicacion: 'Cada fecha se toma de un solo archivo: el que trae más líneas de ese día.', motivos: [], solape: { dias_en_mas_de_un_archivo: 0, lineas_descartadas_por_solape: 0, pares: [] },
        evidencia_historica: null, unidad: 'La del archivo de salidas.',
        archivos: porArchivo.map(a => ({ archivo: a.archivo, filas: a.filas, duplicadas_exactas: a.repetidas, fechas_invalidas: a.malas, dias_usados: [...a.lineasDia.keys()].filter(f => duenio.get(f).i === porArchivo.indexOf(a)).length, ...(() => { const ds = [...a.lineasDia.keys()].sort(), propios = ds.filter(f => duenio.get(f).i === porArchivo.indexOf(a)); return { min_fecha: ds[0] || null, max_fecha: ds.at(-1) || null, lineas_usadas: propios.reduce((t, f) => t + a.lineasDia.get(f), 0) }; })() })),
        traslados: { archivos: [], lineas_ventana: 0, posteriores_al_corte: 0, desde: null, hasta: null, unidades_90d: 0, ventas_90d: 0 },
        estados: resumenEstados,
        v90_total_universo_con_stock: [...G.keys()].reduce((t, s) => t + (L[s] ? L[s].v90 : 0), 0) };
    }
  }

  // ---------- ubicaciones: maestro ∪ inventario
  let maestroInfo = { disponible: false, nota: 'Sin maestro de ubicaciones: la geometría se infiere solo del inventario.' };
  const U = new Map();
  for (const x of w) if (!U.has(x.ubic)) U.set(x.ubic, { cod: x.ubic, area: x.area, est_ubic: x.est_ubic, en_maestro: 0, con_stock: 1 });
  const hayMaestro = !!(archivos.maestro && archivos.maestro.length);
  if (hayMaestro) {
    avance('Leyendo maestro de ubicaciones…', 0);
    const mt = archivos.maestro, filas = await leerVarios(mt, 'Leyendo ubicaciones…', avance), ord = ordenFechas(filas.slice(0, 5000).map(r => r.f_conteo));
    for (const r of filas) { const cod = txt(r.cod); if (!cod) continue; const u = U.get(cod) || { cod, con_stock: 0 };
      Object.assign(u, {elegible:txt(r.elegible_slot)?+verdad(r.elegible_slot):null,
        seguimiento:txt(r.seguimiento_lpn)?+verdad(r.seguimiento_lpn):null,zonaSlot:txt(r.zona_slot),uomSlot:txt(r.uom_slot), area: txt(r.area) || u.area, estado_m: txt(r.estado_m), alto: cm(r.alto), largo: cm(r.largo), ancho: cm(r.ancho), acceso: txt(r.acceso), categoria: txt(r.categoria), zona_rec: txt(r.zona_rec), f_conteo: fecha(r.f_conteo, ord), en_maestro: 1,
        cap: (() => { const c = num(r.cap_max), t = norm(r.cap_tipo); return c > 0 && c < 1e9 && (!t || t.includes('volumen')) ? c : null; })(),   // capacidad volumétrica (cm³) del WMS
        capU: (() => { const c = num(r.cap_max), t = norm(r.cap_tipo); return c > 0 && c < 1e7 && (t === 'cada' || t.includes('unidad')) ? c : null; })(),   // capacidad en unidades (tipo Cada)
        asig: verdad(r.asignada), util: r.utilizable == null || r.utilizable === '' ? null : verdad(r.utilizable),
        recog: r.recogible == null || r.recogible === '' ? null : verdad(r.recogible), reabOk: r.reab_ok == null || r.reab_ok === '' ? null : verdad(r.reab_ok),
        pend: num(r.por_recoger)>0 || num(r.por_llenar)>0 || num(r.cap_pend) > 0 || verdad(r.repl_pend), cntPend: verdad(r.cnt_pend) });   // utilizable = activa en el WMS   // asignada a un artículo en el WMS (slotting amarrado)
      U.set(cod, u); }
    maestroInfo = { disponible: true, archivo: nombres(mt), fecha: fechaArchivos(mt), rezago_dias: fechaArchivos(mt) ? diasEntre(hoy, fechaArchivos(mt)) : null, filas: filas.length, ubicaciones: [...U.values()].filter(u => u.en_maestro).length, nota: 'Maestro de ubicaciones cargado por el usuario.' };
  }
  const patron = new RegExp('^(?:' + String(cfg.patron || '.+').replace(/^\(\?i\)/, '') + ')$', 'i');   // el formato guardado trae la marca (?i) de Python
  const ub = [...U.values()].sort((a, b) => a.cod < b.cod ? -1 : a.cod > b.cod ? 1 : 0);
  for (const u of ub) { u.zona = u.recog === false ? 'No recogible' : zonaSlotting(u.zona_rec, u.area, u.cod, cfg.palabrasReserva && cfg.palabrasReserva.length ? cfg.palabrasReserva : PALABRAS_RESERVA); u.estiba = estiba(u.ancho, u.largo, u.zona); u.valida = patron.test(u.cod); }
  const fc = ub.map(u => u.f_conteo).filter(Boolean), porAnio = {}; for (const f of fc) porAnio[f.slice(0, 4)] = (porAnio[f.slice(0, 4)] || 0) + 1;
  calidad.conteo = { con_fecha: fc.length, sin_fecha: ub.length - fc.length, ultima_fecha: fc.length ? fc.sort().at(-1) : null, por_anio: porAnio, nota: 'Fecha de conteo del maestro de ubicaciones.' };
  const cuenta = (k) => { const o = {}; for (const u of ub) o[u[k]] = (o[u[k]] || 0) + 1; return o; };
  const zr = new Map(); for (const u of ub) { const k = (u.zona_rec || '(sin zona de recogida)') + '|' + u.zona; zr.set(k, (zr.get(k) || 0) + 1); }
  calidad.slotting = { zonasRecogida: [...zr].map(([k, n]) => { const [zona_rec, zona] = k.split('|'); return { zona_rec, zona, ubicaciones: n }; }).sort((a, b) => b.ubicaciones - a.ubicaciones), palabrasReserva: cfg.palabrasReserva && cfg.palabrasReserva.length ? cfg.palabrasReserva : PALABRAS_RESERVA, zonas: cuenta('zona'), estibas: cuenta('estiba'), regla_zona: 'Zona de recogida del maestro: picking / PTL / cluster = Picking; "todo nivel" = Picking a todo nivel; almacenamiento, reabasto, respaldo o reserva = Reserva; Modula aparte.', regla_estiba: 'Ancho × largo (cm) del maestro.' };
  const cs = ub.filter(u => u.con_stock), em = ub.filter(u => u.en_maestro);
  calidad.ubicaciones = { maestro_total: em.length, maestro_codigo_valido: em.filter(u => u.valida).length, maestro_excepciones: em.filter(u => !u.valida).length,
    wms_con_stock: cs.length, wms_codigo_valido: cs.filter(u => u.valida).length, wms_excepciones: cs.filter(u => !u.valida).length,
    wms_no_en_maestro: hayMaestro ? cs.filter(u => !u.en_maestro).length : 0, wms_validas_no_en_maestro: hayMaestro ? cs.filter(u => !u.en_maestro && u.valida).slice(0, 50).map(u => u.cod) : [],
    maestro_validas_sin_stock: em.filter(u => u.valida && !u.con_stock).length };
  const exc = new Map(); for (const x of w) if (!patron.test(x.ubic)) { const p = (x.ubic.match(/^[A-Za-z]+/) || ['(otro)'])[0], e = exc.get(p) || { prefijo: p, u: new Set(), partidas: 0, unidades: 0 }; e.u.add(x.ubic); e.partidas++; e.unidades += x.qty; exc.set(p, e); }
  calidad.excepciones_por_prefijo = [...exc.values()].map(e => ({ prefijo: e.prefijo, ubicaciones: e.u.size, partidas: e.partidas, unidades: e.unidades })).sort((a, b) => b.unidades - a.unidades);

  // ---------- empaquetado
  avance('Armando el tablero…', 1);
  const gs = [...G.values()].sort((a, b) => a.sku < b.sku ? -1 : 1), idxItem = new Map(gs.map((g, i) => [g.sku, i])), idxUb = new Map(ub.map((u, i) => [u.cod, i]));
  const items = {}, cols = ['uom_demanda','grupo_slot','tipo_inventario','ancho_cm','largo_cm','alto_cm','ean','sku', 'desc', 'clase', 'fam', 'tipo_utlz', 'sublinea', 'marca', 'f_alta', 'exist', 'n_ubic', 'n_part', 'q_disp', 'q_recog', 'q_rest', 'q_carga', 'q_caduc', 'q_novend', 'q_otro', 'q_retenido',
    'edad_max', 'edad_min', 'edad_prom', 'q_fecha', 'q_sin_fecha', 'q_fifo', 'q_cad', 'q_vencido', 'venc_min', 'mov_min', 'r0', 'r1', 'r2', 'r3', 'r4', 'v84','l84','v30', 'v90', 'vprev30', 'l30', 'l90', 'peso_u', 'vol_u', 'ult_venta', 'ult_fuente', 'erp_total', 'erp_disp', 'erp_reserv', 'erp_restr', 'costo', 'valor', 'lt', 'moq', 'en_orden', 'u_caja', 'cv90', 'pend', 'dem_calif', 'canc90', 'lcanc90'];
  for (const c of cols) items[c] = [];
  const hayV = ventasInfo.disponible;
  for (const g of gs) { const a = art.get(g.sku) || {}, l = L[g.sku];
    const v = { ...a, sku: g.sku, desc: g.desc, clase: sinArticulo(g.sku) ? 'P' : 'M', fam: a.fam ?? null, tipo_utlz: null, sublinea: a.sublinea ?? null, marca: a.marca ?? null, f_alta: a.f_alta ?? null, exist: g.exist, n_ubic: g.ubics.size, n_part: g.n_part,
      q_retenido: g.q_retenido, edad_max: g.edad_max, edad_min: g.edad_min, edad_prom: g.q_fecha ? Math.round(10 * g.edq / g.q_fecha) / 10 : null, q_fecha: g.q_fecha, q_sin_fecha: g.exist - g.q_fecha,
      q_fifo: g.q_fifo, q_cad: g.q_cad, q_vencido: g.q_vencido, venc_min: g.venc_min, mov_min: g.mov_min,
      v84:hayV?(l?.v84||0):null,l84:hayV?(l?.l84||0):null,v30: hayV ? (l ? l.v30 : 0) : null, v90: hayV ? (l ? l.v90 : 0) : null, vprev84:hayV?(l?.v84||0):null,l84:hayV?(l?.l84||0):null,v30: hayV ? (l ? l.vprev30 : 0) : null, l30: hayV ? (l ? l.l30 : 0) : null, l90: hayV ? (l ? l.l90 : 0) : null,
      peso_u: a.peso_u ?? null, vol_u: a.vol_u ?? null, ult_venta: l ? l.ult : null, ult_fuente: l ? 'Archivos de salidas cargados' : null,
      erp_total: a.erp_total ?? null, erp_disp: a.erp_disp ?? null, erp_reserv: a.erp_reserv ?? null, erp_restr: a.erp_restr ?? null, costo: a.costo ?? null, valor: a.valor ?? null, lt: a.lt ?? null, moq: a.moq ?? null, en_orden: a.en_orden ?? null, u_caja: a.u_caja > 0 ? a.u_caja : null,
      pend: l && l.pend ? l.pend : (hayV ? 0 : null), dem_calif: l && l.calif ? l.calif : (hayV ? 0 : null), canc90: l && l.canc90 ? l.canc90 : (hayV ? 0 : null), lcanc90: l && l.lcanc90 ? l.lcanc90 : (hayV ? 0 : null),
      cv90: l && l.v90 > 0 ? Math.sqrt(Math.max(0, l.sq90 / 90 - (l.v90 / 90) ** 2)) / (l.v90 / 90) : null };   // variabilidad de la demanda diaria (90 días de calendario, sin venta = 0)
    for (const c of CATEGORIAS) v['q_' + c.toLowerCase()] = g.q[c] || 0;
    g.r.forEach((q, k) => v['r' + k] = q);
    for (const c of cols) items[c].push(v[c] ?? null); }
  w.sort((a, b) => a.ubic < b.ubic ? -1 : a.ubic > b.ubic ? 1 : a.sku < b.sku ? -1 : 1);
  const [eCod, eNom] = codificar(w.map(x => x.estado));
  const det = { u: w.map(x => idxUb.get(x.ubic)), i: w.map(x => idxItem.get(x.sku)), q: w.map(x => x.qty), e: eCod, c: w.map(x => CATEGORIAS.indexOf(x.cat)), ed: w.map(x => x.edad),
    b: w.map(x => x.base), l: w.map(x => x.lpn), r: w.map(x => +x.retencion), f: w.map(x => x.f_edad), v: w.map(x => x.d_venc), mv: w.map(x => x.d_mov), vd: w.map(x => +x.dudosa) };
  const cod = (k) => codificar(ub.map(u => u[k] ?? null));
  const [ar, arN] = cod('area'), [emC, emN] = cod('estado_m'), [acC, acN] = cod('acceso'), [euC, euN] = cod('est_ubic'), [zoC, zoN] = cod('zona'), [teC, teN] = cod('estiba');
  const ubic = { elegible:ub.map(u=>u.elegible??null),seguimiento:ub.map(u=>u.seguimiento??null),zonaSlot:ub.map(u=>u.zonaSlot||null),uomSlot:ub.map(u=>u.uomSlot||null),cod: ub.map(u => u.cod), zo: zoC, te: teC, eu: euC, ar, em: emC, ac: acC, m: ub.map(u => u.en_maestro ? 1 : 0),
    h: ub.map(u => u.alto != null ? Math.round(u.alto) : null), l: ub.map(u => u.largo != null ? Math.round(u.largo) : null), w: ub.map(u => u.ancho != null ? Math.round(u.ancho) : null), fc: ub.map(u => u.f_conteo || null), cv: ub.map(u => u.cap || null), cu: ub.map(u => u.capU || null), ut: ub.map(u => u.util == null ? null : u.util ? 1 : 0), as: ub.map(u => u.asig ? 1 : 0),
    ro: ub.map(u => u.reabOk == null ? null : u.reabOk ? 1 : 0), pe: ub.map(u => u.pend ? 1 : 0), cp: ub.map(u => u.cntPend ? 1 : 0) };
  // ---------- slotting amarrado del WMS (operaciones de reabastecimiento): artículo → ubicación de picking con máximo y mínimo en unidades
  let reab = null, reabInfo = null;
  if (archivos.reabasto && archivos.reabasto.length) {
    const filas = await leerVarios(archivos.reabasto, 'Leyendo operaciones de reabastecimiento…', avance); reab = { i: [], u: [], max: [], min: [], zm: [], ou: [], os: [] }; let sinArt = 0, sinUb = 0, enPct = 0;
    for (const r of filas) { const s = txt(r.sku), c = txt(r.ubic); if (!s || !c) continue; const i = idxItem.get(s), u = idxUb.get(c);
      if (u == null) { sinUb++; continue; }
      if (i == null) { sinArt++; reab.ou.push(u); reab.os.push(s); continue; }   // regla de un artículo hoy sin existencia: la posición sigue ocupada en el WMS
      reab.i.push(i); reab.u.push(u); const pct = verdad(r.pct); if (pct) enPct++;   // en porcentaje: no son unidades, se usa la capacidad por volumen
      reab.max.push(!pct && num(r.max_u) > 0 ? num(r.max_u) : null); reab.min.push(pct ? null : num(r.min_u) ?? null); reab.zm.push(txt(r.zona_mov) || null); }
    reabInfo = { archivo: nombres(archivos.reabasto), fecha: fechaArchivos(archivos.reabasto), rezago_dias: fechaArchivos(archivos.reabasto) ? diasEntre(hoy, fechaArchivos(archivos.reabasto)) : null, filas: filas.length, usadas: reab.i.length, sin_articulo_en_inventario: sinArt, ubicacion_desconocida: sinUb, en_porcentaje: enPct };
  }
  const firma = `${hoy}-${Date.now().toString(36)}`;
  const meta = { generado: new Date().toLocaleString('es-CO'), firma, unidad_negocio: cfg.bodega || 'Mi bodega', hoy,
    wms: { archivo: nombres(inv), corte, rezago_dias: diasEntre(hoy, corte), evidencia_corte: 'Fecha de corte indicada al cargar el inventario', filas: crudo.length, partidas: w.length, articulos: gs.length, unidades: w.reduce((t, x) => t + x.qty, 0) },
    erp: erpInfo, ventas: { ...ventasInfo, archivos: ventasInfo.archivos || [], rezago_dias: hayV ? diasEntre(hoy, ventasInfo.corte) : null },
    maestro: maestroInfo, reabasto: reabInfo, pendientes: [], rechazados, calidad,
    categorias: CATEGORIAS.map(c => ({ id: c, nombre: NOMBRE_CAT[c] })), estados: eNom, rangos_edad: RANGOS_EDAD.map(r => r[2]),
    zonas: zoN, estibas: teN, estados_ubic_wms: euN, areas: arN, estados_maestro: emN, accesos: acN,
    clasificacion: { M: gs.filter(g => !sinArticulo(g.sku)).length, F: 0, P: gs.filter(g => sinArticulo(g.sku)).length, manual: 0, regla: 'Se analizan todos los artículos del inventario con sus salidas. Sin artículo identificado: el WMS muestra un texto en vez del código (ej. “Artículos combinados”: un LPN con varios artículos sin detalle); sus unidades cuentan en la existencia y en la ocupación de la ubicación, pero no en la demanda ni en el slotting.' },
    config: { estados_disponibles: cfg.estadosDisponibles, areas_no_vendibles: cfg.areasNoVendibles, minutos_actualizacion: 0, leer_archivos_solo_nube: false, dias_tolerancia_hueco_ventas: 4 },
    serie_global_90d: serie, cortes_distintos: true, web: true };
  // ---------- historial de existencias por artículo (una foto por día, p. ej. el contable del ERP): base de DDMRP.
  // Sin fuente de historial queda un solo punto: el inventario actual.
  const porFecha = new Map(), H = (archivos.historial || []).filter(x => x.fecha), fechasH = [...new Set(H.map(x => x.fecha))].sort();
  for (const [k, f] of fechasH.entries()) porFecha.set(f, await resumirFoto(H.filter(x => x.fecha === f), avance, `Historial: día ${k + 1} de ${fechasH.length} (${f})…`));
  if (!porFecha.size) { const actual = new Map(); for (const x of w) { const v = actual.get(x.sku) || [0, 0]; v[0] += x.qty; if (x.cat === 'DISP') v[1] += x.qty; actual.set(x.sku, v); } porFecha.set(corte, actual); }
  const hf = [...porFecha.keys()].sort(), hs = [...new Set([...porFecha.values()].flatMap(m => [...m.keys()]))].sort();
  const historial = { fechas: hf, sku: hs, total: hs.map(s => hf.map(f => { const v = porFecha.get(f).get(s); return v ? v[0] : 0; })), disp: hs.map(s => hf.map(f => { const v = porFecha.get(f).get(s); return v ? v[1] : 0; })) };
  meta.historial = { fotos: hf.length, desde: hf[0], hasta: hf.at(-1) };
  // demanda por flujo, alineada con los artículos (slotting separado por flujo: cada uno con sus áreas)
  let flujos = null;
  if (Object.keys(LF).length) { const nombres = [GEN, ...(cfg.flujos || []).map(x => x.nombre).filter(n => n && n !== GEN)], porItem = {};
    for (const n of nombres) { const M = LF[n] || {}, o = { v84:[],l84:[],v30: [], v90: [], vprev30: [], l30: [], l90: [], cv90: [] };
      for (const g of gs) { const x = M[g.sku]; o.v84.push(x?.v84||0);o.l84.push(x?.l84||0);o.v30.push(x ? x.v30 : 0); o.v90.push(x ? x.v90 : 0); o.vprev30.push(x ? x.vprev30 : 0); o.l30.push(x ? x.l30 : 0); o.l90.push(x ? x.l90 : 0);
        o.cv90.push(x && x.v90 > 0 ? Math.sqrt(Math.max(0, x.sq90 / 90 - (x.v90 / 90) ** 2)) / (x.v90 / 90) : null); }
      porItem[n] = o; }
    const resto = (cfg.flujos || []).flatMap(x => x.areas || []);
    flujos = { nombres, areas: Object.fromEntries(nombres.map(n => [n, n === GEN ? { excepto: resto } : { solo: ((cfg.flujos || []).find(x => x.nombre === n) || {}).areas || [] }])),
      prefijos: Object.fromEntries((cfg.flujos || []).map(x => [x.nombre, x.prefijos])), porItem, general: GEN }; }
  return { paquete: { meta, items, ubic, det, flujos, reab }, diarias, historial };
}

// ---------------------------------------------------------------- mensajes del hilo principal
if (typeof self !== 'undefined' && typeof window === 'undefined') {
  self.onmessage = async (e) => {
    const { id, op, args } = e.data;
    try {
      const r = op === 'muestra' ? await muestra(args.file) : op === 'construir' ? await construir(args.archivos, args.cfg, (msg, p) => self.postMessage({ id, avance: { msg, p } })) : null;
      self.postMessage({ id, ok: r });
    } catch (err) { self.postMessage({ id, error: String(err && err.message || err) }); }
  };
}
