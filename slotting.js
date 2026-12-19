import { parseUbic, areaModulas, formatoActual } from './geometria.js';
import { banda } from './calificacion.js';
// Slotting: cálculo puro (sin DOM) para poder probarlo con Node.
// Teoría aplicada: ABC por frecuencia de picking (líneas de pedido, no unidades), zona dorada para los A,
// liberar la zona dorada de C y sin venta, peso abajo, cara de picking dimensionada en días, consolidación,
// uniproducto para los A y ajuste del contenedor al volumen (cubo).

export const P_SLOT = { abcA: 80, abcB: 95, rodilla: 0.5, hombro: 1.45, pesoPesado: 15,   // SST: oro de la rodilla al hombro; lo pesado, en piso
  diasCaraMin: 3, diasCaraMax: 60, maxUbicPicking: 3, llenadoMin: 15,
  aprovecha: 60,    // % del volumen de la ubicación que de verdad se puede llenar (empaque, holguras)
  capResurt: 0,     // resurtidos de picking que la operación alcanza a hacer por día (0 = sin definir)
  velPick: 1,       // m/s caminando con el equipo de picking (supuesto, ajustable)
  lineasViaje: 1,   // líneas que se recogen en un mismo viaje (1 = cada línea es un viaje: el ahorro máximo)
  minResurt: 10,    // minutos que toma un resurtido de picking (supuesto, ajustable)
  polA: 0, polB: 0, polC: 0,   // días de inventario de la política por clase (0 = los días objetivo de Parámetros)
  holgura: 90,      // % de ocupación objetivo al dimensionar: con 90 %, cada 9 posiciones necesarias se piden 10
  // Regla para artículos nuevos y sin venta (la pregunta la pestaña Slotting antes de proponer tareas)
  nuevoDias: 60,       // nuevo = creado (fecha de alta) o recibido por primera vez hace estos días o menos
  nuevoComo: 'B',      // 'A' | 'B' | 'C' | 'reserva': cómo se ubica un nuevo mientras no tiene historia de ventas (piso: si ya vende más, manda su venta)
  sinVenta: 'liberar', // 'liberar' (solo sale de oro) | 'bronce' (todas sus caras a bronce) | 'reserva' (a reserva, libera picking) | 'dejar'
  cPicking: 'espacio', // C que se venden y solo están en reserva: 'espacio' (picking si queda espacio) | 'reserva' (bajada preventiva)
};
export const POLITICA = {
  nuevoComo: { A: 'Como un A: ubicación oro, cerca de la salida y a la altura de la mano', B: 'Como un B: plata o mejor', C: 'Como un C: bronce', reserva: 'En reserva hasta que tenga ventas' },
  cPicking: { espacio: 'Si queda espacio después de los A y B, darles posición de picking (bronce primero), empezando por los que más se venden; los que no quepan van a la bajada preventiva', reserva: 'Dejarlos en reserva y bajarlos con la lista de bajada preventiva' },
  sinVenta: { liberar: 'Solo sacarlos de las ubicaciones oro', bronce: 'Pasar todas sus posiciones de picking a bronce', reserva: 'Pasarlos a reserva y liberar sus posiciones de picking', dejar: 'Dejarlos donde están' },
};
export const ZONAS_PICKING = ['Picking', 'Picking a todo nivel', 'Modula'];
export const CLASES_ABC = ['A', 'B', 'C', 'S', 'F', 'P'];
export const NOM_ABC = { A: 'A · alta frecuencia', B: 'B · media', C: 'C · baja', S: 'Sin venta en 90 d', F: 'Sin fuente de ventas', P: 'Pendiente de clasificación' };
export const RECS = {
  ASIG: ['Asignar ubicación de picking', 'Se vende con frecuencia y todo su stock está en reserva: cada pedido obliga a bajar de reserva.'],
  DORADA: ['Bajar a zona dorada', 'Artículo A sin ninguna ubicación de picking a la altura de la mano.'],
  PESO: ['Bajar por peso (ergonomía)', 'Artículo pesado ubicado por encima de la altura dorada en picking.'],
  CORTA: ['Ubicación de picking pequeña', 'Aunque la posición se llene, no aguanta los días mínimos de venta: obliga a resurtir todos los días. Pasarlo a una ubicación más grande o abrirle otra cara.'],
  RESURTIR: ['Resurtir picking desde reserva', 'Lo que hay hoy en picking alcanza para menos de los días mínimos y hay stock en reserva.'],
  LIBERAR: ['Liberar zona dorada', 'Ocupa posiciones de picking a la altura de la mano con baja o ninguna venta: pasarlo a reserva o a un nivel alto.'],
  SOBRE: ['Pasar excedente a reserva', 'La cantidad en picking cubre demasiados días: ocupa cara de picking que otro artículo necesita.'],
  DISPERSO: ['Consolidar ubicaciones de picking', 'Está repartido en demasiadas ubicaciones de picking: más recorrido y más conteos.'],
  MULTI: ['Ubicación uniproducto para el A', 'Artículo A compartiendo ubicación de picking con otras referencias: riesgo de error de picking.'],
};

// Con el formato de código de la bodega (geometria.js); las Modulas no tienen altura por nivel.
const nivelDe = (cod) => { const p = parseUbic(cod); return p && p.area !== areaModulas() ? p.nivel : null; };
export const firmaFormato = () => formatoActual().mascara + '|' + areaModulas();   // si cambia, hay que recalcular el slotting

/** Clase de cobertura de una posición de picking: 0 menos de 1 día · 1 bajo el mínimo · 2 justa (hasta 2 × mínimo) · 3 bien · 4 sobrada (más del máximo). */
export function claseCob(d, P = P_SLOT) { return d < 1 ? 0 : d < P.diasCaraMin ? 1 : d < 2 * P.diasCaraMin ? 2 : d <= P.diasCaraMax ? 3 : 4; }
export const NOM_COB = ['Menos de 1 día: se resurte más de una vez al día', 'Bajo el mínimo', 'Justa: hasta el doble del mínimo', 'Bien dimensionada', 'Sobrada: más del máximo'];
const normal=v=>String(v??'').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
// Volumen unitario creíble: uno más denso que el acero macizo (8 g/cm³) es un error del maestro (p. ej. 0,0007 cm³ para una prenda
// de 1 kg) y daría capacidades enormes; se trata como «sin volumen» y el artículo no recibe propuestas calculadas con él.
export const DENS_MAX = 8;
export const volItemDudoso = (it) => it.vol_u > 0 && it.peso_u > 0 && it.peso_u * 1000 / it.vol_u > DENS_MAX;
export function volUnit(it) { if (it.vol_u > 0 && !volItemDudoso(it)) return it.vol_u; const v = it.ancho_cm * it.alto_cm * it.largo_cm; return v > 0 ? v : null; }
/** Volumen útil de una ubicación: la capacidad volumétrica del WMS y las medidas (ancho × largo × alto) deberían coincidir. Si difieren
 * más de un 25 %, alguna está mal en el maestro: se usa la menor (nunca se propone meter más de lo que cabe) y se marca para validar.
 * Un valor de relleno del WMS (999.999.999) no es una capacidad. */
export function volUbic(cv, w, l, h) {
  const dim = w > 0 && l > 0 && h > 0 ? w * l * h : null, wms = cv > 0 && cv < 9e8 ? cv : null;
  if (wms && dim && (wms / dim > 1.25 || wms / dim < 0.8)) return { vol: Math.min(wms, dim), dudoso: true, wms, dim };
  return { vol: wms || dim, dudoso: false, wms, dim };
}
export function objetivoWips(it,zona=''){
  const g=normal(it.grupo_slot||it.sublinea);
  if(/^(ACEITES?|LUBRICANTES?)$/.test(g))return [10,12];
  if(/^LLANTAS?$/.test(g))return [7,14];
  if(/^CANASTILLAS?$/.test(g))return [14,56];
  if(/^0?6$/.test(zona)||['CONSUMO','ASEO'].includes(g))return [1,3];
  return null;
}
function bloqueada(E,u){
  const b=E.ubic;
  return b.ut?.[u]===0 || !!(b.pe?.[u] || b.cp?.[u]) ||
    [E.meta.estados_maestro?.[b.em?.[u]],E.meta.estados_ubic_wms?.[b.eu?.[u]]].some(x=>/bloquead|inactiv|error de inventario/i.test(x));
}
export function compatible(E,r,it){
  const b=E.ubic,u=r.u,z=b.zonaSlot?.[u],g=normal(it.grupo_slot);
  if(!r.pick || r.inactiva || bloqueada(E,u) || b.fuera?.[u] || b.elegible?.[u]===0 || b.seguimiento?.[u]===1 ||
    ['LPN','PALLET'].includes(normal(b.uomSlot?.[u])) || (it.uom_demanda && normal(it.uom_demanda)!=='UNIT')) return false;
  if(/^0?5$/.test(z)||r.zona==='Modula'){
    if(['CASCOS','LLANTAS','FOTON','LUBRICANTES','TRACCION','PESADOS','RPMEL','BATERIAS'].includes(g) ||
       ['DITME','MOALP'].includes(normal(it.tipo_inventario)))return false;
  }
  return true;
}

// El saldo físico puede superar la capacidad. Nunca se usa para subir un máximo conocido.
export function capacidadEn(E,r,it,q,f,vacia=false){
  const b=E.ubic,u=r.u,pack=normal(b.uomSlot?.[u])==='PACK';
  const tam=pack?it.u_caja:1;
  let otros=0,vol=0,desconocido=false;
  if(!vacia)for(const [i,n] of r.qi)if(i!==it.idx){
    const vo=volUnit(E.items[i]);otros+=n;vol+=n*(vo||0);if(!vo)desconocido=true;
  }
  const limites=[],rm=!vacia&&r.reab?.get(it.idx);
  if(rm>0)limites.push(rm);
  if(r.capU>0)limites.push(r.capU-otros);
  const [w,h,d]=[b.w?.[u],b.h?.[u],b.l?.[u]], [x,y,z]=[it.ancho_cm,it.alto_cm,it.largo_cm];
  const medido=[w,h,d,x,y,z].every(n=>n>0);
  if(medido)limites.push(Math.floor(w/x)*Math.floor(h/y)*Math.floor(d/z));
  const volumen=volUnit(it);
  if(!desconocido && volumen>0 && r.volCm3>0 && !(rm>0||r.capU>0))limites.push((r.volCm3*f-vol)/volumen);
  if(limites.length && /^0?[249]$/.test(b.zonaSlot?.[u]) && it.peso_u>0)limites.push(Math.ceil(20/it.peso_u)-1);
  if(!limites.length || !(tam>0))return {cap:vacia?null:q,est:true};
  const cap=Math.max(0,Math.floor(Math.min(...limites)/tam)*tam);
  return {cap,est:false,soloVolumen:!(rm>0||r.capU>0||medido),exceso:Math.max(0,q-cap),cajas:it.u_caja>1?Math.floor(cap/it.u_caja):null,unidadesWMS:!!(rm>0||r.capU>0),reab:rm>0};
}
export const areaDeCod = (cod) => { const p = parseUbic(cod); return p ? p.area : 'Otras'; };

