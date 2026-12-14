// Modo caminar: un operario recorre el CEDI en primera o tercera persona, sin atravesar los racks.
import { cajaModulo, esquinasMundo, mezanine, aMundo, aLocal, altoEscalera, muelles } from './geometria.js';

const RADIO = 0.3, VEL = 1.6, VEL_CORRER = 4.2, ALTO_OJOS = 1.62;
export const PASO_LIBRE_M = 2.0;   // túnel: módulo cuyo primer nivel con ubicaciones empieza a 2 m o más del piso

// Cajas de los módulos en planta (mundo), con una rejilla de 4 m para buscar choques rápido.
export function obstaculos(modelo) {
  const cajas = [], tuneles = [], rej = new Map(), rejA = new Map(), C = 4, k = (i, j) => i + ',' + j;   // rejA: obstáculos sobre el mezanine
  const meter = (c) => { const R = c.arriba ? rejA : rej; for (let i = Math.floor(c.x0 / C); i <= Math.floor(c.x1 / C); i++) for (let j = Math.floor(c.z0 / C); j <= Math.floor(c.z1 / C); j++) {
    if (!R.has(k(i, j))) R.set(k(i, j), []); R.get(k(i, j)).push(c); } };
  for (const a of modelo.areas.values()) {   // mezanine: sus columnas son obstáculo en la planta baja
    const mz = mezanine(modelo, a.area); if (!mz) continue;
    for (const [x, z] of mz.columnas) { const [wx, , wz] = aMundo(modelo.origenes[a.area], [x, 0, z]); const c = { x0: wx - 0.15, x1: wx + 0.15, z0: wz - 0.15, z1: wz + 0.15, area: a.area, columna: true }; cajas.push(c); meter(c); }
  }
  const Mu = muelles(modelo);
  if (Mu) {   // muro de los muelles (las puertas quedan libres) y camiones
    const org = modelo.origenes[Mu.area], v = Mu.eje === 'x' ? Mu.puertas[0].local[1] : Mu.puertas[0].local[0], s = Mu.normal[0] + Mu.normal[1];
    const ts = Mu.puertas.map(q => Mu.eje === 'x' ? q.local[0] : q.local[1]), t0 = Math.min(...ts) - Mu.ancho / 2, t1 = Math.max(...ts) + Mu.ancho / 2;
    const pieza = (ta, tb, oa, ob, tipo) => { const P = [[ta, oa], [tb, ob]].map(([t, o]) => aMundo(org, Mu.eje === 'x' ? [t, 0, v + o * s] : [v + o * s, 0, t]));
      const c = { x0: Math.min(P[0][0], P[1][0]), x1: Math.max(P[0][0], P[1][0]), z0: Math.min(P[0][2], P[1][2]), z1: Math.max(P[0][2], P[1][2]), area: Mu.area, columna: true, tipo }; cajas.push(c); meter(c); };
    for (let k = 0; k <= ts.length; k++) { const a = k === 0 ? t0 - 0.5 : ts[k - 1] + 1.5, b = k === ts.length ? t1 + 0.5 : ts[k] - 1.5; if (b > a) pieza(a, b, 0, 0.3, 'muro'); }
    for (const [i, q] of Mu.puertas.entries()) if (q.camion) pieza(ts[i] - 1.25, ts[i] + 1.25, 0.6, 16, 'camión');
  }
  for (const a of modelo.areas.values()) for (const m of a.modulos.values()) {
    const arriba = modelo.origenes[a.area].y >= PASO_LIBRE_M;   // área en mezanine: estorba solo a quien camina arriba
    const b = cajaModulo(modelo, m.clave); if (!b) continue;
    const pts = esquinasMundo(modelo.origenes[a.area], b), xs = pts.map(p => p[0]), zs = pts.map(p => p[2]);
    const n0 = m.niveles.size ? Math.min(...m.niveles.keys()) : 1, libre = m.virtual ? 0 : (n0 - 1) * b.hN;   // alto libre bajo el primer nivel
    const c = { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), area: a.area, rack: m.rack, mod: m.mod, libre, n0, arriba };
    if (libre >= PASO_LIBRE_M && !arriba) { c.tunel = true; tuneles.push(c); continue; }   // se puede pasar por debajo
    cajas.push(c); meter(c);
  }
  const cerca = (x, z, r = 0, arriba = false) => { const s = new Set(), R = arriba ? rejA : rej;
    for (let i = Math.floor((x - r) / C); i <= Math.floor((x + r) / C); i++) for (let j = Math.floor((z - r) / C); j <= Math.floor((z + r) / C); j++) for (const c of R.get(k(i, j)) || []) s.add(c);
    return s; };
  const choca = (x, z, arriba = false) => { for (const c of cerca(x, z, RADIO, arriba)) if (x + RADIO > c.x0 && x - RADIO < c.x1 && z + RADIO > c.z0 && z - RADIO < c.z1) return true; return false; };
  const enTunel = (x, z) => tuneles.find(c => x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1);
  // Piso bajo los pies: planta baja (0), escalera (sube de a poco) o placa del mezanine. null = no se puede (caer de la placa o saltar a la escalera de lado).
  const E = Mu && Mu.escalera, mz = E && mezanine(modelo, E.area), orgE = E && modelo.origenes[E.area];
  const pisoEn = (x, z, y) => {
    if (!E) return { y: 0, arriba: false };
    const [lx, lz] = aLocal(orgE, x, z), h = altoEscalera(E, lx, lz);
    if (h != null && Math.abs(h - y) <= 0.6) return { y: h, arriba: h > E.alto / 2, escalera: true };
    if (y > E.alto - 0.6) return lx > mz.x0 + RADIO && lx < mz.x1 - RADIO && lz > mz.z0 + RADIO && lz < mz.z1 - RADIO ? { y: E.alto, arriba: true } : null;
    return { y: 0, arriba: false };
  };
  const enPlaca = (x, z) => { if (!E) return false; const [lx, lz] = aLocal(orgE, x, z); return lx > mz.x0 && lx < mz.x1 && lz > mz.z0 && lz < mz.z1; };
  return { cajas, tuneles, choca, cerca, enTunel, pisoEn, enPlaca, altoMezanine: E ? E.alto : 0 };
}

// Punto libre más cercano a (x, z), buscando en espiral (para no aparecer dentro de un rack).
// Envolvente del equipo y las horquillas en metros, con el frente en +Z.
const medidasEquipo={
  montacargas:[.63,1.11,2.14,2.56],stockpicker:[.51,1.12,2.04,2.76],
  apilador:[.51,.4,2.2,2.15],estibador_pie:[.51,.4,2.2,1.85],
  estibador_bordo:[.51,.45,2,2.05],kart:[.36,.4,1.12,1.85],moto:[.36,1,1,1.9]
};
export function cabeEquipo(obs,tipo,x,z,yaw,elev=0){
  const m=medidasEquipo[tipo]; if(!m)return !obs.choca(x,z);
  const [w,back,front,h]=m, sx=Math.sin(yaw),sz=Math.cos(yaw);
  const medio=(front-back)/2,l=(front+back)/2;
  const cx=x+sx*medio,cz=z+sz*medio;
  const wx=Math.abs(sx)*l+Math.abs(sz)*w,wz=Math.abs(sz)*l+Math.abs(sx)*w;
  const alto=Math.max(h,elev+(tipo==='stockpicker'?2.1:1.35));
  function toca(c){
    const a=(c.x1-c.x0)/2,b=(c.z1-c.z0)/2,dx=(c.x0+c.x1)/2-cx,dz=(c.z0+c.z1)/2-cz;
    return Math.abs(dx)<wx+a && Math.abs(dz)<wz+b &&
      Math.abs(dx*sx+dz*sz)<l+a*Math.abs(sx)+b*Math.abs(sz) &&
      Math.abs(dx*sz-dz*sx)<w+a*Math.abs(sz)+b*Math.abs(sx);
  }
  for(const c of obs.cerca(cx,cz,Math.max(wx,wz))) if(toca(c))return false;
  if(obs.tuneles.some(c=>c.libre<alto && toca(c)))return false;
  for(const d of [-back,medio,front]) {
    const px=x+sx*d,pz=z+sz*d;
    if(obs.pisoEn(px,pz,0)?.escalera || (obs.enPlaca(px,pz)&&alto>obs.altoMezanine))return false;
  }
  return true;
}
export function estacionamiento(obs,equipos){
  const lista=[];
  for(const eq of equipos){
    let sitio;
    for(let i=0;i<=20&&!sitio;i++)for(let j=0;j<(i?16:1);j++){
      const a=j*Math.PI/8,x=eq.x+i*.5*Math.cos(a),z=eq.z+i*.5*Math.sin(a);
      if(lista.every(p=>Math.hypot(x-p.x,z-p.z)>4.5)&&cabeEquipo(obs,eq.tipo,x,z,eq.yaw||0)){sitio={...eq,x,z};break;}
    }
    if(sitio)lista.push(sitio);
  }
  return lista;
}
export function puntoLibre(obs, x, z, arriba = false) {
  const libre = (px, pz) => !obs.choca(px, pz, arriba) && (!arriba || (obs.pisoEn(px, pz, obs.altoMezanine) || {}).arriba);
  if (libre(x, z)) return [x, z];
  for (let r = 0.5; r < 60; r += 0.5) for (let t = 0; t < 16; t++) { const a = t * Math.PI / 8, px = x + r * Math.cos(a), pz = z + r * Math.sin(a); if (libre(px, pz)) return [px, pz]; }
  return [x, z];
}

// Mueve con deslizamiento: si el paso completo choca, prueba cada eje por separado.
export function mover(obs, x, z, dx, dz, y = 0) {
  for (const [nx, nz] of [[x + dx, z + dz], [x + dx, z], [x, z + dz]]) {
    const p = obs.pisoEn ? obs.pisoEn(nx, nz, y) : { y: 0, arriba: false };
    if (p && !obs.choca(nx, nz, p.arriba)) return [nx, nz, p.y, p.arriba, !!p.escalera];
  }
  const p = obs.pisoEn ? obs.pisoEn(x, z, y) : null;
  return [x, z, y, p ? p.arriba : false, !!(p && p.escalera)];
}

