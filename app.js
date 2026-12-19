// Tablero CEDI: carga del paquete de datos, indicadores por parámetros y vistas conectadas.
import { laboratorio } from './laboratorio.js';
import './datos_local.js';   // primero: responde las llamadas /api/* desde este navegador
import { crearMapa } from './mapa.js';
import { instalarCarga } from './carga.js';
import { crearDDMRP } from './ddmrp.js';
import { instalarAyuda } from './ayuda.js';
import { calcularSlotting, calidadSlotting, ahorroSlotting, ahorroOndas, capacidadSlotting, necesidadUbicaciones, ubicacionIdeal, bajadaPreventiva, tamanoSugerido, areaDeCod, firmaFormato, claseCob, P_SLOT, POLITICA, RECS, TAREAS, NOM_MED, NOM_ABC, CLASES_ABC, ZONAS_PICKING } from './slotting.js';

const $ = (s, r = document) => r.querySelector(s);
const el = (h) => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstElementChild; };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nf0 = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 });
const N = (v, f = nf0) => (v == null || Number.isNaN(v)) ? '—' : f.format(v);
const millones = (v) => v == null ? '—' : (Math.abs(v) >= 1e9 ? nf2.format(v / 1e9) + ' mil M' : Math.abs(v) >= 1e6 ? nf1.format(v / 1e6) + ' M' : nf0.format(v));
const fechaCorta = (s) => s ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : '—';
const dias = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);
const SIN_FUENTE = '<span class="sf">Sin fuente de ventas</span>';
const PEND = '<span class="sf">Sin artículo identificado</span>';

const P_DEF = { diasObjetivo: 90, umbralBaja: 30, umbralSobre: 180, umbralAntig: 365, ventanaSinVenta: 90, baseMedia: '90', ...P_SLOT };
export const E = {
  P: { ...P_DEF, ...JSON.parse(localStorage.getItem('cedi.params') || '{}') },
  meta: null, items: [], det: null, ubic: null, detPorItem: [], detPorUbic: [], agUbic: null, firma: null, mapa: null,
  filtros: { acciones: { alerta: '', clase: '', texto: '', area: '', orden: 'crit' }, demanda: { texto: '', estado: '' }, antig: { texto: '', solo: 'ant' }, estados: { cat: 'nodisp', texto: '' } },
};
window.__cedi = E;

const ALERTAS = {
  CLASIF: 'Sin artículo identificado', AGOT: 'Riesgo de agotamiento', SINVTA: 'Sin venta observada', SOBRE: 'Exceso de inventario',
  ANTIG: 'Stock antiguo', RESTR: 'No disponible / restringido',
};
const CLASES = { M: 'Artículo', F: 'Sin fuente de ventas', P: 'Sin artículo identificado' };

// ------------------------------------------------------------------ carga
async function cargar() {
  const r = await fetch('/api/datos');
  if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || 'No hay datos'); }
  const j = await r.json();
  E.meta = j.meta; E.det = j.det; E.ubic = j.ubic; E.firma = j.meta.firma; E.paqFlujos = j.flujos || null; E.reab = j.reab || null; E.cacheFlujo = {};
  const c = j.items, n = c.sku.length, claves = Object.keys(c);
  E.items = Array.from({ length: n }, (_, i) => { const o = { idx: i }; for (const k of claves) o[k] = c[k][i]; return o; });
  E.detPorItem = Array.from({ length: n }, () => []);
  E.detPorUbic = Array.from({ length: E.ubic.cod.length }, () => []);
  for (let d = 0; d < E.det.u.length; d++) { E.detPorItem[E.det.i[d]].push(d); E.detPorUbic[E.det.u[d]].push(d); }
  E.idxUbic = new Map(E.ubic.cod.map((cd, i) => [cd, i]));
  E.idxSku = new Map(E.items.map(it => [it.sku, it.idx]));
  for (const it of E.items) { const s = new Set(); for (const d of E.detPorItem[it.idx]) s.add(E.ubic.ar[E.det.u[d]]); it.areas = s; it.buscable = (it.sku + ' ' + (it.desc || '')).toLowerCase(); }
  recalcular();
}

/** Vuelve a armar los índices por artículo y por ubicación y recalcula todo (lo usa el laboratorio al mover inventario de práctica). */
export function reindexar() {
  E.detPorItem = Array.from({ length: E.items.length }, () => []); E.detPorUbic = Array.from({ length: E.ubic.cod.length }, () => []);
  for (let d = 0; d < E.det.u.length; d++) { E.detPorItem[E.det.i[d]].push(d); E.detPorUbic[E.det.u[d]].push(d); }
  recalcular();
}
// ------------------------------------------------------------------ indicadores por parámetros
export function recalcular() {
  const P = E.P, V = E.meta.ventas, corteV = V.disponible ? V.corte : null;
  const base90 = P.baseMedia === '90';
  const ventanaConfirmada = V.disponible && P.ventanaSinVenta <= V.dias_bloque_continuo;
  E.ventanaConfirmada = ventanaConfirmada;
  for (const it of E.items) {
    it.qAnt = 0; it.noDisp = it.exist - it.q_disp;
    for (const d of E.detPorItem[it.idx]) { const e = E.det.ed[d]; if (e != null && e >= P.umbralAntig) it.qAnt += E.det.q[d]; }
    const esM = it.clase === 'M' && V.disponible;
    it.m30 = esM && V.completa30 ? it.v30 / 30 : null;
    it.m90 = esM && V.completa90 ? it.v90 / 90 : null;
    it.media = base90 ? it.m90 : it.m30;
    it.cob = esM && it.media > 0 ? it.q_disp / it.media : null;
    it.tend = esM && V.completa30 && V.completa_prev30 && it.vprev30 > 0 ? (it.v30 / it.vprev30 - 1) * 100 : null;
    it.diasSinVenta = esM && it.ult_venta ? dias(corteV, it.ult_venta) : null;
    it.sinVenta = esM && it.exist > 0 && (it.ult_venta == null || it.diasSinVenta >= P.ventanaSinVenta);
    it.exceso = esM && it.media > 0 ? Math.max(0, it.q_disp - it.media * P.diasObjetivo) : null;
    it.nueva = it.f_alta && corteV ? dias(corteV, it.f_alta) <= 180 : false;
    it.diasInv = esM && it.m90 > 0 ? it.exist / it.m90 : null;
    it.rot = !esM || it.m90 == null ? null : (it.m90 > 0 ? (it.diasInv <= 30 ? 0 : it.diasInv <= 90 ? 1 : it.diasInv <= 180 ? 2 : 3) : 4);
    const a = [];
    if (it.clase === 'P') a.push('CLASIF');
    if (esM && it.media > 0 && it.cob < P.umbralBaja) a.push('AGOT');
    if (it.sinVenta) a.push('SINVTA');
    if (esM && it.media > 0 && it.cob > P.umbralSobre) a.push('SOBRE');
    if (it.qAnt > 0) a.push('ANTIG');
    if (it.noDisp - it.q_recog > 0) a.push('RESTR');
    it.alertas = a;
    const [accion, razon, crit] = decidir(it, P, base90, ventanaConfirmada);
    it.accion = accion; it.razon = razon; it.crit = crit;
  }
  // agregados por ubicación (para el mapa y para concentración por área)
  const nu = E.ubic.cod.length;
  const ag = { u: new Float64Array(nu), nSku: new Uint16Array(nu), edad: new Int32Array(nu).fill(-1), sinFecha: new Float64Array(nu), cat: Array.from({ length: 7 }, () => new Float64Array(nu)),
    sinVta: new Float64Array(nu), uM: new Float64Array(nu), uF: new Float64Array(nu), uP: new Float64Array(nu), ant: new Float64Array(nu),
    rot: Array.from({ length: 5 }, () => new Float64Array(nu)), venc: new Int32Array(nu).fill(99999), qCad: new Float64Array(nu), vd: new Float64Array(nu), mov: new Int32Array(nu).fill(99999) };
  for (let u = 0; u < nu; u++) {
    const ds = E.detPorUbic[u]; if (!ds.length) continue;
    const vistos = new Set();
    for (const d of ds) {
      const q = E.det.q[d], it = E.items[E.det.i[d]], e = E.det.ed[d];
      ag.u[u] += q; vistos.add(it.idx); ag.cat[E.det.c[d]][u] += q;
      if (e == null) ag.sinFecha[u] += q; else { if (e > ag.edad[u]) ag.edad[u] = e; if (e >= P.umbralAntig) ag.ant[u] += q; }
      if (it.clase === 'M') { ag.uM[u] += q; if (it.sinVenta) ag.sinVta[u] += q; if (it.rot != null) ag.rot[it.rot][u] += q; } else if (it.clase === 'F') ag.uF[u] += q; else ag.uP[u] += q;
      const v = E.det.v[d], mv = E.det.mv[d]; if (E.det.vd[d]) ag.vd[u] += q; if (v != null) { ag.qCad[u] += q; if (v < ag.venc[u]) ag.venc[u] = v; } if (mv != null && mv < ag.mov[u]) ag.mov[u] = mv;
    }
    ag.nSku[u] = vistos.size;
  }
  E.agUbic = ag;
  E.slot = calcularSlotting(E, E.P); E.calidad = null;
  for (const a of E.slot.art) { const it = E.items[a.idx]; it.abc = a.abc; it.sl = a; }
}

function decidir(it, P, base90, ventanaConfirmada) {
  const etqMedia = base90 ? 'media 90 d' : 'media 30 d';
  if (it.clase === 'P') return ['Identificar los artículos', `El WMS no dice qué artículo es (“${it.sku}”, p. ej. un LPN con varios artículos): ${N(it.exist)} u en ${N(it.n_ubic)} ubicaciones. No se evalúa demanda ni slotting hasta identificarlos.`, 45];
  if (it.alertas.includes('AGOT')) {
    const sinDisp = it.q_disp === 0 && it.exist > 0;
    return [sinDisp ? 'Liberar o reponer: hay existencia pero nada disponible' : 'Revisar reposición',
      `Cobertura ${N(it.cob, nf1)} d = ${N(it.q_disp)} u disponibles ÷ ${N(it.media, nf2)} u/día (${etqMedia}); umbral ${P.umbralBaja} d.` + (sinDisp ? ` Existencia total ${N(it.exist)} u en estados no disponibles.` : ''),
      80 + 20 * (1 - Math.min(1, it.cob / P.umbralBaja))];
  }
  if (it.sinVenta) {
    const cuando = it.ult_venta ? `última salida observada ${fechaCorta(it.ult_venta)} (${N(it.diasSinVenta)} d)` : 'sin ninguna salida en los archivos leídos';
    const prov = ventanaConfirmada ? '' : ' Indicador provisional: la ventana excede la cobertura continua de ventas.';
    const nueva = it.nueva ? ` Referencia nueva (alta ERP ${fechaCorta(it.f_alta)}).` : '';
    const base = `${N(it.exist)} u en existencia; ${cuando}, ventana ${P.ventanaSinVenta} d.${nueva}${prov} No implica obsolescencia: validar ensamble, consumo interno, sustitución o canal fuera de estos archivos.`;
    if (it.qAnt > 0) return ['Priorizar revisión: sin venta y con stock antiguo', `${N(it.qAnt)} u con ≥ ${P.umbralAntig} d. ` + base, 70 + Math.min(9, it.edad_max / 400)];
    return [it.nueva ? 'Validar lanzamiento / demanda (referencia nueva)' : 'Validar demanda o uso interno', base, it.nueva ? 35 : 55];
  }
  if (it.alertas.includes('SOBRE')) return ['Revisar sobrestock', `Cobertura ${N(it.cob, nf0)} d (${N(it.q_disp)} u ÷ ${N(it.media, nf2)} u/día, ${etqMedia}) supera ${P.umbralSobre} d. Exceso sobre ${P.diasObjetivo} d objetivo: ${N(it.exceso)} u.`, 45 + Math.min(9, it.cob / 400)];
  if (it.qAnt > 0) return ['Rotar primero el stock antiguo', `${N(it.qAnt)} u con ≥ ${P.umbralAntig} d (edad máx. ${N(it.edad_max)} d) aunque el artículo tiene venta reciente.`, 40];
  if (it.noDisp - it.q_recog > 0) return ['Gestionar existencias no disponibles', `${N(it.noDisp - it.q_recog)} u restringidas, en carga, por caducar o en área no vendible.`, 30];
  if (it.media == null) return ['Validar cobertura de datos', 'La ventana de ventas no está completa: medias y cobertura no se calculan.', 10];
  return ['Seguimiento', it.cob != null ? `Cobertura ${N(it.cob, nf0)} d dentro de los umbrales.` : 'Sin alertas con los parámetros actuales.', 0];
}

// ------------------------------------------------------------------ utilidades de UI
function etiquetas(it) {
  return it.alertas.map(a => `<span class="etq ${a}">${ALERTAS[a]}</span>`).join('') || '<span class="etq">Sin alerta</span>';
}
function celdaVenta(it, v, f = nf0) { return it.clase === 'F' ? SIN_FUENTE : it.clase === 'P' ? PEND : (v == null ? '<span class="sf">Incompleto</span>' : N(v, f)); }
function celdaCob(it) { if (it.clase === 'F') return SIN_FUENTE; if (it.clase === 'P') return PEND; if (it.media == null) return '<span class="sf">Incompleto</span>'; if (!(it.media > 0)) return '<span class="sf">Sin demanda en la ventana</span>'; return N(it.cob, nf0) + ' d'; }
function celdaTend(it) { if (it.clase !== 'M') return it.clase === 'F' ? SIN_FUENTE : PEND; if (it.tend == null) return '<span class="sf">Sin base comparable</span>'; return (it.tend > 0 ? '+' : '') + N(it.tend, nf0) + ' %'; }

const COLS = {
  sku: { t: 'Artículo', v: it => it.sku, h: it => `<b>${esc(it.sku)}</b>`, x: it => `="${it.sku}"` },
  desc: { t: 'Descripción', v: it => it.desc || '', h: it => esc(it.desc || '') },
  clase: { t: 'Universo', v: it => it.clase, h: it => `<span class="etq ${it.clase}">${CLASES[it.clase]}</span>`, x: it => CLASES[it.clase] },
  alertas: { t: 'Alertas', v: it => it.alertas.length, h: etiquetas, x: it => it.alertas.map(a => ALERTAS[a]).join(' | ') },
  accion: { t: 'Acción sugerida', v: it => it.accion, h: it => esc(it.accion) },
  razon: { t: 'Razón', v: it => it.razon, h: it => `<span class="nota-mini">${esc(it.razon)}</span>` },
  crit: { t: 'Criticidad', num: 1, v: it => it.crit, h: it => N(it.crit, nf0) },
  exist: { t: 'Existencia', num: 1, v: it => it.exist },
  disp: { t: 'Disponible', num: 1, v: it => it.q_disp },
  nodisp: { t: 'No disponible', num: 1, v: it => it.noDisp },
  recog: { t: 'Recogido', num: 1, v: it => it.q_recog },
  rest: { t: 'Restringido', num: 1, v: it => it.q_rest },
  carga: { t: 'Carga', num: 1, v: it => it.q_carga },
  caduc: { t: 'Por caducar', num: 1, v: it => it.q_caduc },
  novend: { t: 'Área no vendible', num: 1, v: it => it.q_novend },
  v30: { t: 'Demanda 30 d', num: 1, v: it => it.clase === 'M' ? it.v30 : null, h: it => celdaVenta(it, it.v30), x: it => it.clase === 'M' ? it.v30 : 'Sin fuente de ventas' },
  v90: { t: 'Demanda 90 d', num: 1, v: it => it.clase === 'M' ? it.v90 : null, h: it => celdaVenta(it, it.v90), x: it => it.clase === 'M' ? it.v90 : 'Sin fuente de ventas' },
  m30: { t: 'Media/día 30 d', num: 1, v: it => it.m30, h: it => celdaVenta(it, it.m30, nf2), x: it => it.clase === 'M' ? it.m30 : 'Sin fuente de ventas' },
  m90: { t: 'Media/día 90 d', num: 1, v: it => it.m90, h: it => celdaVenta(it, it.m90, nf2), x: it => it.clase === 'M' ? it.m90 : 'Sin fuente de ventas' },
  tend: { t: '30 d vs 30 previos', num: 1, v: it => it.tend, h: celdaTend, x: it => it.clase !== 'M' ? 'Sin fuente de ventas' : it.tend == null ? 'Sin base comparable' : Math.round(it.tend) + '%' },
  cob: { t: 'Cobertura', num: 1, v: it => it.cob, h: celdaCob, x: it => it.clase !== 'M' ? 'Sin fuente de ventas' : it.cob == null ? 'Sin demanda en la ventana' : Math.round(it.cob) },
  exceso: { t: 'Exceso sobre el objetivo', num: 1, v: it => it.exceso, h: it => it.clase === 'M' ? N(it.exceso) : SIN_FUENTE, x: it => it.clase === 'M' ? it.exceso : '' },
  ult: { t: 'Última salida', v: it => it.ult_venta || '', h: it => it.clase === 'F' ? SIN_FUENTE : it.clase === 'P' ? PEND : (it.ult_venta ? fechaCorta(it.ult_venta) : '<span class="sf">Ninguna observada</span>'), x: it => it.clase === 'M' ? (it.ult_venta || 'Ninguna observada') : 'Sin fuente de ventas' },
  dsv: { t: 'Días sin salida', num: 1, v: it => it.diasSinVenta, h: it => it.clase !== 'M' ? '—' : (it.diasSinVenta == null ? '<span class="sf">n/d</span>' : N(it.diasSinVenta)), x: it => it.diasSinVenta ?? '' },
  emax: { t: 'Edad máx. (d)', num: 1, v: it => it.edad_max },
  dinv: { t: 'Días de inventario', num: 1, v: it => it.diasInv, h: it => it.clase !== 'M' ? SIN_FUENTE : it.diasInv == null ? '<span class="sf">Sin venta 90 d</span>' : N(it.diasInv, nf0) },
  qcad: { t: 'Unidades con caducidad', num: 1, v: it => it.q_cad },
  qvenc: { t: 'Unidades vencidas', num: 1, v: it => it.q_vencido },
  vmin: { t: 'Días a vencer (mín.)', num: 1, v: it => it.venc_min, h: it => it.venc_min == null ? '—' : (it.venc_min < 0 ? `<b style="color:#c92a2a">vencido hace ${N(-it.venc_min)}</b>` : N(it.venc_min)) },
  movmin: { t: 'Días sin movimiento', num: 1, v: it => it.mov_min },
  emin: { t: 'Edad mín. (d)', num: 1, v: it => it.edad_min },
  eprom: { t: 'Edad promedio (d)', num: 1, v: it => it.edad_prom, h: it => N(it.edad_prom, nf0) },
  qant: { t: 'Unidades antiguas', num: 1, v: it => it.qAnt },
  r0: { t: '0–90 d', num: 1, v: it => it.r0 }, r1: { t: '91–180', num: 1, v: it => it.r1 }, r2: { t: '181–365', num: 1, v: it => it.r2 }, r3: { t: '366–730', num: 1, v: it => it.r3 }, r4: { t: '>730', num: 1, v: it => it.r4 },
  sfecha: { t: 'Sin fecha', num: 1, v: it => it.q_sin_fecha },
  valor: { t: 'Valor ERP', num: 1, v: it => it.valor, h: it => it.valor == null ? '<span class="sf">Sin ERP</span>' : N(it.valor) },
  erpq: { t: 'Cantidad ERP', num: 1, v: it => it.erp_total },
  nubic: { t: 'Ubicaciones', num: 1, v: it => it.n_ubic },
  abc: { t: 'ABC', v: it => CLASES_ABC.indexOf(it.abc) * -1, h: it => `<span class="etq abc${it.abc}">${it.abc === 'S' ? 'Sin venta' : it.abc}</span>`, x: it => NOM_ABC[it.abc] },
  l90: { t: 'Líneas 90 d', num: 1, v: it => it.l90, h: it => it.clase === 'M' ? N(it.l90) : SIN_FUENTE, x: it => it.clase === 'M' ? it.l90 : '' },
  peso: { t: 'Peso u (kg)', num: 1, v: it => it.peso_u, h: it => N(it.peso_u, nf1) },
  qpick: { t: 'Unidades en picking', num: 1, v: it => it.sl.qPick },
  qres: { t: 'Unidades en reserva', num: 1, v: it => it.sl.qRes },
  ubpick: { t: 'Ubicaciones de picking', num: 1, v: it => it.sl.ubPick },
  pdor: { t: '% picking en zona dorada', num: 1, v: it => it.sl.pctDorada, h: it => it.sl.pctDorada == null ? '—' : N(it.sl.pctDorada, nf0) + ' %' },
  cappick: { t: 'Capacidad picking (u)', num: 1, v: it => it.sl.caras.length ? it.sl.capPick : null },
  dcap: { t: 'Posición llena aguanta (d)', num: 1, v: it => it.sl.diasCap, h: it => it.sl.diasCap == null ? '—' : N(it.sl.diasCap, nf1) },
  resd: { t: 'Resurtidos / día', num: 1, v: it => it.sl.resurt, h: it => it.sl.resurt == null ? '—' : N(it.sl.resurt, nf2) },
  dcara: { t: 'Stock de picking hoy (d)', num: 1, v: it => it.sl.diasCara, h: it => it.sl.diasCara == null ? '—' : N(it.sl.diasCara, nf1) },
  multi: { t: 'Ubicaciones multiproducto', num: 1, v: it => it.sl.ubMulti },
  rec: { t: 'Recomendación de slotting', v: it => it.sl.prio, h: it => it.sl.rec ? `<b>${RECS[it.sl.rec][0]}</b>${it.sl.recs.length > 1 ? `<br><span class="nota-mini">+ ${it.sl.recs.slice(1).map(r => RECS[r.k][0]).join(' · ')}</span>` : ''}` : '<span class="sf">Sin cambio</span>', x: it => it.sl.recs.map(r => RECS[r.k][0]).join(' | ') },
  recr: { t: 'Por qué', v: it => it.sl.rec || '', h: it => it.sl.rec ? `<span class="nota-mini" style="display:block;min-width:300px">${esc(RECS[it.sl.rec][1])}</span>` : '', x: it => it.sl.rec ? RECS[it.sl.rec][1] : '' },
};

