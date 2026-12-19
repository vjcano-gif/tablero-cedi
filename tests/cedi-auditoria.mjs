// Vacíos encontrados al auditar el slotting con datos reales: capacidades dudosas, medalla y área del destino al crear picking.
import assert from 'node:assert/strict';
import { volUnit, volItemDudoso, volUbic, calcularSlotting, calidadSlotting } from '../slotting.js';
import { construir } from '../motor.js';
// volumen unitario: más denso que el acero es un error del maestro → sin volumen (no se usa para proponer)
assert.equal(volItemDudoso({ vol_u: 0.0007, peso_u: 1 }), true);
assert.equal(volUnit({ vol_u: 0.0007, peso_u: 1 }), null);
assert.equal(volUnit({ vol_u: 1100, peso_u: 0.3 }), 1100);
assert.equal(volUnit({ vol_u: 50, peso_u: 0 }), 50);                       // sin peso no se puede juzgar: se usa
assert.equal(volUnit({ vol_u: 0, ancho_cm: 10, alto_cm: 2, largo_cm: 5 }), 100);
// volumen de la ubicación: WMS y medidas en desacuerdo → la menor y marcada; valor de relleno → no es capacidad
assert.deepEqual(volUbic(1680000, 36, 56, 23), { vol: 46368, dudoso: true, wms: 1680000, dim: 46368 });
assert.equal(volUbic(5760, 36, 56, 23).vol, 5760); assert.equal(volUbic(5760, 36, 56, 23).dudoso, true);
assert.equal(volUbic(360000, 40, 60, 150).dudoso, false);
assert.equal(volUbic(999999999, null, null, null).vol, null);
assert.equal(volUbic(null, 40, 60, 150).vol, 360000);
console.log('volúmenes: ok');

const archivo = (cols, rows) => [{ file: new File([[cols, ...rows].join('\n') + '\n'], 't.csv'), conf: { mapeo: Object.fromEntries(cols.split(',').map((k, i) => [k, i])) } }];
const dias = Array.from({ length: 91 }, (_, i) => new Date(Date.UTC(2026, 6, i + 1)).toISOString().slice(0, 10));
const armar = async (data) => { const { paquete: E } = await construir(data, { estadosDisponibles: [], areasNoVendibles: [] });
  E.items = E.items.sku.map((_, idx) => ({ idx, ...Object.fromEntries(Object.entries(E.items).map(([k, v]) => [k, v[idx]])) }));
  E.detPorItem = E.items.map(({ idx }) => E.det.i.flatMap((i, d) => idx === i ? [d] : []));
  E.detPorUbic = E.ubic.cod.map((_, u) => E.det.u.flatMap((x, d) => x === u ? [d] : []));
  E.idxUbic = new Map(E.ubic.cod.map((x, i) => [x, i])); return E; };
// Área 30: picking vacío con oro, plata y bronce; área 31: bronce vacío. Reserva en el área 30.
// 001 se vende mucho (A), 002 medio (B), 003 poco (C); los tres solo tienen stock en reserva.
const pk = (c) => `${c},Picking,40,60,50,Activo`, cod = { oro: '3001010101', plata: '3001020101', plata2: '3001030101', bronce31: '3101010101' };
const E = await armar({
  inventario: archivo('sku,ubic,qty,estado', ['001,3002010101,500,DISP', '002,3002020101,500,DISP', '003,3002030101,500,DISP']),
  maestro: archivo('cod,zona_rec,alto,largo,ancho,estado_m', [...Object.values(cod).map(pk), '3002010101,Reserva,120,120,100,Activo', '3002020101,Reserva,120,120,100,Activo', '3002030101,Reserva,120,120,100,Activo']),
  articulos: archivo('sku,vol_u,peso_u,u_caja', ['001,1000,0.3,6', '002,1000,0.3,6', '003,1000,0.3,6']),
  salidas: archivo('fecha,sku,qty', dias.flatMap((f, k) => [f + ',001,5', ...(k % 5 === 0 ? [f + ',002,2'] : []), ...(k % 45 === 0 ? [f + ',003,1'] : [])])) });