// Personajes del recorrido. Todos exponen las mismas articulaciones (userData: cuerpo, pi, pd, bi, bd) para compartir la animación.
export const PERSONAJES = { operario: 'Operario', kart: 'Operario con carro de picking', estibador_pie: 'Estibador a pie', estibador_bordo: 'Estibador hombre a bordo', apilador: 'Apilador eléctrico', montacargas: 'Montacargas', stockpicker: 'Stock picker (plataforma que sube)', moto: 'Moto', policia: 'Policía', perro: 'Perro salchicha blue merle', gato: 'Gato', halcon: 'Halcón (vuela)' };
export function crearPersonaje(THREE, tipo) {
  if (VEHICULOS[tipo]) return VEHICULOS[tipo](THREE);
  if (tipo === 'perro') return cuadrupedo(THREE, { alto: 0.25, largo: 0.66, grosor: 0.1, pelo: '#8794a3', pelo2: '#c9925c', hocico: 0.17, orejas: 'caidas', oreja: '#3a424d', manchas: '#2c333d', cola: 0.3, ojos: 0.34 });   // salchicha blue merle: largo y bajito, gris azulado con manchas oscuras y fuego en pecho, hocico y patas
  if (tipo === 'gato') return cuadrupedo(THREE, { alto: 0.26, largo: 0.36, grosor: 0.085, pelo: '#e08a2e', pelo2: '#fff3e0', hocico: 0.05, orejas: 'punta', cola: 0.38, ojos: 0.36 });
  if (tipo === 'policia') return crearOperario(THREE, { jean: '#3d4a22', camisa: '#4c5c2b', chaleco: '#c9e21a', casco: '#3d4a22', gorra: true, bota: '#111111' });
  return crearOperario(THREE);
}
// ---- vehículos y equipos. El frente es +Z. Los que ruedan llevan userData.ruedas; los que no caminan, articulaciones vacías.
function piezas(THREE) {
  const mat = (c) => new THREE.MeshLambertMaterial({ color: c });
  const caja = (p, w, h, d, c, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c)); m.position.set(x, y, z); p.add(m); return m; };
  const rueda = (p, r, a, x, z, lista, c = '#1c1c1c') => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, a, 18).rotateZ(Math.PI / 2), mat(c)); m.position.set(x, r, z); m.userData.r = r;
    const tapa = new THREE.Mesh(new THREE.BoxGeometry(a + 0.01, r * 1.1, r * 0.25), mat('#b8bec2')); m.add(tapa); p.add(m); lista.push(m); return m; };   // la tapa deja ver que gira
  const nulas = () => { const G = () => new THREE.Group(); return { pi: { cad: G(), rod: G() }, pd: { cad: G(), rod: G() }, bi: { hom: G(), cod: G() }, bd: { hom: G(), cod: G() } }; };
  const estiba = (p, x, y, z, alto = 0.7, color = '#b98a52') => { caja(p, 1.0, 0.13, 1.15, '#c69a5d', x, y + 0.065, z); caja(p, 0.92, alto, 1.05, color, x, y + 0.13 + alto / 2, z); caja(p, 0.94, 0.03, 0.12, '#e8dcc4', x, y + 0.13 + alto * 0.55, z + 0.47); };
  // conductor: un operario con la pose fija (sentado o de pie con los brazos al frente)
  const conductor = (p, pose, x, y, z, est) => { const j = crearOperario(THREE, est), u = j.userData;
    if (pose === 'sentado') { for (const k of [u.pi, u.pd]) { k.cad.rotation.x = -1.45; k.rod.rotation.x = 1.35; } for (const k of [u.bi, u.bd]) { k.hom.rotation.x = -0.95; k.cod.rotation.x = -0.45; } j.position.set(x, y - 0.93, z); }
    else if (pose === 'moto') { for (const k of [u.pi, u.pd]) { k.cad.rotation.x = -1.15; k.rod.rotation.x = 1.5; k.cad.rotation.z = k === u.pi ? -0.22 : 0.22; } for (const k of [u.bi, u.bd]) { k.hom.rotation.x = -1.2; k.cod.rotation.x = -0.25; } u.cuerpo.rotation.x = 0.22; j.position.set(x, y - 0.93, z); }
    else { for (const k of [u.bi, u.bd]) { k.hom.rotation.x = -0.9; k.cod.rotation.x = -0.6; } j.position.set(x, y, z); }
    p.add(j); return j; };
  return { mat, caja, rueda, nulas, estiba, conductor };
}
const VEHICULOS = {
  apilador(THREE) {
    const g=VEHICULOS.estibador_pie(THREE), u=g.userData, {caja}=piezas(THREE);
    const horq=new THREE.Group(), mastil=[];
    g.add(horq); g.updateMatrixWorld(true); horq.attach(u.carga);
    for(const lado of [-1,1]) {
      caja(g,.075,2.04,.09,'#23343c',lado*.36,1.09,.99);
      mastil.push(caja(g,.052,1,.055,'#9da8ac',lado*.30,.5,1.04));
      caja(horq,.14,.04,1.1,'#48555c',lado*.27,.13,1.61);
    }
    caja(g,.78,.08,.1,'#23343c',0,2.1,.99);
    caja(horq,.8,.37,.05,'#e59119',0,.38,1.04);
    Object.assign(u,{horq,mastil,sube:3,cam:5.8}); return g;
  },
  montacargas(THREE) { const { caja, rueda, nulas, estiba, conductor } = piezas(THREE), g = new THREE.Group(), cuerpo = new THREE.Group(), ruedas = []; g.add(cuerpo); const A = '#f2b705', N = '#2b2f33', horq = new THREE.Group(), carga = new THREE.Group(), mastil = []; cuerpo.add(horq); horq.add(carga);
    caja(cuerpo, 1.1, 0.55, 1.75, A, 0, 0.55, -0.1); caja(cuerpo, 1.12, 0.75, 0.55, N, 0, 0.72, -0.82); caja(cuerpo, 0.6, 0.12, 0.5, N, 0, 0.9, -0.2);          // chasis, contrapeso, asiento
    for (const sx of [-1, 1]) { caja(cuerpo, 0.06, 1.35, 0.06, N, sx * 0.5, 1.5, 0.55); caja(cuerpo, 0.06, 1.35, 0.06, N, sx * 0.5, 1.5, -0.7);               // techo de protección
      caja(cuerpo, 0.1, 2.5, 0.12, N, sx * 0.33, 1.3, 0.9); caja(horq, 0.1, 0.05, 1.15, '#3c4247', sx * 0.25, 0.14, 1.55); mastil.push(caja(cuerpo, 0.06, 1, 0.07, '#6b7379', sx * 0.33, 0.5, 0.99)); }                               // mástil y uñas
    caja(cuerpo, 1.06, 0.06, 1.35, N, 0, 2.2, -0.08); caja(horq, 0.9, 0.5, 0.06, N, 0, 0.42, 1.04); caja(cuerpo, 0.06, 0.4, 0.06, N, 0, 1.05, 0.3);
    estiba(carga, 0, 0.17, 1.55, 0.8);
    rueda(cuerpo, 0.3, 0.22, -0.5, 0.55, ruedas); rueda(cuerpo, 0.3, 0.22, 0.5, 0.55, ruedas); rueda(cuerpo, 0.24, 0.18, -0.45, -0.7, ruedas); rueda(cuerpo, 0.24, 0.18, 0.45, -0.7, ruedas);
    const piloto = conductor(cuerpo, 'sentado', 0, 0.98, -0.2);
    g.userData = { cuerpo, ...nulas(), ruedas, vehiculo: true, ojos: 1.95, vel: 1.8, cam: 7, horq, carga, mastil, piloto, sube: 11, palet: true }; return g; },
  // stock picker: el operario sube con la plataforma para tomar unidades en altura
  stockpicker(THREE) { const { caja, rueda, nulas, estiba, conductor } = piezas(THREE), g = new THREE.Group(), cuerpo = new THREE.Group(), plat = new THREE.Group(), ruedas = [], mastil = []; g.add(cuerpo); cuerpo.add(plat); const V = '#1f8a4c', N = '#2b2f33';
    caja(cuerpo, 0.95, 0.55, 1.0, V, 0, 0.42, -0.6); caja(cuerpo, 0.97, 0.1, 1.02, N, 0, 0.74, -0.6);                                   // unidad motriz
    for (const sx of [-1, 1]) { caja(cuerpo, 0.1, 2.6, 0.12, N, sx * 0.36, 1.45, -0.05); mastil.push(caja(cuerpo, 0.06, 1, 0.07, '#6b7379', sx * 0.36, 0.5, 0.03));
      caja(plat, 0.04, 1.0, 0.04, N, sx * 0.44, 0.72, 0.86); caja(plat, 0.04, 0.04, 0.8, N, sx * 0.44, 1.2, 0.48); caja(plat, 0.1, 0.05, 1.1, '#3c4247', sx * 0.25, 0.14, 1.45); }
    caja(plat, 0.92, 0.06, 0.82, N, 0, 0.2, 0.48); caja(plat, 0.92, 0.04, 0.04, N, 0, 1.2, 0.86);                                       // piso y baranda de la plataforma
    estiba(plat, 0, 0.17, 1.45, 0.3, '#8fb7d6');                                                                                         // estiba donde va dejando lo recogido
    rueda(cuerpo, 0.16, 0.16, 0, -0.75, ruedas); rueda(cuerpo, 0.08, 0.1, -0.4, 0.75, ruedas); rueda(cuerpo, 0.08, 0.1, 0.4, 0.75, ruedas);
    const piloto = conductor(plat, 'pie', 0, 0.23, 0.42);
    g.userData = { cuerpo, ...nulas(), ruedas, vehiculo: true, ojos: 1.85, vel: 1.5, cam: 7, horq: plat, mastil, piloto, sube: 10, plataforma: true }; return g; },
  estibador_bordo(THREE) { const { caja, rueda, nulas, estiba, conductor } = piezas(THREE), g = new THREE.Group(), cuerpo = new THREE.Group(), ruedas = []; g.add(cuerpo); const R = '#d6261f', N = '#2b2f33';
    caja(cuerpo, 0.8, 0.95, 0.5, R, 0, 0.6, 0.55); caja(cuerpo, 0.82, 0.12, 0.52, N, 0, 1.12, 0.55); caja(cuerpo, 0.8, 0.08, 0.75, N, 0, 0.16, -0.05);     // cuerpo con batería y plataforma del operario
    for (const sx of [-1, 1]) { caja(cuerpo, 0.05, 0.9, 0.05, N, sx * 0.4, 0.65, -0.4); caja(cuerpo, 0.16, 0.06, 1.15, '#3c4247', sx * 0.27, 0.1, 1.4); }
    caja(cuerpo, 0.86, 0.05, 0.05, N, 0, 1.1, -0.4); caja(cuerpo, 0.5, 0.06, 0.06, N, 0, 1.25, 0.32);                                                      // baranda y timón
    const carga = new THREE.Group(); cuerpo.add(carga); estiba(carga, 0, 0.13, 1.4, 0.9);
    rueda(cuerpo, 0.14, 0.14, 0, 0.5, ruedas); rueda(cuerpo, 0.05, 0.1, -0.27, 1.85, ruedas); rueda(cuerpo, 0.05, 0.1, 0.27, 1.85, ruedas);
    const piloto = conductor(cuerpo, 'pie', 0, 0.2, -0.05);
    g.userData = { cuerpo, ...nulas(), ruedas, vehiculo: true, ojos: 1.8, vel: 1.6, cam: 6, carga, piloto, palet: true }; return g; },
  moto(THREE) { const { mat, caja, rueda, nulas, conductor } = piezas(THREE), g = new THREE.Group(), cuerpo = new THREE.Group(), ruedas = []; g.add(cuerpo); const R = '#c8102e', N = '#1f2326';
    rueda(cuerpo, 0.31, 0.11, 0, 0.68, ruedas); rueda(cuerpo, 0.31, 0.13, 0, -0.62, ruedas);
    caja(cuerpo, 0.2, 0.3, 0.55, '#6b7379', 0, 0.42, 0.02);                                               // motor
    const tanque = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.3, 4, 10), mat(R)); tanque.rotation.x = Math.PI / 2; tanque.scale.set(1.1, 1, 0.9); tanque.position.set(0, 0.78, 0.18); cuerpo.add(tanque);
    caja(cuerpo, 0.26, 0.09, 0.62, N, 0, 0.78, -0.35); caja(cuerpo, 0.2, 0.06, 0.4, R, 0, 0.68, -0.72);   // asiento y colín
    const horq = caja(cuerpo, 0.16, 0.78, 0.06, '#aeb5ba', 0, 0.65, 0.58); horq.rotation.x = -0.42;        // horquilla
    caja(cuerpo, 0.66, 0.04, 0.04, N, 0, 1.03, 0.42); caja(cuerpo, 0.18, 0.16, 0.1, R, 0, 0.9, 0.56);
    const farola = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 8), mat('#fff6c2')); farola.position.set(0, 0.9, 0.63); cuerpo.add(farola);
    const esc = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.7, 10), mat('#8a9197')); esc.rotation.x = Math.PI / 2 - 0.12; esc.position.set(0.17, 0.36, -0.42); cuerpo.add(esc);
    const j = conductor(cuerpo, 'moto', 0, 0.84, -0.3, { casco: '#c8102e' }); j.userData.cuerpo.position.z = 0;
    g.userData = { cuerpo, ...nulas(), ruedas, vehiculo: true, moto: true, ojos: 1.45, vel: 3, cam: 4.5 }; return g; },
  kart(THREE) { const { caja, rueda } = piezas(THREE), g = crearOperario(THREE), carro = new THREE.Group(), ruedas = []; carro.position.z = 0.78; g.add(carro); const Z = '#1d55a8';
    for (const sx of [-1, 1]) for (const z of [-0.3, 0.3]) caja(carro, 0.04, 1.05, 0.04, Z, sx * 0.27, 0.62, z);
    for (const y of [0.16, 0.6, 1.02]) caja(carro, 0.58, 0.03, 0.64, Z, 0, y, 0);
    for (const [y, c] of [[0.3, '#d6261f'], [0.74, '#2b8a3e'], [1.14, '#f2a900']]) caja(carro, 0.48, 0.2, 0.52, c, 0, y, 0);                               // canastas
    caja(carro, 0.58, 0.03, 0.03, '#2b2f33', 0, 1.08, -0.36);                                                                                               // manija
    for (const sx of [-1, 1]) for (const z of [-0.26, 0.26]) rueda(carro, 0.06, 0.04, sx * 0.25, z, ruedas);
    Object.assign(g.userData, { ruedas, empuja: true, vel: 1, cam: 4.5 }); return g; },
  estibador_pie(THREE) { const { caja, rueda, estiba } = piezas(THREE), g = crearOperario(THREE), eq = new THREE.Group(), ruedas = []; eq.position.z = 0.62; g.add(eq); const R = '#d6261f', N = '#2b2f33';
    caja(eq, 0.62, 0.55, 0.3, R, 0, 0.42, 0.25); const tim = caja(eq, 0.05, 0.85, 0.05, N, 0, 0.85, 0.02); tim.rotation.x = 0.45; caja(eq, 0.34, 0.06, 0.1, N, 0, 1.2, -0.17);   // batería, timón y manilar
    for (const sx of [-1, 1]) caja(eq, 0.16, 0.06, 1.15, '#3c4247', sx * 0.27, 0.1, 0.98);
    const carga = new THREE.Group(); eq.add(carga); estiba(carga, 0, 0.13, 1.0, 0.75);
    rueda(eq, 0.1, 0.12, 0, 0.22, ruedas); rueda(eq, 0.04, 0.1, -0.27, 1.45, ruedas); rueda(eq, 0.04, 0.1, 0.27, 1.45, ruedas);
    Object.assign(g.userData, { ruedas, empuja: true, vel: 1, cam: 5.5, carga, palet: true }); return g; },
  halcon(THREE) { const { mat, nulas } = piezas(THREE), g = new THREE.Group(), cuerpo = new THREE.Group(); g.add(cuerpo); const P = mat('#6b4a2b'), Cl = mat('#e9dcc3'), Am = mat('#f2b705');
    const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.26, 4, 10), P); b.rotation.x = Math.PI / 2 - 0.25; b.position.y = 0.3; cuerpo.add(b);
    const pecho = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 10), Cl); pecho.position.set(0, 0.29, 0.1); cuerpo.add(pecho);
    const cab = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), P); cab.position.set(0, 0.42, 0.2); cuerpo.add(cab);
    const pico = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.09, 8), Am); pico.rotation.x = Math.PI / 2 + 0.5; pico.position.set(0, 0.4, 0.3); cuerpo.add(pico);
    for (const sx of [-1, 1]) { const o = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), mat('#111')); o.position.set(sx * 0.05, 0.44, 0.26); cuerpo.add(o);
      const pt = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.2, 6), Am); pt.position.set(sx * 0.05, 0.1, 0.03); cuerpo.add(pt); }
    const cola = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.015, 0.24), P); cola.position.set(0, 0.24, -0.3); cola.rotation.x = 0.25; cuerpo.add(cola);
    const ala = (sx) => { const h = new THREE.Group(); h.position.set(sx * 0.1, 0.36, 0.02); const a1 = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.02, 0.26), P); a1.position.x = sx * 0.17; h.add(a1);
      const cd = new THREE.Group(); cd.position.x = sx * 0.34; h.add(cd); const a2 = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.015, 0.2), mat('#4d3520')); a2.position.set(sx * 0.15, 0, -0.02); cd.add(a2); cuerpo.add(h); return { h, cd, sx }; };
    g.userData = { cuerpo, ...nulas(), alas: [ala(-1), ala(1)], vuela: true, vehiculo: true, ojos: 0.5, vel: 2.6, cam: 2.6 }; return g; },
};
function cuadrupedo(THREE, o) {
  const mat = (c) => new THREE.MeshLambertMaterial({ color: c }), pelo = mat(o.pelo), claro = mat(o.pelo2), negro = mat('#1c1c1c');
  const cap = (r, l, m) => new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 4, 10), m), esf = (r, m) => new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), m);
  const g = new THREE.Group(), cuerpo = new THREE.Group(); g.add(cuerpo); const A = o.alto, L = o.largo, R = o.grosor;
  const tronco = cap(R, L - R, pelo); tronco.rotation.x = Math.PI / 2; tronco.position.y = A; cuerpo.add(tronco);
  if (o.manchas) { const m = mat(o.manchas); for (const [sx, dy, z, t] of [[1, 0.55, 0.22, 0.5], [-1, 0.7, 0.05, 0.42], [1, 0.3, -0.12, 0.55], [-1, 0.25, -0.26, 0.45], [1, 0.8, -0.3, 0.38], [-1, 0.5, 0.3, 0.36], [0, 1, 0.12, 0.45], [0, 1, -0.2, 0.4]]) {   // manchas del merle, pegadas al lomo y a los costados
      const s = esf(R * t, m), a = Math.acos(Math.min(1, dy)); s.scale.set(1, 0.25, 1.3); s.position.set(sx * Math.sin(a) * R * 0.97, A + Math.cos(a) * R * 0.97, z * L); s.rotation.z = -sx * a; cuerpo.add(s); } }
  const pecho = esf(R * 1.08, claro); pecho.position.set(0, A - R * 0.15, L / 2 - R * 0.5); cuerpo.add(pecho);
  const cuello = cap(R * 0.6, R * 0.9, pelo); cuello.rotation.x = 0.7; cuello.position.set(0, A + R * 0.9, L / 2 + R * 0.1); cuerpo.add(cuello);
  const cab = new THREE.Group(); cab.position.set(0, A + R * 1.75, L / 2 + R * 0.75); cuerpo.add(cab);
  const cabeza = esf(R * 0.95, pelo); cab.add(cabeza);
  const hoc = cap(R * 0.42, o.hocico, claro); hoc.rotation.x = Math.PI / 2; hoc.position.set(0, -R * 0.25, R * 0.75 + o.hocico / 2); cab.add(hoc);
  const nariz = esf(R * 0.2, negro); nariz.position.set(0, -R * 0.18, R * 1.2 + o.hocico); cab.add(nariz);
  for (const sx of [-1, 1]) { const ojo = esf(R * 0.14, negro); ojo.position.set(sx * R * 0.45, R * 0.22, R * 0.8); cab.add(ojo);
    if (o.orejas === 'punta') { const or = new THREE.Mesh(new THREE.ConeGeometry(R * 0.38, R * 0.75, 4), pelo); or.position.set(sx * R * 0.55, R * 0.95, 0); cab.add(or); }
    else { const or = cap(R * 0.3, R * (o.manchas ? 0.95 : 0.6), mat(o.oreja || '#6e4520')); or.position.set(sx * R * 0.92, R * 0.1, -R * 0.05); or.rotation.z = sx * 0.25; cab.add(or); } }
  const cola = new THREE.Group(); cola.position.set(0, A + R * 0.5, -L / 2); const ct = cap(R * 0.22, o.cola, pelo); ct.position.y = o.cola / 2; cola.add(ct); cola.rotation.x = o.orejas === 'punta' ? -0.25 : -0.9; cuerpo.add(cola);
  const pata = (sx, z) => { const cad = new THREE.Group(); cad.position.set(sx * R * 0.72, A - R * 0.3, z);
    const sup = cap(R * 0.36, (A - R) * 0.4, pelo); sup.position.y = -(A - R) * 0.26; cad.add(sup);
    const rod = new THREE.Group(); rod.position.y = -(A - R) * 0.52; cad.add(rod);
    const inf = cap(R * 0.28, (A - R) * 0.36, pelo); inf.position.y = -(A - R) * 0.22; rod.add(inf);
    const pie = esf(R * 0.36, claro); pie.scale.set(1, 0.6, 1.3); pie.position.set(0, -(A - R) * 0.44, R * 0.1); rod.add(pie); cuerpo.add(cad); return cad.rodilla = rod, { cad, rod }; };
  const zd = L / 2 - R * 0.55, pi = pata(-1, zd), pd = pata(1, zd), ti = pata(-1, -zd), td = pata(1, -zd);
  // las patas traseras ocupan el lugar de los brazos en la animación (van al contrario de la delantera del mismo lado: trote)
  g.userData = { cuerpo, pi, pd, bi: { hom: ti.cad, cod: ti.rod }, bd: { hom: td.cad, cod: td.rod }, cola, ojos: o.ojos, animal: true };
  return g;
}
export function crearOperario(THREE, est = {}) {
  const mat = (c) => new THREE.MeshLambertMaterial({ color: c }), piel = mat('#d9a47c'), jean = mat(est.jean || '#2f4058'), camisa = mat(est.camisa || '#56718c'), bota = mat(est.bota || '#3b2b1e');
  const cap = (r, l, m) => new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 4, 10), m), esf = (r, m) => new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), m);
  const g = new THREE.Group(), cuerpo = new THREE.Group(); g.add(cuerpo);
  const pierna = (lado) => {   // cadera → muslo → rodilla → canilla → bota
    const cad = new THREE.Group(); cad.position.set(lado * 0.095, 0.93, 0);
    const muslo = cap(0.072, 0.3, jean); muslo.position.y = -0.21; cad.add(muslo);
    const rod = new THREE.Group(); rod.position.y = -0.44; cad.add(rod);
    const can = cap(0.058, 0.3, jean); can.position.y = -0.2; rod.add(can);
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.27), bota); b.position.set(0, -0.44, 0.045); rod.add(b);
    cuerpo.add(cad); return { cad, rod };
  };
  const brazo = (lado) => {    // hombro → brazo → codo → antebrazo → mano
    const hom = new THREE.Group(); hom.position.set(lado * 0.235, 1.42, 0); hom.rotation.z = lado * 0.06;
    const sup = cap(0.052, 0.22, camisa); sup.position.y = -0.15; hom.add(sup);
    const cod = new THREE.Group(); cod.position.y = -0.3; hom.add(cod);
    const ant = cap(0.044, 0.2, camisa); ant.position.y = -0.13; cod.add(ant);
    const mano = esf(0.047, piel); mano.scale.set(0.9, 1.15, 0.7); mano.position.y = -0.29; cod.add(mano);
    let trf = null; if (lado < 0) { trf = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.15, 0.035), mat('#23272e')); trf.position.set(0, -0.33, 0.045);   // TRF en la mano derecha (x negativa mirando a +z)
      const pant = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.07, 0.004), new THREE.MeshBasicMaterial({ color: '#8fd3ff' })); pant.position.set(0, 0.025, 0.02); trf.add(pant); cod.add(trf); }
    cuerpo.add(hom); return { hom, cod, trf };
  };
  const pelvis = cap(0.15, 0.08, jean); pelvis.rotation.z = Math.PI / 2; pelvis.scale.set(1, 1, 0.75); pelvis.position.y = 0.96; cuerpo.add(pelvis);
  const torso = cap(0.17, 0.3, camisa); torso.scale.set(1, 1, 0.68); torso.position.y = 1.25; cuerpo.add(torso);
  const chaleco = cap(0.178, 0.24, mat(est.chaleco || '#f26a1b')); chaleco.scale.set(1, 1, 0.7); chaleco.position.y = 1.23; cuerpo.add(chaleco);
  for (const y of [1.12, 1.24]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.181, 0.181, 0.035, 20, 1, true), mat('#dfe6ea')); r.scale.set(1, 1, 0.71); r.position.y = y; cuerpo.add(r); }   // reflectivos
  const cinto = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.045, 20), mat('#1f1f1f')); cinto.scale.set(1, 1, 0.72); cinto.position.y = 1.03; cuerpo.add(cinto);
  const cuello = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.09, 12), piel); cuello.position.y = 1.5; cuerpo.add(cuello);
  const cabeza = esf(0.105, piel); cabeza.scale.set(0.92, 1.1, 1); cabeza.position.y = 1.625; cuerpo.add(cabeza);
  for (const sx of [-1, 1]) { const o = esf(0.014, mat('#222')); o.position.set(sx * 0.037, 1.64, 0.094); cuerpo.add(o); }   // ojos
  const nariz = esf(0.018, piel); nariz.position.set(0, 1.615, 0.105); cuerpo.add(nariz);
  const casco = new THREE.Mesh(new THREE.SphereGeometry(0.122, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(est.casco || '#ffd21f')); casco.position.y = 1.665; cuerpo.add(casco);
  const ala = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.012, 24), mat(est.gorra ? '#232a14' : '#f5c400')); if (est.gorra) { ala.scale.set(0.72, 1, 0.62); ala.position.set(0, 1.672, 0.105); } else { ala.scale.set(1, 1, 1.12); ala.position.set(0, 1.668, 0.018); } cuerpo.add(ala);
  const pi = pierna(-1), pd = pierna(1), bi = brazo(-1), bd = brazo(1);
  g.userData = { cuerpo, pi, pd, bi, bd };
  return g;
}