/** E: { items, ubic, det, detPorItem, detPorUbic, meta }. Devuelve resultados sin modificar E. */
export function calcularSlotting(E, Pin = {}) {
  const P = { ...P_SLOT, ...Pin }, zonas = E.meta.zonas, estibas = E.meta.estibas, nu = E.ubic.cod.length;
  const doce=!!E.meta.ventas?.completa84 && E.items.every(it=>it.v84!=null && it.l84!=null);
  const hits=it=>doce?it.l84:it.l90;
  // ---- ubicaciones
  const ub = Array.from({ length: nu }, (_, u) => {
    const zona = zonas[E.ubic.zo[u]], cod = E.ubic.cod[u], n = nivelDe(cod), h = (E.ubic.h[u] || 140) / 100;
    const Pb = banda(P, areaDeCod(cod)), base = n == null ? null : (n - 1) * (h + Pb.viga / 100);   // altura estimada de la base: (nivel − 1) × (alto de la ubicación + alto de la viga)
    const inactiva = !!(E.ubic.ut && E.ubic.ut[u] === 0), pickZona = ZONAS_PICKING.includes(zona), pick = pickZona && !inactiva;   // inactiva (no utilizable en el WMS): no cuenta como posición ni como destino
    const centro = base != null ? base + h / 2 : null, dorada = zona === 'Modula' || (pickZona && centro != null && centro >= Pb.rodilla && centro <= Pb.hombro);   // SST: de la rodilla al hombro
    const vu = volUbic(E.ubic.cv && E.ubic.cv[u], E.ubic.w[u], E.ubic.l[u], E.ubic.h[u]), volCm3 = vu.vol;   // capacidad volumétrica del WMS; si no, alto × largo × ancho
    const capU = (E.ubic.cu && E.ubic.cu[u]) || null, asig = !!(E.ubic.as && E.ubic.as[u]);   // capacidad en unidades del WMS (tipo Cada) y asignación (slotting amarrado)
    return { u, zona, estiba: estibas[E.ubic.te[u]], enPlano: areaDeCod(cod) !== 'Otras', pick, pickZona, inactiva, dorada, base, volCm3, volDudoso: vu.dudoso, volWms: vu.wms, volDim: vu.dim, capU, asig, rodilla: Pb.rodilla, skus: new Set(), qi: new Map(), q: 0, volUsado: 0, volCompleto: true, cob: null, cobHoy: null, cobI: null, cobK: null };
  });
  for (let d = 0; d < E.det.u.length; d++) {
    const r = ub[E.det.u[d]], it = E.items[E.det.i[d]], q = E.det.q[d];
    if(!r.disponible)r.disponible=new Map();
    if(!E.det.r?.[d] && (E.det.c?.[d]??0)===0)r.disponible.set(it.idx,(r.disponible.get(it.idx)||0)+q);
    r.skus.add(it.idx); r.q += q; r.qi.set(it.idx, (r.qi.get(it.idx) || 0) + q);
    { const vo = volUnit(it); if (vo) r.volUsado += q * vo; else r.volCompleto = false; }
  }
  for (const r of ub) { r.llenado = r.volCm3 && r.q > 0 && r.volCompleto ? 100 * r.volUsado / r.volCm3 : null;
    if (r.inactiva && r.pickZona && r.q > 0) r.pick = true;   // inactiva pero con existencia: sigue siendo picking mientras tenga stock
    if (!r.pick && r.zona !== 'Modula') r.dorada = false; }

  // ---- ABC por frecuencia de picking (líneas de venta 90 d), solo universo con ventas
  const abc = new Array(E.items.length);
  const conLineas=E.items.filter(it=>it.clase==='M'&&hits(it)>0).sort((a,b)=>hits(b)-hits(a)||a.idx-b.idx);
  const totL=conLineas.reduce((s,it)=>s+hits(it),0); let acum=0;
  for(const it of conLineas){
    const pct=100*acum/totL;
    abc[it.idx]=pct<P.abcA?'A':pct<P.abcB?'B':'C'; acum+=hits(it);
  }
  for (const it of E.items) if (!abc[it.idx]) abc[it.idx] = it.clase === 'P' ? 'P' : it.clase === 'F' || it.v90==null || E.meta.ventas?.disponible===false ? 'F' : 'S';
  // artículos nuevos: sin historia suficiente, se ubican según la regla del usuario (como piso: si su venta ya da una clase mejor, se queda con esa)
  const corte = E.meta && E.meta.wms ? E.meta.wms.corte : null, rango = { A: 1, B: 2, C: 3, S: 4 }, nuevos = new Set();
  const esNuevo = (it) => { if (!(P.nuevoDias > 0)) return false;
    if (it.f_alta && corte) return (Date.parse(corte) - Date.parse(it.f_alta)) / 864e5 <= P.nuevoDias;
    return !(it.l90 > 0) && !it.ult_venta && it.edad_max != null && it.edad_max <= P.nuevoDias; };   // sin fecha de alta: nunca se ha vendido y su partida más antigua llegó hace pocos días (un artículo que rota mucho también tiene stock reciente)
  for (const it of E.items) if (rango[abc[it.idx]] && esNuevo(it)) { nuevos.add(it.idx); if (rango[P.nuevoComo] && rango[P.nuevoComo] < rango[abc[it.idx]]) abc[it.idx] = P.nuevoComo; }

  // ---- slotting amarrado del WMS (operaciones de reabastecimiento): artículo → ubicación con máximo en unidades
  const reabItem = new Map();
  // en un flujo, solo cuenta lo amarrado en sus áreas
  if (E.reab) E.reab.i.forEach((i, k) => { const u = E.reab.u[k], r = ub[u]; if (!r || !r.pick || r.reab?.has(i) || (E.ubic.fuera && E.ubic.fuera[u])) return; (r.reab || (r.reab = new Map())).set(i, E.reab.max[k]);
    let l = reabItem.get(i); if (!l) reabItem.set(i, l = []); l.push({ u, max: E.reab.max[k], min: E.reab.min[k] }); });
  // posición amarrada en el WMS a un artículo hoy sin existencia: tiene dueño, no está libre ni "sin slotting"
  if (E.reab && E.reab.ou) E.reab.ou.forEach((u, k) => { const r = ub[u]; if (r && !(E.ubic.fuera && E.ubic.fuera[u])) r.reabAgot = E.reab.os[k]; });
  // ---- artículos
  const art = E.items.map(it => {
    const a = { idx: it.idx, abc: abc[it.idx], nuevo: nuevos.has(it.idx), qPick: 0, qRes: 0, qOtra: 0, qDorada: 0, ubPick: 0, ubPickDorada: 0, ubRes: 0, ubMulti: 0, altoPeso: false, zonas: new Set(),
      caras: [], capPick: 0, capEst: false, diasCap: null, resurt: null, resU: null, resQ: 0 };
    const vistas = new Set();
    for (const d of E.detPorItem[it.idx]) {
      const r = ub[E.det.u[d]], q = E.det.q[d]; a.zonas.add(r.zona);
      if (r.pick) { a.qPick += q; if (r.dorada) a.qDorada += q; else if (it.peso_u >= P.pesoPesado) a.altoPeso = true; }
      else if (r.zona === 'Reserva') a.qRes += q; else a.qOtra += q;
      if (vistas.has(r.u)) continue; vistas.add(r.u);
      if (r.pick) { a.ubPick++; if (r.dorada) a.ubPickDorada++; if (r.skus.size > 1) a.ubMulti++; } else if (r.zona === 'Reserva') a.ubRes++;
    }
    const media = it.clase === 'M' && it.v90 != null ? (doce?it.v84/84:it.v90/90) : null;
    a.hits=hits(it);a.ventana=doce?84:90;
    a.media = media; a.diasCara = media > 0 && a.qPick > 0 ? a.qPick / media : null;
    a.pctDorada = a.qPick > 0 ? 100 * a.qDorada / a.qPick : null;
    return a;
  });

  // ---- capacidad de cada cara de picking (unidades que caben) y la reserva con más inventario de cada artículo
  const f = P.aprovecha / 100, W = reabItem.size > 0;   // con el slotting del WMS, las caras de picking son las ubicaciones amarradas (la ejecución real)
  if (W) for (const [i, l] of reabItem) { const a = art[i], it = E.items[i];
    for (const w of l) { const r = ub[w.u], q = r.qi.get(i) || 0, c = capacidadEn(E, r, it, q, f); a.caras.push({ u: w.u, q, cap: c.cap, est: c.est, max: w.max, min: w.min }); a.capPick += c.cap; if (c.est) a.capEst = true; }
    a.qPick = a.caras.reduce((t, c) => t + c.q, 0); a.qDorada = a.caras.reduce((t, c) => t + (ub[c.u].dorada ? c.q : 0), 0);
    a.diasCara = a.media > 0 && a.qPick > 0 ? a.qPick / a.media : null; a.pctDorada = a.qPick > 0 ? 100 * a.qDorada / a.qPick : null; }
  if (W) for (const a of art) if (!reabItem.has(a.idx)) { a.qPick = 0; a.qDorada = 0; a.diasCara = null; a.pctDorada = null; }
  for (const r of ub) {
    if (!r.q) continue;
    for (const [i, q] of r.qi) {
      const a = art[i], it = E.items[i];
      if (W && r.pick) { if (!(r.reab && r.reab.has(i))) { a.qFuera = (a.qFuera || 0) + q; if (q > (a.fueraQ || 0)) { a.fueraQ = q; a.fueraU = r.u; } } }   // existencia de picking fuera de su slotting amarrado
      else if (r.pick && r.enPlano) { const c = capacidadEn(E, r, it, q, f); a.caras.push({ u: r.u, q, cap: c.cap, est: c.est }); a.capPick += c.cap; if (c.est) a.capEst = true; }
      else if (r.pick) a.qTransito = (a.qTransito || 0) + q;   // PTL, carros de cluster y tránsito: stock de picking sin cara fija ni medidas
      else if (r.zona === 'Reserva' && !bloqueada(E,r.u) && r.disponible?.get(i)>a.resQ) {
        a.resQ=r.disponible.get(i);a.resU=r.u;
      }
    }
  }
  // ---- cobertura: una posición llena aguanta capPick ÷ venta diaria (las caras de un artículo se vacían una tras otra: cada una se resurte una vez por ciclo)
  for (const a of art) {
    const it = E.items[a.idx];
    if (a.media>0 && a.caras.length && a.qPick===0) a.diasCara=0;
    if (a.media > 0 && a.capPick > 0 && a.caras.some(c => !c.est)) { a.diasCap = a.capPick / a.media; a.resurt = a.caras.length * a.media / a.capPick; }
    const recs = [], add = (k, prio) => recs.push({ k, prio });
    const AB = a.abc === 'A' || a.abc === 'B';
    if (AB && a.qPick === 0 && !a.caras.length && a.resQ>0) add('ASIG', a.abc === 'A' ? 95 : 72);
    if (a.abc === 'A' && a.qPick > 0 && a.qDorada === 0) add('DORADA', 85);
    if (a.altoPeso) add('PESO', 80);
    if (AB && a.diasCap != null && a.diasCap < P.diasCaraMin) add('CORTA', a.abc === 'A' ? 78 : 62);
    if (AB && a.diasCara != null && a.diasCara < P.diasCaraMin && a.resQ > 0) add('RESURTIR', a.abc === 'A' ? 76 : 60);
    if ((a.abc === 'C' || a.abc === 'S') && a.qDorada > 0) add('LIBERAR', a.abc === 'S' ? 66 : 58);
    if (a.diasCara != null && a.diasCara > P.diasCaraMax) add('SOBRE', 50);
    if (a.ubPick > P.maxUbicPicking) add('DISPERSO', 45);
    if (a.abc === 'A' && a.ubMulti > 0) add('MULTI', 40);
    recs.sort((x, y) => y.prio - x.prio);
    a.recs = recs; a.rec = recs[0] ? recs[0].k : null; a.prio = recs[0] ? recs[0].prio : 0;
  }
  // cobertura de cada posición de picking: manda el artículo que primero la deja vacía
  const cobs = []; let nBajo = 0, nCrit = 0;
  for (const r of ub) {
    if (!r.pick || !r.q || !r.enPlano) continue; let sv = false;
    for (const i of r.qi.keys()) { const a = art[i];
      if (a.diasCap != null) { if (r.cob == null || a.diasCap < r.cob) { r.cob = a.diasCap; r.cobHoy = a.diasCara; r.cobI = i; } }
      else if (E.items[i].clase === 'M') sv = true; }
    r.cobK = r.cob != null ? claseCob(r.cob, P) : sv ? 'sv' : null;
    if (r.cob != null) { cobs.push(r.cob); if (r.cob < P.diasCaraMin) nBajo++; if (r.cob < 1) nCrit++; }
  }
  cobs.sort((x, y) => x - y);

  // ---- KPIs y matriz zona × tipo de estiba
  const lineas = (f) => art.reduce((s, a) => s + (f(a) ? (E.items[a.idx].l90 || 0) : 0), 0);
  const totPicks = lineas(() => true);
  const kpi = {
    lineas90: totPicks,
    pctPicksDorada: totPicks ? 100 * lineas(a => a.qDorada > 0) / totPicks : null,
    pctPicksSinPicking: totPicks ? 100 * lineas(a => a.qPick === 0) / totPicks : null,
    doradaOcupadas: 0, doradaConCS: 0, pickUbic: 0, pickMulti: 0,
    cob: (() => { let qp = 0, qr = 0, md = 0, rs = 0, nRs = 0;
      for (const a of art) { if (!(a.media > 0)) continue; qp += a.qPick; qr += a.qRes; md += a.media; if (a.resurt != null) { rs += a.resurt; nRs++; } }
      return { n: cobs.length, bajo: nBajo, crit: nCrit, mediana: cobs.length ? cobs[Math.floor(cobs.length / 2)] : null, resurt: rs, artResurt: nRs,
        diasPick: md ? qp / md : null, diasRes: md ? qr / md : null, uPick: qp, uRes: qr, ventaDia: md }; })(),
    porRec: Object.fromEntries(Object.keys(RECS).map(k => [k, art.filter(a => a.recs.some(r => r.k === k)).length])),
  };
  const ubAbc = CLASES_ABC.map(() => new Float64Array(nu));
  const mat = new Map();
  for (const r of ub) {
    const k = r.zona + '|' + r.estiba; let m = mat.get(k);
    if (!m) { m = { zona: r.zona, estiba: r.estiba, def: 0, con: 0, uni: 0, multi: 0, q: 0, refs: new Set(), qAbc: Object.fromEntries(CLASES_ABC.map(c => [c, 0])), dorada: 0, llen: [] }; mat.set(k, m); }
    m.def++; if (r.dorada) m.dorada++;
    if (r.q > 0) { m.con++; m.q += r.q; if (r.skus.size > 1) m.multi++; else m.uni++; for (const i of r.skus) m.refs.add(i); if (r.llenado != null) m.llen.push(r.llenado); }
    if (r.pick && r.q > 0) { kpi.pickUbic++; if (r.skus.size > 1) kpi.pickMulti++; }
    if (r.dorada && r.q > 0) { kpi.doradaOcupadas++; let cs = 0, t = 0; for (const d of E.detPorUbic[r.u]) { const c = abc[E.det.i[d]]; t += E.det.q[d]; if (c === 'C' || c === 'S') cs += E.det.q[d]; } if (cs > t / 2) kpi.doradaConCS++; }
  }
  for (let d = 0; d < E.det.u.length; d++) {
    const u = E.det.u[d], c = abc[E.det.i[d]], q = E.det.q[d], r = ub[u];
    ubAbc[CLASES_ABC.indexOf(c)][u] += q; mat.get(r.zona + '|' + r.estiba).qAbc[c] += q;
  }
  const matriz = [...mat.values()];
  for (const m of matriz) { m.nRefs = m.refs.size; delete m.refs; m.llen.sort((a, b) => a - b); m.llenMed = m.llen.length ? m.llen[Math.floor(m.llen.length / 2)] : null; m.nLlen = m.llen.length; delete m.llen; }
  matriz.sort((a, b) => ZONAS_ORDEN(a.zona) - ZONAS_ORDEN(b.zona) || b.def - a.def);
  kpi.nuevos = nuevos.size;
  // calidad de los datos de capacidad: lo que hay que corregir en los maestros para que las propuestas sean confiables
  const datos = { ubicVolDudosa: ub.filter(r => r.pick && r.volDudoso).map(r => r.u), ubicSinCap: ub.filter(r => r.pick && r.enPlano && !(r.volCm3 > 0) && !(r.capU > 0)).map(r => r.u),
    itemVolDudoso: E.items.filter(volItemDudoso).map(it => it.idx), itemSinVol: E.items.filter(it => it.clase === 'M' && !volUnit(it) && !volItemDudoso(it)).map(it => it.idx) };
  return { P, ub, art, abc, kpi, matriz, ubAbc, totL, reabItem, datos, fmt: firmaFormato() };
}
const ZONAS_ORDEN = (z) => { const i = ['Picking', 'Picking a todo nivel', 'Modula', 'Reserva', 'Averías', 'Otra / sin zona'].indexOf(z); return i < 0 ? 9 : i; };