function tabla(cont, { cols, filas, orden, desc = true, nombre, limite = 150 }) {
  let ord = orden, d = desc, lim = limite;
  const pintar = () => {
    const c = COLS[ord];
    const f = [...filas].sort((a, b) => { const x = c.v(a), y = c.v(b); if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return (x < y ? -1 : x > y ? 1 : 0) * (d ? -1 : 1); });
    const vis = f.slice(0, lim);
    cont.innerHTML = `<div class="envoltura-tabla"><table class="tabla"><thead><tr>${cols.map(k => `<th data-k="${k}" class="${COLS[k].num ? 'num' : ''}">${COLS[k].t}${k === ord ? (d ? ' ▾' : ' ▴') : ''}</th>`).join('')}</tr></thead>
      <tbody>${vis.map(it => `<tr class="clic" data-i="${it.idx}">${cols.map(k => { const cc = COLS[k]; return `<td class="${cc.num ? 'num' : ''}">${cc.h ? cc.h(it) : N(cc.v(it))}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>
      <div class="pie-tabla"><span>${N(vis.length)} de ${N(f.length)} artículos mostrados${f.length > lim ? ' · <span class="enlace" data-mas="1">mostrar 300 más</span>' : ''}</span>
      <button data-exp="1">Exportar selección completa (${N(f.length)}) a CSV</button></div>`;
    cont.querySelectorAll('th').forEach(th => th.onclick = () => { const k = th.dataset.k; if (k === ord) d = !d; else { ord = k; d = true; } pintar(); });
    cont.querySelectorAll('tr.clic').forEach(tr => tr.onclick = () => abrirItem(+tr.dataset.i));
    const mas = cont.querySelector('[data-mas]'); if (mas) mas.onclick = () => { lim += 300; pintar(); };
    cont.querySelector('[data-exp]').onclick = () => exportar(f, cols, nombre);
  };
  pintar();
}

function exportar(filas, cols, nombre) {
  const q = (v) => { if (v == null) return ''; const s = String(v); return /[";\n]/.test(s) && !s.startsWith('="') ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const lineas = [cols.map(k => COLS[k].t).join(';')];
  for (const it of filas) lineas.push(cols.map(k => { const c = COLS[k]; let v = c.x ? c.x(it) : c.v(it); if (typeof v === 'number') v = String(Math.round(v * 100) / 100).replace('.', ','); return q(v); }).join(';'));
  const m = E.meta; lineas.push('', `Cortes: WMS ${m.wms.corte}; ventas ${m.ventas.corte || 'n/d'}; ERP ${m.erp ? m.erp.corte : 'n/d'} (cortes distintos: no es conciliación). Parámetros: ${JSON.stringify(E.P)}`);
  const b = new Blob(['\ufeff' + lineas.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `${nombre}_${m.wms.corte}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  E.ultimaExportacion = { nombre, filas: filas.length, columnas: cols.length };
}

function barras(filas, total, color = 'var(--acento)') {
  const mx = Math.max(1, ...filas.map(f => f.v));
  return `<div class="barras">${filas.map(f => `<div class="barra-fila"><span title="${esc(f.t)}">${esc(f.t)}</span><span class="pista"><i style="width:${(100 * f.v / mx).toFixed(1)}%;background:${f.c || color}"></i></span><span class="n">${N(f.v)}${total ? ` · ${N(100 * f.v / total, nf1)}%` : ''}</span></div>`).join('')}</div>`;
}

function lineaSvg(serie, { alto = 150, color = '#0b7285' } = {}) {
  if (!serie.length) return '<p class="vacio">Sin datos</p>';
  const W = 900, H = alto, m = { l: 46, r: 8, t: 8, b: 20 }, mx = Math.max(1, ...serie.map(s => s[1]));
  const x = i => m.l + (W - m.l - m.r) * i / Math.max(1, serie.length - 1), y = v => H - m.b - (H - m.t - m.b) * v / mx;
  const pts = serie.map((s, i) => `${x(i).toFixed(1)},${y(s[1]).toFixed(1)}`).join(' ');
  const marcas = [0, Math.floor(serie.length / 2), serie.length - 1];
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:${H}px" preserveAspectRatio="none"><line x1="${m.l}" y1="${y(0)}" x2="${W - m.r}" y2="${y(0)}" stroke="#ccd5da"/><line x1="${m.l}" y1="${y(mx)}" x2="${W - m.r}" y2="${y(mx)}" stroke="#e6ebee"/>
  <text x="${m.l - 5}" y="${y(mx) + 4}" font-size="10" text-anchor="end" fill="#5d6f79">${N(mx)}</text><text x="${m.l - 5}" y="${y(0) + 3}" font-size="10" text-anchor="end" fill="#5d6f79">0</text>
  <polyline points="${pts}" fill="none" stroke="${color}" stroke-width="1.6" vector-effect="non-scaling-stroke"/>
  ${marcas.map(i => `<text x="${x(i)}" y="${H - 5}" font-size="10" text-anchor="${i === 0 ? 'start' : i === serie.length - 1 ? 'end' : 'middle'}" fill="#5d6f79">${fechaCorta(serie[i][0])}</text>`).join('')}</svg>`;
}

// ------------------------------------------------------------------ cabecera
function cabecera() {
  const m = E.meta;
  $('#hUn').textContent = `Bodega ${m.unidad_negocio}`;
  const c = (t, corte, rez, extra = '') => `<span class="corte ${corte ? (rez > 3 ? 'rezago' : '') : 'falta'}"><b>${t}</b> ${corte ? 'corte ' + fechaCorta(corte) + ` · rezago ${rez} d` : 'sin fuente válida'}${extra}</span>`;
  // archivo cargado antes de guardar su fecha: se avisa en vez de decir que falta
  const c2 = (t, info) => !info ? '' : info.fecha ? c(t, info.fecha, info.rezago_dias) : `<span class="corte"><b>${t}</b> cargado · procese de nuevo para ver su fecha</span>`;
  const H = m.historial && m.historial.fotos ? { fecha: m.historial.hasta, rezago_dias: Math.round((Date.parse(m.hoy) - Date.parse(m.historial.hasta)) / 864e5) } : null;
  const fechas = [m.wms.corte, m.ventas.corte, m.erp && m.erp.corte, m.maestro && m.maestro.fecha, m.reabasto && m.reabasto.fecha, H && H.fecha].filter(Boolean);
  $('#hCortes').innerHTML = c('WMS', m.wms.corte, m.wms.rezago_dias) + c('Ventas', m.ventas.corte, m.ventas.rezago_dias) + c('ERP', m.erp && m.erp.corte, m.erp && m.erp.rezago_dias)
    + c2('Ubicaciones', m.maestro && m.maestro.disponible ? m.maestro : null) + c2('Reabastecimiento', m.reabasto) + c2('Historial', H)
    + (new Set(fechas).size > 1 ? `<span class="corte">Cortes distintos: no es conciliación del mismo día</span>` : '');
  const av = [];
  const pv = m.pendientes.filter(p => p.fuente === 'Ventas'); if (pv.length) av.push(`${pv.length} archivo(s) de ventas históricos solo en la nube: no afectan las ventanas de 30/90 días, pero limitan la fecha de última venta.`);
  if (!m.ventas.completa90) av.push('La ventana de 90 días de ventas NO está completa: las medias de 90 días se muestran como incompletas.');
  const a = $('#aviso'); a.hidden = !av.length; a.innerHTML = av.map(esc).join(' &nbsp;·&nbsp; ') + (av.length ? ' <span class="enlace" id="avFuentes">Ver fuentes</span>' : '');
  const lk = $('#avFuentes'); if (lk) lk.onclick = () => ir('fuentes');
}

// ------------------------------------------------------------------ vistas
function vResumen() {
  const m = E.meta, it = E.items, P = E.P;
  const suma = (f, g = () => true) => it.reduce((s, x) => s + (g(x) ? (f(x) || 0) : 0), 0);
  const cuenta = (g) => it.filter(g).length;
  const exist = suma(x => x.exist), disp = suma(x => x.q_disp);
  const val = (g) => suma(x => x.valor, g);
  const A = (k) => it.filter(x => x.alertas.includes(k));
  const kpi = (cls, t, v, s, dest) => `<div class="kpi ${cls} ${dest ? 'clic' : ''}" ${dest ? `data-dest='${JSON.stringify(dest)}'` : ''}><span class="t">${t}</span><span class="v">${v}</span><span class="s">${s}</span></div>`;
  const cw = `WMS ${fechaCorta(m.wms.corte)}`, cv = `ventas al ${fechaCorta(m.ventas.corte)}`, ce = m.erp ? `ERP ${fechaCorta(m.erp.corte)}` : 'sin ERP';
  const agot = A('AGOT'), sinv = A('SINVTA'), sobre = A('SOBRE'), ant = A('ANTIG'), restr = A('RESTR'), clasif = A('CLASIF');
  const prov = E.ventanaConfirmada ? '' : ' · provisional';
  // concentración por área
  const na = m.areas.length, porArea = Array.from({ length: na }, (_, i) => ({ t: m.areas[i], u: 0, ant: 0, nd: 0, sv: 0 }));
  const ag = E.agUbic;
  for (let u = 0; u < E.ubic.cod.length; u++) { if (!ag.u[u]) continue; const a = porArea[E.ubic.ar[u]]; a.u += ag.u[u]; a.ant += ag.ant[u]; a.sv += ag.sinVta[u]; a.nd += ag.cat[2][u] + ag.cat[3][u] + ag.cat[4][u] + ag.cat[5][u] + ag.cat[6][u]; }
  const top = (k, c) => barras(porArea.filter(a => a[k] > 0).sort((p, q) => q[k] - p[k]).slice(0, 8).map(a => ({ t: a.t, v: a[k], c })), porArea.reduce((s, a) => s + a[k], 0));
  const clases = ['M', 'F', 'P'].map(k => ({ k, n: cuenta(x => x.clase === k), u: suma(x => x.exist, x => x.clase === k), v: val(x => x.clase === k) }));
  $('#v-resumen').innerHTML = `
  <div class="kpis">
    ${kpi('', 'Existencia física total', N(exist) + ' u', `${N(it.length)} artículos · ${N(m.wms.partidas)} partidas · ${cw}`)}
    ${kpi('verde', 'Existencia disponible', N(disp) + ' u', `${N(100 * disp / exist, nf1)}% del total · ${m.config.estados_disponibles.length ? 'estados ' + m.config.estados_disponibles.join(', ') : 'no restringido'}, no recogido, área vendible · ${cw}`, { v: 'estados' })}
    ${kpi('gris', 'No disponible', N(exist - disp) + ' u', `recogido, restringido, carga, por caducar, área no vendible · ${cw}`, { v: 'estados' })}
    ${kpi('', 'Valor contable ERP', m.erp ? millones(val(() => true)) : 'Sin fuente', m.erp ? `artículos con existencia WMS; una vez por clave contable · ${ce} · moneda no identificada en la fuente` : 'No hay contable legible')}
  </div>
  <div class="kpis">
    ${kpi('rojo', 'Riesgo de agotamiento', N(agot.length), `cobertura < ${P.umbralBaja} d · todos los artículos · ${cv} · valor ERP ${millones(agot.reduce((s, x) => s + (x.valor || 0), 0))}`, { v: 'acciones', alerta: 'AGOT' })}
    ${kpi('ambar', 'Con existencia y sin venta observada', N(sinv.length), `≥ ${P.ventanaSinVenta} d sin venta${prov} · artículos con existencia · ${N(sinv.reduce((s, x) => s + x.exist, 0))} u · valor ERP ${millones(sinv.reduce((s, x) => s + (x.valor || 0), 0))}`, { v: 'acciones', alerta: 'SINVTA' })}
    ${kpi('azul', 'Exceso de inventario', N(sobre.length), `cobertura > ${P.umbralSobre} d · exceso ${N(sobre.reduce((s, x) => s + (x.exceso || 0), 0))} u sobre ${P.diasObjetivo} d objetivo · ${cv}`, { v: 'acciones', alerta: 'SOBRE' })}
    ${kpi('ambar', 'Stock antiguo', N(ant.length), `${N(ant.reduce((s, x) => s + x.qAnt, 0))} u con ≥ ${P.umbralAntig} d en inventario (por partida, no por artículo) · todos los universos · ${cw}`, { v: 'antiguedad' })}
    ${kpi('violeta', 'Restringido / no disponible', N(restr.length), `${N(restr.reduce((s, x) => s + x.noDisp - x.q_recog, 0))} u (sin contar recogido) · ${cw}`, { v: 'acciones', alerta: 'RESTR' })}
    ${kpi('rojo', 'Vencimiento', N(E.meta.calidad.caducidad.unidades_vencidas_al_corte) + ' u vencidas', `${N(E.meta.calidad.caducidad.unidades_con_fecha)} u en ${N(E.meta.calidad.caducidad.partidas_con_fecha)} partidas tienen fecha de caducidad válida · ${N(E.meta.calidad.caducidad.unidades_a_validar)} u con caducidad igual a la recepción quedan “a validar” · ${cw}`, { v: 'antiguedad', solo: 'cad' })}
    ${kpi('violeta', 'Pendiente de clasificación', N(clasif.length), `artículos sin coincidencia en el contable · ${N(clasif.reduce((s, x) => s + x.exist, 0))} u`, { v: 'acciones', alerta: 'CLASIF' })}
  </div>
  <div class="dos">
    <div class="tarjeta"><h2>Demanda bruta diaria · últimos 90 días</h2>
      <div class="nota-mini">Universo: artículos ${m.unidad_negocio} con existencia en WMS. Ventana ${fechaCorta(m.ventas.ventanas.v90[0])} – ${fechaCorta(m.ventas.ventanas.v90[1])} (corte de ventas, no la fecha de hoy; rezago ${m.ventas.rezago_dias} d). Días sin venta cuentan como cero.</div>
      ${lineaSvg(m.serie_global_90d)}</div>
    <div class="tarjeta"><h2>Universo comercial (indicador ERP)</h2>
      <table class="tabla"><thead><tr><th>Universo</th><th class="num">Artículos</th><th class="num">Existencia (u)</th><th class="num">Valor ERP</th><th>Ventas</th></tr></thead><tbody>
      ${clases.map(c => `<tr><td><span class="etq ${c.k}">${CLASES[c.k]}</span></td><td class="num">${N(c.n)}</td><td class="num">${N(c.u)}</td><td class="num">${millones(c.v)}</td><td>${c.k === 'M' ? 'Cubiertas por los archivos' : c.k === 'F' ? 'Sin fuente de ventas' : 'No evaluable'}</td></tr>`).join('')}</tbody></table>
      <div class="nota">${esc(m.clasificacion.regla)}</div></div>
  </div>
  <div class="dos">
    <div class="tarjeta"><h2>Dónde se concentra el stock antiguo (≥ ${P.umbralAntig} d)</h2>${top('ant', '#b08968')}</div>
    <div class="tarjeta"><h2>Dónde se concentra lo no disponible</h2><div class="nota-mini">Restringido, carga, por caducar, área no vendible u otros (sin recogido).</div>${top('nd', '#9c36b5')}</div>
    <div class="tarjeta"><h2>Dónde está el stock sin venta observada</h2>${top('sv', '#e67700')}</div>
    <div class="tarjeta"><h2>Existencia por área</h2>${top('u')}</div>
  </div>`;
  $('#v-resumen').querySelectorAll('.kpi.clic').forEach(k => k.onclick = () => { const d = JSON.parse(k.dataset.dest); if (d.alerta) E.filtros.acciones.alerta = d.alerta; if (d.solo) E.filtros.antig.solo = d.solo; ir(d.v); });
}

function opcionesArea() { return E.meta.areas.map((a, i) => `<option value="${i}">${esc(a)}</option>`).join(''); }

function vAcciones() {
  const F = E.filtros.acciones, v = $('#v-acciones');
  v.innerHTML = `<div class="filtros">
    <label>Alerta<select id="aAlerta"><option value="">Todas las alertas</option>${Object.entries(ALERTAS).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}<option value="NINGUNA">Sin alerta</option></select></label>
    
    <label>Área<select id="aArea"><option value="">Todas</option>${opcionesArea()}</select></label>
    <label>Buscar<input id="aTexto" type="search" placeholder="Artículo o descripción"></label>
    <label>Priorizar por<select id="aOrden"><option value="crit">Criticidad</option><option value="valor">Valor ERP</option><option value="exist">Unidades</option><option value="emax">Antigüedad</option></select></label>
  </div>
  <div class="nota-mini" style="margin-bottom:8px">Cada fila explica su razón. La criticidad es un orden de trabajo (0–100) calculado con los parámetros vigentes, no una política. “Valor ERP art.” es el valor contable del artículo completo al corte ERP ${E.meta.erp ? fechaCorta(E.meta.erp.corte) : '—'}; no se reparte por ubicación.</div>
  <div id="aTabla"></div>`;
  $('#aAlerta').value = F.alerta; $('#aArea').value = F.area; $('#aTexto').value = F.texto; $('#aOrden').value = F.orden;
  const pintar = () => {
    const t = F.texto.trim().toLowerCase();
    const filas = E.items.filter(it => (!F.alerta || (F.alerta === 'NINGUNA' ? !it.alertas.length : it.alertas.includes(F.alerta))) && (!F.clase || it.clase === F.clase) && (F.area === '' || it.areas.has(+F.area)) && (!t || it.buscable.includes(t)));
    tabla($('#aTabla'), { cols: ['sku', 'desc', 'clase', 'alertas', 'accion', 'razon', 'exist', 'disp', 'cob', 'emax', 'valor', 'crit'], filas, orden: F.orden, nombre: 'cola_acciones' });
  };
  for (const [id, k] of [['aAlerta', 'alerta'], ['aArea', 'area'], ['aOrden', 'orden']]) $('#' + id).onchange = e => { F[k] = e.target.value; pintar(); };
  $('#aTexto').oninput = e => { F.texto = e.target.value; clearTimeout(vAcciones.t); vAcciones.t = setTimeout(pintar, 200); };
  pintar();
}

function vDemanda() {
  const F = E.filtros.demanda, m = E.meta, V = m.ventas, v = $('#v-demanda'), P = E.P;
  const M = E.items.filter(x => x.clase === 'M');
  const rangos = [['Sin disponible y con demanda', x => x.media > 0 && x.q_disp === 0, '#c92a2a'], [`< ${P.umbralBaja} d`, x => x.media > 0 && x.q_disp > 0 && x.cob < P.umbralBaja, '#e8590c'], [`${P.umbralBaja}–${P.diasObjetivo} d`, x => x.media > 0 && x.cob >= P.umbralBaja && x.cob <= P.diasObjetivo, '#2b8a3e'],
    [`${P.diasObjetivo}–${P.umbralSobre} d`, x => x.media > 0 && x.cob > P.diasObjetivo && x.cob <= P.umbralSobre, '#74b816'], [`> ${P.umbralSobre} d`, x => x.media > 0 && x.cob > P.umbralSobre, '#1864ab'], ['Sin demanda en la ventana', x => x.media === 0, '#868e96']];
  v.innerHTML = `<div class="dos"><div class="tarjeta"><h2>Cobertura = disponible WMS ÷ ${P.baseMedia === '90' ? 'media diaria 90 d' : 'media diaria 30 d'}</h2>
    <div class="nota-mini">Artículos (${N(M.length)} artículos con existencia). Disponible al ${fechaCorta(m.wms.corte)}; demanda al ${fechaCorta(V.corte)} (cortes distintos).</div>
    ${barras(rangos.map(([t, f, c]) => ({ t, v: M.filter(f).length, c })), M.length)}</div>
    <div class="tarjeta"><h2>Ventanas y reglas</h2><div class="pares">
      <div><span>Demanda 30 d</span>${fechaCorta(V.ventanas.v30[0])} – ${fechaCorta(V.ventanas.v30[1])} ${V.completa30 ? '' : '<span class="etq prov">incompleta</span>'}</div>
      <div><span>30 d anteriores</span>${fechaCorta(V.ventanas.vprev30[0])} – ${fechaCorta(V.ventanas.vprev30[1])} ${V.completa_prev30 ? '' : '<span class="etq prov">incompleta</span>'}</div>
      <div><span>Demanda 90 d</span>${fechaCorta(V.ventanas.v90[0])} – ${fechaCorta(V.ventanas.v90[1])} ${V.completa90 ? '' : '<span class="etq prov">incompleta</span>'}</div>
      <div><span>Rezago de ventas</span>${V.rezago_dias} días respecto a hoy</div></div>
      <div class="nota">${esc(V.regla_demanda)} Media diaria = unidades de la ventana ÷ días calendario (30 o 90), con días sin venta en cero.</div></div></div>
  <div class="filtros"><label>Buscar<input id="dTexto" type="search" placeholder="Artículo o descripción"></label>
    <label>Mostrar<select id="dEstado"><option value="">Todos los artículos</option><option value="AGOT">Riesgo de agotamiento</option><option value="SOBRE">Exceso</option><option value="SINVTA">Sin venta observada</option></select></label></div><div id="dTabla"></div>`;
  $('#dTexto').value = F.texto; $('#dEstado').value = F.estado;
  const pintar = () => { const t = F.texto.trim().toLowerCase();
    const filas = E.items.filter(it => (F.estado === 'F' ? it.clase === 'F' : it.clase === 'M' && (!F.estado || it.alertas.includes(F.estado))) && (!t || it.buscable.includes(t)));
    tabla($('#dTabla'), { cols: ['sku', 'desc', 'exist', 'disp', 'v30', 'v90', 'm30', 'm90', 'tend', 'cob', 'dinv', 'exceso', 'ult', 'dsv', 'alertas'], filas, orden: F.estado === 'SOBRE' ? 'exceso' : 'v90', nombre: 'demanda_cobertura' }); };
  $('#dEstado').onchange = e => { F.estado = e.target.value; pintar(); };
  $('#dTexto').oninput = e => { F.texto = e.target.value; clearTimeout(vDemanda.t); vDemanda.t = setTimeout(pintar, 200); };
  pintar();
}

function vAntiguedad() {
  const F = E.filtros.antig, m = E.meta, q = m.calidad.fechas, P = E.P, it = E.items, v = $('#v-antiguedad');
  const tot = it.reduce((s, x) => s + x.exist, 0);
  const colores = ['#2b8a3e', '#94d82d', '#fab005', '#e8590c', '#c92a2a'];
  const rg = m.rangos_edad.map((t, i) => ({ t: t + ' días', v: it.reduce((s, x) => s + x['r' + i], 0), c: colores[i] }));
  rg.push({ t: 'Sin fecha válida', v: it.reduce((s, x) => s + x.q_sin_fecha, 0), c: '#adb5bd' });
  v.innerHTML = `<div class="dos"><div class="tarjeta"><h2>Antigüedad de las existencias (unidades por rango)</h2>
    <div class="nota-mini">Edad de cada partida al corte WMS ${fechaCorta(m.wms.corte)}.</div>${barras(rg, tot)}</div>
    <div class="tarjeta"><h2>Cómo se mide</h2>
      <div class="nota"><b>A. Tiempo sin venta</b> = días desde la última venta observada (pestaña Demanda). <b>B. Antigüedad de existencias</b> = edad de las partidas que siguen en inventario (esta pestaña). Son medidas distintas.</div>
      <div class="pares"><div><span>Partidas con fecha de recepción</span>${N(q.usan_recepcion)}</div><div><span>Usan FIFO como alternativa</span>${N(q.usan_fifo_alternativa)}</div>
      <div><span>Sin fecha válida</span>${N(q.sin_fecha_valida)} (${N(q.unidades_sin_fecha_valida)} u)</div><div><span>Recepción ausente</span>${N(q.recepcion_ausente)}</div>
      <div><span>Recepción futura</span>${N(q.recepcion_futura)}</div><div><span>FIFO futura (descartada)</span>${N(q.fifo_futura)}</div></div>
      <div class="nota-mini">La recepción no equivale a fabricación. Una partida antigua no convierte en antiguo a todo el artículo: “U. antiguas” suma solo las partidas con ≥ ${P.umbralAntig} d.</div></div></div>
  <div class="filtros"><label>Buscar<input id="nTexto" type="search" placeholder="Artículo o descripción"></label>
    <label>Mostrar<select id="nSolo"><option value="ant">Con unidades antiguas (≥ ${P.umbralAntig} d)</option><option value="todos">Todos los artículos</option><option value="sf">Con unidades sin fecha válida</option><option value="cad">Con fecha de caducidad (vencimiento)</option></select></label></div><div id="nTabla"></div>`;
  $('#nTexto').value = F.texto; $('#nSolo').value = F.solo;
  const pintar = () => { const t = F.texto.trim().toLowerCase();
    const filas = it.filter(x => (F.solo === 'todos' || (F.solo === 'ant' ? x.qAnt > 0 : F.solo === 'cad' ? x.q_cad > 0 : x.q_sin_fecha > 0)) && (!t || x.buscable.includes(t)));
    if (F.solo === 'cad') tabla($('#nTabla'), { cols: ['sku', 'desc', 'clase', 'exist', 'qcad', 'qvenc', 'vmin', 'emax', 'movmin', 'valor'], filas, orden: 'vmin', desc: false, nombre: 'vencimiento' });
    else tabla($('#nTabla'), { cols: ['sku', 'desc', 'clase', 'exist', 'qant', 'emax', 'emin', 'eprom', 'r0', 'r1', 'r2', 'r3', 'r4', 'sfecha', 'dsv', 'movmin', 'valor'], filas, orden: 'qant', nombre: 'antiguedad' }); };
  $('#nSolo').onchange = e => { F.solo = e.target.value; pintar(); };
  $('#nTexto').oninput = e => { F.texto = e.target.value; clearTimeout(vAntiguedad.t); vAntiguedad.t = setTimeout(pintar, 200); };
  pintar();
}

function vEstados() {
  const F = E.filtros.estados, m = E.meta, v = $('#v-estados'), it = E.items;
  const cats = [['q_disp', 'Disponible', '#2b8a3e'], ['q_recog', 'Recogido / comprometido', '#1864ab'], ['q_rest', 'Restringido', '#c92a2a'], ['q_carga', 'Carga', '#6741d9'], ['q_caduc', 'Próximo a caducar', '#e8590c'], ['q_novend', 'Disponible en área no vendible', '#8d6e63'], ['q_otro', 'Otro estado', '#868e96']];
  const tot = it.reduce((s, x) => s + x.exist, 0);
  v.innerHTML = `<div class="dos"><div class="tarjeta"><h2>Existencia por categoría de disponibilidad</h2><div class="nota-mini">Corte WMS ${fechaCorta(m.wms.corte)} · ${N(tot)} u totales. Solo “Disponible” entra en la cobertura.</div>
    ${barras(cats.map(([k, t, c]) => ({ t, v: it.reduce((s, x) => s + x[k], 0), c })), tot)}</div>
    <div class="tarjeta"><h2>Estados del WMS y cómo se interpretan</h2><table class="tabla"><thead><tr><th>Estado WMS</th><th>Categoría</th><th class="num">Partidas</th><th class="num">Unidades</th></tr></thead><tbody>
    ${m.calidad.estados.sort((a, b) => b.unidades - a.unidades).map(e => `<tr><td>${esc(e.estado)}</td><td>${esc(e.categoria)}</td><td class="num">${N(e.partidas)}</td><td class="num">${N(e.unidades)}</td></tr>`).join('')}</tbody></table>
    <div class="nota">Disponible = estado ${m.config.estados_disponibles.join(', ')}, sin marca de “inventario recogido” y fuera de áreas no vendibles (${m.config.areas_no_vendibles.join(', ')}). “En retención” acompaña casi siempre a RS. ${m.calidad.estados_no_interpretados.length ? 'Estados no interpretados: ' + esc(m.calidad.estados_no_interpretados.join(', ')) : 'No hay estados sin interpretar.'}</div></div></div>
  <div class="filtros"><label>Mostrar artículos con<select id="eCat"><option value="nodisp">Cualquier no disponible (sin recogido)</option><option value="q_rest">Restringido</option><option value="q_carga">Carga</option><option value="q_caduc">Próximo a caducar</option><option value="q_novend">Área no vendible</option><option value="q_recog">Recogido / comprometido</option><option value="todos">Todos</option></select></label>
    <label>Buscar<input id="eTexto" type="search" placeholder="Artículo o descripción"></label></div><div id="eTabla"></div>`;
  $('#eCat').value = F.cat; $('#eTexto').value = F.texto;
  const pintar = () => { const t = F.texto.trim().toLowerCase();
    const filas = it.filter(x => (F.cat === 'todos' || (F.cat === 'nodisp' ? x.noDisp - x.q_recog > 0 : x[F.cat] > 0)) && (!t || x.buscable.includes(t)));
    tabla($('#eTabla'), { cols: ['sku', 'desc', 'clase', 'exist', 'disp', 'recog', 'rest', 'carga', 'caduc', 'novend', 'nubic', 'emax', 'valor'], filas, orden: F.cat.startsWith('q_') ? F.cat.slice(2) : 'nodisp', nombre: 'inventario_estado' }); };
  COLS.nodisp.v = x => x.noDisp;
  $('#eCat').onchange = e => { F.cat = e.target.value; pintar(); };
  $('#eTexto').oninput = e => { F.texto = e.target.value; clearTimeout(vEstados.t); vEstados.t = setTimeout(pintar, 200); };
  pintar();
}


// ------------------------------------------------------------------ slotting: calidad, cobertura y tareas
const fmtU = (u) => { if (u == null) return '—'; const c = E.ubic.cod[u]; return /^\d{10}$/.test(c) ? `${c.slice(0, 2)}-${c.slice(2, 4)}-${c.slice(4, 6)}-${c.slice(6, 8)}-${c.slice(8, 10)}` : c; };
const dD = (v) => v == null ? '—' : (v < 10 ? N(v, nf1) : N(v)) + ' d';
const medH = (m) => `<span class="med m${m || 0}">${NOM_MED[m || 0]}</span>`;
const cobH = (v) => v == null ? '<span class="sf">—</span>' : `<span class="cob k${claseCob(v, E.P)}">${dD(v)}</span>`;
const enlU = (u) => u == null ? '—' : `<span class="enlace" data-ub="${esc(E.ubic.cod[u])}">${fmtU(u)}</span>`;
/** Calidad del slotting (necesita las medallas del plano). null si el plano aún no está listo. */
export function calidad() {
  const cal = E.mapa && E.mapa.st.cal; if (!cal) return null;
  if (!E.calidad || E.calidad.cal !== cal || E.calidad.slot !== E.slot) { E.calidad = calidadSlotting(E, E.slot, (u) => cal.res.get(u), E.P); E.calidad.cal = cal; E.calidad.slot = E.slot; }
  return E.calidad;
}
// destino de una tarea que, aun lleno, no aguanta la cobertura mínima (cupo solo lo que tiene hoy, o un intercambio)
const noAguanta = (t) => t.a != null && ['A_ORO', 'AMPLIAR', 'ASIGNAR', 'AMARRAR'].includes(t.tipo) && !t.capEst && t.cobDesp != null && t.cobDesp < E.P.diasCaraMin;   // capEst: sin medidas no se sabe si aguanta
function fraseTarea(t, html = true) {   // la instrucción + avisos del maestro de ubicaciones sobre las posiciones que toca
  const U = html ? enlU : fmtU, ub = E.ubic, av = [], crea = ['AMARRAR', 'ASIGNAR', 'A_ORO', 'AMPLIAR'].includes(t.tipo);
  const tieneRegla = (u, i) => !!E.reab && E.reab.u.some((x, k) => x === u && E.reab.i[k] === i);
  if (['A_ORO', 'AMPLIAR', 'LIBERAR', 'SIN_VENTA'].includes(t.tipo) && t.a != null && t.de != null && t.q > 0)   // mover lo físico sin mover la regla deja al WMS resurtiendo la posición vieja
    av.push(t.swap ? 'Intercambiar también, en el WMS, las reglas de reabastecimiento de las dos posiciones.' : tieneRegla(t.de, t.i) ? `En el WMS, pasar su regla de reabastecimiento de ${U(t.de)} a ${U(t.a)}.` : '');
  if (crea && t.a != null && ub.ro && ub.ro[t.a] === 0) av.push(`En el maestro de ubicaciones, marcar «Reabastecimiento» en ${U(t.a)} (hoy está desmarcado).`);
  for (const u of new Set([t.de, t.a].filter(x => x != null))) {
    if (ub.pe && ub.pe[u]) av.push(`${U(u)} tiene un movimiento pendiente en el WMS: verificar antes de mover.`);
    if (ub.cp && ub.cp[u]) av.push(`${U(u)} tiene un conteo pendiente: contarla antes de mover.`); }
  if (noAguanta(t)) av.push(`${html ? '<b class="sf">' : ''}Ojo: ${t.capDesp > 0 ? `llena, ${U(t.a)} aguanta ${N(t.cobDesp, nf1)} días (${N(t.capDesp)} u), menos del mínimo de ${E.P.diasCaraMin}: habrá que resurtirla más seguido o buscarle una más grande.` : `según el volumen del artículo en el ERP no cabe ni una unidad en ${U(t.a)}: verificar las medidas del artículo y de la ubicación antes de mover.`}${html ? '</b>' : ''}`);
  if(t.wips!=null) av.push('Cobertura a capacidad propuesta '+N(t.wips,nf1)+' semanas.'+(t.objetivo?' Meta '+t.objetivo.join('–')+' días.':''));
  if(t.capDudosa) av.push(`${html ? '<b class="sf">' : ''}Validar en piso cuántas unidades caben en ${U(t.a)}: ${t.capDudosa.uWms != null ? `según el dato que se use del maestro serían ${N(Math.min(t.capDudosa.uWms, t.capDudosa.uDim))} u o ${N(Math.max(t.capDudosa.uWms, t.capDudosa.uDim))} u; se calculó con ${N(Math.min(t.capDudosa.uWms, t.capDudosa.uDim))} u` : 'el maestro trae dos tamaños distintos para esa posición; se calculó con el menor'}.${html ? '</b>' : ''}`);
  if(t.verificarDatos) av.push('Propuesta pendiente de validar atributos del maestro antes de ejecutar.');
  const extra = av.filter(Boolean); return fraseBase(t, html) + (extra.length ? ' ' + extra.join(' ') : '');
}
function fraseBase(t, html = true) {
  const U = html ? enlU : fmtU, M = (m) => NOM_MED[m || 0].toLowerCase(), n = t.nota ? ' ' + t.nota : '';
  switch (t.tipo) {
    case 'RESURTIR': return `Bajar ${N(t.q)} u de la reserva ${U(t.de)} a la posición ${U(t.a)}. Hoy alcanza para ${dD(t.hoy)}; queda con ${dD(t.hoyDesp)}.${t.cobAntes != null && t.cobAntes < E.P.diasCaraMin ? ' La posición es pequeña: ni llena aguanta el mínimo.' : ''}`;
    case 'A_ORO': return t.a == null ? `Está en ${U(t.de)} (${M(t.medAntes)}).${n}` : t.swap ? `Intercambiar ${U(t.de)} (${M(t.medAntes)}) con ${U(t.a)} (oro), que hoy tiene un artículo C o sin venta.${n}` : !(t.q > 0) ? `Hoy no tiene existencia en ${U(t.de)} (${M(t.medAntes)}): no hay nada que mover. Cambiar en el WMS su regla de reabastecimiento a ${U(t.a)} (${M(t.medDesp)}, vacía)${t.surtirQ > 0 ? ` y bajar ahí ${N(t.surtirQ)} u de la reserva ${U(t.surtirDe)}` : ' y surtirla cuando haya existencia en reserva'}.${n}` : `Mover todo lo que haya en ${U(t.de)} (${M(t.medAntes)}; hoy ${N(t.q)} u) a ${U(t.a)} (${M(t.medDesp)}, vacía).${n}`;
    case 'AMPLIAR': return t.a == null ? `Posición ${U(t.de)}: caben ${N(t.capAntes)} u y se venden ${N(t.media, nf1)} al día.${n}` : `Mover de ${U(t.de)} a ${U(t.a)} (${M(t.medDesp)}, vacía): la capacidad pasa de ${N(t.capAntes)} a ${N(t.capDesp)} u.${n}`;
    case 'AMARRAR': return `Ya está en ${U(t.a)} (${M(t.medDesp)}) con ${N(t.q)} u y esa posición no tiene slotting: crear ahí su regla de reabastecimiento${t.capDesp ? ` (máximo ${N(t.capDesp)} u)` : ''}, sin mover nada.${n}`;
    case 'ASIGNAR': return t.a == null ? `Solo está en la reserva ${U(t.de)}.${n}` : `Bajar ${N(t.q)} u de la reserva ${U(t.de)} a ${U(t.a)} (${M(t.medDesp)}, vacía).${n}`;
    case 'SIN_RESPALDO': return `Quedan ${N(t.q)} u en picking (${U(t.de)}), para ${dD(t.hoy)}, y no hay stock en reserva.`;
    case 'SIN_VENTA': return t.a == null ? `${N(t.q)} u en ${U(t.de)} (${M(t.medAntes)}).${n}` : `Mover ${N(t.q)} u de ${U(t.de)} (${M(t.medAntes)}) a ${U(t.a)} (bronce, vacía).${n}`;
    default: return t.a == null ? `${N(t.q)} u en ${U(t.de)} (oro).${n}` : `Mover ${N(t.q)} u de ${U(t.de)} (oro) a ${U(t.a)} (bronce, vacía).${n}`;
  }
}
const enlazarUbic = (raiz) => raiz.querySelectorAll('[data-ub]').forEach(a => a.onclick = (e) => { e.stopPropagation(); $('#cajon').hidden = true; ir('mapa'); E.mapa.irAUbic(a.dataset.ub); });

// Regla para artículos nuevos y sin venta: se pregunta antes de proponer tareas (una vez por bodega; se puede cambiar)
const clavePolitica = () => 'cedi.politicaOk.' + (E.meta.unidad_negocio || '');
function tarjetaPolitica(S) {
  const P = E.P, ok = localStorage.getItem(clavePolitica()), sv = S.art.filter(a => a.abc === 'S' && !a.nuevo && a.caras.length).length;
  const radios = (k) => Object.entries(POLITICA[k]).map(([v, t]) => `<label style="display:block"><input type="radio" name="pol_${k}" value="${v}" ${P[k] === v ? 'checked' : ''}> ${esc(t)}</label>`).join('');
  const form = `<div class="dos"><div><h3>1. ¿Cuándo un artículo es nuevo?</h3><label>Creado (fecha de alta) o recibido por primera vez hace
      <input type="number" id="pol_nuevoDias" min="0" step="1" value="${P.nuevoDias}" style="width:70px"> días o menos</label>
      <div class="nota-mini">Sin fecha de alta en el archivo de artículos: nuevo = nunca se ha vendido y su partida más antigua llegó en esos días. Hoy: <b>${N(S.kpi.nuevos)}</b> artículos nuevos.</div>
      <h3>2. ¿Dónde se ubica un artículo nuevo mientras no tiene historia de ventas?</h3>${radios('nuevoComo')}
      <div class="nota-mini">Es un piso: si el artículo ya vende lo suficiente para una clase mejor, se queda con esa.</div></div>
    <div><h3>3. ¿Qué se hace con los artículos sin venta en 90 días?</h3>${radios('sinVenta')}
      <div class="nota-mini">Hoy hay <b>${N(sv)}</b> artículos sin venta (no nuevos) con posición de picking. Los nuevos nunca se tratan como sin venta.</div>
      <h3>4. Artículos C que se venden y solo están en reserva</h3>${radios('cPicking')}
      <div class="nota-mini">Hoy son <b>${N(S.art.filter(a => a.abc === 'C' && !a.nuevo && a.qPick === 0 && a.qRes > 0).length)}</b>: cada pedido de uno de ellos obliga a bajar de reserva.</div></div></div>
    <div class="fila botones"><button type="button" id="polGuardar">Guardar regla y recalcular tareas</button></div>`;
  return ok ? `<details class="tarjeta"><summary><b>Regla para artículos nuevos y sin venta:</b> nuevo hasta ${N(P.nuevoDias)} días · ${esc(POLITICA.nuevoComo[P.nuevoComo])} · sin venta: ${esc(POLITICA.sinVenta[P.sinVenta].toLowerCase())} · C solo en reserva: ${P.cPicking === 'espacio' ? 'a picking si hay espacio' : 'bajada preventiva'} <span class="enlace">Cambiar</span></summary>${form}</details>`
    : `<div class="tarjeta" style="border:2px solid #f59f00"><h2>Antes de usar las tareas: ¿qué hacemos con los artículos nuevos y sin venta?</h2>
      <p class="nota-mini">El slotting ordena por frecuencia de venta, así que un artículo recién creado o sin ventas no tiene con qué ubicarse. Responda estas cuatro preguntas; mientras tanto las tareas usan la respuesta marcada.</p>${form}</div>`;
}
function tarjetaCapacidad(C) {
  const t = C.tot, sig = (v) => `<b style="color:${v < 0 ? '#c92a2a' : '#2b8a3e'}">${v < 0 ? 'faltan ' + N(-v) : 'sobran ' + N(v)}</b>`;
  return `<div class="tarjeta"><h2>Capacidad de picking: instalada frente a la requerida</h2>
    <div class="kpis">
      <div class="kpi azul"><span class="t">Posiciones de picking instaladas</span><span class="v">${N(t.inst)}</span><span class="s">oro ${N(t.oro)} · plata ${N(t.plata)} · bronce ${N(t.bronce)}${t.sinCal ? ' · sin calificar ' + N(t.sinCal) : ''}${t.inactivas ? ` · <b>${N(t.inactivas)} inactivas en el WMS no cuentan</b>${t.inactivasStock ? ` (${N(t.inactivasStock)} de ellas aún tienen stock y sí cuentan)` : ''}` : ''}</span></div>
      <div class="kpi violeta"><span class="t">Requeridas por el slotting</span><span class="v">${N(t.req)}</span><span class="s">A ${N(t.reqA)} · B ${N(t.reqB)} · C y nuevos ${N(t.reqC)}</span></div>
      <div class="kpi ${C.balance < 0 ? 'rojo' : 'verde'}"><span class="t">Balance</span><span class="v">${C.balance < 0 ? '−' : '+'}${N(Math.abs(C.balance))}</span><span class="s">${N(t.vacias)} sin stock hoy + ${N(C.liberables)} ocupadas solo por sin venta${C.liberables ? ' (liberables)' : ''} − ${N(Math.max(0, t.req - t.ocupVenta))} que faltan por ocupar</span></div>
      <div class="kpi ambar"><span class="t">Por medalla: hay frente a lo que se necesita</span><span class="v">${sig(C.oroBal)} oro</span><span class="s">oro ${N(t.oro)} para ${N(t.reqA)} posiciones de A: ${sig(t.oro - t.reqA)} · plata ${N(t.plata)} para B ${N(t.reqB)}: ${sig(t.plata - t.reqB)} · bronce ${N(t.bronce)} para C y nuevos ${N(t.reqC)}: ${sig(t.bronce - t.reqC)} · oro + plata para A + B: ${sig(C.plataBal)}</span></div></div>
    <details><summary>Por área</summary><table class="tabla compacta"><thead><tr><th>Área</th><th class="num">Instaladas</th><th class="num">Oro</th><th class="num">Plata</th><th class="num">Bronce</th><th class="num">Con venta</th><th class="num">Solo sin venta</th><th class="num">Sin stock</th><th class="num">Requeridas</th><th class="num">A</th><th class="num">B</th><th class="num">C y nuevos</th></tr></thead><tbody>
      ${C.porArea.map(x => `<tr><td>${esc(x.area)}</td><td class="num">${N(x.inst)}</td><td class="num">${N(x.oro)}</td><td class="num">${N(x.plata)}</td><td class="num">${N(x.bronce)}</td><td class="num">${N(x.ocupVenta)}</td><td class="num">${N(x.ocupSinVenta)}</td><td class="num">${N(x.vacias)}</td><td class="num"><b>${N(x.req)}</b></td><td class="num">${N(x.reqA)}</td><td class="num">${N(x.reqB)}</td><td class="num">${N(x.reqC)}</td></tr>`).join('')}</tbody></table></details>
    <div class="nota-mini">Instaladas: posiciones de las zonas de picking (picking, picking a todo nivel y Modula) dibujadas en el gemelo, sin las bloqueadas. Requeridas: 1 por artículo que debe estar en picking según la regla (A, B, C con venta y nuevos), o más si con su cara de hoy no aguanta ${E.P.diasCaraMin} días de venta (máximo ${E.P.maxUbicPicking}). A pide oro, B plata o mejor, C bronce. Es un conteo de posiciones, no de volumen: una posición grande cuenta igual que una pequeña.</div></div>`;
}
// ---- Necesidad de ubicaciones por tamaño y medalla, con la política de días por clase
const tamL = (r) => r.val == null ? '—' : r.val >= 1e6 ? N(r.val / 1e6, nf2) + ' m³' : N(r.val / 1000, nf0) + ' L';
// en unidades: el máximo del WMS o, donde no lo hay, las que caben de un artículo típico del portafolio; los litros quedan de respaldo
const tamH = (r) => r.val == null ? '—' : r.wms ? N(r.val) + ' u (WMS)' : r.uTip != null ? `≈ ${N(r.uTip)} u <span class="nota-mini">(${tamL(r)})</span>` : tamL(r);
function tarjetaNecesidad(R) {
  const P = E.P, t = R.tot, sum = (v) => v[1] + v[2] + v[3], hp = Math.round(R.holgura * 100);
  const sig = (f) => f ? `<b style="color:#c92a2a">faltan ${N(f)}</b>` : '<b style="color:#2b8a3e">alcanza</b>';
  const inp = (id, tx, paso) => `<label>${tx}<input type="number" id="nu_${id}" value="${P[id] || 0}" step="${paso}" min="0" style="width:84px"></label>`;
  const filaA = (x, tot) => `<tr${tot ? ' class="total"' : ''}><td>${tot ? '<b>Total</b>' : esc(x.area)}</td>${[1, 2, 3].map(m => `<td class="num">${N(x.reqH[m])}</td><td class="num">${N(x.inst[m])}</td><td class="num">${x.faltan[m] ? `<b style="color:#c92a2a">${N(x.faltan[m])}</b>` : '0'}</td>`).join('')}
    <td class="num">${N(x.resReq)}${x.resSinDato ? `<br><span class="nota-mini">+${N(x.resSinDato)} sin volumen</span>` : ''}</td><td class="num">${N(x.resInst)}</td><td class="num">${x.resReq > x.resInst ? `<b style="color:#c92a2a">${N(x.resReq - x.resInst)}</b>` : '0'}</td>
    <td class="num">${N(x.sinDato)}</td><td class="num">${N(x.noAlcanza)}</td></tr>`;
  return `<div class="tarjeta" id="nuTarjeta"><h2>Necesidad de ubicaciones: tamaño y medalla que pide el portafolio</h2>
    <div class="nota-mini">Por cada artículo que debe estar en picking (A, B, C con venta y nuevos, según la regla de arriba): la medalla que le toca (A oro, B plata, C bronce),
      su cara = venta diaria × días de picking (la cobertura mínima, ${P.diasCaraMin} d, o la meta de su grupo), en unidades, y el tamaño más pequeño de su área donde cabe con ${P.aprovecha} % del volumen aprovechable.
      Si ninguno alcanza, varias caras del más grande (hasta ${P.maxUbicPicking}). La reserva guarda el resto de los días de la política. Las necesidades se piden con ${hp} % de ocupación.</div>
    <div class="filtros" style="margin-top:6px">${inp('polA', 'Días de inventario · A', 1)}${inp('polB', 'Días · B', 1)}${inp('polC', 'Días · C', 1)}${inp('holgura', 'Ocupación objetivo (%)', 5)}<button id="nuAplicar">Recalcular</button>
      <span class="nota-mini" style="align-self:center">0 = los ${N(P.diasObjetivo)} días objetivo de Parámetros</span></div>
    <div class="kpis">
      <div class="kpi violeta"><span class="t">Posiciones de picking que pide el portafolio</span><span class="v">${N(sum(t.reqH))}</span><span class="s">oro ${N(t.reqH[1])} · plata ${N(t.reqH[2])} · bronce ${N(t.reqH[3])} · ${N(sum(t.req))} sin la holgura${t.inst[0] ? ` · <b>${N(t.inst[0])} instaladas sin calificar</b> no se cuentan (fuera del plano del gemelo o sin muelles ni destello definidos)` : ''}</span></div>
      <div class="kpi ${t.faltan[1] ? 'rojo' : 'verde'}"><span class="t">Oro</span><span class="v">${sig(t.faltan[1])}</span><span class="s">${N(t.inst[1])} instaladas para ${N(t.reqH[1])} que piden los A</span></div>
      <div class="kpi ${t.faltan[2] ? 'rojo' : 'verde'}"><span class="t">Plata</span><span class="v">${sig(t.faltan[2])}</span><span class="s">${N(t.inst[2])} instaladas para ${N(t.reqH[2])} de los B · puede tomar el oro que sobre</span></div>
      <div class="kpi ${t.faltan[3] ? 'rojo' : 'verde'}"><span class="t">Bronce</span><span class="v">${sig(t.faltan[3])}</span><span class="s">${N(t.inst[3])} instaladas para ${N(t.reqH[3])} de los C · ${N(R.sobran)} posiciones de picking sobran en total</span></div>
      <div class="kpi ${t.resReq > t.resInst ? 'rojo' : 'azul'}"><span class="t">Reserva</span><span class="v">${N(t.resReq)}</span><span class="s">posiciones para el resto de la política · instaladas ${N(t.resInst)}${R.resTipica ? ` · típica de ${tamH({ val: R.resTipica, uTip: R.resTipicaU })}` : ''}</span></div>
      <div class="kpi"><span class="t">Sin dato para dimensionar</span><span class="v">${N(t.sinDato)}</span><span class="s">${N(t.sinVol)} sin volumen en el maestro de artículos · ${N(t.sinUbic)} sin ubicación compatible con medidas · ${N(t.noAlcanza)} no caben ni con ${P.maxUbicPicking} caras · ${N(t.pesados)} pesados (van abajo)</span></div></div>
    <h3>Por área</h3>
    <div class="envoltura-tabla"><table class="tabla compacta"><thead><tr><th rowspan="2">Área</th><th colspan="3" class="thg">Oro</th><th colspan="3" class="thg">Plata</th><th colspan="3" class="thg">Bronce</th><th colspan="3" class="thg">Reserva</th><th rowspan="2" class="num">Sin dato</th><th rowspan="2" class="num">No caben</th></tr>
      <tr>${'<th class="num">Pide</th><th class="num">Hay</th><th class="num">Faltan</th>'.repeat(4)}</tr></thead>
      <tbody>${R.porArea.map(x => filaA(x)).join('')}${filaA(t, true)}</tbody></table></div>
    <h3>Por tipo y tamaño de ubicación</h3>
    <div class="envoltura-tabla" style="max-height:380px"><table class="tabla compacta"><thead><tr><th>Área</th><th>Tipo</th><th class="num">Le caben (unidades)</th><th>Medalla</th><th class="num">Artículos</th><th class="num">Pide</th><th class="num">Hay</th><th class="num">Vacías hoy</th><th class="num">Faltan</th><th class="num">Sobran</th></tr></thead><tbody>
      ${R.filas.map(r => `<tr><td>${esc(r.area)}</td><td>${esc(r.tipo)}</td><td class="num">${tamH(r)}${r.dud ? ` <span class="sf" title="En ${N(r.dud)} de estas posiciones la capacidad volumétrica del WMS y las medidas no coinciden: se usó la menor. Validar en piso y corregir el maestro.">⚠</span>` : ''}</td><td>${medH(r.med)}</td><td class="num">${N(r.arts)}</td><td class="num">${N(r.reqH)}</td><td class="num">${N(r.inst)}</td><td class="num">${N(r.libres)}</td>
        <td class="num">${r.faltan ? `<b style="color:#c92a2a">${N(r.faltan)}</b>` : '0'}</td><td class="num">${N(Math.max(0, r.inst - r.usadas))}</td></tr>`).join('') || '<tr><td colspan="10" class="vacio">Sin ubicaciones de picking con medidas</td></tr>'}</tbody></table></div>
    <div class="fila botones"><button id="nuCsv">Exportar la tabla (${N(R.filas.length)})</button><button id="nuCsvArt">Exportar por artículo (${N(R.arts.length)})</button></div>
    <div class="nota-mini"><b>Cómo leerlo:</b> “Le caben” son unidades: el máximo que trae el WMS para esa posición o, donde el WMS no lo trae (≈), las que caben de un artículo típico del portafolio según el tamaño de la posición; para cada artículo el cálculo usa su propio tamaño. “Pide” es lo que necesita el portafolio con la política; “Hay” son las posiciones instaladas de ese tamaño y medalla, ocupadas o no (es un balance de diseño, no una lista de traslados).
      Un faltante se calcula después de sustituir: una necesidad se cubre con una posición del mismo tipo, de su tamaño o más grande y de su medalla o mejor, usando primero la más parecida para no gastar oro; “Faltan” es lo que no se cubre ni así y “Sobran” lo que queda sin usar.
      Supone que salen de picking los artículos sin venta (si la regla es “dejarlos donde están”, el espacio real es menor). La compatibilidad de tipo se revisa con una ubicación de cada tamaño. Reserva: unidades del resto de los días × volumen unitario, en posiciones del tamaño típico de reserva de su área.
      El área de cada artículo es la de su cara de picking; si no tiene, la de su reserva, la de cualquier ubicación del plano donde tenga stock o la del slotting del WMS. “Sin ubicación hoy”: no tiene ninguna; se dimensiona con los tamaños de todas las áreas.
      La cara se mide en unidades sueltas (en picking se abre la caja); la tabla de capacidad de arriba cuenta 1 posición por artículo sin mirar el tamaño, por eso las dos cifras no tienen que coincidir.</div></div>`;
}
function enlazarNecesidad(R) {
  const b = $('#nuAplicar'); if (!b) return;
  b.onclick = () => { for (const id of ['polA', 'polB', 'polC', 'holgura']) { const x = +$('#nu_' + id).value; if (x >= 0) E.P[id] = x; }
    localStorage.setItem('cedi.params', JSON.stringify(E.P)); E.filtros.masAn = true; vSlotting(); setTimeout(() => $('#nuTarjeta')?.scrollIntoView({ block: 'start' }), 50); };
  const q = (x) => x == null ? '' : typeof x === 'number' ? String(Math.round(x * 100) / 100).replace('.', ',') : /[";\n]/.test(x) ? '"' + String(x).replace(/"/g, '""') + '"' : x;
  const bajar = (l, nom) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + l.join('\r\n')], { type: 'text/csv;charset=utf-8' })); a.download = `${nom}_${E.meta.wms.corte}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
  $('#nuCsv').onclick = () => bajar([['Área', 'Tipo', 'Le caben (unidades)', 'Tamaño', 'Capacidad del WMS', 'Medalla', 'Artículos', 'Pide sin holgura', 'Pide', 'Hay', 'Vacías hoy', 'Faltan', 'Sobran'].join(';'),
    ...R.filas.map(r => [r.area, r.tipo, r.uTip ?? '', r.wms ? r.val + ' u' : Math.round(r.val / 1000) + ' L', r.wms ? 'Sí' : 'No', NOM_MED[r.med], r.arts, r.req, r.reqH, r.inst, r.libres, r.faltan, Math.max(0, r.inst - r.usadas)].map(q).join(';'))], 'necesidad_ubicaciones');
  $('#nuCsvArt').onclick = () => bajar([['Artículo', 'Descripción', 'Área', 'Clase', 'Nuevo', 'Medalla que le toca', 'Venta diaria', 'Días de picking', 'Días de la política', 'Unidades por caja', 'Volumen caja cm3', 'Unidades de la cara', 'Ubicación de referencia', 'Tipo', 'Tamaño', 'Le caben (u)', 'Caras', 'Alcanza', 'Unidades en reserva', 'Posiciones de reserva', 'Pesado'].join(';'),
    ...R.arts.map(x => { const it = E.items[x.i]; return [it.sku, it.desc, x.area, x.abc, x.nuevo ? 'Sí' : 'No', NOM_MED[x.med], x.media, x.dPick, x.pol, x.uc, x.vCaja, x.uPick, x.ref != null ? E.ubic.cod[x.ref] : '', x.tipo, x.val == null ? '' : x.wms ? x.val + ' u' : Math.round(x.val / 1000) + ' L', x.cap, x.n, x.alcanza ? 'Sí' : 'No', x.uRes, x.nRes, x.pesado ? 'Sí' : 'No'].map(q).join(';'); })], 'necesidad_por_articulo');
}
function tarjetaBajada(B) {
  const P = E.P, L = B.lista, cupo = P.capResurt > 0;
  return `<div class="tarjeta"><h2>Bajada preventiva de reserva (sin datos de ola)</h2>
    <div class="nota-mini">Artículos que se venden y dependen de la reserva: no tienen posición de picking (y el slotting no les encontró espacio) o su picking alcanza para menos de un día. Se ordenan por la probabilidad de que caigan en un pedido hoy, según su venta promedio de 90 días. Bajarlos al inicio del turno evita parar la recogida para llamar al montacarguista.</div>
    <div class="kpis"><div class="kpi rojo"><span class="t">Artículos que dependen de la reserva</span><span class="v">${N(L.length)}</span><span class="s">${N(B.probables)} con más de 50 % de probabilidad de pedirse hoy</span></div>
      <div class="kpi ambar"><span class="t">Líneas al día que caerían en reserva</span><span class="v">${N(B.lineasDia, nf1)}</span><span class="s">en promedio, si no se baja nada antes</span></div>
      <div class="kpi azul"><span class="t">Cupo de bajadas al día</span><span class="v">${cupo ? N(P.capResurt) : 'Sin definir'}</span><span class="s">${cupo ? `${N(Math.min(L.length, P.capResurt))} entran en el cupo` : 'Escríbalo en “Resurtidos que alcanzo a hacer al día”'}</span></div></div>
    <div class="envoltura-tabla" style="max-height:360px"><table class="tabla compacta"><thead><tr><th>#</th><th>Artículo</th><th>Clase</th><th>Motivo</th><th class="num">Probabilidad de agotarse hoy</th><th class="num">Líneas / día</th><th>Bajar de</th><th class="num">Cantidad</th></tr></thead><tbody>
      ${L.slice(0, 300).map(x => { const it = E.items[x.i]; return `<tr class="clic" data-bp="${x.i}" style="${x.enCupo ? '' : 'opacity:.55'}"><td class="num">${x.n}</td><td><b>${esc(it.sku)}</b><br><span class="nota-mini">${esc((it.desc || '').slice(0, 40))}</span></td><td>${esc(x.abc)}</td><td>${esc(x.motivo)}</td>
        <td class="num">${N(100 * x.prob, nf0)} %</td><td class="num">${N(x.lineasDia, nf1)}</td><td>${enlU(x.de)}</td><td class="num">${N(x.q)}</td></tr>`; }).join('')}</tbody></table></div>
    <div class="fila botones"><button id="bpCsv">Exportar la lista (${N(L.length)})</button></div>
    <div class="nota-mini">Probabilidad = 1 − e^(−líneas al día): con 1 línea al día en promedio, 63 %. Cantidad = venta diaria × ${P.diasCaraMin} días (los días mínimos de cara), sin pasar de lo que hay en la reserva. ${cupo ? 'Las filas tenues quedan fuera del cupo del día.' : ''} Cuando haya datos de las olas, esta lista se puede cruzar con los pedidos reales del día.</div></div>`;
}
function enlazarBajada(B) {
  document.querySelectorAll('[data-bp]').forEach(tr => tr.onclick = (e) => { if (e.target.closest('[data-ub]')) return; abrirItem(+tr.dataset.bp); });
  enlazarUbic($('#v-slotting'));
  const b = $('#bpCsv'); if (!b) return;
  b.onclick = () => {
    const q = (x) => x == null ? '' : typeof x === 'number' ? String(Math.round(x * 100) / 100).replace('.', ',') : /[";\n]/.test(x) ? '"' + String(x).replace(/"/g, '""') + '"' : x;
    const l = [['#', 'Artículo', 'Descripción', 'Clase', 'Motivo', 'Probabilidad hoy %', 'Líneas al día', 'Bajar de', 'Cantidad', 'Dentro del cupo'].join(';'),
      ...B.lista.map(x => { const it = E.items[x.i]; return [x.n, it.sku, it.desc, x.abc, x.motivo, 100 * x.prob, x.lineasDia, E.ubic.cod[x.de], x.q, x.enCupo ? 'sí' : 'no'].map(q).join(';'); })];
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + l.join('\r\n')], { type: 'text/csv;charset=utf-8' })); a.download = `bajada_preventiva_${E.meta.wms.corte}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
}
function enlazarPolitica() {
  const b = $('#polGuardar'); if (!b) return;
  b.onclick = () => {
    const d = +$('#pol_nuevoDias').value; if (d >= 0) E.P.nuevoDias = d;
    for (const k of ['nuevoComo', 'sinVenta', 'cPicking']) { const r = document.querySelector(`input[name="pol_${k}"]:checked`); if (r) E.P[k] = r.value; }
    localStorage.setItem('cedi.params', JSON.stringify(E.P)); localStorage.setItem(clavePolitica(), '1');
    recalcular(); E.mapa.refrescarColores(); vSlotting();
  };
}

// Slotting por flujo de demanda (prefijo del pedido): los artículos con la demanda de ese flujo y solo las ubicaciones de sus áreas
function vistaFlujo(n) {
  const F = E.paqFlujos, pi = F.porItem[n], ar = F.areas[n] || {}, dentro = (a) => ar.solo ? ar.solo.includes(a) : !(ar.excepto || []).includes(a);
  const items = E.items.map((it, i) => ({ ...it, v84:pi.v84?.[i],l84:pi.l84?.[i], v30: pi.v30[i], v90: pi.v90[i], vprev30: pi.vprev30[i], l30: pi.l30[i], l90: pi.l90[i], cv90: pi.cv90[i] }));
  const zonas = [...E.meta.zonas]; let io = zonas.indexOf('Otra / sin zona'); if (io < 0) { io = zonas.length; zonas.push('Otra / sin zona'); }
  const fuera = E.ubic.zo.map((z, u) => !dentro(areaDeCod(E.ubic.cod[u])) && ZONAS_PICKING.includes(E.meta.zonas[z]));   // el picking fuera de sus áreas no cuenta; la reserva es de todos
  const zo = E.ubic.zo.map((z, u) => fuera[u] ? io : z);
  return { ...E, items, ubic: { ...E.ubic, zo, fuera }, meta: { ...E.meta, zonas } };
}
// Mapa 3D por demanda de su área: cada ubicación usa el slotting del flujo dueño de su área (o el total, según el selector "Demanda" del mapa)
E.slotDe = (u) => {
  const F = E.paqFlujos; if (!F || !E.slot || localStorage.getItem('cedi.mapaDemanda') === 'total') return null;
  let c = E.cacheMapa;
  if (!c || c.slot !== E.slot) {
    const S = {}, dueno = new Map(); for (const n of F.nombres) S[n] = (E.cacheFlujo[n] && E.cacheFlujo[n].slot === E.slot && E.cacheFlujo[n].S) || calcularSlotting(vistaFlujo(n), E.P);
    const deArea = (a) => { let n = dueno.get(a); if (n === undefined) dueno.set(a, n = F.nombres.find(x => x !== (F.general || 'General') && ((F.areas[x] || {}).solo || []).includes(a)) || F.general || 'General'); return n; };
    c = E.cacheMapa = { slot: E.slot, fn: (u) => S[deArea(areaDeCod(E.ubic.cod[u]))] || null };
  }
  return c.fn(u);
};
function slottingDelFlujo() { return datosFlujo(E.paqFlujos ? (E.flujoSlot && E.paqFlujos.porItem[E.flujoSlot] ? E.flujoSlot : (E.paqFlujos.general || 'General')) : null); }
function datosFlujo(n) {
  const cal = E.mapa.st.cal;
  if (!n) return { EF: E, S: E.slot, Q: calidad(), n: null };
  const c = E.cacheFlujo[n];
  if (c && c.slot === E.slot && c.cal === cal) return c;
  const EF = vistaFlujo(n), S = calcularSlotting(EF, E.P), Q = calidadSlotting(EF, S, (u) => cal.res.get(u), E.P);
  return E.cacheFlujo[n] = { EF, S, Q, n, slot: E.slot, cal };
}
function selectorFlujo(n) {
  if (!n) return '';
  const F = E.paqFlujos, desc = (x) => { const a = F.areas[x] || {}; return a.solo ? 'áreas ' + a.solo.join(', ') : 'todas las áreas' + ((a.excepto || []).length ? ' menos ' + a.excepto.join(', ') : ''); };
  return `<div class="tarjeta"><div class="filtros"><label>Slotting de<select id="sqFlujo">${F.nombres.map(x => `<option value="${esc(x)}" ${x === n ? 'selected' : ''}>${esc(x)} · ${esc(desc(x))}</option>`).join('')}</select></label>
    <span class="nota-mini">Cada flujo usa solo la demanda de sus pedidos (${F.nombres.filter(x => x !== (F.general || 'General')).map(x => `${esc(x)}: ${esc((F.prefijos[x] || []).join(', '))}`).join(' · ')}; ${esc(F.general || 'General')}: los demás) y solo reubica dentro de sus áreas. En el Gemelo 3D, cada ubicación usa la demanda del flujo de su área (se puede cambiar a la demanda total con el selector "Demanda" del mapa); las fichas de artículo usan la demanda total.</span></div></div>`;
}
function tarjetaTamano(T) {
  const k = T.cuenta, cm3 = (v) => v == null ? '—' : v >= 1e6 ? N(v / 1e6, nf2) + ' m³' : N(v / 1000, nf0) + ' L';
  const NOMV = { pequena: ['Pequeña', '#c92a2a'], adecuada: ['Adecuada', '#2b8a3e'], grande: ['Grande para lo que vende', '#1c7ed6'] };
  return `<div class="tarjeta"><h2>Tamaño de ubicación sugerido (capacidad en unidades y cajas)</h2>
    <div class="nota-mini">Para cada artículo con venta y posición de picking: su caja = unidades por caja × volumen unitario. Necesita cajas para ${E.P.diasCaraMin} a ${E.P.diasCaraMax} días de venta. La ubicación sugerida es la de menor capacidad (de las que hay en picking) donde caben las cajas de ${E.P.diasCaraMin} días, con ${E.P.aprovecha} % del volumen aprovechable. Capacidad de la ubicación: la volumétrica del WMS; si no viene, alto × largo × ancho.</div>
    <div class="kpis"><div class="kpi rojo"><span class="t">Ubicación pequeña</span><span class="v">${N(k.pequena)}</span><span class="s">no caben las cajas de ${E.P.diasCaraMin} días</span></div>
      <div class="kpi verde"><span class="t">Adecuada</span><span class="v">${N(k.adecuada)}</span><span class="s">artículos</span></div>
      <div class="kpi azul"><span class="t">Grande para lo que vende</span><span class="v">${N(k.grande)}</span><span class="s">cabe en una más pequeña y le sobra más del doble</span></div>
      <div class="kpi"><span class="t">Sin dato</span><span class="v">${N(k.sinDato)}</span><span class="s">sin volumen del artículo o de la ubicación</span></div></div>
    <details><summary>Tamaños de ubicación de picking que hay (${N(T.tamanos.length)})</summary><table class="tabla compacta"><thead><tr><th class="num">Capacidad</th><th class="num">Posiciones</th><th class="num">Vacías</th></tr></thead><tbody>
      ${T.tamanos.map(t => `<tr><td class="num">${cm3(t.vol)}</td><td class="num">${N(t.total)}</td><td class="num">${N(t.libres)}</td></tr>`).join('')}</tbody></table></details>
    <div class="envoltura-tabla" style="max-height:380px"><table class="tabla compacta"><thead><tr><th>Artículo</th><th>Clase</th><th class="num">Venta/día</th><th class="num">Und/caja</th><th class="num">Caja</th><th>Ubicación hoy</th><th class="num">Capacidad hoy (unidades)</th><th class="num">Cajas hoy</th><th class="num">Necesita (unidades / cajas)</th><th class="num">Tamaño sugerido</th><th class="num">Le caben (unidades / cajas)</th><th class="num">Vacías de ese tamaño</th><th>Veredicto</th></tr></thead><tbody>
      ${T.filas.slice(0, 300).map(x => { const it = E.items[x.i]; return `<tr class="clic" data-tm="${x.i}"><td><b>${esc(it.sku)}</b><br><span class="nota-mini">${esc((it.desc || '').slice(0, 36))}</span></td><td>${esc(x.abc)}</td><td class="num">${N(x.media, nf1)}</td><td class="num">${N(x.uCaja)}</td><td class="num">${cm3(x.vCaja)}</td>
        <td>${enlU(x.u)}</td><td class="num"><b>${N(x.uHoy)} u</b><br><span class="nota-mini">${x.wms ? 'capacidad del WMS' : cm3(x.volHoy)}</span></td><td class="num">${N(x.cajasHoy)}</td><td class="num">${N(x.uMin)}–${N(x.uMax)} u<br><span class="nota-mini">${N(x.cajasMin)}–${N(x.cajasMax)} cajas</span></td><td class="num">${cm3(x.volSug)}</td><td class="num">${x.uSug == null ? '—' : `${N(x.uSug)} u<br><span class="nota-mini">${N(x.cajasSug)} cajas</span>`}</td><td class="num">${N(x.libresSug)}</td>
        <td><b style="color:${NOMV[x.veredicto][1]}">${NOMV[x.veredicto][0]}</b></td></tr>`; }).join('')}</tbody></table></div>
    <div class="fila botones"><button id="tmCsv">Exportar (${N(T.filas.length)})</button></div></div>`;
}
function enlazarTamano(T) {
  document.querySelectorAll('[data-tm]').forEach(tr => tr.onclick = (e) => { if (e.target.closest('[data-ub]')) return; abrirItem(+tr.dataset.tm); });
  const b = $('#tmCsv'); if (!b) return;
  b.onclick = () => { const q = (x) => x == null ? '' : typeof x === 'number' ? String(Math.round(x * 100) / 100).replace('.', ',') : /[";\n]/.test(x) ? '"' + String(x).replace(/"/g, '""') + '"' : x;
    const l = [['Artículo', 'Descripción', 'Clase', 'Venta diaria', 'Unidades por caja', 'Volumen caja cm3', 'Ubicación hoy', 'Capacidad hoy unidades', 'Capacidad del WMS', 'Capacidad hoy cm3', 'Cajas que caben hoy', 'Unidades mínimas', 'Unidades máximas', 'Cajas mínimas', 'Cajas máximas', 'Capacidad sugerida cm3', 'Unidades que caben', 'Cajas que caben', 'Vacías de ese tamaño', 'Veredicto'].join(';'),
      ...T.filas.map(x => { const it = E.items[x.i]; return [it.sku, it.desc, x.abc, x.media, x.uCaja, x.vCaja, E.ubic.cod[x.u], x.uHoy, x.wms ? 'Sí' : 'No', x.volHoy, x.cajasHoy, x.uMin, x.uMax, x.cajasMin, x.cajasMax, x.volSug, x.uSug, x.cajasSug, x.libresSug, x.veredicto].map(q).join(';'); })];
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + l.join('\r\n')], { type: 'text/csv;charset=utf-8' })); a.download = `tamano_ubicacion_${E.meta.wms.corte}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
}

// ---- Hoy frente al slotting propuesto y ubicación ideal de cada artículo (ABC del flujo y ABC dentro de su área)
const LE_TOCA = ['—', 'Oro', 'Plata o mejor', 'Fuera de oro'];
// medalla con sus dos variables: distancia al destello asignado (tercio del área) y ergonomía SST
const medDet = (u) => { const c = u != null && E.mapa.st.cal && E.mapa.st.cal.res.get(u); if (!c) return medH(0);
  return `${medH(c.clase)}<br><span class="nota-mini" title="${esc(c.motivo)}">${['', 'lejos', 'distancia media', 'cerca'][c.cerca]} (${N(c.d)} m) · ergonomía ${['', 'mala', 'regular', 'buena'][c.ergo]}</span>`; };
function tarjetaMedallas(T) {   // las tres medallas a la vez: quién las ocupa y de dónde salen las líneas de cada clase
  const pct = (a, b) => b ? N(100 * a / b, nf0) + ' %' : '—', M = [[1, 'Oro'], [2, 'Plata'], [3, 'Bronce']], ideal = ['A', 'B', 'C o sin venta'];
  const filaOcc = ([m, nom]) => { const o = T.occ[m], con = o[0] + o[1] + o[2] + o[3]; return `<tr><td>${medH(m)}</td><td class="num">${N(con + T.vacM[m])}</td><td class="num">${N(T.vacM[m])}</td>${[0, 1, 2].map(k => `<td class="num" style="${k === m - 1 ? 'font-weight:700;color:#2b8a3e' : m === 1 && k === 2 ? 'font-weight:700;color:#c92a2a' : ''}">${pct(o[k], con)}</td>`).join('')}<td class="nota-mini">debería tener ${ideal[m - 1]}</td></tr>`; };
  const filaL = (j, nom) => { const l = T.lm[j], tot = l[0] + l[1] + l[2] + l[3]; return `<tr><td><span class="etq abc${'ABC'[j]}">${nom}</span></td><td class="num">${N(tot, nf0)}</td>${[1, 2, 3].map(m => `<td class="num" style="${m === j + 1 ? 'font-weight:700;color:#2b8a3e' : ''}">${pct(l[m], tot)}</td>`).join('')}<td class="num">${pct(l[0], tot)}</td></tr>`; };
  return `<div class="tarjeta"><h2>Las tres medallas: quién las ocupa y desde dónde se surte cada clase</h2>
    <div class="fila" style="gap:24px;align-items:flex-start;flex-wrap:wrap"><div><h3>Posiciones de picking por medalla y clase del artículo que tienen</h3>
      <table class="tabla compacta"><thead><tr><th>Medalla</th><th class="num">Posiciones</th><th class="num">Sin stock</th><th class="num">con A</th><th class="num">con B</th><th class="num">con C / sin venta</th><th></th></tr></thead><tbody>${M.map(filaOcc).join('')}</tbody></table></div>
      <div><h3>Líneas de 90 días de cada clase según la medalla donde están</h3>
      <table class="tabla compacta"><thead><tr><th>Clase</th><th class="num">Líneas</th><th class="num">desde oro</th><th class="num">desde plata</th><th class="num">desde bronce</th><th class="num">sin calificar</th></tr></thead><tbody>${filaL(0, 'A')}${filaL(1, 'B')}${filaL(2, 'C')}</tbody></table></div></div>
    <div class="nota-mini">En verde, la casilla donde debería estar todo: oro con A, plata con B, bronce con C o sin venta. En rojo, el oro ocupado por C o sin venta: es lo primero que hay que liberar. La clase de una posición es la del artículo con más unidades en ella. "Sin calificar": la ubicación no está en el plano del gemelo 3D. Las medallas combinan la distancia al destello asignado y la ergonomía SST.</div></div>`;
}
function tarjetaResumen(I, C, c, Ah, Q) {
  const r = I.res, t = C.tot, pc = (a, b) => b ? N(100 * a / b, nf0) + ' %' : '—';
  const fila = (nom, h, d, nota = '') => `<tr><td>${nom}${nota ? `<br><span class="nota-mini">${nota}</span>` : ''}</td><td class="num"><b>${h}</b></td><td class="num"><b>${d}</b></td></tr>`;
  // cada tarjeta: hoy y después de las tareas, rotulados; abajo, la frase que dice qué significa y por qué no llega a cero
  const kpi = (color, tit, h, d, sub, bueno = 'baja') => `<div class="kpi ${color}"><span class="t">${tit}</span>
    <span class="v" style="display:flex;gap:14px;align-items:flex-end"><span><span class="nota-mini" style="display:block">Hoy</span>${h}</span><span style="font-size:.6em;color:#868e96;padding-bottom:4px">→</span><span><span class="nota-mini" style="display:block">Con las tareas</span>${d}</span></span>
    <span class="s">${sub}</span></div>`;
  const partes = (l) => l.filter(([n]) => n > 0).map(([n, t]) => `${N(n)} ${t}`).join('; ');
  const motivos = (o) => [[o.sinEspacio, 'están en reserva y no hay posición vacía para ellos'], [o.intercambio, 'están en una posición que se usa en un intercambio: quedan donde lo diga esa tarea'],
    [o.amarradaOtro, 'están en una posición amarrada a otro artículo que hoy está agotado: pasar esa regla a este artículo o sacarlo'], [o.compartida, 'comparten posición con el artículo amarrado ahí: sacarlos o revisar la regla'],
    [o.otroFlujo, 'su existencia está en el picking del otro flujo (se surten de allá)'], [o.otraZona, 'su existencia está en averías u otras ubicaciones especiales'], [o.agotado, 'no tienen existencia']];
  return `<div class="tarjeta">
    <div class="nota-mini">${r.wms ? '<b>Hoy</b> = como está configurado el slotting en el WMS (operaciones de reabastecimiento).' : '<b>Hoy</b> = donde está la existencia de picking (falta el archivo de reabastecimiento).'} <b>Con las tareas</b> = como quedaría si se hacen todas las tareas del paso 2.</div>
    <div class="kpis parejo">
      ${kpi('verde', 'Artículos bien ubicados', pc(r.bien[0], r.conRegla), pc(r.bien[1], r.conRegla), `De ${N(r.conRegla)} artículos, hoy ${N(r.bien[0])} están en la medalla que les corresponde (A en oro, B en plata u oro, C y sin venta fuera de oro). Con las tareas serían ${N(r.bien[1])}. Más alto es mejor.`)}
      ${kpi('rojo', 'Artículos A (los más pedidos) sin ubicación oro', N(r.aFuera[0]), N(r.aFuera[1]), `Hoy se recogen lejos del destello o a mala altura: cada pedido camina de más.${r.aFuera[1] ? ` Quedan ${N(r.aFuera[1])}: ${partes([[r.restoA.amarrar, 'se amarran donde están (plata o bronce) y se llevan a oro al ordenar'], [r.restoA.plata, 'suben solo a plata: no hay oro libre donde quepan'], [r.restoA.sinOro, 'no hay oro libre en su área (primero liberar una)'], ...motivos(r.restoA)])}.` : ''}`)}
      ${kpi('ambar', 'Artículos con venta sin posición de picking amarrada', N(r.sinPick[0]), N(r.sinPick[1]), `Ninguna posición de picking con su regla de reabastecimiento: el WMS no los resurte y se recogen de donde estén (otra posición o la reserva).${r.sinPick[1] ? ` Quedan ${N(r.sinPick[1])}: ${partes(motivos(r.restoP))}.` : ''}`)}
      ${kpi('violeta', 'Posiciones oro ocupadas por C o sin venta', N(r.oroCS[0]), N(r.oroCS[1]), `Hoy ocupan el mejor sitio artículos que casi no se piden; con las tareas se liberan para los A.`)}
    </div>
    ${r.wms && r.wms.ubSin.length ? `<div class="aviso" style="margin:10px 0;border:1px solid #f0c987;border-radius:6px;line-height:1.6">
      <b>${N(r.wms.ubSin.length)} de ${N(r.wms.ubPick)} posiciones de picking activas no tienen slotting en el WMS</b> (ningún artículo amarrado en el reabastecimiento).
      ${r.wms.ubAgot && r.wms.ubAgot.length ? `<br>No se cuentan aquí ${N(r.wms.ubAgot.length)} posiciones amarradas a artículos que hoy no tienen existencia: siguen siendo de ese artículo en el WMS y no se usan como destino de ninguna tarea${r.wms.ubAgot.some(x => x.q > 0) ? ` (${N(r.wms.ubAgot.filter(x => x.q > 0).length)} tienen existencia de otro artículo: revisar la regla o sacar ese artículo)` : ''}.` : ''}
      ${r.wms.ubSinAsig ? `<br><b>${N(r.wms.ubSinAsig)} están asignadas a un artículo en el maestro de ubicaciones, pero sin regla de reabastecimiento</b> (sin máximo ni mínimo): tienen dueño, pero nadie las resurte.` : ''}
      <br><b>${N(r.wms.ubSinStock)} no están asignadas y tienen existencia</b>: el WMS no las resurte; cuando se acaban, el pedido se queda sin ubicación fija. Con las tareas, ${N(r.wms.ubSinStockAmarra)} se amarran al artículo que ya tienen; las demás guardan artículos sin venta, de otro flujo o que se mueven en otra tarea.
      <br><b>${N(r.wms.ubSinVacia)} no están asignadas y están vacías</b>: posiciones libres para amarrar artículos que hoy no tienen slotting
      (${['oro', 'plata', 'bronce'].map((m, k) => `${N(r.wms.ubSinMed[k])} ${m}`).join(' · ')}${r.wms.ubSinVacia - r.wms.ubSinMed.reduce((a, b) => a + b, 0) ? ` · ${N(r.wms.ubSinVacia - r.wms.ubSinMed.reduce((a, b) => a + b, 0))} sin medalla (fuera del plano)` : ''}). Las tareas usan ${N(r.wms.ubSinVaciaUsa)}; las que sobran no sirven para lo pendiente (no caben, la medalla no corresponde, tienen un movimiento o un conteo pendiente) o no hacen falta.
      En el Gemelo 3D, indicador “Slotting WMS”, se ven en el plano.
      <button id="sqSinSlot" style="margin-left:6px">Exportar la lista a CSV</button></div>` : ''}
    <details><summary>Ver todos los indicadores${r.wms ? ' y el slotting del WMS' : ''}</summary>
    <table class="tabla compacta" style="max-width:820px"><thead><tr><th>Indicador</th><th class="num">Hoy</th><th class="num">Si se ejecutan las tareas</th></tr></thead><tbody>
      ${fila('Posiciones de picking en el plano', N(t.inst), N(t.inst), `${N(t.inst - t.vacias)} con stock · ${N(t.vacias)} sin stock hoy (activas pero sin unidades)${t.inactivas ? ` · aparte, ${N(t.inactivas)} inactivas en el WMS (“Ubicación utilizable” desmarcada) que no se cuentan ni se proponen como destino${t.inactivasStock ? `; ${N(t.inactivasStock)} inactivas tienen stock: hay que sacarlo o reactivarlas` : ''}` : ''}`)}
      ${fila('Posiciones con artículo asignado en el WMS', N(r.asig), '—', r.asig ? `${N(r.asigSin)} asignadas y sin stock · viene de la columna “Asignación” del maestro de ubicaciones` : 'El maestro de ubicaciones no trae la columna de asignación')}
      ${fila('Artículos A fuera de oro', N(r.aFuera[0]), N(r.aFuera[1]), 'sin ninguna posición de picking oro (incluye los A que solo están en reserva)')}
      ${fila('Artículos B sin plata u oro', N(r.bFuera[0]), N(r.bFuera[1]))}
      ${fila('Artículos C o sin venta ocupando oro', N(r.csOro[0]), N(r.csOro[1]), 'les toca bronce o reserva: liberan oro para los A')}
      ${fila('Artículos con venta sin posición de picking', N(r.sinPick[0]), N(r.sinPick[1]), 'caen en pedidos y hay que bajarlos de la reserva')}
      ${fila('Posiciones oro ocupadas por C o sin venta', N(r.oroCS[0]), N(r.oroCS[1]))}
      ${fila('Resurtidos de picking al día', N(c.resurt), N(Math.max(0, c.resurt - Ah.resDia)), 'estimado con la venta promedio de 90 días y la capacidad de cada posición')}
      ${fila('Artículos en la medalla que les toca', `${N(r.bien[0])} de ${N(r.conRegla)}`, `${N(r.bien[1])} de ${N(r.conRegla)}`)}
      ${fila('Tareas para llegar al propuesto', '—', N(Q.tareas.length))}
    </tbody></table>
    <div class="nota-mini">“Si se ejecutan las tareas” cuenta solo las tareas que encontraron destino; las que dicen “no hay ubicación” siguen igual.</div>
    ${r.wms ? `<h3 style="margin-top:14px">Slotting configurado hoy en el WMS (operaciones de reabastecimiento) frente al ideal</h3>
    <table class="tabla compacta" style="max-width:820px"><tbody>
      ${[['Artículos con ubicación de picking amarrada en el WMS', N(r.wms.n)], ['En la medalla que les toca', `${N(r.wms.bien)} de ${N(r.wms.conRegla)} (${r.wms.conRegla ? N(100 * r.wms.bien / r.wms.conRegla, nf0) : 0} %)`],
        ['Artículos A amarrados fuera de oro', N(r.wms.aMal)], ['Con venta y sin slotting en el WMS', N(r.wms.ventaSin), 'cada pedido de ellos se surte sin ubicación fija de picking'],
        ['Amarrados y sin venta en 90 días', N(r.wms.sinVenta), 'ocupan una posición fija que no se usa'], [`Máximo del WMS menor a ${E.P.diasCaraMin} días de venta`, N(r.wms.corto), 'se quedan sin stock antes del resurtido: subir el máximo o cambiar de ubicación'],
        ['Con existencia de picking en otra ubicación distinta a la amarrada', N(r.wms.fuera)], ['Amarrados a una ubicación que no es zona de picking', N(r.wms.noPick)]]
        .map(([a, b, c]) => `<tr><td>${a}${c ? `<br><span class="nota-mini">${c}</span>` : ''}</td><td class="num"><b>${b}</b></td></tr>`).join('')}</tbody></table>
    <div class="nota-mini">El máximo de reabastecimiento limita la capacidad. Un saldo superior al máximo se señala como exceso. En la lista de abajo, la columna “Slotting WMS” muestra la ubicación amarrada; use el filtro de estado para ver solo las que no cumplen.${E.meta.reabasto && E.meta.reabasto.sin_articulo_en_inventario ? ` ${N(E.meta.reabasto.sin_articulo_en_inventario)} filas del reabastecimiento son de artículos sin existencia hoy en el WMS: no se evalúan.` : ''}${E.paqFlujos ? ' Se cuenta solo lo amarrado en las áreas de este flujo.' : ''}</div>` : `<div class="nota-mini">Para comparar con el slotting que tiene configurado hoy el WMS, conecte el archivo de operaciones de reabastecimiento en “Conectar fuentes”.</div>`}
    </details>
    <details><summary>¿Cómo se califica cada ubicación (oro, plata, bronce)?</summary><div class="nota-mini">Cada ubicación se califica con dos variables a la vez: <b>la distancia al destello asignado a su área</b> (tercio más cercano, medio o lejano del área) y <b>la ergonomía SST</b> (de la rodilla al hombro es lo mejor). Cerca y buena altura = oro · distancia media = plata · lejos = bronce · la mala altura baja una medalla. A cada clase le toca: A → oro, B → plata, C y sin venta → bronce o reserva.</div></details>
  </div>`;
}
function tarjetaLista(I) {
  const r = I.res, areas = [...new Set(I.filas.map(f => f.area))].sort((a, b) => String(a).localeCompare(String(b)));
  return `<div class="tarjeta"><h2>Ubicación ideal de cada artículo</h2>
    <div class="nota-mini">Muestra primero los que hay que corregir. Filtre por área para ver a qué darle prioridad en cada una.</div>
    <details><summary>¿Qué significa cada columna?</summary><div class="nota-mini"><b>ABC</b>: por líneas de pedido de 90 días en el flujo. <b>ABC en su área</b>: el mismo cálculo, pero solo con los artículos del área donde está; el número es su puesto. <b>Posición hoy</b>: ${r.wms ? 'la ubicación amarrada en el WMS' : 'la posición de picking con más unidades'}. <b>Capacidad</b>: en unidades y cajas (${r.wms ? 'el máximo del reabastecimiento' : 'por volumen'}). <b>Le toca</b>: la medalla que corresponde a su ABC. <b>Qué hacer</b>: la tarea que lo corrige y su destino.</div></details>
    <div class="filtros"><label>Área<select id="uiArea"><option value="">Todas</option>${areas.map(a => `<option>${esc(a)}</option>`).join('')}</select></label>
      <label>ABC del flujo<select id="uiAbc"><option value="">Todos</option>${['A', 'B', 'C', 'S'].map(x => `<option value="${x}">${x === 'S' ? 'Sin venta' : x}</option>`).join('')}</select></label>
      <label>ABC en su área<select id="uiAbcA"><option value="">Todos</option>${['A', 'B', 'C'].map(x => `<option>${x}</option>`).join('')}</select></label>
      <label>Estado<select id="uiEst"><option value="">Todos</option><option value="mal">Solo los que hay que corregir</option><option value="bien">Solo los que están bien</option>${r.wms ? '<option value="wmsMal">Slotting del WMS fuera de su medalla</option><option value="sinWms">Con venta y sin slotting en el WMS</option><option value="corto">Máximo del WMS corto</option><option value="wmsSV">Amarrados sin venta</option>' : ''}</select></label>
      <label>Buscar<input id="uiTexto" type="search" placeholder="Artículo o descripción"></label></div>
    <div id="uiTabla"></div></div>
    <div id="uiTabla"></div></div>`;
}
function celdaWms(f) {
  const w = f.wms; if (!w) return f.l90 > 0 ? '<span class="etq mal">Sin slotting</span>' : '<span class="sf">—</span>';
  return `${enlU(w.u)}${w.n > 1 ? ` <span class="nota-mini">+${w.n - 1}</span>` : ''} ${medH(w.med)}<br><span class="nota-mini">máx ${w.max == null ? '—' : N(w.max) + ' u'}${w.min ? ' · mín ' + N(w.min) : ''}</span>
    ${w.bien === false ? '<span class="etq mal">Fuera de su medalla</span>' : w.bien ? '<span class="etq bien">Bien</span>' : ''}${w.corto ? '<span class="etq mal">Máximo corto</span>' : ''}${w.fuera ? '<span class="etq">Stock en otra ubicación</span>' : ''}${f.abc === 'S' ? '<span class="etq">Sin venta</span>' : ''}`;
}
function enlazarIdeal(I) {
  if ($('#sqPlanOlas')) $('#sqPlanOlas').onclick = () => descargarPlanOlas().catch(e => alert('No se pudo armar el plan: ' + e.message));
  if ($('#sqSinSlot')) $('#sqSinSlot').onclick = () => exportarSinSlot(I.res.wms.ubSin);
  const F = E.filtros.ideal || (E.filtros.ideal = { area: '', abc: '', abcA: '', est: 'mal', texto: '', lim: 200 });
  const pintar = () => {
    const tx = F.texto.trim().toLowerCase();
    const L = I.filas.filter(f => (!F.area || f.area === F.area) && (!F.abc || f.abc === F.abc) && (!F.abcA || f.abcArea === F.abcA) && (!F.est || ({ mal: f.bien === false, bien: f.bien === true, wmsMal: !!f.wms && f.wms.bien === false, sinWms: f.l90 > 0 && !f.wms, corto: !!f.wms && f.wms.corto, wmsSV: !!f.wms && f.abc === 'S' })[F.est]) && (!tx || E.items[f.i].buscable.includes(tx)));
    const vis = L.slice(0, F.lim);
    $('#uiTabla').innerHTML = `<div class="envoltura-tabla" style="max-height:60vh"><table class="tabla compacta"><thead><tr><th>Área</th><th>Artículo</th><th>ABC</th><th>ABC en su área</th><th class="num">Líneas 90 d</th><th>Posición hoy${I.res.wms ? ' (amarrada en el WMS)' : ''}</th><th>Medalla hoy</th><th class="num">Capacidad</th><th>Le toca</th><th>Estado</th>${I.res.wms ? '<th>Slotting WMS</th>' : ''}<th>Qué hacer</th></tr></thead><tbody>
      ${vis.map(f => { const it = E.items[f.i], t = f.tarea; return `<tr class="clic" data-i="${f.i}"><td>${esc(f.area)}</td><td><b>${esc(it.sku)}</b><br><span class="nota-mini">${esc((it.desc || '').slice(0, 40))}</span></td>
        <td><span class="etq abc${f.abc}">${f.abc === 'S' ? 'Sin venta' : f.abc}</span></td><td>${f.rkArea ? `<span class="etq abc${f.abcArea}">${f.abcArea}</span> <span class="nota-mini">#${N(f.rkArea)}</span>` : '—'}</td><td class="num">${N(f.l90)}</td>
        <td>${f.u == null ? '—' : enlU(f.u)}${f.pick ? '' : I.res.wms ? ' <span class="nota-mini">(sin slotting; tiene existencia aquí)</span>' : ' <span class="nota-mini">(solo reserva)</span>'}</td><td>${f.pick ? medDet(f.u) : '<span class="sf">Sin picking</span>'}</td>
        <td class="num">${f.cap == null ? '—' : f.capEst ? '<span class="sf">sin medidas</span>' : `${N(f.cap)} u${f.cajas != null ? `<br><span class="nota-mini">${N(f.cajas)} cajas</span>` : ''}`}</td>
        <td>${LE_TOCA[f.ideal]}</td><td>${f.bien == null ? '—' : f.bien ? '<span class="etq bien">Bien</span>' : '<span class="etq mal">Corregir</span>'}</td>${I.res.wms ? `<td>${celdaWms(f)}</td>` : ''}
        <td>${t ? `${TAREAS[t.tipo][0]}${t.a != null ? ` → ${enlU(t.a)} ${medH(t.medDesp)}` : ''}` : f.bien === false ? '<span class="nota-mini">Sin destino libre en el área</span>' : ''}</td></tr>`; }).join('') || '<tr><td colspan="12" class="vacio">Sin artículos con este filtro</td></tr>'}</tbody></table></div>
      <div class="pie-tabla"><span>${N(vis.length)} de ${N(L.length)} artículos${L.length > F.lim ? ' · <span class="enlace" id="uiMas">mostrar 500 más</span>' : ''}</span><button id="uiExp">Exportar los ${N(L.length)} a CSV</button></div>`;
    $('#uiTabla').querySelectorAll('tr.clic').forEach(tr => tr.onclick = (e) => { if (!e.target.closest('[data-ub]')) abrirItem(+tr.dataset.i); }); enlazarUbic($('#uiTabla'));
    const mas = $('#uiMas'); if (mas) mas.onclick = () => { F.lim += 500; pintar(); };
    $('#uiExp').onclick = () => exportarIdeal(L);
  };
  for (const [id, k] of [['uiArea', 'area'], ['uiAbc', 'abc'], ['uiAbcA', 'abcA'], ['uiEst', 'est']]) { $('#' + id).value = F[k]; $('#' + id).onchange = e => { F[k] = e.target.value; F.lim = 200; pintar(); }; }
  $('#uiTexto').value = F.texto; $('#uiTexto').oninput = e => { F.texto = e.target.value; clearTimeout(enlazarIdeal.t); enlazarIdeal.t = setTimeout(() => { F.lim = 200; pintar(); }, 200); };
  pintar();
}
// ---- Plan de trabajo por olas (Excel): surtir → reglas en el WMS → crear picking → ordenar, con todos los flujos y los datos cargados hoy
const COLOR_TAREA = { RESURTIR: 'FFE3E3', SIN_RESPALDO: 'F3D9FA', AMARRAR: 'C3FAE8', REGLA: 'C3FAE8', ASIGNAR: 'D3F9D8', A_ORO: 'FFF3BF', LIBERAR: 'E2ECFB', AMPLIAR: 'FFE8CC', SIN_VENTA: 'E9ECEF' };
async function descargarPlanOlas() {
  const { libroXlsx } = await import('./xlsx.js');
  const F = E.paqFlujos, P = E.P, T = [], SS = [], flujos = F ? F.nombres : [null];
  for (const n of flujos) { const { EF, S, Q } = datosFlujo(n), I = ubicacionIdeal(EF, S, Q, P), fl = n || 'Todo';
    for (const t of Q.tareas) T.push({ ...t, fl }); if (I.res.wms) for (const r of I.res.wms.ubSin) SS.push({ ...r, fl }); }
  const orden = (a, b) => flujos.indexOf(a.fl === 'Todo' ? null : a.fl) - flujos.indexOf(b.fl === 'Todo' ? null : b.fl);
  const de = (...tipos) => T.filter(t => tipos.includes(t.tipo)).sort((a, b) => orden(a, b) || b.prio - a.prio);
  const cu = (u) => u == null ? '' : E.ubic.cod[u], sku = (i) => E.items[i].sku, des = (i) => E.items[i].desc || '', med = (m) => NOM_MED[m || 0];
  const minimo = (t) => t.media > 0 ? Math.max(1, Math.ceil(t.media * P.diasCaraMin)) : '', r1 = (v) => v == null ? '' : Math.round(v * 10) / 10, ent = (v) => v == null ? '' : Math.round(v);
  const nom = (t) => TAREAS[t.tipo][0], hecho = (cols) => ({ col: cols.length - 2, valores: ['Sí', 'No', 'No aplica'] }), pinta = (col) => (f) => ({ col, rgb: f.__c });
  const conColor = (filas, ts) => filas.map((f, k) => Object.assign(f, { __c: COLOR_TAREA[ts[k]] }));
  const C = (t, w, largo) => ({ t, w, largo });
  // ola 1
  const o1 = de('RESURTIR', 'SIN_RESPALDO');
  const c1 = [C('#', 5), C('Flujo', 9), C('Tarea', 20), C('Quién', 16), C('Artículo', 16), C('Descripción', 30, 1), C('ABC', 6), C('Bajar de (reserva)', 15), C('Llevar a (picking)', 15), C('Cantidad (u)', 10), C('Hoy alcanza (d)', 10), C('Qué hacer', 60, 1), C('Hecho', 9), C('Observación', 30, 1)];
  const f1 = conColor(o1.map((t, k) => [k + 1, t.fl, nom(t), t.tipo === 'RESURTIR' ? 'Piso' : 'Compras / abastecimiento', sku(t.i), des(t.i), t.abc, t.tipo === 'RESURTIR' ? cu(t.de) : '', cu(t.a ?? t.de), ent(t.q), r1(t.hoy), fraseTarea(t, false), '', '']), o1.map(t => t.tipo));
  // ola 2a: amarrar donde ya está + asignadas sin regla
  const am = de('AMARRAR'), sinRegla = SS.filter(r => r.asig).sort((a, b) => orden(a, b) || a.med - b.med);
  const c2 = [C('#', 5), C('Flujo', 9), C('Tarea', 22), C('Ubicación', 13), C('Medalla', 9), C('Artículo', 16), C('Descripción', 30, 1), C('ABC', 6), C('Tiene hoy (u)', 10), C('Máximo sugerido (u)', 11), C('Mínimo sugerido (u)', 11), C('Qué hacer', 60, 1), C('Hecho', 9), C('Observación', 30, 1)];
  const f2 = conColor([...am.map(t => [t.fl, nom(t), cu(t.a), med(t.medDesp), sku(t.i), des(t.i), t.abc, ent(t.q), ent(t.capDesp), minimo(t), fraseTarea(t, false)]),
    ...sinRegla.map(r => [r.fl, 'Regla de reabastecimiento', cu(r.u), med(r.med), r.skus.map(sku).join(' ') || '(consultar en el WMS a qué artículo está asignada)', '', '', ent(r.q), '', '',
      'La posición está asignada a un artículo en el maestro, pero no tiene regla de reabastecimiento: crear su máximo y mínimo para que el WMS la resurta.'])].map((f, k) => [k + 1, ...f, '', '']),
    [...am.map(() => 'AMARRAR'), ...sinRegla.map(() => 'REGLA')]);
  // ola 2b
  const cp = de('ASIGNAR');
  const c3 = [C('#', 5), C('Flujo', 9), C('Tarea', 22), C('Artículo', 16), C('Descripción', 30, 1), C('ABC', 6), C('Líneas 90 d', 9), C('Bajar de (reserva)', 15), C('Llevar a (picking vacía)', 15), C('Medalla destino', 10), C('Cantidad (u)', 10), C('Mínimo sugerido (u)', 11), C('Qué hacer', 55, 1), C('Hecho', 9), C('Observación', 30, 1)];
  const f3 = conColor(cp.map((t, k) => [k + 1, t.fl, nom(t), sku(t.i), des(t.i), t.abc, ent(t.l90), cu(t.de), cu(t.a), t.a != null ? med(t.medDesp) : '', ent(t.q), minimo(t), fraseTarea(t, false), '', '']), cp.map(t => t.tipo));
  // ola 3
  const o3 = de('A_ORO', 'LIBERAR', 'AMPLIAR', 'SIN_VENTA');
  const c4 = [C('#', 5), C('Flujo', 9), C('Tarea', 24), C('Artículo', 16), C('Descripción', 30, 1), C('ABC', 6), C('Líneas 90 d', 9), C('De ubicación', 13), C('Medalla hoy', 10), C('A ubicación', 13), C('Medalla después', 10), C('Intercambio', 10), C('Cantidad hoy (u)', 10), C('Qué hacer', 55, 1), C('Hecho', 9), C('Observación', 30, 1)];
  const f4 = conColor(o3.map((t, k) => [k + 1, t.fl, nom(t), sku(t.i), des(t.i), t.abc, ent(t.l90), cu(t.de), med(t.medAntes), cu(t.a), t.a != null ? med(t.medDesp) : '', t.swap ? 'Sí' : '', ent(t.q), fraseTarea(t, false), '', '']), o3.map(t => t.tipo));
  // referencia
  const sit = (r) => r.asig ? 'Asignada en el maestro sin regla de reabastecimiento (sin máximo ni mínimo)' : r.q > 0 ? 'Sin asignar y con existencia: el WMS no la resurte' : 'Sin asignar y vacía: disponible para amarrar un artículo';
  const ref = [...SS].sort((a, b) => orden(a, b) || sit(a).localeCompare(sit(b)) || cu(a.u).localeCompare(cu(b.u)));
  const f5 = ref.map((r, k) => [k + 1, r.fl, cu(r.u), areaDeCod(cu(r.u)), med(r.med), ent(r.q), r.skus.map(sku).join(' '), sit(r)]);
  // cómo usar
  const nF = flujos.map(n => n || 'Todo'), cuenta = (fl, ...tipos) => T.filter(t => t.fl === fl && tipos.includes(t.tipo)).length;
  const fila = (txt, fn) => { const v = nF.map(fn); return [txt, ...v, v.reduce((a, b) => a + b, 0)]; };
  const resumen = [fila('1 Surtir · Resurtir hoy', fl => cuenta(fl, 'RESURTIR')), fila('1 Surtir · Sin respaldo (avisar a compras)', fl => cuenta(fl, 'SIN_RESPALDO')),
    fila('2a Reglas WMS · Amarrar donde ya está', fl => cuenta(fl, 'AMARRAR')), fila('2a Reglas WMS · Asignadas sin regla', fl => sinRegla.filter(r => r.fl === fl).length),
    fila('2b Crear posición de picking', fl => cuenta(fl, 'ASIGNAR')), fila('3 Ordenar · Mover A a oro', fl => cuenta(fl, 'A_ORO')),
    fila('3 Ordenar · Liberar oro / cambiar de tamaño', fl => cuenta(fl, 'LIBERAR', 'AMPLIAR', 'SIN_VENTA'))];
  const m = E.meta, corte = fechaCorta(m.wms.corte);
  const guia = `Datos del tablero al ${corte} (inventario WMS; ventas al ${fechaCorta(m.ventas.corte)}${E.reab ? '; operaciones de reabastecimiento' : ''}).\n\n`
    + 'ORDEN DE TRABAJO\n1. Surtir: todos los días, primero. Lo que se acaba hoy.\n2a. Reglas en el WMS (oficina): crear máximo y mínimo donde el artículo ya está. No se mueve nada.\n'
    + '2b. Crear posición de picking (piso + WMS): bajar de la reserva a una posición vacía y crearle su regla.\n3. Ordenar: llevar los A a oro y liberar el oro ocupado por C o sin venta. Solo cuando la ola 2 esté terminada.\n\n'
    + 'CÓMO SE USA\n• Cada hoja tiene "Hecho" (Sí / No / No aplica) y "Observación".\n• Antes de arrancar, validar en piso 10 a 15 ubicaciones de cada hoja. Recomendado: una sola área como piloto durante una semana.\n'
    + '• La ola 1 cambia todos los días: descargue el plan del tablero el mismo día.\n'
    + `• Máximo sugerido = capacidad de la posición (del WMS si la trae; si no, estimada por volumen): ajustarlo con la posición llena. Mínimo sugerido = ${P.diasCaraMin} días de venta.\n`
    + '• Un artículo puede salir en la ola 1 y luego en la ola 3: en la ola 3 se mueve todo lo que haya en la posición, no solo la cantidad de hoy.';
  const libro = libroXlsx([
    { nombre: 'Cómo usar', titulo: 'Plan de trabajo de slotting por olas', nota: guia, notaAlto: 330, filtro: false, cols: [C('Hoja', 52), ...nF.map(n => C(n, 11)), C('Total', 11)], filas: resumen },
    { nombre: '1 Surtir', titulo: 'Ola 1 · Surtir (todos los días)', nota: `Primero las de "Resurtir hoy": bajar la cantidad indicada de la reserva a la posición de picking. "Sin respaldo en reserva" no se hace en piso: avisar a compras o abastecimiento. Datos al ${corte}.`, cols: c1, filas: f1, lista: hecho(c1), color: pinta(2) },
    { nombre: '2a Reglas WMS', titulo: 'Ola 2a · Crear la regla de reabastecimiento en el WMS (oficina, sin mover nada)', nota: `Lo hace quien tenga permiso en el WMS. "Amarrar donde ya está": el artículo ya está en esa posición de picking, que no tiene slotting; se crea ahí su regla. "Regla de reabastecimiento": la posición ya está asignada en el maestro pero no tiene máximo ni mínimo.`, cols: c2, filas: f2, lista: hecho(c2), color: pinta(2) },
    { nombre: '2b Crear picking', titulo: 'Ola 2b · Crear posición de picking (piso + WMS)', nota: 'Artículos con venta que solo están en reserva. Bajar la cantidad a la posición vacía indicada y crear en el WMS su regla de reabastecimiento en esa posición. Si no hay ubicación vacía, anotarlo en Observación.', cols: c3, filas: f3, lista: hecho(c3), color: pinta(2) },
    { nombre: '3 Ordenar', titulo: 'Ola 3 · Ordenar: llevar los A a oro y liberar el oro (después de las olas 1 y 2)', nota: 'Hacerla cuando todo lo de la ola 2 esté amarrado, para no mover dos veces. La cantidad es la de hoy: al mover, llevar todo lo que haya en la posición y actualizar en el WMS la regla de reabastecimiento a la nueva posición.', cols: c4, filas: f4, lista: hecho(c4), color: pinta(2) },
    ...(SS.length ? [{ nombre: 'Ref Sin slotting', titulo: 'Referencia · Posiciones de picking activas sin slotting en el WMS', nota: 'Para consulta, no es una lista de tareas. Las que tienen tarea ya están en las olas 2a y 2b. Las vacías son las que se usan como destino.', cols: [C('#', 6), C('Flujo', 9), C('Ubicación', 13), C('Área', 6), C('Medalla', 12), C('Unidades hoy', 11), C('Artículos que tiene', 40, 1), C('Situación', 60, 1)], filas: f5 }] : []),
  ]);
  const a = document.createElement('a'); a.href = URL.createObjectURL(libro); a.download = `plan_slotting_por_olas_${m.wms.corte}.xlsx`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function exportarSinSlot(L) {   // posiciones de picking activas sin artículo amarrado en el reabastecimiento
  const q = (x) => { const s = String(x ?? ''); return /[";\n]/.test(s) && !s.startsWith('="') ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const lin = ['Ubicación;Área;Medalla;Unidades hoy;Artículos que tiene;Situación'];
  for (const r of L) lin.push([`="${E.ubic.cod[r.u]}"`, areaDeCod(E.ubic.cod[r.u]), NOM_MED[r.med], r.q, r.skus.map(i => E.items[i].sku).join(' '),
    r.asig ? 'Asignada en el maestro sin regla de reabastecimiento (sin máximo ni mínimo)' : r.q > 0 ? 'Sin asignar y con existencia: el WMS no la resurte' : 'Sin asignar y vacía: disponible para amarrar un artículo'].map(q).join(';'));
  const bl = new Blob(['﻿' + lin.join('\r\n')], { type: 'text/csv;charset=utf-8' }), a = document.createElement('a');
  a.href = URL.createObjectURL(bl); a.download = `picking_sin_slotting_${E.meta.wms.corte}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function exportarIdeal(L) {
  const q = (x) => { if (x == null) return ''; const s = String(x); return /[";\n]/.test(s) && !s.startsWith('="') ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const cu = (u) => u == null ? '' : `="${E.ubic.cod[u]}"`;
  const lin = ['Área;Artículo;Descripción;ABC;ABC en su área;Puesto en su área;Líneas 90 d;Posición hoy;Tipo;Medalla hoy;Capacidad (u);Capacidad (cajas);Le toca;Estado;Slotting WMS;Medalla WMS;Máximo WMS (u);Mínimo WMS (u);Estado slotting WMS;Máximo corto;Tarea;Destino;Medalla destino'];
  for (const f of L) { const it = E.items[f.i], t = f.tarea;
    lin.push([f.area, `="${it.sku}"`, it.desc, f.abc, f.abcArea, f.rkArea, f.l90, cu(f.u), f.pick ? 'Picking' : 'Solo reserva', f.pick ? NOM_MED[f.med || 0] : '', f.capEst ? '' : f.cap, f.cajas, LE_TOCA[f.ideal], f.bien == null ? '' : f.bien ? 'Bien' : 'Corregir',
      f.wms ? cu(f.wms.u) : '', f.wms ? NOM_MED[f.wms.med || 0] : '', f.wms ? f.wms.max : '', f.wms ? f.wms.min : '', f.wms ? (f.wms.bien == null ? '' : f.wms.bien ? 'Bien' : 'Fuera de su medalla') : (f.l90 > 0 ? 'Sin slotting' : ''), f.wms && f.wms.corto ? 'Sí' : '',
      t ? TAREAS[t.tipo][0] : '', t ? cu(t.a) : '', t && t.a != null ? NOM_MED[t.medDesp || 0] : ''].map(q).join(';')); }
  const bl = new Blob(['\ufeff' + lin.join('\r\n')], { type: 'text/csv;charset=utf-8' }), a = document.createElement('a');
  a.href = URL.createObjectURL(bl); a.download = `ubicacion_ideal_${E.meta.wms.corte}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function tablaBandas() {   // zona dorada (SST) por área: vacío = la general
  const B = E.P.bandas || {}, areas = [...new Set(E.slot.ub.filter(r => r.pick && r.enPlano).map(r => areaDeCod(E.ubic.cod[r.u])))].sort((a, b) => String(a).localeCompare(String(b)));
  const inp = (a, k, paso = 0.05) => `<input type="number" step="${paso}" min="0" data-banda="${esc(a)}" data-k="${k}" value="${(B[a] || {})[k] || ''}" placeholder="${E.P[k] ?? 0}" style="width:70px">`;
  return `<details${Object.keys(B).length ? ' open' : ''}><summary>Zona dorada y alto de la viga por área (SST)</summary>
    <div class="nota-mini">Deje vacío para usar la general (rodilla ${E.P.rodilla} m, hombro ${E.P.hombro} m). Sirve para áreas con piso elevado, plataformas o estanterías de otra altura. El alto de la viga se suma al alto de cada nivel para estimar a qué altura queda la base de la ubicación (sin dato: 0 cm). El largo de la viga (frente del módulo) se cambia en Mapa 3D → Distribución física → medidas por área, o por rango de racks en la remodulación. Al recalcular cambian las medallas del plano y el slotting.</div>
    <table class="tabla compacta" style="max-width:520px"><thead><tr><th>Área</th><th>Rodilla (m)</th><th>Hombro (m)</th><th>Alto de la viga (cm)</th></tr></thead><tbody>${areas.map(a => `<tr><td><b>${esc(a)}</b></td><td>${inp(a, 'rodilla')}</td><td>${inp(a, 'hombro')}</td><td>${inp(a, 'viga', 1)}</td></tr>`).join('')}</tbody></table></details>`;
}
async function vSlotting() {
  const v = $('#v-slotting');
  if (!E.mapa.st.cal) { v.innerHTML = '<div class="tarjeta">Calculando las medallas del plano…</div>'; await E.mapa.asegurarModelo(); if (E.vista !== 'slotting') return; }
  if (E.slot.fmt !== firmaFormato()) recalcular();   // el slotting se calculó antes de leer el formato de códigos de la bodega
  const { EF, S, Q, n: flujo } = slottingDelFlujo(), P = E.P, k = S.kpi, c = k.cob, T = Q.total, m = E.meta;
  const F = E.filtros.tareas || (E.filtros.tareas = { tipos: [], area: '', zona: '', texto: '', ver: 'az', lim: 100 });
  const pct = (a, b) => b ? N(100 * a / b, nf1) + ' %' : '—';
  const num = (id, t, paso) => `<label>${t}<input type="number" id="sq_${id}" value="${P[id]}" step="${paso}" min="0" style="width:84px"></label>`;
  const filas = F.ver === 'a' ? Q.porArea : F.ver === 'z' ? Q.porZona : Q.grupos;
  const nomA = (a) => a === 'MD' ? 'Modulas' : a === 'Otras' ? 'Sin plano (PTL, tránsito)' : a === 'Todas' ? 'Todas' : 'Área ' + a;
  const filaG = (g, tot) => `<tr class="${tot ? 'total' : 'clic'}" data-ga="${esc(g.area)}" data-gz="${esc(g.zona)}"><td>${tot ? '<b>CEDI</b>' : esc(nomA(g.area))}</td><td>${esc(g.zona)}</td>
    <td>${g.score == null ? '<span class="sf">Sin ventas</span>' : `${medH(g.medalla)} <b>${N(g.score)}</b>`}</td>
    <td class="num">${N(g.con)} / ${N(g.def)}</td><td class="num">${N(g.med[1])}</td><td class="num">${pct(g.oroA, g.oroCon)}</td><td class="num">${pct(g.oroCS, g.oroCon)}</td><td class="num">${N(g.oroVac)}</td>
    <td class="num">${pct(g.lAm[1], g.lA)}</td><td class="num">${pct(g.lAm[2], g.lA)}</td><td class="num">${pct(g.lAm[3] + g.lAm[0], g.lA)}</td>
    <td class="num">${cobH(g.cobMed)}</td><td class="num">${g.bajo ? `<b style="color:#c92a2a">${N(g.bajo)}</b>` : '0'}${g.crit ? ` <span class="nota-mini">(${N(g.crit)} &lt; 1 d)</span>` : ''}</td><td class="num">${N(g.resurt, nf1)}</td><td class="num">${N(g.tareas)}</td></tr>`;
  if (E.ondas === undefined) { E.ondas = await fetch('/api/ondas').then(r => r.json()).catch(() => null); if (E.vista !== 'slotting') return; }
  const sobra = P.capResurt > 0 ? c.resurt - P.capResurt : null, Ah = ahorroSlotting(EF, S, Q, P), km = (m) => N(m / 1000, nf1) + ' km';
  const Ao = E.ondas && E.ondas.fechas.length ? ahorroOndas(EF, S, Q, (u) => E.mapa.st.cal.res.get(u), E.ondas, E.mapa.st.layout.destellos, P, E.mapa.st.layout.flujo || {}) : null;
  const Cap = capacidadSlotting(EF, S, Q, P), I = ubicacionIdeal(EF, S, Q, P), Nd = necesidadUbicaciones(EF, S, Q, P);
  v.innerHTML = `
  ${tarjetaPolitica(S)}
  ${selectorFlujo(flujo)}
  <h2 class="separador">1 · ¿Cómo está el slotting hoy?</h2>
  <div class="tarjeta">
    <b>Control de slotting · CEREM</b>
    <p>ABC y demanda diaria de slotting · ${S.art[0]?.ventana===84?'12 semanas de salidas':'90 días de referencia. Vuelva a procesar las salidas con 12 semanas completas para activar el período CEREM.'} Los indicadores históricos de 90 días conservan su período.</p>
    <div class="kpis mini">${[['Propuestas por verificar',Q.tareas.filter(t=>t.verificarDatos).length],['Tareas retenidas',Q.retenidas.length],['Caras sobre capacidad',S.art.reduce((n,a)=>n+a.caras.filter(f=>!f.est&&f.q>f.cap).length,0)],['Posiciones multi-SKU',S.ub.filter(r=>r.pick&&r.skus.size>1).length],['Ubicaciones con tamaño por corregir',S.datos?S.datos.ubicVolDudosa.length:0],['Artículos con volumen dudoso o sin volumen',S.datos?S.datos.itemVolDudoso.length+S.datos.itemSinVol.length:0]].map(([nombre,n])=>`<div class="kpi"><b>${N(n)}</b><br>${nombre}</div>`).join('')}</div>
    <details><summary>Ver restricciones, diferencias y datos pendientes</summary>
    <p>Las propuestas requieren revisión humana. Los atributos de slotting se leen de los maestros. Valide la elegibilidad, la zona de slotting, el seguimiento por LPN, la unidad de demanda, el grupo y las medidas unitarias en centímetros. El ancho, el alto y el largo se evalúan en la orientación registrada.</p>
    <p>WIPS expresa semanas de demanda que caben en picking. Objetivos de referencia en días · aceites 10–12, llantas 7–14, canastillas 14–56 y zona 06, consumo o aseo 1–3. Las salidas cargadas se usan como aproximación a la demanda de picking.</p>
    <div class="envoltura-tabla" style="max-height:310px"><table class="tabla compacta"><thead><tr><th>SKU</th><th>Ubicación</th><th>Revisión</th></tr></thead><tbody>
    ${Q.retenidas.map(t=>`<tr><td>${esc(E.items[t.i].sku)}</td><td>${esc(E.ubic.cod[t.a??t.de]||'—')}</td><td>${esc(t.motivo)}</td></tr>`).join('')}
    ${S.art.flatMap(a=>a.caras.filter(f=>!f.est&&f.q>f.cap).map(f=>`<tr><td>${esc(E.items[a.idx].sku)}</td><td>${esc(E.ubic.cod[f.u])}</td><td>${N(f.q-f.cap)} unidades sobre capacidad</td></tr>`)).join('')}
    ${S.datos?S.datos.itemVolDudoso.map(i=>`<tr><td>${esc(E.items[i].sku)}</td><td>—</td><td>Volumen unitario imposible en el maestro (${N(E.items[i].vol_u,nf1)} cm³ para ${N(E.items[i].peso_u,nf1)} kg): no se usa; corregirlo para que reciba propuestas</td></tr>`).join(''):''}
    ${S.datos?S.datos.itemSinVol.map(i=>`<tr><td>${esc(E.items[i].sku)}</td><td>—</td><td>Sin volumen unitario: solo se le calcula capacidad donde el WMS trae máximo en unidades</td></tr>`).join(''):''}
    ${S.datos?S.datos.ubicVolDudosa.map(u=>`<tr><td>—</td><td>${esc(E.ubic.cod[u])}</td><td>Tamaño por corregir en el maestro: un campo dice ${N(S.ub[u].volWms/1000)} L y las medidas dan ${N(S.ub[u].volDim/1000)} L; las unidades que caben se calculan con el menor</td></tr>`).join(''):''}
    </tbody></table></div></details></div>
  ${tarjetaResumen(I, Cap, c, Ah, Q)}
  ${tarjetaMedallas(T)}
  <h2 class="separador">2 · ¿Qué hay que hacer?</h2>
  <div class="tarjeta"><b>¿Cuántos días debe aguantar cada posición de picking?</b> <span class="nota-mini">Con la cobertura mínima las tareas buscan un destino donde quepan esos días de venta; si no hay, lo dicen en la tarea. Al cambiar un valor, «Recalcular» rehace las tareas y el plan por olas.</span>
    <div class="filtros" style="margin-top:6px">${num('diasCaraMin', 'Cobertura mínima (días)', 1)}${num('diasCaraMax', 'Cobertura máxima (días)', 5)}${num('aprovecha', 'Volumen aprovechable (%)', 5)}${num('capResurt', 'Resurtidos que alcanzo a hacer al día', 10)}${num('velPick', 'Velocidad caminando (m/s)', 0.1)}${num('minResurt', 'Minutos por resurtido', 1)}<button id="sqAplicar">Recalcular</button></div></div>
  <div class="tarjeta"><button id="sqPlanOlas">Descargar plan por olas (Excel)</button> <span class="nota-mini">Para entregar al equipo: surtir → reglas en el WMS → crear picking → ordenar, con ${E.paqFlujos ? 'todos los flujos' : 'todas las áreas'} y los datos cargados hoy, con columnas “Hecho” y “Observación”.</span></div>
  <div class="tarjeta"><h2>Tareas: qué mover, de dónde y a dónde</h2>
    <div class="kpis mini">${Object.entries(TAREAS).map(([t, [nom, por]]) => `<div class="kpi clic ${F.tipos.includes(t) ? 'sel' : ''}" data-tt="${t}" title="${esc(por)}"><span class="t">${nom}</span><span class="v">${N(Q.porTipo[t])}</span></div>`).join('')}</div>
    <div class="filtros"><span class="nota-mini" style="align-self:center">Tareas: clic en una o varias tarjetas de arriba para combinarlas</span><button id="sqTodas">Todas las tareas (${N(Q.tareas.length)})</button>
      <label>Área<select id="sqArea"><option value="">Todas</option>${Q.porArea.map(g => `<option value="${esc(g.area)}">${esc(nomA(g.area))}</option>`).join('')}</select></label>
      <label>Tipo de zona<select id="sqZona"><option value="">Todas</option>${Q.porZona.map(g => `<option>${esc(g.zona)}</option>`).join('')}</select></label>
      <label>Buscar<input id="sqTexto" type="search" placeholder="Artículo, descripción o ubicación"></label>
      <label style="align-self:center"><input type="checkbox" id="sqCorto" style="width:auto"${F.corto ? ' checked' : ''}> Solo destinos que no aguantan ${E.P.diasCaraMin} días (${N(Q.tareas.filter(noAguanta).length)})</label></div>
    <div id="sqTabla"></div>
    <details><summary>¿Cómo se elige el destino?</summary><div class="nota-mini">El destino es la ubicación vacía más cercana ${E.mapa.st.cal && E.mapa.st.cal.origen === 'destello' ? 'a la zona de destelle' : 'a los muelles'}, en la misma área, donde el artículo cabe (lo pesado no sube; una Modula solo se cambia por otra bandeja de Modula). Cada destino se propone una sola vez. No se revisa el tipo de acceso ni la familia del área: valide en piso antes de mover.</div></details></div>
    <h2 class="separador">3 · ¿Qué artículo va dónde?</h2>
  ${tarjetaLista(I)}
  <details class="mas-analisis" id="sqMasAn"${E.filtros.masAn ? ' open' : ''}><summary class="separador">Más análisis: capacidad, necesidad de ubicaciones, tamaño de ubicación, bajada preventiva, ahorro, calidad por área y parámetros</summary>
  ${tarjetaCapacidad(Cap)}
  ${tarjetaNecesidad(Nd)}
  ${tarjetaTamano(tamanoSugerido(EF, S, P))}
  ${tarjetaBajada(bajadaPreventiva(EF, S, Q, P))}
  <div class="tarjeta"><h2>Slotting · calidad, cobertura de las posiciones y tareas</h2>
    <div class="nota-mini">Meta: <b>las ubicaciones oro con los artículos A</b> (los que más líneas de pedido generan) y <b>cada posición de picking con tamaño para aguantar al menos ${P.diasCaraMin} días</b> de venta sin resurtir.
    <b>Cobertura de la posición</b> = capacidad limitada por el máximo WMS, las medidas y el empaque, dividida por la salida diaria. Sin máximo se estima por volumen útil al ${P.aprovecha} %. Si el artículo tiene varias caras, se suman.
    Existencias al ${fechaCorta(m.wms.corte)} · ventas al ${fechaCorta(m.ventas.corte)}. Las medallas salen del plano del Gemelo 3D (cercanía ${E.mapa.st.cal && E.mapa.st.cal.origen === 'destello' ? 'a la zona de destelle' : 'a los muelles'} y ergonomía, cada área por separado).</div>
    <div class="nota-mini" style="margin-top:6px">Los días de cobertura, el volumen aprovechable y los demás supuestos se ajustan arriba, en el paso 2.</div></div>
  <div class="kpis">
    <div class="kpi ${T.medalla === 1 ? 'verde' : T.medalla === 2 ? 'gris' : 'ambar'}"><span class="t">Calidad del slotting · CEDI</span><span class="v">${N(T.score)} / 100 ${medH(T.medalla)}</span><span class="s">50 % A en oro (plata vale la mitad) · 25 % oro sin C ni sin venta · 25 % posiciones de A y B que aguantan el mínimo</span></div>
    <div class="kpi verde"><span class="t">Líneas de artículos A que salen de oro</span><span class="v">${pct(T.lAm[1], T.lA)}</span><span class="s">plata ${pct(T.lAm[2], T.lA)} · bronce o sin calificar ${pct(T.lAm[3] + T.lAm[0], T.lA)} · B y C en la tabla de abajo</span></div>
    <div class="kpi ambar"><span class="t">Ubicaciones oro ocupadas por C o sin venta</span><span class="v">${pct(T.oroCS, T.oroCon)}</span><span class="s">${N(T.oroCS)} de ${N(T.oroCon)} oro con stock · con A: ${pct(T.oroA, T.oroCon)} · plata y bronce en la tabla de abajo</span></div>
    <div class="kpi rojo"><span class="t">Posiciones que no aguantan ${P.diasCaraMin} días</span><span class="v">${N(c.bajo)}</span><span class="s">${N(c.crit)} no aguantan ni 1 día · de ${N(c.n)} posiciones con venta y capacidad medible · mediana ${dD(c.mediana)}</span></div>
    <div class="kpi ${sobra > 0 ? 'rojo' : 'azul'}"><span class="t">Resurtidos de picking al día (estimado)</span><span class="v">${N(c.resurt)}</span><span class="s">${P.capResurt > 0 ? (sobra > 0 ? `<b style="color:#c92a2a">${N(sobra)} más de los ${N(P.capResurt)} que alcanza la operación</b>` : `dentro de los ${N(P.capResurt)} que alcanza la operación`) : 'escriba arriba cuántos alcanza a hacer la operación para compararlo'} · con las posiciones como están hoy</span></div>
    <div class="kpi violeta"><span class="t">Cobertura general del CEDI</span><span class="v">${dD(c.diasPick + c.diasRes)}</span><span class="s">picking ${dD(c.diasPick)} · reserva ${dD(c.diasRes)} · unidades de artículos con venta ÷ ${N(c.ventaDia)} u vendidas al día</span></div>
  </div>
  <div class="tarjeta"><h2>Ahorro estimado si se ejecutan las tareas de reubicación · picking por ondas</h2>
    ${!Ao ? '<div class="nota-mini">Sin ventas diarias para armar las ondas.</div>' : Ao.sinDestello ? '<div class="nota-mini">Falta indicar las zonas de destelle y empaque: Mapa 3D → Distribución física → "Zonas de destelle y empaque".</div>' : `
    <div class="kpis">
      <div class="kpi verde"><span class="t">Menos distancia por visita al destello</span><span class="v">${Ao.pctVis == null ? '—' : N(Ao.pctVis, nf1) + ' %'}</span><span class="s">${N(Ao.mVisHoy, nf1)} → ${N(Ao.mVisDesp, nf1)} m en promedio de la ubicación a su destello · ${N(Ao.visitas / Ao.dias, nf0)} visitas al día</span></div>
      <div class="kpi ambar"><span class="t">Visitas fuera de la zona dorada</span><span class="v">${pct(Ao.ergoHoy, Ao.visitas)} → ${pct(Ao.ergoDesp, Ao.visitas)}</span><span class="s">${N(Ao.ergoHoy / Ao.dias, nf0)} → ${N(Ao.ergoDesp / Ao.dias, nf0)} al día requieren equipo, agacharse o estirarse · desde reserva ${N(Ao.resHoy / Ao.dias, nf0)} → ${N(Ao.resDesp / Ao.dias, nf0)}</span></div>
      <div class="kpi violeta"><span class="t">Horas de resurtido que se ahorran</span><span class="v">${N(Ah.ahorroResHMes, nf1)} h / mes</span><span class="s">${N(Ah.resDia, nf1)} resurtidos menos al día (posiciones más grandes) × ${N(P.minResurt)} min</span></div>
    </div>
    <table class="tabla"><thead><tr><th>Zona de destelle</th><th>Entre áreas</th><th class="num">Artículos</th><th class="num">Visitas / día</th><th class="num">m por visita hoy</th><th class="num">Después</th><th class="num">Ahorro</th></tr></thead><tbody>
      ${Ao.zonas.map(z => `<tr><td>${esc(z.nombre)}${(z.palabras || []).length ? `<br><span class="nota-mini">${esc(z.palabras.join(', '))}</span>` : ''}</td><td>${esc((z.areas || []).join(' y '))}${z.faltan.length ? ` <span class="nota-mini" style="color:#c92a2a">(no está en el plano: ${esc(z.faltan.join(', '))})</span>` : ''}</td>
        <td class="num">${N(z.arts)}</td><td class="num">${N(z.visitas / Ao.dias, nf0)}</td><td class="num">${z.visitas ? N(z.dHoy / z.visitas, nf1) : '—'}</td><td class="num">${z.visitas ? N(z.dDesp / z.visitas, nf1) : '—'}</td><td class="num">${pct(z.dHoy - z.dDesp, z.dHoy)}</td></tr>`).join('')}
    </tbody></table>
    <div class="nota-mini">Cada día con venta (${N(Ao.dias)} días, ${esc(Ao.desde)} a ${esc(Ao.hasta)}) es una onda: un artículo se visita una sola vez por onda aunque lo pidan muchos clientes, en su ubicación principal (la cara de picking con más unidades; sin cara, la reserva).
    La onda se recoge en varios viajes de carro que salen del destelle y vuelven a él, así que el recorrido baja en la medida en que las visitas quedan más cerca del destello. Distancia de cada ubicación: en ángulo recto desde el punto medio entre las áreas del destelle que atiende su área; el mezanine suma su escalera.
    "Después" aplica las ${N(Ah.nTareas)} tareas con destino (A a oro, ampliar, asignar picking, liberar oro, con el intercambio del C). Base: ${N(Ao.visitas)} visitas en 90 d; fuera ${N(Ao.sinPlano)} sin ubicación en el plano (PTL, tránsito) y ${N(Ao.sinZona)} sin zona de destelle.
    <b>Cómo leerlo:</b> el % no depende de la capacidad del carro ni de la productividad; pasarlo a horas exige saber cuántos artículos lleva un carro por viaje. Las medallas se miden hacia el destello que atiende cada área (el de lo que más se pide en ella). No incluye el tiempo de tomar cada artículo (la zona dorada lo baja, pero falta medirlo), ni el de ejecutar los traslados. Las zonas de destelle se cambian en Mapa 3D → Distribución física.</div>`}</div>
  <div class="tarjeta"><h2>Calidad del slotting por área y tipo de zona</h2>
    <div class="filtros"><label>Ver por<select id="sqVer"><option value="az">Área y tipo de zona</option><option value="a">Área</option><option value="z">Tipo de zona</option></select></label><span class="nota-mini">Clic en una fila para ver sus tareas.</span></div>
    <div class="envoltura-tabla"><table class="tabla compacta"><thead><tr><th rowspan="2">Área</th><th rowspan="2">Tipo de zona</th><th rowspan="2">Calificación</th><th rowspan="2" class="num">Con stock / definidas</th><th colspan="4" class="thg">Ubicaciones oro</th><th colspan="3" class="thg">Líneas de artículos A que salen de</th><th colspan="3" class="thg">Cobertura de las posiciones</th><th rowspan="2" class="num">Tareas</th></tr>
      <tr><th class="num">Oro</th><th class="num">con A</th><th class="num">con C / sin venta</th><th class="num">sin stock</th><th class="num">oro</th><th class="num">plata</th><th class="num">bronce</th><th class="num">mediana</th><th class="num">bajo el mínimo</th><th class="num">resurtidos / día</th></tr></thead>
      <tbody>${filas.map(g => filaG(g)).join('')}${filaG(T, true)}</tbody></table></div>
    <div class="nota-mini">“Sin ventas”: área sin salidas o vacía, no se puede calificar. Oro ≥ 75 puntos, plata ≥ 50, bronce por debajo. La cobertura es con la posición llena, no con lo que tiene hoy.</div></div>
  <h2 class="separador">Detalle por artículo, ABC y tipo de estiba</h2><div id="spDetalle"></div></details>`;
  $('#sqVer').value = F.ver; $('#sqArea').value = F.area; $('#sqZona').value = F.zona; $('#sqTexto').value = F.texto;
  const pintar = () => {
    const tx = F.texto.trim().toLowerCase(), cod = (u) => u == null ? '' : E.ubic.cod[u].toLowerCase();
    const L = Q.tareas.filter(t => (!F.tipos.length || F.tipos.includes(t.tipo)) && (!F.area || t.area === F.area) && (!F.zona || t.zona === F.zona) && (!F.corto || noAguanta(t)) && (!tx || E.items[t.i].buscable.includes(tx) || cod(t.de).includes(tx) || cod(t.a).includes(tx)));
    const vis = L.slice(0, F.lim);
    $('#sqTabla').innerHTML = `<div class="envoltura-tabla" style="max-height:70vh"><table class="tabla compacta"><thead><tr><th class="num">#</th><th>Tarea</th><th>Artículo</th><th class="num">Líneas 90 d</th><th class="num">Venta / día</th><th>Qué hacer</th><th class="num">Posición llena aguanta</th><th class="num">Queda en</th><th class="num">Resurtidos / día</th><th>Reserva con más inventario</th></tr></thead><tbody>
      ${vis.map(t => { const it = E.items[t.i]; return `<tr class="clic" data-i="${t.i}"><td class="num">${t.n}</td><td><span class="etq t${t.tipo}">${TAREAS[t.tipo][0]}</span></td><td><b>${esc(it.sku)}</b> <span class="etq abc${t.abc}">${t.abc === 'S' ? 'Sin venta' : t.abc}</span><br><span class="nota-mini">${esc((it.desc || '').slice(0, 46))}</span></td><td class="num">${N(t.l90)}</td><td class="num">${t.media > 0 ? N(t.media, nf1) : '—'}</td>
        <td style="min-width:300px">${fraseTarea(t)}</td><td class="num">${cobH(t.cobAntes)}</td><td class="num">${t.cobDesp != null && t.cobDesp !== t.cobAntes ? cobH(t.cobDesp) : '<span class="sf">igual</span>'}</td><td class="num">${t.resAntes == null ? '—' : N(t.resAntes, nf1)}${t.resDesp != null && Math.abs(t.resDesp - t.resAntes) > 0.05 ? ' → ' + N(t.resDesp, nf1) : ''}</td>
        <td>${t.resU == null ? '<span class="sf">Sin stock en reserva</span>' : `${enlU(t.resU)}<br><span class="nota-mini">${N(t.resQ)} u</span>`}</td></tr>`; }).join('') || '<tr><td colspan="10" class="vacio">Sin tareas con este filtro</td></tr>'}</tbody></table></div>
      <div class="pie-tabla"><span>${N(vis.length)} de ${N(L.length)} tareas, en orden de prioridad${L.length > F.lim ? ' · <span class="enlace" id="sqMas">mostrar 300 más</span>' : ''}</span><button id="sqExp">Exportar las ${N(L.length)} a CSV</button></div>`;
    $('#sqTabla').querySelectorAll('tr.clic').forEach(tr => tr.onclick = () => abrirItem(+tr.dataset.i)); enlazarUbic($('#sqTabla'));
    const mas = $('#sqMas'); if (mas) mas.onclick = () => { F.lim += 300; pintar(); };
    $('#sqExp').onclick = () => exportarTareas(L);
    v.querySelectorAll('[data-tt]').forEach(el => el.classList.toggle('sel', F.tipos.includes(el.dataset.tt)));
  };
  const cambio = () => { F.lim = 100; pintar(); };
  $('#sqVer').onchange = e => { F.ver = e.target.value; vSlotting(); };
  $('#sqTodas').onclick = () => { F.tipos = []; cambio(); }; $('#sqArea').onchange = e => { F.area = e.target.value; cambio(); }; $('#sqZona').onchange = e => { F.zona = e.target.value; cambio(); };
  $('#sqCorto').onchange = e => { F.corto = e.target.checked; cambio(); };
  $('#sqTexto').oninput = e => { F.texto = e.target.value; clearTimeout(vSlotting.t2); vSlotting.t2 = setTimeout(cambio, 200); };
  v.querySelectorAll('[data-tt]').forEach(el => el.onclick = () => { const k = el.dataset.tt; F.tipos = F.tipos.includes(k) ? F.tipos.filter(x => x !== k) : [...F.tipos, k]; cambio(); $('#sqTabla').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); });
  v.querySelectorAll('tr[data-ga].clic').forEach(el => el.onclick = () => { F.area = el.dataset.ga === 'Todas' ? '' : el.dataset.ga; F.zona = el.dataset.gz === 'Todas' ? '' : el.dataset.gz; $('#sqArea').value = F.area; $('#sqZona').value = F.zona; cambio(); $('#sqTabla').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); });
  $('#sqMasAn').ontoggle = (e) => { E.filtros.masAn = e.target.open; };
  enlazarIdeal(I); enlazarPolitica(); enlazarBajada(bajadaPreventiva(EF, S, Q, P)); enlazarTamano(tamanoSugerido(EF, S, P)); enlazarNecesidad(Nd);
  const sf = $('#sqFlujo'); if (sf) sf.onchange = () => { E.flujoSlot = sf.value; vSlotting(); };
  $('#sqAplicar').onclick = () => { for (const id of ['diasCaraMin', 'diasCaraMax', 'aprovecha', 'capResurt', 'velPick', 'minResurt']) { const x = +$('#sq_' + id).value; if (x > 0 || (id === 'capResurt' && x === 0)) E.P[id] = x; }
    localStorage.setItem('cedi.params', JSON.stringify(E.P)); recalcular(); E.mapa.refrescarColores(); vSlotting(); };
  pintar(); vSlottingDetalle();
}
function exportarTareas(L) {
  const q = (x) => { if (x == null) return ''; const s = String(x); return /[";\n]/.test(s) && !s.startsWith('="') ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const cu = (u) => u == null ? '' : `="${E.ubic.cod[u]}"`, n1 = (x) => x == null ? '' : String(Math.round(x * 10) / 10).replace('.', ',');
  const lin = ['Prioridad;Tarea;Artículo;Descripción;ABC;Líneas 90 d;Venta por día;De ubicación;Medalla origen;A ubicación;Medalla destino;Intercambio;Cantidad;Capacidad hoy (u);Capacidad después (u);Posición llena aguanta (d);Queda en (d);Stock de picking hoy (d);Resurtidos por día;Resurtidos por día después;Reserva con más inventario;Unidades en esa reserva;Área;Tipo de zona;Qué hacer'];
  for (const t of L) { const it = E.items[t.i];
    lin.push([t.n, TAREAS[t.tipo][0], `="${it.sku}"`, it.desc, t.abc, t.l90, n1(t.media), cu(t.de), t.de == null ? '' : NOM_MED[t.medAntes || 0], cu(t.a), t.a == null ? '' : NOM_MED[t.medDesp || 0], t.swap ? 'Sí' : '', t.q, t.capAntes, t.capDesp, n1(t.cobAntes), n1(t.cobDesp), n1(t.hoy), n1(t.resAntes), n1(t.resDesp), cu(t.resU), t.resQ || '', t.area, t.zona, fraseTarea(t, false)].map(q).join(';')); }
  lin.push('', `Cobertura mínima ${E.P.diasCaraMin} d; volumen aprovechable ${E.P.aprovecha} %. Corte WMS ${E.meta.wms.corte}; ventas ${E.meta.ventas.corte}.`);
  const bl = new Blob(['﻿' + lin.join('\r\n')], { type: 'text/csv;charset=utf-8' }), a = document.createElement('a');
  a.href = URL.createObjectURL(bl); a.download = `tareas_slotting_${E.meta.wms.corte}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ------------------------------------------------------------------ slotting: detalle por artículo
function vSlottingDetalle() {
  const v = $('#spDetalle'), S = E.slot, P = E.P, m = E.meta, F = E.filtros.slot || (E.filtros.slot = { rec: '', abc: '', zona: '', texto: '', estiba: '' });
  const k = S.kpi, pct = (a, b) => b ? N(100 * a / b, nf1) + ' %' : '—';
  const num = (id, t, paso) => `<label>${t}<input type="number" id="sp_${id}" value="${P[id]}" step="${paso}" style="width:90px"></label>`;
  const filasM = S.matriz.filter(x => !F.zona || x.zona === F.zona);
  const abcRes = CLASES_ABC.map(c => { const a = S.art.filter(x => x.abc === c); return { c, n: a.length, l: a.reduce((s, x) => s + (E.items[x.idx].l90 || 0), 0),
    qp: a.reduce((s, x) => s + x.qPick, 0), qd: a.reduce((s, x) => s + x.qDorada, 0), qr: a.reduce((s, x) => s + x.qRes, 0) }; });
  v.innerHTML = `
  <div class="tarjeta"><h2>Reglas y parámetros del detalle</h2>
    <div class="nota-mini">Reglas aplicadas: <b>ABC por frecuencia de picking</b> (líneas de pedido, no unidades) → los A van a la <b>zona dorada</b> (según SST, de la rodilla ${P.rodilla} m al hombro ${P.hombro} m; Modula cuenta como dorada porque trae la bandeja al operario); los C y sin venta la liberan; lo <b>pesado abajo</b>; la <b>cara de picking</b> dimensionada en días de venta; <b>uniproducto</b> para los A; y el <b>contenedor ajustado al volumen</b> (cuarto, quinto, canasta). Zonas: ${ZONAS_PICKING.join(', ')} son picking; Almacenamiento, Reabastos y Respaldo son reserva.
    Frecuencia = líneas de salida de los 90 días al ${fechaCorta(m.ventas.corte)}; existencias del WMS al ${fechaCorta(m.wms.corte)}; peso y volumen unitarios del ERP al ${fechaCorta(m.erp && m.erp.corte)}.</div>
    <div class="filtros" style="margin-top:8px">${num('abcA', 'A hasta % de líneas', 1)}${num('abcB', 'B hasta % de líneas', 1)}${num('rodilla', 'Rodilla (m)', 0.05)}${num('hombro', 'Hombro (m)', 0.05)}${num('pesoPesado', 'Pesado desde (kg/u)', 1)}${num('maxUbicPicking', 'Máx. ubic. picking por artículo', 1)}${num('llenadoMin', 'Llenado mínimo estiba (%)', 1)}<button id="spAplicar">Recalcular</button></div>
    ${tablaBandas()}
    <div class="nota-mini">Parámetros de trabajo, no política aprobada. La altura de cada ubicación se estima como (nivel − 1) × alto del maestro.</div></div>
  <div class="kpis">
    <div class="kpi verde"><span class="t">Picks desde zona dorada</span><span class="v">${N(k.pctPicksDorada, nf1)} %</span><span class="s">de ${N(k.lineas90)} líneas de 90 d, artículos con stock a la altura de la mano</span></div>
    <div class="kpi rojo"><span class="t">Picks sin stock en picking</span><span class="v">${N(k.pctPicksSinPicking, nf1)} %</span><span class="s">líneas de artículos que solo están en reserva u otras zonas</span></div>
    <div class="kpi ambar"><span class="t">Zona dorada ocupada por C / sin venta</span><span class="v">${pct(k.doradaConCS, k.doradaOcupadas)}</span><span class="s">${N(k.doradaConCS)} de ${N(k.doradaOcupadas)} posiciones doradas con stock</span></div>
    <div class="kpi violeta"><span class="t">Ubicaciones de picking multiproducto</span><span class="v">${pct(k.pickMulti, k.pickUbic)}</span><span class="s">${N(k.pickMulti)} de ${N(k.pickUbic)} con stock</span></div>
    ${Object.entries(RECS).map(([c, [t]]) => `<div class="kpi clic" data-rec="${c}"><span class="t">${t}</span><span class="v">${N(k.porRec[c])}</span><span class="s">artículos · clic para listarlos</span></div>`).join('')}
  </div>
  <div class="dos">
    <div class="tarjeta"><h2>ABC por frecuencia y dónde está cada clase</h2><table class="tabla"><thead><tr><th>Clase</th><th class="num">Artículos</th><th class="num">% líneas</th><th class="num">Unidades en picking</th><th class="num">de ellas en zona dorada</th><th class="num">Unidades en reserva</th></tr></thead><tbody>
      ${abcRes.map(r => `<tr class="clic" data-abc="${r.c}"><td><span class="etq abc${r.c}">${esc(NOM_ABC[r.c])}</span></td><td class="num">${N(r.n)}</td><td class="num">${r.c === 'F' || r.c === 'P' ? '—' : pct(r.l, S.totL)}</td><td class="num">${N(r.qp)}</td><td class="num">${pct(r.qd, r.qp)}</td><td class="num">${N(r.qr)}</td></tr>`).join('')}</tbody></table>
      <div class="nota-mini">Un buen slotting tiene los A casi 100 % en zona dorada y pocas unidades C / sin venta ocupándola.</div></div>
    <div class="tarjeta"><h2>Zona × tipo de estiba · uniproducto y multiproducto</h2>
      <div class="filtros"><label>Zona<select id="spZona"><option value="">Todas</option>${[...new Set(S.matriz.map(x => x.zona))].map(z => `<option>${esc(z)}</option>`).join('')}</select></label></div>
      <div class="envoltura-tabla" style="max-height:360px"><table class="tabla compacta"><thead><tr><th>Zona</th><th>Tipo de estiba</th><th class="num">Definidas</th><th class="num">Ocupadas</th><th class="num">Uniproducto</th><th class="num">Multiproducto</th><th class="num">Artículos distintos</th><th class="num">Unidades</th><th class="num">% u. A</th><th class="num">% u. C+sin venta</th><th class="num">Llenado mediano</th></tr></thead><tbody>
      ${filasM.map(x => { const qa = x.qAbc; return `<tr class="clic" data-zona="${esc(x.zona)}" data-estiba="${esc(x.estiba)}"><td>${esc(x.zona)}</td><td>${esc(x.estiba)}</td><td class="num">${N(x.def)}</td><td class="num">${pct(x.con, x.def)}</td><td class="num">${N(x.uni)}</td><td class="num">${N(x.multi)}</td><td class="num">${N(x.nRefs)}</td><td class="num">${N(x.q)}</td><td class="num">${pct(qa.A, x.q)}</td><td class="num">${pct(qa.C + qa.S, x.q)}</td><td class="num">${x.llenMed == null ? '—' : N(x.llenMed, nf0) + ' %'}</td></tr>`; }).join('')}</tbody></table></div>
      <div class="nota-mini">Llenado = volumen ERP de lo guardado ÷ ancho × largo × alto del maestro. Clic en una fila para ver sus artículos.</div></div>
  </div>
  <div class="filtros">
    <label>Recomendación<select id="spRec"><option value="">Todas las que requieren cambio</option>${Object.entries(RECS).map(([c, [t]]) => `<option value="${c}">${t}</option>`).join('')}<option value="NINGUNA">Sin cambio</option><option value="TODOS">Todos los artículos</option></select></label>
    <label>Clase ABC<select id="spAbc"><option value="">Todas</option>${CLASES_ABC.map(c => `<option value="${c}">${esc(NOM_ABC[c])}</option>`).join('')}</select></label>
    <label>Buscar<input id="spTexto" type="search" placeholder="Artículo o descripción"></label>
    ${F.estiba ? `<span class="chip-linea">Zona ${esc(F.zona)} · ${esc(F.estiba)} <button id="spQuitar">Quitar</button></span>` : ''}
  </div><div id="spTabla"></div>`;
  $('#spZona').value = F.zona; $('#spRec').value = F.rec; $('#spAbc').value = F.abc; $('#spTexto').value = F.texto;
  const enCelda = (a) => !F.estiba || E.detPorItem[a.idx].some(d => { const r = S.ub[E.det.u[d]]; return r.zona === F.zona && r.estiba === F.estiba; });
  const pintar = () => { const t = F.texto.trim().toLowerCase();
    const filas = E.items.filter(it => { const a = it.sl;
      if (F.rec !== 'TODOS' && (F.rec === 'NINGUNA' ? a.rec : F.rec ? !a.recs.some(r => r.k === F.rec) : !a.rec)) return false;
      return (!F.abc || a.abc === F.abc) && (!F.zona || a.zonas.has(F.zona)) && enCelda(a) && (!t || it.buscable.includes(t)); });
    tabla($('#spTabla'), { cols: ['sku', 'desc', 'abc', 'rec', 'recr', 'l90', 'm90', 'peso', 'qpick', 'cappick', 'dcap', 'dcara', 'resd', 'qres', 'ubpick', 'pdor', 'multi', 'exist'], filas, orden: 'rec', nombre: 'slotting' }); };
  for (const [id, key] of [['spRec', 'rec'], ['spAbc', 'abc']]) $('#' + id).onchange = e => { F[key] = e.target.value; pintar(); };
  $('#spZona').onchange = e => { F.zona = e.target.value; F.estiba = ''; vSlottingDetalle(); };
  $('#spTexto').oninput = e => { F.texto = e.target.value; clearTimeout(vSlottingDetalle.t); vSlottingDetalle.t = setTimeout(pintar, 200); };
  $('#spAplicar').onclick = () => { for (const id of Object.keys(P_SLOT)) { const c = $('#sp_' + id); if (!c) continue; const x = +c.value; if (x > 0) E.P[id] = x; }
    { const B = {}; document.querySelectorAll('[data-banda]').forEach(i => { if (+i.value > 0) (B[i.dataset.banda] = B[i.dataset.banda] || {})[i.dataset.k] = +i.value; }); if (Object.keys(B).length) E.P.bandas = B; else delete E.P.bandas; } localStorage.setItem('cedi.params', JSON.stringify(E.P)); E.mapa.recalificar(); recalcular(); E.mapa.refrescarColores(); vSlotting(); };
  v.querySelectorAll('[data-rec]').forEach(el => el.onclick = () => { F.rec = el.dataset.rec; F.abc = ''; vSlottingDetalle(); $('#spTabla').scrollIntoView({ behavior: 'smooth' }); });
  v.querySelectorAll('tr[data-abc]').forEach(el => el.onclick = () => { F.abc = el.dataset.abc; F.rec = 'TODOS'; F.estiba = ''; F.zona = ''; vSlottingDetalle(); $('#spTabla').scrollIntoView({ behavior: 'smooth' }); });
  v.querySelectorAll('tr[data-estiba]').forEach(el => el.onclick = () => { F.zona = el.dataset.zona; F.estiba = el.dataset.estiba; F.rec = 'TODOS'; F.abc = ''; vSlottingDetalle(); $('#spTabla').scrollIntoView({ behavior: 'smooth' }); });
  const q = $('#spQuitar'); if (q) q.onclick = () => { F.estiba = ''; vSlottingDetalle(); };
  pintar();
}

function filaTraslados(T, un) {
  if (!T) return '';
  const uns = [...new Set(T.archivos.flatMap(a => a.unidades_negocio))].join(', ');
  const nota = T.lineas_ventana ? `Suman ${N(T.unidades_90d)} u a la demanda de 90 d (ventas: ${N(T.ventas_90d)} u). Envíos leídos: ${fechaCorta(T.desde)} – ${fechaCorta(T.hasta)}; si el archivo no cubre toda la ventana, la demanda queda corta.`
    : T.archivos.length ? `No suman: no hay envíos de ${un} hasta el corte de ventas (los archivos traen ${uns || 'ninguna UN'}).` : 'No suman: no hay archivos de traslados leídos.';
  return `<tr><td>Traslados (demanda)</td><td>${T.archivos.length} archivo(s)</td><td>${fechaCorta(T.hasta)}</td><td>—</td><td>${esc(nota)}</td></tr>`;
}

async function vFuentes() {
  const m = E.meta, V = m.ventas, v = $('#v-fuentes'), cu = m.calidad.ubicaciones;
  const st = await fetch('/api/estado').then(r => r.json()).catch(() => ({}));
  const fila = (t, x) => `<div><span>${t}</span>${x}</div>`;
  v.innerHTML = `
  <div class="tarjeta"><h2>Datos cargados</h2><div class="pares">
    ${fila('Procesados en este navegador', esc(m.generado))}${fila('Bodega', esc(m.unidad_negocio))}</div>
    <div class="nota-mini">Los archivos se leyeron en este equipo y no se subieron a ningún servidor. Para actualizar, use <b>Conectar fuentes…</b> con los archivos nuevos.</div></div>
  <div class="tarjeta"><h2>Cortes por fuente</h2><table class="tabla"><thead><tr><th>Fuente</th><th>Archivo utilizado</th><th>Corte</th><th>Rezago</th><th>Evidencia del corte</th></tr></thead><tbody>
    <tr><td>WMS (existencias físicas)</td><td>${esc(m.wms.archivo)}</td><td>${fechaCorta(m.wms.corte)}</td><td>${m.wms.rezago_dias} d</td><td>${esc(m.wms.evidencia_corte)}</td></tr>
    <tr><td>ERP (cantidad y valor contable)</td><td>${m.erp ? esc(m.erp.archivo) : '—'}</td><td>${m.erp ? fechaCorta(m.erp.corte) : '—'}</td><td>${m.erp ? m.erp.rezago_dias + ' d' : '—'}</td><td>${m.erp ? esc(m.erp.evidencia_corte) : 'Sin contable legible'}</td></tr>
    <tr><td>Ventas (demanda)</td><td>${V.archivos.filter(a => a.dias_usados > 0).length} archivos</td><td>${fechaCorta(V.corte)}</td><td>${V.rezago_dias} d</td><td>Fecha más reciente con salidas</td></tr>
    ${filaTraslados(V.traslados, m.unidad_negocio)}
    <tr><td>Maestro de ubicaciones</td><td>${esc(m.maestro.archivo || '—')}</td><td>${m.maestro.fecha ? fechaCorta(m.maestro.fecha) : '—'}</td><td>${m.maestro.rezago_dias != null ? m.maestro.rezago_dias + ' d' : '—'}</td><td>${esc(m.maestro.nota || '')} Fecha: la del nombre del archivo o la de cuando se guardó.</td></tr>
    ${m.reabasto ? `<tr><td>Slotting del WMS (reabastecimiento)</td><td>${esc(m.reabasto.archivo)}</td><td>${m.reabasto.fecha ? fechaCorta(m.reabasto.fecha) : '—'}</td><td>${m.reabasto.rezago_dias != null ? m.reabasto.rezago_dias + ' d' : '—'}</td><td>${N(m.reabasto.usadas)} de ${N(m.reabasto.filas)} filas usadas. Fecha: la del nombre del archivo o la de cuando se guardó.</td></tr>` : ''}</tbody></table>
    <div class="nota alerta">Los tres cortes son distintos: la comparación WMS–ERP <b>no</b> es una conciliación del mismo día.</div></div>
  <div class="tarjeta"><h2>Ventas: archivos, periodos y superposición</h2>
    <div class="pares">${fila('Cobertura continua hasta el corte', `${fechaCorta(V.bloque_continuo_desde)} – ${fechaCorta(V.corte)} (${V.dias_bloque_continuo} d)`)}${fila('Intervalos cubiertos', V.intervalos_cubiertos.map(i => fechaCorta(i[0]) + '–' + fechaCorta(i[1])).join(' · '))}
    ${fila('Días presentes en más de un archivo', N(V.solape.dias_en_mas_de_un_archivo))}${fila('Líneas descartadas por superposición', N(V.solape.lineas_descartadas_por_solape))}</div>
    <div class="nota">${esc(V.clave_deduplicacion)}</div><div class="nota-mini">${esc(V.unidad)}</div>
    <div class="envoltura-tabla" style="max-height:300px"><table class="tabla"><thead><tr><th>Archivo</th><th>Fechas internas</th><th class="num">Filas</th><th class="num">Duplicadas exactas</th><th class="num">Días usados</th><th class="num">Líneas usadas</th><th>Nota</th></tr></thead><tbody>
    ${V.archivos.map(a => `<tr><td>${esc(a.archivo)}</td><td>${a.min_fecha ? fechaCorta(a.min_fecha) + ' – ' + fechaCorta(a.max_fecha) : '—'}</td><td class="num">${N(a.filas)}</td><td class="num">${N(a.duplicadas_exactas)}</td><td class="num">${N(a.dias_usados)}</td><td class="num">${N(a.lineas_usadas)}</td><td>${esc(a.nota || '')}</td></tr>`).join('')}</tbody></table></div>

    ${V.evidencia_historica ? `<div class="nota-mini">Evidencia histórica: ${esc(V.evidencia_historica.nota)} Mejora la fecha de última venta de ${N(V.evidencia_historica.articulos_con_fecha_mejorada)} artículos.</div>` : ''}</div>
  <div class="dos"><div class="tarjeta"><h2>ERP: consistencia del valor</h2>${m.erp ? `<div class="pares">
    ${fila('Artículos en el contable', N(m.erp.resumen.articulos_contable))}${fila('Valor total del contable', N(m.erp.resumen.valor_total_contable))}${fila('Valor de artículos con existencia WMS', N(m.erp.resumen.valor_articulos_con_existencia_wms))}
    ${fila('Con saldo ERP y sin existencia WMS', `${N(m.erp.resumen.articulos_con_saldo_sin_wms)} art. · ${N(m.erp.resumen.valor_con_saldo_sin_wms)}`)}
    ${fila('Total libros = disp + reserv + restr', N(100 * m.erp.consistencia.total_igual_disp_mas_reserv_mas_restr, nf2) + '% de filas')}${fila('Valor = Total libros × Coste Uni', N(100 * m.erp.consistencia.valor_igual_total_por_costo, nf2) + '% de filas')}
    ${fila('Valores negativos', N(m.erp.consistencia.valores_negativos))}${fila('Moneda', esc(m.erp.moneda))}</div>
    <div class="nota-mini">Campo de valor: ${esc(m.erp.campo_valor)}. El valor se toma una vez por artículo y nunca se reparte ni se suma por ubicación o LPN. Unidades de medida con saldo: ${esc(JSON.stringify(m.erp.resumen.um))}.</div>` : '<p class="vacio">Sin contable legible.</p>'}</div>
    <div class="tarjeta"><h2>Ubicaciones</h2><div class="pares">
    ${fila('Maestro: ubicaciones', N(cu.maestro_total))}${fila('Maestro: código con el formato de la bodega', N(cu.maestro_codigo_valido))}${fila('Maestro: excepciones de formato', N(cu.maestro_excepciones))}
    ${fila('WMS: ubicaciones con stock', N(cu.wms_con_stock))}${fila('WMS: código válido', N(cu.wms_codigo_valido))}${fila('WMS: excepciones (sin coordenadas)', N(cu.wms_excepciones))}
    ${fila('Definidas y sin stock (vacías)', N(cu.maestro_validas_sin_stock))}${fila('Con stock y no definidas en el maestro', N(cu.wms_no_en_maestro))}</div>
    ${(m.calidad.slotting.zonasRecogida || []).length ? `<h3>Zona de recogida → zona del slotting</h3><div class="nota-mini">Reserva = zona de recogida con alguna de estas palabras: ${esc((m.calidad.slotting.palabrasReserva || []).join(', '))} (se cambian en Conectar fuentes → Ubicaciones).</div>
    <div class="envoltura-tabla" style="max-height:220px"><table class="tabla compacta"><thead><tr><th>Zona de recogida del archivo</th><th>Queda como</th><th class="num">Ubicaciones</th></tr></thead><tbody>
    ${m.calidad.slotting.zonasRecogida.map(x => `<tr><td>${esc(x.zona_rec)}</td><td><b>${esc(x.zona)}</b></td><td class="num">${N(x.ubicaciones)}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <h3>Excepciones de formato con existencia (no se dibujan)</h3><div class="envoltura-tabla" style="max-height:220px"><table class="tabla"><thead><tr><th>Prefijo</th><th class="num">Ubicaciones</th><th class="num">Partidas</th><th class="num">Unidades</th></tr></thead><tbody>
    ${m.calidad.excepciones_por_prefijo.map(x => `<tr><td>${esc(x.prefijo)}</td><td class="num">${N(x.ubicaciones)}</td><td class="num">${N(x.partidas)}</td><td class="num">${N(x.unidades)}</td></tr>`).join('')}</tbody></table></div></div></div>`;
}

// ------------------------------------------------------------------ detalle de artículo
export async function abrirItem(i) {
  const it = E.items[i], m = E.meta, c = $('#cajonCuerpo'), P = E.P;
  const ds = E.detPorItem[i].slice().sort((a, b) => (E.det.ed[b] ?? -1) - (E.det.ed[a] ?? -1));
  const par = (t, x) => `<div><span>${t}</span>${x}</div>`;
  const esM = it.clase === 'M';
  const colores = ['#2b8a3e', '#94d82d', '#fab005', '#e8590c', '#c92a2a'];
  c.innerHTML = `<h2>${esc(it.sku)} <span class="etq ${it.clase}">${CLASES[it.clase]}</span></h2><div>${esc(it.desc || '')}</div>
  <div class="nota"><b>${esc(it.accion)}.</b> ${esc(it.razon)}</div><div>${etiquetas(it)}</div>
  <h3>Existencia WMS · corte ${fechaCorta(m.wms.corte)}</h3><div class="pares">${par('Total', N(it.exist) + ' u')}${par('Disponible', N(it.q_disp) + ' u')}${par('Recogido', N(it.q_recog))}${par('Restringido', N(it.q_rest))}${par('Carga', N(it.q_carga))}${par('Por caducar', N(it.q_caduc))}${par('Área no vendible', N(it.q_novend))}${par('En retención', N(it.q_retenido))}${par('Ubicaciones', N(it.n_ubic))}${par('Partidas', N(it.n_part))}</div>
  <h3>Demanda · corte ${fechaCorta(m.ventas.corte)}</h3>
  ${esM ? `<div class="pares">${par('Demanda 30 d', celdaVenta(it, it.v30))}${par('Demanda 90 d', celdaVenta(it, it.v90))}${par('Media diaria 30 d', celdaVenta(it, it.m30, nf2))}${par('Media diaria 90 d', celdaVenta(it, it.m90, nf2))}${par('30 d vs 30 anteriores', celdaTend(it) + ` <span class="nota-mini">(${N(it.v30)} vs ${N(it.vprev30)})</span>`)}${par('Cobertura', celdaCob(it))}${par('Última salida observada', it.ult_venta ? fechaCorta(it.ult_venta) + ` · ${N(it.diasSinVenta)} d` : 'Ninguna en los archivos')}${par('Fuente de esa fecha', esc(it.ult_fuente || '—'))}</div><div id="cjSerie" class="nota-mini">Cargando serie diaria…</div>`
      : `<div class="nota alerta">Sin archivos de salidas: ventas, medias y cobertura no se calculan.</div>`}
  <h3>Contable ERP ${m.erp ? '· corte ' + fechaCorta(m.erp.corte) : ''}</h3>
  ${it.valor != null ? `<div class="pares">${par('Total libros', N(it.erp_total))}${par('Saldo disponible', N(it.erp_disp))}${par('Saldo reservado', N(it.erp_reserv))}${par('Saldo restringido', N(it.erp_restr))}${par('Coste unitario', N(it.costo, nf2))}${par('Valor contable', N(it.valor))}${par('Familia', esc(it.fam || '—'))}${par('Tipo Utlz', esc(it.tipo_utlz || '—'))}${par('Sublínea', esc(it.sublinea || '—'))}${par('Marca', esc(it.marca || '—'))}${par('Alta en ERP', fechaCorta(it.f_alta))}${par('Diferencia WMS − ERP', N(it.exist - it.erp_total) + ' u <span class="nota-mini">(cortes distintos)</span>')}</div>
    <div class="nota-mini">El valor corresponde al artículo completo según libros; no se reparte por ubicación. Moneda no identificada en la fuente.</div>` : '<p class="vacio">El artículo no aparece en el contable.</p>'}
  <h3>Slotting</h3><div class="pares">${par('Clase ABC (frecuencia)', esc(NOM_ABC[it.abc]))}${par('Líneas de salida 90 d', it.clase === 'M' ? N(it.l90) : '—')}${par('Peso / volumen unitario', `${N(it.peso_u, nf2)} kg · ${N(it.vol_u)} cm³`)}${par('U. en picking · reserva', `${N(it.sl.qPick)} · ${N(it.sl.qRes)}`)}${par('% de picking en zona dorada', it.sl.pctDorada == null ? '—' : N(it.sl.pctDorada, nf0) + ' %')}${par('Stock de picking hoy alcanza para', dD(it.sl.diasCara))}${par('Capacidad de sus posiciones de picking', it.sl.caras.length ? N(it.sl.capPick) + ' u en ' + it.sl.caras.length + (it.sl.caras.length > 1 ? ' posiciones' : ' posición') + (it.sl.capEst ? ' <span class="nota-mini">(parte sin medidas: se toma lo que hay)</span>' : '') : '—')}${par('Posición llena aguanta', cobH(it.sl.diasCap))}${par('Resurtidos al día', it.sl.resurt == null ? '—' : N(it.sl.resurt, nf2))}${par('Reserva con más inventario', it.sl.resU == null ? 'Sin stock en reserva' : enlU(it.sl.resU) + ' · ' + N(it.sl.resQ) + ' u')}</div>
  ${(() => { const Q = calidad(), ts = Q && Q.porItem.get(i); return ts ? `<div class="decision"><b>Tareas:</b><br>${ts.map(t => `<b>#${t.n} ${TAREAS[t.tipo][0]}.</b> ${fraseTarea(t)}`).join('<br>')}</div>` : ''; })()}
  ${it.sl.recs.length ? `<div class="decision">${it.sl.recs.map(r => `<b>${RECS[r.k][0]}:</b> ${esc(RECS[r.k][1])}`).join('<br>')}</div>` : '<div class="nota-mini">Sin cambios de slotting sugeridos con los parámetros actuales.</div>'}
  <h3>Antigüedad de las existencias</h3><div class="pares">${par('Edad máxima', N(it.edad_max) + ' d')}${par('Edad mínima', N(it.edad_min) + ' d')}${par('Promedio ponderado', N(it.edad_prom, nf0) + ' d')}${par(`Unidades ≥ ${P.umbralAntig} d`, N(it.qAnt))}${par('Con FIFO como alternativa', N(it.q_fifo) + ' u')}${par('Con fecha de caducidad', it.q_cad ? `${N(it.q_cad)} u · ${it.venc_min < 0 ? 'vencido hace ' + N(-it.venc_min) + ' d' : 'vence en ' + N(it.venc_min) + ' d'}` : 'Sin control de caducidad')}${par('Vencidas al corte', N(it.q_vencido) + ' u')}${par('Último movimiento', it.mov_min == null ? '—' : 'hace ' + N(it.mov_min) + ' d')}${par('Días de inventario', it.diasInv == null ? '—' : N(it.diasInv, nf0) + ' d')}${par('Sin fecha válida', N(it.q_sin_fecha) + ' u')}</div>
  ${barras(m.rangos_edad.map((t, k) => ({ t: t + ' d', v: it['r' + k], c: colores[k] })), it.exist)}
  <h3>Partidas por ubicación (${N(ds.length)}) <span class="enlace" id="cjMapa">Ver todas en el mapa 3D</span></h3>
  <div class="envoltura-tabla" style="max-height:340px"><table class="tabla compacta"><thead><tr><th>Ubicación</th><th>Zona · estiba</th><th>LPN</th><th class="num">Cantidad</th><th>Estado</th><th class="num">Edad (d)</th><th>Base</th></tr></thead><tbody>
  ${ds.slice(0, 400).map(d => `<tr><td><span class="enlace" data-u="${esc(E.ubic.cod[E.det.u[d]])}">${esc(E.ubic.cod[E.det.u[d]])}</span></td><td class="nota-mini">${esc(E.slot.ub[E.det.u[d]].zona)}${E.slot.ub[E.det.u[d]].dorada ? ' · dorada' : ''}<br>${esc(E.slot.ub[E.det.u[d]].estiba)}</td><td>${esc(E.det.l[d])}</td><td class="num">${N(E.det.q[d])}</td><td>${esc(m.estados[E.det.e[d]])}${E.det.r[d] ? ' · retención' : ''}</td><td class="num">${N(E.det.ed[d])}</td><td>${['Recepción', 'FIFO (alternativa)', 'Sin fecha válida'][E.det.b[d]]}${E.det.f[d] ? ' ' + fechaCorta(E.det.f[d]) : ''}</td></tr>`).join('')}</tbody></table></div>
  ${ds.length > 400 ? `<div class="nota-mini">Se muestran las 400 partidas más antiguas de ${N(ds.length)}.</div>` : ''}`;
  $('#cajon').hidden = false;
  $('#cjMapa').onclick = () => { $('#cajon').hidden = true; ir('mapa'); E.mapa.resaltarItem(i); };
  enlazarUbic(c);
  c.querySelectorAll('[data-u]').forEach(a => a.onclick = () => { $('#cajon').hidden = true; ir('mapa'); E.mapa.irAUbic(a.dataset.u); });
  if (esM) {
    const s = await fetch('/api/ventas?sku=' + encodeURIComponent(it.sku)).then(r => r.json()).catch(() => ({ serie: [] }));
    const fin = Date.parse(m.ventas.corte), mapa = new Map(s.serie), serie = [];
    for (let k = 89; k >= 0; k--) { const f = new Date(fin - k * 864e5).toISOString().slice(0, 10); serie.push([f, mapa.get(f) || 0]); }
    const cj = $('#cjSerie'); if (cj) cj.innerHTML = 'Demanda diaria (ventas + traslados), últimos 90 días calendario:' + lineaSvg(serie, { alto: 90 });
  }
}

// ------------------------------------------------------------------ navegación y arranque
let mostrarLab;
const VISTAS = { laboratorio: () => mostrarLab(), ddmrp: () => E.ddmrp.mostrar(), slotting: vSlotting, resumen: vResumen, acciones: vAcciones, demanda: vDemanda, antiguedad: vAntiguedad, estados: vEstados, fuentes: vFuentes, mapa: () => E.mapa.mostrar() };
export function ir(v) {
  if(v!=='mapa' && E.mapa?.st.caminata?.activo) E.mapa.st.caminata.salir();
  E.vista = v;
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('activa', b.dataset.v === v));
  document.querySelectorAll('.vista').forEach(s => s.hidden = s.id !== 'v-' + v);
  return VISTAS[v]();
}

function parametros() {
  const d = $('#dlgParams'), campos = { pObjetivo: 'diasObjetivo', pBaja: 'umbralBaja', pSobre: 'umbralSobre', pAntig: 'umbralAntig', pVentana: 'ventanaSinVenta' };
  const llenar = (P) => { for (const [id, k] of Object.entries(campos)) $('#' + id).value = P[k]; $('#pBase').value = P.baseMedia; };
  $('#btnParams').onclick = () => { llenar(E.P); d.showModal(); };
  $('#pDef').onclick = () => llenar(P_DEF);
  d.addEventListener('close', () => {
    if (d.returnValue !== 'ok') return;
    for (const [id, k] of Object.entries(campos)) { const v = +$('#' + id).value; if (v > 0) E.P[k] = v; }
    E.P.baseMedia = $('#pBase').value;
    localStorage.setItem('cedi.params', JSON.stringify(E.P));
    recalcular(); E.mapa.refrescarColores(); ir(E.vista);
  });
}

async function vigilarEstado() {
  try {
    const st = await fetch('/api/estado').then(r => r.json());
    const h = $('#hEstado');
    h.textContent = st.ultimo_intento ? 'Datos procesados en este navegador · ' + st.ultimo_intento : '';
    h.title = st.mensaje || '';
    $('#btnActualizar').disabled = !!st.ejecutando;
  } catch { $('#hEstado').textContent = ''; }
}

const CARGA = instalarCarga();
$('#btnActualizar').onclick = () => CARGA.abrir();
async function iniciar() {
  try { await cargar(); }
  catch (e) {
    $('#hEstado').textContent = 'Sin datos';
    $('#aviso').hidden = false; $('#aviso').innerHTML = 'Todavía no hay datos en este navegador. Use <b>Conectar fuentes…</b>: escoja sus archivos o carpetas; se procesan aquí mismo y no se suben a ningún servidor.';
    mostrarLab=laboratorio(null,esc,ir);
    document.querySelector('#nav [data-v="laboratorio"]').onclick=()=>ir('laboratorio');
    if(location.hash==='#laboratorio') ir('laboratorio');
    else CARGA.abrir();
    return;
  }
  cabecera(); parametros();
  instalarAyuda(() => E.vista);
  E.ddmrp = crearDDMRP({ E, $, esc, N, nf1, fechaCorta, abrirItem });
  E.mapa = crearMapa(E, { abrirItem, N, nf1, esc, fechaCorta, CLASES, calidad, fraseTarea, reindexar });
  mostrarLab=laboratorio(E,esc,ir,async()=>{
    await E.mapa.asegurarModelo();
    return calidad()?.tareas||[];
  });
  document.querySelectorAll('#nav button').forEach(b => b.onclick = () => ir(b.dataset.v));
  $('#cajonCerrar').onclick = () => $('#cajon').hidden = true;
  document.addEventListener('keydown', e => { if (e.key === 'Escape') $('#cajon').hidden = true; });
  const inicial = location.hash.slice(1); ir(inicial in VISTAS ? inicial : 'resumen');
  vigilarEstado();
  E.listo = true;
}
iniciar();

// ---- Todas las tablas: explicación al pasar el mouse por los encabezados difíciles y el mismo color para lo mismo en todo el tablero
const GLOSARIO = {
  'Cobertura': 'Días que alcanza lo disponible al ritmo de venta de los últimos 90 días',
  'Días de inventario': 'Existencia total ÷ venta diaria',
  'Exceso sobre el objetivo': 'Unidades por encima de los días de cobertura objetivo (Parámetros)',
  '30 d vs 30 previos': 'Venta de los últimos 30 días frente a los 30 anteriores. Negativo = se vende menos',
  'Criticidad': 'De 0 a 100: más alto, atender primero',
  'Unidades antiguas': 'Unidades con la edad de stock antiguo o más (Parámetros)',
  'Edad promedio (d)': 'Edad promedio ponderada por unidades',
  'Medalla': 'Oro, plata o bronce: combina la distancia al destello asignado y la ergonomía (de la rodilla al hombro)',
  'Medalla hoy': 'Oro, plata o bronce de la posición actual: distancia al destello asignado + ergonomía',
  'Le toca': 'Lo que corresponde por su clase: A en oro, B en plata o mejor, C y sin venta fuera de oro',
  'ABC': 'A: artículos que hacen el 80 % de las líneas; B: hasta el 95 %; C: el resto',
  'ABC en su área': 'La misma clase ABC, calculada solo con los artículos de su área',
  'Líneas 90 d': 'Veces que salió en un pedido en 90 días (frecuencia, no unidades)',
  'Posición llena aguanta (d)': 'Días que dura la posición de picking llena antes de resurtir',
  'Stock de picking hoy (d)': 'Días que alcanza lo que hay hoy en picking',
  'Resurtidos / día': 'Veces por día que hay que bajar de la reserva',
  'Probabilidad de agotarse hoy': 'Probabilidad de que el picking se acabe hoy con la venta esperada',
  'Calificación': 'Oro ≥ 75 puntos, plata ≥ 50, bronce por debajo',
  'Uniproducto': 'Ubicaciones con un solo artículo', 'Multiproducto': 'Ubicaciones con varios artículos',
  'Llenado mediano': 'Porcentaje de la capacidad ocupada (mediana)',
  'Rezago': 'Días entre la fecha del archivo y hoy',
  'Consumo diario (ADU)': 'Unidades promedio por día', 'Variabilidad (CV)': 'Qué tanto cambia la venta día a día: más alto, más irregular',
  'Tiempo de entrega (d)': 'Días de reposición; con * es el valor por defecto', 'Rojo': 'Colchón de seguridad (u)',
  'Amarillo': 'Cubre la demanda durante el tiempo de entrega (u)', 'Verde': 'Tamaño de pedido (u)', 'Máximo (tope verde)': 'Rojo + amarillo + verde',
  'Flujo neto': 'Disponible + en orden − pedidos pendientes', 'Prioridad': 'Flujo neto ÷ tope verde: más bajo, pedir primero', 'Sugerido': 'Cantidad a pedir para llegar al tope verde',
};
const MEDALLA_TXT = [[/^Oro/, 1], [/^Plata/, 2], [/^Bronce/, 3]];
const COLOR_COL = {   // encabezado → color según el texto de la celda
  Medalla: 'med', 'Medalla hoy': 'med', 'Le toca': 'med', 'Calificación': 'med',
  'Categoría': (t) => /^Disponible$/.test(t) ? 'bien' : /Restringido/.test(t) ? 'mal' : /no vendible/.test(t) ? 'SINVTA' : /Recogido/.test(t) ? 'SOBRE' : '',
};
function encabezados(t) {   // texto del encabezado de cada columna, respetando rowspan/colspan
  const res = [], ocup = [];
  [...t.tHead.rows].forEach((r, i) => { let c = 0; for (const th of r.cells) { while (ocup[i]?.[c]) c++;
    for (let a = 0; a < th.rowSpan; a++) for (let b = 0; b < th.colSpan; b++) { (ocup[i + a] ||= [])[c + b] = 1; if (th.colSpan === 1) res[c + b] = th; } c += th.colSpan; } });
  return res;
}
function decorarTabla(t) {
  if (!t.tHead) return;
  const ths = encabezados(t);
  for (const th of t.tHead.querySelectorAll('th')) { const k = th.textContent.replace(/[▾▴]/g, '').trim(); if (GLOSARIO[k] && !th.title) { th.title = GLOSARIO[k]; th.classList.add('ayuda'); }
    if (['Rojo', 'Amarillo', 'Verde'].includes(k)) th.classList.add('z' + k); }
  ths.forEach((th, i) => { const regla = th && COLOR_COL[th.textContent.trim()]; if (!regla) return;
    for (const r of t.tBodies[0]?.rows || []) { const td = r.cells[i]; if (!td || td.dataset.dec || td.colSpan > 1) continue; td.dataset.dec = 1;
      const nodo = td.firstChild; if (!nodo || nodo.nodeType !== 3) continue;   // ya trae su propia etiqueta de color
      const tx = nodo.textContent.trim(); let cls = '';
      if (regla === 'med') { const m = MEDALLA_TXT.find(([re]) => re.test(tx)); cls = m ? `med m${m[1]}` : /^Sin picking/.test(tx) ? 'etq mal' : ''; } else { const c = regla(tx); cls = c && 'etq ' + c; }
      if (cls) { const s = document.createElement('span'); s.className = cls; s.textContent = tx; nodo.replaceWith(s); } } });
}
let decorando = 0;
new MutationObserver(() => { if (decorando) return; decorando = requestAnimationFrame(() => { document.querySelectorAll('table.tabla').forEach(decorarTabla); decorando = 0; }); })
  .observe(document.body, { childList: true, subtree: true });
