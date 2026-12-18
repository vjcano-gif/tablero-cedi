import assert from 'node:assert/strict';
import { necesidadUbicaciones } from '../slotting.js';
// Área 30: canastas de 400 L (2 oro, 2 plata) y 600 L (1 oro, 3 bronce); 2 posiciones de reserva de 1,2 m³
const ubs = [[400, 1], [400, 1], [400, 2], [400, 2], [600, 1], [600, 3], [600, 3], [600, 3]];
const ub = ubs.map(([L, m], u) => ({ u, zona: 'Picking', estiba: 'Canasta', pick: true, enPlano: true, inactiva: false, volCm3: L * 1000, capU: null, q: 0, qi: new Map(), asig: false }));
ub.push({ u: 8, zona: 'Reserva', estiba: 'Estiba', pick: false, enPlano: true, volCm3: 1.2e6, q: 0, qi: new Map() }, { u: 9, zona: 'Reserva', estiba: 'Estiba', pick: false, enPlano: true, volCm3: 1.2e6, q: 0, qi: new Map() });
const med = [...ubs.map(x => x[1]), 0, 0], area = ub.map(() => '30');
const item = (idx, sku) => ({ idx, sku, u_caja: 12, vol_u: 1500, peso_u: 1 });   // caja de 12 u y 18 L
const items = [item(0, 'A1'), item(1, 'A2'), item(2, 'B1'), item(3, 'C1'), item(4, 'S1')];
const art = (idx, abc, media) => ({ idx, abc, media, nuevo: false, qPick: 1, caras: [{ u: 0 }], resU: null, resQ: 0 });
const S = { P: {}, ub, art: [art(0, 'A', 40), art(1, 'A', 80), art(2, 'B', 10), art(3, 'C', 5), art(4, 'S', 0)] };
const E = { items, ubic: { em: [] }, meta: { estados_maestro: [] } }, Q = { med, area };
const P = { diasCaraMin: 3, aprovecha: 60, maxUbicPicking: 3, polA: 20, polB: 30, polC: 45, holgura: 100 };
const R = necesidadUbicaciones(E, S, Q, P), x = R.porArea[0];
const a = (sku) => R.arts.find(t => items[t.i].sku === sku);
// A1: 40 u/día × 3 d = 120 u × 1,5 L = 180 L ÷ 60 % → cabe en 400 L (160 u)
assert.equal(a('A1').uPick, 120); assert.equal(a('A1').val, 400000); assert.equal(a('A1').cap, 160);
// A2: 240 u: 400 L no alcanza (160 u), 600 L sí (240 u)
assert.equal(a('A2').val, 600000); assert.equal(a('A2').n, 1); assert(a('A2').alcanza);
// B1 (30 u) y C1 (15 u): la canasta pequeña; S1 (sin venta) no pide picking
assert.equal(a('B1').val, 400000); assert.equal(a('C1').val, 400000); assert.equal(a('S1'), undefined);
assert.deepEqual(x.req.slice(1), [2, 1, 1]);
// todo se cubre: el C toma bronce de 600 L (no hay bronce de 400) y no se gasta oro
assert.deepEqual(x.faltan.slice(1), [0, 0, 0]);
const fC = R.filas.find(r => r.med === 3 && r.val === 600000); assert.equal(fC.usadas, 1);
// reserva: A1 120 u/día·17 d = 680 u × 1,5 L = 1,02 m³ → 2 posiciones de 1,2 m³ al 60 %
assert.equal(a('A1').uRes, 680); assert.equal(a('A1').nRes, 2);
// con 3 artículos A grandes falta oro de 600 L: el tercero no puede tomar plata ni bronce
S.art.push(art(5, 'A', 80), art(6, 'A', 80)); items.push(item(5, 'A3'), item(6, 'A4'));
const R2 = necesidadUbicaciones(E, S, Q, P);
assert.equal(R2.porArea[0].faltan[1], 2);
// holgura 90 %: 3 de oro de 600 L se vuelven 4
const R3 = necesidadUbicaciones(E, S, Q, { ...P, holgura: 90 });
assert.equal(R3.filas.find(r => r.med === 1 && r.val === 600000).reqH, 4);
// política sin días por clase: usa los días objetivo de Parámetros
const R4 = necesidadUbicaciones(E, S, Q, { ...P, polA: 0, diasObjetivo: 10 });
assert.equal(R4.arts.find(t => items[t.i].sku === 'A1').uRes, 280);
// artículo sin cara ni reserva pero con stock en el plano: toma el área de esa ubicación; sin ninguna, se dimensiona con todas las áreas
const sinCara = { idx: 7, abc: 'B', media: 2, nuevo: false, qPick: 0, caras: [], resU: null, resQ: 0 };
items.push(item(7, 'B9')); S.art.push(sinCara);
E.det = { u: [3], i: [7] }; E.detPorItem = []; E.detPorItem[7] = [0];
let R6 = necesidadUbicaciones(E, S, Q, P), b9 = R6.arts.find(t => items[t.i].sku === 'B9');
assert.equal(b9.area, '30'); assert.equal(b9.val, 400000);
E.detPorItem[7] = [];
R6 = necesidadUbicaciones(E, S, Q, P); b9 = R6.arts.find(t => items[t.i].sku === 'B9');
assert.equal(b9.area, 'Sin ubicación hoy'); assert.equal(b9.val, 400000); assert.equal(R6.tot.sinDato, 0);
console.log('necesidad de ubicaciones: ok');
// integración con el motor real: archivos → construir → slotting → necesidad
import { construir } from '../motor.js';
import { calcularSlotting, calidadSlotting } from '../slotting.js';
const archivo = (cols, rows) => [{ file: new File([[cols, ...rows].join('\n') + '\n'], 't.csv'), conf: { mapeo: Object.fromEntries(cols.split(',').map((k, i) => [k, i])) } }];
const dias = Array.from({ length: 91 }, (_, i) => new Date(Date.UTC(2026, 6, i + 1)).toISOString().slice(0, 10));
const data = {
  inventario: archivo('sku,ubic,qty,estado', ['001,3001010101,30,DISP', '001,3002010101,500,DISP', '002,3001020101,10,DISP']),
  maestro: archivo('cod,zona_rec,alto,largo,ancho,estado_m', ['3001010101,Picking,40,60,50,Activo', '3001020101,Picking,40,60,50,Activo', '3001030101,Picking,80,60,50,Activo', '3002010101,Reserva,120,120,100,Activo']),
  articulos: archivo('sku,vol_u,peso_u,u_caja', ['001,1000,1,6', '002,1000,1,6']),
  salidas: archivo('fecha,sku,qty', dias.flatMap(f => [f + ',001,10', f + ',002,1'])) };
