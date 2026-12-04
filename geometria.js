// Geometría del CEDI: funciones puras (sin DOM ni three.js) para poder probarlas con Node.
// Código de ubicación: ÁREA(2) RACK(2) MÓDULO(2) NIVEL(2) POSICIÓN(2).

export const LAYOUT_DEFECTO = {
  version: 1,
  fondo: 1.0,          // profundidad del rack (m)
  pasillo: 3.0,        // pasillo libre entre bloques (m)
  ancho2: 2.4,         // frente de módulo de dos posiciones (m)
  ancho3: 2.6,         // frente de módulo de tres posiciones (m)
  anchoOtro: 2.4,      // frente para módulos de 1 o más de 3 posiciones
  altura: 1.5,         // altura (m), por nivel o total según alturaModo
  alturaModo: 'porNivel', // 'porNivel' | 'total'
  anchoFuente: 'regla',   // 'regla' (anchos confirmados) | 'maestro' (suma de anchuras del maestro WMS)
  areas: {},           // { '30': {x,y,z,rot,esc} }  origen local, orientación (grados) y escala
  modulos: {},         // { '30-05-12': {w, altoNivel, npos, tipo} }  correcciones por módulo
  medidasArea: {},     // medidas por área: { 'C': { fondo, pasillo, ancho2, ancho3, anchoOtro, altura } } (vacío = las generales)
  reglas: [],          // remodulación por rango: [{area, racks, mods, w, fondo, altoNivel, npos, niveles, modulos, pasillo}] (vacío = sin cambio)
};

// Modulas (almacenes verticales de bandejas). Código MOD0 + Modula (1 dígito) + bandeja (2) + compartimento (1): MOD01789 = Modula 1,
// bandeja 79, compartimento 10.
// Cada Modula = dos racks espalda con espalda (columna de adelante y de atrás); nivel = bandeja de esa columna; posición = compartimento.
// Editable en layout.json → "modulas". bloques: qué dígitos de los miles son de cada Modula:
// sus bandejas van primero (1–100) y las de MOD01xxx siguen (101–200).
export const MODULAS_DEFECTO = { area: 'MD', ids: [1, 2, 3], bloques: { 1: [0, 1], 2: [2], 3: [3] }, nombres: {}, compartimentos: 10, anchoBandeja: 3.05, pasoBandeja: 0.25,
  fondoBandeja: 0.9, entreModulas: 1.2, separacion: 1.5 };
let MODULAS = MODULAS_DEFECTO;
export function configurarModulas(cfg) { MODULAS = cfg === false ? { ...MODULAS_DEFECTO, ids: [] } : { ...MODULAS_DEFECTO, ...(cfg || {}) }; return MODULAS; }   // false = la bodega no tiene Modulas
export const nombreModula = (id) => MODULAS.nombres[id] || 'MODULA ' + id;
export const modulaDeRack = (rack) => MODULAS.ids[Math.ceil(rack / 2) - 1];   // par de racks (adelante, atrás) → número de Modula
function parseModula(cod) {
  const n = +cod.slice(3), dig = Math.floor(n / 1000), k = n % 1000, modula = MODULAS.ids.find(id => (MODULAS.bloques[id] || [id]).includes(dig));
  const idx = MODULAS.ids.indexOf(modula); if (idx < 0) return null;
  const c = MODULAS.compartimentos, bandeja = (MODULAS.bloques[modula] || [modula]).indexOf(dig) * Math.round(1000 / c) + Math.floor(k / c), col = bandeja % 2, nivel = Math.floor(bandeja / 2) + 1, pos = k % c + 1;
  const rack = 2 * idx + 1 + col, d2 = (v) => String(v).padStart(2, '0');
  return { cod, area: MODULAS.area, rack, mod: 1, nivel, pos, rackTxt: d2(rack), modTxt: '01', nivelTxt: d2(nivel), posTxt: d2(pos), modula, bandeja: bandeja + 1, columna: col ? 'atrás' : 'adelante' };
}
// Formato del código de ubicación (por bodega, en layout.formato.mascara). Letras de campo: A área, R rack/pasillo, M módulo/columna,
// N nivel, P posición; repetidas = ancho fijo ("AARRMMNNPP"), con "+" = largo variable ("R+-M+-N+"). '?' un carácter cualquiera,
// '*' cualquier tramo, 'texto' entre comillas = literal; cualquier otro carácter (-, ., /, espacio) es literal.
// En MAYÚSCULA el campo solo acepta dígitos; en minúscula ("r", "aa") acepta también letras (A=1, B=2 … Z=26, AA=27).
// Lo que falta vale 1 (área: "01"). Solo dígitos por defecto: así un código como "A001983959" no se toma por una ubicación.
export const MASCARA_DEFECTO = 'AARRMMNNPP';
const CAMPOS_MASCARA = { A: 'area', R: 'rack', M: 'mod', N: 'nivel', P: 'pos', a: 'area', r: 'rack', m: 'mod', n: 'nivel', p: 'pos' };
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\\/-]/g, '\\$&');
export function compilarMascara(mascara) {
  const m = String(mascara || '').trim(); if (!m) throw new Error('Formato vacío');
  let re = '', py = '', i = 0; const campos = [];
  while (i < m.length) {
    const c = m[i], k = CAMPOS_MASCARA[c];
    if (c === "'") { const j = m.indexOf("'", i + 1); if (j < 0) throw new Error('Falta cerrar la comilla'); re += escRe(m.slice(i + 1, j)); py += escRe(m.slice(i + 1, j)); i = j + 1; continue; }
    if (k) {
      let n = 0; while (m[i] === c) { n++; i++; } const vari = m[i] === '+'; if (vari) i++;
      if (campos.includes(k)) throw new Error(`El campo ${c} aparece dos veces`); campos.push(k);
      const cl = (c === c.toUpperCase() ? '[0-9]' : '[A-Za-z0-9]') + (vari ? '+' : `{${n}}`); re += `(?<${k}>${cl})`; py += `(${cl})`; continue;
    }
    const t = c === '?' ? '.' : c === '*' ? '.*?' : escRe(c); re += t; py += t; i++;
  }
  if (!campos.length) throw new Error('El formato no tiene ningún campo (A, R, M, N o P)');
  return { mascara: m, re: new RegExp('^' + re + '$', 'i'), re_py: '(?i)' + py, campos };   // re_py: lo usa proceso.py para contar excepciones
}
let FORMATO = compilarMascara(MASCARA_DEFECTO);
export function configurarFormato(f) { FORMATO = compilarMascara((f && f.mascara) || MASCARA_DEFECTO); return FORMATO; }
export const formatoActual = () => FORMATO;
const numCampo = (v) => /^\d+$/.test(v) ? +v : /^[A-Za-z]{1,3}$/.test(v) ? [...v.toUpperCase()].reduce((s, ch) => s * 26 + ch.charCodeAt(0) - 64, 0) : NaN;
export const areaModulas = () => MODULAS.ids.length ? MODULAS.area : null;
export function parseUbic(cod, fmt = FORMATO) {
  if (typeof cod !== 'string') return null;
  if (MODULAS.ids.length && /^MOD\d{5}$/i.test(cod)) return parseModula(cod.toUpperCase());
  const g = fmt.re.exec(cod); if (!g) return null;
  const v = g.groups, p = { cod, area: (v.area ?? '01').toUpperCase() };
  for (const k of ['rack', 'mod', 'nivel', 'pos']) { const n = v[k] == null ? 1 : numCampo(v[k]); if (!Number.isFinite(n)) return null; p[k] = n; p[k + 'Txt'] = v[k] ?? '01'; }
  if (p.rack > 999 || p.mod > 999 || p.nivel > 99 || p.pos > 999) return null;   // un campo absurdo es otro formato, no una ubicación
  return p;
}