// ====================================================================================================
// Calidad del slotting y tareas accionables. Necesita la medalla (oro / plata / bronce) de cada ubicación,
// que sale del plano 3D (calificacion.js): calDe(u) → { clase: 1 oro | 2 plata | 3 bronce, d: metros a la salida }.
// Objetivo: las ubicaciones oro con los artículos A (frecuencia de pedido) y cada cara de picking con capacidad
// para aguantar los días mínimos de venta sin resurtir.
// ====================================================================================================
export const TAREAS = {
  RESURTIR: ['Resurtir hoy', 'Bajar de la reserva a la posición de picking: lo que hay hoy alcanza para menos del mínimo.'],
  A_ORO: ['Mover A a oro', 'Artículo A sin ninguna posición de picking oro: cada pedido camina de más.'],
  AMPLIAR: ['Cambiar a ubicación más grande', 'La posición es pequeña para lo que se vende: ni llena aguanta los días mínimos.'],
  AMARRAR: ['Amarrar donde ya está', 'Ya está en una posición de picking que no tiene slotting: crear ahí su regla de reabastecimiento (máximo y mínimo), sin mover nada.'],
  ASIGNAR: ['Crear posición de picking', 'Se pide con frecuencia y solo está en reserva.'],
  SIN_RESPALDO: ['Sin respaldo en reserva', 'Picking por agotarse y no hay stock en reserva para resurtir: avisar a compras / abastecimiento.'],
  LIBERAR: ['Liberar ubicación oro', 'Ubicación oro ocupada por un artículo C o sin venta: dejarla para un A.'],
  SIN_VENTA: ['Reubicar sin venta', 'Artículo sin venta en 90 días: a bronce o a reserva, según la regla definida para los sin venta.'],
};
export const NOM_MED = ['Sin calificar', 'Oro', 'Plata', 'Bronce'];
const familia = (zona) => zona === 'Modula' ? 'M' : 'P';   // una Modula solo se cambia por otra bandeja de Modula

// occ[medalla][clase]: posiciones con stock por medalla (0 sin calificar, 1 oro, 2 plata, 3 bronce) y clase dominante (0 A, 1 B, 2 C o sin venta, 3 otra); lm[clase][medalla]: líneas 90 d
const grupoVacio = (area, zona) => ({ area, zona, occ: [0, 1, 2, 3].map(() => [0, 0, 0, 0]), vacM: [0, 0, 0, 0], lm: [0, 1, 2].map(() => [0, 0, 0, 0]), def: 0, con: 0, med: [0, 0, 0, 0], oroCon: 0, oroA: 0, oroB: 0, oroCS: 0, oroVac: 0, lTot: 0, lA: 0, lAm: [0, 0, 0, 0],
  cobs: [], bajo: 0, crit: 0, abCon: 0, abBajo: 0, resurt: 0, tareas: 0 });
/** Puntaje 0–100 de un grupo: 50 % A en oro (plata vale la mitad) · 25 % oro sin C ni sin venta · 25 % caras de A y B que aguantan el mínimo. */
export function puntaje(g) {
  const cA = g.lA > 0 ? (g.lAm[1] + 0.5 * g.lAm[2]) / g.lA : null, cO = g.oroCon > 0 ? 1 - g.oroCS / g.oroCon : null, cC = g.abCon > 0 ? 1 - g.abBajo / g.abCon : null;
  let s = 0, w = 0; for (const [c, p] of [[cA, 50], [cO, 25], [cC, 25]]) if (c != null) { s += c * p; w += p; }
  const score = w && g.lTot > 0 ? s / w * 100 : null;   // sin líneas de venta (área vacía) no se califica
  return { score, cA, cO, cC, medalla: score == null ? 0 : score >= 75 ? 1 : score >= 50 ? 2 : 3 };
}
/** Suma varios grupos en uno (para totales por área, por zona o de todo el CEDI). */
export function sumarGrupos(gs, area = 'Todas', zona = 'Todas') {
  const t = grupoVacio(area, zona);
  for (const g of gs) { for (const k of ['def', 'con', 'oroCon', 'oroA', 'oroB', 'oroCS', 'oroVac', 'lTot', 'lA', 'bajo', 'crit', 'abCon', 'abBajo', 'resurt', 'tareas']) t[k] += g[k];
    for (let k = 0; k < 4; k++) { t.med[k] += g.med[k]; t.lAm[k] += g.lAm[k]; t.vacM[k] += g.vacM[k]; for (let j = 0; j < 4; j++) t.occ[k][j] += g.occ[k][j]; for (let j = 0; j < 3; j++) t.lm[j][k] += g.lm[j][k]; } for (const c of g.cobs) t.cobs.push(c); }
  t.cobs.sort((x, y) => x - y); return cerrarGrupo(t);
}
function cerrarGrupo(g) { g.cobMed = g.cobs.length ? g.cobs[Math.floor(g.cobs.length / 2)] : null; Object.assign(g, puntaje(g)); return g; }