const { paquete: E2 } = await construir(data, { estadosDisponibles: [], areasNoVendibles: [] });
E2.items = E2.items.sku.map((_, idx) => ({ idx, ...Object.fromEntries(Object.entries(E2.items).map(([k, v]) => [k, v[idx]])) }));
E2.detPorItem = E2.items.map(({ idx }) => E2.det.i.flatMap((i, d) => idx === i ? [d] : []));
E2.detPorUbic = E2.ubic.cod.map((_, u) => E2.det.u.flatMap((x, d) => x === u ? [d] : []));
E2.idxUbic = new Map(E2.ubic.cod.map((x, i) => [x, i]));
const S2 = calcularSlotting(E2), Q2 = calidadSlotting(E2, S2, u => ({ clase: u === 2 ? 1 : 2, d: 10 }));
const R5 = necesidadUbicaciones(E2, S2, Q2, { diasObjetivo: 30 });
console.log(R5.porArea, R5.filas, R5.arts.map(x => [E2.items[x.i].sku, x.abc, x.uPick, x.val, x.n, x.nRes]));
assert(R5.arts.length >= 1 && R5.filas.length >= 1);
assert(R5.arts.every(x => x.val != null), 'todos se dimensionan con las medidas de la ubicación');
console.log('integración: ok');