// Propone un formato a partir de los códigos: toma la forma más común (9 = dígito, a = letra), parte en grupos por separador
// (o por cambio letra/dígito), deja como literal lo que no varía y asigna A R M N P a los grupos que varían.
export function detectarFormato(cods) {
  const forma = (c) => c.replace(/\d/g, '9').replace(/[A-Za-z]/g, 'a'), cuenta = new Map();
  for (const c of cods) if (typeof c === 'string' && c) { const f = forma(c); cuenta.set(f, (cuenta.get(f) || 0) + 1); }
  if (!cuenta.size) return MASCARA_DEFECTO;
  const S = [...cuenta].sort((a, b) => b[1] - a[1])[0][0], conSep = /[^9a]/.test(S), ej = cods.filter(c => typeof c === 'string' && forma(c) === S);
  const grupos = []; for (const t of S.match(/9+|a+|[^9a]+/g)) {   // [ini, fin, tipo]
    const ini = grupos.length ? grupos[grupos.length - 1][1] : 0; grupos.push([ini, ini + t.length, /^[9a]/.test(t) ? 'c' : 's']); }
  // con separadores, letras+dígitos pegados ("R01") forman un solo grupo; un prefijo de letras que no cambia queda como literal
  const gr = conSep ? grupos.reduce((o, g) => { const u = o[o.length - 1]; if (u && u[2] === 'c' && g[2] === 'c') u[1] = g[1]; else o.push([...g]); return o; }, []) : grupos;
  const muestra = ej.slice(0, 5000), varia = (a, b) => new Set(muestra.map(c => c.slice(a, b))).size > 1;
  let partes = gr.map(([a, b, t]) => ({ a, b, t, var: t === 'c' && varia(a, b) }));
  if (conSep) partes = partes.flatMap(p => { if (!p.var) return [p]; const m = ej[0].slice(p.a, p.b).match(/^([A-Za-z]+)(\d+)$/);
    return m && !varia(p.a, p.a + m[1].length) ? [{ ...p, b: p.a + m[1].length, var: false }, { ...p, a: p.a + m[1].length }] : [p]; });
  else partes = partes.flatMap(p => { if (!p.var || /a/.test(S.slice(p.a, p.b))) return [p];   // solo dígitos: pares (si sobra uno, el primero es más ancho)
    const L = p.b - p.a, n = Math.min(5, Math.max(1, Math.floor(L / 2))), out = []; let a = p.a;
    for (let i = 0; i < n; i++) { const w = i === 0 ? L - 2 * (n - 1) : 2; out.push({ ...p, a, b: a + w, var: true }); a += w; } return out; });
  const nv = partes.filter(p => p.var).length, orden = nv >= 5 ? 'ARMNP' : nv === 4 ? 'ARMN' : nv === 3 ? 'RMN' : nv === 2 ? 'RM' : 'R';
  let k = 0; return partes.map(p => {
    const txt = ej[0].slice(p.a, p.b);
    if (!p.var) return p.t === 's' && !/[ARMNP'?*]/.test(txt) ? txt : `'${txt}'`;
    let L = orden[k++]; if (!L) return conSep ? '*' : '?'.repeat(p.b - p.a);
    if (/a/.test(S.slice(p.a, p.b))) L = L.toLowerCase();   // el grupo trae letras (pasillo "A", "B"…)
    return conSep ? L + '+' : L.repeat(p.b - p.a);
  }).join('');
}

// Inicio (no centro) del rack sobre el eje transversal. Depende SOLO del número de rack.
export function rackZ(rack, layout = LAYOUT_DEFECTO) {
  const r = Number(rack);
  if (!Number.isInteger(r) || r < 0) throw new Error('Rack inválido: ' + rack);
  const d = layout.fondo, p = layout.pasillo;
  if (r === 0) return 0;
  return (d + p) + Math.floor((r - 1) / 2) * (2 * d + p) + (r % 2 === 0 ? d : 0);
}

export const claveModulo = (area, rack, mod) => `${area}-${String(rack).padStart(2, '0')}-${String(mod).padStart(2, '0')}`;

const MEDIDAS_AREA = ['fondo', 'pasillo', 'ancho2', 'ancho3', 'anchoOtro', 'altura'];
/** Medidas de un área: las generales del layout con las que el usuario fijó para esa área (layout.medidasArea[área]). */
export function medidasDe(layout, area) {
  const o = { ...layout }, m = (layout.medidasArea || {})[area] || {};
  for (const k of MEDIDAS_AREA) if (+m[k] > 0) o[k] = +m[k];
  return o;
}

function anchoRegla(npos, layout) {
  if (npos === 2) return layout.ancho2;
  if (npos === 3) return layout.ancho3;
  return layout.anchoOtro;
}

/**
 * Construye el modelo físico a partir de TODAS las ubicaciones definidas (maestro ∪ inventario).
 * ubics: [{cod, w (cm, opcional)}]. El modelo no depende de filtros ni búsquedas.
 */
export function construirModelo(ubics, layoutIn = {}) {
  configurarFormato(layoutIn.formato);
  const MDc = configurarModulas(layoutIn.modulas), reglasMD = !MDc.ids.length ? [] : [{ area: MDc.area, w: MDc.anchoBandeja, altoNivel: MDc.pasoBandeja, fondo: MDc.fondoBandeja },
    { area: MDc.area, racks: MDc.ids.map((_, i) => 2 * i + 1).filter(r => r > 1).join(','), pasillo: MDc.entreModulas }];
  // las Modulas van lado a lado con las bocas hacia el mismo pasillo: cada par de racks se corre en X y se alinea al frente de la primera
  const gruposMD = MDc.ids.map((_, i) => i).filter(i => i > 0).map(i => ({ area: MDc.area, racks: `${2 * i + 1}-${2 * i + 2}`, dx: i * (MDc.anchoBandeja + MDc.separacion), dz: -i * (2 * MDc.fondoBandeja + MDc.entreModulas) }));
  const layout = { ...LAYOUT_DEFECTO, ...layoutIn, areas: { ...(layoutIn.areas || {}) }, modulos: { ...(layoutIn.modulos || {}) }, grupos: [...gruposMD, ...(layoutIn.grupos || [])], reglas: [...reglasMD, ...(layoutIn.reglas || [])] };
  const areas = new Map();
  for (const u of ubics) {
    const p = parseUbic(u.cod);
    if (!p) continue;
    let a = areas.get(p.area);
    if (!a) { a = { area: p.area, racks: new Map(), modulos: new Map() }; areas.set(p.area, a); }
    const k = claveModulo(p.area, p.rack, p.mod);
    let m = a.modulos.get(k);
    if (!m) {
      m = { clave: k, area: p.area, rack: p.rack, mod: p.mod, niveles: new Map(), maxPos: 0 };
      a.modulos.set(k, m);
      let rk = a.racks.get(p.rack);
      if (!rk) { rk = { rack: p.rack, modulos: [], maxNivel: 0, minMod: 99, maxMod: 0 }; a.racks.set(p.rack, rk); }
      rk.modulos.push(m); rk.minMod = Math.min(rk.minMod, p.mod); rk.maxMod = Math.max(rk.maxMod, p.mod);
    }
    let nv = m.niveles.get(p.nivel);
    if (!nv) { nv = { pos: [], wcm: 0, wOk: true, wc: 0, hc: 0, lc: 0, dims: new Map() }; m.niveles.set(p.nivel, nv); }
    nv.pos.push(p.pos);
    if (u.w > 0) nv.wc = Math.max(nv.wc, u.w); if (u.h > 0) nv.hc = Math.max(nv.hc, u.h); if (u.l > 0) nv.lc = Math.max(nv.lc, u.l); nv.dims.set(p.pos, [+u.h || 0, +u.l || 0, +u.w || 0]);   // medida de una posición (cm) en el maestro
    if (u.w > 0) nv.wcm += u.w; else nv.wOk = false;
    m.maxPos = Math.max(m.maxPos, p.pos);
    const rk = a.racks.get(p.rack); rk.maxNivel = Math.max(rk.maxNivel, p.nivel);
  }
  for (const a of areas.values()) {
    const LA = medidasDe(layout, a.area);   // medidas propias del área (lo vacío toma la medida general)
    let maxMod = 0;
    const reglasA = layout.reglas.filter(r => String(r.area) === a.area);
    const delRack = (rack) => Object.assign({}, ...reglasA.filter(r => !r.racks || rangoRacks(r.racks).has(rack)).map(soloValores));
    const delModulo = (rack, mod) => Object.assign({}, ...reglasA.filter(r => (!r.racks || rangoRacks(r.racks).has(rack)) && (!r.mods || rangoRacks(r.mods).has(mod))).map(soloValores));
    // módulos propuestos: si una regla fija el número de módulos, se agregan los que faltan (solo estructura, sin ubicaciones)
    for (const rk of [...a.racks.values()]) {
      const R = delRack(rk.rack); rk.nivProp = R.niveles > 0 ? Math.round(R.niveles) : null; rk.modProp = R.modulos > 0 ? Math.round(R.modulos) : null;
      rk.fondo = R.fondo > 0 ? +R.fondo : LA.fondo;
      if (!rk.modProp) continue;
      const tipico = rk.modulos[0];
      for (let n = 1; n <= rk.modProp; n++) { const k = claveModulo(a.area, rk.rack, n); if (a.modulos.has(k)) continue;
        const m = { clave: k, area: a.area, rack: rk.rack, mod: n, niveles: new Map(), maxPos: tipico ? tipico.maxPos : 2, virtual: true, nposBase: tipico ? Math.max(...[...tipico.niveles.values()].map(v => v.pos.length)) : 2 };
        a.modulos.set(k, m); rk.modulos.push(m); rk.minMod = Math.min(rk.minMod, n); rk.maxMod = Math.max(rk.maxMod, n); }
    }
    for (const m of a.modulos.values()) {
      const ov = { ...delModulo(m.rack, m.mod), ...(layout.modulos[m.clave] || {}) };
      let npos = 0, wM = 0, wOk = true;
      if (m.virtual) npos = m.nposBase;
      for (const nv of m.niveles.values()) {
        nv.pos.sort((x, y) => x - y);
        npos = Math.max(npos, nv.pos.length);
        if (nv.wOk) wM = Math.max(wM, nv.wcm / 100); else wOk = false;
      }
      m.nposInferido = npos;
      m.npos = ov.npos > 0 ? ov.npos : npos;
      m.regular = m.npos <= 3 && m.maxPos <= 3;         // estantería de 1–3 posiciones por nivel
      m.ranuras = m.regular ? Math.max(m.npos, m.maxPos) : null;
      m.tipo = ov.tipo || (m.regular ? 'estanteria' : 'pequenas');
      m.wMaestro = wOk && wM > 0 ? Math.min(6, Math.max(0.3, wM)) : null;
      m.wRegla = anchoRegla(m.regular ? Math.max(m.npos, m.maxPos) : m.npos, LA);
      m.w = ov.w > 0 ? ov.w : (layout.anchoFuente === 'maestro' && m.wMaestro ? m.wMaestro : m.wRegla);
      m.provisional = !(ov.w > 0) && !(m.regular && (m.ranuras === 2 || m.ranuras === 3) && layout.anchoFuente === 'regla');
      m.corregido = !!(ov.w > 0 || ov.npos > 0 || ov.tipo || ov.altoNivel > 0);
      m.altoNivelOv = ov.altoNivel > 0 ? ov.altoNivel : null;
      m.pfila = ov.pfila > 0 ? Math.round(ov.pfila) : null;                       // posiciones por fila: la posición indica fila (alto) y columna (ancho)
      m.filas = m.pfila ? Math.ceil(Math.max(m.maxPos, m.npos) / m.pfila) : 1;
      // Canastas: posición con sus tres medidas del maestro de hasta 60 cm. Se dibujan con su medida real, no con la de una estiba.
      const niv = [...m.niveles.values()], esCan = (nv) => nv.hc > 0 && Math.max(nv.hc, nv.lc, nv.wc) <= CANASTA_MAX_CM;
      m.hCanasta = niv.length && niv.every(esCan) ? Math.max(...niv.map(nv => nv.hc)) : null;
      m.hNivel = m.altoNivelOv || null;
      m.altoFila = m.pfila ? (m.altoNivelOv || (m.hCanasta ? (m.hCanasta + 2) / 100 : 0.25)) : null;
      // Módulo solo de canastas (31 R01–R07, 37, 39): van una contra otra; el módulo mide lo que suman sus canastas, no el frente de una estiba.
      const dims = niv.flatMap(nv => [...nv.dims.values()]).filter(d => d.every(x => x > 0));
      const e = m.hCanasta && dims.length ? ejes(dims) : null;
      if (e && !(ov.w > 0)) {
        Object.assign(m, { contigua: true, iAlto: e.iAlto, fondoCanasta: e.fondo / 100 });
        const alto = Math.max(...dims.map(d => d[e.iAlto])) / 100;
        if (m.regular) { m.w = m.ranuras * e.frente / 100; m.hNivel = m.altoNivelOv || alto; }   // estantería por niveles: cada nivel mide una canasta
        else {   // sin niveles reales: se apilan (con regla de posiciones por fila, o hasta el alto de un nivel)
          const af = m.altoNivelOv || alto, n = Math.max(m.maxPos, m.npos);
          const arrume = ({ ...FILAS_CANASTA, ...(layout.filasCanasta || {}) })[Math.round(af * 100)];   // gavetas de alto por arrume según su altura (cm)
          const cols = m.pfila || Math.max(1, Math.ceil(n / (arrume || Math.max(1, Math.floor(LA.altura / af)))));
          m.pfila = cols; m.filas = Math.ceil(n / cols); m.altoFila = af; m.w = cols * e.frente / 100;
        }
      }
      if (!m.pfila && !m.regular) for (const nv of niv) if (esCan(nv) && nv.pos.length > 3) {   // canastas dentro de un rack de estibas (30 R23–R29): filas dentro del nivel
        const d = [...nv.dims.values()].filter(x => x.every(v => v > 0)), en = d.length ? ejes(d) : null; if (!en) continue;
        nv.porFila = Math.max(1, Math.floor(m.w * 100 / en.frente)); nv.filas = Math.ceil(nv.pos.length / nv.porFila);
        nv.altoFila = (Math.max(...d.map(x => x[en.iAlto])) + 4) / 100;
      }
      m.orden = ov.orden === 'columnas' ? 'columnas' : 'filas';   // cómo avanza la numeración: fila por fila o columna por columna
      m.inicio = ov.inicio === 'arriba' ? 'arriba' : 'abajo';      // dónde está la posición 01
      if (m.contigua && m.pfila && !m.altoNivelOv) {   // alto real de cada fila de la pila (la fila más alta manda)
        const altoF = new Array(m.filas).fill(0);
        for (const nv of m.niveles.values()) for (const [pos, d] of nv.dims) { const f = filaCol(m, pos).fila; if (d[m.iAlto] > 0) altoF[f] = Math.max(altoF[f], d[m.iAlto] / 100); }
        m.yFila = [0]; for (let f = 0; f < m.filas; f++) m.yFila.push(m.yFila[f] + (altoF[f] || m.altoFila));
      }
      maxMod = Math.max(maxMod, m.mod);
    }
    // Cuadrícula común por número de módulo: se reserva el ancho mayor entre racks.
    for (const rk of a.racks.values())   // rack solo de canastas contiguas: su fondo es el de la canasta (salvo regla de fondo)
      if (!(delRack(rk.rack).fondo > 0) && rk.modulos.every(m => m.contigua || m.virtual) && rk.modulos.some(m => m.contigua))
        rk.fondo = Math.max(...rk.modulos.filter(m => m.contigua).map(m => m.fondoCanasta));
    a.maxMod = maxMod;
    a.gridW = new Array(maxMod + 1).fill(0);
    const propio = (rk) => rk.modulos.every(m => m.contigua || m.virtual) && rk.modulos.some(m => m.contigua);   // rack solo de canastas contiguas
    const conGrid = [...a.racks.values()].filter(rk => !propio(rk));
    for (const m of a.modulos.values()) if (!conGrid.length || conGrid.includes(a.racks.get(m.rack))) a.gridW[m.mod] = Math.max(a.gridW[m.mod], m.w);
    for (let i = 0; i <= maxMod; i++) if (!(a.gridW[i] > 0)) a.gridW[i] = LA.ancho2; // hueco sin ningún rack: se conserva el espacio
    a.xStart = new Array(maxMod + 2).fill(0);
    a.xStart[1] = 0;                                   // el módulo 01 es el origen longitudinal
    for (let i = 2; i <= maxMod + 1; i++) a.xStart[i] = a.xStart[i - 1] + a.gridW[i - 1];
    a.xStart[0] = -a.gridW[0];                         // un eventual módulo 00 queda antes del origen
    for (const rk of a.racks.values()) if (conGrid.length && propio(rk)) {   // eje propio: sus módulos van seguidos, cada uno con su frente
      const w = new Array(maxMod + 1).fill(0); for (const m of rk.modulos) w[m.mod] = m.w;
      const tip = Math.max(...w); rk.xStart = new Array(maxMod + 2).fill(0);
      for (let i = 2; i <= maxMod + 1; i++) rk.xStart[i] = rk.xStart[i - 1] + (w[i - 1] || tip);
      rk.xStart[0] = -(w[0] || tip);
    }
    a.largo = a.xStart[maxMod + 1];
    let zmin = Infinity, zmax = -Infinity, ymax = 0, xmin = 0;
    const maxRack = Math.max(...a.racks.keys()), zR = [];
    for (let r = 0; r <= maxRack; r++) {
      const f = (n) => (a.racks.get(n) || {}).fondo || LA.fondo, pas = delRack(r).pasillo > 0 ? +delRack(r).pasillo : LA.pasillo;
      zR[r] = r === 0 ? 0 : r % 2 === 1 ? zR[r - 1] + f(r - 1) + pas : zR[r - 1] + f(r - 1);   // pasillo antes de cada impar; pares espalda con espalda
    }
    for (const rk of a.racks.values()) { rk.z = zR[rk.rack]; rk.dx = 0; rk.ex = false; }
    // Grupos de racks: un conjunto de racks del área se desplaza (dx, dz) y puede invertirse (ex: módulos, ez: orden de los racks)
    for (const gr of layout.grupos.filter(x => String(x.area) === a.area)) {
      const set = rangoRacks(gr.racks), rks = [...a.racks.values()].filter(r => set.has(r.rack)); if (!rks.length) continue;
      const z0 = Math.min(...rks.map(r => r.z)), z1 = Math.max(...rks.map(r => r.z + r.fondo));
      for (const r of rks) { if (gr.ez) r.z = z0 + z1 - r.z - r.fondo; r.z += +gr.dz || 0; r.dx = +gr.dx || 0; r.ex = !!gr.ex; r.grupo = gr; }
    }
    let xmax = -Infinity; xmin = Infinity;
    for (const rk of a.racks.values()) {
      const elevada = +((layout.areas[a.area] || {}).y) > 0.5, hMax = Math.max(0, ...rk.modulos.flatMap(m => [...m.niveles.values()].map(nv => nv.hc || 0)));
      rk.altoNivel = elevada && hMax > 0 ? Math.max(0.3, hMax / 100 + 0.12)   // mezanine: alto real de la ubicación + 12 cm de holgura
        : LA.alturaModo === 'total' ? LA.altura / Math.max(1, rk.maxNivel) : LA.altura;
      zmin = Math.min(zmin, rk.z); zmax = Math.max(zmax, rk.z + rk.fondo);
      const nMax = Math.max(1, rk.nivProp || 0, rk.maxNivel);   // alto real: cada módulo con su alto de nivel (bandejas, canastas, mezanine)
      ymax = Math.max(ymax, ...rk.modulos.map(m => m.pfila ? nMax * altoPila(m) : nMax * (m.hNivel || rk.altoNivel)));
      rk.modulos.sort((p, q) => p.mod - q.mod);
      [rk.x0, rk.x1] = enX(rk, xIni(a, rk, rk.minMod), rk.xStart ? rk.xStart[rk.maxMod + 1] : a.xStart[rk.maxMod] + a.gridW[rk.maxMod]);   // extremos reales del rack (ya desplazado)
      xmin = Math.min(xmin, rk.x0); xmax = Math.max(xmax, rk.x1);
    }
    a.bbox = { x0: xmin, x1: xmax, y0: 0, y1: ymax, z0: zmin, z1: zmax };
    a.tieneRack00 = a.racks.has(0);
  }
  const modelo = { layout, areas };
  modelo.origenes = origenesEsquematicos(modelo);
  return modelo;
}

// Colocación inicial: cada área en una cuadrícula dentro de la bodega (el usuario la mueve en "Distribución física").
export function origenesEsquematicos(modelo) {
  const res = {};
  let fila = 0, zFila = 0, fondoFila = 0;
  const lista = [...modelo.areas.values()].sort((p, q) => p.area.localeCompare(q.area));
  const W = (a) => a.bbox.x1 - a.bbox.x0, D = (a) => a.bbox.z1 - a.bbox.z0;
  const anchoMax = Math.max(...lista.map(W), 1.6 * Math.sqrt(lista.reduce((s, a) => s + (W(a) + 15) * (D(a) + 15), 0)));   // bodega genérica: áreas en cuadrícula, no en una sola fila
  for (const a of lista) {
    const ov = modelo.layout.areas[a.area];
    if (ov) { res[a.area] = { x: +ov.x || 0, y: +ov.y || 0, z: +ov.z || 0, rot: +ov.rot || 0, esc: +ov.esc > 0 ? +ov.esc : 1, ex: !!ov.ex, ez: !!ov.ez, esquematico: false, fuente: 'usuario', bajo: ov.bajo || '' }; continue; }
    {
      if (fila > 0 && fila + W(a) > anchoMax) { fila = 0; zFila += fondoFila + 15; fondoFila = 0; }
      res[a.area] = { x: -a.bbox.x0 + fila, y: 0, z: zFila - a.bbox.z0, rot: 0, esc: 1, esquematico: true, fuente: 'automática' };
      fila += W(a) + 15; fondoFila = Math.max(fondoFila, D(a));
    }
  }
  return res;
}

// Fila física (0 = abajo) y columna de una posición en un módulo con posiciones por fila.
function filaCol(m, pos) {
  const i = pos - 1;
  const col = m.orden === 'columnas' ? Math.floor(i / m.filas) : i % m.pfila;
  let fila = m.orden === 'columnas' ? i % m.filas : Math.floor(i / m.pfila);
  if (m.inicio === 'arriba') fila = m.filas - 1 - fila;
  return { fila, col };
}
const altoPila = (m) => m.yFila ? m.yFila[m.filas] : m.filas * m.altoFila;

// Medidas de una canasta: la más larga va a lo profundo; si una de las otras cambia entre posiciones (pila de la 39) es el alto,
// si no, el alto es la Altura del maestro. d = [[Altura, Longitud, Anchura], ...] en cm.
function ejes(d) {
  const mx = (i) => Math.max(...d.map(x => x[i])), iF = [0, 1, 2].reduce((b, i) => mx(i) > mx(b) ? i : b, 2);
  const varian = [0, 1, 2].filter(i => i !== iF && new Set(d.map(x => x[i])).size > 1);
  const iAlto = varian.length === 1 ? varian[0] : (iF === 0 ? 1 : 0), iFrente = 3 - iF - iAlto;
  return { iAlto, iFrente, frente: mx(iFrente), fondo: mx(iF) };
}
const xIni = (a, rk, mod) => (rk.xStart || a.xStart)[mod];

export const ESTIBA_M = 0.144;   // alto de una estiba EPAL (1,2 × 0,8 m)
// Arrumes de gavetas apiladas en el piso (área 37, confirmado por el usuario el 20-11-2026): las de 30 cm de alto van de a 7, las de 20 cm de a 9.
// Otras alturas: tantas como quepan en layout.altura. Editable en layout.json → filasCanasta {altoCm: gavetas}.
export const FILAS_CANASTA = { 20: 9, 30: 7 };
const CANASTA_MAX_CM = 60;
const CAMPOS_REGLA = ['w', 'fondo', 'altoNivel', 'npos', 'niveles', 'modulos', 'pasillo', 'pfila'];
const soloValores = (r) => ({ ...Object.fromEntries(CAMPOS_REGLA.filter(k => +r[k] > 0).map(k => [k, +r[k]])), ...(r.orden ? { orden: r.orden } : {}), ...(r.inicio ? { inicio: r.inicio } : {}) });

/** Ubicaciones definidas hoy vs. las que tendría la estructura propuesta por una regla (racks × módulos × niveles × posiciones). */
export function capacidadRegla(modelo, regla) {
  const a = modelo.areas.get(String(regla.area)); if (!a) return null;
  const racks = [...a.racks.values()].filter(r => !regla.racks || rangoRacks(regla.racks).has(r.rack));
  const modOk = (m) => !regla.mods || rangoRacks(regla.mods).has(m.mod);
  let actual = 0, propuesta = 0;
  for (const rk of racks) {
    const reales = rk.modulos.filter(m => !m.virtual && modOk(m)), todos = rk.modulos.filter(m => modOk(m) && (!rk.modProp || m.mod <= rk.modProp));
    for (const m of reales) for (const nv of m.niveles.values()) actual += nv.pos.length;
    const niv = rk.nivProp || rk.maxNivel;
    for (const m of todos) propuesta += niv * (m.pfila ? Math.max(m.maxPos, m.npos) : m.regular ? m.ranuras : m.npos);
  }
  return { racks: racks.length, actual, propuesta };
}

// Rango de racks escrito como "1-7" o "1,2,5" o "1-3,8".
export function rangoRacks(txt) {
  const s = new Set();
  for (const p of String(txt || '').split(',')) { const [a, b] = p.split('-').map(x => parseInt(x, 10)); if (Number.isInteger(a)) for (let r = a; r <= (Number.isInteger(b) ? b : a); r++) s.add(r); }
  return s;
}
const enX = (rk, x0, x1) => rk.ex ? [rk.dx - x1, rk.dx - x0] : [x0 + rk.dx, x1 + rk.dx];

export function cajaModulo(modelo, clave) {
  const [area] = clave.split('-');
  const a = modelo.areas.get(area); if (!a) return null;
  const m = a.modulos.get(clave); if (!m) return null;
  const rk = a.racks.get(m.rack);
  const hN = m.hNivel || rk.altoNivel;
  const maxN0 = rk.nivProp || Math.max(1, rk.maxNivel * (m.virtual ? 1 : 0), ...m.niveles.keys());
  if (m.pfila) { const filas = maxN0 * m.filas; const x0p = xIni(a, rk, m.mod); const [px0, px1] = enX(rk, x0p, x0p + m.w);
    return { x0: px0, x1: px1, y0: 0, y1: maxN0 * altoPila(m), z0: rk.z, z1: rk.z + rk.fondo, ranura: a.gridW[m.mod], virtual: !!m.virtual, niveles: filas, hN: m.altoFila }; }
  const maxN = maxN0;
  const x0 = xIni(a, rk, m.mod);
  const [gx0, gx1] = enX(rk, x0, x0 + m.w);
  return { x0: gx0, x1: gx1, y0: 0, y1: maxN * hN, z0: rk.z, z1: rk.z + rk.fondo, ranura: a.gridW[m.mod], virtual: !!m.virtual, niveles: maxN, hN };
}

// Caja local (metros, marco del área) de una ubicación. Devuelve null si el código no cumple el formato.
export function cajaUbic(modelo, cod) {
  const p = parseUbic(cod); if (!p) return null;
  const a = modelo.areas.get(p.area); if (!a) return null;
  const m = a.modulos.get(claveModulo(p.area, p.rack, p.mod)); if (!m) return null;
  const nv = m.niveles.get(p.nivel); if (!nv) return null;
  const rk = a.racks.get(p.rack);
  const hN = m.hNivel || rk.altoNivel;
  if (m.pfila) {   // fila = (posición − 1) ÷ posiciones por fila; columna = resto
    const cw = m.w / m.pfila, { fila, col } = filaCol(m, p.pos);
    const base = Math.max(0, p.nivel - 1) * altoPila(m), y0c = base + (m.yFila ? m.yFila[fila] : fila * m.altoFila), y1c = base + (m.yFila ? m.yFila[fila + 1] : (fila + 1) * m.altoFila);
    const x0c = xIni(a, rk, p.mod) + col * cw;
    const [cx0, cx1] = enX(rk, x0c, x0c + cw);
    return { x0: cx0, x1: cx1, y0: y0c, y1: y1c, z0: rk.z, z1: rk.z + rk.fondo, fila: fila + 1, columna: col + 1, fueraPropuesta: false };
  }
  let n, k;
  if (m.regular) { n = m.ranuras; k = Math.max(0, p.pos - 1); }
  else { n = nv.pos.length; k = nv.pos.indexOf(p.pos); }
  if (k < 0 || k >= n) return null;
  const y0 = Math.max(0, p.nivel - 1) * hN;
  if (nv.filas) {   // canastas en filas dentro del nivel, de abajo hacia arriba; si no caben en el nivel se comprimen
    const base = p.nivel === 1 ? ESTIBA_M : 0;   // en el piso del rack las canastas van sobre una estiba de madera (fotos del área 30)
    const af = Math.min(nv.altoFila, (hN - base) / nv.filas), cw = m.w / nv.porFila, col = k % nv.porFila, fila = Math.floor(k / nv.porFila);
    const xc = xIni(a, rk, p.mod) + col * cw, [cx0, cx1] = enX(rk, xc, xc + cw);
    return { x0: cx0, x1: cx1, y0: y0 + base + fila * af, y1: y0 + base + (fila + 1) * af, z0: rk.z, z1: rk.z + rk.fondo, fila: fila + 1, columna: col + 1, fueraPropuesta: !!(rk.nivProp && p.nivel > rk.nivProp) };
  }
  const x0 = xIni(a, rk, p.mod) + (k / n) * m.w;
  const [gx0, gx1] = enX(rk, x0, x0 + m.w / n);
  return { x0: gx0, x1: gx1, y0, y1: y0 + hN, z0: rk.z, z1: rk.z + rk.fondo, fueraPropuesta: !!((rk.nivProp && p.nivel > rk.nivProp) || (rk.modProp && p.mod > rk.modProp)) };
}

// Transformación área-local → mundo (misma convención que un Group de three.js con rotation.y).
// Espejo (ex: módulos, ez: racks) sobre el origen local del área, antes del giro: igual que una escala negativa en three.js.
export function aMundo(org, [x, y, z]) {
  if (org.ex) x = -x; if (org.ez) z = -z;
  const t = (org.rot || 0) * Math.PI / 180, s = org.esc || 1, c = Math.cos(t), sn = Math.sin(t);
  return [org.x + s * (x * c + z * sn), org.y + s * y, org.z + s * (-x * sn + z * c)];
}

export function esquinasMundo(org, b) {
  const r = [];
  for (const x of [b.x0, b.x1]) for (const y of [b.y0, b.y1]) for (const z of [b.z0, b.z1]) r.push(aMundo(org, [x, y, z]));
  return r;
}

// Mezanine: un área elevada (Y del área > 0,5 m) se apoya en una placa de estructura metálica con columnas cada ~6 m.
// Devuelve medidas en el marco local del área (el piso de la planta baja está en y = −alto).
export function mezanine(modelo, area) {
  const a = modelo.areas.get(area), org = modelo.origenes[area]; if (!a || !(org.y > 0.5)) return null;
  const b = a.bbox, m = 1, x0 = b.x0 - m, x1 = b.x1 + m, z0 = b.z0 - m, z1 = b.z1 + m, PASO = 6;
  const nx = Math.max(1, Math.round((x1 - x0) / PASO)), nz = Math.max(1, Math.round((z1 - z0) / PASO)), columnas = [];
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) columnas.push([x0 + (x1 - x0) * i / nx, z0 + (z1 - z0) * j / nz]);
  return { alto: org.y / (org.esc || 1), x0, x1, z0, z1, columnas, bajo: org.bajo || '' };
}