export function calidadSlotting(E, S, calDe, Pin = {}) {
  const P = { ...P_SLOT, ...S.P, ...Pin }, nu = E.ubic.cod.length, f = P.aprovecha / 100, ub = S.ub, art = S.art, minD = P.diasCaraMin;
  const med = new Uint8Array(nu), dist = new Float32Array(nu), area = new Array(nu);
  for (let u = 0; u < nu; u++) { const c = calDe(u); if (c) { med[u] = c.clase; dist[u] = c.d; } area[u] = areaDeCod(E.ubic.cod[u]); }
  const domK = (u) => { let k = 0; for (let i = 1; i < 6; i++) if (S.ubAbc[i][u] > S.ubAbc[k][u]) k = i; return CLASES_ABC[k]; };   // clase ABC con más unidades en la ubicación

  // ---- grupos área × zona (solo zonas de picking)
  const G = new Map(), g = (u) => { const k = area[u] + '|' + ub[u].zona; let x = G.get(k); if (!x) { x = grupoVacio(area[u], ub[u].zona); G.set(k, x); } return x; };
  const noUsar = new Set(['Bloqueado', 'Error de inventario']), EM = E.meta.estados_maestro || [];
  const libre = (u) => !bloqueada(E,u) && !ub[u].asig && ub[u].q === 0 && !(ub[u].reab && ub[u].reab.size) && !ub[u].reabAgot && !(E.ubic.pe && E.ubic.pe[u]) && !(E.ubic.cp && E.ubic.cp[u]) && E.ubic.m[u] && !noUsar.has(EM[E.ubic.em[u]]) && med[u] > 0 && (ub[u].volCm3 > 0 || ub[u].capU>0);
  const vac = new Map(), oroCS = new Map(), push = (M, k, u) => { let l = M.get(k); if (!l) M.set(k, l = []); l.push(u); };
  for (const r of ub) {
    if (!r.pick) continue; const u = r.u, x = g(u), m = med[u]; x.def++; x.med[m]++;
    if (!r.q) { x.vacM[m]++; if (m === 1) x.oroVac++; if (libre(u)) push(vac, area[u], u); continue; }
    x.con++; const k = domK(u); x.occ[m][k === 'A' ? 0 : k === 'B' ? 1 : k === 'C' || k === 'S' ? 2 : 3]++;
    if (m === 1) { x.oroCon++; if (k === 'A') x.oroA++; else if (k === 'B') x.oroB++; else if (k === 'C' || k === 'S') { x.oroCS++; if(r.skus.size===1 && !bloqueada(E,u) && r.zona!=="Modula") push(oroCS, area[u], u); } }
    if (r.cob != null) { x.cobs.push(r.cob); if (r.cob < minD) x.bajo++; if (r.cob < 1) x.crit++;
      if (k === 'A' || k === 'B') { x.abCon++; if (r.cob < minD) x.abBajo++; } }
  }
  for (const a of art) { const l90 = E.items[a.idx].l90 || 0; if (!a.caras.length) continue;
    for (const c of a.caras) { const x = g(c.u), p = a.qPick > 0 ? c.q / a.qPick : 0;
      x.lTot += l90 * p; if (a.abc === 'A') { x.lA += l90 * p; x.lAm[med[c.u]] += l90 * p; }
      const j = a.abc === 'A' ? 0 : a.abc === 'B' ? 1 : a.abc === 'C' ? 2 : -1; if (j >= 0) x.lm[j][med[c.u]] += l90 * p;
      if (a.resurt != null) x.resurt += a.resurt / a.caras.length; } }
  const sinFlag = (u) => E.ubic.ro && E.ubic.ro[u] === 0 ? 1 : 0;   // a igual medalla, primero las que ya admiten reabastecimiento en el maestro
  const porDist = (x, y) => med[x] - med[y] || sinFlag(x) - sinFlag(y) || dist[x] - dist[y];
  for (const l of vac.values()) l.sort(porDist); for (const l of oroCS.values()) l.sort(porDist);

  // ---- tareas
  const usada = new Set(), tareas = [], capEn = (u, it) => capacidadEn(E,ub[u],it,0,f,true).cap;   // null = sin medidas: capacidad desconocida
  const lMax=art.reduce((m,a)=>Math.max(m,a.hits||0),1);
  const peso = (it) => Math.min(9.9, 10 * Math.sqrt((art[it.idx].hits || 0) / lMax));   // dentro del mismo tipo, primero lo que más se pide
  const sirve = (u, it, o) => { const r = ub[u];
    if(!compatible(E,r,it) || r.reabAgot || r.skus.size>1 || r.reab?.size>1) return false;
    if(r.q>0){
      const origen=o.origen, j=[...r.skus][0], otro=E.items[j];
      if(origen==null || !otro || ub[origen].skus.size!==1 || !compatible(E,ub[origen],otro) ||
         (capEn(origen,otro)??0)<r.q || (otro.peso_u>=P.pesoPesado && ub[origen].base>ub[origen].rodilla))return false;
    }
    if (usada.has(u) || med[u] > o.maxMed || med[u] < (o.minMed || 1) || familia(r.zona) !== o.fam) return false;
    if (it.peso_u >= P.pesoPesado && r.base != null && r.base > r.rodilla) return false;                    // SST: lo pesado va en piso

    const c=capEn(u,it);
    if(normal(E.ubic.uomSlot?.[u])==='PACK' && !(it.u_caja>0))return false;
    return c!=null && c>=Math.max(1,o.minCap); };
  const buscar = (lista, it, o) => { if (lista) for (const u of lista) if (sirve(u, it, o)) return u; return null; };
  // la que más le cabe (a igual capacidad, la primera = la más cercana): cuando ninguna aguanta el mínimo, al menos la más grande
  const buscarMayor = (lista, it, o) => { let mejor = null, cm = -1; if (lista) for (const u of lista) if (sirve(u, it, o)) { const c = capEn(u, it) ?? -1; if (mejor == null || c > cm) { mejor = u; cm = c; } } return mejor; };
  // la más pequeña que aguanta el mínimo: deja las grandes para los que las necesitan (sin medidas, la primera = la más cercana)
  const buscarJusta = (lista, it, o) => { let mejor = null, cm = Infinity; if (lista) for (const u of lista) if (sirve(u, it, o)) { const c = capEn(u, it); if (c == null) return mejor ?? u; if (c < cm) { mejor = u; cm = c; } } return mejor; };
  // crear picking: la medalla que le toca (A oro, B plata, C bronce) y, si no hay, la siguiente (un C nunca a oro: habría que liberarla
  // después; un B no gasta oro mientras haya plata). Siempre la más pequeña que aguanta el mínimo, primero en el área de su reserva y
  // después en las demás; si ninguna aguanta el mínimo, la más grande que haya.
  const ORDEN_MED = { A: [1, 2, 3], B: [2, 1, 3], C: [3, 2] };
  const destinoNuevo = (ar, it, abc, need) => { const areas = [ar, ...[...vac.keys()].filter(k => k !== ar)], meds = ORDEN_MED[abc] || ORDEN_MED.C;
    for (const [fn, minCap] of [[buscarJusta, need], [buscarMayor, 1]]) for (const k of areas) for (const m of meds) { const u = fn(vac.get(k), it, { maxMed: m, minMed: m, minCap, fam: 'P' }); if (u != null) return u; }
    return null; };
  const notaDestino = (dest, ar, abc) => { if (dest == null) return ''; const meta = abc === 'A' ? 1 : abc === 'B' ? 2 : 3, m = med[dest];
    return (area[dest] !== ar && ar !== 'Otras' ? `No hay posición de picking libre en el área ${ar} donde quepa: se propone en el área ${area[dest]}; validar que sea de su flujo. ` : '') +
      (m !== meta ? `No hay ${NOM_MED[meta].toLowerCase()} libre: queda en ${NOM_MED[m].toLowerCase()}. ` : ''); };
  const nueva = (tipo, base, a, x) => { const it = E.items[a.idx], t = { tipo, prio: base + peso(it), i: a.idx, abc: a.abc, l90: it.l90 || 0, media: a.media, de: null, a: null, swap: false, q: null,
      area: null, zona: null, capAntes: a.capPick, cobAntes: a.diasCap, hoy: a.diasCara, resAntes: a.resurt, capDesp: null, cobDesp: null, resDesp: null, hoyDesp: null, medAntes: null, medDesp: null, resU: a.resU, resQ: a.resQ, nota: '', ...x };
    const ref = t.de != null ? t.de : t.a; if (ref != null) { t.area = area[ref]; t.zona = ub[ref].zona; }
    if (t.de != null && t.medAntes == null) t.medAntes = med[t.de]; if (t.a != null) { t.medDesp = med[t.a]; usada.add(t.a); }
    tareas.push(t); return t; };
  const conCambio = (a, cara, capNueva) => { const cap = a.capPick - cara.cap + capNueva; return { capDesp: cap, cobDesp: a.media > 0 ? cap / a.media : null, resDesp: a.media > 0 && cap > 0 ? a.caras.length * a.media / cap : null }; };
  const AB = art.filter(a => (a.abc === 'A' || a.abc === 'B')).sort((x, y) => (y.hits||0)-(x.hits||0));
  const hecho = new Map();   // artículo → tarea de cambio de ubicación que ya tiene

  // (un A con su cara amarrada vacía y fuera de oro no se resurte ahí: se re-amarra a oro y se surte en la nueva posición)
  // 1) A sin ninguna cara oro → ubicación oro vacía de su área que aguante el mínimo; si no hay, intercambio con una oro ocupada por C / sin venta
  for (const a of AB) {
    if (a.abc !== 'A' || !a.caras.length) continue; const it = E.items[a.idx];
    const meds = a.caras.map(c => med[c.u]).filter(m => m > 0); if (!meds.length) continue; const mejor = Math.min(...meds); if (mejor === 1) continue;
    const cara = a.caras.reduce((p, c) => c.q > p.q ? c : p), ar = area[cara.u], fam = familia(ub[cara.u].zona), volMin = ub[cara.u].volCm3 || 0;
    const need = Math.max(cara.q, Math.ceil((a.media || 0) * (objetivoWips(it,E.ubic.zonaSlot?.[cara.u])?.[0]??minD)) - (a.capPick - cara.cap));
    // orden: oro vacía que aguanta el mínimo → intercambio con una oro de C que lo aguanta → la oro vacía más grande → cualquier intercambio
    let dest = buscarJusta(vac.get(ar), it, { maxMed: 1, minCap: need, fam, volMin }), swap = false, nota = '';
    if (dest == null) { dest = buscarJusta(oroCS.get(ar), it, { origen:cara.u, maxMed: 1, minCap: need, fam, volMin }); swap = dest != null; }
    if (dest == null) dest = buscarMayor(vac.get(ar), it, { maxMed: 1, minCap: Math.max(1, cara.q), fam, volMin });
    if (dest == null) { dest = buscarMayor(oroCS.get(ar), it, { origen:cara.u, maxMed: 1, minCap: Math.max(1, cara.q), fam, volMin }); swap = dest != null; }
    if (dest == null && mejor === 3) { dest = buscar(vac.get(ar), it, { maxMed: 2, minCap: cara.q, fam, volMin }); if (dest != null) nota = 'No hay oro disponible en el área: sube a plata.'; }
    if (dest == null) nota = 'No hay ubicación oro vacía ni para intercambiar en el área ' + ar + ' donde quepa: primero liberar una oro.';
    const cE = dest != null ? capEn(dest, it) : null, cD = dest != null ? (cE ?? cara.cap) : null;
    const surte = dest != null && !swap && a.qPick === 0 && a.resQ > 0 && a.resU != null ? { surtirDe: a.resU, surtirQ: Math.min(a.resQ, cD) } : {};   // cara vacía: se surte de una vez en la oro
    hecho.set(a.idx, nueva('A_ORO', 88, a, { de: cara.u, a: dest, swap, q: cara.q, nota, capEst: dest != null && cE == null, ...(dest != null ? conCambio(a, cara, cD) : {}), ...surte }));
  }
  // 2) A / B cuya posición llena no aguanta el mínimo → ubicación vacía más grande, sin perder medalla
  for (const a of AB) {
    if (a.diasCap == null || !a.caras.length || (a.qPick===0 && a.resQ>0)) continue; const it = E.items[a.idx], minimo=objetivoWips(it,E.ubic.zonaSlot?.[a.caras[0].u])?.[0]??minD; if(a.diasCap>=minimo)continue;
    const previa = hecho.get(a.idx); if (previa?.a!=null) continue;
    const enMapa = a.caras.filter(c => med[c.u] > 0); if (!enMapa.length) continue;
    const cara = enMapa.reduce((p, c) => c.cap < p.cap ? c : p), ar = area[cara.u], fam = familia(ub[cara.u].zona);
    const need = Math.max(cara.q, Math.ceil(a.media * minimo) - (a.capPick - cara.cap)), mAct = med[cara.u] || 3, base = a.abc === 'A' ? 80 : 70;
    if (volUnit(it) > 0) {
      let dest = buscar(vac.get(ar), it, { maxMed: mAct, minCap: need, fam }), nota = '';
      if (dest == null) { dest = buscar(vac.get(ar), it, { maxMed: 3, minCap: need, fam }); if (dest != null) nota = 'La ubicación vacía que aguanta el mínimo tiene peor medalla: valore abrir otra cara en su lugar.'; }
      if (dest == null) nota = 'No hay ubicación vacía en el área ' + ar + ' con capacidad para ' + minimo + ' días: abrir otra cara de picking o programar ' + a.resurt.toFixed(1) + ' resurtidos al día.';
      const cE = dest != null ? capEn(dest, it) : null, cD = dest != null ? (cE ?? cara.cap) : null;
      hecho.set(a.idx, nueva('AMPLIAR', base, a, { de: cara.u, a: dest, q: cara.q, nota, capEst: dest != null && cE == null, ...(dest != null ? conCambio(a, cara, cD) : {}) }));
    } else hecho.set(a.idx, nueva('AMPLIAR', base, a, { de: cara.u, q: cara.q, nota: 'El artículo no tiene volumen en el ERP: la capacidad se tomó como lo que hay hoy. Medir el artículo o validar en piso.' }));
  }
  // 3) Resurtir hoy: stock de picking bajo el mínimo y hay reserva (se baja de la reserva con más inventario)
  for (const a of AB) {
    if (hecho.get(a.idx)?.a!=null || a.diasCara == null || a.diasCara >= (objetivoWips(E.items[a.idx],E.ubic.zonaSlot?.[a.caras[0]?.u])?.[0]??minD) || !(a.resQ > 0) || !a.caras.length) continue;
    const cara = a.caras.reduce((p, c) => (c.cap - c.q) > (p.cap - p.q) ? c : p), hueco = cara.cap - cara.q; if (hueco <= 0) continue;
    const q = Math.min(a.resQ, hueco), qp = a.qPick + q, libreAntes = !usada.has(cara.u);
    nueva('RESURTIR', a.diasCara < 1 ? (a.abc === 'A' ? 95 : 78) : (a.abc === 'A' ? 84 : 66), a, { de: a.resU, a: cara.u, q, medAntes: med[cara.u], hoyDesp: a.media > 0 ? qp / a.media : null, cobDesp: a.diasCap, capDesp: a.capPick, resDesp: a.resurt });
    if (libreAntes) usada.delete(cara.u);   // el destino es su propia cara: no se "consume"
  }
  // 4) A / B solo en reserva → crear posición de picking (oro para A, plata o mejor para B) en el área donde está su reserva
  const amarradosC = new Set(), hayW = S.reabItem && S.reabItem.size;
  // los nuevos que la regla ubica como C van a bronce; los C con venta que ya están en picking sin regla se amarran ahí (sin mover nada)
  for (const a of [...AB, ...art.filter(x => x.abc === 'C' && (x.nuevo || (hayW && !x.caras.length && x.fueraU != null && (E.items[x.idx].l90 || 0) > 0)))]) {
    const W = S.reabItem && S.reabItem.size, src = a.resU ?? (W ? a.fueraU : null), qSrc = a.resU != null ? a.resQ : (a.fueraQ || 0);
    if ((W ? a.caras.length : a.qPick > 0) || !(qSrc > 0) || src == null) continue; const it = E.items[a.idx], ar = area[src], need = Math.max(1, Math.ceil((a.media || 0) * (objetivoWips(it)?.[0]??minD)));
    // (no en ubicaciones especiales fuera del formato: desurtido, PTL, ajustes)
    // primero amarrar donde ya está: si tiene existencia en una posición de picking que nadie tiene amarrada, se crea ahí la regla (cero movimientos)
    if (W && a.fueraU != null && compatible(E,ub[a.fueraU],it) && ub[a.fueraU].skus.size===1 && !ub[a.fueraU].reab && !ub[a.fueraU].reabAgot && !usada.has(a.fueraU) && areaDeCod(E.ubic.cod[a.fueraU]) !== 'Otras') { const u = a.fueraU, mE = med[u] || 0, meta = a.abc === 'A' ? 1 : a.abc === 'B' ? 2 : 3, cE = capEn(u, it), cD = cE == null ? null : Math.max(a.fueraQ, cE);   // nunca menos de lo que ya tiene guardado
      nueva('AMARRAR', (a.abc === 'A' ? 86 : a.abc === 'B' ? 68 : 45) + 2, a, { de: u, a: u, q: a.fueraQ, capDesp: cD, cobDesp: cD != null && a.media > 0 ? cD / a.media : null, resDesp: cD && a.media > 0 ? a.media / cD : null,
        nota: (cE != null && cE < a.fueraQ ? 'Hoy tiene más unidades de las que caben según las medidas del maestro: validar la capacidad en piso antes de fijar el máximo. ' : '') + (!mE ? 'Posición fuera del plano: validar en piso.' : mE > meta ? `Queda en ${NOM_MED[mE].toLowerCase()}: después, al ordenar, llevarlo a ${meta === 1 ? 'oro' : 'plata u oro'}.` : '') });
      if (a.abc === 'C') amarradosC.add(a.idx); continue; }
    if (a.abc === 'C' && !a.nuevo) continue;   // C con venta: solo amarrar donde está; bajarlo de la reserva lo decide la regla de C (paso 4b)
    const dest = destinoNuevo(ar, it, a.abc, need);
    const cE = dest != null ? capEn(dest, it) : null, cD = dest != null ? (cE ?? qSrc) : null, q = dest != null ? Math.min(qSrc, cD) : null;
    nueva('ASIGNAR', a.abc === 'A' ? 86 : a.abc === 'B' ? 68 : 45, a, { de: src, a: dest, q, medAntes: 0, capEst: dest != null && cE == null, capDesp: cD, cobDesp: cD != null && a.media > 0 ? cD / a.media : null, resDesp: cD && a.media > 0 ? a.media / cD : null,
      nota: (a.nuevo ? `Artículo nuevo: se ubica como ${a.abc} según la regla de nuevos. ` : '') + notaDestino(dest, ar, a.abc) + (dest == null ? 'No hay ubicación de picking vacía en ' + ([...vac.keys()].join(', ') ? 'las áreas del flujo (' + [...vac.keys()].join(', ') + ')' : 'el flujo') + '.' : '') });
  }
  // 4b) C que se venden y solo están en reserva: posición de picking si queda espacio (bronce primero), de más a menos vendidos
  if (P.cPicking === 'espacio') for (const a of art.filter(x => x.abc === 'C' && !x.nuevo && x.qPick === 0 && x.resQ > 0 && x.resU != null).sort((x, y) => (y.hits||0)-(x.hits||0))) {
    if (amarradosC.has(a.idx)) continue;
    // ya tiene su posición amarrada en el WMS, vacía: se resurte ahí, no se crea otra
    if (a.caras.length) { const cara = a.caras.reduce((p, c) => (c.cap - c.q) > (p.cap - p.q) ? c : p), q = Math.min(a.resQ, Math.max(0, cara.cap - cara.q)); if (!(q > 0)) continue;
      const libreAntes = !usada.has(cara.u); nueva('RESURTIR', 40, a, { de: a.resU, a: cara.u, q, hoy: 0, medAntes: med[cara.u], hoyDesp: a.media > 0 ? q / a.media : null, cobDesp: a.diasCap, capDesp: a.capPick, resDesp: a.resurt });
      if (libreAntes) usada.delete(cara.u); continue; }
    const it = E.items[a.idx], ar = area[a.resU], need = Math.max(1, Math.ceil((a.media || 0) * (objetivoWips(it)?.[0]??minD)));
    const dest = destinoNuevo(ar, it, 'C', need);
    if (dest == null) continue;   // sin espacio: queda para la bajada preventiva
    const cE = capEn(dest, it), cD = cE ?? a.resQ, q = Math.min(a.resQ, cD);
    nueva('ASIGNAR', 40, a, { de: a.resU, a: dest, q, medAntes: 0, capEst: cE == null, capDesp: cD, cobDesp: a.media > 0 ? cD / a.media : null, resDesp: cD && a.media > 0 ? a.media / cD : null, nota: 'Artículo C con venta: había espacio de picking. ' + notaDestino(dest, ar, 'C') });
  }
  // 5) A con picking por agotarse y sin reserva
  for (const a of AB) { if (a.abc !== 'A' || a.diasCara == null || a.diasCara >= minD || a.resQ > 0 || !a.caras.length) continue;
    nueva('SIN_RESPALDO', 72, a, { de: a.caras.reduce((p, c) => c.q > p.q ? c : p).u, q: a.qPick }); }
  // 6) Oro ocupada por C / sin venta (las que no entraron en un intercambio) → bronce vacía de su área, o a reserva
  for (const [ar, lista] of oroCS) for (const u of lista) {
    if (usada.has(u)) continue; let i = -1, q = -1; for (const [j, qj] of ub[u].qi) if (qj > q) { q = qj; i = j; } if (i < 0) continue;
    const a = art[i], it = E.items[i]; if (a.nuevo || (a.abc === 'S' && P.sinVenta === 'dejar')) continue;
    if (a.abc === 'S' && P.sinVenta === 'reserva') { nueva('SIN_VENTA', 25, a, { de: u, a: null, q, nota: 'Regla de sin venta: pasar a reserva y liberar esta posición de picking.' }); continue; }
    const dest = buscar(vac.get(ar), it, { maxMed: 3, minMed: 3, minCap: q, fam: familia(ub[u].zona), volMin: ub[u].volCm3 });
    nueva('LIBERAR', a.abc === 'S' ? 55 : 50, a, { de: u, a: dest, q, nota: dest == null ? 'Sin bronce vacía en el área: pasar a reserva.' : '' });
  }
  // 7) Sin venta (no nuevos) según la regla: todas sus caras a bronce, o a reserva
  if (P.sinVenta === 'bronce' || P.sinVenta === 'reserva') for (const a of art) {
    if (a.abc !== 'S' || a.nuevo || !a.caras.length) continue; const it = E.items[a.idx];
    for (const c of a.caras) {
      if (usada.has(c.u) || tareas.some(t => t.de === c.u && t.i === a.idx)) continue;
      if (P.sinVenta === 'bronce') { if (med[c.u] === 3) continue;
        const dest = buscar(vac.get(area[c.u]), it, { maxMed: 3, minMed: 3, minCap: c.q, fam: familia(ub[c.u].zona), volMin: ub[c.u].volCm3 });
        nueva('SIN_VENTA', 30, a, { de: c.u, a: dest, q: c.q, nota: dest == null ? 'Sin bronce vacía en el área: pasar a reserva.' : 'Regla de sin venta: a bronce.' }); }
      else nueva('SIN_VENTA', 25, a, { de: c.u, a: null, q: c.q, nota: 'Regla de sin venta: pasar a reserva y liberar esta posición de picking.' });
    }
  }
  // Validación final común para asignaciones, traslados y resurtidos.
  const retenidas=[], tomadas=new Set();
  tareas.sort((x,y)=>y.prio-x.prio);
  const validas=tareas.filter(t=>{
    const it=E.items[t.i],r=ub[t.a],o=ub[t.de],mueve=t.tipo!=='SIN_RESPALDO';
    const descartar=motivo=>{retenidas.push({...t,motivo});return false};
    if(!mueve)return true;
    if(o && bloqueada(E,t.de))return descartar('Origen bloqueado o con trabajo pendiente');
    if(o?.pick && !compatible(E,o,it))return descartar('Origen fuera del alcance de slotting');
    if(o?.pick && o.q>0 && (o.skus.size>1 || (t.q>0 && (o.disponible?.get(t.i)||0)<t.q)))return descartar('Origen con varios artículos o saldo no disponible');
    if(o?.zona==='Modula' && t.a!=null && t.a!==t.de && t.tipo!=='RESURTIR')return descartar('Reslotting de Modula fuera de alcance');
    if(r && bloqueada(E,t.a))return descartar('Destino bloqueado o con movimiento o conteo pendiente en el WMS (puede haber ya un reabastecimiento en curso)');
    if(r && (!compatible(E,r,it)|| !E.ubic.m[t.a] || r.reabAgot || r.reab?.size>1))return descartar('Destino o unidad de demanda incompatible');
    if(t.swap && ((r.disponible?.get([...r.skus][0])||0)<r.q || r.reab?.size>1))return descartar('Intercambio con inventario restringido');
    if(r && !t.swap && (r.skus.size>1 || (r.q>0&&!r.skus.has(t.i)) || (r.reab?.size&&!r.reab.has(t.i))))return descartar('Destino de otro SKU');
    if(r && normal(E.ubic.uomSlot?.[t.a])==='PACK' && (!(it.u_caja>0) || t.q%it.u_caja!==0))return descartar('Se requiere empaque completo');
    if(r && t.tipo!=='RESURTIR' && t.tipo!=='AMARRAR' && (capEn(t.a,it)??0)<Math.max(1,t.q||0))return descartar('Capacidad insuficiente o desconocida');
    if((r && tomadas.has(t.a)) || (o?.pick && tomadas.has(t.de)))return descartar('Posición comprometida en otra tarea');
    if(o?.pick)tomadas.add(t.de);
    if(r){
      tomadas.add(t.a); if(o?.pick)tomadas.add(t.de);
      t.verificarDatos=!it.uom_demanda || E.ubic.elegible?.[t.a]==null || !E.ubic.uomSlot?.[t.a] || E.ubic.seguimiento?.[t.a]==null || !it.grupo_slot || !E.ubic.zonaSlot?.[t.a] || !(it.ancho_cm && it.largo_cm && it.alto_cm);
      t.capDudosa=t.tipo!=='RESURTIR' && r.volDudoso && !(r.capU>0) && !(r.reab?.get(t.i)>0) ? (()=>{ const v=volUnit(it), un=x=>v?Math.floor(x*f/v):null; return { wms:r.volWms, dim:r.volDim, uWms:un(r.volWms), uDim:un(r.volDim) }; })() : null;
      t.wips=t.media>0&&t.capDesp!=null?t.capDesp/(7*t.media):null;
      t.objetivo=objetivoWips(it,E.ubic.zonaSlot?.[t.a]);
    }
    return true;
  });
  tareas.length=0;for(const t of validas)tareas.push(t);
  tareas.sort((x, y) => y.prio - x.prio); tareas.forEach((t, k) => { t.n = k + 1; });
  const porUbic = new Map(), porItem = new Map(), porTipo = Object.fromEntries(Object.keys(TAREAS).map(k => [k, 0]));
  for (const t of tareas) { porTipo[t.tipo]++; for (const u of new Set([t.de, t.a])) if (u != null) push(porUbic, u, t); push(porItem, t.i, t);
    const ref = t.de != null && ub[t.de].pick ? t.de : t.a; if (ref != null && ub[ref].pick) g(ref).tareas++; }
  const grupos = [...G.values()].map(x => { x.cobs.sort((p, q) => p - q); return cerrarGrupo(x); }).sort((x, y) => x.area.localeCompare(y.area) || x.zona.localeCompare(y.zona));
  const por = (k) => [...new Set(grupos.map(x => x[k]))].map(v => sumarGrupos(grupos.filter(x => x[k] === v), k === 'area' ? v : 'Todas', k === 'zona' ? v : 'Todas'));
  return { P, retenidas, grupos, porArea: por('area'), porZona: por('zona'), total: sumarGrupos(grupos), tareas, porTipo, porUbic, porItem, med, dist, area };
}