const EQUIPOS = ['apilador', 'kart', 'estibador_pie', 'estibador_bordo', 'montacargas', 'stockpicker'];   // a estos se sube y se baja con E
const RITMOS = [0.5, 1, 1.5, 2, 3, 4];   // multiplicador de la velocidad de caminar (teclas 1 a 6)

export function crearCaminata({ THREE, scene, camera, controls, renderer, cont, modelo, alSalir, rotular, seleccionar, inicio, personaje = 'operario', equipos = [], lleva, guia, alCuadro, trafico, alCambiarEquipo }) {
  const obs = obstaculos(modelo), op = new THREE.Group(), teclas = new Set(); let fig = null, AO = ALTO_OJOS, alt = 0, elev = 0, man = null, tipoAct = 'operario';
  const liberar = (o) => o.traverse(n => { n.geometry?.dispose(); n.material?.dispose(); });
  // el personaje se puede cambiar durante el recorrido
  const poner = (tipo) => { if (fig) { op.remove(fig); fig.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); }
    tipoAct = PERSONAJES[tipo] ? tipo : 'operario'; elev = 0; man = null; fig = crearPersonaje(THREE, tipoAct); op.add(fig); op.userData = fig.userData; AO = fig.userData.ojos || ALTO_OJOS; dist = fig.userData.cam || 3.2; if (!fig.userData.vuela && alt > 0) { alt = 0; y = 0; arriba = false; [x, z] = puntoLibre(obs, x, z); } };
  let y = 0, arriba = false, enEscalera = false, ritmo = 1, dist = 3.2, yaw = 0, pitch = -0.12, primera = false, activo = false, t0 = 0, fase = 0, raf = 0, x = 0, z = 0;
  poner(personaje);
  const sombraOp = new THREE.Mesh(new THREE.CircleGeometry(0.42, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.28, depthWrite: false })); op.add(sombraOp);   // mancha bajo el personaje
  const previo = { pos: camera.position.clone(), tgt: controls.target.clone(), near: camera.near };
  const hud = document.createElement('div'); hud.className = 'hud-caminar';
  hud.innerHTML = '<div class="hud-sel" hidden></div><div class="hud-donde">—</div><div class="hud-barra"><button type="button" data-v="-1" title="Más lento (teclas 1–6)">−</button><span>×1</span><button type="button" data-v="1" title="Más rápido">+</button><button type="button" class="hud-ayuda-btn" title="Mostrar u ocultar los controles (tecla H)">⌨ Controles</button><button type="button" class="hud-salir" title="Salir (Esc)">Salir</button></div><div class="hud-guia" hidden></div><div class="hud-ayuda"><span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> mover</span><span><kbd>Shift</kbd> correr</span><span><kbd>clic</kbd> mirar con el mouse · <kbd>Esc</kbd> lo suelta</span><span><kbd>F</kbd> o clic: escanear lo que apunta la mira</span><span><kbd>E</kbd> subir / bajar de un equipo</span><span><kbd>Espacio</kbd> / <kbd>C</kbd> subir / bajar horquillas o plataforma</span><span><kbd>V</kbd> 1.ª / 3.ª persona</span><span><kbd>rueda</kbd> acercar</span><span><kbd>1</kbd>–<kbd>6</kbd> velocidad</span><span><kbd>M</kbd> mapa</span><span><kbd>H</kbd> ocultar los controles</span></div>';
  const retic = document.createElement('div'); retic.className = 'hud-mira'; retic.textContent = '+';   // mira en el centro del lienzo (fuera del HUD, que va trasladado)
  const donde = hud.querySelector('.hud-donde'), velTxt = hud.querySelector('.hud-barra span'), selTxt = hud.querySelector('.hud-sel');
  const fijarRitmo = (i) => { ritmo = Math.max(0, Math.min(RITMOS.length - 1, i)); velTxt.textContent = `×${String(RITMOS[ritmo]).replace('.', ',')}`; };
  hud.querySelectorAll('.hud-barra button[data-v]').forEach(b => { b.onclick = () => fijarRitmo(ritmo + +b.dataset.v); });
  const ayuda = hud.querySelector('.hud-ayuda'), guiaTxt = hud.querySelector('.hud-guia'), verAyuda = (on) => { ayuda.hidden = !on; try { localStorage.setItem('cedi.ayuda', on ? '1' : '0'); } catch { /* sin almacenamiento */ } };
  hud.querySelector('.hud-ayuda-btn').onclick = () => verAyuda(ayuda.hidden);
  const avisar = (t) => { selTxt.hidden = false; selTxt.textContent = t; clearTimeout(avisar.t); avisar.t = setTimeout(() => { selTxt.hidden = true; }, 5000); };
  const elegir = () => { if (man) return; const t = seleccionar?.(); if (t) avisar(t); };
  // equipos estacionados: se sube y se baja con E
  const parq = [];
  const estacionar = (tipo, px, pz, pyaw) => { const f = crearPersonaje(THREE, tipo), u = f.userData; if (u.piloto) u.piloto.visible = false; else if (!u.vehiculo) u.cuerpo.visible = false; if (u.carga) u.carga.visible = false; f.position.set(px, 0, pz); f.rotation.y = pyaw; scene.add(f); parq.push({ tipo, f, x: px, z: pz }); };
  for (const q of estacionamiento(obs,equipos)) estacionar(q.tipo,q.x,q.z,q.yaw || 0);
  const cercaEq = () => { let m = null, dm = 3.2; for (const q of parq) { const d = Math.hypot(q.x - x, q.z - z); if (d < dm) { dm = d; m = q; } } return m; };
  const subirBajar = () => { if (man) return;
    if (!EQUIPOS.includes(tipoAct)) { const q = cercaEq(); if (!q) return avisar('No hay un equipo al lado: vaya a la zona de equipos (cuadros naranja del mapa) y pulse E junto a uno');
      scene.remove(q.f); liberar(q.f); parq.splice(parq.indexOf(q), 1); x = q.x; z = q.z; yaw = rumbo = q.f.rotation.y; poner(q.tipo); avisar('Subió a: ' + PERSONAJES[q.tipo]); }
    else { if (elev > 0.4) return avisar('Baje primero las horquillas o la plataforma (tecla C)'); if (lleva?.()) return avisar('Lleva una estiba en el equipo: deposítela antes de bajarse');
      const sy = Math.sin(yaw), cy = Math.cos(yaw); estacionar(tipoAct, x, z, yaw); [x, z] = puntoLibre(obs, x + cy * 1.3, z - sy * 1.3); poner('operario'); avisar('Bajó del equipo'); }
    op.visible = !primera; alCambiarEquipo?.(tipoAct); };
  // maniobra de horquillas: suben a la altura pedida, se hace la lectura y vuelven a la altura de viaje
  const maniobra = (h, fn) => { const u = op.userData; if (!u.horq || !u.sube) return fn();
    if(h>u.sube || !cabeEquipo(obs,tipoAct,x,z,yaw,h))return avisar('Altura o espacio insuficiente.');
    man = { h: Math.max(0, Math.min(u.sube, h)), fn, fase: 0, t: 0 }; };
  // rejilla con lo que estorba en planta baja (se arma una vez): sirve a la ruta guiada y al mapa pequeño
  const R = (() => { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const c of [...obs.cajas, ...obs.tuneles]) { x0 = Math.min(x0, c.x0); x1 = Math.max(x1, c.x1); z0 = Math.min(z0, c.z0); z1 = Math.max(z1, c.z1); }
    x0 -= 6; z0 -= 6; x1 += 6; z1 += 6; const P = (x1 - x0) * (z1 - z0) > 400000 ? 1 : 0.5, nx = Math.ceil((x1 - x0) / P), nz = Math.ceil((z1 - z0) / P), g = new Uint8Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) g[j * nx + i] = obs.choca(x0 + (i + 0.5) * P, z0 + (j + 0.5) * P, false) ? 1 : 0;
    return { x0, z0, nx, nz, P, g }; })();
  const celda = (px, pz) => Math.max(0, Math.min(R.nz - 1, Math.floor((pz - R.z0) / R.P))) * R.nx + Math.max(0, Math.min(R.nx - 1, Math.floor((px - R.x0) / R.P)));
  // distancia a pie desde cada celda hasta el destino (recorrido en anchura)
  const calcCampo = (gx, gz) => { const { nx, nz, g } = R, d = new Int32Array(nx * nz).fill(-1), q = new Int32Array(nx * nz), [px, pz] = puntoLibre(obs, gx, gz); let a = 0, b = 0; const c0 = celda(px, pz); d[c0] = 0; q[b++] = c0;
    while (a < b) { const c = q[a++], ci = c % nx; for (const n of [ci + 1 < nx ? c + 1 : -1, ci > 0 ? c - 1 : -1, c + nx, c - nx]) { if (n < 0 || n >= d.length || d[n] >= 0 || g[n]) continue; d[n] = d[c] + 1; q[b++] = n; } } return d; };
  const MAXR = 500, migas = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.32, 0.32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#00a3e0', transparent: true, opacity: 0.9, depthWrite: false }), MAXR); migas.count = 0; migas.frustumCulled = false;
  const faro = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 14, 12), new THREE.MeshBasicMaterial({ color: '#00a3e0', transparent: true, opacity: 0.3, depthWrite: false })); faro.visible = false;
  let campo = null, kGuia = '', tGuia = 0, mGuia = -1, gPos = null, gTxt = ''; const rutaPts = [], MR = new THREE.Matrix4();
  // mapa pequeño: racks en gris, túneles en verde, equipos en naranja, ruta en azul, uno mismo en rojo
  const izq = document.createElement('div'); izq.className = 'hud-izq'; const mini = document.createElement('canvas'); mini.className = 'hud-mini'; const esc = 190 / (Math.max(R.nx, R.nz) * R.P); mini.width = Math.ceil(R.nx * R.P * esc); mini.height = Math.ceil(R.nz * R.P * esc); mini.title = 'Mapa (M) · Verde: tráfico simulado · Naranja: equipos disponibles · Rojo: tú';
  const fondoMini = document.createElement('canvas'); fondoMini.width = mini.width; fondoMini.height = mini.height;
  { const c = fondoMini.getContext('2d'), rect = (b, col) => { c.fillStyle = col; c.fillRect((b.x0 - R.x0) * esc, (b.z0 - R.z0) * esc, Math.max(1, (b.x1 - b.x0) * esc), Math.max(1, (b.z1 - b.z0) * esc)); };
    c.fillStyle = '#ffffffe0'; c.fillRect(0, 0, mini.width, mini.height); for (const b of obs.cajas) if (!b.arriba) rect(b, b.tipo ? '#3a4750' : '#8d99a5'); for (const b of obs.tuneles) rect(b, '#19b36b'); }
  const pintarMini = () => { if (mini.hidden) return; const c = mini.getContext('2d'), X = (v) => (v - R.x0) * esc, Z = (v) => (v - R.z0) * esc; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, mini.width, mini.height); c.drawImage(fondoMini, 0, 0);
    c.fillStyle = '#00a3e0'; for (let k = 0; k < rutaPts.length; k += 2) c.fillRect(X(rutaPts[k]) - 1, Z(rutaPts[k + 1]) - 1, 2, 2);
    if (gPos) { c.beginPath(); c.arc(X(gPos.x), Z(gPos.z), 4, 0, 7); c.fill(); }
    c.fillStyle = '#f08c00'; for (const q of parq) c.fillRect(X(q.x) - 2.5, Z(q.z) - 2.5, 5, 5);
    c.fillStyle='#087e73';
    for (const q of trafico?.()?.flota || []) if (q.fig.visible) {
      const p=q.fig.position; c.beginPath(); c.arc(X(p.x),Z(p.z),3,0,7); c.fill();
    }
    c.translate(X(x), Z(z)); c.rotate(-yaw); c.fillStyle = '#d6261f'; c.beginPath(); c.moveTo(0, 7); c.lineTo(-4.5, -4); c.lineTo(4.5, -4); c.fill(); };
  // marcas verdes en el piso donde hay túnel
  const marcas = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#19b36b', transparent: true, opacity: 0.55, depthWrite: false }), Math.max(1, obs.tuneles.length));
  { const M = new THREE.Matrix4(); obs.tuneles.forEach((c, i) => { M.makeScale(c.x1 - c.x0, 1, c.z1 - c.z0).setPosition((c.x0 + c.x1) / 2, 0.02, (c.z0 + c.z1) / 2); marcas.setMatrixAt(i, M); }); marcas.count = obs.tuneles.length; }

  // Arranca en el piso, frente a lo que se estaba mirando, en el punto libre más cercano.
  if (inicio) { arriba = !!inicio.arriba; y = arriba ? obs.altoMezanine : 0; [x, z] = puntoLibre(obs, inicio.x, inicio.z, arriba); }
  else [x, z] = puntoLibre(obs, controls.target.x, controls.target.z);
  { const v = camera.position.clone().sub(controls.target); yaw = Math.atan2(-v.x, -v.z); }

  if(medidasEquipo[tipoAct] && (arriba || !cabeEquipo(obs,tipoAct,x,z,yaw))) {
    poner('operario');alCambiarEquipo?.('operario');avisar('Sin espacio para ese equipo. Inicia a pie.');
  }
  let rumbo=yaw;
  // Control táctil independiente de la mirada: un dedo dirige, el otro mueve la cámara.
  const barra = hud.querySelector('.hud-barra');
  barra.style.flexWrap = 'wrap'; barra.style.justifyContent = 'center';
  hud.style.width = 'min(460px,96%)';
  const boton = (texto, fn) => {
    const b = document.createElement('button'); b.type='button'; b.textContent=texto;
    b.onclick = () => { fn(); b.blur(); };
    barra.insertBefore(b,hud.querySelector('.hud-ayuda-btn')); return b;
  };
  function cambiarVista() { primera=!primera; op.visible=!primera; }
  boton('Vista', cambiarVista);
  boton('Centrar', () => { pitch=-.12; dist=op.userData.cam || 3.2; primera=false; op.visible=true; });
  boton('Mapa', () => { mini.hidden=!mini.hidden; });
  const tactil = navigator.maxTouchPoints>0;
  const pad = document.createElement('div'), pomo = document.createElement('div');
  let dedo=null, mirada=null, lateral=0, avance=0, camDist=dist;
  const canvas = renderer.domElement;
  const moverPad = e => {
    if (e.pointerId!==dedo) return;
    const b=pad.getBoundingClientRect(), dx=e.clientX-b.left-b.width/2, dz=e.clientY-b.top-b.height/2;
    const escala=Math.max(34,Math.hypot(dx,dz));
    lateral=dx/escala; avance=-dz/escala;
    pomo.style.transform='translate('+lateral*34+'px,'+(-avance*34)+'px)';
  };
  const soltarPad = () => { dedo=null; lateral=avance=0; pomo.style.transform=''; };
  const enfocar=e=>{if(/^(INPUT|SELECT|TEXTAREA)$/.test(e.target?.tagName))reposo()};
  const reposo = () => { teclas.clear(); soltarPad(); mirada=null; };
  const mirar = e => {
    if (e.pointerId!==mirada?.id) return;
    yaw-=(e.clientX-mirada.x)*.006;
    pitch=Math.max(-1.2,Math.min(.9,pitch-(e.clientY-mirada.y)*.005));
    mirada.x=e.clientX; mirada.y=e.clientY;
  };
  const tocar = e => {
    if (e.pointerType!=='touch' || mirada) return;
    mirada={id:e.pointerId,x:e.clientX,y:e.clientY}; canvas.setPointerCapture(e.pointerId);
  };
  const soltarMirada = e => { if(e.pointerId===mirada?.id) mirada=null; };
  if (tactil) {
    pad.style.cssText='position:absolute;bottom:94px;left:16px;width:106px;height:106px;z-index:6;border-radius:50%;background:#10394da6;border:2px solid #ffffff99;touch-action:none;user-select:none';
    pomo.style.cssText='position:absolute;left:33px;top:33px;width:36px;height:36px;border-radius:50%;background:#fff;box-shadow:0 2px 6px #0006';
    pad.append(pomo); pad.onpointerdown=e=>{ dedo=e.pointerId; pad.setPointerCapture(dedo); moverPad(e); };
    pad.onpointermove=moverPad; pad.onlostpointercapture=soltarPad;
    boton('Escanear', elegir); boton('Equipo', subirBajar);
    for (const [label,key] of [['Subir ↑','Space'],['Bajar ↓','KeyC']]) {
      const b=boton(label,()=>{}); b.style.touchAction='none';
      b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);teclas.add(key);};
      b.onlostpointercapture=()=>teclas.delete(key);
    }
    ayuda.insertAdjacentHTML('afterbegin','<span>Palanca para avanzar · desliza el fondo para mirar</span>');
  }
  const onKey = (e) => {
    if (!activo) return;
    if(e.type==='keyup')teclas.delete(e.code);
    if (e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;   // se está digitando en la terminal del laboratorio
    if (e.type === 'keydown' && e.key === 'Escape' && document.pointerLockElement !== renderer.domElement) { salir(); return; }
    if (e.type === 'keydown' && !e.repeat && e.code === 'KeyV') cambiarVista();
    if (/^Digit[1-6]$/.test(e.code) || ['KeyF', 'KeyV', 'KeyE', 'KeyH', 'KeyM'].includes(e.code)) { e.preventDefault(); e.stopPropagation(); }
    if (e.type === 'keydown' && !e.repeat) { if (e.code === 'KeyE') subirBajar(); else if (e.code === 'KeyH') verAyuda(ayuda.hidden); else if (e.code === 'KeyM') mini.hidden = !mini.hidden; }
    if (e.type === 'keydown' && /^Digit[1-6]$/.test(e.code)) fijarRitmo(+e.code.slice(5) - 1);
    if (e.type === 'keydown' && !e.repeat && e.code === 'KeyF') elegir();
    if (e.type === 'keydown' && (e.key === '+' || e.key === '-' || e.code === 'NumpadAdd' || e.code === 'NumpadSubtract')) zoom(e.key === '+' || e.code === 'NumpadAdd' ? -0.8 : 0.8);
    const k = e.code; if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Space', 'KeyC'].includes(k)) {
      e.preventDefault(); e.stopPropagation(); if (e.type === 'keydown') teclas.add(k); else teclas.delete(k); }
  };
  const onMouse = (e) => { if (document.pointerLockElement !== renderer.domElement) return;
    yaw -= e.movementX * 0.0025; pitch = Math.max(-1.2, Math.min(0.9, pitch - e.movementY * 0.0025)); };
  // Rueda: acerca o aleja la cámara del operario (de 1,2 a 25 m); acercar del todo pasa a primera persona.
  function zoom(d) { if (primera && d > 0) { primera = false; op.visible = true; dist = 1.2; return; }
    dist = Math.max(1.2, Math.min(25, dist + d)); if (d < 0 && dist <= 1.2) { primera = true; op.visible = false; } }
  const onWheel = (e) => { if (!activo) return; e.preventDefault(); e.stopPropagation(); zoom(Math.sign(e.deltaY) * Math.max(0.4, dist * 0.15)); };
  const onClick = e => { if (!activo || e.pointerType==='touch' || e.sourceCapabilities?.firesTouchEvents) return; if (document.pointerLockElement !== renderer.domElement) renderer.domElement.requestPointerLock?.(); else elegir(); };

  // escáner: rayo rojo de la TRF a la etiqueta leída, raya roja sobre la etiqueta y pitido
  const haz = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: '#ff1a1a', transparent: true, opacity: 0.85 })), marca = new THREE.Sprite(new THREE.SpriteMaterial({ color: '#ff1a1a', depthTest: false }));
  haz.visible = marca.visible = false; marca.scale.set(0.24, 0.014, 1); let tHaz = 0, dHaz = null;
  const pitido = () => { try { const A = pitido.c ||= new AudioContext(), o = A.createOscillator(), g = A.createGain(); o.frequency.value = 2400; g.gain.value = 0.05; o.connect(g).connect(A.destination); o.start(); o.stop(A.currentTime + 0.09); } catch { /* sin audio */ } };
  const rayo = (p) => { dHaz = p; tHaz = -1;   /* el reloj arranca en el primer cuadro que lo dibuja: seleccionar la ubicación puede tardar más que el destello */ marca.position.copy(p); pitido(); };
  let ultimoDonde = '';
  function cuadro(t) {
    if (!activo) return;
    const dt = Math.min(0.15, (t - (t0 || t)) / 1000); t0 = t;
    const f = avance + (teclas.has('KeyW') || teclas.has('ArrowUp') ? 1 : 0) - (teclas.has('KeyS') || teclas.has('ArrowDown') ? 1 : 0);
    const lado = lateral + (teclas.has('KeyD') ? 1 : 0) - (teclas.has('KeyA') ? 1 : 0);
    const conduce=!!medidasEquipo[tipoAct], l=conduce?0:lado;
    const giro = (conduce?-lado:0) + (teclas.has('ArrowLeft') ? 1 : 0) - (teclas.has('ArrowRight') ? 1 : 0);
    yaw += giro * 1.8 * dt;
    if(conduce){
      const delta=Math.max(-1.9*dt,Math.min(1.9*dt,yaw-rumbo));
      yaw=rumbo;
      if(!man) for(let i=1,n=Math.ceil(Math.abs(delta)/.035);i<=n;i++){
        const a=rumbo+i*delta/n;
        if(!cabeEquipo(obs,tipoAct,x,z,a,elev))break;
        yaw=a;
      }
    }
    rumbo=yaw;
    retic.classList.toggle('activa', document.pointerLockElement === renderer.domElement);
    const U0 = op.userData, v = (teclas.has('ShiftLeft') || teclas.has('ShiftRight') ? VEL_CORRER : VEL) * RITMOS[ritmo] * (U0.vel || 1) * (elev > 0.5 ? 0.35 : 1) * dt, sy = Math.sin(yaw), cy = Math.cos(yaw);
    const paso = v / Math.max(1,Math.hypot(f,l)), antesX=x, antesZ=z;
    const dx = (f * sy + l * -cy) * paso, dz = (f * cy + l * sy) * paso, anda = !man && (f !== 0 || l !== 0);   // durante la maniobra de horquillas el equipo está quieto
    if (U0.vuela) {   // el halcón sube con Espacio y baja con C; en el aire solo lo frenan los racks si vuela más bajo que ellos
      alt = Math.max(0, Math.min(45, alt + ((teclas.has('Space') ? 1 : 0) - (teclas.has('KeyC') ? 1 : 0)) * 4 * RITMOS[ritmo] * dt));
      if (alt > 0.05) { const nx = x + dx, nz = z + dz; if (anda && (alt > 13.5 || !obs.choca(nx, nz, false))) { x = nx; z = nz; } if (alt < 13.5 && obs.choca(x, z, false)) alt = 13.5; y = alt; arriba = false; enEscalera = false; }
      else { if (y > 0.05) { y = 0; [x, z] = puntoLibre(obs, x, z); } if (anda) [x, z, y, arriba, enEscalera] = mover(obs, x, z, dx, dz, y); }
    } else if (anda) {
      const n=Math.ceil(Math.hypot(dx,dz)/.14);
      for(let i=0;i<n;i++){
        const nx=x+dx/n,nz=z+dz/n;
        if(conduce){
          if(!cabeEquipo(obs,tipoAct,nx,nz,yaw,elev))break;
          x=nx;z=nz;
        }else [x,z,y,arriba,enEscalera]=mover(obs,x,z,dx/n,dz/n,y);
      }
    }
    // El peatón puede rodear un equipo detenido y salir si apareció muy cerca.
    if (anda && !arriba && y===0 && !U0.vuela) {
      for (const q of trafico?.()?.flota || []) {
        if (!q.fig.visible) continue;
        const {r,fig}=q;
        const distancia=(px,pz)=>{
          const ax=px-fig.position.x, az=pz-fig.position.z;
          const sx=Math.sin(fig.rotation.y),sz=Math.cos(fig.rotation.y),a=ax*sx+az*sz, lado=Math.abs(ax*sz-az*sx);
          const atras=q.u.vehiculo?1.15:.38, frente=q.u.palet||q.u.plataforma?2.2:1.15;
          return Math.max(-a-atras,a-frente,lado-(q.u.vehiculo ? .63 : .5));
        };
        const d=distancia(x,z);
        if(d<RADIO && d<distancia(antesX,antesZ)) { x=antesX; z=antesZ; break; }
      }
    }
    const recorrido = Math.hypot(x-antesX,z-antesZ);
    fase = recorrido>0 ? fase + recorrido*3.2 : 0;
    const a = Math.sin(fase) * (anda ? 0.5 : 0), u = op.userData;   // a > 0: pierna izquierda adelante
    u.pi.cad.rotation.x = -a; u.pd.cad.rotation.x = a;
    u.pi.rod.rotation.x = 0.08 + Math.max(0, a) * 1.1; u.pd.rod.rotation.x = 0.08 + Math.max(0, -a) * 1.1;   // la rodilla se dobla cuando la pierna va atrás
    u.bi.hom.rotation.x = a * 0.7; u.bd.hom.rotation.x = -a * 0.7; u.bi.cod.rotation.x = u.bd.cod.rotation.x = -0.35 - Math.abs(a) * 0.3;
    u.cuerpo.position.y = anda ? Math.abs(Math.cos(fase)) * 0.025 : 0; u.cuerpo.rotation.y = a * 0.12;
    if (u.cola) u.cola.rotation.z = Math.sin(t / 130) * (anda ? 0.55 : 0.25);   // la cola se mueve
    if (u.empuja) { u.bi.hom.rotation.x = u.bd.hom.rotation.x = -1.05; u.bi.cod.rotation.x = u.bd.cod.rotation.x = -0.35; }   // manos en la manija
    if (u.vehiculo) { u.cuerpo.position.y = 0; u.cuerpo.rotation.y = 0; u.cuerpo.rotation.z = u.moto ? -giro * 0.25 - l * 0.2 : 0; }   // la moto se inclina al girar
    if (u.ruedas && anda) for (const w of u.ruedas) w.rotation.x += Math.sign(f || 1) * recorrido / w.userData.r;
    if (u.alas) { const enAire = alt > 0.05, bat = enAire ? Math.sin(t / (anda ? 75 : 110)) * 0.75 : 0;
      for (const w of u.alas) { w.h.rotation.z = enAire ? w.sx * (0.1 + bat) : w.sx * -1.25; w.cd.rotation.z = enAire ? w.sx * bat * 0.6 : w.sx * -0.5; }
      u.cuerpo.rotation.x = enAire ? (anda ? 0.5 : 0.15) : 0; }
    const techo = !arriba && obs.altoMezanine && obs.enPlaca(x, z) ? obs.altoMezanine : Infinity;   // bajo la placa del mezanine ni la cámara ni la plataforma la atraviesan
    const anteriorElev=elev; if (u.sube && !man) elev = Math.max(0, Math.min(u.sube, techo - 2.3, elev + ((teclas.has('Space') ? 1 : 0) - (teclas.has('KeyC') ? 1 : 0)) * 1.3 * dt));
    if(elev>anteriorElev && !cabeEquipo(obs,tipoAct,x,z,yaw,elev))elev=anteriorElev;
    if (man) { const obj = man.fase ? 0.15 : man.h, d = obj - elev, ps = 1.6 * dt;
      if (Math.abs(d) <= ps) { elev = obj; if (!man.fase) { man.fase = 1; man.t = t + 700; man.fn(); } else man = null; } else if (!man.fase || t > man.t) elev += Math.sign(d) * ps; }
    if (u.horq) { u.horq.position.y = elev; for (const m of u.mastil) { m.scale.y = elev + 0.6; m.position.y = (elev + 0.6) / 2 + 0.1; } }
    if (u.carga) u.carga.visible = !!lleva?.();
    const ye = y + (u.plataforma ? elev : 0);   // sobre la plataforma del stock picker se mira desde arriba
    if (t > tGuia) { tGuia = t + 400; const g = guia?.() || null, k = g ? g.x.toFixed(1) + '|' + g.z.toFixed(1) : '';
      if (k !== kGuia) { kGuia = k; gPos = g; gTxt = g ? g.txt : ''; campo = g ? calcCampo(g.x, g.z) : null; faro.visible = !!g; if (g) faro.position.set(g.x, 7, g.z); }
      let n = 0; rutaPts.length = 0; mGuia = -1;
      if (campo) { const { nx, P, x0, z0 } = R; let c = celda(x, z); if (campo[c] < 0) for (const n2 of [c + 1, c - 1, c + nx, c - nx, c + nx + 1, c - nx - 1, c + nx - 1, c - nx + 1]) if (campo[n2] >= 0) { c = n2; break; }
        if (campo[c] >= 0) { mGuia = campo[c] * P; for (let s2 = 0; s2 < 2400 && campo[c] > 0; s2++) { let m = c; for (const n2 of [c + 1, c - 1, c + nx, c - nx]) if (campo[n2] >= 0 && campo[n2] < campo[m]) m = n2; if (m === c) break; c = m;
          if (s2 % 2 === 1 && n < MAXR) { const wx = x0 + (c % nx + 0.5) * P, wz = z0 + (Math.floor(c / nx) + 0.5) * P; MR.makeTranslation(wx, 0.05, wz); migas.setMatrixAt(n++, MR); rutaPts.push(wx, wz); } } } }
      migas.count = n; migas.instanceMatrix.needsUpdate = true; pintarMini();
      const q = !EQUIPOS.includes(tipoAct) && cercaEq(), tg = [gTxt ? `Destino ${gTxt}${mGuia >= 0 ? ' · ' + Math.round(mGuia) + ' m' : ''}` : '', q ? `E: subir a ${PERSONAJES[q.tipo]}` : '', u.sube ? `${u.plataforma ? 'Plataforma' : 'Horquillas'} a ${elev.toFixed(1).replace('.', ',')} m` : ''].filter(Boolean).join(' · ');
      if (tg !== guiaTxt.textContent) { guiaTxt.textContent = tg; guiaTxt.hidden = !tg; } }
    op.position.set(x, y, z); op.rotation.y = yaw; sombraOp.position.y = 0.025 - (U0.vuela ? alt : 0); sombraOp.scale.setScalar(U0.vehiculo && !U0.vuela ? 2.2 : 1);
    { if (tHaz < 0) tHaz = t + 600; const lee = t < tHaz; haz.visible = marca.visible = lee;
      if (lee) { if (u.bi.trf) { u.bi.hom.rotation.x = -1.3; u.bi.cod.rotation.x = -0.15; }   // brazo extendido hacia la etiqueta
        op.updateMatrixWorld(true); const o = u.bi.trf ? u.bi.trf.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(x, ye + AO * 0.8, z);
        haz.position.copy(o).lerp(dHaz, 0.5); haz.scale.set(0.02, 0.02, o.distanceTo(dHaz)); haz.lookAt(dHaz); } }
    const ojo = new THREE.Vector3(x, ye + AO, z), mira = new THREE.Vector3(sy * Math.cos(pitch), Math.sin(pitch), cy * Math.cos(pitch));
    let cabina = false;
    if (primera) { camera.position.copy(ojo).addScaledVector(mira, 0.15); }
    else {   // tercera persona: detrás y arriba del operario; se acerca si un rack tapa la cámara
      // cerca: detrás del operario (se acerca si un rack tapa); lejos: sube por encima de los racks y mira al operario desde arriba
      const alto = (d) => ye + AO + 0.6 - Math.sin(pitch) * d * 0.6 + Math.max(0, d - 4) * 1.3;
      let d = dist;
      if (alto(d)<y+10) for(let q=.35;q<=dist+.15;q+=.15) {
        if (obs.choca(x-sy*q,z-cy*q,arriba)) { d=Math.max(.28,q-.18); break; }
      }
      // Recortar de inmediato al acercarse a un rack; recuperar la distancia suavemente.
      camDist = Math.min(d,camDist+(d-camDist)*(1-Math.exp(-5*dt))); d=camDist;
      cabina = !!u.horq && d < 2.2;   // de frente al rack no cabe la cámara detrás: se pasa a la vista del conductor, con mástil, horquillas y carga a la vista
      if (cabina) camera.position.set(x + sy * (u.plataforma ? 0.75 : 0.2), ojo.y, z + cy * (u.plataforma ? 0.75 : 0.2)); else
      camera.position.set(x - sy * d, Math.min(alto(d), techo - 0.35), z - cy * d);   // bajo el mezanine la cámara no atraviesa la placa
    }
    camera.lookAt(primera || cabina ? camera.position.clone().addScaledVector(mira, 10) : ojo.clone().addScaledVector(mira, Math.max(2, 10 - dist)).setY(ojo.y + mira.y * Math.max(2, 10 - dist) - Math.min(1.6, dist * 0.2)));   // mira un poco más abajo: el personaje queda por encima del HUD
    // dónde está: el módulo más cercano
    let mejor = null, dm = Infinity;
    for (const c of obs.cerca(x, z, 4, arriba)) { if (c.columna) continue; const ddx = Math.max(c.x0 - x, 0, x - c.x1), ddz = Math.max(c.z0 - z, 0, z - c.z1), d2 = ddx * ddx + ddz * ddz; if (d2 < dm) { dm = d2; mejor = c; } }
    const tn = obs.enTunel(x, z), ref = tn || (mejor && dm < 16 ? mejor : null);
    const piso = enEscalera ? 'Escalera · ' : arriba ? 'Mezanine · ' : '', txt = piso + (ref ? `${tn ? 'Túnel · ' : ''}Área ${ref.area} · Rack ${String(ref.rack).padStart(2, '0')} · Módulo ${String(ref.mod).padStart(2, '0')}` : 'Zona libre');
    const txt2 = U0.vuela ? txt + ` · altura ${Math.round(alt)} m (Espacio sube · C baja)` : txt;
    if (txt2 !== ultimoDonde) { donde.textContent = txt2; ultimoDonde = txt2; rotular?.(); }
    if (false) { donde.textContent = txt; ultimoDonde = txt; rotular?.(); }
    alCuadro?.(x, y, z, dt, parq, !!(u.vehiculo || u.empuja));
    renderer.render(scene, camera);
    raf = requestAnimationFrame(cuadro);
  }

  function entrar() {
    window.addEventListener('blur',reposo); document.addEventListener('focusin',enfocar);
    if(tactil) {
      cont.append(pad);
      canvas.addEventListener('pointerdown',tocar);
      canvas.addEventListener('pointermove',mirar);
      canvas.addEventListener('lostpointercapture',soltarMirada);
    }
    activo = true; controls.enabled = false; camera.near = 0.05; camera.updateProjectionMatrix();
    scene.add(op, marcas, haz, marca, migas, faro); cont.appendChild(hud); cont.appendChild(retic); izq.append(mini); cont.appendChild(izq);   /* leyenda y mapa en una columna a la izquierda: abajo al centro tapaban al personaje */
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false, capture: true }); hud.querySelector('.hud-salir').onclick = salir;
    window.addEventListener('keydown', onKey, true); window.addEventListener('keyup', onKey, true);
    document.addEventListener('mousemove', onMouse); renderer.domElement.addEventListener('click', onClick);
    document.activeElement?.blur?.(); renderer.domElement.focus({ preventScroll: true }); ayuda.hidden = localStorage.getItem('cedi.ayuda') !== '1';   // los controles se despliegan con su botón (o H); cerrados por defecto   // la ayuda se ve al entrar y se oculta sola
    raf = requestAnimationFrame(cuadro);
  }
  function salir() {
    if (!activo) return; activo = false; cancelAnimationFrame(raf);
    window.removeEventListener('blur',reposo); document.removeEventListener('focusin',enfocar); pad.remove(); clearTimeout(avisar.t);
    canvas.removeEventListener('pointerdown',tocar);
    canvas.removeEventListener('pointermove',mirar);
    canvas.removeEventListener('lostpointercapture',soltarMirada);
    if (document.pointerLockElement) document.exitPointerLock();
    window.removeEventListener('keydown', onKey, true); window.removeEventListener('keyup', onKey, true);
    document.removeEventListener('mousemove', onMouse); renderer.domElement.removeEventListener('click', onClick);
    renderer.domElement.removeEventListener('wheel', onWheel, { capture: true });
    scene.remove(marcas, haz, marca, migas, faro); for (const q of parq) { scene.remove(q.f); liberar(q.f); } liberar(migas); liberar(faro); izq.remove(); marcas.geometry.dispose(); marcas.material.dispose(); haz.geometry.dispose(); haz.material.dispose(); marca.material.dispose();
    scene.remove(op); op.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); hud.remove(); retic.remove();
    // la vista general queda mirando donde terminó el recorrido
    controls.target.set(x, 0, z); camera.position.set(x - Math.sin(yaw) * 25, 30, z - Math.cos(yaw) * 25); camera.near = previo.near; camera.updateProjectionMatrix();
    controls.enabled = true; controls.update(); alSalir?.();
  }
  entrar();
  return { salir, get activo() { return activo; }, posicion: () => [x, z], rayo, maniobra, avisar, personaje: (t) => {
      if(man || lleva?.() || elev>.4){avisar('Termine la maniobra, deposite la carga y baje el equipo.');return false;}
      if(medidasEquipo[t] && (arriba || enEscalera || !cabeEquipo(obs,t,x,z,yaw))){avisar('Busque una zona libre en planta baja.');return false;}
      poner(t);op.visible=!primera;return true;
    },
    equipo: () => { const u = op.userData; return { tipo: tipoAct, palet: !!u.palet, sube: u.sube || 0, plataforma: !!u.plataforma, elev, y, alcance: (u.plataforma ? elev : 0) + 2.3 }; } };
}