// Muelles de cargue (salida del CEDI): N puertas a lo largo del borde exterior del mezanine (o del área).
// layout.muelles = { area, n, ancho (m por puerta), lado: 'auto' | 'x0' | 'x1' | 'z0' | 'z1', camiones: [n.º de puerta con camión] }.
// 'auto': entre los bordes donde caben las puertas, el que queda más lejos del centro de las demás áreas (mira hacia afuera del CEDI).
export function muelles(modelo) {
  if (modelo.layout.muelles === false) return null;   // bodega sin muelles definidos: sin calificación por cercanía
  const cfg = { area: null, n: 4, ancho: 4, lado: 'auto', primero: 1, invertir: false, camiones: [], ...(modelo.layout.muelles || {}) };
  const a = modelo.areas.get(String(cfg.area)); if (!a) return null;
  const org = modelo.origenes[a.area], mz = mezanine(modelo, a.area), b = a.bbox;
  const R = mz || { x0: b.x0 - 1, x1: b.x1 + 1, z0: b.z0 - 1, z1: b.z1 + 1, alto: 0 };
  const lados = { x0: { fijo: 'x', v: R.x0, n: [-1, 0] }, x1: { fijo: 'x', v: R.x1, n: [1, 0] }, z0: { fijo: 'z', v: R.z0, n: [0, -1] }, z1: { fijo: 'z', v: R.z1, n: [0, 1] } };
  const medio = (k) => { const L = lados[k]; return L.fijo === 'x' ? [L.v, (R.z0 + R.z1) / 2] : [(R.x0 + R.x1) / 2, L.v]; };
  let lado = cfg.lado;
  if (!lados[lado]) {
    const otras = [...modelo.areas.values()].filter(x => x.area !== a.area).map(x => { const bb = x.bbox; return aMundo(modelo.origenes[x.area], [(bb.x0 + bb.x1) / 2, 0, (bb.z0 + bb.z1) / 2]); });
    const cx = otras.reduce((s, p) => s + p[0], 0) / Math.max(1, otras.length), cz = otras.reduce((s, p) => s + p[2], 0) / Math.max(1, otras.length);
    const largoDe = (k) => lados[k].fijo === 'x' ? R.z1 - R.z0 : R.x1 - R.x0, caben = Object.keys(lados).filter(k => largoDe(k) >= 0.9 * cfg.n * cfg.ancho);
    lado = (caben.length ? caben : Object.keys(lados)).reduce((m, k) => { const [x, , z] = aMundo(org, [...medio(k).slice(0, 1), 0, medio(k)[1]]), [xm, , zm] = aMundo(org, [medio(m)[0], 0, medio(m)[1]]);
      return Math.hypot(x - cx, z - cz) > Math.hypot(xm - cx, zm - cz) ? k : m; });
  }
  const L = lados[lado], largo = L.fijo === 'x' ? R.z1 - R.z0 : R.x1 - R.x0, centro = L.fijo === 'x' ? (R.z0 + R.z1) / 2 : (R.x0 + R.x1) / 2;
  const total = cfg.n * cfg.ancho, ini = centro - total / 2, puertas = [];
  for (let i = 0; i < cfg.n; i++) {
    const k = cfg.invertir ? cfg.n - 1 - i : i, t = ini + (k + 0.5) * cfg.ancho, loc = L.fijo === 'x' ? [L.v, t] : [t, L.v], n = cfg.primero + i;
    const [wx, , wz] = aMundo(org, [loc[0], 0, loc[1]]);
    puertas.push({ n, local: loc, mundo: [wx, wz], camion: cfg.camiones.includes(n) });
  }
  const eje = L.fijo === 'x' ? 'z' : 'x', sg = cfg.invertir ? 1 : -1, ns = L.n[0] + L.n[1];   // sg: lado del eje donde arranca la numeración
  // Escalera al mezanine en el extremo donde arranca la numeración, por fuera de la placa y pegada al borde de los muelles.
  let escalera = null;
  if (mz) {
    const peld = Math.ceil(mz.alto / 0.18), huella = 0.28, run = (peld - 1) * huella, tPlaca = eje === 'x' ? (sg > 0 ? R.x1 : R.x0) : (sg > 0 ? R.z1 : R.z0);
    escalera = { area: a.area, eje, sg, tPlaca, run, peld, alto: mz.alto, c0: L.v - ns * 1.7, c1: L.v - ns * 0.5 };
    escalera.cMin = Math.min(escalera.c0, escalera.c1); escalera.cMax = Math.max(escalera.c0, escalera.c1);
  }
  return { area: a.area, lado, normal: L.n, eje, inicio: sg, ancho: cfg.ancho, piso: -(R.alto || 0), largo, puertas, escalera };
}

// Inversa de aMundo: punto del mundo (x, z) → marco local del área (planta).
export function aLocal(org, x, z) {
  const t = (org.rot || 0) * Math.PI / 180, s = org.esc || 1, c = Math.cos(t), sn = Math.sin(t), dx = (x - org.x) / s, dz = (z - org.z) / s;
  let lx = dx * c - dz * sn, lz = dx * sn + dz * c; if (org.ex) lx = -lx; if (org.ez) lz = -lz;
  return [lx, lz];
}

// Altura del piso (sobre la planta del área) en un punto local de la escalera; null si el punto no está en la escalera.
export function altoEscalera(E, lx, lz) {
  const t = E.eje === 'x' ? lx : lz, c = E.eje === 'x' ? lz : lx, u = E.sg * (t - E.tPlaca);   // u = 0 en la placa, run abajo
  if (c < E.cMin || c > E.cMax || u < -0.05 || u > E.run + 0.3) return null;
  return E.alto * Math.max(0, Math.min(1, 1 - u / E.run));
}