/** Ahorro estimado si se ejecutan las tareas que cambian la cara de picking (A_ORO, AMPLIAR, ASIGNAR, LIBERAR) frente a hoy.
 *  Recorrido de una línea = ida y vuelta desde los muelles hasta el frente del módulo (distancia del Gemelo 3D, en ángulo recto por
 *  pasillos; el mezanine suma su penalización). Las líneas de 90 d de un artículo se reparten entre sus caras según las unidades.
 *  shortcut: cada viaje se toma como ida y vuelta por línea dividido entre "líneas por viaje"; no modela rutas de lotes (TSP). Con
 *  datos de pedidos (líneas por pedido y secuencia) se podría simular la ruta real. */
export function ahorroSlotting(E, S, Q, Pin = {}) {
  const P = { ...P_SLOT, ...S.P, ...Pin }, ida = (u) => u != null && Q.med[u] > 0 ? Q.dist[u] : null, l90 = (a) => E.items[a.idx].l90 || 0;
  const linCara = (a, u) => { const c = a.caras.find(c => c.u === u); return c && a.qPick > 0 ? l90(a) * c.q / a.qPick : 0; };
  let mHoy = 0, lineas = 0, sinPlano = 0, linReserva = 0;
  for (const a of S.art) { const l = l90(a); if (!l) continue;
    if (a.caras.length) for (const c of a.caras) { const d = ida(c.u), x = linCara(a, c.u); if (d == null) sinPlano += x; else { mHoy += 2 * d * x; lineas += x; } }
    else if (a.qPick === 0 && ida(a.resU) != null) { mHoy += 2 * ida(a.resU) * l; lineas += l; linReserva += l; }
    else sinPlano += l; }
  const porTipo = {}, vistos = new Set(); let ahorroM = 0, resDia = 0, nTareas = 0, linAsig = 0;
  for (const t of Q.tareas) {
    if (t.a == null || t.de == null || !['A_ORO', 'AMPLIAR', 'ASIGNAR', 'LIBERAR'].includes(t.tipo)) continue;
    const k = t.i + '|' + t.de; if (vistos.has(k)) continue; vistos.add(k);   // un artículo con dos tareas sobre la misma cara cuenta una vez
    const a = S.art[t.i], d0 = ida(t.de), d1 = ida(t.a); if (d0 == null || d1 == null) continue;
    let x = t.tipo === 'ASIGNAR' ? 2 * (d0 - d1) * l90(a) : 2 * (d0 - d1) * linCara(a, t.de);
    if (t.tipo === 'ASIGNAR') linAsig += l90(a);
    if (t.swap) { let i = -1, q = -1; for (const [j, qj] of S.ub[t.a].qi) if (qj > q) { q = qj; i = j; }   // el C / sin venta del destino pasa al origen
      if (i >= 0) x -= 2 * (d0 - d1) * linCara(S.art[i], t.a); }
    if (t.tipo === 'AMPLIAR' && t.resAntes != null && t.resDesp != null) resDia += t.resAntes - t.resDesp;
    ahorroM += x; nTareas++; porTipo[t.tipo] = (porTipo[t.tipo] || 0) + x;
  }
  const mes = 30 / 90, viaje = Math.max(1, P.lineasViaje), horas = (m) => m / viaje / Math.max(0.1, P.velPick) / 3600;
  return { P, lineas, sinPlano, linReserva, linAsig, nTareas, porTipo, resDia,
    mHoyMes: mHoy * mes / viaje, ahorroMMes: ahorroM * mes / viaje, pct: mHoy ? 100 * ahorroM / mHoy : null,
    hHoyMes: horas(mHoy * mes), ahorroHMes: horas(ahorroM * mes), ahorroResHMes: resDia * 30 * P.minResurt / 60,
    mLinHoy: lineas ? mHoy / lineas : null, mLinDesp: lineas ? (mHoy - ahorroM) / lineas : null };
}

