import assert from 'node:assert/strict';
import {sesion,ejemplo,movimiento,laboratorio,propuesta} from '../laboratorio.js';
import {conteo} from '../rf.js';
const E=ejemplo(),base=structuredClone(E),s=sesion(E);
function contar(n){
 const t=conteo(E,'unidad');
 for(const v of ['3001010101','ART-101',n,'NORMAL/A/B/C/D/E'])t.leer(v);
 return t.cerrar();
}
s.registrar(contar(19));
assert.equal(s.casos[0].estado,'Revisión de supervisor');
assert.throws(()=>s.resolver(s.casos[0],true,''));
s.resolver(s.casos[0],false,'TEST');
s.registrar(contar(18));
const r=s.casos[0];
assert.throws(()=>s.resolver(r,true,'TEST'));
assert.throws(()=>s.registrar({...contar(19),ubicacion:'otra'},r));
s.registrar(contar(19),r);s.resolver(r,true,'TEST');
assert.throws(()=>s.resolver(r,true,'TEST'));
const l='ILPN-01';
assert.throws(()=>s.condicion('otro','A'));
s.condicion(l,'A');s.condicion(l,'B');
assert.throws(()=>s.condicion(l,'A'));
s.condicion(l,'A',true);assert.deepEqual([...s.condiciones.get(l)],['B']);
s.condicion(l,null,true);assert.equal(s.condiciones.size,0);
const m=movimiento(s);m.leer('Aceptar');assert.throws(()=>m.leer('1'));
for(const v of ['0','0','Liberar','3001010101','ART-101','20','3001030101'])m.leer(v);
assert.equal(m.i,8);assert.throws(()=>m.leer('Aceptar'));
assert.deepEqual(E,base);
const root={querySelector:()=>({classList:{add(){}},focus(){},select(){}})};
globalThis.document={querySelector:()=>root};
globalThis.confirm=()=>true;
laboratorio(null,String,()=>{})();
const click=(a,val)=>root.onclick({target:{closest:()=>({dataset:{a,val}})}});
for(const v of ['3001010101','ART-101','19','/////'])await click('scan',v);
await click('close');assert.match(root.innerHTML,/Revisión de supervisor/);
for(const modo of ['numero','detalle','placas']){
 await click('start',modo);await click('scan','3001020101');
 if(modo==='numero')await click('scan','2');
 else{
 for(const v of ['ILPN-01','ILPN-02']){
 await click('scan',v);
 if(modo==='detalle'){for(const code of ['ART-202',v.endsWith('1')?'8':'12','/////'])await click('scan',code);await click('end')}
 }
 await click('close');
 }
 assert.match(root.innerHTML,/3001020101 · Coincide/);
}
console.log('OK · conteos, reconteo, decisiones, condiciones, movimiento y datos intactos');
const cada=conteo(E,'cada');cada.leer(E.ubic.cod[0]);
for(let k=0;k<20;k++)cada.leer('ART-101');
assert.equal(cada.cerrar().estado,'Coincide');
const nuevo=conteo(E,'placas');nuevo.leer(E.ubic.cod[1]);
assert.throws(()=>nuevo.leer('ART-101'));
assert.throws(()=>nuevo.leer(E.ubic.cod[0]));
E.det.l.push('AJENO');assert.throws(()=>nuevo.leer('AJENO'));E.det.l.pop();
nuevo.leer('LPN-NUEVO');assert.throws(()=>nuevo.leer('SKU-AJENO'));
nuevo.leer('ART-202');assert.throws(()=>nuevo.leer('0'));
nuevo.leer('3');nuevo.leer('/////');nuevo.finLpn();
assert.throws(()=>nuevo.leer('LPN-NUEVO'));
const hallazgo=nuevo.cerrar();assert.equal(hallazgo.filas.at(-1).delta,3);
assert.equal(hallazgo.estado,'Reconteo de supervisor');
laboratorio(null,String,()=>{})();
await click('start','tareas');await click('task','0');await click('scan',E.ubic.cod[2]);
assert.match(root.innerHTML,/Escanee ubicación/);
await click('scan',E.ubic.cod[0]);await click('scan','ART-101');
await click('pause');assert.match(root.innerHTML,/Continue Count/);
await click('resume');assert.match(root.innerHTML,/Unidades contadas/);
await click('scan','20');await click('scan','/////');await click('close');
assert.match(root.innerHTML,/1 pendientes/);assert.doesNotMatch(root.innerHTML,/Sistema 20/);
assert.deepEqual(E,base);
console.log('OK · tarea dirigida, pausa, captura ciega, placa nueva y unidad individual');
const D=ejemplo();D.ubic.pe=[0,0,0];D.ubic.cp=[0,0,0];
const t={tipo:'A_ORO',n:5,de:0,a:2,q:20,i:0};
const traslado=movimiento(s,propuesta(D,t));traslado.leer('Aceptar');assert.equal(traslado.i,3);
assert.throws(()=>traslado.leer(D.ubic.cod[2]));
for(const v of ['Liberar',D.ubic.cod[0],'ART-101','20',D.ubic.cod[2]])traslado.leer(v);
assert.equal(traslado.i,8);
for(const x of [{a:1},{swap:true},{verificarDatos:true},{q:8}])assert.equal(propuesta(D,{...t,...x}),null);
D.ubic.pe[2]=1;assert.equal(propuesta(D,t),null);
console.log('OK · propuesta y restricciones de Forward Move');