// Tráfico ilustrativo. Las rutas se calculan en coordenadas de mundo y nunca escriben en el WMS.
export function pasillosSimulados(obs, parqueados = []) {
  const suelo = obs.cajas.filter(c => !c.arriba);
  const bloques = [...suelo, ...obs.tuneles, ...parqueados.map(q =>
    ({x0:q.x-2.3,x1:q.x+2.3,z0:q.z-2.3,z1:q.z+2.3}))];
  const filas = new Map(), candidatas = [];
  for (const c of suelo) {
    if (c.columna || c.rack == null) continue;
    const k = c.area + ':' + c.rack;
    if (!filas.has(k)) filas.set(k, {...c});
    const b = filas.get(k);
    for (const eje of ['x','z']) {
      b[eje+'0'] = Math.min(b[eje+'0'], c[eje+'0']);
      b[eje+'1'] = Math.max(b[eje+'1'], c[eje+'1']);
    }
  }
  // Reservar un corredor completo incluyendo horquillas y contrapeso.
  const margen = 1.36;
  for (const b of filas.values()) {
    const horizontal = b.x1-b.x0 >= b.z1-b.z0;
    const a = horizontal ? 'x' : 'z', p = horizontal ? 'z' : 'x';
    const inicio = b[a+'0']-1, fin = b[a+'1']+1;
    if (fin-inicio < 7) continue;
    const vecinos = bloques.filter(c => c[a+'1'] >= inicio && c[a+'0'] <= fin &&
      c[p+'1'] >= b[p+'0']-4 && c[p+'0'] <= b[p+'1']+4);
    for (const signo of [-1,1]) {
      const borde = b[p+(signo>0?'1':'0')];
      let distancia = 3.2;
      for (const c of vecinos) {
        const hueco = signo*(c[p+(signo>0?'0':'1')]-borde);
        if (hueco>0 && c[a+'1']>inicio+1 && c[a+'0']<fin-1) distancia = Math.min(distancia,hueco);
      }
      const carril = borde + signo*Math.max(1.4,distancia/2);
      const cortes = vecinos.filter(c=>c[p+'0']<=carril+margen && c[p+'1']>=carril-margen)
        .map(c=>[c[a+'0']-.24,c[a+'1']+.24]).sort((u,v)=>u[0]-v[0]);
      let desde = inicio;
      for (const [hasta,siguiente] of [...cortes,[fin,fin]]) {
        const largo = Math.min(fin,hasta)-desde;
        if (largo>=7) {
          const x = horizontal ? desde : carril, z = horizontal ? carril : desde;
          const dx = horizontal ? 1 : 0, dz = 1-dx;
          candidatas.push({x,z,dx,dz,largo,area:b.area,
            x0:x-margen,x1:x+dx*largo+margen,z0:z-margen,z1:z+dz*largo+margen});
        }
        desde = Math.max(desde,siguiente);
      }
    }
  }
  // Una vía por equipo, sin cruces entre rutas. Repartir la flota entre las áreas.
  const rutas = [], usadas = new Set();
  candidatas.sort((a,b)=>b.largo-a.largo);
  for (const repartir of [true,false]) for (const r of candidatas) {
    if (repartir && usadas.has(r.area)) continue;
    if (rutas.some(q=>r.x0<=q.x1 && r.x1>=q.x0 && r.z0<=q.z1 && r.z1>=q.z0)) continue;
    rutas.push(r); usadas.add(r.area);
    if (rutas.length===8) return rutas;
  }
  return rutas;
}