// ---------------------------------------------------------------- picking por ondas
const sinTildes = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
/** Zona de destelle de un artículo: la primera cuyas palabras aparezcan en su sublínea o al inicio de su descripción; si ninguna, la que no tiene palabras. */
export function zonaDestello(it, destellos) {
  const sub = sinTildes(it.sublinea), des = sinTildes(it.desc);
  const k = destellos.findIndex(z => (z.palabras || []).some(p => { const w = sinTildes(p); return w && (sub.includes(w) || des.startsWith(w)); }));
  return k >= 0 ? k : destellos.findIndex(z => !(z.palabras || []).length);
}
/** Picking por ondas en viajes de carro: cada día que se vendió un artículo es una visita a su ubicación principal (no una por cliente),
 * y el recorrido de cada viaje crece con la distancia de sus visitas a su destello (en ángulo recto, más la subida al mezanine).
 * Compara hoy contra el estado tras las tareas que mueven caras de picking. ondas: /api/ondas.
 * shortcut: sin capacidad del carro no se arman viajes; se compara la distancia media por visita, que es la parte del recorrido que cambia el slotting. */
export function ahorroOndas(E, S, Q, calDe, ondas, destellos, Pin = {}, flujo = {}) {
  const P = { ...P_SLOT, ...S.P, ...Pin };
  if (!destellos || !destellos.length) return { sinDestello: true };
  const cen = new Map();   // centro de cada área, con las ubicaciones calificadas
  for (let u = 0; u < E.ubic.cod.length; u++) { const c = calDe(u); if (!c || c.x == null) continue; let s = cen.get(c.area); if (!s) cen.set(c.area, s = [0, 0, 0]); s[0] += c.x; s[1] += c.z; s[2]++; }
  const zonas = destellos.map(z => { const ps = (z.areas || []).map(a => cen.get(String(a))).filter(Boolean);
    return { ...z, punto: Array.isArray(z.punto) && z.punto.length === 2 ? z.punto : ps.length ? [ps.reduce((t, p) => t + p[0] / p[2], 0) / ps.length, ps.reduce((t, p) => t + p[1] / p[2], 0) / ps.length] : null,
      faltan: (z.areas || []).filter(a => !cen.has(String(a))), dHoy: 0, dDesp: 0, visitas: 0, arts: 0 }; });
  // ubicación principal de cada artículo, hoy y después de las tareas (la cara con más unidades; sin cara, la reserva)
  const caras = new Map();
  for (const a of S.art) if (a.caras.length) caras.set(a.idx, new Map(a.caras.map(c => [c.u, c.q])));
  const mover = (i, de, a) => { const m = caras.get(i); if (m && m.has(de)) { const q = m.get(de); m.delete(de); m.set(a, (m.get(a) || 0) + q); } };
  const vistos = new Set();
  for (const t of Q.tareas) {
    if (t.a == null || !['A_ORO', 'AMPLIAR', 'ASIGNAR', 'AMARRAR', 'LIBERAR', 'SIN_VENTA'].includes(t.tipo)) continue;
    const k = t.i + '|' + t.de; if (vistos.has(k)) continue; vistos.add(k);
    if (t.swap) { let i = -1, q = -1; for (const [j, qj] of S.ub[t.a].qi) if (qj > q) { q = qj; i = j; } if (i >= 0 && t.de != null) mover(i, t.a, t.de); }   // el C del destino pasa al origen
    if (t.tipo === 'ASIGNAR' || t.tipo === 'AMARRAR') caras.set(t.i, new Map([[t.a, t.q || 1]])); else if (t.de != null) mover(t.i, t.de, t.a);
  }
  const principal = (a, m) => { if (m && m.size) { let b = null, bq = -1; for (const [u, q] of m) if (q > bq) { bq = q; b = u; } return b; } return a.qPick === 0 ? a.resU : null; };
  const idxSku = new Map(E.items.map((it, i) => [it.sku, i]));
  let sinZona = 0, sinPlano = 0, vis = 0, dVisHoy = 0, dVisDesp = 0, ergoHoy = 0, ergoDesp = 0, resHoy = 0, resDesp = 0;
  const u0Area = (a) => { const u = hoyCara(a); const c = u != null && calDe(u); return c ? c.area : null; };
  const hoyCara = (a) => principal(a, a.caras.length ? new Map(a.caras.map(c => [c.u, c.q])) : null);
  ondas.sku.forEach((sku, s) => {
    const i = idxSku.get(sku); if (i == null) return; const a = S.art[i], dias = ondas.dias[s];
    const fA = u0Area(a), zf = fA && flujo[fA] && flujo[fA] !== 'auto' && flujo[fA] !== 'muelles' ? destellos.findIndex(x => x.nombre === flujo[fA]) : -1;   // el flujo elegido para el área manda sobre las palabras
    const z = zf >= 0 ? zf : zonaDestello(E.items[i], destellos), u0 = hoyCara(a), u1 = principal(a, caras.get(i)), c0 = u0 != null && calDe(u0), c1 = u1 != null && calDe(u1);
    if (z < 0 || !zonas[z].punto) { sinZona += dias.length; return; }
    if (!c0 || !c1 || c0.x == null || c1.x == null) { sinPlano += dias.length; return; }
    const Z = zonas[z], aMuelles = (c) => flujo[c.area] === 'muelles', aZ = (c) => aMuelles(c) ? c.d : Math.abs(c.x - Z.punto[0]) + Math.abs(c.z - Z.punto[1]) + c.sube, d0 = aZ(c0) * dias.length, d1 = aZ(c1) * dias.length;   // al destello del artículo; si su área fluye a muelles, la distancia a la puerta
    Z.arts++; Z.visitas += dias.length; Z.dHoy += d0; Z.dDesp += d1; vis += dias.length; dVisHoy += d0; dVisDesp += d1;
    if (c0.ergo < 3) ergoHoy += dias.length; if (c1.ergo < 3) ergoDesp += dias.length;
    if (!a.caras.length) resHoy += dias.length; if (!caras.get(i)) resDesp += dias.length;
  });
  return { P, zonas, dias: ondas.fechas.length, desde: ondas.fechas[0], hasta: ondas.fechas[ondas.fechas.length - 1], visitas: vis, sinZona, sinPlano,
    ergoHoy, ergoDesp, resHoy, resDesp, mVisHoy: vis ? dVisHoy / vis : null, mVisDesp: vis ? dVisDesp / vis : null, pctVis: dVisHoy ? 100 * (dVisHoy - dVisDesp) / dVisHoy : null };
}

/** Capacidad de picking instalada frente a la requerida por el slotting (en posiciones), en total, por medalla y por área.
 * Requerida: cada artículo que debe estar en picking (A, B, C con venta y nuevos según la regla) pide 1 posición, o más si con su tamaño
 * de cara de hoy no aguanta los días mínimos (hasta el máximo de ubicaciones de picking por artículo). A pide oro, B plata, C bronce. */
export function capacidadSlotting(E, S, Q, Pin = {}) {
  const P = { ...P_SLOT, ...S.P, ...Pin }, noUsar = new Set(['Bloqueado', 'Error de inventario']), EM = E.meta.estados_maestro || [];
  const T = () => ({ inactivas: 0, inactivasStock: 0, inst: 0, oro: 0, plata: 0, bronce: 0, sinCal: 0, ocupVenta: 0, ocupSinVenta: 0, vacias: 0, req: 0, reqA: 0, reqB: 0, reqC: 0 }), tot = T(), porArea = new Map();
  const g = (a) => { let x = porArea.get(a); if (!x) porArea.set(a, x = { area: a, ...T() }); return x; };
  const conVenta = (i) => { const a = S.art[i]; return a.nuevo || a.abc === 'A' || a.abc === 'B' || a.abc === 'C'; };
  for (const r of S.ub) {
    if (r.inactiva && r.pickZona && r.enPlano) for (const x of [tot, g(Q.area[r.u])]) { x.inactivas++; if (r.q > 0) x.inactivasStock++; }
    if (!r.pick || r.inactiva || bloqueada(E,r.u) || E.ubic.elegible?.[r.u]===0 || E.ubic.seguimiento?.[r.u]===1 || !r.enPlano || noUsar.has(EM[E.ubic.em[r.u]])) continue; const m = Q.med[r.u], ar = Q.area[r.u];
    for (const x of [tot, g(ar)]) { x.inst++; x[['sinCal', 'oro', 'plata', 'bronce'][m] || 'sinCal']++;
      if (!r.q) x.vacias++; else if ([...r.qi.keys()].some(conVenta)) x.ocupVenta++; else x.ocupSinVenta++; }
  }
  for (const a of S.art) {
    const debe = a.abc === 'A' || a.abc === 'B' || (a.abc === 'C' && (a.qPick > 0 || P.cPicking === 'espacio')) || (a.nuevo && P.nuevoComo !== 'reserva'); if (!debe) continue;
    const capCara = a.caras.length ? a.capPick / a.caras.length : 0, n = capCara > 0 && a.media > 0 ? Math.min(P.maxUbicPicking, Math.max(1, Math.ceil(a.media * P.diasCaraMin / capCara))) : 1;
    const ref = a.caras.length ? a.caras[0].u : a.resU, ar = ref != null ? Q.area[ref] : 'Otras', k = a.abc === 'A' ? 'reqA' : a.abc === 'B' ? 'reqB' : 'reqC';
    for (const x of [tot, g(ar)]) { x.req += n; x[k] += n; }
  }
  const liberables = P.sinVenta === 'dejar' ? 0 : tot.ocupSinVenta;
  return { P, tot, porArea: [...porArea.values()].filter(x => x.inst || x.req).sort((a, b) => String(a.area).localeCompare(String(b.area))), liberables,
    balance: tot.vacias + liberables - Math.max(0, tot.req - tot.ocupVenta),   // > 0 sobra espacio de picking; < 0 falta
    oroBal: tot.oro - tot.reqA, plataBal: tot.oro + tot.plata - tot.reqA - tot.reqB };
}

/** Bajada preventiva sin datos de ola: artículos con venta que dependen de la reserva (sin posición de picking, o con picking para menos de
 * un día), ordenados por la probabilidad de que caigan en pedidos hoy según su venta promedio (líneas al día como tasa: 1 − e^−λ).
 * Cantidad a bajar: los días mínimos de cara con la venta diaria, sin pasar de lo que hay en reserva. Cupo: resurtidos al día de la operación. */
export function bajadaPreventiva(E, S, Q, Pin = {}) {
  const P = { ...P_SLOT, ...S.P, ...Pin }, asignado = new Set(Q.tareas.filter(t => (t.tipo === 'ASIGNAR' || t.tipo === 'AMARRAR') && t.a != null).map(t => t.i)), out = [];
  for (const a of S.art) {
    const it = E.items[a.idx], l = it.l90 || 0; if (!(l > 0) || !(a.resQ > 0) || a.resU == null) continue;
    const motivo = a.qPick === 0 ? (asignado.has(a.idx) ? null : 'Sin posición de picking') : a.diasCara != null && a.diasCara < 1 ? 'El picking alcanza para menos de un día' : null;
    if (!motivo) continue;
    const lambda = l / 90, q = Math.min(a.resQ, Math.max(1, Math.ceil((a.media || 0) * P.diasCaraMin)));
    out.push({ i: a.idx, abc: a.abc, motivo, prob: 1 - Math.exp(-lambda), lineasDia: lambda, de: a.resU, q, media: a.media });
  }
  out.sort((x, y) => y.prob - x.prob || y.lineasDia - x.lineasDia);
  out.forEach((x, k) => { x.n = k + 1; x.enCupo = !(P.capResurt > 0) || k < P.capResurt; });
  return { lista: out, lineasDia: out.reduce((t, x) => t + x.lineasDia, 0), probables: out.filter(x => x.prob >= 0.5).length };
}

