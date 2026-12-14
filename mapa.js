import { instalarRF } from './rf.js';
// Mapa 3D del CEDI (three.js con instancias). La geometría sale de geometria.js y no depende de filtros.
import * as THREE from './vendor/three.module.min.js';
import { OrbitControls } from './vendor/OrbitControls.js';
import { crearCaminata, crearTrafico } from './caminar.js?v=20261214c';   // versión: obliga al navegador a tomar el archivo nuevo
import { calificar, CLASES as MEDALLAS } from './calificacion.js';
import { instalarGuiaGemelo } from './gemelo_guia.js';
import { claseCob, TAREAS, zonaDestello } from './slotting.js';
import { ESTIBA_M, medidasDe, configurarModulas, nombreModula, modulaDeRack, mezanine, muelles, construirModelo, cajaUbic, cajaModulo, parseUbic, claveModulo, aMundo, esquinasMundo, LAYOUT_DEFECTO, capacidadRegla, areaModulas, compilarMascara, configurarFormato, detectarFormato, formatoActual } from './geometria.js';

const $ = (s) => document.querySelector(s);
const LIMITE_PLACAS = 9000;        // hasta esta cantidad de ubicaciones a la vista las placas llevan texto; con más, solo el color
const LIMITE_OBJETOS = 90000;      // máximo de ubicaciones dibujadas a la vez (hoy ~63 mil con las Modulas; con 60 mil se recortaban las últimas)
const AUTO_DETALLE = 30000;        // en vista automática, por debajo de esto se pasa a detalle (cualquier área sola)
const CERCA_DETALLE = 90;          // vista automática: con la cámara a menos de estos metros del punto mirado se pasa a detalle
const LIMITE_CONTORNOS = 60000;    // hasta esta cantidad se dibuja el contorno de cada ubicación
const V8 = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]];
const ARISTAS = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]].map(([a, b]) => [V8[a], V8[b]]);
const C = {
  edad: ['#2b8a3e', '#94d82d', '#fab005', '#e8590c', '#c92a2a'], sinFecha: '#adb5bd', vacia: '#e3e9ec', atenuado: '#d3dade', resalte: '#e6007e',
  cat: ['#2b8a3e', '#1864ab', '#c92a2a', '#6741d9', '#e8590c', '#8d6e63', '#868e96'],
  svAlto: '#d9480f', svBajo: '#f59f00', svOk: '#2b8a3e', sinFuente: '#7b8fa1', pend: '#7048e8', defOk: '#0b7285', defNo: '#d6336c',
  rot: ['#2b8a3e', '#94d82d', '#fab005', '#e8590c', '#a61e4d'],
  venc: ['#862e9c', '#e03131', '#f76707', '#fab005', '#2b8a3e'], sinCad: '#c3ccd2', cadDud: '#5c7cfa',
  ocupUb: { 'Llena': '#0b5560', 'Parcialmente lleno': '#3bc9db', 'Error de inventario': '#e03131', 'Bloqueado': '#343a40' }, ocupOtro: '#adb5bd',
  ocupMod: ['#c5f6fa', '#66d9e8', '#22b8cf', '#0c8599', '#0b5560'],
  mov: ['#2b8a3e', '#94d82d', '#fab005', '#e8590c', '#c92a2a'],
  mezcla: ['#74c0fc', '#4263eb', '#f08c00', '#c2255c'], clase: { M: '#2b8a3e', F: '#1c7ed6', P: '#7048e8' },
  zona: { 'Picking': '#1c7ed6', 'Picking a todo nivel': '#15aabf', 'Modula': '#f08c00', 'Reserva': '#7048e8', 'Averías': '#c92a2a', 'Otra / sin zona': '#adb5bd' },
  estiba: ['#1864ab', '#2b8a3e', '#e8590c', '#9c36b5', '#0b7285', '#f59f00', '#c2255c', '#5c940d', '#364fc7', '#d9480f', '#087f5b', '#862e9c', '#495057', '#a61e4d'],
  abc: { A: '#2b8a3e', B: '#94d82d', C: '#fab005', S: '#e03131', F: '#7b8fa1', P: '#7048e8' },
  medalla: ['#dee2e6', '#d4a017', '#a9b4bb', '#b0652b'],   // sin calificar · oro · plata · bronce
  punto: ['', '#ffc61a', '#e3e9ed', '#c8691c'],             // puntos de medalla (más vivos para verse sobre cualquier color)
  reab: { '0r': '#e03131', '0n': '#5f1a7a', '1r': '#f76707', '1n': '#ae3ec9', '2r': '#2b8a3e', '2n': '#e599f7', sobra: '#1c7ed6', sv: '#868e96', no: '#d5dce0' },   // reabasto: días que le dura × reserva
  cob: ['#d6261f', '#d6261f', '#f2a900', '#2b8a3e', '#2b8a3e'], cobSV: '#868e96', cobNo: '#d5dce0',   // semáforo: rojo no aguanta el mínimo · amarillo justa · verde bien   // cobertura de la posición de picking: < 1 d · bajo el mínimo · justa · bien · sobrada
  slotw: { stock: '#e03131', asig: '#ae3ec9', vacia: '#fab005', si: '#2b8a3e' },   // slotting del WMS: sin asignar con stock · asignada sin reabastecimiento · sin asignar vacía · amarrada
  conteo: ['#2b8a3e', '#fab005', '#e8590c', '#c92a2a', '#adb5bd'],          // este año · año anterior · antes · sin fecha · no está en el maestro
  conteoMod: ['#2b8a3e', '#94d82d', '#fab005', '#e8590c', '#c92a2a'],       // 100 % · ≥ 75 % · ≥ 50 % · > 0 % · 0 % contadas este año
};
const NOM_ROT = ['Alta: ≤ 30 días de inventario', 'Media: 31–90 días', 'Baja: 91–180 días', 'Muy baja: > 180 días', 'Sin venta en 90 días'];
const NOM_VENC = ['Vencido al corte', 'Vence en ≤ 30 días', 'Vence en 31–90 días', 'Vence en 91–180 días', 'Vence en > 180 días'];
const NOM_MOV = ['Movimiento en ≤ 7 días', '8–30 días sin movimiento', '31–90 días', '91–180 días', '> 180 días sin movimiento'];
const NOM_MEZ = ['1 referencia', '2–3 referencias', '4–9 referencias', '10 o más referencias'];
const NOM_OCM = ['< 25% de posiciones con stock', '25–49%', '50–74%', '75–99%', '100% ocupado'];
const MODOS = ['antig', 'estado', 'sinventa', 'rot', 'venc', 'ocup', 'mov', 'mezcla', 'clase', 'def', 'zona', 'estiba', 'abc', 'conteo', 'medalla', 'cob', 'reab', 'slotw'];
const SIEMPRE = new Set(['ocup', 'zona', 'estiba', 'conteo', 'medalla', 'slotw']);   // se colorean también las ubicaciones vacías
const ABC_K = ['A', 'B', 'C', 'S', 'F', 'P'];
const ORDEN_Z = ['Picking', 'Picking a todo nivel', 'Modula', 'Reserva', 'Averías', 'Otra / sin zona'];
const NOM_ABC = { A: 'A · alta frecuencia de picking', B: 'B · media', C: 'C · baja', S: 'Sin venta en 90 días', F: 'Sin fuente de ventas', P: 'Pendiente de clasificación' };
const LIM_EDAD = [90, 180, 365, 730];
const NOM_IND = { antig: 'Antigüedad de existencias', estado: 'Estado de inventario', sinventa: 'Stock sin venta', rot: 'Rotación', venc: 'Vencimiento', ocup: 'Ocupación',
  mov: 'Días sin movimiento', mezcla: 'Uni / multiproducto', clase: 'Universo', def: 'Definición en el maestro',
  zona: 'Zona: picking / picking a todo nivel / reserva', conteo: 'Conteo: ubicaciones contadas este año', estiba: 'Slotting: tipo de estiba', abc: 'Slotting: ABC por frecuencia', medalla: 'Calificación: oro / plata / bronce', cob: 'Slotting: cobertura de la posición de picking', reab: 'Reabasto: días que le dura la posición y reserva', slotw: 'Slotting WMS: posiciones de picking con y sin artículo amarrado' };
const PLACA = new THREE.PlaneGeometry(1, 1);
const DIAS_REAB = [null, 7, 30];   // cortes de días del reabasto (el primero es E.P.diasCaraMin)
const ORDEN_SW = ['stock', 'asig', 'vacia', 'si'];   // de peor a mejor
const ORDEN_REAB = ['0n', '0r', '1n', '1r', '2n', '2r', 'sobra', 'sv', 'no'];   // de más a menos urgente
// Letras de las placas: cada carácter en una celda; la placa se arma con rectángulos de esta textura (así cada una lleva sus números exactos).
const GLIFOS = (() => { const chars = ' 0123456789.,:/+-%abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZáéíóúñ▲▼✖', CW = 56, CH = 64, COLS = 16, FILAS = Math.ceil((chars.length + 1) / COLS), W = 1024, H = 512, m = new Map(); let tex = null;
  const hacer = () => { const cv = document.createElement('canvas'), c = cv.getContext('2d'); cv.width = W; cv.height = H; c.fillStyle = '#fff'; c.textBaseline = 'middle'; c.font = '700 46px "Segoe UI", "Segoe UI Symbol", Arial, sans-serif';
    [...chars].forEach((ch, k) => { const x = (k % COLS) * CW, y = Math.floor(k / COLS) * CH, w = Math.min(CW - 4, Math.ceil(c.measureText(ch).width) || 14); c.fillText(ch, x + 2, y + CH / 2 + 2);
      m.set(ch, { u0: (x + 1) / W, u1: (x + 3 + w) / W, v0: 1 - (y + CH) / H, v1: 1 - y / H, a: (w + 2) / CH }); });
    const k = chars.length, x = (k % COLS) * CW, y = Math.floor(k / COLS) * CH; c.fillRect(x, y, CW, CH); m.set('lleno', { u0: (x + 8) / W, u1: (x + CW - 8) / W, v0: 1 - (y + CH - 8) / H, v1: 1 - (y + 8) / H, a: 1 });
    tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; };
  return { de: (ch) => { if (!tex) hacer(); return m.get(ch) || m.get(' '); }, textura: () => { if (!tex) hacer(); return tex; } }; })();
// Texturas de la vista realista: en blanco y gris para que el color del indicador las tiña.
function lienzo(w, h, f) { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; f(cv.getContext('2d')); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; }
// Texturas procedurales reproducibles, sin descargas durante el recorrido.
function grano(c, n, cantidad, alfa) {
  let semilla = 191;
  const azar = () => (semilla = semilla * 16807 % 2147483647) / 2147483647;
  c.save(); c.globalAlpha = alfa;
  for (let i = 0; i < cantidad; i++) {
    c.fillStyle = azar() < .55 ? '#263442' : '#fff';
    c.fillRect(azar()*n, azar()*n, 1 + azar()*3, 1 + azar()*2);
  }
  c.restore();
}

function embalaje(canasta, natural) {
  const mat = new THREE.MeshPhongMaterial({
    map: canasta ? TEX.canasta() : TEX.carton(),
    specular: canasta ? 0x353d46 : 0x101010, shininess: canasta ? 38 : 9
  });
  if (natural) {
    // Reservar el centro para el indicador y las cifras. En planta sigue visible el indicador completo.
    mat.onBeforeCompile = shader => {
      shader.uniforms.baseCarga = { value: new THREE.Color(canasta ? '#446782' : '#d3aa78') };
      shader.vertexShader = 'varying float caraHorizontal;\n' + shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n caraHorizontal = abs(normal.y);');
      shader.fragmentShader = 'uniform vec3 baseCarga; varying float caraHorizontal;\n' + shader.fragmentShader.replace('#include <color_fragment>',
        'diffuseColor.rgb *= mix(baseCarga, vColor.rgb, max(caraHorizontal, 1.0 - step(0.1667, abs(vMapUv.y - 0.5))));');
    };
  }
  return mat;
}

// Una sola geometría por lote de estibas. Los huecos entre patines quedan abiertos.
function estiba3D() {
  const pos = [], normal = [], uv = [], indice = [];
  function tabla(x,y,z,w,h,d) {
    const g = new THREE.BoxGeometry(w,h,d).translate(x,y,z), base = pos.length/3;
    pos.push(...g.attributes.position.array); normal.push(...g.attributes.normal.array);
    uv.push(...g.attributes.uv.array);
    for (const i of g.index.array) indice.push(base+i);
    g.dispose();
  }
  for (const x of [-.42,0,.42]) tabla(x,-.1,0,.16,.80,1);
  for (let i=0;i<6;i++) tabla(0,.40,(i-2.5)*.17,1,.20,.15);
  const g = new THREE.BufferGeometry();
  for (const [nombre, datos, n] of [['position',pos,3],['normal',normal,3],['uv',uv,2]])
    g.setAttribute(nombre,new THREE.Float32BufferAttribute(datos,n));
  g.setIndex(indice); return g;
}

function perfil(color, poste) {
  const map = lienzo(128,256,c => {
    const grad = poste ? c.createLinearGradient(0,0,128,0) : c.createLinearGradient(0,0,0,256);
    for (const [p,v] of [[0,'#777'],[.07,'#fff'],[.14,'#ddd'],[.21,'#fff'],[.8,'#eee'],[.89,'#bbb'],[.94,'#fff'],[1,'#666']]) grad.addColorStop(p,v);
    c.fillStyle = grad; c.fillRect(0,0,128,256);
    if (poste) for (let j=0;j<8;j++) for (const x of [32,84]) {
      c.fillStyle='#fff'; c.fillRect(x,10+j*32,12,15);
      c.fillStyle='#444'; c.fillRect(x,8+j*32,12,15);
    }
  });
  if (poste) { map.wrapT = THREE.RepeatWrapping; map.repeat.y = 9; }
  return new THREE.MeshPhongMaterial({color,map,specular:0x394654,shininess:32});
}

