// Calificación de ubicaciones: oro / plata / bronce según qué tan fácil, ergonómica y cerca de la salida está (zona de destelle si la bodega la tiene; si no, muelles).
// Manda la cercanía a la salida; la ergonomía solo afina. Cada área se evalúa como un mundo aparte (sus propios productos y clientes):
// los tercios de distancia se calculan dentro del área, así cada área tiene su oro cerca de su salida.
import { cajaUbic, cajaModulo, parseUbic, claveModulo, aMundo } from './geometria.js';   // aMundo: también para la escalera del mezanine

export const P_CAL = {
  rodilla: 0.5, hombro: 1.45,   // m: según SST, de la rodilla al hombro es la zona dorada para tomar a mano
  penalMezanine: 5,                             // m de recorrido extra por cada m de altura del mezanine (escalera / montacargas)
};
// Clase según [cercanía][ergonomía] (3 = mejor): cerca → oro salvo ergonomía bronce; medio → plata salvo ergonomía bronce; lejos → bronce.
const MATRIZ = { 3: { 3: 1, 2: 1, 1: 2 }, 2: { 3: 2, 2: 2, 1: 3 }, 1: { 3: 3, 2: 3, 1: 3 } };
// Donde toma una persona a mano (canastas, estantería, mezanine) la ergonomía pesa más: agacharse o estirarse quita una medalla
// y lo que no se alcanza es bronce aunque esté cerca.
const MATRIZ_MANUAL = { 3: { 3: 1, 2: 2, 1: 3 }, 2: { 3: 2, 2: 2, 1: 3 }, 1: { 3: 3, 2: 3, 1: 3 } };
export const ZONAS_PICK = ['Picking', 'Picking a todo nivel', 'Modula'], ZONAS_RES = ['Reserva'];
export const CLASES = ['', 'Oro', 'Plata', 'Bronce'];

/** Ergonomía (1 a 3) y su motivo. manual = canasta o estantería donde la persona toma con la mano. */
/** Zona dorada de un área: la rodilla y el hombro que se fijaron para esa área (P.bandas[área]); si no, los generales. */
export const banda = (P, area) => { const b = (P.bandas || {})[area] || {}; return { ...P, rodilla: b.rodilla > 0 ? +b.rodilla : P.rodilla, hombro: b.hombro > 0 ? +b.hombro : P.hombro, viga: b.viga > 0 ? +b.viga : (P.viga || 0) }; };
export function ergonomia({ zona, manual, centro, nivel, base }, P = P_CAL) {
  if (zona === 'Modula') return [3, 'Módula: la bandeja llega a la persona'];
  if (manual) {
    const c = centro.toFixed(2).replace('.', ',');
    if (centro >= P.rodilla && centro <= P.hombro) return [3, `A ${c} m: entre la rodilla y el hombro (zona dorada, SST)`];
    if (centro < P.rodilla) return [2, `A ${c} m: bajo la rodilla, hay que agacharse; sirve para lo pesado (SST)`];
    return [1, `A ${c} m: sobre el hombro, requiere banca o levantar el brazo (SST)`];
  }
  // estibas (picking o reserva): por la altura real de la posición, así la calificación nunca mejora al subir
  const b = (base ?? 0).toFixed(1).replace('.', ',');
  return base < P.rodilla ? [3, 'Estiba en el piso: se toma sin elevar; aquí va lo pesado (SST)'] : base <= 3.2 ? [2, `Estiba a ${b} m (nivel ${nivel}): requiere equipo`] : [1, `Estiba a ${b} m (nivel ${nivel}): la más lenta de bajar`];
}

/** locs: [{ u, cod }]; zonaDe(u): nombre de zona. Devuelve por u: clase (1 oro, 2 plata, 3 bronce, 0 sin calificar), puntaje, distancia y motivos.
 * destino (opcional): { destellos: [{ nombre, areas }], zonaArea: Map área → índice de destello }. Con destellos, la cercanía se mide
 * al punto medio de las áreas del destello que atiende cada área (picking por ondas); sin ellos, a la puerta de muelle más cercana. */