/** Tamaño de ubicación sugerido para cada artículo con venta y posición de picking: con su caja (unidades por caja × volumen unitario),
 * cuántas cajas necesita para los días mínimos y máximos de cara, y cuál es el tamaño de ubicación (capacidad volumétrica) más pequeño
 * de los que hay en picking que las recibe. Compara con la ubicación que tiene hoy (la cara con más unidades). */
export function tamanoSugerido(E, S, Pin = {}) {
  const P = { ...P_SLOT, ...S.P, ...Pin }, f = P.aprovecha / 100;
  const tam = new Map(); for (const r of S.ub) if (r.pick && r.enPlano && r.volCm3 && !bloqueada(E,r.u) && E.ubic.elegible?.[r.u]!==0 && E.ubic.seguimiento?.[r.u]!==1) { const k = Math.round(r.volCm3); const t = tam.get(k) || { vol: k, total: 0, libres: 0 }; t.total++; if (!r.q && !r.asig && !r.reab && !r.reabAgot) t.libres++; tam.set(k, t); }
  const tamanos = [...tam.values()].sort((a, b) => a.vol - b.vol), filas = [], cuenta = { pequena: 0, adecuada: 0, grande: 0, sinDato: 0 };
  for (const a of S.art) {
    const it = E.items[a.idx]; if (!(a.media > 0) || !a.caras.length) continue;
    const cara = a.caras.reduce((x, y) => y.q > x.q ? y : x), r = S.ub[cara.u], u = it.u_caja > 1 ? it.u_caja : 1, vCaja = volUnit(it) ? u * volUnit(it) : null;
    const wms = r.capU > 0;   // capacidad en unidades del WMS (ubicación tipo "Cada"): manda sobre el volumen
    if (!wms && (!vCaja || !r.volCm3)) { cuenta.sinDato++; continue; }
    const cajasMin = Math.max(1, Math.ceil(a.media * P.diasCaraMin / u)), cajasMax = Math.max(cajasMin, Math.ceil(a.media * P.diasCaraMax / u));
    const caben = (vol) => vCaja ? Math.floor(vol * f / vCaja) : 0, hoy = wms ? Math.floor(r.capU / u) : caben(r.volCm3);
    const sug = vCaja ? tamanos.find(t => caben(t.vol) >= cajasMin) || tamanos[tamanos.length - 1] : null;
    const veredicto = hoy < cajasMin ? 'pequena' : sug && sug.vol < r.volCm3 && hoy > 2 * cajasMax ? 'grande' : 'adecuada'; cuenta[veredicto]++;
    filas.push({ i: a.idx, abc: a.abc, u: cara.u, media: a.media, uCaja: u, vCaja, cajasMin, cajasMax, volHoy: r.volCm3, cajasHoy: hoy, diasHoy: hoy * u / a.media, wms,
      uHoy: wms ? r.capU : hoy * u, uMin: cajasMin * u, uMax: cajasMax * u,
      volSug: sug ? sug.vol : null, cajasSug: sug ? caben(sug.vol) : null, uSug: sug ? caben(sug.vol) * u : null, libresSug: sug ? sug.libres : 0, veredicto, alcanza: sug ? caben(sug.vol) >= cajasMin : false });
  }
  const orden = { pequena: 0, grande: 1, adecuada: 2 };
  filas.sort((x, y) => orden[x.veredicto] - orden[y.veredicto] || (E.items[y.i].l90 || 0) - (E.items[x.i].l90 || 0));
  return { filas, cuenta, tamanos };
}

/** Necesidad de ubicaciones por tamaño y medalla. Por cada artículo que debe estar en picking (misma regla que la capacidad):
 * la medalla que le toca (A oro, B plata, C bronce), las unidades de su cara (venta diaria × días de picking, al menos una unidad)
 * y el tamaño de ubicación más pequeño de su área, compatible con él, donde caben; si ninguno alcanza, varias caras del mayor
 * (hasta maxUbicPicking). La reserva lleva el resto de los días de la política (días de la clase − días de picking), en
 * posiciones de reserva del tamaño típico de su área. Se compara con lo instalado: una necesidad se cubre con una posición del
 * mismo tamaño o más grande y de la misma medalla o mejor (lo que se usa primero es lo más parecido, para no gastar oro). */
export function necesidadUbicaciones(E, S, Q, Pin = {}) {
  const P = { ...P_SLOT, ...S.P, ...Pin }, f = P.aprovecha / 100, h = Math.min(100, Math.max(50, +P.holgura || 100)) / 100;
  const noUsar = new Set(['Bloqueado', 'Error de inventario']), EM = E.meta.estados_maestro || [];
  const util = (r) => !r.inactiva && !bloqueada(E, r.u) && E.ubic.elegible?.[r.u] !== 0 && E.ubic.seguimiento?.[r.u] !== 1 && r.enPlano && !noUsar.has(EM[E.ubic.em[r.u]]);
  const clave = (r) => r.capU > 0 ? 'u' + r.capU : r.volCm3 > 0 ? 'v' + Math.round(r.volCm3) : null;
  const tipoDe = (r) => r.estiba || 'Sin tipo';
  // oferta de picking: por área · tipo · tamaño · medalla; candidatos de tamaño por área (uno por área · tipo · zona · tamaño)
  const oferta = new Map(), cand = new Map(), resVol = new Map(), resInst = new Map();
  for (const r of S.ub) {
    if (!util(r)) continue; const ar = Q.area[r.u];
    if (r.zona === 'Reserva') { resInst.set(ar, (resInst.get(ar) || 0) + 1); if (r.volCm3 > 0) { let l = resVol.get(ar); if (!l) resVol.set(ar, l = []); l.push(r.volCm3); } continue; }
    if (!r.pick) continue; const k = clave(r); if (!k) continue; const m = Q.med[r.u] || 0, tipo = tipoDe(r);
    const ko = ar + '|' + tipo + '|' + k + '|' + m; let o = oferta.get(ko);
    if (!o) oferta.set(ko, o = { area: ar, tipo, k, val: r.capU > 0 ? r.capU : r.volCm3, wms: r.capU > 0, med: m, inst: 0, libres: 0, dud: 0 });
    if (r.volDudoso && !(r.capU > 0)) o.dud++;
    o.inst++; if (!r.q && !r.asig && !(r.reab && r.reab.size) && !r.reabAgot) o.libres++;
    let l = cand.get(ar); if (!l) cand.set(ar, l = new Map()); const kc = tipo + '|' + r.zona + '|' + k; if (!l.has(kc)) l.set(kc, { r, tipo, k, val: o.val, wms: o.wms });
  }
  const mediana = (l) => { const v = [...l].sort((a, b) => a - b); return v[Math.floor(v.length / 2)]; };
  const todasRes = [...resVol.values()].flat(), resTip = new Map([...resVol].map(([a, l]) => [a, mediana(l)])), resGen = todasRes.length ? mediana(todasRes) : null;
  const nec = new Map(), arts = [], area = new Map();
  const A = (ar) => { let x = area.get(ar); if (!x) area.set(ar, x = { area: ar, req: [0, 0, 0, 0], reqH: [0, 0, 0, 0], inst: [0, 0, 0, 0], faltan: [0, 0, 0, 0], sinDato: 0, sinVol: 0, sinUbic: 0, noAlcanza: 0, pesados: 0, resReq: 0, resSinDato: 0, resInst: resInst.get(ar) || 0 }); return x; };
  // área del artículo: su cara de picking, su reserva, cualquier ubicación del plano donde tenga stock o la del slotting del WMS
  const enPlano = (u) => u != null && S.ub[u] && S.ub[u].enPlano, SIN_UB = 'Sin ubicación hoy';
  const refDe = (a) => { if (a.caras.length) return a.caras[0].u; if (a.resU != null) return a.resU;
    for (const d of (E.detPorItem && E.detPorItem[a.idx]) || []) if (enPlano(E.det.u[d])) return E.det.u[d];
    const w = S.reabItem && S.reabItem.get(a.idx); if (w) for (const x of w) if (enPlano(x.u)) return x.u; return null; };
  const candTodas = new Map(); for (const l of cand.values()) for (const [k, c] of l) if (!candTodas.has(k)) candTodas.set(k, c);
  for (const a of S.art) {
    const debe = a.abc === 'A' || a.abc === 'B' || (a.abc === 'C' && (a.qPick > 0 || P.cPicking === 'espacio')) || (a.nuevo && P.nuevoComo !== 'reserva'); if (!debe) continue;
    const it = E.items[a.idx], ref = refDe(a), ar = ref != null ? Q.area[ref] : SIN_UB, x = A(ar);
    const med = a.abc === 'A' ? 1 : a.abc === 'B' ? 2 : 3, k = a.abc === 'A' || a.abc === 'B' ? a.abc : 'C';
    const pol = Math.max(1, +P['pol' + k] > 0 ? +P['pol' + k] : +P.diasObjetivo || 30), d = a.media > 0 ? a.media : 0;
    const dPick = Math.min(pol, objetivoWips(it, ref != null ? E.ubic.zonaSlot?.[ref] : '')?.[0] ?? P.diasCaraMin);
    // la cara se mide en unidades (en picking se abre la caja): la caja completa solo se usa para mostrarla
    const uc = it.u_caja > 1 ? it.u_caja : 1, vU = volUnit(it), vCaja = vU ? uc * vU : null;
    const uPick = Math.max(1, Math.ceil(d * dPick)), uRes = d > 0 ? Math.max(0, Math.ceil(d * (pol - dPick))) : 0, pesado = it.peso_u >= P.pesoPesado;
    // tamaño: el más pequeño compatible donde cabe la cara; si ninguno, el mayor con varias caras
    let mejor = null, mayor = null;
    for (const c of (ar === SIN_UB ? candTodas : cand.get(ar) || new Map()).values()) {
      if (!compatible(E, c.r, it)) continue;
      let cap = c.wms ? c.val : vU ? Math.floor(c.val * f / vU) : null;
      if (cap > 0 && normal(E.ubic.uomSlot?.[c.r.u]) === 'PACK') cap = it.u_caja > 0 ? Math.floor(cap / it.u_caja) * it.u_caja : 0;   // solo empaques completos
      if (!(cap > 0)) continue;
      if (cap >= uPick && (!mejor || cap < mejor.cap)) mejor = { ...c, cap };
      if (!mayor || cap > mayor.cap) mayor = { ...c, cap };
    }
    const el = mejor || mayor, n = el ? (mejor ? 1 : Math.min(P.maxUbicPicking, Math.ceil(uPick / el.cap))) : 0, alcanza = !!el && n * el.cap >= uPick;
    const vRes = vU ? uRes * vU : null, tRes = resTip.get(ar) ?? resGen, nRes = uRes === 0 ? 0 : vRes != null && tRes ? Math.ceil(vRes / (tRes * f)) : null;
    x.req[med] += el ? n : 0; if (!el) { x.sinDato++; if (!vU) x.sinVol++; else x.sinUbic++; } else if (!alcanza) x.noAlcanza++; if (pesado) x.pesados++;
    if (nRes == null) x.resSinDato++; else x.resReq += nRes;
    if (el) { const kn = ar + '|' + el.tipo + '|' + el.k + '|' + med; let g = nec.get(kn); if (!g) nec.set(kn, g = { area: ar, tipo: el.tipo, k: el.k, val: el.val, wms: el.wms, med, req: 0, arts: 0 }); g.req += n; g.arts++; }
    arts.push({ i: a.idx, area: ar, ref, abc: a.abc, nuevo: a.nuevo, med, media: d, dPick, pol, uc, vCaja, uPick, cajas: uPick / uc, tipo: el ? el.tipo : null, val: el ? el.val : null, wms: el ? el.wms : false, cap: el ? el.cap : null, n, alcanza, uRes, nRes, pesado });
  }
  // asignación: por área y tipo, oro primero y lo grande primero; cada necesidad toma la posición más parecida que la cubre
  const filas = new Map(), fila = (o) => { const kf = o.area + '|' + o.tipo + '|' + o.k + '|' + o.med; let r = filas.get(kf); if (!r) filas.set(kf, r = { area: o.area, tipo: o.tipo, k: o.k, val: o.val, wms: o.wms, med: o.med, req: 0, reqH: 0, arts: 0, inst: 0, libres: 0, usadas: 0, faltan: 0, dud: 0 }); return r; };
  for (const o of oferta.values()) { const r = fila(o); r.inst += o.inst; r.libres += o.libres; r.dud += o.dud; A(o.area).inst[o.med] += o.inst; }
  const grupos = new Map(); for (const g of nec.values()) { const r = fila(g); r.req += g.req; r.reqH = Math.ceil(r.req / h); r.arts += g.arts; }
  for (const r of filas.values()) { const kg = r.area + '|' + r.tipo; let l = grupos.get(kg); if (!l) grupos.set(kg, l = []); l.push(r); }
  for (const l of grupos.values()) {
    const pool = l.filter(r => r.inst > 0).map(r => ({ r, libre: r.inst }));
    for (const r of l.filter(r => r.reqH > 0).sort((a, b) => a.med - b.med || b.val - a.val)) {
      let falta = r.reqH;
      const ok = pool.filter(p => p.libre > 0 && p.r.med > 0 && p.r.med <= r.med && p.r.wms === r.wms && p.r.val >= r.val).sort((a, b) => b.r.med - a.r.med || a.r.val - b.r.val);
      for (const p of ok) { if (!falta) break; const t = Math.min(falta, p.libre); p.libre -= t; p.r.usadas += t; falta -= t; }
      r.faltan = falta; const x = A(r.area); x.reqH[r.med] += r.reqH; x.faltan[r.med] += falta;
    }
  }
  const vols = arts.map(x => volUnit(E.items[x.i])).filter(v => v > 0), vTip = vols.length ? mediana(vols) : null;   // volumen del artículo típico que va a picking
  for (const r of filas.values()) r.uTip = r.wms ? r.val : vTip ? Math.floor(r.val * f / vTip) : null;
  const T = A('__tot'); area.delete('__tot');
  for (const x of area.values()) { for (const m of [0, 1, 2, 3]) { T.req[m] += x.req[m]; T.reqH[m] += x.reqH[m]; T.inst[m] += x.inst[m]; T.faltan[m] += x.faltan[m]; }
    for (const c of ['sinDato', 'sinVol', 'sinUbic', 'noAlcanza', 'pesados', 'resReq', 'resSinDato', 'resInst']) T[c] += x[c]; }
  const ordF = [...filas.values()].sort((a, b) => String(a.area).localeCompare(String(b.area)) || String(a.tipo).localeCompare(String(b.tipo)) || a.med - b.med || a.val - b.val);
  return { P, holgura: h, filas: ordF, porArea: [...area.values()].sort((a, b) => String(a.area).localeCompare(String(b.area))), tot: T, arts,
    sobran: ordF.reduce((t, r) => t + (r.med > 0 ? Math.max(0, r.inst - r.usadas) : 0), 0), resTipica: resGen, resTipicaU: resGen && vTip ? Math.floor(resGen * f / vTip) : null, vTip };
}

