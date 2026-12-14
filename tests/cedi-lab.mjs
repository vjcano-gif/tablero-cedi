import assert from 'node:assert/strict';
import {sesion,ejemplo,movimiento,laboratorio} from '../laboratorio.js';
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