export function calificar(modelo, muelles, locs, zonaDe, Pin = {}, destino = null) {
  const P = { ...P_CAL, ...Pin }, res = new Map(), dist = new Map();   // dist: distancias por área
  const E0 = muelles && muelles.escalera, esc = E0 && (() => { const o = modelo.origenes[E0.area], C = (E0.cMin + E0.cMax) / 2, pt = (t) => E0.eje === 'x' ? [t, 0, C] : [C, 0, t];
    const ar = aMundo(o, pt(E0.tPlaca)), ab = aMundo(o, pt(E0.tPlaca + E0.sg * E0.run)); return { area: E0.area, run: E0.run, arriba: [ar[0], ar[2]], abajo: [ab[0], ab[2]] }; })();
  const pre = [];   // primera pasada: posición de cada ubicación
  for (const { u, cod } of locs) {
    const zona = zonaDe(u), pick = ZONAS_PICK.includes(zona), reserva = ZONAS_RES.includes(zona); if (!pick && !reserva) continue;
    const p = parseUbic(cod), b = p && cajaUbic(modelo, cod); if (!b) continue;
    const a = modelo.areas.get(p.area), m = a.modulos.get(claveModulo(p.area, p.rack, p.mod)), org = modelo.origenes[p.area];
    const nv = m.niveles.get(p.nivel), elevada = org.y > 0.5, manual = !!(m.contigua || m.hCanasta || (nv && nv.filas) || elevada);   // en el mezanine todo lo atiende una persona
    const bm = cajaModulo(modelo, m.clave) || b, [wx, , wz] = aMundo(org, [(bm.x0 + bm.x1) / 2, 0, (bm.z0 + bm.z1) / 2]);   // distancia al frente del módulo: toda la columna comparte cercanía
    pre.push({ u, p, zona, pick, b, org, elevada, manual, wx, wz });
  }
  const cen = new Map();   // centro de cada área (para ubicar los destellos)
  for (const e of pre) { let c = cen.get(e.p.area); if (!c) cen.set(e.p.area, c = [0, 0, 0]); c[0] += e.wx; c[1] += e.wz; c[2]++; }
  const puntos = ((destino && destino.destellos) || []).map(z => { if (Array.isArray(z.punto) && z.punto.length === 2) return z.punto;   // punto marcado en el mapa
    const ps = (z.areas || []).map(a => cen.get(String(a))).filter(Boolean);
    return ps.length ? [ps.reduce((t, c) => t + c[0] / c[2], 0) / ps.length, ps.reduce((t, c) => t + c[1] / c[2], 0) / ps.length] : null; });
  const defecto = ((destino && destino.destellos) || []).findIndex((z, i) => puntos[i] && !(z.palabras || []).length);
  // flujo por área elegido por el usuario: un destello por nombre o 'muelles'; sin elegir (o 'auto'), el destello de lo que más se pide en el área
  const flujo = (destino && destino.flujo) || {}, nombres = ((destino && destino.destellos) || []).map(z => z.nombre);
  const puntoDe = (area) => { const f = flujo[area];
    if (f === 'muelles') return null;
    if (f && f !== 'auto') { const k = nombres.indexOf(f); if (k >= 0 && puntos[k]) return puntos[k]; }
    if (!puntos.some(Boolean)) return null; const k = destino.zonaArea && destino.zonaArea.get(area);
    return (k != null && puntos[k]) || puntos[defecto] || puntos.find(Boolean); };
  const usaDestello = puntos.some(Boolean);
  if (!usaDestello && (!muelles || !muelles.puertas.length)) return { res, cortes: new Map(), P, origen: null };
  for (const { u, p, zona, pick, b, org, elevada, manual, wx, wz } of pre) {
    const pd = usaDestello && puntoDe(p.area);
    if (!pd && (!muelles || !muelles.puertas.length)) continue;   // el área fluye a muelles pero no hay muelles definidos: sin calificar
    const aSalida = (x, z) => pd ? Math.abs(pd[0] - x) + Math.abs(pd[1] - z)   // recorrido en ángulo recto por pasillos
      : Math.min(...muelles.puertas.map(q => Math.abs(q.mundo[0] - x) + Math.abs(q.mundo[1] - z)));
    const d = elevada && esc && esc.area === p.area ? Math.abs(wx - esc.arriba[0]) + Math.abs(wz - esc.arriba[1]) + esc.run + org.y * P.penalMezanine + aSalida(...esc.abajo)   // mezanine: hasta la escalera, bajar y a la salida
      : aSalida(wx, wz) + (elevada ? org.y * P.penalMezanine : 0);
    const [ergo, motivo] = ergonomia({ zona, manual, centro: (b.y0 + b.y1) / 2, nivel: p.nivel, base: b.y0 }, banda(P, p.area));
    const sube = elevada ? (esc && esc.area === p.area ? esc.run : 0) + org.y * P.penalMezanine : 0;   // m extra por subir al mezanine (rutas por onda)
    res.set(u, { u, area: p.area, zona, pick, manual, ergo, motivo, d, x: wx, z: wz, sube }); if (!dist.has(p.area)) dist.set(p.area, []); dist.get(p.area).push(d);
  }
  const cortes = new Map();   // tercios de distancia de cada área
  for (const [a, l] of dist) { l.sort((x, y) => x - y); cortes.set(a, [l[Math.floor(l.length / 3)], l[Math.floor(2 * l.length / 3)]]); }
  for (const r of res.values()) {
    const c = cortes.get(r.area); r.cerca = r.d <= c[0] ? 3 : r.d <= c[1] ? 2 : 1;
    r.clase = (r.manual ? MATRIZ_MANUAL : MATRIZ)[r.cerca][r.ergo];
  }
  return { res, cortes, P, origen: usaDestello ? 'destello' : 'muelles', puntos: puntos.map((pt, i) => pt && { nombre: nombres[i], x: pt[0], z: pt[1], marcado: !!(destino.destellos[i].punto) }).filter(Boolean) };
}