/** Ubicación ideal de cada artículo (con venta o con stock): su ABC del flujo y su ABC dentro del área donde está, la posición de picking
 * principal de hoy (la de más unidades) con su medalla y capacidad, la medalla que le toca (A oro, B plata o mejor, C y sin venta fuera de oro)
 * y la tarea que lo corrige. También el resumen de hoy frente a cómo quedaría si se ejecutan las tareas. */
export function ubicacionIdeal(E, S, Q, Pin = {}) {
  const P = { ...P_SLOT, ...S.P, ...Pin }, filas = [], ORO = 1, W = S.reabItem && S.reabItem.size ? S.reabItem : null;
  for (const a of S.art) {
    const it = E.items[a.idx]; if (!(it.l90 > 0) && !a.caras.length && !(a.resQ > 0) && !(W && W.has(a.idx))) continue;
    const cara = a.caras.length ? a.caras.reduce((x, y) => y.q > x.q ? y : x) : null, u = cara ? cara.u : a.resU;
    const meds = a.caras.map(c => Q.med[c.u]).filter(m => m > 0), mejor = meds.length ? Math.min(...meds) : 0, enOro = meds.includes(ORO);
    const ideal = a.abc === 'A' ? 1 : a.abc === 'B' ? 2 : a.abc === 'C' || a.abc === 'S' ? 3 : 0;
    const ts = Q.porItem.get(a.idx) || [], mov = ts.find(t => t.a != null && t.tipo !== 'RESURTIR');
    const sale = ts.some(t => (t.tipo === 'LIBERAR' || t.tipo === 'SIN_VENTA') && t.de != null && Q.med[t.de] === ORO);
    const bien = ideal === 0 ? null : ideal <= 2 ? mejor > 0 && mejor <= ideal : !enOro;
    const bienDesp = bien == null ? null : bien || (ideal <= 2 ? !!mov && mov.medDesp > 0 && mov.medDesp <= ideal : sale);
    filas.push({ i: a.idx, abc: a.abc, l90: it.l90 || 0, media: a.media, area: u != null ? Q.area[u] : 'Otras', u, pick: !!cara, med: cara ? Q.med[cara.u] : 0,
      cap: cara ? cara.cap : null, capEst: cara ? cara.est : null, cajas: cara && it.u_caja > 1 ? Math.floor(cara.cap / it.u_caja) : null,
      ideal, bien, bienDesp, tarea: mov || ts[0] || null, abcArea: null, rkArea: null, wms: null });
    if (W) { const wl = W.get(a.idx) || [], f = filas[filas.length - 1];   // slotting configurado hoy en el WMS frente al ideal
      if (wl.length) { const w = wl.reduce((x, y) => (Q.med[y.u] || 9) < (Q.med[x.u] || 9) ? y : x), m = Q.med[w.u] || 0;
        f.wms = { u: w.u, n: wl.length, max: w.max, min: w.min, med: m, pick: !!S.ub[w.u].pick,
          bien: ideal === 0 ? null : ideal <= 2 ? m > 0 && m <= ideal : !wl.some(x => Q.med[x.u] === ORO),
          corto: w.max > 0 && a.media > 0 && wl.reduce((t, x) => t + (x.max || 0), 0) < a.media * P.diasCaraMin,
          fuera: (a.qFuera || 0) > 0 }; } }
  }
  // ABC dentro de cada área, por líneas de 90 d (mismos cortes del ABC general)
  const porArea = new Map(); for (const f of filas) if (f.l90 > 0) { let l = porArea.get(f.area); if (!l) porArea.set(f.area, l = []); l.push(f); }
  for (const l of porArea.values()) { l.sort((x, y) => y.l90 - x.l90); const tot = l.reduce((s, f) => s + f.l90, 0); let ac = 0;
    l.forEach((f, k) => { const antes = 100 * ac / tot; ac += f.l90; f.abcArea = antes < P.abcA ? 'A' : antes < P.abcB ? 'B' : 'C'; f.rkArea = k + 1; }); }
  for (const f of filas) if (f.abcArea == null) f.abcArea = f.abc === 'S' ? 'S' : f.abc;
  const ord = { A: 0, B: 1, C: 2, S: 3, P: 4, F: 5 };
  filas.sort((x, y) => String(x.area).localeCompare(String(y.area)) || ord[x.abcArea] - ord[y.abcArea] || y.l90 - x.l90);
  // resumen hoy → con el slotting propuesto
  const cuenta = (fn) => filas.reduce((s, f) => s + (fn(f) ? 1 : 0), 0), conMov = new Set(Q.tareas.filter(t => (t.tipo === 'ASIGNAR' || t.tipo === 'AMARRAR') && t.a != null).map(t => t.i));
  const liberadas = Q.tareas.filter(t => ((t.tipo === 'LIBERAR' || t.tipo === 'SIN_VENTA') && t.de != null && Q.med[t.de] === ORO) || (t.tipo === 'A_ORO' && t.swap)).length;
  let asig = 0, asigSin = 0; for (const r of S.ub) if (r.pick && r.asig) { asig++; if (!r.q) asigSin++; }
  // posiciones de picking activas sin ningún artículo amarrado en el reabastecimiento: el WMS no las resurte
  const ubSin = W ? S.ub.filter(r => r.pick && !r.reab && !r.reabAgot && !(E.ubic.fuera && E.ubic.fuera[r.u])) : [];
  const ubAgot = W ? S.ub.filter(r => r.pick && r.reabAgot && !(E.ubic.fuera && E.ubic.fuera[r.u])) : [];
  const ubPick = S.ub.filter(r => r.pick && !(E.ubic.fuera && E.ubic.fuera[r.u])).length;
  // por qué queda cada pendiente de las tarjetas (para no explicar con una sola causa lo que tiene varias)
  const artM = new Map(S.art.map(a => [a.idx, a])), ubsDe = new Map(), destinos = new Set(Q.tareas.map(t => t.a).filter(u => u != null));
  E.det.u.forEach((u, k) => { const i = E.det.i[k]; let l = ubsDe.get(i); if (!l) ubsDe.set(i, l = []); l.push(u); });
  // dónde está la existencia de un artículo que no recibió posición (para explicar por qué)
  const dondeEsta = (i) => { const a = artM.get(i), us = ubsDe.get(i) || [];
    if (a && a.resQ > 0) return 'sinEspacio';
    if (us.some(u => destinos.has(u))) return 'intercambio';
    if (us.some(u => S.ub[u] && S.ub[u].reabAgot)) return 'amarradaOtro';
    if (us.some(u => S.ub[u] && S.ub[u].reab && !S.ub[u].reab.has(i))) return 'compartida';
    if (E.ubic.fuera && us.some(u => E.ubic.fuera[u])) return 'otroFlujo';
    return us.length ? 'otraZona' : 'agotado'; };
  const restoA = { amarrar: 0, plata: 0, sinOro: 0 }, restoP = {};
  for (const f of filas) {
    if (f.abc === 'A' && !f.bienDesp) { const t = (Q.porItem.get(f.i) || []).find(x => ['A_ORO', 'ASIGNAR', 'AMARRAR', 'AMPLIAR'].includes(x.tipo)), k = !t ? dondeEsta(f.i) : t.tipo === 'AMARRAR' ? 'amarrar' : t.a == null ? 'sinOro' : 'plata';
      restoA[k] = (restoA[k] || 0) + 1; }
    if (f.l90 > 0 && !f.pick && !conMov.has(f.i)) { const k = dondeEsta(f.i); restoP[k] = (restoP[k] || 0) + 1; } }
  const res = {
    restoA, restoP,
    aFuera: [cuenta(f => f.abc === 'A' && !f.bien), cuenta(f => f.abc === 'A' && !f.bienDesp)],
    bFuera: [cuenta(f => f.abc === 'B' && !f.bien), cuenta(f => f.abc === 'B' && !f.bienDesp)],
    csOro: [cuenta(f => (f.abc === 'C' || f.abc === 'S') && f.bien === false), cuenta(f => (f.abc === 'C' || f.abc === 'S') && f.bienDesp === false)],
    sinPick: [cuenta(f => f.l90 > 0 && !f.pick), cuenta(f => f.l90 > 0 && !f.pick && !conMov.has(f.i))],
    oroCS: [Q.total.oroCS, Math.max(0, Q.total.oroCS - liberadas)],
    bien: [cuenta(f => f.bien === true), cuenta(f => f.bienDesp === true)], conRegla: cuenta(f => f.bien != null), asig, asigSin,
    wms: W && { n: cuenta(f => f.wms), conRegla: cuenta(f => f.wms && f.wms.bien != null), bien: cuenta(f => f.wms && f.wms.bien === true), ventaSin: cuenta(f => f.l90 > 0 && !f.wms),
      sinVenta: cuenta(f => f.wms && f.abc === 'S'), corto: cuenta(f => f.wms && f.wms.corto), fuera: cuenta(f => f.wms && f.wms.fuera), noPick: cuenta(f => f.wms && !f.wms.pick),
      aMal: cuenta(f => f.abc === 'A' && f.wms && f.wms.bien === false),
      ubPick, ubSin: ubSin.map(r => ({ u: r.u, q: r.q, skus: [...r.skus], med: Q.med[r.u] || 0, asig: r.asig })),
      ubAgot: ubAgot.map(r => ({ u: r.u, q: r.q, skus: [...r.skus], sku: r.reabAgot, med: Q.med[r.u] || 0 })),   // amarradas a un artículo hoy sin existencia
      ubSinAsig: ubSin.filter(r => r.asig).length,   // asignadas a un artículo en el maestro, pero sin regla de reabastecimiento (sin máximo ni mínimo)
      ubSinStock: ubSin.filter(r => !r.asig && r.q > 0).length, ubSinVaciaUsa: (() => { const d = new Set(Q.tareas.map(t => t.a).filter(u => u != null)); return ubSin.filter(r => !r.asig && !r.q && d.has(r.u)).length; })(), ubSinStockAmarra: (() => { const am = new Set(Q.tareas.filter(t => t.tipo === 'AMARRAR').map(t => t.a)); return ubSin.filter(r => !r.asig && r.q > 0 && am.has(r.u)).length; })(), ubSinVacia: ubSin.filter(r => !r.asig && !r.q).length,
      ubSinMed: [1, 2, 3].map(m => ubSin.filter(r => !r.asig && !r.q && Q.med[r.u] === m).length) } };
  return { filas, res };
}