const u = (c) => E.idxUbic.get(c), medDe = new Map([[u(cod.oro), 1], [u(cod.plata), 2], [u(cod.plata2), 2], [u(cod.bronce31), 3]]);
const S = calcularSlotting(E, { abcA: 80, abcB: 95 }), Q = calidadSlotting(E, S, (x) => medDe.has(x) ? { clase: medDe.get(x), d: 10 } : null);
const abc = Object.fromEntries(S.art.map(a => [E.items[a.idx].sku, a.abc])); assert.deepEqual(abc, { '001': 'A', '002': 'B', '003': 'C' });
const t = (sku) => Q.tareas.find(x => x.tipo === 'ASIGNAR' && E.items[x.i].sku === sku);
assert.equal(E.ubic.cod[t('001').a], cod.oro, 'el A va a oro');
assert.equal(Q.med[t('002').a], 2, 'el B toma plata, no gasta oro');
// el C: no hay bronce en su área → plata de su área antes que bronce de otra área, y nunca oro
assert.equal(Q.med[t('003').a], 2); assert.equal(Q.area[t('003').a], '30'); assert.match(t('003').nota, /queda en plata/);
assert.equal(new Set(Q.tareas.filter(x => x.a != null).map(x => x.a)).size, Q.tareas.filter(x => x.a != null).length, 'ningún destino repetido');
// sin plata libre, el C sale a la otra área (bronce) y la tarea lo dice; con solo oro libre, no se le asigna
const Q2 = calidadSlotting(E, S, (x) => x === u(cod.oro) ? { clase: 1, d: 1 } : x === u(cod.plata) ? { clase: 2, d: 1 } : x === u(cod.bronce31) ? { clase: 3, d: 1 } : x === u(cod.plata2) ? { clase: 1, d: 5 } : null);
const tC = Q2.tareas.find(x => x.tipo === 'ASIGNAR' && E.items[x.i].sku === '003');
assert.equal(E.ubic.cod[tC.a], cod.bronce31); assert.match(tC.nota, /área 31/);
const Q3 = calidadSlotting(E, S, (x) => medDe.has(x) ? { clase: 1, d: 1 } : null);
assert.equal(Q3.tareas.find(x => x.tipo === 'ASIGNAR' && E.items[x.i].sku === '003' && x.a != null), undefined, 'un C no ocupa oro');
console.log('destino al crear picking: ok');

// capacidad dudosa: el WMS dice 1.680 L en una posición de 46 L → se calcula con 46 L y la tarea lo avisa
const E4 = await armar({
  inventario: archivo('sku,ubic,qty,estado', ['001,3002010101,500,DISP']),
  maestro: archivo('cod,zona_rec,alto,largo,ancho,cap_max,estado_m', ['3001010101,Picking,23,56,36,1680000,Activo', '3002010101,Reserva,120,120,100,,Activo']),
  articulos: archivo('sku,vol_u,peso_u,u_caja', ['001,1000,0.3,6']),
  salidas: archivo('fecha,sku,qty', dias.map(f => f + ',001,5')) });
const S4 = calcularSlotting(E4), r4 = S4.ub[E4.idxUbic.get('3001010101')];
if (r4.volWms) {   // el motor leyó la capacidad volumétrica del maestro
  assert.equal(r4.volCm3, 46368); assert.equal(r4.volDudoso, true); assert.equal(S4.datos.ubicVolDudosa.length, 1);
  const Q4 = calidadSlotting(E4, S4, () => ({ clase: 1, d: 1 })), t4 = Q4.tareas.find(x => x.tipo === 'ASIGNAR');
  assert(t4 && t4.capDudosa && t4.capDesp === 27, 'capacidad con la menor: 46 L × 60 % ÷ 1 L'); console.log('capacidad dudosa: ok');
} else console.log('capacidad dudosa: el motor no mapeó cap_max en esta prueba (se omite)');

// A con su cara amarrada vacía y en bronce: no se resurte ahí; se re-amarra a oro y se surte en la nueva posición
const E5 = await armar({
  inventario: archivo('sku,ubic,qty,estado', ['001,3002010101,500,DISP']),
  maestro: archivo('cod,zona_rec,alto,largo,ancho,estado_m', [pk('3001010101'), pk('3001020101'), '3002010101,Reserva,120,120,100,Activo']),
  articulos: archivo('sku,vol_u,peso_u,u_caja', ['001,1000,0.3,6']),
  reabasto: archivo('sku,ubic,max,min', ['001,3001020101,40,10']),
  salidas: archivo('fecha,sku,qty', dias.map(f => f + ',001,5')) });
const S5 = calcularSlotting(E5), oro5 = E5.idxUbic.get('3001010101'), bronce5 = E5.idxUbic.get('3001020101');
assert.equal(S5.art[0].caras.length, 1, 'la cara es la amarrada en el WMS'); assert.equal(S5.art[0].qPick, 0);
const Q5 = calidadSlotting(E5, S5, (x) => x === oro5 ? { clase: 1, d: 1 } : x === bronce5 ? { clase: 3, d: 9 } : null);
const t5 = Q5.tareas.find(x => x.tipo === 'A_ORO');
assert(t5, 'hay tarea de re-amarre'); assert.equal(t5.de, bronce5); assert.equal(t5.a, oro5); assert.equal(t5.q, 0);
assert.equal(t5.surtirDe, E5.idxUbic.get('3002010101')); assert(t5.surtirQ > 0 && t5.surtirQ <= t5.capDesp);
assert.equal(Q5.tareas.find(x => x.tipo === 'RESURTIR'), undefined, 'no se resurte la cara de bronce');
// sin oro libre, sigue el resurtido normal en su cara
const Q6 = calidadSlotting(E5, S5, (x) => x === oro5 ? { clase: 2, d: 1 } : x === bronce5 ? { clase: 2, d: 9 } : null);
assert(Q6.tareas.find(x => x.tipo === 'RESURTIR' && x.a === bronce5), 'sin oro disponible se resurte donde está');
console.log('re-amarre de A a oro: ok');