export function crearTrafico(THREE, scene, modelo, estacionados) {
  const obs = obstaculos(modelo);
  const escalera = muelles(modelo)?.escalera;
  if (escalera) {
    const e=escalera, fin=e.tPlaca+e.sg*e.run;
    const t0=Math.min(fin,e.tPlaca), t1=Math.max(fin,e.tPlaca);
    const b=e.eje==='x' ? {x0:t0,x1:t1,z0:e.cMin,z1:e.cMax} : {x0:e.cMin,x1:e.cMax,z0:t0,z1:t1};
    const pts=esquinasMundo(modelo.origenes[e.area],{...b,y0:0,y1:1});
    const xs=pts.map(p=>p[0]), zs=pts.map(p=>p[2]);
    obs.cajas.push({columna:true,x0:Math.min(...xs),x1:Math.max(...xs),z0:Math.min(...zs),z1:Math.max(...zs)});
  }
  const tipos = ['montacargas','estibador_bordo','estibador_pie','apilador','stockpicker','kart','estibador_pie','estibador_bordo'];
  const grupo = new THREE.Group();
  const flota = pasillosSimulados(obs,estacionamiento(obs,estacionados)).map((r,i)=>{
    const tipo = tipos[i], fig = crearPersonaje(THREE,tipo), u = fig.userData;
    const sombra = new THREE.Mesh(new THREE.CircleGeometry(1,20).rotateX(-Math.PI/2),
      new THREE.MeshBasicMaterial({color:0x1a202b,transparent:true,opacity:.23,depthWrite:false}));
    sombra.scale.set(.66,1,1.48); sombra.position.set(0,.024,.55); fig.add(sombra);
    fig.rotation.y = r.dx ? Math.PI/2 : 0;
    const min = 1.4, max = r.largo-2.6;
    const s = min+(max-min)*((.28+i*.37)%1);
    fig.position.set(r.x+r.dx*s,0,r.z+r.dz*s);
    grupo.add(fig);
    return {r,fig,u,min,max,s,dir:1,v:0,fase:0,espera:0,vel:u.vehiculo?1.85:1.04};
  });
  scene.add(grupo);
  function avanzar(dt, jugador, visible) {
    for (const q of flota) {
      const {r,fig,u} = q;
      fig.visible = visible(r.area);
      if (!fig.visible) continue;
      const pos = fig.position;
      const cerca = jugador && ((jugador.y<2.8 && Math.hypot(jugador.x-pos.x,jugador.z-pos.z)<(jugador.equipo?5.1:3.7)) ||
        jugador.parq.some(p=>Math.hypot(p.x-pos.x,p.z-pos.z)<4.7));
      const falta = q.dir>0 ? q.max-q.s : q.s-q.min;
      const objetivo = cerca || q.espera>0 ? 0 : Math.min(q.vel, Math.sqrt(2*Math.max(0,falta)));
      q.v += Math.max(-2.4*dt,Math.min(1.3*dt,objetivo-q.v));
      const paso = q.dir*Math.min(Math.max(0,falta), cerca ? 0 : q.v*dt);
      q.s += paso;
      if (q.espera>0) {
        q.espera = Math.max(0,q.espera-dt);
        if (u.carga)u.carga.visible=q.dir<0;
        if (!q.espera) q.dir *= -1;
      } else if (falta<.004) { q.v=0; q.espera=3; }
      // Girar los equipos manuales alrededor del centro del conjunto operario + carga.
      const centro=u.empuja?(u.palet?1:.47):0;
      const progreso=q.espera>0 ? (1-Math.cos(Math.PI*(1-q.espera/3)))/2 : 0;
      const giro=q.dir===1?progreso:1-progreso;
      fig.rotation.y=(r.dx?Math.PI/2:0)+(u.empuja?Math.PI*giro:0);
      pos.set(r.x+r.dx*(q.s+centro)-Math.sin(fig.rotation.y)*centro,0,r.z+r.dz*(q.s+centro)-Math.cos(fig.rotation.y)*centro);
      for (const w of u.ruedas) w.rotation.x += (u.empuja?Math.abs(paso):paso)/w.userData.r;
      if (u.empuja) {
        q.fase += paso*4.4;
        const a = Math.sin(q.fase)*.45*(cerca?0:Math.min(1,q.v*3));
        u.pi.cad.rotation.x=-a; u.pd.cad.rotation.x=a;
        u.pi.rod.rotation.x=.08+Math.max(0,a); u.pd.rod.rotation.x=.08+Math.max(0,-a);
        u.bi.hom.rotation.x=u.bd.hom.rotation.x=-1.05;
        u.bi.cod.rotation.x=u.bd.cod.rotation.x=-.35;
      }
    }
  }
  return {flota, avanzar, quitar() {
    scene.remove(grupo);
    grupo.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
  }};
}