const TEX = {
  carton: () => lienzo(768,768,c => {
    for(let i=0;i<3;i++) for(let j=0;j<3;j++) {
      c.save(); c.translate(i*256,j*256);
      c.fillStyle='#555'; c.fillRect(0,0,256,256);
      const g=c.createLinearGradient(0,0,0,256);
      for(const [p,v] of [[0,'#999'],[.025,'#fff'],[.09,'#fafafa'],[.87,'#eee'],[.97,'#d6d6d6'],[1,'#888']]) g.addColorStop(p,v);
      c.fillStyle=g; c.fillRect(2,2,252,252);
      c.fillStyle='rgba(60,45,30,.18)'; c.fillRect(123,2,3,252);
      c.fillStyle='rgba(255,255,255,.46)'; c.fillRect(104,2,42,252);
      c.fillStyle='rgba(50,40,30,.18)'; c.fillRect(104,2,2,251);
      if(j!==1) {
        const x=(i+j)%2?17:171;
        c.fillStyle='#fff'; c.fillRect(x,155,67,49);
        c.fillStyle='#555'; for(let k=5;k<61;k+=5) c.fillRect(x+k,163,1+(k%3),21);
        c.fillRect(x+6,190,38,4);
      }
      c.restore();
    }
    grano(c,768,30000,.065);
  }),
  barras: () => lienzo(128, 64, (c) => { c.fillStyle = '#fff'; c.fillRect(0, 0, 128, 64); c.strokeStyle = '#555'; c.lineWidth = 2; c.strokeRect(1, 1, 126, 62); c.fillStyle = '#000';
    for (let x = 10, k = 7; x < 116; k = (k * 37 + 11) % 101) { const w = 1 + k % 3; c.fillRect(x, 8, w, 36); x += w + 1 + (k >> 2) % 3; } c.fillRect(30, 50, 68, 5); }),
  sombra: () => lienzo(64, 64, (c) => { c.shadowColor = 'rgba(0,0,0,0.9)'; c.shadowBlur = 12; c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(16, 16, 32, 32); }),
  resumen: (n) => { const M = TEX._res ||= new Map(); if (!M.has(n)) M.set(n, lienzo(192, 124, (c) => { const col = ['#7b3fa0', '#8a5a2b', '#d6336c', '#1c7ed6', '#2b8a3e', '#e8590c', '#0b7285', '#5f3dc4'][n % 8];
      c.fillStyle = col; c.fillRect(0, 0, 192, 124); c.fillStyle = '#fff'; c.fillRect(0, 6, 192, 60); c.fillStyle = '#000'; for (let x = 12, k = 5 + n * 3; x < 180; k = (k * 37 + 11) % 101) { const w = 1 + k % 3; c.fillRect(x, 12, w, 48); x += w + 1 + (k >> 2) % 3; }
      c.fillStyle = '#fff'; c.font = 'bold 50px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(n), 96, 97); })); return M.get(n); },
  canasta: () => lienzo(512,512,c => {
    c.fillStyle='#aaa'; c.fillRect(0,0,512,512);
    c.fillStyle='#eee'; c.fillRect(18,32,476,456);
    c.fillStyle='#fff';
    for(const y of [3,39,449,481]) c.fillRect(0,y,512,17);
    for(const x of [12,48,450,486]) c.fillRect(x,51,13,423);
    for(const y of [112,143,368,399]) for(let x=80;x<430;x+=30) {
      c.fillStyle='#fff'; c.fillRect(x,y+3,19,16);
      c.fillStyle='#777'; c.fillRect(x,y,19,16);
    }
    c.fillStyle='#555'; c.fillRect(186,65,140,28);
  }),
  piso: () => {
    const t=lienzo(512,512,c=>{
      c.fillStyle='#b9bdbe'; c.fillRect(0,0,512,512);
      grano(c,512,42000,.065);
      for(let i=0;i<24;i++){
        const x=64+i*83%387,y=64+i*53%389;
        const g=c.createRadialGradient(x,y,0,x,y,61);
        g.addColorStop(0,'rgba(64,58,48,.055)'); g.addColorStop(1,'rgba(64,58,48,0)');
        c.fillStyle=g; c.fillRect(x-62,y-62,124,124);
      }
      c.strokeStyle='#dedede'; c.lineWidth=3; c.strokeRect(2,2,508,508);
      c.strokeStyle='#80878b'; c.strokeRect(0,0,512,512);
    });
    t.wrapS=t.wrapT=THREE.RepeatWrapping; t.anisotropy=4; return t;
  },
  madera: () => lienzo(256,64,c=>{
    c.fillStyle='#c99965'; c.fillRect(0,0,256,64);
    for(let i=0;i<64;i++) {
      c.fillStyle=i%3?'rgba(78,44,15,.16)':'rgba(255,244,210,.24)';
      c.fillRect(i*71%136,i,65+i*33%90,1);
    }
    c.strokeStyle='#80532f'; c.strokeRect(0,0,256,64);
  }),
  panel: () => {
    const t=lienzo(512,512,c=>{
      c.fillStyle='#e4e8ea'; c.fillRect(0,0,512,512);
      for(let x=0;x<512;x+=32) {
        c.fillStyle='#b9c1c6'; c.fillRect(x,0,5,512);
        c.fillStyle='#fff'; c.fillRect(x+5,0,4,512);
      }
      c.fillStyle='#8d9ba4'; c.fillRect(0,0,512,9); c.fillRect(0,0,9,512);
      c.fillStyle='#fff'; c.fillRect(0,9,512,3);
    });
    t.wrapS=t.wrapT=THREE.RepeatWrapping; return t;
  },

};
const etqCob = (d) => d < 1 ? String(Math.round(d * 10) / 10).replace('.', ',') : d < 30 ? String(Math.round(d)) : d < 60 ? '30+' : d < 90 ? '60+' : '90+';
// Medallita (radio 1): disco, borde fino, brillo y cinta en V arriba. Las piezas no se superponen en el mismo plano (sin parpadeo).
const DISCO = new THREE.CircleGeometry(1, 18), ARO = new THREE.RingGeometry(1, 1.12, 18), BRILLO = new THREE.CircleGeometry(0.32, 10).translate(-0.33, 0.33, 0);
const CINTA = (() => { const tira = (sx) => new THREE.Shape([[0.12, 0.55], [0.5, 0.55], [0.85, 1.9], [0.45, 1.9]].map(([x, y]) => new THREE.Vector2(sx * x, y)));
  return new THREE.ShapeGeometry([tira(-1), tira(1)]); })();
const MEDALLA = { 1: ['#f2c230', '#a67c00', '#fff1a8'], 2: ['#d9e1e6', '#7d8a92', '#ffffff'], 3: ['#cd7f32', '#86491a', '#f2c09a'] };   // cara · borde · brillo
const fmtCod = (c) => /^\d{10}$/.test(c) ? fmtCod10(c) : c;
const fmtCod10 = (c) => `${c.slice(0, 2)}-${c.slice(2, 4)}-${c.slice(4, 6)}-${c.slice(6, 8)}-${c.slice(8, 10)}`;


export function crearMapa(E, U) {
  const { N, esc, fechaCorta, CLASES } = U;
  const st = { natural: localStorage.getItem('cedi.natural') === '1', puntos: localStorage.getItem('cedi.puntos') !== '0', chips: localStorage.getItem('cedi.chips') !== '0', real: localStorage.getItem('cedi.real') !== '0', layout: { ...LAYOUT_DEFECTO }, modelo: null, locs: [], mods: [], modIdx: new Map(), locPorUbic: new Map(), filtros: { area: '', zona: '', rack: '', nivel: '' },
    color: 'antig', vista: localStorage.getItem('cedi.vista') || 'ubi', fantasma: localStorage.getItem('cedi.fantasma') !== '0', rotulos: localStorage.getItem('cedi.rotulos') !== '0', etiquetas: localStorage.getItem('cedi.etiquetas') !== '0', resaltado: null, seleccion: null, iniciado: false, grupos: new Map(), pick: [], modo: 'mod', dibujadas: 0 };
  let renderer, scene, camera, controls, pedir = false, marco = null;
  const cont = $('#mLienzo');

  // ---------------------------------------------------------------- datos → modelo
  function prepararDatos() {
    st.locs = []; st.locPorUbic = new Map();
    const cods = E.ubic.cod;
    for (let u = 0; u < cods.length; u++) { const p = parseUbic(cods[u]); if (!p) continue; st.locPorUbic.set(u, st.locs.length); st.locs.push({ u, p, mk: claveModulo(p.area, p.rack, p.mod) }); }
  }
  function construir() {
    st.ubicsModelo = st.locs.map(l => ({ cod: l.p.cod, w: E.ubic.w[l.u], h: E.ubic.h[l.u], l: E.ubic.l[l.u] }));
    st.modelo = construirModelo(st.ubicsModelo, st.layout);
    st.mods = []; st.modIdx = new Map();
    for (const a of st.modelo.areas.values()) for (const m of a.modulos.values()) { st.modIdx.set(m.clave, st.mods.length); st.mods.push({ m, locs: [] }); }
    st.locs.forEach((l, i) => { l.mi = st.modIdx.get(l.mk); st.mods[l.mi].locs.push(i); });
    st.muelles = muelles(st.modelo);   // salida del CEDI: de aquí se mide la cercanía si la bodega no tiene zonas de destelle
    recalificar();
  }
  function recalificar() {   // medallas: rodilla y hombro salen de los parámetros del slotting (SST)
    if (!st.modelo) return;
    st.cal = calificar(st.modelo, st.muelles, st.locs.map(l => ({ u: l.u, cod: l.p.cod })), (u) => E.meta.zonas[E.ubic.zo[u]], { rodilla: E.P.rodilla, hombro: E.P.hombro, bandas: E.P.bandas }, destinoCal());
  }
  // Picking por ondas: cada área se mide hacia el destello de lo que más se pide en ella (líneas de 90 d de los artículos que guarda)
  function destinoCal() {
    const ds = st.layout.destellos; if (!ds || !ds.length) return st.layout.flujo ? { destellos: [], zonaArea: new Map(), flujo: st.layout.flujo } : null;
    const peso = new Map(), zonaIt = new Map();
    if (E.slot) for (const l of st.locs) { const r = E.slot.ub[l.u]; if (!r || !r.qi) continue;
      for (const i of r.qi.keys()) { const w = E.items[i].l90 || 0; if (!w) continue;
        let z = zonaIt.get(i); if (z === undefined) zonaIt.set(i, z = zonaDestello(E.items[i], ds)); if (z < 0) continue;
        let m = peso.get(l.p.area); if (!m) peso.set(l.p.area, m = new Map()); m.set(z, (m.get(z) || 0) + w); } }
    const zonaArea = new Map();
    for (const [a, m] of peso) { let b = -1, bw = -1; for (const [z, w] of m) if (w > bw) { bw = w; b = z; } zonaArea.set(a, b); }
    return { destellos: ds, zonaArea, flujo: st.layout.flujo || {} };
  }
  let listo = null;   // el plano y las medallas se pueden pedir antes de abrir el mapa (pestaña Slotting)
  function asegurarModelo() { return listo || (listo = (async () => { await cargarLayout(); prepararDatos(); construir(); return st.cal; })()); }
  // Cuántos códigos reconoce un formato (con las Modulas de la bodega), para el editor y la detección automática.
  function reconocidas(mascara) {
    const f = compilarMascara(mascara); let ok = 0; const malos = [];
    for (const c of E.ubic.cod) { if (parseUbic(c, f)) ok++; else if (malos.length < 6) malos.push(c); }
    return { f, ok, total: E.ubic.cod.length, malos };
  }
  // Destellos del texto con su punto (marcado o entre áreas) y la tabla de flujo por área
  function pintarSalidas() {
    const ds = leerDestellos($('#dDestellos').value), ren = renombres(ds), previos = new Map((st.layout.destellos || []).map(z => [ren[z.nombre] || z.nombre, z.punto]));
    const fl = Object.fromEntries(Object.entries(st.layout.flujo || {}).map(([a, n]) => [a, ren[n] || n]));
    const punto = (n) => n in st.puntosPend ? st.puntosPend[n] : previos.get(n);
    $('#dPuntos').innerHTML = ds.length ? `<table class="tabla compacta"><thead><tr><th>Destello</th><th>Punto de salida</th><th></th></tr></thead><tbody>${ds.map(z => { const p = punto(z.nombre);
      return `<tr><td><b>${esc(z.nombre)}</b></td><td>${p ? `marcado en el mapa (x ${N(p[0], U.nf1)} · z ${N(p[1], U.nf1)})` : `entre las áreas ${esc(z.areas.join(', '))}`}</td>
        <td><button type="button" data-marcar="${esc(z.nombre)}">Marcar en el mapa</button>${p ? ` <button type="button" data-quitarp="${esc(z.nombre)}">Usar las áreas</button>` : ''}</td></tr>`; }).join('')}</tbody></table>` : '';
    const opciones = (a) => { const v = (st.flujoPend && a in st.flujoPend) ? (ren[st.flujoPend[a]] || st.flujoPend[a]) : fl[a] || 'auto';
      return [['auto', 'Automático'], ...ds.map(z => [z.nombre, 'Destello: ' + z.nombre]), ['muelles', 'Muelles' + (st.muelles ? ' (área ' + st.muelles.area + ')' : ' (sin definir)')]].map(([k, t]) => `<option value="${esc(k)}" ${v === k ? 'selected' : ''}>${esc(t)}</option>`).join(''); };
    const areas = [...st.modelo.areas.keys()].sort((a, b) => String(a).localeCompare(String(b)));
    $('#dFlujo').innerHTML = `<thead><tr><th>Área</th><th>Fluye hacia</th></tr></thead><tbody>${areas.map(a => `<tr><td>${esc(a)}</td><td><select data-area="${esc(a)}">${opciones(a)}</select></td></tr>`).join('')}</tbody>`;
    $('#dFlujo').querySelectorAll('select[data-area]').forEach(x => x.onchange = () => { (st.flujoPend ||= {})[x.dataset.area] = x.value; });
    $('#dPuntos').querySelectorAll('[data-marcar]').forEach(b => b.onclick = () => {
      st.marcando = b.dataset.marcar; $('#dlgDistrib').close('marcar');
      $('#mSobre').textContent = `Haga clic en el piso donde queda el destello “${st.marcando}” (Esc cancela)`; });
    $('#dPuntos').querySelectorAll('[data-quitarp]').forEach(b => b.onclick = () => { st.puntosPend[b.dataset.quitarp] = null; pintarSalidas(); });
  }
  function terminarMarca() { st.marcando = null; $('#mSobre').textContent = ''; $('#dlgDistrib').showModal(); pintarSalidas(); }
  // Zonas de destelle: texto "Nombre: 36, 31: Llanta, Casco" ⇄ [{ nombre, areas, palabras }]
  const destellosTexto = (ds) => (ds || []).map(z => [z.nombre, (z.areas || []).join(', '), (z.palabras || []).join(', ')].join(': ').replace(/: $/, '')).join('\n');
  // Cambiar solo el nombre de una línea (misma posición, mismas áreas) es renombrar: conserva su punto marcado y las áreas que fluyen hacia ella
  const renombres = (ds) => { const v = st.layout.destellos || [], nuevos = new Set(ds.map(z => z.nombre)), r = {};
    if (v.length === ds.length) v.forEach((z, i) => { if (z.nombre !== ds[i].nombre && !nuevos.has(z.nombre) && (z.areas || []).join() === ds[i].areas.join()) r[z.nombre] = ds[i].nombre; });
    return r; };
  const leerDestellos = (t) => t.split('\n').map(l => l.split(':').map(x => x.trim())).filter(p => p[0] && p[1])
    .map(([nombre, areas, palabras]) => ({ nombre, areas: areas.split(',').map(x => x.trim().toUpperCase()).filter(Boolean), palabras: (palabras || '').split(',').map(x => x.trim()).filter(Boolean) }));
  async function cargarLayout() {
    let l = null;
    try { l = await fetch('/api/layout').then(r => r.json()); } catch { /* sin servicio */ }
    if (!l || !Object.keys(l).length) { try { l = JSON.parse(localStorage.getItem('cedi.layout') || 'null'); } catch { l = null; } }
    st.bodega = (l && l.bodega) || '';
    st.layout = { ...LAYOUT_DEFECTO, ...(l || {}), areas: { ...((l && l.areas) || {}) }, modulos: { ...((l && l.modulos) || {}) } };
    delete st.layout.bodega; const nueva = st.layout.nueva; delete st.layout.nueva;
    configurarModulas(st.layout.modulas);
    if (nueva && !st.layout.formato) {   // bodega sin distribución: se detecta el formato de sus códigos y queda guardado
      const m = detectarFormato(E.ubic.cod), r = reconocidas(m);
      st.layout.formato = { mascara: m, re_py: r.f.re_py };
      await guardarLayout();
    }
    configurarFormato(st.layout.formato);
  }
  async function guardarLayout() {
    localStorage.setItem('cedi.layout', JSON.stringify(st.layout));
    try { const r = await fetch('/api/layout', { method: 'POST', body: JSON.stringify(st.layout) }); st.layoutGuardado = r.ok; } catch { st.layoutGuardado = false; }
  }

  // ---------------------------------------------------------------- escena
  function iniciarEscena() {
    renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    cont.appendChild(renderer.domElement);
    scene = new THREE.Scene(); scene.background = new THREE.Color('#dfe7ea');
    camera = new THREE.PerspectiveCamera(45, 1, 0.5, 5000);
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = false; controls.maxPolarAngle = Math.PI / 2 - 0.01; controls.screenSpacePanning = false;
    // flechas del teclado desplazan (el lienzo toma el foco al hacer clic); el botón Girar / Desplazar cambia el arrastre izquierdo
    renderer.domElement.tabIndex = 0; controls.listenToKeyEvents(renderer.domElement); controls.keyPanSpeed = 40;
    renderer.domElement.addEventListener('pointerdown', () => renderer.domElement.focus({ preventScroll: true }));
    const modoArrastre = (mover) => { localStorage.setItem('cedi.arrastre', mover ? 'mover' : 'girar');
      controls.mouseButtons = { LEFT: mover ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: mover ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN };
      controls.touches = { ONE: mover ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
      $('#mMover').classList.toggle('activo', mover); $('#mGirar').classList.toggle('activo', !mover); };
    $('#mGirar').onclick = () => modoArrastre(false); $('#mMover').onclick = () => modoArrastre(true);
    // Caminar: primero se elige con un clic dónde aparece el operario (piso o placa del mezanine); un segundo clic en el botón lo pone frente a la vista.
    const avisoColocar = (on) => { st.colocar = on; $('#mCaminar').classList.toggle('activo', on); $('#mSobre').textContent = on ? 'Haga clic en el piso o en el mezanine donde quiere poner al operario · Esc: cancelar' : ''; };
    st.empezarCaminata = (inicio) => { avisoColocar(false);
      $('#mCaminar').classList.add('activo'); st.leyAntes = st.leyMin; st.leyMin = true; leyenda(); st.grupoRotulos.visible = false;   // leyenda recogida y sin rótulos gigantes de cerca
      st.tour = 0; $('#mTour').classList.remove('activo'); if (st.real) scene.fog = new THREE.Fog(st.presenta ? '#1b2228' : '#aab4ba', 40, 240);   /* bruma: profundidad en los pasillos largos */
      st.caminata = crearCaminata({ THREE, scene, camera, controls, renderer, cont, modelo: st.modelo, inicio, personaje: localStorage.getItem('cedi.personaje') || 'operario',
        equipos: equiposParq(), lleva: () => !!(st.lab && st.lab.lleva()), guia: guiaLab, trafico: () => st.trafico,
        alCuadro: (x,y,z,dt,parq,equipo) => {
          st.trafico?.avanzar(dt,{x,y,z,parq,equipo},areaOk);
          st.alCuadro?.(x,z);
        }, alCambiarEquipo: (t) => { $('#mPersonaje').value = t; },
        rotular: () => placasCerca(),   // al caminar, cada vez que cambia el módulo más cercano
        seleccionar: () => { st.aviso = null; const mu = leerMuelle(); if (mu) return mu; const r = renderer.domElement.getBoundingClientRect(), antes = st.seleccion;
          clic({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, caminata: true }); const s = st.seleccion;
          return st.aviso || (s && s !== antes ? (s.tipo === 'ubi' ? fmtCod(s.cod) : 'módulo ' + s.clave) : null); },
        alSalir: () => { st.caminata = null; scene.fog = null; $('#mCaminar').classList.remove('activo'); st.leyMin = st.leyAntes; leyenda(); st.grupoRotulos.visible = true; actualizarRotulos(); render(); } }); };
    { const vm = cont.closest('.vista-mapa'), b = $('#mAmplio'), poner = (on) => { vm.classList.toggle('amplio', on); document.body.classList.toggle('mapa-amplio', on); b.classList.toggle('activo', on); b.textContent = on ? '⛶ Paneles' : '⛶ Ampliar'; localStorage.setItem('cedi.amplio', on ? '1' : '0'); };   // mapa a todo el ancho, sin filtros ni ficha
      b.onclick = () => poner(!vm.classList.contains('amplio')); if (localStorage.getItem('cedi.amplio') === '1') poner(true); }
    // recorrido automático: la cámara da vueltas alrededor de lo que se está mirando; cualquier clic en el mapa lo detiene
    { const parar = () => { st.tour = 0; $('#mTour').classList.remove('activo'); controls.update(); };
      $('#mTour').onclick = () => { if (st.tour) return parar(); if (st.caminata?.activo || !st.modelo) return;
        const c = controls.target.clone(), v = camera.position.clone().sub(c), R0 = Math.max(25, Math.hypot(v.x, v.z)), h0 = Math.max(12, v.y); let a = Math.atan2(v.x, v.z), t0 = 0; st.tour = 1; $('#mTour').classList.add('activo');
        const paso = (t) => { if (!st.tour) return; const dt = Math.min(0.05, (t - (t0 || t)) / 1000); t0 = t; a += dt * 0.12; const k = 0.75 + 0.25 * Math.cos(a * 1.7);
          camera.position.set(c.x + Math.sin(a) * R0 * k, h0 * (0.7 + 0.3 * Math.cos(a * 1.3)), c.z + Math.cos(a) * R0 * k); camera.lookAt(c); if (st.presenta) luzSombra(c.x, c.z); renderer.render(scene, camera); gizmo(); requestAnimationFrame(paso); };
        requestAnimationFrame(paso); };
      renderer.domElement.addEventListener('pointerdown', () => { if (st.tour) parar(); }); }
    st.rf=instalarRF(E,cont,st,()=>{
      if(!st.etiquetas){st.etiquetas=true; $('#mEtiquetas').checked=true;}
      st.vista='ubi'; $('#mVista').value='ubi'; pintar();
    });
    const selector = $('#mPersonaje');
    selector.add(new Option('Apilador eléctrico','apilador'), selector.querySelector('[value="montacargas"]'));
    const boton = document.createElement('button');
    boton.type = 'button'; boton.id = 'mTrafico';
    boton.style.cssText = 'position:absolute;right:10px;bottom:108px;z-index:5;padding:6px 10px;font-size:12px;border:1px solid #bdd1d4;border-radius:16px;box-shadow:0 2px 6px #0002';
    cont.append(boton);
    st.simular = localStorage.getItem('cedi.trafico') !== '0' &&
      (localStorage.getItem('cedi.trafico') === '1' || !matchMedia('(prefers-reduced-motion: reduce)').matches);
    boton.onclick = () => {
      st.simular = !st.simular;
      localStorage.setItem('cedi.trafico',st.simular?'1':'0');
      reiniciarTrafico(); render();
    };
    $('#mPresenta').onchange = e => presentar(e.target.checked);
    $('#mCaminar').onclick = () => { if (st.caminata?.activo || !st.modelo) return;
      if (st.colocar) st.empezarCaminata(null); else avisoColocar(true); };
    window.addEventListener('keydown', e => { if (e.key === 'Escape' && st.colocar) avisoColocar(false); if (e.key === 'Escape' && st.marcando) terminarMarca(); });
    modoArrastre(localStorage.getItem('cedi.arrastre') === 'mover');
    controls.addEventListener('change', render);
    // vista automática por distancia: lejos = módulos, cerca = ubicaciones (solo se repinta si cambia el modo)
    controls.addEventListener('end', () => { if (camera.near > 0.3 && camera.position.distanceTo(controls.target) < 60) { camera.near = 0.1; camera.updateProjectionMatrix(); }
      if (st.vista === 'auto' && modoDeseado(st.visibles || 0) !== st.modo) pintar(); else actualizarRotulos(); });
    st.grupoRotulos = new THREE.Group(); scene.add(st.grupoRotulos);
    st.luzA = new THREE.AmbientLight(0xffffff, 1.9); scene.add(st.luzA);
    const d = new THREE.DirectionalLight(0xffffff, 1.6); d.position.set(-0.4, 1, -0.6); scene.add(d); st.luzD = d;
    st.luzH = new THREE.HemisphereLight(0xffffff, 0x6f777d, 0); scene.add(st.luzH); luces();
    new ResizeObserver(ajustar).observe(cont);
    // si el navegador pierde el contexto gráfico (equipo suspendido, pestaña oculta mucho tiempo), se reconstruye al recuperarlo
    renderer.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); $('#mSobre').innerHTML = '<b>El navegador pausó el gráfico 3D.</b> Se restablecerá solo; si no, recargue la página (F5).'; });
    renderer.domElement.addEventListener('webglcontextrestored', () => { texCache.clear(); reconstruir(); });
    let abajo = null;
    renderer.domElement.addEventListener('pointerdown', e => { abajo = [e.clientX, e.clientY]; });
    renderer.domElement.addEventListener('pointerup', e => { if (abajo && Math.hypot(e.clientX - abajo[0], e.clientY - abajo[1]) < 5) clic(e); abajo = null; });
    st.iniciado = true;
  }
  // vista realista: luz de bodega (más contraste entre caras) y fondo más oscuro
  function luces() { if (!st.luzA) return; const r = st.real; st.luzA.intensity = r ? 0.86 : 1.9; st.luzD.intensity = r ? 2.1 : 1.6; st.luzH.intensity = r ? 1.48 : 0; st.luzH.color.set(r ? '#fff8ee' : '#ffffff'); st.luzD.position.set(r ? -0.55 : -0.4, 1, r ? -0.35 : -0.6); scene.background = new THREE.Color(r ? '#aab4ba' : '#dfe7ea');
    if (st.presenta) { st.luzA.intensity = 0.5; st.luzD.intensity = 2.9; st.luzH.intensity = 0.8; scene.background = new THREE.Color('#1b2228'); } }
  function ajustar() {
    const w = cont.clientWidth, h = cont.clientHeight; if (!w || !h || !renderer) return;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); render();
  }
  function render() { if (pedir || !renderer) return; pedir = true; requestAnimationFrame(() => { pedir = false; if (st.presenta) luzSombra(controls.target.x, controls.target.z); renderer.render(scene, camera); gizmo(); }); }
  // Indicador de ejes en la esquina: hacia dónde apuntan X (rojo), Y (verde, altura) y Z (azul) con la cámara actual
  function gizmo() {
    let el = cont.querySelector('.gizmo-ejes');
    if (!el) { el = document.createElement('div'); el.className = 'gizmo-ejes'; el.title = 'Ejes del gemelo: X (rojo), Y altura (verde), Z (azul). Las X y Z de “Ubicar las áreas” se miden desde el origen 0, 0, 0.';
      el.style.cssText = 'position:absolute;right:10px;bottom:10px;width:92px;height:92px;pointer-events:auto;background:rgba(255,255,255,.75);border-radius:50%;box-shadow:0 1px 4px rgba(0,0,0,.25);z-index:5'; cont.appendChild(el); }
    const qi = camera.quaternion.clone().invert(), ejes = [[[1, 0, 0], '#e03131', 'X'], [[0, 1, 0], '#2f9e44', 'Y'], [[0, 0, 1], '#1c7ed6', 'Z']].map(([d, c, t]) => { const v = new THREE.Vector3(...d).applyQuaternion(qi); return { x: 46 + v.x * 30, y: 46 - v.y * 30, z: v.z, c, t }; }).sort((a, b) => a.z - b.z);
    el.innerHTML = `<svg viewBox="0 0 92 92" width="92" height="92">${ejes.map(e => `<line x1="46" y1="46" x2="${e.x.toFixed(1)}" y2="${e.y.toFixed(1)}" stroke="${e.c}" stroke-width="4" stroke-linecap="round"/><circle cx="${e.x.toFixed(1)}" cy="${e.y.toFixed(1)}" r="8" fill="${e.c}"/><text x="${e.x.toFixed(1)}" y="${(e.y + 3.5).toFixed(1)}" font-size="10" font-weight="700" text-anchor="middle" fill="#fff">${e.t}</text>`).join('')}</svg>`;
  }
  // modo presentación: sombras reales con una luz que sigue el punto que se mira (cuesta rendimiento; por eso es opcional)
  function luzSombra(x, z, cerca) { const d = st.luzD; d.target.position.set(x, 0, z); if (cerca) d.position.set(x - 14, 110, z - 20); else d.position.set(x - 75, 95, z - 50);   /* caminando la luz cae casi vertical: inclinada, los racks dejan todo el pasillo en sombra */ d.target.updateMatrixWorld();
    if (st.edificio) st.edificio.traverse(o => { o.userData.sm = 1; o.receiveShadow = !!o.isMesh && !o.material.isMeshBasicMaterial; });   // muros y cubierta no proyectan: taparían toda la luz
    scene.traverse(o => { if (o.isMesh && !o.userData.sm) { o.userData.sm = 1; const plano = !o.material || o.material.transparent || o.material.isMeshBasicMaterial; o.castShadow = !plano; o.receiveShadow = !plano; } }); }
  function presentar(on) { st.presenta = on; renderer.shadowMap.enabled = on; renderer.shadowMap.type = THREE.PCFSoftShadowMap; const d = st.luzD; d.castShadow = on;
    if (on) { d.shadow.mapSize.set(4096, 4096); const c = d.shadow.camera; c.left = c.bottom = -75; c.right = c.top = 75; c.near = 1; c.far = 420; c.updateProjectionMatrix(); d.shadow.bias = -0.0005; d.shadow.normalBias = 0.06; scene.add(d.target); }
    renderer.toneMapping = on ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping; renderer.toneMappingExposure = 1.2;
    scene.traverse(o => { if (o.material) o.material.needsUpdate = true; if (o.userData.blob) o.visible = !on; });
    if (scene.fog) scene.fog.color.set(on ? '#1b2228' : '#aab4ba'); luces(); st.alCuadro = on ? (x, z) => luzSombra(x, z, true) : null; render(); }

  function etiqueta(txt, alto, color = '#12404f', fondo = null) {
    const cv = document.createElement('canvas'), ctx = cv.getContext('2d'), px = 64;
    ctx.font = `600 ${px}px Segoe UI, sans-serif`; const w = Math.ceil(ctx.measureText(txt).width) + 24;
    cv.width = w; cv.height = px + 20; ctx.font = `600 ${px}px Segoe UI, sans-serif`;
    if (fondo) { ctx.fillStyle = fondo; ctx.fillRect(0, 0, cv.width, cv.height); }
    ctx.fillStyle = color; ctx.textBaseline = 'middle'; ctx.fillText(txt, 12, cv.height / 2 + 2);
    const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, depthTest: false, transparent: true }));
    sp.scale.set(alto * cv.width / cv.height, alto, 1); sp.renderOrder = 5; return sp;
  }
  // Muelles de cargue: muro con puertas numeradas, niveladoras y camiones retrocedidos en algunas puertas (salida del CEDI).
  function dibujarMuelles(fijo, Mu) {
    const v = Mu.eje === 'x' ? Mu.puertas[0].local[1] : Mu.puertas[0].local[0], [nx, nz] = Mu.normal, s = nx + nz, y0 = Mu.piso;
    const pt = (t, o) => Mu.eje === 'x' ? [t, v + o * s] : [v + o * s, t];
    const caja = (a, h, b, color, t, o, y) => { const [x, z] = pt(t, o); const m = new THREE.Mesh(Mu.eje === 'x' ? new THREE.BoxGeometry(a, h, b) : new THREE.BoxGeometry(b, h, a), new THREE.MeshLambertMaterial({ color })); m.position.set(x, y0 + y, z); fijo.add(m); return m; };
    const ts = Mu.puertas.map(q => Mu.eje === 'x' ? q.local[0] : q.local[1]), t0 = Math.min(...ts) - Mu.ancho / 2, t1 = Math.max(...ts) + Mu.ancho / 2, W = 3, H = 3.4, M = 6;
    caja(t1 - t0 + 1, 0.04, 22, '#5c656b', (t0 + t1) / 2, 11.4, 0.0);                                         // patio de maniobras
    for (let k = 0; k <= Mu.puertas.length; k++) { const a = k === 0 ? t0 - 0.5 : ts[k - 1] + W / 2, b = k === Mu.puertas.length ? t1 + 0.5 : ts[k] - W / 2; if (b > a) caja(b - a, M, 0.3, '#c9d1d5', (a + b) / 2, 0.15, M / 2); }
    for (const [i, q] of Mu.puertas.entries()) {
      const t = ts[i];
      caja(W, M - H, 0.3, '#c9d1d5', t, 0.15, H + (M - H) / 2);                                                 // dintel
      caja(W, H, 0.06, q.camion ? '#2b3036' : '#7d8a92', t, 0.12, H / 2);                                        // puerta (oscura = abierta, con camión)
      caja(2.2, 0.03, 2.6, '#f2b705', t, -1.3, 0.02);                                                              // niveladora
      caja(0.25, 0.9, 0.25, '#212529', t - 1.35, 0.4, 0.45); caja(0.25, 0.9, 0.25, '#212529', t + 1.35, 0.4, 0.45);   // topes
      const e = etiqueta('M' + String(q.n).padStart(2, '0'), 0.8, '#ffffff', '#12404f'); { const [x, z] = pt(t, 0.6); e.position.set(x, y0 + H + 0.7, z); } fijo.add(e);
      if (q.camion) {   // tráiler retrocedido contra la puerta y cabezote
        const col = ['#1971c2', '#c92a2a', '#2b8a3e', '#e8590c'][q.n % 4];
        caja(2.5, 2.7, 12.5, '#f1f3f5', t, 0.6 + 6.25, 1.25 + 1.35);
        caja(2.4, 0.9, 12.5, '#343a40', t, 0.6 + 6.25, 0.8);
        caja(2.5, 2.9, 2.6, col, t, 13.4 + 1.3, 0.6 + 1.45); caja(2.3, 0.9, 0.1, '#a5d8ff', t, 16.0, 2.6);
        for (const o of [2.5, 4, 10.5, 15]) for (const sx of [-1.15, 1.15]) caja(0.35, 1, 1, '#212529', t + sx, o, 0.5);
      }
    }
    const sal = etiqueta('SALIDA · MUELLES DE CARGUE', 1.6, '#ffffff', '#2b8a3e'); { const [x, z] = pt((t0 + t1) / 2, 0.6); sal.position.set(x, y0 + M + 1.2, z); } fijo.add(sal);
  }
  // Estibas de madera bajo las canastas que van en el piso de un rack de estibas (nivel 1 con filas de canastas): una por cada ~1,2 m de frente.
  function dibujarEstibas(fijo, a) {
    const cajas = [];
    for (const m of a.modulos.values()) { const nv = m.niveles.get(1); if (!nv || !nv.filas) continue;
      const b = cajaModulo(st.modelo, m.clave); if (!b) continue; const n = Math.max(1, Math.round((b.x1 - b.x0) / 1.2)), w = (b.x1 - b.x0) / n;
      for (let i = 0; i < n; i++) cajas.push([b.x0 + (i + 0.5) * w, (b.z0 + b.z1) / 2, w - 0.06, (b.z1 - b.z0) * 0.92]); }
    if (!cajas.length) return;
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, ESTIBA_M, 1), new THREE.MeshLambertMaterial({ color: '#c49a5a' }), cajas.length), M = new THREE.Matrix4();
    cajas.forEach(([x, z, w, d], i) => { M.makeScale(w, 1, d).setPosition(x, ESTIBA_M / 2, z); mesh.setMatrixAt(i, M); });
    mesh.instanceMatrix.needsUpdate = true; fijo.add(mesh);
  }
  // Modulas: cada par de racks (columna de adelante y de atrás) va dentro de un gabinete con la boca de atención al frente.
  function dibujarModulas(fijo, a) {
    const pares = new Map(); for (const rk of a.racks.values()) { const m = Math.ceil(rk.rack / 2); if (!pares.has(m)) pares.set(m, []); pares.get(m).push(rk); }
    for (const [n, rks] of pares) {
      const cajas = rks.flatMap(rk => rk.modulos.map(m => cajaModulo(st.modelo, m.clave))).filter(Boolean);
      const x0 = Math.min(...cajas.map(b => b.x0)) - 0.2, x1 = Math.max(...cajas.map(b => b.x1)) + 0.2, z0 = Math.min(...cajas.map(b => b.z0)) - 0.25, z1 = Math.max(...cajas.map(b => b.z1)) + 0.25, y1 = Math.max(...cajas.map(b => b.y1)) + 0.5;
      const g = new THREE.BoxGeometry(x1 - x0, y1, z1 - z0); g.translate((x0 + x1) / 2, y1 / 2, (z0 + z1) / 2);
      fijo.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: '#cfd8dc', transparent: true, opacity: 0.16, depthWrite: false })));
      fijo.add(new THREE.LineSegments(new THREE.EdgesGeometry(g), new THREE.LineBasicMaterial({ color: '#455a64' })));
      const boca = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 - 0.6, 0.7, 0.08), new THREE.MeshLambertMaterial({ color: '#263238' })); boca.position.set((x0 + x1) / 2, 1.1, z0 - 0.02); fijo.add(boca);   // boca de atención
      const mesa = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 - 0.6, 0.06, 0.5), new THREE.MeshLambertMaterial({ color: '#90a4ae' })); mesa.position.set((x0 + x1) / 2, 0.92, z0 - 0.3); fijo.add(mesa);
      const t = etiqueta(nombreModula(modulaDeRack(2 * n - 1)), 1.1, '#ffffff', '#455a64'); t.position.set((x0 + x1) / 2, y1 + 0.9, (z0 + z1) / 2); fijo.add(t);
    }
  }
  function liberar(o) { o.traverse(x => { if (x.isInstancedMesh) x.dispose(); if (x.geometry && x.geometry !== PLACA) x.geometry.dispose(); if (x.material) { if (x.material.map && !x.userData.noLiberarMapa) x.material.map.dispose(); x.material.dispose(); } }); }

  function reiniciarTrafico() {
    clearTimeout(st.reloj);
    st.trafico?.quitar(); st.trafico = null;
    const b = $('#mTrafico');
    if (st.simular && st.modelo.areas.size) {
      st.trafico = crearTrafico(THREE,scene,st.modelo,st.muelles?.puertas?.length ? equiposParq() : []);
      st.trafico.avanzar(0,null,areaOk);
    }
    const n = st.trafico?.flota.length || 0;
    b.textContent = !st.simular ? '▷ Activar tráfico simulado' : n ? 'Ⅱ Tráfico simulado · '+n : 'Sin pasillos aptos';
    b.title = st.simular ? 'Ocultar equipos simulados' : 'Mostrar recorridos ilustrativos por los pasillos';
    b.setAttribute('aria-pressed',String(st.simular));
    b.style.background = n ? '#105966' : '#fff'; b.style.color = n ? '#fff' : '#12404f';
    if (!n) return;
    let anterior=performance.now();
    function animar() {
      const ahora=performance.now(), dt=Math.min(.12,(ahora-anterior)/1000);
      anterior=ahora;
      // El recorrido a pie tiene su propio reloj. La vista general no repinta pestañas ocultas.
      const visible = !document.hidden && cont.clientWidth>0 && !st.caminata?.activo;
      if (visible) {
        st.trafico.avanzar(dt,null,areaOk);
        if (!st.tour && st.trafico.flota.some(q=>q.fig.visible)) render();
      }
      st.reloj=setTimeout(animar,visible ? (st.presenta ? 100 : 55) : 400);
    }
    animar();
  }

  function reconstruir() {
    construir(); st.placas = [];
    for (const g of st.grupos.values()) { scene.remove(g.grupo); liberar(g.grupo); }
    st.grupos = new Map();
    for (const a of st.modelo.areas.values()) {
      const org = st.modelo.origenes[a.area], g = new THREE.Group();
      g.position.set(org.x, org.y, org.z); g.rotation.y = org.rot * Math.PI / 180; g.scale.set(org.esc * (org.ex ? -1 : 1), org.esc, org.esc * (org.ez ? -1 : 1));
      const fijo = new THREE.Group(), b = a.bbox, mg = 2.5;
      const pw = b.x1 - b.x0 + 2 * mg, pd = b.z1 - b.z0 + 2 * mg, tp = st.real ? TEX.piso() : null; if (tp) tp.repeat.set(pw / 4, pd / 4);   // losas de 4 m
      const piso = new THREE.Mesh(new THREE.PlaneGeometry(pw, pd), tp ? new THREE.MeshPhongMaterial({ map: tp, specular: 0x20252a, shininess: 16 }) : new THREE.MeshBasicMaterial({ color: '#f3f6f7' }));
      piso.rotation.x = -Math.PI / 2; piso.position.set((b.x0 + b.x1) / 2, -0.02, (b.z0 + b.z1) / 2); fijo.add(piso);
      if (a.tieneRack00) {   // la pared solo se dibuja donde existe rack 00 (queda contra ella)
        const pared = new THREE.Mesh(new THREE.BoxGeometry(b.x1 - b.x0 + 2, b.y1 + 0.6, 0.2), new THREE.MeshLambertMaterial({ color: '#8d99a0' }));
        pared.position.set((b.x0 + b.x1) / 2, (b.y1 + 0.6) / 2, -0.1); fijo.add(pared);
        const t = etiqueta('PARED', 1.3, '#ffffff', '#5d6f79'); t.position.set(b.x0 - 3.2, b.y1 + 1.2, -0.1); fijo.add(t);
      }
      // eje de origen longitudinal (inicio del módulo 01)
      const eje = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.02, b.z0 - 1), new THREE.Vector3(0, 0.02, b.z1 + 1)]), new THREE.LineBasicMaterial({ color: '#12404f' }));
      fijo.add(eje);
      for (const rk of a.area === areaModulas() ? [] : a.racks.values()) {   // las Modulas llevan su propio letrero, sin R01…
        const t = etiqueta('R' + String(rk.rack).padStart(2, '0'), 1.1); t.position.set(rk.x0 - 1.6, 0.8, rk.z + rk.fondo / 2); t.userData.rotulo = true; t.visible = st.rotulos; fijo.add(t);
        const t2 = etiqueta('R' + String(rk.rack).padStart(2, '0'), 1.1); t2.position.set(rk.x1 + 1.6, 0.8, rk.z + rk.fondo / 2); t2.userData.rotulo = true; t2.visible = st.rotulos; fijo.add(t2);
      }
      for (let m = 1; m <= (a.area === areaModulas() ? 0 : a.maxMod); m += (m === 1 ? 4 : 5)) { const t = etiqueta('M' + String(m).padStart(2, '0'), 0.9, '#5d6f79'); t.position.set(a.xStart[m] + a.gridW[m] / 2, 0.3, b.z0 - 1.6); t.userData.rotulo = true; t.visible = st.rotulos; fijo.add(t); }
      const ta = etiqueta((a.area === areaModulas() ? 'MODULAS' : 'ÁREA ' + a.area), a.area === areaModulas() ? 1.4 : Math.max(3, (b.x1 - b.x0) / 28), '#ffffff', '#12404f'); ta.position.set((b.x0 + b.x1) / 2, b.y1 + 5, b.z0 - 3); fijo.add(ta);   // sin “· ubicación esquemática”: menos texto
      if (st.real && a.area !== areaModulas()) {   // demarcación amarilla a lo largo de cada rack, del lado del pasillo
        const lin = []; for (const rk of a.racks.values()) { const zs = rk.modulos.map(m => cajaModulo(st.modelo, m.clave)).filter(Boolean); if (!zs.length) continue;
          const z0 = Math.min(...zs.map(c => c.z0)), z1 = Math.max(...zs.map(c => c.z1)); lin.push([rk.x0, rk.x1, z0 - 0.14], [rk.x0, rk.x1, z1 + 0.14]); }
        if (lin.length) { const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 0.09).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#f5c400' }), lin.length), MX = new THREE.Matrix4();
          lin.forEach(([x0, x1, z], k) => { MX.makeScale(x1 - x0, 1, 1).setPosition((x0 + x1) / 2, 0.005, z); im.setMatrixAt(k, MX); }); im.instanceMatrix.needsUpdate = true; fijo.add(im); } }
      const mz = mezanine(st.modelo, a.area);
      if (mz) {   // mezanine de estructura metálica: placa, vigas de borde, columnas y baranda; abajo, lo que indique el layout (muelles)
        const acero = new THREE.MeshLambertMaterial({ color: '#5f7480' }), placa = new THREE.MeshLambertMaterial({ color: '#9aa6ac' }), baranda = new THREE.MeshLambertMaterial({ color: '#f2b705' });
        const W = mz.x1 - mz.x0, D = mz.z1 - mz.z0, cx = (mz.x0 + mz.x1) / 2, cz = (mz.z0 + mz.z1) / 2, caja = (w, h, d, mat, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); o.position.set(x, y, z); fijo.add(o); return o; };
        { const o = caja(W, 0.15, D, placa, cx, -0.105, cz); o.userData.placa = a.area; (st.placas ||= []).push(o); }   // placa del piso (se usa para poner al operario arriba)
        caja(W, 0.35, 0.18, acero, cx, -0.355, mz.z0); caja(W, 0.35, 0.18, acero, cx, -0.355, mz.z1);             // vigas de borde
        caja(0.18, 0.35, D, acero, mz.x0, -0.355, cz); caja(0.18, 0.35, D, acero, mz.x1, -0.355, cz);
        for (const [x, z] of mz.columnas) caja(0.25, mz.alto - 0.53, 0.25, acero, x, -mz.alto + (mz.alto - 0.53) / 2, z);   // columnas
        // baranda: cuatro lados; en el lado de la escalera queda el hueco de llegada
        const Es = st.muelles && st.muelles.area === a.area ? st.muelles.escalera : null;
        const lados = [['x', mz.z0, mz.x0, mz.x1], ['x', mz.z1, mz.x0, mz.x1], ['z', mz.x0, mz.z0, mz.z1], ['z', mz.x1, mz.z0, mz.z1]];
        for (const [eje, fijoV, t0, t1] of lados) {
          const hueco = Es && Es.eje !== eje && Math.abs(fijoV - Es.tPlaca) < 0.01 ? [Es.cMin, Es.cMax] : null;
          const tramos = hueco ? [[t0, hueco[0]], [hueco[1], t1]] : [[t0, t1]];
          for (const [a0, a1] of tramos) { if (a1 - a0 < 0.05) continue; const m = (a0 + a1) / 2, L = a1 - a0;
            if (eje === 'x') caja(L, 0.05, 0.05, baranda, m, 1.1, fijoV); else caja(0.05, 0.05, L, baranda, fijoV, 1.1, m);
            const n = Math.max(1, Math.round(L / 2));
            for (let k = 0; k <= n; k++) { const t = a0 + L * k / n; if (eje === 'x') caja(0.04, 1.1, 0.04, baranda, t, 0.55, fijoV); else caja(0.04, 1.1, 0.04, baranda, fijoV, 0.55, t); } }
        }
        if (Es) {   // escalera de acero: peldaños, zancas y pasamanos, del piso de la planta baja (y = −alto) a la placa
          const C = (Es.cMin + Es.cMax) / 2, A = Es.cMax - Es.cMin, sube = Es.alto / Es.peld, huella = Es.run / (Es.peld - 1);
          const pt = (t, c) => Es.eje === 'x' ? [t, c] : [c, t], dims = (lt, h, lc) => Es.eje === 'x' ? [lt, h, lc] : [lc, h, lt];
          for (let k = 0; k < Es.peld; k++) { const t = Es.tPlaca + Es.sg * (Es.run - k * huella), [x, z] = pt(t, C), [w, h, d] = dims(huella + 0.02, 0.05, A);
            caja(w, h, d, acero, x, -mz.alto + (k + 1) * sube - 0.025, z); }
          const ang = Math.atan2(Es.alto, Es.run), largo = Math.hypot(Es.alto, Es.run), tm = Es.tPlaca + Es.sg * Es.run / 2;
          for (const [c, mat, dy] of [[Es.cMin, acero, 0], [Es.cMax, acero, 0], [Es.cMin, baranda, 0.95], [Es.cMax, baranda, 0.95]]) {
            const [x, z] = pt(tm, c), [w, h, d] = dims(largo, mat === acero ? 0.25 : 0.05, 0.06), o = caja(w, h, d, mat, x, -mz.alto / 2 + dy, z);
            if (Es.eje === 'x') o.rotation.z = Es.sg * -ang; else o.rotation.x = Es.sg * ang;   // inclinada: arriba en la placa
          }
          const te = etiqueta('ESCALERA', 0.7, '#ffffff', '#5f7480'), [ex, ez] = pt(Es.tPlaca + Es.sg * (Es.run + 0.8), C); te.position.set(ex, -mz.alto + 1.6, ez); fijo.add(te);
        }
        const bajo = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshBasicMaterial({ color: '#fbe9a6' })); bajo.rotation.x = -Math.PI / 2; bajo.position.set(cx, -mz.alto + 0.01, cz); fijo.add(bajo);
        if (mz.bajo) { const t = etiqueta(mz.bajo.toUpperCase(), 1.4, '#ffffff', '#8a6d00'); t.position.set(cx, -mz.alto + 1.2, cz); fijo.add(t); }
        const tm = etiqueta('MEZANINE · ' + N(mz.alto, U.nf1) + ' m', 1, '#ffffff', '#5f7480'); tm.position.set(mz.x0 - 2, -0.6, mz.z0); fijo.add(tm);
      }
      if (st.muelles && st.muelles.area === a.area) dibujarMuelles(fijo, st.muelles);
      if (a.area === areaModulas()) dibujarModulas(fijo, a);
      dibujarEstibas(fijo, a);
      g.add(fijo); scene.add(g);
      st.grupos.set(a.area, { grupo: g, fijo, cartel: ta, fan: null, dinamico: null, area: a });
    }
    if (st.edificio) { scene.remove(st.edificio); liberar(st.edificio); st.edificio = null; }
    if (st.real) {   // bodega: una sola losa de concreto y muros con cubierta que solo se ven desde adentro (desde afuera no tapan)
      const bb = cajaMundo([...st.modelo.areas.values()].map(a => ({ area: a.area, b: a.bbox }))); bb.expandByScalar(7);
      const sz = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3()), ed = new THREE.Group(), H = Math.max(13, bb.max.y - 3), tp = TEX.piso(); tp.repeat.set(sz.x / 4, sz.z / 4);
      const losa = new THREE.Mesh(new THREE.PlaneGeometry(sz.x + 60, sz.z + 60), new THREE.MeshPhongMaterial({ map: tp, specular: 0x20252a, shininess: 16 })); losa.rotation.x = -Math.PI / 2; losa.position.set(c.x, -0.06, c.z); ed.add(losa);
      const nave = new THREE.BoxGeometry(sz.x, H, sz.z), uv = nave.attributes.uv;
      // Misma escala de chapa en cubierta y fachadas, visibles solo desde el interior.
      for (let i=0; i<uv.count; i++) {
        const eje = Math.floor(i/8);
        uv.setXY(i, uv.getX(i)*(eje === 0 ? sz.z : sz.x)/4, uv.getY(i)*(eje === 1 ? sz.z : H)/4);
      }
      const muro = new THREE.Mesh(nave, new THREE.MeshLambertMaterial({ map: TEX.panel(), side: THREE.BackSide })); muro.position.set(c.x, H / 2 - 0.3, c.z); ed.add(muro);
      const gz = new THREE.BoxGeometry(sz.x - 0.04, 1.2, sz.z - 0.04); gz.setIndex([...gz.index.array].filter((_, i) => i < 12 || i >= 24));   /* sin tapa ni fondo: con la cámara baja la tapa amarilla cubría la pantalla */
      const zoc = new THREE.Mesh(gz, new THREE.MeshLambertMaterial({ color: '#f5c400', side: THREE.BackSide })); zoc.position.set(c.x, 0.3, c.z); ed.add(zoc);   // zócalo amarillo
      { const nx = Math.max(1, Math.round(sz.x / 10)), nz = Math.max(1, Math.round(sz.z / 12)), lam = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, 0.07, 0.3), new THREE.MeshBasicMaterial({ color: '#fffbe6', fog: false }), nx * nz), ML = new THREE.Matrix4();   // lámparas colgadas de la cubierta
        for (let i = 0, k = 0; i < nx; i++) for (let j = 0; j < nz; j++) { ML.makeTranslation(c.x - sz.x / 2 + (i + 0.5) * sz.x / nx, H - 1.1, c.z - sz.z / 2 + (j + 0.5) * sz.z / nz); lam.setMatrixAt(k++, ML); } ed.add(lam); }
      st.edificio = ed; scene.add(ed); }
    dibujarDestellos(); dibujarEjes(); llenarFiltros(); pintar(); reiniciarTrafico();
  }
  // Ejes X, Y, Z en el origen de coordenadas (las X y Z de "Ubicar las áreas" se miden desde aquí): X rojo, Y (altura) verde, Z azul
  function dibujarEjes() {
    if (st.gEjes) { scene.remove(st.gEjes); liberar(st.gEjes); }
    const bb = cajaMundo([...st.modelo.areas.values()].map(a => ({ area: a.area, b: a.bbox }))), L = Math.max(8, Math.round(Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) * 0.12)), g = new THREE.Group();
    for (const [dir, color, txt] of [[[1, 0, 0], '#e03131', 'X'], [[0, 1, 0], '#2f9e44', 'Y (altura)'], [[0, 0, 1], '#1c7ed6', 'Z']]) {
      const v = new THREE.Vector3(...dir), mat = new THREE.MeshBasicMaterial({ color }), rad = Math.max(0.12, L * 0.012), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v);
      const eje = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, L * 0.88, 12), mat); eje.quaternion.copy(q); eje.position.copy(v.clone().multiplyScalar(L * 0.44)); g.add(eje);   // flecha gruesa: se ve entre los racks
      const punta = new THREE.Mesh(new THREE.ConeGeometry(rad * 3, L * 0.12, 16), mat); punta.quaternion.copy(q); punta.position.copy(v.clone().multiplyScalar(L * 0.94)); g.add(punta);
      const t = etiqueta(txt, Math.max(1.2, L * 0.09), '#ffffff', color); t.position.copy(v.clone().multiplyScalar(L * 1.12)).add(new THREE.Vector3(0, 0.6, 0)); g.add(t);
    }
    const t0 = etiqueta('0, 0, 0', Math.max(1, L * 0.07), '#ffffff', '#495057'); t0.position.set(-L * 0.08, 0.3, -L * 0.08); g.add(t0);
    g.add(new THREE.Mesh(new THREE.SphereGeometry(Math.max(0.3, L * 0.03), 16, 12), new THREE.MeshBasicMaterial({ color: '#495057' })));   // el origen
    g.traverse(o => { if (o.material) { o.material.depthTest = false; o.material.transparent = true; } o.renderOrder = 999; });   // siempre visibles, aunque queden detrás de los racks
    st.gEjes = g; scene.add(g);
  }
  // Destellos y empaque: un poste morado con su nombre en el punto de salida (marcado en el mapa o entre sus áreas)
  function dibujarDestellos() {
    if (st.gDest) { scene.remove(st.gDest); liberar(st.gDest); }
    const g = new THREE.Group();
    for (const p of (st.cal && st.cal.puntos) || []) {
      const poste = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 4, 20), new THREE.MeshLambertMaterial({ color: '#7048e8' })); poste.position.set(p.x, 2, p.z); g.add(poste);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.5, 0.05, 32), new THREE.MeshBasicMaterial({ color: '#b197fc', transparent: true, opacity: 0.55 })); base.position.set(p.x, 0.03, p.z); g.add(base);
      const t = etiqueta('DESTELLO · ' + p.nombre, 2.4, '#ffffff', '#7048e8'); t.position.set(p.x, 6, p.z); g.add(t);
    }
    st.gDest = g; scene.add(g);
  }

  // ---------------------------------------------------------------- color
  function estadoUbic(u) {
    const w=E.meta.estados_ubic_wms?.[E.ubic.eu[u]], m=E.meta.estados_maestro?.[E.ubic.em[u]];
    if ([w,m].some(x=>/error de inventario/i.test(x))) return 'Error de inventario';
    if (E.ubic.ut?.[u]===0 || [w,m].some(x=>/bloquead|inactiv/i.test(x))) return 'Bloqueado';
    return w || m;
  }
  function agregado(us) {  // us: índices de ubicación (E.ubic)
    const g = E.agUbic, r = { u: 0, edad: -1, sinFecha: 0, cat: [0, 0, 0, 0, 0, 0, 0], sinVta: 0, uM: 0, uF: 0, uP: 0, noMaestro: 0, rot: [0, 0, 0, 0, 0], venc: 99999, mov: 99999, nSku: 0, def: us.length, con: 0, eu: null, vd: 0, us, zo: us.length ? E.ubic.zo[us[0]] : null, te: us.length ? E.ubic.te[us[0]] : null, abc: [0, 0, 0, 0, 0, 0] };
    for (const u of us) { if (!g.u[u]) continue; r.u += g.u[u]; if (g.edad[u] > r.edad) r.edad = g.edad[u]; r.sinFecha += g.sinFecha[u]; for (let k = 0; k < 7; k++) r.cat[k] += g.cat[k][u]; r.sinVta += g.sinVta[u]; r.uM += g.uM[u]; r.uF += g.uF[u]; r.uP += g.uP[u]; if (!E.ubic.m[u]) r.noMaestro++; for (let k = 0; k < 5; k++) r.rot[k] += g.rot[k][u]; if (g.venc[u] < r.venc) r.venc = g.venc[u]; r.vd += g.vd[u]; if (g.mov[u] < r.mov) r.mov = g.mov[u]; if (g.nSku[u] > r.nSku) r.nSku = g.nSku[u]; r.con++; r.eu = E.meta.estados_ubic_wms[E.ubic.eu[u]]; if (E.slot) for (let k = 0; k < 6; k++) r.abc[k] += SL(u).ubAbc[k][u]; }
    return r;
  }
  function colorDe(r) {
    if (st.color === 'zona') return r.zo == null ? null : C.zona[E.meta.zonas[r.zo]] || C.zona['Otra / sin zona'];
    if (st.color === 'estiba') return r.te == null ? null : C.estiba[r.te % C.estiba.length];
    if (st.color === 'medalla') { if (!r.us.length) return null; const n = [0, 0, 0, 0];
      for (const u of r.us) n[(st.cal.res.get(u) || {}).clase || 0]++;
      let k = 0; for (let i = 1; i < 4; i++) if (n[i] > n[k] || (k === 0 && n[i] > 0)) k = i; return C.medalla[k]; }
    if (st.color === 'slotw') { let k = null; for (const u of r.us) { const s = slotW(u); if (s && (k == null || ORDEN_SW.indexOf(s) < ORDEN_SW.indexOf(k))) k = s; } return k ? C.slotw[k] : null; }   // en módulos manda la peor
    if (st.color === 'reab') { let mejor = null; for (const u of r.us) { const k = reabK(u); if (k && (mejor == null || ORDEN_REAB.indexOf(k) < ORDEN_REAB.indexOf(mejor))) mejor = k; }
      return mejor ? C.reab[mejor] : null; }
    if (st.color === 'cob') { let k = 9, sv = false; for (const u of r.us) { const c = SL(u).ub[u].cobK; if (c === 'sv') sv = true; else if (c != null && c < k) k = c; }   // en módulos manda la posición que menos aguanta
      return k < 9 ? C.cob[k] : sv ? C.cobSV : r.u ? C.cobNo : null; }
    if (st.color === 'conteo') { if (!r.us.length) return null; const a = anioConteo();
      if (r.us.length === 1) { const u = r.us[0], f = E.ubic.fc[u]; return !E.ubic.m[u] ? C.conteo[4] : !f ? C.conteo[3] : +f.slice(0, 4) >= a ? C.conteo[0] : +f.slice(0, 4) === a - 1 ? C.conteo[1] : C.conteo[2]; }
      const p = r.us.filter(u => E.ubic.fc[u] && +E.ubic.fc[u].slice(0, 4) >= a).length / r.us.length;
      return C.conteoMod[p >= 1 ? 0 : p >= 0.75 ? 1 : p >= 0.5 ? 2 : p > 0 ? 3 : 4]; }
    if (st.color==='ocup' && st.modo==='ubi') {
      const estado=estadoUbic(r.us[0]);
      return C.ocupUb[estado] || (r.u>0 ? C.ocupOtro : C.vacia);
    }
    if (!r.u) return null;
    if (st.color === 'abc') { let k = 0; for (let i = 1; i < 6; i++) if (r.abc[i] > r.abc[k]) k = i; return C.abc[ABC_K[k]]; }
    if (st.color === 'antig') { if (r.edad < 0) return C.sinFecha; let k = 0; while (k < 4 && r.edad > LIM_EDAD[k]) k++; return C.edad[k]; }
    if (st.color === 'estado') { let k = 0; for (let i = 1; i < 7; i++) if (r.cat[i] > r.cat[k]) k = i; return C.cat[k]; }
    if (st.color === 'sinventa') { if (r.sinVta > 0) return r.sinVta / r.uM >= 0.5 ? C.svAlto : C.svBajo; if (r.uM > 0) return C.svOk; if (r.uF > 0) return C.sinFuente; return C.pend; }
    if (st.color === 'rot') { if (!r.uM) return r.uF > 0 ? C.sinFuente : C.pend; let k = 0; for (let i = 1; i < 5; i++) if (r.rot[i] > r.rot[k]) k = i; return C.rot[k]; }
    if (st.color === 'venc') { if (r.venc === 99999) return r.vd > 0 ? C.cadDud : C.sinCad; return C.venc[r.venc < 0 ? 0 : r.venc <= 30 ? 1 : r.venc <= 90 ? 2 : r.venc <= 180 ? 3 : 4]; }
    if (st.color === 'ocup') { const p = r.con / r.def; return C.ocupMod[p >= 1 ? 4 : p >= 0.75 ? 3 : p >= 0.5 ? 2 : p >= 0.25 ? 1 : 0]; }
    if (st.color === 'mov') { if (r.mov === 99999) return C.sinFecha; return C.mov[r.mov <= 7 ? 0 : r.mov <= 30 ? 1 : r.mov <= 90 ? 2 : r.mov <= 180 ? 3 : 4]; }
    if (st.color === 'mezcla') return C.mezcla[r.nSku <= 1 ? 0 : r.nSku <= 3 ? 1 : r.nSku <= 9 ? 2 : 3];
    if (st.color === 'clase') return r.uM >= r.uF && r.uM >= r.uP ? C.clase.M : r.uF >= r.uP ? C.clase.F : C.clase.P;
    return r.noMaestro ? C.defNo : C.defOk;
  }
  function leyenda() {
    const obj = st.modo === 'ubi' ? 'ubic.' : 'mód.', cc = st.conteoColor || new Map();
    const f = (c, t) => `<span><i style="background:${c}"></i>${t}${cc.has(c) && !st.resaltado ? ` <b>· ${N(cc.get(c))} ${obj}</b>` : ''}</span>`; let h = '', nota = '';
    const corteW = fechaCorta(E.meta.wms.corte);
    if (st.color === 'antig') { h = ['0–90 d', '91–180 d', '181–365 d', '366–730 d', '> 730 d'].map((t, i) => f(C.edad[i], t)).join('') + f(C.sinFecha, 'Con stock, sin fecha válida'); nota = 'Edad de la partida más antigua (recepción; FIFO si falta).'; }
    else if (st.color === 'estado') { h = E.meta.categorias.map((c, i) => f(C.cat[i], c.nombre)).join(''); nota = 'Categoría con más unidades.'; }
    else if (st.color === 'sinventa') { h = f(C.svAlto, `≥ 50% de las unidades sin venta en ${E.P.ventanaSinVenta} d`) + f(C.svBajo, 'Parte de las unidades sin venta') + f(C.svOk, 'Con salida observada') + f(C.sinFuente, 'Sin fuente de ventas (no es alerta)') + f(C.pend, 'Pendiente de clasificación'); nota = 'Universo comercial cubierto: motos/repuestos.'; }
    else if (st.color === 'rot') { h = NOM_ROT.map((t, i) => f(C.rot[i], t)).join('') + f(C.sinFuente, 'Sin fuente de ventas') + f(C.pend, 'Pendiente de clasificación'); nota = `Días de inventario = existencia total del artículo ÷ demanda diaria de 90 d (ventas al ${fechaCorta(E.meta.ventas.corte)}). Color = clase con más unidades.`; }
    else if (st.color === 'venc') { h = NOM_VENC.map((t, i) => f(C.venc[i], t)).join('') + f(C.cadDud, 'Caducidad igual a la recepción · dato a validar') + f(C.sinCad, 'Con stock, sin fecha de caducidad registrada'); nota = `Fecha de caducidad más próxima del WMS al ${corteW}. Solo ${N(E.meta.calidad.caducidad.partidas_con_fecha)} partidas tienen una fecha utilizable.`; }
    else if (st.color === 'ocup') { h = st.modo === 'ubi' ? Object.entries(C.ocupUb).map(([t, c]) => f(c, t)).join('') + f(C.ocupOtro, 'Con stock, sin estado') : NOM_OCM.map((t, i) => f(C.ocupMod[i], t)).join(''); nota = st.modo === 'ubi' ? `Estado de ocupación que reporta el WMS al ${corteW}.` : 'Posiciones definidas del módulo que tienen stock.'; }
    else if (st.color === 'mov') { h = NOM_MOV.map((t, i) => f(C.mov[i], t)).join('') + f(C.sinFecha, 'Sin fecha de movimiento'); nota = `Días desde el último movimiento del WMS (la partida más reciente) al ${corteW}.`; }
    else if (st.color === 'mezcla') { h = NOM_MEZ.map((t, i) => f(C.mezcla[i], t)).join(''); nota = 'Artículos distintos en una misma ubicación (en módulos, la ubicación con más mezcla).'; }
    else if (st.color === 'zona') { h = Object.entries(C.zona).map(([t, c]) => f(c, t)).join(''); nota = 'Zona de recogida del maestro WMS. Se colorean también las ubicaciones vacías (más tenues).'; }
    else if (st.color === 'estiba') { h = E.meta.estibas.map((t, i) => [t, C.estiba[i % C.estiba.length]]).filter(([, c]) => cc.has(c)).map(([t, c]) => f(c, t)).join(''); nota = 'Por ancho × largo del maestro (tabla editable en config.json). Colores que se repiten: ver la ficha de la ubicación.'; }
    else if (st.color === 'conteo') { const a = anioConteo(), q = E.meta.calidad.conteo || {};
      h = st.modo === 'ubi' ? [`Contada en ${a}`, `Contada en ${a - 1}`, `Contada antes de ${a - 1}`, 'Sin fecha de recuento', 'No está en el maestro'].map((t, i) => f(C.conteo[i], t)).join('')
        : ['100 % contadas este año', '75–99 %', '50–74 %', '1–49 %', 'Ninguna contada este año'].map((t, i) => f(C.conteoMod[i], t)).join('');
      nota = `Fecha de recuento del maestro de ubicaciones, exportado con datos hasta el ${fechaCorta(q.ultima_fecha)}: los conteos posteriores no se ven. Incluye ubicaciones vacías.`; }
    else if (st.color === 'medalla') { const P = st.cal.P;
      h = [1, 2, 3].map(k => f(C.medalla[k], MEDALLAS[k])).join('') + f(C.medalla[0], 'Sin calificar (averías, tránsito u otra zona)');
      nota = `Cada área se evalúa por separado (maneja sus propios productos y clientes). Primero la cercanía ${st.cal.origen === 'destello' ? 'a la zona de destelle y empaque que atiende el área' : 'a los muelles'}, en tercios dentro del área: su tercio más cercano = oro (plata si la posición es incómoda), el del medio = plata (bronce si es incómoda), el más lejano = bronce. Incómoda: canasta muy alta (> ${N(P.alcance, U.nf1)} m), estiba de picking en nivel 3 o más, reserva en nivel 5 o más. En módulos, la clase que más se repite.`; }
    else if (st.color === 'slotw') { h = f(C.slotw.stock, 'Sin asignar y con existencia: el WMS no la resurte') + f(C.slotw.asig, 'Asignada en el maestro, sin regla de reabastecimiento (sin máx. ni mín.)') + f(C.slotw.vacia, 'Sin asignar y vacía: libre para amarrar un artículo') + f(C.slotw.si, 'Con artículo amarrado en el reabastecimiento');
      nota = E.reab ? 'Solo posiciones de picking activas. Amarrada = tiene al menos un artículo en el archivo de operaciones de reabastecimiento. Reserva, inactivas y otras zonas quedan sin color.' : 'Falta el archivo de operaciones de reabastecimiento: no se puede saber qué posiciones tienen slotting.'; }
    else if (st.color === 'reab') { const P = E.P, d1 = P.diasCaraMin, d2 = DIAS_REAB[1], d3 = DIAS_REAB[2];
      h = f(C.reab['0r'], `< ${d1} d · con reserva → resurtir hoy`) + f(C.reab['0n'], `< ${d1} d · SIN reserva → quiebre: pedir o trasladar`)
        + f(C.reab['1r'], `${d1}–${d2} d · con reserva → programar resurtido`) + f(C.reab['1n'], `${d1}–${d2} d · sin reserva → gestionar compra`)
        + f(C.reab['2r'], `${d2}–${d3} d · con reserva → bien`) + f(C.reab['2n'], `${d2}–${d3} d · sin reserva → bien, sin respaldo`)
        + f(C.reab.sobra, `> ${d3} d → sobra en picking`) + f(C.reab.sv, 'Sin venta en 90 d o sin fuente de ventas') + f(C.reab.no, 'Reserva u otra zona: no aplica');
      nota = `Días que le dura la posición de picking = unidades que tiene hoy ÷ venta diaria de 90 d (si tiene varios artículos, el que menos dura). Reserva = el artículo tiene stock en alguna ubicación de reserva del CEDI. En módulos manda la posición más urgente. Solo posiciones con stock.`; }
    else if (st.color === 'cob') { const P = E.P;
      h = f(C.cob[0], `Rojo: llena aguanta menos de ${P.diasCaraMin} días (hay que resurtir a diario)`) + f(C.cob[2], `Amarillo: justa, de ${P.diasCaraMin} a ${2 * P.diasCaraMin} días`) + f(C.cob[3], `Verde: aguanta ${2 * P.diasCaraMin} días o más`) + f(C.cobSV, 'Picking con artículo sin venta en 90 d') + f(C.cobNo, 'Reserva o sin medidas: no aplica');
      nota = `Días de venta que aguanta la posición de picking llena: unidades que caben (volumen de la ubicación × ${P.aprovecha} % ÷ volumen unitario del ERP) ÷ venta diaria de 90 d. Varias caras del mismo artículo se suman. En módulos, la posición que menos aguanta.`; }
    else if (st.color === 'abc') { h = ABC_K.map(k => f(C.abc[k], NOM_ABC[k])).join(''); nota = `ABC por líneas de venta de 90 d (A = ${E.P.abcA}% de las líneas, B hasta ${E.P.abcB}%). Color = clase con más unidades en la ubicación.`; }
    else if (st.color === 'clase') { h = f(C.clase.M, 'Artículos') + f(C.clase.P, 'Pendiente de clasificación'); nota = 'Universo con más unidades.'; }
    else h = f(C.defOk, 'Definida en el maestro, con stock') + f(C.defNo, 'Con stock y NO definida en el maestro');
    h += f(C.vacia, 'Definida en el maestro, sin stock') + `<span class="nota-mini">${nota} Lo que no está en el maestro ni tiene stock no se dibuja.</span>`;
    if (st.resaltado) h += f(C.resalte, 'Ubicaciones del artículo resaltado');
    if (st.leyMin == null) { const g = localStorage.getItem('cedi.leyMin'); st.leyMin = g != null ? g === '1' : cont.clientWidth < 900; }
    const L = $('#mLeyenda'); L.classList.toggle('min', st.leyMin);
    if (st.real && st.natural && !st.resaltado && st.modo === 'ubi') h += '<small>Carga con stock · indicador en franja y cara superior</small>';
    L.innerHTML = `<h4 id="lyTit" title="Clic para ${st.leyMin ? 'mostrar' : 'ocultar'} la leyenda">${st.leyMin ? '▸' : '▾'} ${NOM_IND[st.color]} · ${st.modo === 'ubi' ? 'por ubicación' : 'por módulo'}</h4>` + (st.leyMin ? '' : `<div class="cuerpo">${h}</div>`);
    $('#lyTit').onclick = () => { st.leyMin = !st.leyMin; localStorage.setItem('cedi.leyMin', st.leyMin ? '1' : '0'); leyenda(); };
  }

  // Estantería fantasma: postes, largueros por nivel y volumen translúcido. Solo los módulos que cumplen el filtro.
  const RES = { x: 0.11, w: 0.2, h: 0.13, y0: 0.85 };   // etiqueta resumen: posición en el paral, ancho, alto de cada fila y altura de la primera
  function construirFantasma(G, mis, detalle) {
    if (G.fan) { G.grupo.remove(G.fan); liberar(G.fan); G.fan = null; }
    if (!mis.length) return;
    const fan = new THREE.Group(), ptsR = [], ptsV = [], MM = new THREE.Matrix4(); let pts = ptsR;
    const seg = (x0, y0, z0, x1, y1, z1) => pts.push(x0, y0, z0, x1, y1, z1);
    const vol = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: '#8fb1c9', transparent: true, opacity: 0.06, depthWrite: false }), mis.length);
    const real = st.real && mis.length <= 9000, par = [], lar = [], tra = [], som = [], res = [];
    mis.forEach((mi, k) => { const m = st.mods[mi].m, c = cajaModulo(st.modelo, m.clave), nN = c.niveles, hN = (c.y1 - c.y0) / nN; pts = m.virtual ? ptsV : ptsR;
      if (real && !m.virtual) { MM.makeScale(0, 0, 0); vol.setMatrixAt(k, MM); som.push((c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2, c.x1 - c.x0, c.z1 - c.z0); if (m.contigua || m.area === areaModulas()) return;   // canastas arrumadas en el piso y Modulas no llevan estantería
        for (const x of [c.x0, c.x1]) for (const z of [c.z0 + 0.04, c.z1 - 0.04]) par.push(x, z, c.y1 + 0.25);
        for (const n of m.niveles.keys()) res.push(n, c.x0 + RES.x, c.z0 - 0.012, c.z1 + 0.012);
        for (let n = Math.max(1, (m.niveles.size ? Math.min(...m.niveles.keys()) : 1) - 1); n < nN; n++) for (const z of [c.z0 + 0.04, c.z1 - 0.04]) lar.push(c.x0, c.x1, c.y0 + n * hN, z);
        for (const x of [c.x0, c.x1]) for (let y = 0.25; y < c.y1; y += 1.1) tra.push(x, y, c.z0 + 0.04, c.z1 - 0.04);   // travesaños del marco
        return; }
      for (const x of [c.x0, c.x1]) for (const z of [c.z0, c.z1]) seg(x, 0, z, x, c.y1, z);
      for (let n = 0; n <= nN; n += (detalle ? 1 : nN)) { const y = n * hN; seg(c.x0, y, c.z0, c.x1, y, c.z0); seg(c.x0, y, c.z1, c.x1, y, c.z1); if (detalle || n === nN) { seg(c.x0, y, c.z0, c.x0, y, c.z1); seg(c.x1, y, c.z0, c.x1, y, c.z1); } }
      MM.makeScale(c.x1 - c.x0, c.y1, c.z1 - c.z0); MM.setPosition((c.x0 + c.x1) / 2, c.y1 / 2, (c.z0 + c.z1) / 2); vol.setMatrixAt(k, MM); });
    for (const [p, color, op] of [[ptsR, '#3f5f75', detalle ? 0.5 : 0.26], [ptsV, '#e8590c', 0.85]]) { if (!p.length) continue;
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      fan.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color, transparent: true, opacity: op }))); }
    fan.add(vol);
    if (par.length) { const im = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 1, 0.08), perfil('#245788', true), par.length / 3);
      for (let j = 0, k = 0; j < par.length; j += 3, k++) { MM.makeScale(1, par[j + 2], 1).setPosition(par[j], par[j + 2] / 2, par[j + 1]); im.setMatrixAt(k, MM); } im.instanceMatrix.needsUpdate = true; fan.add(im); }
    if (lar.length) { const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.11, 0.05), perfil('#ff801f', false), lar.length / 4);
      for (let j = 0, k = 0; j < lar.length; j += 4, k++) { MM.makeScale(lar[j + 1] - lar[j], 1, 1).setPosition((lar[j] + lar[j + 1]) / 2, lar[j + 2] - 0.055, lar[j + 3]); im.setMatrixAt(k, MM); } im.instanceMatrix.needsUpdate = true; fan.add(im); }
    if (par.length) {
      // Protectores de pie y diagonales de los marcos, sin objetos individuales por rack.
      const pies = new THREE.InstancedMesh(new THREE.BoxGeometry(.145,.32,.14),
        new THREE.MeshPhongMaterial({color:'#ffbd22'}), par.length/3);
      for(let i=0;i<par.length;i+=3) pies.setMatrixAt(i/3, MM.makeTranslation(par[i],.16,par[i+1]));
      fan.add(pies);
    }
    if (tra.length) {
      const diagonales = new THREE.InstancedMesh(new THREE.BoxGeometry(.032,.034,1),
        new THREE.MeshPhongMaterial({color:'#8996a1'}),tra.length/4);
      let n = 0;
      for(let j=4;j<tra.length;j+=4) {
        const dy=tra[j+1]-tra[j-3], dz=tra[j+3]-tra[j+2];
        if (tra[j]!==tra[j-4] || Math.abs(dy-1.1)>.001 || dz<=0 || tra[j+2]!==tra[j-2]) continue;
        MM.makeRotationX((Math.round(tra[j+1]/1.1)%2?1:-1)*Math.atan2(dy,dz));
        MM.scale(new THREE.Vector3(1,1,Math.hypot(dy,dz))).setPosition(tra[j],tra[j+1]-dy/2,tra[j+2]+dz/2);
        diagonales.setMatrixAt(n++,MM);
      }
      diagonales.count=n; fan.add(diagonales);
    }
    if (tra.length) { const im = new THREE.InstancedMesh(new THREE.BoxGeometry(0.04, 0.04, 1), new THREE.MeshLambertMaterial({ color: '#1d55a8' }), tra.length / 4);
      for (let j = 0, k = 0; j < tra.length; j += 4, k++) { MM.makeScale(1, 1, tra[j + 3] - tra[j + 2]).setPosition(tra[j], tra[j + 1], (tra[j + 2] + tra[j + 3]) / 2); im.setMatrixAt(k, MM); } im.instanceMatrix.needsUpdate = true; fan.add(im); }
    if (som.length) { const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: TEX.sombra(), transparent: true, opacity: 0.55, depthWrite: false }), som.length / 4);   /* la mancha ocupa la mitad central de la textura: el plano mide el doble del módulo */
      for (let j = 0, k = 0; j < som.length; j += 4, k++) { MM.makeScale(som[j + 2] * 2, 1, som[j + 3] * 2).setPosition(som[j], 0.015, som[j + 1]); im.setMatrixAt(k, MM); } im.instanceMatrix.needsUpdate = true; im.renderOrder = -1; im.userData.blob = true; im.visible = !st.presenta; fan.add(im); }
    if (res.length) { const porN = new Map(); for (let j = 0; j < res.length; j += 4) { if (!porN.has(res[j])) porN.set(res[j], []); porN.get(res[j]).push(j); }   /* etiqueta resumen: desde el piso no se leen las ubicaciones altas */
      for (const [n, js] of porN) { const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(RES.w, RES.h), new THREE.MeshBasicMaterial({ map: TEX.resumen(n) }), js.length * 2); let q = 0;
        for (const j of js) for (const [z, r] of [[res[j + 2], Math.PI], [res[j + 3], 0]]) { MM.makeRotationY(r).setPosition(res[j + 1], RES.y0 + (n - 0.5) * RES.h, z); im.setMatrixAt(q++, MM); }
        im.instanceMatrix.needsUpdate = true; im.userData.etq = true; im.userData.noLiberarMapa = true; im.visible = st.etiquetas !== false; fan.add(im); } }
    fan.visible = st.fantasma || ptsV.length > 0; G.fan = fan; G.grupo.add(fan); st.segmentosFantasma = (st.segmentosFantasma || 0) + (ptsR.length + ptsV.length) / 6;
  }

  // ---------------------------------------------------------------- pintado (no altera coordenadas)
  let memoF = null;
  function conj() { const F = st.filtros, k = F.area + '|' + F.zona; if (!memoF || memoF.k !== k) memoF = { k, a: F.area ? new Set(F.area.split(',')) : null, z: F.zona ? new Set(F.zona.split(',')) : null }; return memoF; }
  const areaOk = (a) => { const c = conj(); return !c.a || c.a.has(a); };
  function pasa(l) { const F = st.filtros, c = conj(); return (!c.a || c.a.has(l.p.area)) && (!c.z || c.z.has(E.meta.zonas[E.ubic.zo[l.u]])) && (F.rack === '' || l.p.rack === +F.rack) && (F.nivel === '' || l.p.nivel === +F.nivel); }
  function pintar() {
    if (!st.iniciado || !st.modelo) return;
    const F = st.filtros, vis = []; for (let i = 0; i < st.locs.length; i++) if (pasa(st.locs[i])) vis.push(i);
    st.modo = modoDeseado(vis.length);
    st.pick = []; st.lecturas=[]; st.etq = new Map(); const res = st.resaltado ? st.resaltado.set : null;
    const geo = new THREE.BoxGeometry(1, 1, 1), M = new THREE.Matrix4(), col = new THREE.Color();
    const porArea = new Map(); for (const a of st.grupos.keys()) porArea.set(a, []);
    let nStock = 0, nVac = 0, nMod = 0, recorte = false; const cc = new Map(), suma = (c) => cc.set(c, (cc.get(c) || 0) + 1); let defVis = 0, conVis = 0, uVis = 0;
    if (st.modo === 'ubi') {
      let lista = vis; if (lista.length > LIMITE_OBJETOS) { lista = lista.slice(0, LIMITE_OBJETOS); recorte = true; }
      for (const i of lista) porArea.get(st.locs[i].p.area).push(i);
    } else {
      const set = new Set(); for (const i of vis) set.add(st.locs[i].mi);
      for (const mi of set) porArea.get(st.mods[mi].m.area).push(mi);
    }
    const visSet = st.modo === 'mod' && (F.nivel !== '' || F.zona !== '') ? new Set(vis) : null;
    st.segmentosFantasma = 0; st.contornos = 0; st.chipsDib = 0; st.placasTexto = true; st.placasLejos = []; let chipsTot = 0; const totalUbi = st.modo === 'ubi' ? Math.min(vis.length, LIMITE_OBJETOS) : 0; const modsTot = new Set(vis.map(i => st.locs[i].mi)).size;
    for (const [area, ids] of porArea) {
      const G = st.grupos.get(area); if (G.dinamico) { G.grupo.remove(G.dinamico); liberar(G.dinamico); }
      const dg = new THREE.Group(); G.dinamico = dg; G.grupo.add(dg); G.fijo.visible = areaOk(area);
      const virt = st.mods.map((x, mi) => [x.m, mi]).filter(([m]) => m.virtual && m.area === area && areaOk(area) && (F.rack === '' || m.rack === +F.rack)).map(([, mi]) => mi);   // módulos propuestos (remodulación)
      construirFantasma(G, [...(st.modo === 'ubi' ? [...new Set(ids.map(i => st.locs[i].mi))] : ids), ...virt], modsTot <= 1400);
      if (!ids.length) continue;
      const balizas = [];
      if (st.modo === 'ubi') {
        const con = [], sin = [];
        for (const i of ids) (E.agUbic.u[st.locs[i].u] > 0 ? con : sin).push(i);
        nStock += con.length; nVac += sin.length;
        const bordes = totalUbi <= LIMITE_CONTORNOS ? [] : null, puntos = st.puntos ? [] : null, chips = st.chips ? [] : null, estibas = [], etq = [], etiquetasRF = [];   // puntos oro / plata / bronce en las dos caras del rack
        const hacer = (lst, mat, tipo) => {
          if (!lst.length) return; const mesh = new THREE.InstancedMesh(geo, mat, lst.length); let k = 0;
          for (const i of lst) {
            const l = st.locs[i], b = cajaUbic(st.modelo, l.p.cod); if (!b) { M.makeScale(0, 0, 0); mesh.setMatrixAt(k, M); mesh.setColorAt(k, col.set(C.vacia)); k++; continue; }
            const dx = b.x1 - b.x0, dy = b.y1 - b.y0, dz = b.z1 - b.z0;
            const rw = E.ubic.w[l.u], rh = E.ubic.h[l.u], rl = E.ubic.l[l.u];   // medidas reales del maestro (cm), sin salirse de la casilla
            const sx = Math.min(dx * 0.86, rw ? rw / 100 : dx), sy = Math.min(dy * 0.78, rh ? rh / 100 : dy), sz = Math.min(dz * 0.9, rl ? rl / 100 : dz);
            let yB = b.y0 + 0.03, sV = sy;   // base y alto de lo que se dibuja
            if (st.real && tipo === 'con' && enEstiba(l, b) && sy > 0.45) {   // sobre estiba: la carga llega hasta donde da el volumen guardado
              const ll = E.slot.ub[l.u].llenado, fr = ll == null ? 0.7 : Math.min(1, 0.3 + 0.7 * Math.sqrt(Math.min(1, ll / 100)));
              estibas.push((b.x0 + b.x1) / 2, yB, (b.z0 + b.z1) / 2, sx, sz); yB += 0.13; sV = Math.max(0.15, (sy - 0.13) * fr); }
            if (bordes && !(st.real && tipo === 'con')) { const cx = (b.x0 + b.x1) / 2, cy = yB + sV / 2, cz = (b.z0 + b.z1) / 2, hx = sx / 2, hy = sV / 2, hz = sz / 2;
              for (const [p, q] of ARISTAS) bordes.push(cx + p[0] * hx, cy + p[1] * hy, cz + p[2] * hz, cx + q[0] * hx, cy + q[1] * hy, cz + q[2] * hz); }
            M.makeScale(sx, sV, sz); M.setPosition((b.x0 + b.x1) / 2, yB + sV / 2, (b.z0 + b.z1) / 2); mesh.setMatrixAt(k, M); const tope = yB + sV;
            { const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, yL = b.y0 > 0.3 ? b.y0 - 0.055 : 0.05, wA = Math.min(0.11, sx * 0.3), e = [area, cx, yL, b.z0, b.z1];   // etiqueta de la ubicación: sobre la viga (o a ras de piso)
              etiquetasRF.push(l.u+1); etq.push(cx, yL, Math.min(0.24, dx * 0.7), 0.09, b.z0, b.z1);
              if (tipo === 'con') { e.push(cx - sx / 2 + wA * 0.7, yB + wA * 0.45, cz - sz / 2, cz + sz / 2); etiquetasRF.push(-(l.u+1)); etq.push(e[5], e[6], wA, wA * 0.55, e[7], e[8]); }   // etiqueta del artículo / iLPN: abajo a la izquierda de la carga
              st.etq.set(l.u, e); }
            const enRes = res && res.has(l.u); let c = tipo === 'vac' && !SIEMPRE.has(st.color) ? C.vacia : colorDe(agregado([l.u])) || C.vacia; suma(c);
            if (res) c = enRes ? C.resalte : (tipo === 'vac' ? C.vacia : C.atenuado);
            mesh.setColorAt(k, col.set(c)); if (enRes) balizas.push(b); k++;
            if (chips && tipo === 'con') { const dp = datosPlaca(l.u) || { filas: [[N(E.agUbic.u[l.u]) + ' u', '#ffffff']] }; { const n = dp.filas.length, r = Math.min(0.14, 0.9 * sx / 5.6, 0.86 * sV / (n * 1.32));   // sin el código de ubicación (lo pidió el usuario): un renglón menos, letra más grande
              const lum = 0.2126 * col.r + 0.7152 * col.g + 0.0722 * col.b, tinta = lum < 0.13 ? '#ffffff' : '#000000', alerta = lum < 0.13 ? '#ffe066' : lum > 0.45 ? '#c00000' : '#000000';   /* negro; blanco solo si la cara es muy oscura */
              const ft = dp.filas.map(([t, bg]) => [bg === C.cob[0] && alerta === '#000000' ? '! ' + t : t, bg === C.cob[0] ? alerta : tinta]);
              chips.push([(b.x0 + b.x1) / 2, sx, yB + sV / 2 + n * 1.32 * r / 2, (b.z0 + b.z1) / 2 - sz / 2, (b.z0 + b.z1) / 2 + sz / 2, r, ft, l.p.rack % 2 === 0 ? 1 : -1]); } }
            if (puntos) { const cl = (st.cal.res.get(l.u) || {}).clase; if (cl) { const cx = (b.x0 + b.x1) / 2, r = Math.min(0.045, 0.12 * Math.min(sx, sV)); puntos.push(cx - sx / 2 + r * 1.6, cx + sx / 2 - r * 1.6, tope - r * 2.3, (b.z0 + b.z1) / 2 - sz / 2, (b.z0 + b.z1) / 2 + sz / 2, r, cl); } }
          }
          mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
          mesh.userData = { tipo: 'ubi', ids: lst }; dg.add(mesh); st.pick.push(mesh);
        };
        if (st.real) { const caj = [], can = []; for (const i of con) (esCanasta(st.locs[i]) ? can : caj).push(i);
          hacer(caj, embalaje(false, st.natural && !res), 'con'); hacer(can, embalaje(true, st.natural && !res), 'con');
          if (estibas.length) { const im = new THREE.InstancedMesh(estibas.length / 5 <= 4000 ? estiba3D() : geo, new THREE.MeshLambertMaterial({ map: TEX.madera() }), estibas.length / 5);
            for (let j = 0, q = 0; j < estibas.length; j += 5, q++) { M.makeScale(estibas[j + 3], 0.13, estibas[j + 4]).setPosition(estibas[j], estibas[j + 1] + 0.065, estibas[j + 2]); im.setMatrixAt(q, M); } im.instanceMatrix.needsUpdate = true; dg.add(im); }
        } else hacer(con, new THREE.MeshLambertMaterial({ color: 0xffffff }), 'con');
        hacer(sin, new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: st.real && !SIEMPRE.has(st.color) ? 0.10 : 0.28, depthWrite: false }), 'vac');
        if (etq.length) { const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: TEX.barras(), side: THREE.DoubleSide }), etq.length / 3);
          for (let j = 0, q = 0; j < etq.length; j += 6) for (const [z, d] of [[etq[j + 4], -1], [etq[j + 5], 1]]) { M.makeScale(etq[j + 2], etq[j + 3], 1).setPosition(etq[j], etq[j + 1], z + d * 0.003); im.setMatrixAt(q++, M); }
          im.instanceMatrix.needsUpdate = true; im.userData.etq = true; im.visible = st.etiquetas !== false; im.userData.lecturas=etiquetasRF; st.lecturas.push(im); dg.add(im); }
        if (puntos && puntos.length) {   // disco de color con aro oscuro, pegado a cada cara de la ubicación
          // esquina superior derecha vista desde el pasillo: en la cara z1 la derecha es x1 y en la z0 es x0 (un espejo del área lo invierte)
          const og = st.modelo.origenes[area], espejo = !!og.ex !== !!og.ez;
          const n = puntos.length / 7, mk = (geo, color) => new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }), n * 2);
          const disco = mk(DISCO), aro = mk(ARO), brillo = mk(BRILLO), cinta = mk(CINTA, '#1f5fa8');
          for (let j = 0, k = 0; j < puntos.length; j += 7) { const [xa, xb, y, z0, z1, r, cl] = puntos.slice(j, j + 7), [cara, borde, luz] = MEDALLA[cl];
            for (const [z, d, x] of [[z0, -1, espejo ? xb : xa], [z1, 1, espejo ? xa : xb]]) {
              M.makeScale(r, r, 1).setPosition(x, y, z + d * 0.004); cinta.setMatrixAt(k, M);                       // la cinta queda detrás del disco
              M.makeScale(r, r, 1).setPosition(x, y, z + d * 0.008); disco.setMatrixAt(k, M); aro.setMatrixAt(k, M);
              M.makeScale(r, r, 1).setPosition(x, y, z + d * 0.011); brillo.setMatrixAt(k, M);
              disco.setColorAt(k, col.set(cara)); aro.setColorAt(k, col.set(borde)); brillo.setColorAt(k, col.set(luz)); k++; } }
          for (const m of [disco, aro, brillo, cinta]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; dg.add(m); } }
        if (chips && chips.length) {   // placas en la cara que da al pasillo, esquina superior izquierda (la medalla va a la derecha)
          const og = st.modelo.origenes[area], espejo = !!og.ex !== !!og.ez;
          if (totalUbi <= LIMITE_PLACAS) {   // con texto: una sola malla por área
            const Gp = { p: [], u: [], c: [], i: [] };
            for (const [cx, sx, yT, z0, z1, r, filas] of chips) for (const dir of [-1, 1]) agregarPlaca(Gp, cx, yT, dir > 0 ? z1 : z0, dir, espejo ? -dir : dir, r, filas);
            const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(Gp.p, 3)); bg.setAttribute('uv', new THREE.Float32BufferAttribute(Gp.u, 2)); bg.setAttribute('color', new THREE.Float32BufferAttribute(Gp.c, 3)); bg.setIndex(Gp.i);
            const mp = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ map: GLIFOS.textura(), vertexColors: true, alphaTest: 0.45, side: THREE.DoubleSide })); mp.userData.noLiberarMapa = true; dg.add(mp); st.placasTexto = true;
          } else {   // demasiadas para leerlas: solo la placa de color (cuánto le dura); el texto aparece al filtrar un área, zona o rack
            for (const [cx, sx, yT, z0, z1, r, filas] of chips) st.placasLejos.push({ area, x: cx, yT, z0, z1, esp: espejo, r, filas, w: aMundo(og, [cx, yT, (z0 + z1) / 2]) });
            st.placasTexto = false; }
          chipsTot += chips.length; st.chipsDib = (st.chipsDib || 0) + chips.length; }
        if (bordes && bordes.length) { const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(bordes, 3));
          dg.add(new THREE.LineSegments(bg, new THREE.LineBasicMaterial({ color: '#1c2b33', transparent: true, opacity: 0.75 }))); st.contornos = (st.contornos || 0) + bordes.length / 72; }
      } else {
        const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0xffffff }), ids.length); let k = 0; nMod += ids.length;
        for (const mi of ids) {
          const md = st.mods[mi], b = cajaModulo(st.modelo, md.m.clave); let y0 = b.y0, y1 = b.y1;
          let us = md.locs; if (visSet) us = us.filter(i => visSet.has(i));
          if (F.nivel !== '') { const bb = us.length ? cajaUbic(st.modelo, st.locs[us[0]].p.cod) : null; if (bb) { y0 = bb.y0; y1 = bb.y1; } }
          const dx = b.x1 - b.x0, dy = y1 - y0, dz = b.z1 - b.z0;
          M.makeScale(dx * 0.9, dy * 0.96, dz * 0.84); M.setPosition((b.x0 + b.x1) / 2, y0 + dy * 0.48, (b.z0 + b.z1) / 2); mesh.setMatrixAt(k, M);
          const uu = us.map(i => st.locs[i].u); let c = colorDe(agregado(uu)) || C.vacia; suma(c);
          if (res) { const tiene = uu.some(u => res.has(u)); c = tiene ? C.resalte : (c === C.vacia ? C.vacia : C.atenuado); if (tiene) balizas.push({ ...b, y1 }); }
          mesh.setColorAt(k, col.set(c)); k++;
        }
        mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; mesh.userData = { tipo: 'mod', ids }; dg.add(mesh); st.pick.push(mesh);
      }
      if (balizas.length) {   // marcas verticales para ver el resaltado desde lejos
        const bm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: C.resalte }), balizas.length);
        const top = G.area.bbox.y1 + 3;
        balizas.forEach((b, k) => { M.makeScale(0.18, Math.max(0.5, top - b.y1), 0.18); M.setPosition((b.x0 + b.x1) / 2, (top + b.y1) / 2, (b.z0 + b.z1) / 2); bm.setMatrixAt(k, M); });
        bm.instanceMatrix.needsUpdate = true; dg.add(bm);
      }
    }
    st.dibujadas = st.modo === 'ubi' ? nStock + nVac : nMod; st.visibles = vis.length; st.conteoColor = cc; st.visIdx = vis;
    st.dibUbi = st.modo === 'ubi' ? [...porArea.values()].flat() : null; st.dibMod = st.modo === 'mod' ? [...porArea.values()].flat() : null;
    for (const i of vis) { const u = st.locs[i].u; defVis++; if (E.agUbic.u[u] > 0) { conVis++; uVis += E.agUbic.u[u]; } }
    st.ocupacion = { definidas: defVis, conStock: conVis, unidades: uVis };
    const cu = E.meta.calidad.ubicaciones, tot = st.locs.length;
    $('#mConteo').innerHTML = st.modo === 'ubi'
      ? `<b>Detalle por ubicación (una caja por nivel y posición${st.contornos ? ', con contorno' : '; filtre un área para ver el contorno de cada una'}):</b> ${N(nStock)} con stock + ${N(nVac)} definidas sin stock dibujadas, de ${N(vis.length)} que cumplen el filtro (${N(tot)} con código válido).${recorte ? ` <b>Límite de ${N(LIMITE_OBJETOS)} objetos:</b> use los filtros para ver el resto.` : ''}`
      : `<b>Vista general:</b> ${N(nMod)} módulos que agrupan ${N(vis.length)} ubicaciones (${N(tot)} con código válido). Acérquese con la rueda del mouse (pasa solo a detalle), filtre un área o rack, o elija “Detalle por ubicación”, para ver cada posición.`;
    $('#mConteo').innerHTML += `<br><b>Ocupación del filtro:</b> ${N(conVis)} de ${N(defVis)} ubicaciones con stock (${N(defVis ? 100 * conVis / defVis : 0, U.nf1)}%) · ${N(uVis)} u.<br>${N(cu.wms_excepciones)} ubicaciones con stock tienen código fuera de formato y no se dibujan (lista en Fuentes y calidad).`;
    resumenCob(vis);
    $('#mSobre').innerHTML = '';   // la altura y los anchos están en Distribución; la fecha del inventario, en la barra superior
    leyenda(); if (!st.seleccion) mostrarLista(); else marcarSeleccion(); actualizarRotulos(); render();
  }

  // placa de cobertura: textura por texto y clase (se reutiliza)
  const texChips = new Map();
  function texChip(t, k, rs = '') { const kk = t + '|' + k + '|' + rs; let tx = texChips.get(kk); if (tx) return tx;
    const cv = document.createElement('canvas'), ctx = cv.getContext('2d'), H = rs ? 132 : 76; cv.width = 152; cv.height = H;
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.roundRect(0, 0, 152, H, 16); ctx.fill();
    ctx.fillStyle = k === 'sv' ? C.cobSV : C.cob[+k]; ctx.beginPath(); ctx.roundRect(4, 4, 144, 68, 13); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; const txt = k === 'sv' ? t : t + ' d'; ctx.font = `700 ${txt.length > 4 ? 40 : 48}px Segoe UI, sans-serif`; ctx.fillText(txt, 76, 40);
    if (rs) { const [ic, tx2, colr] = rs === '+' ? ['▲', 'reserva', '#1b6b2e'] : rs === '-' ? ['▼', 'reserva', '#a05a00'] : ['✖', 'sin res.', '#c92a2a'];   // reserva con más / con menos inventario que la posición / sin reserva
      ctx.fillStyle = colr; ctx.font = '700 30px Segoe UI Symbol, Segoe UI, sans-serif'; ctx.fillText(ic + ' ' + tx2, 76, 103); }
    tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4; texChips.set(kk, tx); return tx; }
  // Placa de la posición de picking: cuánto tiene, cuánto le dura lo que tiene, cuánto aguanta llena y cómo está su reserva.
  const GRIS_P = '#6c757d', TXT_P = '#12303b', AZUL_P = '#1c7ed6';
  // Días de inventario en reserva del artículo (todas sus reservas ÷ venta diaria) y su color:
  // rojo = no hay o menos del mínimo de la posición · amarillo = menos del umbral de baja cobertura · verde = bien · azul = más del umbral de sobrestock
  const diasRes = (a) => a && a.media > 0 ? a.qRes / a.media : null;
  const colRes = (d) => d < E.P.diasCaraMin ? C.cob[0] : d < E.P.umbralBaja ? C.cob[2] : d <= E.P.umbralSobre ? C.cob[3] : AZUL_P;
  // Reabasto: categoría de una ubicación según los días que le dura lo que tiene y si el artículo tiene stock en reserva.
  function slotW(u) {   // estado del slotting del WMS de una posición de picking activa: 'si' amarrada · 'stock' sin slotting con existencia · 'vacia' sin slotting y vacía
    const r = E.reab && E.slot && SL(u).ub[u]; if (!r || !r.pick || (E.ubic.fuera && E.ubic.fuera[u])) return null;
    return r.reab || r.reabAgot ? 'si' : r.asig ? 'asig' : r.q > 0 ? 'stock' : 'vacia';
  }
  // slotting de cada ubicación: el del flujo dueño de su área (su demanda) o el de la demanda total, según el selector "Demanda"
  const SL = (u) => (E.slotDe ? E.slotDe(u) : null) || E.slot;
  function reabK(u) {
    const r = SL(u).ub[u]; if (!r.pick) return E.agUbic.u[u] ? 'no' : null; if (!r.q) return null;
    const dp = datosPlaca(u); if (!dp || dp.hoy == null) return 'sv';
    const b = dp.hoy < E.P.diasCaraMin ? 0 : dp.hoy < DIAS_REAB[1] ? 1 : dp.hoy <= DIAS_REAB[2] ? 2 : 3;
    return b === 3 ? 'sobra' : b + (dp.res > 0 ? 'r' : 'n');
  }
  function datosPlaca(u) {
    const S = SL(u), r = S.ub[u]; if (!r.pick || !r.q || !r.enPlano) return null;
    let hoy = null, iH = null, hayM = false; for (const i of r.qi.keys()) { const a = S.art[i]; if (E.items[i].clase === 'M') hayM = true; if (a.media > 0 && a.diasCara != null && (hoy == null || a.diasCara < hoy)) { hoy = a.diasCara; iH = i; } }
    if (!hayM) return null;   // sin fuente de ventas
    const filas = [[N(r.q) + ' u', '#ffffff', TXT_P]];
    if (hoy == null) { filas.push(['sin venta', GRIS_P, '#ffffff']); return { filas, hoy, cob: null, rs: '' }; }
    filas.push(['dura ' + dD(hoy), C.cob[claseCob(hoy, E.P)], '#ffffff']);
    if (r.cob != null) filas.push(['llena ' + dD(r.cob), C.cob[claseCob(r.cob, E.P)], '#ffffff']);
    const a = S.art[r.cobI != null ? r.cobI : iH], dr = diasRes(a) || 0;
    filas.push([dr > 0 ? 'res. ' + dD(dr) : 'sin res.', colRes(dr), '#ffffff']);
    return { filas, hoy, cob: r.cob, res: dr, a };
  }
  // Agrega una placa (fondo, filas de color y texto) a los arreglos de la malla del área. sg = +1 si el texto corre hacia +X visto de frente.
  function agregarPlaca(G, cx, yTope, z, d, sg, r, filas) {
    const W = 5.6 * r, hf = 1.32 * r, Ht = filas.length * hf, col = new THREE.Color(), L = GLIFOS.de('lleno');
    const rect = (x0, x1, y0, y1, zz, g, color) => { col.set(color); const X0 = cx + sg * x0, X1 = cx + sg * x1, n = G.p.length / 3;
      G.p.push(X0, y0, zz, X1, y0, zz, X1, y1, zz, X0, y1, zz); G.u.push(g.u0, g.v0, g.u1, g.v0, g.u1, g.v1, g.u0, g.v1); for (let k = 0; k < 4; k++) G.c.push(col.r, col.g, col.b); G.i.push(n, n + 1, n + 2, n, n + 2, n + 3); };
    filas.forEach(([t, tinta], k) => { const y1 = yTope - k * hf, y0 = y1 - hf + 0.06 * r;
      const gs = [...t].map(ch => GLIFOS.de(ch)); let hc = 0.98 * r, w = gs.reduce((a, g) => a + g.a, 0) * hc; if (w > W * 0.94) { hc *= W * 0.94 / w; w = W * 0.94; }
      let x = -w / 2; const yc = (y0 + y1) / 2; for (let q = 0; q < gs.length; q++) { const g = gs[q], gw = g.a * hc; if (t[q] !== ' ') rect(x, x + gw, yc - hc * 0.56, yc + hc * 0.56, z + d * 0.006, g, tinta); x += gw; } });
  }
  const esCanasta = (l) => /anasta|aveta|andeja|Otro (20|3\d|4\d|5\d)×/i.test(E.slot.ub[l.u].estiba) || !!l.p.modula;
  const enEstiba = (l, b) => !b.fila && !esCanasta(l) && /stiba/i.test(E.slot.ub[l.u].estiba);
  const dD = (v) => v == null ? '—' : (v < 10 ? N(v, U.nf1) : N(v)) + ' d';
  const cobH = (v) => { if (v == null) return '—'; const k = claseCob(v, E.P); return `<b style="color:${C.cob[k]}">● ${dD(v)}</b> <span class="nota-mini">${k < 2 ? 'no aguanta' : k === 2 ? 'justa' : 'bien'}</span>`; };
  // cobertura general: del filtro que se ve y de todo el CEDI
  function resumenCob(vis) {
    const el = $('#mCob'); if (!el) return; const S = E.slot, c = S.kpi.cob, P = E.P, cs = []; let bajo = 0, crit = 0;
    for (const i of vis) { const r = S.ub[st.locs[i].u]; if (r.cob == null) continue; cs.push(r.cob); if (r.cob < P.diasCaraMin) bajo++; if (r.cob < 1) crit++; }
    cs.sort((x, y) => x - y); const F = st.filtros, todo = !F.area && !F.zona && F.rack === '' && F.nivel === '';
    // una sola línea; la explicación de las placas solo cuando se ven sus números (de cerca)
    el.innerHTML = `<b>CEDI</b> · picking <b>${dD(c.diasPick)}</b> · reserva <b style="color:${colRes(c.diasRes)}">${dD(c.diasRes)}</b> · ${cs.length ? `<b style="color:${bajo ? C.cob[1] : C.cob[3]}">${N(bajo)}</b> ${todo ? 'posiciones' : 'en el filtro'} no aguantan ${P.diasCaraMin} d` : 'sin posiciones con venta'}`;
    if (st.chips && st.placasTexto) el.innerHTML += `<div class="ley-placa">Placa: tiene · dura · llena · reserva · <b style="color:#c00000">rojo o “!”</b> = menos de ${P.diasCaraMin} d o sin reserva</div>`;
    st.resumenCob = { n: cs.length, bajo, crit };
  }

  // ---------------------------------------------------------------- cámara
  function cajaMundo(cajas) {   // [{area, b}]
    const bb = new THREE.Box3();
    for (const { area, b } of cajas) for (const p of esquinasMundo(st.modelo.origenes[area], b)) bb.expandByPoint(new THREE.Vector3(...p));
    return bb;
  }
  function modoDeseado(n) {
    if (st.vista !== 'auto') return st.vista;
    const cerca = camera && controls && camera.position.distanceTo(controls.target) < CERCA_DETALLE;
    return n <= AUTO_DETALLE || cerca ? 'ubi' : 'mod';
  }
  function encuadrar(bb, superior = false) {
    if (bb.isEmpty()) return; const c = bb.getCenter(new THREE.Vector3()), s = bb.getSize(new THREE.Vector3()), r = Math.max(6, s.x, s.z, s.y * 2);
    controls.target.copy(c);
    if (superior) camera.position.set(c.x, c.y + r * 1.25, c.z + 0.01);
    else camera.position.set(c.x - r * 0.4, c.y + r * 0.75, c.z + r * 1.05);   // desde el pasillo: la pared queda detrás del rack 00
    camera.near = Math.max(0.2, r / 500); camera.far = r * 20 + 2000; camera.updateProjectionMatrix(); controls.update();
    if (st.vista === 'auto' && modoDeseado(st.visibles || 0) !== st.modo) pintar(); else actualizarRotulos();
  }
  function encuadreGeneral(superior = false) {
    const F = st.filtros, cajas = [];
    for (const a of st.modelo.areas.values()) { if (!areaOk(a.area)) continue;
      if (F.rack !== '' && a.racks.has(+F.rack)) { const rk = a.racks.get(+F.rack); cajas.push({ area: a.area, b: { ...a.bbox, x0: rk.x0, x1: rk.x1, z0: rk.z, z1: rk.z + rk.fondo } }); } else cajas.push({ area: a.area, b: a.bbox }); }
    encuadrar(cajaMundo(cajas), superior);
  }

  // ---------------------------------------------------------------- selección
  function clic(e) {
    if (st.caminata?.activo && !e.caminata) return;   // en el recorrido se selecciona con la mira (centro de la pantalla)
    const r = renderer.domElement.getBoundingClientRect(), p = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    const rc = new THREE.Raycaster(); rc.setFromCamera(p, camera);
    if (st.marcando) {   // punto de un destello: donde caiga el clic sobre el piso
      const piso = new THREE.Vector3(); if (!rc.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), piso)) return;
      st.puntosPend[st.marcando] = [Math.round(piso.x * 10) / 10, Math.round(piso.z * 10) / 10]; terminarMarca(); return;
    }
    if (st.colocar) {   // punto de partida del operario: la placa del mezanine si el clic cae en ella; si no, el piso
      const hp = rc.intersectObjects(st.placas || [], false)[0], piso = new THREE.Vector3();
      if (hp) return st.empezarCaminata({ x: hp.point.x, z: hp.point.z, arriba: true });
      if (rc.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), piso)) return st.empezarCaminata({ x: piso.x, z: piso.z, arriba: false });
      return;
    }
    if (st.rf?.activo) {
      const fallo=t=>{st.aviso=t;st.rf.aviso(t);};
      const hit=rc.intersectObjects(st.lecturas.filter(m=>m.visible),false)[0];
      if (!hit) return fallo('Apunte al código de barras. Use detalle por ubicación y etiquetas visibles.');
      const codigo=hit.object.userData.lecturas[Math.floor(hit.instanceId/2)], u=Math.abs(codigo)-1;
      const frente=rc.intersectObjects(st.pick.filter(m=>!m.material.transparent),false)[0];
      if(frente && frente.distance+.02<hit.distance) return fallo('Otra carga tapa la etiqueta.');
      if (e.caminata) {
        const [x,z]=st.caminata.posicion(), eq=st.caminata.equipo();
        if(Math.hypot(x-hit.point.x,z-hit.point.z)>6 || hit.point.y<eq.y-.15 || hit.point.y>eq.y+eq.alcance)
          return fallo('Etiqueta fuera de alcance. Acérquese o ajuste la plataforma.');
      }
      const ok=st.rf.leer3D(u,codigo<0);
      st.aviso=ok?'Lectura RF registrada':'Revise la terminal RF';
      if(ok && e.caminata) st.caminata.rayo(hit.point);
      return;
    }
    const h = rc.intersectObjects(st.pick, false)[0]; if (!h) return;
    const ud = h.object.userData, id = ud.ids[h.instanceId];
    if (ud.tipo === 'ubi') seleccionarUbic(st.locs[id].u); else seleccionarModulo(st.mods[id].m.clave);
  }
  function marcarSeleccion() {
    if (marco) { marco.parent && marco.parent.remove(marco); liberar(marco); marco = null; }
    if (linRes) { scene.remove(linRes); liberar(linRes); linRes = null; }
    const s = st.seleccion; if (!s || !st.modelo) return;
    const b = s.tipo === 'ubi' ? cajaUbic(st.modelo, s.cod) : cajaModulo(st.modelo, s.clave); if (!b) return;
    const area = s.tipo === 'ubi' ? s.cod.slice(0, 2) : s.clave.slice(0, 2), G = st.grupos.get(area); if (!G) return;
    const g = new THREE.BoxGeometry(b.x1 - b.x0 + 0.08, b.y1 - b.y0 + 0.08, b.z1 - b.z0 + 0.08);
    marco = new THREE.LineSegments(new THREE.EdgesGeometry(g), new THREE.LineBasicMaterial({ color: '#000000', depthTest: false })); g.dispose();
    marco.position.set((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2); marco.renderOrder = 9; G.grupo.add(marco);
    if (s.tipo === 'ubi' && s.u != null) {   // de la posición de picking a su reserva con más inventario
      const rc = SL(s.u).ub[s.u], a = rc.pick && rc.cobI != null ? SL(s.u).art[rc.cobI] : null, cr = a && a.resU != null ? E.ubic.cod[a.resU] : null, pr = cr && parseUbic(cr), br = pr && cajaUbic(st.modelo, cr);
      if (br) { const p0 = new THREE.Vector3(...aMundo(st.modelo.origenes[area], [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2])), p1 = new THREE.Vector3(...aMundo(st.modelo.origenes[pr.area], [(br.x0 + br.x1) / 2, (br.y0 + br.y1) / 2, (br.z0 + br.z1) / 2]));
        const alto = Math.max(p0.y, p1.y) + 2 + p0.distanceTo(p1) * 0.12, curva = new THREE.QuadraticBezierCurve3(p0, new THREE.Vector3((p0.x + p1.x) / 2, alto, (p0.z + p1.z) / 2), p1);
        linRes = new THREE.Group(); linRes.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(curva.getPoints(40)), new THREE.LineBasicMaterial({ color: '#7048e8', depthTest: false })));
        const bola = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), new THREE.MeshBasicMaterial({ color: '#7048e8', depthTest: false })); bola.position.copy(p1); linRes.add(bola);
        const et = etiqueta(`RESERVA · ${N(a.resQ)} u`, 0.55, '#ffffff', '#7048e8'); et.position.set(p1.x, p1.y + 0.9, p1.z); et.material.depthTest = false; linRes.add(et);
        linRes.renderOrder = 10; scene.add(linRes); } }
  }
  let linRes = null;
  const par = (t, x) => `<div><span>${t}</span>${x}</div>`;
  function filasStock(us, max = 60) {
    const ds = []; for (const u of us) for (const d of E.detPorUbic[u]) ds.push(d);
    ds.sort((a, b) => E.det.q[b] - E.det.q[a]);
    const filas = ds.slice(0, max).map(d => { const it = E.items[E.det.i[d]];
      const dem = it.clase === 'F' ? '<span class="sf">Sin fuente de ventas</span>' : it.clase === 'P' ? '<span class="sf">Pendiente</span>' : (it.media > 0 ? `${N(it.media, U.nf1)} u/d · cob. ${N(it.cob)} d` : '<span class="sf">Sin demanda en ventana</span>');
      return `<tr><td><span class="enlace" data-i="${it.idx}">${esc(it.sku)}</span><br><span class="nota-mini">${esc(it.desc || '')}</span></td><td class="num">${N(E.det.q[d])}</td><td>${esc(E.meta.estados[E.det.e[d]].split(' - ')[0])}</td><td class="num">${N(E.det.ed[d])}</td><td>${dem}<br><span class="nota-mini">${esc(it.accion)}</span></td></tr>`; }).join('');
    return `<div class="envoltura-tabla" style="max-height:46vh"><table class="tabla compacta"><thead><tr><th>Artículo</th><th class="num">Cantidad</th><th>Estado</th><th class="num">Edad (d)</th><th>Demanda · acción</th></tr></thead><tbody>${filas || '<tr><td colspan="5" class="vacio">Sin existencias</td></tr>'}</tbody></table></div>${ds.length > max ? `<div class="nota-mini">Se muestran ${max} de ${N(ds.length)} partidas (mayores cantidades).</div>` : ''}`;
  }
  const VOLVER = '<span class="enlace volver" id="pnLista">← Lista de trabajo del indicador</span>';
  function enlazarPanel() { $('#mPanel').querySelectorAll('[data-i]').forEach(a => a.onclick = () => U.abrirItem(+a.dataset.i)); $('#mPanel').querySelectorAll('span[data-cod]').forEach(a => a.onclick = () => irAUbic(a.dataset.cod)); const v = $('#pnLista'); if (v) v.onclick = () => { mostrarLista(); render(); }; }

  const enl = (u) => `<span class="enlace" data-cod="${esc(E.ubic.cod[u])}">${fmtCod(E.ubic.cod[u])}</span>`;
  // Cobertura de la posición, reserva con más inventario y tareas de slotting de la ubicación
  function capMax(u) {   // en unidades: la del WMS si la ubicación es por unidades; si no, la que cabe por volumen del artículo que guarda
    const r = SL(u).ub[u], cu = E.ubic.cu && E.ubic.cu[u]; let i = -1, q = -1; for (const [j, qj] of r.qi) if (qj > q) { q = qj; i = j; }
    const it = i >= 0 ? E.items[i] : null, cajas = (x) => it && it.u_caja > 1 ? ` · ${N(Math.floor(x / it.u_caja))} cajas de ${N(it.u_caja)}` : '';
    if (cu) return `<b>${N(cu)} u</b> (WMS)${cajas(cu)}`;
    const c = i >= 0 ? SL(u).art[i].caras.find(x => x.u === u) : null;
    if (c && !c.est) return `<b>${N(c.cap)} u</b> de ${esc(it.sku)} (por volumen, ${E.P.aprovecha} % aprovechable)${cajas(c.cap)}`;
    return r.q ? 'Sin medidas del artículo o de la ubicación' : 'Depende del artículo que se guarde (vacía)';
  }
  function bloqueCob(u) {
    const S = SL(u), r = S.ub[u]; if (!r.q || !(r.pick || r.zona === 'Reserva')) return '';
    const its = [...r.qi].sort((a, b) => b[1] - a[1]).slice(0, 5), Q = U.calidad && U.calidad(), ts = Q && Q.porUbic.get(u); let h = '';
    if (r.pick) {
      h += '<h3>Cobertura de esta posición de picking</h3>' + (r.cob != null ? `<div class="decision">Llena aguanta ${cobH(r.cob)} de venta${r.cobHoy != null ? ` · con lo que tiene hoy el artículo en picking: <b>${dD(r.cobHoy)}</b>` : ''}.${r.cob < E.P.diasCaraMin ? ` <b>No llega al mínimo de ${E.P.diasCaraMin} d: hay que resurtirla ${N(S.art[r.cobI].resurt, U.nf1)} veces al día.</b>` : ''}</div>` : `<div class="nota-mini">${r.cobK === 'sv' ? 'El artículo no tiene venta en 90 días: no consume la posición.' : 'Sin dato para calcularla (sin ventas, sin volumen en el ERP o ubicación sin medidas).'}</div>`);
      h += '<div class="envoltura-tabla"><table class="tabla compacta"><thead><tr><th>Artículo</th><th class="num">Tiene / caben</th><th class="num">Llena aguanta</th><th>Reserva con más inventario</th></tr></thead><tbody>' + its.map(([i, q]) => { const a = S.art[i], it = E.items[i], c = a.caras.find(x => x.u === u);
        return `<tr><td><span class="enlace" data-i="${i}">${esc(it.sku)}</span> <span class="etq abc${a.abc}">${a.abc === 'S' ? 'Sin venta' : a.abc}</span><br><span class="nota-mini">${a.media > 0 ? N(a.media, U.nf1) + ' u/día' : 'sin venta'}${a.caras.length > 1 ? ` · ${a.caras.length} caras` : ''}</span></td><td class="num">${N(q)} / ${c ? N(c.cap) + (c.est ? '*' : '') : '—'}</td><td class="num">${cobH(a.diasCap)}</td>
          <td>${a.resU == null ? '<span class="sf">Sin stock en reserva</span>' : `${enl(a.resU)}<br><span class="nota-mini">${N(a.resQ)} u${a.ubRes > 1 ? ` · ${a.ubRes} reservas, ${N(a.qRes)} u` : ''}</span>${diasRes(a) != null ? `<br><b style="color:${colRes(diasRes(a))}">${dD(diasRes(a))} en reserva</b>` : ''}`}</td></tr>`; }).join('') + '</tbody></table></div><div class="nota-mini">* sin volumen del artículo o sin medidas de la ubicación: se toma lo que hay hoy.</div>';
    } else {
      h += '<h3>Esta reserva abastece a</h3><div class="envoltura-tabla"><table class="tabla compacta"><thead><tr><th>Artículo</th><th class="num">Aquí</th><th>Posición de picking</th><th class="num">Llena aguanta</th></tr></thead><tbody>' + its.map(([i, q]) => { const a = S.art[i], it = E.items[i], cs = [...a.caras].sort((x, y) => y.q - x.q).slice(0, 2);
        return `<tr><td><span class="enlace" data-i="${i}">${esc(it.sku)}</span> <span class="etq abc${a.abc}">${a.abc === 'S' ? 'Sin venta' : a.abc}</span>${a.resU === u ? '<br><span class="nota-mini">es su reserva con más inventario</span>' : ''}</td><td class="num">${N(q)}</td><td>${cs.length ? cs.map(c => `${enl(c.u)} <span class="nota-mini">${N(c.q)} u</span>`).join('<br>') : '<b style="color:#c92a2a">Sin posición de picking</b>'}</td><td class="num">${cobH(a.diasCap)}</td></tr>`; }).join('') + '</tbody></table></div>';
    }
    if (ts) h += `<div class="decision"><b>Tareas de slotting:</b><br>${ts.slice(0, 4).map(t => `<b>#${t.n} ${TAREAS[t.tipo][0]}</b> · ${esc(E.items[t.i].sku)}: ${esc(U.fraseTarea(t, false))}`).join('<br>')}</div>`;
    return h;
  }

  // equipos estacionados junto a los muelles, por dentro
  function equiposParq() {
    const mu=st.muelles; if(!mu?.puertas?.length) return [];
    const org=st.modelo.origenes[mu.area], [nx,nz]=mu.normal;
    const tipos=['montacargas','stockpicker','estibador_bordo','estibador_pie','kart','apilador','stockpicker'];
    return tipos.map((tipo,i)=>{
      const puerta=mu.puertas[i%mu.puertas.length], fondo=7+Math.floor(i/mu.puertas.length)*4;
      const [x,,z]=aMundo(org,[puerta.local[0]-nx*fondo,0,puerta.local[1]-nz*fondo]);
      return {tipo,x,z,yaw:Math.atan2(puerta.mundo[0]-x,puerta.mundo[1]-z)};
    });
  }
  // a dónde lleva la ruta: la siguiente ubicación de la misión
  function guiaLab() { const c = st.rf?.meta() || (st.lab && st.lab.meta()), u = c ? E.idxUbic.get(c) : null, e = u != null && st.etq ? st.etq.get(u) : null; if (!e) return null;
    const P = st.grupos.get(e[0]).grupo.localToWorld(new THREE.Vector3(e[1], 0, (e[3] + e[4]) / 2)); return { x: P.x, z: P.z, txt: fmtCod(c) }; }
  // el campo pide un muelle: se lee parándose frente a su puerta
  function leerMuelle() { const L = st.lab && st.lab.activo && st.lab.estado, p = L && L.pant === 'tx' && !L.fin ? st.lab.paso() : null; if (!p || p.tipo !== 'txt' || !/muelle/i.test(p.campo + ' ' + (p.ph || '')) || !st.muelles) return null;
    const [px, pz] = st.caminata.posicion(); let m = null, dm = 9; for (const q of st.muelles.puertas) { const d = Math.hypot(q.mundo[0] - px, q.mundo[1] - pz); if (d < dm) { dm = d; m = q; } }
    if (!m) return 'Para leer el muelle párese frente a su puerta (a menos de 9 m) y pulse F';
    const c = 'ML' + String(m.n).padStart(2, '0'); st.caminata.rayo(new THREE.Vector3(m.mundo[0], (st.muelles.piso || 0) + 2.6, m.mundo[1])); st.lab.enviar(c); return 'Muelle ' + c; }
  function seleccionarUbic(u) {
    if (st.lab && st.lab.activo) { const e = st.etq && st.etq.get(u), cam = st.caminata && st.caminata.activo ? st.caminata : null, L = st.lab.estado, p = L.pant === 'tx' && !L.fin ? st.lab.paso() : null;   // laboratorio: lo que se apunta entra al campo activo de la terminal
      if (!cam || !e || !p || !/^(ubic|lpn|art)$/.test(p.tipo)) st.lab.escanear(u);
      else {   // caminando: hay que estar cerca, y con el equipo que alcanza. El rayo va a la etiqueta que pide el campo, en la cara más cercana
        const G = st.grupos.get(e[0]), art = p.tipo !== 'ubic' && e.length > 5, [px, pz] = cam.posicion(), eq = cam.equipo(), mas = (ps) => ps.sort((a, b) => ((a.x - px) ** 2 + (a.z - pz) ** 2) - ((b.x - px) ** 2 + (b.z - pz) ** 2))[0];
        let P = mas([-1, 1].map((d, i) => G.grupo.localToWorld(new THREE.Vector3(art ? e[5] : e[1], art ? e[6] : e[2], (art ? e[7 + i] : e[3 + i]) + d * 0.004))));
        const h = P.y - eq.y, palet = L.tx.lleva != null && (p.tipo === 'lpn' || (p.tipo === 'ubic' && !!L.D.lpn));
        const no = Math.hypot(P.x - px, P.z - pz) > 6 ? 'Acérquese: el escáner lee hasta 6 m'
          : palet && !eq.palet ? 'Para mover la estiba necesita un equipo: vaya a la zona de equipos y súbase con E'
          : palet && h > 1.9 && eq.sube < h ? 'Esa estiba está en altura: necesita el montacargas'
          : !palet && p.tipo !== 'ubic' && h > eq.alcance && !(eq.palet && eq.sube >= h) ? (eq.plataforma ? 'Suba la plataforma (Espacio) hasta la altura de la carga' : 'Esa carga está en altura: necesita el stock picker (o el montacargas para leer el palé)') : null;
        if (no) st.aviso = no;
        else { if (p.tipo === 'ubic' && h > eq.alcance) { const l = st.locs[st.locPorUbic.get(u)], c = l && cajaModulo(st.modelo, l.mk);   // ubicación alta: se lee en la etiqueta resumen del paral
            if (c) P = mas([c.z0 - 0.014, c.z1 + 0.014].map(z => G.grupo.localToWorld(new THREE.Vector3(c.x0 + RES.x, RES.y0 + (l.p.nivel - 0.5) * RES.h, z)))); }
          const leer = () => { if (st.lab.escanear(u)) cam.rayo(P); };
          if (palet && eq.sube) cam.maniobra(Math.max(0, h - 0.12), leer); else leer(); } } }
    const cod = E.ubic.cod[u], p = parseUbic(cod), ag = agregado([u]), enM = !!E.ubic.m[u];
    st.seleccion = p ? { tipo: 'ubi', cod, u } : null;
    let h = VOLVER + `<h2>Ubicación ${esc(p ? fmtCod(cod) : cod)}</h2>`;
    if (p) h += '<div class="tarjeta-ubic">' + lineasTarjeta(u, null).slice(1).map(t => { if (!Array.isArray(t)) { const k = t.indexOf(':'); return k < 0 ? `<div><b>${esc(t)}</b></div>` : `<div><span>${esc(t.slice(0, k))}</span><b>${esc(t.slice(k + 2))}</b></div>`; }
      const k = t[0].indexOf(':'), claro = t[1] === '#ffffff'; return `<div><span>${k < 0 ? '' : esc(t[0].slice(0, k))}</span><b style="${claro ? 'color:' + t[2] : `background:${t[1]};color:${t[2] || '#fff'};padding:1px 9px;border-radius:10px`}">${esc(k < 0 ? t[0] : t[0].slice(k + 2))}</b></div>`; }).join('') + '</div>';
    if (p) {
      const b = cajaUbic(st.modelo, cod), org = st.modelo.origenes[p.area], w = b ? aMundo(org, [b.x0, b.y0, b.z0]) : null;
      h += p.modula ? `<div class="nota-mini">Modula ${p.modula} · bandeja ${p.bandeja} (columna de ${p.columna}) · compartimento ${p.pos} — leídos del código: MOD0 + Modula + bandeja (2 dígitos) + compartimento</div><div class="pares">${par('Modula', p.modula)}${par('Bandeja', p.bandeja)}${par('Compartimento', p.pos)}</div><div class="pares">`
        : `<div class="nota-mini">[${cod.slice(0, 2)}][${p.rackTxt}][${p.modTxt}][${p.nivelTxt}][${p.posTxt}]</div><div class="pares">`;
      h += `${par('Área', p.area)}${par('Rack', p.rackTxt)}${par('Módulo', p.modTxt)}${par('Nivel', p.nivelTxt)}${par('Posición', p.posTxt)}
        ${b && b.fila ? par('Fila (de abajo) · columna', `${b.fila} · ${b.columna}`) : ''}${par('Inicio local X · Y · Z (m)', b ? `${N(b.x0, U.nf1)} · ${N(b.y0, U.nf1)} · ${N(b.z0, U.nf1)}` : '—')}${par('Mundo (esquemático)', w ? w.map(v => N(v, U.nf1)).join(' · ') : '—')}</div>`;
    } else h += `<div class="nota alerta">Código fuera del formato ÁREA-RACK-MÓDULO-NIVEL-POSICIÓN: es una excepción y no tiene coordenadas en el mapa.</div>`;
    h += `<div class="pares">${par('Área WMS', esc(E.meta.areas[E.ubic.ar[u]]))}${par('En el maestro', enM ? 'Sí' : '<b>No definida en el maestro</b>')}${par('Estado en maestro', enM ? esc(E.meta.estados_maestro[E.ubic.em[u]]) : '—')}${par('Alto × largo × ancho (maestro)', enM && E.ubic.h[u] ? `${E.ubic.h[u]} × ${E.ubic.l[u]} × ${E.ubic.w[u]} cm` : '—')}${par('Acceso', enM ? esc(E.meta.accesos[E.ubic.ac[u]]) : '—')}${par('Capacidad máxima', capMax(u))}${E.ubic.ut && E.ubic.ut[u] != null ? par('Utilizable (activa en el WMS)', E.ubic.ut[u] ? 'Sí' : `<b style="color:#c92a2a">No: inactiva${ag.u > 0 ? ', pero tiene stock' : ''}</b>`) : ''}${E.ubic.as && E.ubic.as.some(x => x) ? par('Asignada a un artículo (WMS)', E.ubic.as[u] ? 'Sí' : 'No') : ''}
      ${par('Existencia', N(ag.u) + ' u')}${par('Artículos', N(E.agUbic.nSku[u]))}${par('Partida más antigua', ag.edad >= 0 ? N(ag.edad) + ' d' : '—')}${par('Último recuento', E.ubic.fc[u] ? fechaCorta(E.ubic.fc[u]) + (+E.ubic.fc[u].slice(0, 4) >= anioConteo() ? ' · este año' : ' · <b style="color:#c92a2a">no contada este año</b>') : (E.ubic.m[u] ? '<b style="color:#c92a2a">sin fecha</b>' : 'no está en el maestro'))}${(() => { const c = st.cal.res.get(u); return par('Calificación', c ? `<b style="color:${C.medalla[c.clase]}">● ${MEDALLAS[c.clase]}</b> · ${esc(c.motivo)} · ${N(c.d)} m ${st.cal.origen === 'destello' ? 'al destello' : 'a los muelles'} (${['', 'tercio más lejano', 'tercio medio', 'tercio más cercano'][c.cerca]} del área ${c.area})` : 'Sin calificar (no es picking ni reserva)'); })()}${par('Zona (slotting)', esc(E.slot.ub[u].zona) + (E.slot.ub[u].dorada ? ' · <b>zona dorada</b>' : ''))}${par('Tipo de estiba', esc(E.slot.ub[u].estiba))}${par('Altura base estimada', E.slot.ub[u].base == null ? '—' : N(E.slot.ub[u].base, U.nf1) + ' m')}${(() => { const bb = p ? cajaUbic(st.modelo, cod) : null; return bb && bb.fueraPropuesta ? par('Remodulación', '<b style="color:#c92a2a">Fuera de la estructura propuesta</b>') : ''; })()}${par('Llenado por volumen', E.slot.ub[u].llenado == null ? '—' : N(E.slot.ub[u].llenado, U.nf1) + '%')}${par('Uni / multiproducto', E.agUbic.nSku[u] > 1 ? 'Multiproducto (' + E.agUbic.nSku[u] + ' ref.)' : E.agUbic.nSku[u] ? 'Uniproducto' : '—')}${par('Ocupación (WMS)', esc(ag.eu || (enM ? 'Sin stock' : '—')))}${par('Vencimiento', ag.venc === 99999 ? 'Sin fecha de caducidad' : ag.venc < 0 ? 'Vencido hace ' + N(-ag.venc) + ' d' : 'Vence en ' + N(ag.venc) + ' d')}${par('Último movimiento', ag.mov === 99999 ? '—' : 'hace ' + N(ag.mov) + ' d')}</div>
      <div class="nota-mini">El estado del maestro es de su fecha de exportación; la existencia es del WMS al ${fechaCorta(E.meta.wms.corte)}.</div>`;
    h += bloqueCob(u) + filasStock([u]);
    if (p) h += `<div class="fila botones"><button id="pnMod">Ver módulo ${p.rackTxt}-${p.modTxt}</button></div>`;
    $('#mPanel').innerHTML = h; enlazarPanel();
    if (p) $('#pnMod').onclick = () => seleccionarModulo(claveModulo(p.area, p.rack, p.mod));
    marcarSeleccion(); render();
  }

  function seleccionarModulo(clave) {
    const mi = st.modIdx.get(clave); if (mi == null) return; const md = st.mods[mi], m = md.m, a = st.modelo.areas.get(m.area), b = cajaModulo(st.modelo, clave);
    st.seleccion = { tipo: 'mod', clave };
    const us = md.locs.map(i => st.locs[i].u), ag = agregado(us), con = us.filter(u => E.agUbic.u[u] > 0).length, ov = st.layout.modulos[clave] || {};
    $('#mPanel').innerHTML = VOLVER + `<h2>Módulo ${clave}</h2><div class="pares">${par('Área', m.area)}${par('Rack', String(m.rack).padStart(2, '0'))}${par('Módulo', String(m.mod).padStart(2, '0'))}${par('Niveles definidos', [...m.niveles.keys()].sort((x, y) => x - y).map(n => String(n).padStart(2, '0')).join(', '))}
      ${par('Posiciones por nivel', `${m.npos}${m.npos !== m.nposInferido ? ' (corregido; inferido ' + m.nposInferido + ')' : ' (máx. definido en maestro ∪ inventario)'}`)}${par('Tipo', m.tipo === 'estanteria' ? 'Estantería' : m.tipo === 'pila' ? 'Pila / piso' : 'Ubicaciones pequeñas')}
      ${par('Frente usado', N(m.w, U.nf1) + ' m ' + (m.provisional ? '<span class="etq prov">provisional</span>' : m.corregido ? '<span class="etq">corregido</span>' : '<span class="etq M">regla confirmada</span>'))}${par('Frente según maestro', m.wMaestro ? N(m.wMaestro, U.nf1) + ' m' : '—')}${par('Casilla del eje común', N(b.ranura, U.nf1) + ' m (ancho mayor entre racks)')}
      ${par('Inicio local X · Z (m)', `${N(b.x0, U.nf1)} · ${N(b.z0, U.nf1)}`)}${par('Ubicaciones definidas', N(us.length))}${par('Con stock · vacías', `${N(con)} · ${N(us.length - con)}`)}${par('Existencia', N(ag.u) + ' u')}${par('Partida más antigua', ag.edad >= 0 ? N(ag.edad) + ' d' : '—')}${par('Ocupación', N(us.length ? 100 * con / us.length : 0, U.nf1) + '% de posiciones')}${par('Vencimiento más próximo', ag.venc === 99999 ? 'Sin fecha de caducidad' : ag.venc < 0 ? 'Vencido hace ' + N(-ag.venc) + ' d' : N(ag.venc) + ' d')}${par('Último movimiento', ag.mov === 99999 ? '—' : 'hace ' + N(ag.mov) + ' d')}</div>
      <h3>Corregir este módulo</h3><div class="rejilla-form" style="grid-template-columns:1fr 1fr">
        <label>Frente (m)<input type="number" step="0.05" id="omW" value="${ov.w || ''}" placeholder="${m.w}"></label><label>Posiciones por nivel<input type="number" step="1" id="omN" value="${ov.npos || ''}" placeholder="${m.nposInferido}"></label>
        <label>Alto de nivel (m)<input type="number" step="0.05" id="omH" value="${ov.altoNivel || ''}" placeholder="${N(a.racks.get(m.rack).altoNivel, U.nf1)}"></label>
        <label>Tipo<select id="omT"><option value="">Inferido</option><option value="estanteria">Estantería</option><option value="pequenas">Ubicaciones pequeñas</option><option value="pila">Pila / piso</option></select></label></div>
      <div class="fila botones"><button id="omGuardar">Guardar corrección</button><button id="omQuitar">Quitar corrección</button><button id="omVer">Ver sus ubicaciones</button></div>
      <h3>Existencias del módulo</h3>${filasStock(us)}`;
    $('#omT').value = ov.tipo || ''; enlazarPanel();
    $('#omGuardar').onclick = async () => { const o = {}; const w = +$('#omW').value, n = +$('#omN').value, hh = +$('#omH').value, t = $('#omT').value; if (w > 0) o.w = w; if (n > 0) o.npos = n; if (hh > 0) o.altoNivel = hh; if (t) o.tipo = t;
      if (Object.keys(o).length) st.layout.modulos[clave] = o; else delete st.layout.modulos[clave]; await guardarLayout(); reconstruir(); seleccionarModulo(clave); };
    $('#omQuitar').onclick = async () => { delete st.layout.modulos[clave]; await guardarLayout(); reconstruir(); seleccionarModulo(clave); };
    $('#omVer').onclick = () => { fijarFiltros({ area: m.area, rack: String(m.rack), nivel: '' }); st.vista = 'ubi'; $('#mVista').value = 'ubi'; pintar(); encuadrar(cajaMundo([{ area: m.area, b }])); };
    marcarSeleccion(); render();
  }


  // ---------------------------------------------------------------- lista de trabajo (qué hacer con lo que muestra el indicador)
  function articuloPrincipal(u) { let m = -1, q = -1; for (const d of E.detPorUbic[u]) if (E.det.q[d] > q) { q = E.det.q[d]; m = d; } return m < 0 ? null : E.items[E.det.i[m]]; }
  function listaTrabajo() {
    const ag = E.agUbic, P = E.P, filas = [], add = (u, orden, tipo, met) => filas.push({ u, orden, tipo, met });
    let titulo = '', decision = '';
    const noDisp = (u) => ag.cat[2][u] + ag.cat[3][u] + ag.cat[4][u] + ag.cat[5][u] + ag.cat[6][u];
    for (const i of (st.visIdx || [])) {
      const l = st.locs[i], u = l.u, q = ag.u[u];
      switch (st.color) {
        case 'antig': if (ag.ant[u] > 0) add(u, ag.ant[u], 'Stock antiguo', `${N(ag.ant[u])} u con ≥ ${P.umbralAntig} d · partida más antigua ${N(ag.edad[u])} d`); break;
        case 'estado': if (noDisp(u) > 0) { let k = 2; for (let j = 3; j < 7; j++) if (ag.cat[j][u] > ag.cat[k][u]) k = j; add(u, noDisp(u), E.meta.categorias[k].nombre, `${N(noDisp(u))} u no disponibles`); } break;
        case 'sinventa': if (ag.sinVta[u] > 0) add(u, ag.sinVta[u], ag.sinVta[u] >= ag.uM[u] ? 'Todo sin venta' : 'Parte sin venta', `${N(ag.sinVta[u])} u sin venta en ${P.ventanaSinVenta} d`); break;
        case 'rot': if (q > 0 && l.p.nivel <= 2 && ag.uM[u] > 0 && (ag.rot[3][u] + ag.rot[4][u]) >= 0.5 * ag.uM[u]) add(u, ag.rot[3][u] + ag.rot[4][u], ag.rot[4][u] >= ag.rot[3][u] ? 'Sin venta 90 d en nivel bajo' : 'Muy baja rotación en nivel bajo', `Nivel ${l.p.nivelTxt} · ${N(ag.rot[3][u] + ag.rot[4][u])} u de rotación muy baja o nula`); break;
        case 'venc': if (ag.venc[u] <= 90) add(u, 100000 - ag.venc[u], ag.venc[u] < 0 ? 'Vencido' : ag.venc[u] <= 30 ? 'Vence en ≤ 30 d' : 'Vence en 31–90 d', ag.venc[u] < 0 ? `Vencido hace ${N(-ag.venc[u])} d · ${N(ag.qCad[u])} u` : `Vence en ${N(ag.venc[u])} d · ${N(ag.qCad[u])} u`); else if (ag.venc[u] === 99999 && ag.vd[u] > 0) add(u, 1, 'Caducidad a validar', `${N(ag.vd[u])} u con caducidad igual a la recepción`); break;
        case 'ocup': { const eu = estadoUbic(u); if (eu === 'Error de inventario' || eu === 'Bloqueado') add(u, 1e9 + q, eu, `${N(q)} u en ubicación con ${eu.toLowerCase()}`); else if (!q) add(u, 0, 'Sin stock · validar disponibilidad', E.ubic.h[u] ? `${E.ubic.w[u]} × ${E.ubic.l[u]} × ${E.ubic.h[u]} cm` : 'Sin dimensiones en el maestro'); break; }
        case 'mov': if (q > 0 && ag.mov[u] !== 99999 && ag.mov[u] > 180) add(u, q, 'Inmovilizado > 180 d', `${N(ag.mov[u])} d sin movimiento · ${N(q)} u`); break;
        case 'mezcla': if (ag.nSku[u] >= 4) add(u, ag.nSku[u], ag.nSku[u] >= 10 ? '10 o más referencias' : '4–9 referencias', `${N(ag.nSku[u])} artículos distintos · ${N(q)} u`); break;
        case 'clase': if (ag.uP[u] > 0) add(u, ag.uP[u], 'Pendiente de clasificación', `${N(ag.uP[u])} u de artículos sin contable`); break;
        case 'conteo': { const fc = E.ubic.fc[u]; if (q > 0 && (!fc || +fc.slice(0, 4) < anioConteo())) add(u, q, fc ? `Último conteo en ${fc.slice(0, 4)}` : 'Sin fecha de recuento', `${N(q)} u · ${fc ? 'contada el ' + fechaCorta(fc) : 'nunca registrada'}`); break; }
        case 'zona': if (q > 0 && SL(u).ub[u].zona === 'Otra / sin zona') add(u, q, 'Stock fuera de zona de picking o reserva', `${N(q)} u · ${esc(E.meta.areas[E.ubic.ar[u]])}`); break;
        case 'estiba': { const r = E.slot.ub[u]; if (r.pick && r.llenado != null && r.llenado < P.llenadoMin && /Estiba/.test(r.estiba)) add(u, 100 - r.llenado, 'Contenedor sobredimensionado', `${esc(r.estiba)} llena al ${N(r.llenado, U.nf1)}% · ${N(q)} u`); else if (r.llenado > 120) add(u, 1, 'Volumen a validar', `El volumen ERP de lo guardado supera ${N(r.llenado)}% de la ubicación`); break; }
        case 'medalla': { const c = st.cal.res.get(u); if (!c || !q || !E.slot) break; const a = SL(u).ubAbc, CS = a[2][u] + a[3][u];
          if (c.clase === 3 && a[0][u] > q / 2) add(u, 1e6 + a[0][u], 'A en ubicación bronce', `${N(a[0][u])} u de artículos A · ${c.motivo} · ${N(c.d)} m ${st.cal.origen === 'destello' ? 'al destello' : 'a los muelles'}`);
          else if (c.clase === 1 && CS > q / 2) add(u, CS, 'Oro ocupada por C / sin venta', `${N(CS)} u de baja o ninguna venta · liberar para un A`); break; }
        case 'slotw': { const s = slotW(u); if (s !== 'stock' && s !== 'vacia' && s !== 'asig') break; const r = SL(u).ub[u];
          if (s === 'asig') { add(u, 5e5 + q, 'Asignada sin reabastecimiento', `Asignada en el maestro, sin máximo ni mínimo en el reabastecimiento${q ? ` · ${N(q)} u` : ' · vacía'}`); break; }
          add(u, s === 'stock' ? 1e6 + q : 0, s === 'stock' ? 'Sin asignar, con existencia' : 'Sin asignar, vacía', s === 'stock' ? `${N(q)} u de ${[...r.skus].slice(0, 3).map(i => esc(E.items[i].sku)).join(', ')}${r.skus.size > 3 ? ` y ${r.skus.size - 3} más` : ''} · el WMS no la resurte` : 'Libre para amarrar un artículo sin slotting'); break; }
        case 'reab': { const k = reabK(u); if (k !== '0r' && k !== '0n' && k !== '1r' && k !== '1n') break; const dp = datosPlaca(u), a = dp.a;
          const sinRes = k.endsWith('n'), urg = k.startsWith('0');
          add(u, (sinRes ? 2e6 : 1e6) + (urg ? 5e5 : 0) - dp.hoy * 1000, sinRes ? (urg ? 'Quiebre: sin reserva' : 'Bajo y sin reserva') : (urg ? 'Resurtir hoy' : 'Programar resurtido'),
            `Le dura ${dD(dp.hoy)} · tiene ${N(q)} u · se venden ${a ? N(a.media, U.nf1) : '—'} al día · ${a && a.resU != null ? 'bajar de ' + fmtCod(E.ubic.cod[a.resU]) + ' (' + N(a.resQ) + ' u, reserva para ' + dD(dp.res) + ')' : 'no hay stock en reserva: pedir compra o traslado'}`); break; }
        case 'cob': { const r = SL(u).ub[u]; if (r.cob == null || r.cob >= P.diasCaraMin) break; const a = SL(u).art[r.cobI];
          add(u, -r.cob, r.cob < 1 ? 'No aguanta ni 1 día' : `Aguanta menos de ${P.diasCaraMin} días`, `${esc(E.items[r.cobI].sku)} · llena aguanta ${dD(r.cob)} (caben ${N(a.capPick)} u${a.caras.length > 1 ? ' en ' + a.caras.length + ' caras' : ''}, se venden ${N(a.media, U.nf1)} al día) · hoy ${dD(a.diasCara)} · ${N(a.resurt, U.nf1)} resurtidos/día · ${a.resU == null ? 'sin stock en reserva' : 'reserva ' + fmtCod(E.ubic.cod[a.resU]) + ' con ' + N(a.resQ) + ' u'}`); break; }
        case 'abc': { const r = SL(u).ub[u]; if (!q || !r.pick) break; const a = SL(u).ubAbc, A = a[0][u] + a[1][u], CS = a[2][u] + a[3][u];
          if (r.dorada && CS > q / 2) add(u, CS, 'Zona dorada con C / sin venta', `${N(CS)} u de baja o ninguna venta · liberar para un A`);
          else if (!r.dorada && a[0][u] > q / 2) add(u, 1e6 + a[0][u], 'A fuera de zona dorada', `${N(a[0][u])} u de artículos A a ${N(r.base, U.nf1)} m de altura`); break; }
        default: if (q > 0 && !E.ubic.m[u]) add(u, q, 'No definida en el maestro', `${N(q)} u`);
      }
    }
    filas.sort((a, b) => b.orden - a.orden);
    const D = {
      antig: ['Stock antiguo por ubicación', `Despachar primero estas partidas (FIFO) y revisar si el artículo aún se vende. Si además no tiene venta, pasa a la cola de acciones como candidato a salida.`],
      estado: ['Existencias no disponibles', 'Gestionar la liberación o disposición de lo restringido, en carga o por caducar: ocupa posición y no se puede vender.'],
      sinventa: ['Posiciones ocupadas por stock sin venta', 'Validar demanda o uso interno. Las que están 100% sin venta son candidatas a reubicar fuera de la zona de picking o a plan de salida.'],
      rot: ['Niveles bajos ocupados por baja rotación', 'Los niveles 01–02 son los de mejor acceso. Reubicar hacia arriba lo que no rota y dejar esas posiciones a los artículos de alta rotación.'],
      venc: ['Vencimientos por atender', 'Retirar o bloquear lo vencido y dar salida prioritaria a lo que vence en 90 días. Lo marcado “a validar” requiere corregir la fecha en el WMS.'],
      ocup: ['Ocupación: errores y espacio libre', 'Primero corregir las ubicaciones con error de inventario o bloqueadas (conteo). Las vacías son el espacio disponible para recibir o reubicar.'],
      mov: ['Stock inmovilizado', 'Más de 180 días sin ningún movimiento: confirmar con conteo que existe y decidir reubicación a zona lenta o salida.'],
      mezcla: ['Ubicaciones con mezcla alta', 'Varias referencias en una misma posición elevan el riesgo de error de picking y de conteo: separar o consolidar.'],
      clase: ['Stock sin clasificar', 'Estos artículos no tienen fuente de ventas: cargue sus salidas para evaluar su demanda.'],
      conteo: ['Ubicaciones con stock sin contar este año', `Programar su conteo cíclico, empezando por las de más unidades. Datos de conteo del maestro hasta el ${fechaCorta((E.meta.calidad.conteo || {}).ultima_fecha)}: confirme en el WMS las que se hayan contado después.`],
      zona: ['Stock fuera de zonas de picking o reserva', 'Ubicaciones con stock cuya zona de recogida no es picking ni reserva (stage, tránsito, ajustes): regularizar o ubicar.'],
      estiba: ['Ajuste del contenedor al volumen', `Estibas de picking llenas por debajo del ${E.P.llenadoMin}% del volumen: pasar el artículo a un contenedor menor (media estiba, cuarto, canasta) y liberar la posición. “Volumen a validar”: revisar el volumen del ERP o la ubicación.`],
      slotw: ['Picking sin slotting en el WMS', 'Primero las que tienen existencia sin asignar: amarrar ese artículo a la posición en el WMS (con su máximo y mínimo) o sacarlo si no le corresponde. Las asignadas sin reabastecimiento solo necesitan su regla de máximo y mínimo. Las vacías son las posiciones libres para amarrar los artículos con venta que hoy no tienen slotting.'],
      reab: ['Reabasto: posiciones por resurtir', `Primero las que se agotan sin respaldo en reserva (pedir compra o traslado); luego las de menos de ${E.P.diasCaraMin} días con reserva (bajar hoy de la ubicación indicada) y las de ${E.P.diasCaraMin} a ${DIAS_REAB[1]} días (programar).`],
      cob: ['Posiciones de picking que no aguantan el mínimo', `Ni llenas aguantan ${E.P.diasCaraMin} días de venta: obligan a resurtir a diario. Pasar el artículo a una ubicación más grande o abrirle otra cara; mientras tanto, bajar de la reserva indicada. Las tareas con origen y destino están en la pestaña Slotting.`],
      medalla: ['Oro, plata y bronce frente al ABC', 'Las ubicaciones oro (cómodas y cerca de la salida) deben tener los artículos A. Primero traer a oro los A que están en bronce; luego liberar las oro que ocupan artículos C o sin venta.'],
      abc: ['Zona dorada según ABC', `Los A (alta frecuencia) deben estar a la altura de la mano (SST: entre la rodilla ${E.P.rodilla} m y el hombro ${E.P.hombro} m); los C y sin venta no deberían ocuparla. Primero subir los A que están altos, luego liberar las doradas ocupadas por C / sin venta.`],
      def: ['Stock en ubicaciones no definidas', 'Tienen existencia pero no están en el maestro de ubicaciones: crearlas o actualizar el maestro.'],
    }[st.color];
    return { titulo: D[0], decision: D[1], filas };
  }
  function mostrarLista() {
    st.seleccion = null; marcarSeleccion();
    const L = listaTrabajo(), F = st.filtros, ag = E.agUbic;
    const alcance = [F.area ? (F.area.includes(',') ? 'áreas ' : 'área ') + F.area.split(',').join(', ') : 'todas las áreas', F.zona ? 'zona ' + F.zona.split(',').join(', ') : null, F.rack !== '' ? 'rack ' + String(F.rack).padStart(2, '0') : null, F.nivel !== '' ? 'nivel ' + String(F.nivel).padStart(2, '0') : null].filter(Boolean).join(' · ');
    const porTipo = new Map(); let uTot = 0;
    for (const f of L.filas) { const t = porTipo.get(f.tipo) || { n: 0, u: 0 }; t.n++; t.u += ag.u[f.u]; porTipo.set(f.tipo, t); uTot += ag.u[f.u]; }
    const filaH = (f) => { const it = articuloPrincipal(f.u), cod = E.ubic.cod[f.u];
      return `<tr class="clic" data-cod="${cod}"><td><b>${fmtCod(cod)}</b><br><span class="nota-mini">${esc(f.tipo)}</span></td><td>${it ? esc(it.sku) + '<br><span class="nota-mini">' + esc((it.desc || '').slice(0, 34)) + '</span>' : '<span class="sf">vacía</span>'}</td><td>${esc(f.met)}</td></tr>`; };
    $('#mPanel').innerHTML = `<h2>Lista de trabajo · ${esc(NOM_IND[st.color])}</h2>
      <div class="nota-mini">${esc(L.titulo)} · alcance: ${esc(alcance)} · inventario al ${fechaCorta(E.meta.wms.corte)}</div>
      <div class="decision"><b>Qué hacer:</b> ${esc(L.decision)}</div>
      <div class="pares">${[...porTipo].map(([t, v]) => par(esc(t), `${N(v.n)} ubic.${v.u ? ' · ' + N(v.u) + ' u' : ''}`)).join('') || par('Resultado', 'Nada que atender con este indicador en el filtro actual')}</div>
      ${L.filas.length ? `<div class="envoltura-tabla" style="max-height:48vh"><table class="tabla compacta"><thead><tr><th>Ubicación</th><th>Artículo principal</th><th>Motivo</th></tr></thead><tbody>${L.filas.slice(0, 80).map(filaH).join('')}</tbody></table></div>
      <div class="pie-tabla"><span>${N(Math.min(80, L.filas.length))} de ${N(L.filas.length)} · clic para ir a la ubicación</span><button id="ltExp">Exportar las ${N(L.filas.length)} a CSV</button></div>` : ''}
      <div class="nota-mini">La lista cambia con el indicador y los filtros. También puede hacer clic en cualquier módulo o ubicación del mapa.</div>`;
    $('#mPanel').querySelectorAll('tr[data-cod]').forEach(tr => tr.onclick = () => irAUbic(tr.dataset.cod));
    const b = $('#ltExp'); if (b) b.onclick = () => exportarLista(L);
    st.lista = { indicador: st.color, filas: L.filas.length, tipos: Object.fromEntries([...porTipo].map(([t, v]) => [t, v.n])) };
  }
  function exportarLista(L) {
    const q = (v) => { const s = String(v ?? ''); return /[";\n]/.test(s) && !s.startsWith('="') ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const lin = ['Ubicación;Área;Rack;Módulo;Nivel;Posición;Área WMS;Motivo;Detalle;Unidades en la ubicación;Artículos;Artículo principal;Descripción;Acción sugerida del artículo'];
    for (const f of L.filas) { const cod = E.ubic.cod[f.u], it = articuloPrincipal(f.u);
      lin.push([`="${cod}"`, ...[0, 2, 4, 6, 8].map(k => `="${cod.slice(k, k + 2)}"`), E.meta.areas[E.ubic.ar[f.u]], f.tipo, f.met, E.agUbic.u[f.u], E.agUbic.nSku[f.u], it ? `="${it.sku}"` : '', it ? it.desc : '', it ? it.accion : ''].map(q).join(';')); }
    lin.push('', `Indicador: ${NOM_IND[st.color]}. ${L.decision} Corte WMS ${E.meta.wms.corte}; ventas ${E.meta.ventas.corte}; ERP ${E.meta.erp ? E.meta.erp.corte : 'n/d'}.`);
    const bl = new Blob(['﻿' + lin.join('\r\n')], { type: 'text/csv;charset=utf-8' }), a = document.createElement('a');
    a.href = URL.createObjectURL(bl); a.download = `lista_trabajo_${st.color}_${E.meta.wms.corte}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    st.ultimaExportacion = { filas: L.filas.length, archivo: a.download };
  }

  // ---------------------------------------------------------------- rótulos de nomenclatura y tamaño (solo cerca de la cámara)
  const texCache = new Map();
  function rotulo(lineas, alto) {
    const clave = lineas.join('|'); let tx = texCache.get(clave);
    if (!tx) {
      const cv = document.createElement('canvas'), ctx = cv.getContext('2d'), px = 44, tarjeta = lineas.some(Array.isArray), fuente = (i) => `${i === 0 || Array.isArray(lineas[i]) ? 700 : 500} ${i === 0 ? px : px * (tarjeta ? 0.8 : 0.72)}px Segoe UI, sans-serif`;
      const txt = (t) => Array.isArray(t) ? t[0] : t;
      let w = 0; lineas.forEach((t, i) => { ctx.font = fuente(i); w = Math.max(w, ctx.measureText(txt(t)).width); });
      cv.width = Math.ceil(w) + 28; cv.height = Math.round(px * 1.35 + (lineas.length - 1) * px * 0.95);
      ctx.fillStyle = tarjeta ? 'rgba(255,255,255,0.97)' : 'rgba(255,255,255,0.90)'; ctx.fillRect(0, 0, cv.width, cv.height); ctx.strokeStyle = '#12404f'; ctx.lineWidth = 3; ctx.strokeRect(1.5, 1.5, cv.width - 3, cv.height - 3);
      ctx.textBaseline = 'middle'; ctx.fillStyle = '#12404f';
      lineas.forEach((t, i) => { ctx.font = fuente(i); const y = px * 0.7 + i * px * 0.95;
        if (Array.isArray(t)) { ctx.fillStyle = t[1]; ctx.fillRect(4, y - px * 0.46, cv.width - 8, px * 0.92); ctx.fillStyle = t[2] || '#ffffff'; } else ctx.fillStyle = i === 0 ? '#12404f' : '#44565f';
        ctx.fillText(txt(t), 14, y + 1); });
      tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.userData = { rel: cv.width / cv.height };
      if (texCache.size > 900) { for (const t of texCache.values()) t.dispose(); texCache.clear(); }
      texCache.set(clave, tx);
    }
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, depthTest: true, transparent: true }));
    sp.scale.set(alto * tx.userData.rel, alto, 1); sp.renderOrder = 7; return sp;
  }
  const MED_T = { 1: ['ORO', '#f2c230', '#4d3900'], 2: ['PLATA', '#d9e1e6', '#2f3d44'], 3: ['BRONCE', '#cd7f32', '#ffffff'] };
  /** Renglones de la tarjeta de una ubicación (también los usa la ficha del panel). */
  function lineasTarjeta(u, dim) {
    const q = E.agUbic.u[u], cod = fmtCod(E.ubic.cod[u]), cl = (st.cal.res.get(u) || {}).clase, dp = datosPlaca(u), L = [cod];
    if (cl) L.push([`Medalla: ${MED_T[cl][0]}`, MED_T[cl][1], MED_T[cl][2]]);
    L.push(q ? `Tiene: ${N(q)} u` : 'Vacía');
    if (dp) { const P = E.P, kc = (v) => C.cob[claseCob(v, P)];
      if (dp.hoy == null) L.push(['Sin venta', GRIS_P]);
      else { L.push([`Le dura: ${dD(dp.hoy)}`, kc(dp.hoy)]);
        L.push(dp.cob != null ? [`Cobertura: ${dD(dp.cob)}`, kc(dp.cob)] : 'Cobertura: sin medidas');
        L.push([dp.res > 0 ? `Reserva: ${dD(dp.res)}` : 'Reserva: no hay', colRes(dp.res)]); } }
    return L;
  }
  // Con todo el CEDI a la vista las placas son solo de color; a las que quedan cerca de donde se mira (o del personaje) se les escriben los números.
  function placasCerca() {
    for (const G of st.grupos.values()) if (G.placasTxt) { G.grupo.remove(G.placasTxt); G.placasTxt.geometry.dispose(); G.placasTxt.material.dispose(); G.placasTxt = null; }
    const L = st.placasLejos; st.placasCercaN = 0; if (!L || !L.length || !st.chips || !camera) return;
    const camina = !!(st.caminata && st.caminata.activo), ref = camina ? camera.position : controls.target; if (!camina && camera.position.distanceTo(controls.target) > 75) return;
    const R2 = (camina ? 26 : 34) ** 2, cerca = [];
    for (const p of L) { const d = (p.w[0] - ref.x) ** 2 + (p.w[2] - ref.z) ** 2; if (d < R2) cerca.push([d, p]); }
    cerca.sort((a, b) => a[0] - b[0]); const porArea = new Map();
    for (const [, p] of cerca.slice(0, 2000)) { let Gp = porArea.get(p.area); if (!Gp) porArea.set(p.area, Gp = { p: [], u: [], c: [], i: [] }); for (const dir of [-1, 1]) agregarPlaca(Gp, p.x, p.yT, dir > 0 ? p.z1 : p.z0, dir, p.esp ? -dir : dir, p.r, p.filas); st.placasCercaN++; }
    for (const [area, Gp] of porArea) { const G = st.grupos.get(area); if (!G) continue; const bg = new THREE.BufferGeometry();
      bg.setAttribute('position', new THREE.Float32BufferAttribute(Gp.p, 3)); bg.setAttribute('uv', new THREE.Float32BufferAttribute(Gp.u, 2)); bg.setAttribute('color', new THREE.Float32BufferAttribute(Gp.c, 3)); bg.setIndex(Gp.i);
      const mp = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ map: GLIFOS.textura(), vertexColors: true, alphaTest: 0.45, side: THREE.DoubleSide })); mp.userData.noLiberarMapa = true; G.placasTxt = mp; G.grupo.add(mp); }
  }
  function actualizarRotulos() {
    placasCerca();
    if (!st.grupoRotulos) return;
    for (const c of [...st.grupoRotulos.children]) { st.grupoRotulos.remove(c); c.material.dispose(); }
    st.rotulosVisibles = 0;
    if (!st.rotulos || !st.modelo) { render(); return; }
    const t = controls.target, d = camera.position.distanceTo(t), cand = [];
    // Anti-solapamiento: cada rótulo se proyecta a la pantalla y se omite si choca con uno ya puesto (los más cercanos primero).
    const W = cont.clientWidth, H = cont.clientHeight, foco = H / (2 * Math.tan(camera.fov * Math.PI / 360)), puestos = [], v = new THREE.Vector3();
    const poner = (sp, w) => { v.set(w[0], w[1], w[2]); const dist = v.distanceTo(camera.position); v.project(camera);
      if (v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) { sp.material.dispose(); return; }
      const cx = (v.x + 1) / 2 * W, cy = (1 - v.y) / 2 * H, h = sp.scale.y * foco / dist, w2 = sp.scale.x * foco / dist / 2, h2 = h / 2 + 2;
      if (h < 9 || puestos.some(r => Math.abs(r[0] - cx) < r[2] + w2 && Math.abs(r[1] - cy) < r[3] + h2)) { sp.material.dispose(); return; }
      puestos.push([cx, cy, w2, h2]); sp.position.set(w[0], w[1], w[2]); st.grupoRotulos.add(sp); };
    // carteles de área primero (las áreas grandes ganan): si chocan en pantalla, se oculta el del área más pequeña
    scene.updateMatrixWorld();
    for (const G of [...st.grupos.values()].sort((p, q) => (q.area.bbox.x1 - q.area.bbox.x0) * (q.area.bbox.z1 - q.area.bbox.z0) - (p.area.bbox.x1 - p.area.bbox.x0) * (p.area.bbox.z1 - p.area.bbox.z0))) {
      const c = G.cartel; if (!c || !G.fijo.visible) continue; c.getWorldPosition(v); const dist = v.distanceTo(camera.position); v.project(camera);
      const ws = new THREE.Vector3(); c.getWorldScale(ws); const cx = (v.x + 1) / 2 * W, cy = (1 - v.y) / 2 * H, w2 = Math.abs(ws.x) * foco / dist / 2, h2 = Math.abs(ws.y) * foco / dist / 2 + 2;
      c.visible = !puestos.some(r => Math.abs(r[0] - cx) < r[2] + w2 && Math.abs(r[1] - cy) < r[3] + h2); if (c.visible) puestos.push([cx, cy, w2, h2]);
    }
    if (false) {   /* rótulo por ubicación retirado: el código y los datos van escritos sobre la carga */
      const r2 = Math.max(4, d * 0.8) ** 2;
      for (const i of (st.dibUbi || [])) { const l = st.locs[i], b = cajaUbic(st.modelo, l.p.cod); if (!b) continue;
        const dir = l.p.rack % 2 === 0 ? 1 : -1, w = aMundo(st.modelo.origenes[l.p.area], [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, dir > 0 ? b.z1 + 0.09 : b.z0 - 0.09]);
        const dd = (w[0] - t.x) ** 2 + (w[1] - t.y) ** 2 + (w[2] - t.z) ** 2; if (dd < r2) cand.push([dd, w, l, b]); }
      cand.sort((a, b) => a[0] - b[0]);
      for (const [, w, l, b] of cand.slice(0, 140)) { const u = l.u, q = E.agUbic.u[u];
        const dim = E.ubic.h[u] ? `${E.ubic.w[u]}×${E.ubic.l[u]}×${E.ubic.h[u]} cm` : 'sin medidas';
        const lin = lineasTarjeta(u, dim), base = Math.min(0.15, Math.max(0.035, (b.x1 - b.x0) * 0.115));
        poner(rotulo(lin, base * Math.max(1, lin.length / 2.2)), w); }
    } else if (d < 90) {
      const r2 = Math.max(12, d * 0.7) ** 2;
      for (const mi of (st.dibMod || (st.dibUbi ? [...new Set(st.dibUbi.map(i => st.locs[i].mi))] : []))) { const m = st.mods[mi].m, b = cajaModulo(st.modelo, m.clave);
        const w = aMundo(st.modelo.origenes[m.area], [(b.x0 + b.x1) / 2, b.y1 + 0.5, (b.z0 + b.z1) / 2]);
        const dd = (w[0] - t.x) ** 2 + (w[2] - t.z) ** 2; if (dd < r2) cand.push([dd, w, m]); }
      cand.sort((a, b) => a[0] - b[0]);
      for (const [, w, m] of cand.slice(0, 160)) poner(rotulo([`R${String(m.rack).padStart(2, '0')} · M${String(m.mod).padStart(2, '0')}`], Math.max(0.45, d / 55)), w);
    }
    st.rotulosVisibles = st.grupoRotulos.children.length; render();
  }

  const anioConteo = () => +(E.meta.hoy || new Date().toISOString()).slice(0, 4);

  // ---------------------------------------------------------------- filtros y búsqueda
  function llenarFiltros() {
    const F = st.filtros, areas = [...st.modelo.areas.keys()].sort();
    multi('#mArea', areas, F.area, (v) => { F.area = v; F.rack = ''; llenarFiltros(); pintar(); encuadreGeneral(); });
    const zonasHay = [...new Set(st.locs.map(l => E.meta.zonas[E.ubic.zo[l.u]]))].sort((x, y) => ORDEN_Z.indexOf(x) - ORDEN_Z.indexOf(y));
    multi('#mZona', zonasHay, F.zona, (v) => { F.zona = v; pintar(); });
    const racks = new Set(), niv = new Set();
    for (const a of st.modelo.areas.values()) { if (!areaOk(a.area)) continue; for (const rk of a.racks.values()) { racks.add(rk.rack); for (const m of rk.modulos) for (const n of m.niveles.keys()) niv.add(n); } }
    $('#mRack').innerHTML = '<option value="">Todos</option>' + [...racks].sort((x, y) => x - y).map(r => `<option value="${r}">${String(r).padStart(2, '0')}</option>`).join('');
    if (F.rack !== '' && !racks.has(+F.rack)) F.rack = ''; $('#mRack').value = F.rack;
    $('#mNivel').innerHTML = '<option value="">Todos</option>' + [...niv].sort((x, y) => x - y).map(r => `<option value="${r}">${String(r).padStart(2, '0')}</option>`).join('');
    if (F.nivel !== '' && !niv.has(+F.nivel)) F.nivel = ''; $('#mNivel').value = F.nivel;
  }
  // Lista desplegable de casillas: valor = opciones marcadas separadas por coma ('' = todas).
  function multi(sel, opciones, valor, alCambiar) {
    const d = $(sel), marcadas = new Set(valor ? valor.split(',') : []), lista = d.querySelector('.multi-lista');
    d.querySelector('summary').textContent = !marcadas.size ? 'Todas' : [...marcadas].join(', ');
    lista.innerHTML = `<div class="multi-acc"><span class="enlace" data-t="1">Todas</span></div>` + opciones.map(o => `<label class="casilla"><input type="checkbox" value="${esc(o)}" ${marcadas.has(o) ? 'checked' : ''}> ${esc(o)}</label>`).join('');
    const leer = () => { const v = [...lista.querySelectorAll('input:checked')].map(i => i.value); return v.length === opciones.length ? '' : v.join(','); };
    lista.querySelectorAll('input').forEach(i => i.onchange = () => { const v = leer(); d.querySelector('summary').textContent = v ? v.split(',').join(', ') : 'Todas'; alCambiar(v); });
    lista.querySelector('[data-t]').onclick = () => { lista.querySelectorAll('input').forEach(i => i.checked = false); d.querySelector('summary').textContent = 'Todas'; alCambiar(''); };
  }
  function fijarFiltros(f) { Object.assign(st.filtros, f); llenarFiltros(); }
  function irAUbic(cod) {
    const u = E.idxUbic.get(cod); if (u == null) return false; const p = parseUbic(cod);
    if (!p) { seleccionarUbic(u); return true; }
    const l = st.locs[st.locPorUbic.get(u)]; if (!pasa(l)) fijarFiltros({ area: '', zona: '', rack: '', nivel: '' });
    st.vista = 'ubi'; $('#mVista').value = 'ubi'; pintar(); seleccionarUbic(u);
    const b = cajaUbic(st.modelo, cod);
    if (b) {   // cámara dentro del pasillo, de frente a la cara del rack (rack 00 y pares miran a +Z; impares a −Z)
      const org = st.modelo.origenes[p.area], dir = p.rack % 2 === 0 ? 1 : -1, d = Math.max(1.5, medidasDe(st.modelo.layout, p.area).pasillo - 0.4);   // el pasillo propio del área
      const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, zc = dir > 0 ? b.z1 : b.z0;
      controls.target.set(...aMundo(org, [cx, cy, (b.z0 + b.z1) / 2]));
      camera.position.set(...aMundo(org, [cx - 3.4, cy + 1.5, zc + dir * Math.min(d, 2.3)]));
      camera.near = 0.1; camera.far = 3000; camera.updateProjectionMatrix(); controls.update(); actualizarRotulos();
    }
    return true;
  }
  function resaltarItem(i) {
    const it = E.items[i], set = new Set(); let sinCoord = 0;
    for (const d of E.detPorItem[i]) { const u = E.det.u[d]; set.add(u); }
    const cajas = []; for (const u of set) { const k = st.locPorUbic.get(u); if (k == null) { sinCoord++; continue; } const l = st.locs[k], b = cajaUbic(st.modelo, l.p.cod); if (b) cajas.push({ area: l.p.area, b }); }
    st.resaltado = { tipo: 'item', i, set, conCoord: cajas.length, sinCoord };
    fijarFiltros({ area: '', zona: '', rack: '', nivel: '' });
    const ch = $('#mResaltado'); ch.hidden = false;
    ch.innerHTML = `<span>Resaltando <b class="enlace" id="rsItem">${esc(it.sku)}</b> · ${N(cajas.length)} ubicaciones en el mapa${sinCoord ? ` · ${sinCoord} sin coordenadas (excepciones)` : ''}</span><button id="rsQuitar">Quitar</button>`;
    $('#rsQuitar').onclick = quitarResaltado; $('#rsItem').onclick = () => U.abrirItem(i);
    pintar(); if (cajas.length) { const bb = cajaMundo(cajas); bb.expandByScalar(6); encuadrar(bb); }
  }
  function quitarResaltado() { st.resaltado = null; $('#mResaltado').hidden = true; pintar(); }

  function buscar(q, ejecutar = false) {
    const caja = $('#mResultados'); q = q.trim(); if (!q) { caja.hidden = true; return; }
    const ops = [], ql = q.toLowerCase();
    if (E.idxUbic.has(q)) ops.push({ t: `Ubicación <b>${esc(q)}</b>${parseUbic(q) ? '' : ' · excepción sin coordenadas'}`, f: () => irAUbic(q) });
    const exacto = E.idxSku.get(q); if (exacto != null) ops.push({ t: `Artículo <b>${esc(q)}</b> · ${esc(E.items[exacto].desc || '')}`, f: () => resaltarItem(exacto) });
    if (!ops.length && /^\d{10}$/.test(q)) ops.push({ t: `${esc(q)} tiene formato de ubicación pero no existe en el maestro ni en el inventario`, f: () => {} });
    if (q.length >= 3) { let n = 0; for (const it of E.items) { if (it.idx === exacto) continue; if (it.buscable.includes(ql)) { ops.push({ t: `<b>${esc(it.sku)}</b> · ${esc(it.desc || '')} <span class="nota-mini">(${N(it.exist)} u, ${it.n_ubic} ubic.)</span>`, f: () => resaltarItem(it.idx) }); if (++n >= 40) break; } } }
    if (!ops.length) ops.push({ t: 'Sin coincidencias', f: () => {} });
    caja.hidden = false; caja.innerHTML = ops.map((o, k) => `<div data-k="${k}">${o.t}</div>`).join('');
    caja.querySelectorAll('div').forEach(d => d.onclick = () => { caja.hidden = true; ops[+d.dataset.k].f(); });
    if (ejecutar) { caja.hidden = true; ops[0].f(); }
  }

  // ---------------------------------------------------------------- diálogo de distribución
  function dialogo() {
    const d = $('#dlgDistrib'), L = st.layout;
    const campos = { dFondo: 'fondo', dPasillo: 'pasillo', dAncho2: 'ancho2', dAncho3: 'ancho3', dAnchoOtro: 'anchoOtro', dAltura: 'altura' };
    const probarFormato = () => {   // cuántos códigos reconoce el formato escrito, con un ejemplo de cómo los lee
      const out = $('#dFormatoRes'); configurarModulas($('#dModulas').checked ? (st.layout.modulas || undefined) : false);
      try {
        const r = reconocidas($('#dMascara').value), ej = E.ubic.cod.map(c => parseUbic(c, r.f)).find(p => p && p.area !== areaModulas());
        out.innerHTML = `Reconoce <b>${N(r.ok)}</b> de ${N(r.total)} ubicaciones (${(100 * r.ok / Math.max(1, r.total)).toFixed(1)} %).` +
          (ej ? ` Ejemplo: <code>${esc(ej.cod)}</code> → área ${esc(ej.area)} · rack ${ej.rack} · módulo ${ej.mod} · nivel ${ej.nivel} · posición ${ej.pos}.` : '') +
          (r.malos.length ? ` Sin reconocer (quedan fuera del 3D): ${r.malos.map(c => `<code>${esc(c)}</code>`).join(', ')}…` : '');
        return r;
      } catch (e) { out.innerHTML = `<span class="sf">${esc(e.message)}</span>`; return null; }
      finally { configurarModulas(st.layout.modulas); }
    };
    $('#dMascara').oninput = probarFormato; $('#dModulas').onchange = probarFormato;
    $('#dDetectar').onclick = () => { $('#dMascara').value = detectarFormato(E.ubic.cod); probarFormato(); };
    $('#mDistrib').onclick = () => {
      $('#dBodega').textContent = st.bodega || '';
      $('#dMascara').value = formatoActual().mascara; $('#dModulas').checked = st.layout.modulas !== false;
      const mu = st.muelles; $('#dMuelleArea').value = mu ? mu.area : ''; $('#dMuelleN').value = mu ? mu.puertas.length : '';
      $('#dDestellos').value = destellosTexto(st.layout.destellos); st.puntosPend = {}; st.flujoPend = {}; pintarSalidas(); $('#dDestellos').oninput = pintarSalidas;
      probarFormato();
      for (const [id, k] of Object.entries(campos)) $('#' + id).value = st.layout[k];
      { const MA = st.layout.medidasArea || {}, cols = [['pasillo', 'Pasillo'], ['fondo', 'Fondo'], ['ancho2', 'Largo de viga 2 pos.'], ['ancho3', 'Largo de viga 3 pos.'], ['anchoOtro', 'Largo de viga otros'], ['altura', 'Alto por nivel']];
        $('#dMedArea').innerHTML = `<thead><tr><th>Área</th>${cols.map(([, t]) => `<th>${t} (m)</th>`).join('')}</tr></thead><tbody>${[...st.modelo.areas.keys()].sort((a, b) => String(a).localeCompare(String(b))).map(a => `<tr data-a="${esc(a)}"><td><b>${esc(a)}</b></td>${cols.map(([k]) => `<td><input type="number" step="0.05" min="0" data-k="${k}" value="${(MA[a] || {})[k] || ''}" placeholder="${st.layout[k]}" style="width:78px"></td>`).join('')}</tr>`).join('')}</tbody>`; } $('#dModo').value = st.layout.alturaModo; $('#dFuente').value = st.layout.anchoFuente;
      $('#dAreas').innerHTML = '<thead><tr><th>Área</th><th>X (m)</th><th>Y (m)</th><th>Z (m)</th><th>Giro (°)</th><th>Escala</th><th title="Invierte el sentido de los módulos (01 queda al otro extremo)">Espejo módulos</th><th title="Pasa la pared y el rack 00 al otro lado">Espejo racks</th><th>Estado</th></tr></thead><tbody>' +
        [...st.modelo.areas.keys()].sort().map(a => { const o = st.modelo.origenes[a]; return `<tr data-a="${a}"><td><b>${a}</b></td>${['x', 'y', 'z', 'rot', 'esc'].map(k => `<td><input type="number" step="${k === 'esc' ? 0.05 : 0.5}" data-k="${k}" value="${Math.round(o[k] * 100) / 100}"></td>`).join('')}${['ex', 'ez'].map(k => `<td style="text-align:center"><input type="checkbox" data-k="${k}" ${o[k] ? 'checked' : ''} style="width:auto"></td>`).join('')}<td>${o.fuente === 'plano' ? 'Según plano Excel (aprox.)' : o.esquematico ? 'Esquemático' : 'Definido por el usuario'}</td></tr>`; }).join('') + '</tbody>';
      pintarGrupos(); pintarReglas();
      d.showModal();
    };
    const CR = [['area', 'Área', 'text', 50], ['racks', 'Racks', 'text', 70], ['mods', 'Módulos', 'text', 70], ['w', 'Frente módulo (m)', 'number', 62], ['fondo', 'Fondo (m)', 'number', 58],
      ['altoNivel', 'Alto nivel (m)', 'number', 58], ['npos', 'Posic. por nivel', 'number', 50], ['niveles', 'N.º niveles', 'number', 50], ['modulos', 'N.º módulos', 'number', 50], ['pasillo', 'Pasillo antes (m)', 'number', 58], ['pfila', 'Posiciones por fila', 'number', 50], ['orden', 'Numeración', 'select', 0, [['', 'fila por fila'], ['columnas', 'columna por columna']]], ['inicio', 'Posición 01', 'select', 0, [['', 'abajo'], ['arriba', 'arriba']]]];
    const leerReglas = () => { st.layout.reglas = [...$('#dReglas').querySelectorAll('tbody tr')].map(tr => { const r = {}; tr.querySelectorAll('input, select').forEach(i => { const v = i.value.trim(); if (v !== '') r[i.dataset.k] = i.type === 'number' ? +v : v; }); return r; }).filter(r => r.area); };
    const capacidad = () => { leerReglas(); const M = construirModelo(st.ubicsModelo, st.layout);
      $('#dReglas').querySelectorAll('tbody tr').forEach((tr, i) => { const r = st.layout.reglas[i], c = r && capacidadRegla(M, r), td = tr.querySelector('.cap');
        td.innerHTML = !c ? '<span class="sf">área no encontrada</span>' : `${N(c.actual)} → <b>${N(c.propuesta)}</b> <span class="nota-mini">(${c.propuesta >= c.actual ? '+' : ''}${N(c.propuesta - c.actual)}) · ${c.racks} racks</span>`; }); };
    const pintarReglas = () => {
      const rs = st.layout.reglas || [];
      $('#dReglas').innerHTML = `<thead><tr>${CR.map(c => `<th>${c[1]}</th>`).join('')}<th>Ubicaciones hoy → propuesta</th><th></th></tr></thead><tbody>` +
        rs.map((r, i) => `<tr>${CR.map(([k, , t, w, ops]) => t === 'select' ? `<td><select data-k="${k}">${ops.map(([v, txt]) => `<option value="${v}" ${(r[k] || '') === v ? 'selected' : ''}>${txt}</option>`).join('')}</select></td>` : `<td><input type="${t}" ${t === 'number' ? 'step="0.05" min="0"' : ''} data-k="${k}" value="${r[k] ?? ''}" style="width:${w}px" placeholder="${k === 'racks' ? '1-7' : k === 'mods' ? 'todos' : t === 'number' ? '—' : ''}"></td>`).join('')}<td class="cap"></td><td><button type="button" data-q="${i}">Quitar</button></td></tr>`).join('') + '</tbody>';
      $('#dReglas').querySelectorAll('[data-q]').forEach(b => b.onclick = () => { leerReglas(); st.layout.reglas.splice(+b.dataset.q, 1); pintarReglas(); });
      $('#dReglas').querySelectorAll('input, select').forEach(i => i.onchange = capacidad);
      if (rs.length) capacidad();
    };
    $('#dReglaNueva').onclick = () => { leerReglas(); st.layout.reglas.push({ area: st.filtros.area && !st.filtros.area.includes(',') ? st.filtros.area : '' }); pintarReglas(); };
    const pintarGrupos = () => {
      const gs = st.layout.grupos || [];
      $('#dGrupos').innerHTML = '<thead><tr><th>Área</th><th>Racks</th><th>Mover X (m)</th><th>Mover Z (m)</th><th>Espejo módulos</th><th>Invertir orden racks</th><th></th></tr></thead><tbody>' +
        gs.map((g, i) => `<tr data-i="${i}"><td><input data-k="area" value="${esc(g.area)}" style="width:50px"></td><td><input data-k="racks" value="${esc(g.racks)}" style="width:90px" placeholder="1-7"></td>` +
          ['dx', 'dz'].map(k => `<td><input type="number" step="0.5" data-k="${k}" value="${+g[k] || 0}"></td>`).join('') +
          ['ex', 'ez'].map(k => `<td style="text-align:center"><input type="checkbox" data-k="${k}" ${g[k] ? 'checked' : ''} style="width:auto"></td>`).join('') +
          `<td><button type="button" data-quitar="${i}">Quitar</button></td></tr>`).join('') + '</tbody>';
      $('#dGrupos').querySelectorAll('[data-quitar]').forEach(b => b.onclick = () => { leerGrupos(); st.layout.grupos.splice(+b.dataset.quitar, 1); pintarGrupos(); });
    };
    const leerGrupos = () => { st.layout.grupos = [...$('#dGrupos').querySelectorAll('tbody tr')].map(tr => { const g = {}; tr.querySelectorAll('input').forEach(i => { g[i.dataset.k] = i.type === 'checkbox' ? i.checked : i.type === 'number' ? +i.value : i.value.trim(); }); return g; }).filter(g => g.area && g.racks); };
    $('#dGrupoNuevo').onclick = () => { leerGrupos(); st.layout.grupos.push({ area: '', racks: '', dx: 0, dz: 0, ex: false, ez: false }); pintarGrupos(); };
    // Regenerar la bodega desde cero: se pierden posiciones, reglas y correcciones, pero no su formato ni su perfil (plano, Modulas, muelles).
    $('#dReset').onclick = async () => { const { formato, usarPlano, modulas, muelles: mu } = st.layout;
      st.layout = { ...LAYOUT_DEFECTO, areas: {}, modulos: {}, ...Object.fromEntries(Object.entries({ formato, usarPlano, modulas, muelles: mu }).filter(([, v]) => v !== undefined)) };
      await guardarLayout(); d.close('x'); reconstruir(); encuadreGeneral(); };
    d.addEventListener('close', async () => {
      if (d.returnValue !== 'ok') return;
      const r = probarFormato(), antes = JSON.stringify([formatoActual().mascara, st.layout.modulas !== false]);
      if (r && r.f.mascara === 'AARRMMNNPP') delete st.layout.formato;   // formato de siempre: sin guardar, así proceso.py no reprocesa por nada
      else if (r) st.layout.formato = { mascara: r.f.mascara, re_py: r.f.re_py };
      st.layout.usarPlano = false;
      if (!$('#dModulas').checked) st.layout.modulas = false; else if (st.layout.modulas === false) delete st.layout.modulas;
      const ma = $('#dMuelleArea').value.trim().toUpperCase(), mn = Math.round(+$('#dMuelleN').value), mu = st.muelles;
      if (!ma) st.layout.muelles = false;
      else if (!mu || mu.area !== ma || (mn > 0 && mn !== mu.puertas.length))
        st.layout.muelles = { ...(typeof st.layout.muelles === 'object' ? st.layout.muelles : st.layout.usarPlano ? {} : { primero: 1, invertir: false, camiones: [] }), area: ma, ...(mn > 0 ? { n: mn } : {}) };
      const ds = leerDestellos($('#dDestellos').value), ren = renombres(ds), previos = new Map((st.layout.destellos || []).map(z => [ren[z.nombre] || z.nombre, z.punto]));
      for (const z of ds) { const p = z.nombre in st.puntosPend ? st.puntosPend[z.nombre] : previos.get(z.nombre); if (p) z.punto = p; }   // punto marcado en el mapa (null = quitado)
      if (ds.length) st.layout.destellos = ds; else delete st.layout.destellos;
      const fl = {}; $('#dFlujo').querySelectorAll('select[data-area]').forEach(x => { if (x.value !== 'auto') fl[x.dataset.area] = x.value; });
      if (Object.keys(fl).length) st.layout.flujo = fl; else delete st.layout.flujo;
      if (JSON.stringify([r ? r.f.mascara : formatoActual().mascara, st.layout.modulas !== false]) !== antes) {   // solo el formato o las Modulas cambian qué ubicaciones existen
        await guardarLayout(); location.reload(); return; }   // otro formato cambia qué ubicaciones existen: se recarga todo el mapa
      for (const [id, k] of Object.entries(campos)) { const v = +$('#' + id).value; if (v > 0) st.layout[k] = v; }
      { const MA = {}; $('#dMedArea').querySelectorAll('tr[data-a]').forEach(tr => { const o = {}; tr.querySelectorAll('input').forEach(i => { if (+i.value > 0) o[i.dataset.k] = +i.value; }); if (Object.keys(o).length) MA[tr.dataset.a] = o; });
        if (Object.keys(MA).length) st.layout.medidasArea = MA; else delete st.layout.medidasArea; }
      st.layout.alturaModo = $('#dModo').value; st.layout.anchoFuente = $('#dFuente').value; leerGrupos(); leerReglas();
      $('#dAreas').querySelectorAll('tbody tr').forEach(tr => { const a = tr.dataset.a, o = st.modelo.origenes[a], n = {}; let cambio = false;
        tr.querySelectorAll('input').forEach(i => { if (i.type === 'checkbox') { n[i.dataset.k] = i.checked; if (i.checked !== !!o[i.dataset.k]) cambio = true; return; }
          n[i.dataset.k] = +i.value; if (Math.abs(+i.value - Math.round(o[i.dataset.k] * 100) / 100) > 1e-9) cambio = true; });
        if (cambio || !o.esquematico) st.layout.areas[a] = { ...(st.layout.areas[a] || {}), ...n }; });   // conserva datos extra (ej. lo que hay bajo el mezanine)
      await guardarLayout(); reconstruir(); encuadreGeneral();
    });
  }

  // ---------------------------------------------------------------- API
  async function mostrar() {
    if (!st.iniciado) {
      iniciarEscena(); await asegurarModelo(); reconstruir(); dialogo();
      instalarGuiaGemelo().primeraVez(st.bodega || 'Mi bodega');   // la primera vez, la guía para armar el layout   // los rangos de las Modulas se leen antes de interpretar los códigos
      $('#mRack').onchange = e => { st.filtros.rack = e.target.value; pintar(); encuadreGeneral(); };
      $('#mNivel').onchange = e => { st.filtros.nivel = e.target.value; pintar(); };
      if ($('#mDemanda')) { $('#mDemanda').value = localStorage.getItem('cedi.mapaDemanda') || 'area';
        $('#mDemanda').onchange = e => { localStorage.setItem('cedi.mapaDemanda', e.target.value); pintar(); }; }
      $('#mColor').onchange = $('#mColor').oninput = e => { if (st.color !== e.target.value) { st.color = e.target.value; pintar(); } };   // con mouse o teclado; la leyenda sigue siempre a la lista
      $('#mVista').value = st.vista;
      $('#mVista').onchange = e => { st.vista = e.target.value; localStorage.setItem('cedi.vista', st.vista); pintar(); };
      $('#mEncuadre').onclick = () => encuadreGeneral(false); $('#mSuperior').onclick = () => encuadreGeneral(true);
      $('#mFantasma').checked = st.fantasma; $('#mFantasma').onchange = e => { st.fantasma = e.target.checked; localStorage.setItem('cedi.fantasma', st.fantasma ? '1' : '0'); for (const G of st.grupos.values()) if (G.fan) G.fan.visible = st.fantasma; render(); };
      $('#mRotulos').checked = st.rotulos; $('#mRotulos').onchange = e => { st.rotulos = e.target.checked; localStorage.setItem('cedi.rotulos', st.rotulos ? '1' : '0'); scene.traverse(o => { if (o.userData.rotulo) o.visible = st.rotulos; }); actualizarRotulos(); };
      $('#mEtiquetas').checked = st.etiquetas; $('#mEtiquetas').onchange = e => { st.etiquetas = e.target.checked; localStorage.setItem('cedi.etiquetas', st.etiquetas ? '1' : '0'); scene.traverse(o => { if (o.userData.etq) o.visible = st.etiquetas; }); render(); };
      $('#mPersonaje').value = localStorage.getItem('cedi.personaje') || 'operario'; $('#mPersonaje').onchange = e => { if(st.caminata?.activo && !st.caminata.personaje(e.target.value)){ e.target.value=st.caminata.equipo().tipo; return; } localStorage.setItem('cedi.personaje',e.target.value); e.target.blur(); };
      const real = $('#mReal');
      if (!$('#mNatural')) real.closest('label').insertAdjacentHTML('afterend',
        '<label class="casilla"><input type="checkbox" id="mNatural"> Colores naturales de carga (indicador en franja y parte superior)</label>');
      const natural = $('#mNatural');
      natural.checked = st.natural; natural.disabled = !st.real;
      natural.onchange = () => { st.natural = natural.checked; localStorage.setItem('cedi.natural', st.natural ? '1' : '0'); pintar(); };
      $('#mReal').checked = st.real; $('#mReal').onchange = e => { st.real = e.target.checked; natural.disabled = !st.real; localStorage.setItem('cedi.real', st.real ? '1' : '0'); luces(); reconstruir(); };
      $('#mChips').checked = st.chips; $('#mChips').onchange = e => { st.chips = e.target.checked; localStorage.setItem('cedi.chips', st.chips ? '1' : '0'); pintar(); };
      $('#mPuntos').checked = st.puntos; $('#mPuntos').onchange = e => { st.puntos = e.target.checked; localStorage.setItem('cedi.puntos', st.puntos ? '1' : '0'); pintar(); };
      $('#mLimpiar').onclick = () => { fijarFiltros({ area: '', zona: '', rack: '', nivel: '' }); pintar(); encuadreGeneral(); };
      document.addEventListener('click', e => { for (const d of document.querySelectorAll('details.multi[open]')) if (!d.contains(e.target)) d.open = false; });
      let t; $('#mBuscar').oninput = e => { clearTimeout(t); t = setTimeout(() => buscar(e.target.value), 180); };
      $('#mBuscar').onkeydown = e => { if (e.key === 'Enter') { clearTimeout(t); buscar(e.target.value, true); } };
      ajustar();
      // enlaces directos: ?area=30&rack=5&nivel=2&color=estado&vista=ubi&superior=1&buscar=0102030405
      const q = new URLSearchParams(location.search), F = {};
      if (q.get('area')) { const v = q.get('area').split(',').filter(a => st.modelo.areas.has(a)); if (v.length) F.area = v.join(','); }
      if (q.get('zona')) F.zona = q.get('zona');
      if (q.get('rack')) F.rack = String(+q.get('rack')); if (q.get('nivel')) F.nivel = String(+q.get('nivel'));
      if (MODOS.includes(q.get('color'))) { st.color = q.get('color'); $('#mColor').value = st.color; }
      if (['auto', 'mod', 'ubi'].includes(q.get('vista'))) { st.vista = q.get('vista'); $('#mVista').value = st.vista; }
      if (Object.keys(F).length) fijarFiltros(F);
      pintar(); encuadreGeneral(q.get('superior') === '1');
      if (q.get('buscar')) { $('#mBuscar').value = q.get('buscar'); buscar(q.get('buscar'), true); }
      if (st.pendiente) { const f = st.pendiente; st.pendiente = null; f(); }
    } else { ajustar(); render(); }
  }
  const diferir = (f) => (...a) => { if (st.iniciado && st.modelo) return f(...a); st.pendiente = () => f(...a); };
  return {
    mostrar, asegurarModelo, st, mostrarLista, actualizarRotulos, listaTrabajo,
    recalificar, resaltarItem: diferir(resaltarItem), irAUbic: diferir(irAUbic), quitarResaltado, seleccionarModulo, seleccionarUbic, buscar, fijarFiltros, pintar, encuadreGeneral,
    refrescarColores: () => { if (st.iniciado) pintar(); },
    datosNuevos: () => { st.rf?.reset(); if (!st.iniciado && st.modelo) { prepararDatos(); construir(); } if (st.iniciado) { prepararDatos(); st.seleccion = null; st.resaltado = null; $('#mResaltado').hidden = true; reconstruir(); } },
    fijarLayout: async (l) => { st.layout = { ...LAYOUT_DEFECTO, ...l, areas: { ...(l.areas || {}) }, modulos: { ...(l.modulos || {}) } }; await guardarLayout(); reconstruir(); },
    coords: (cod) => { const p = parseUbic(cod); if (!p || !st.modelo) return null; const b = cajaUbic(st.modelo, cod); return b ? { local: b, mundo: esquinasMundo(st.modelo.origenes[p.area], b) } : null; },
    escena: () => ({ scene, camera, renderer, THREE }),
  };
}
