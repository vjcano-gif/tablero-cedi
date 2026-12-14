import {construir} from '../motor.js';
import {calcularSlotting,calidadSlotting,capacidadEn,objetivoWips,compatible} from '../slotting.js';
import {conteo} from '../rf.js';
import assert from 'node:assert/strict';
function archivo(cols,rows){
return [{file:new File([[cols,...rows].join('\n')+'\n'],'test.csv'),conf:{mapeo:Object.fromEntries(cols.split(',').map((k,i)=>[k,i]))}}]}
const data={inventario:archivo('sku,ubic,qty,lpn,estado',['001,3001010101,20,000123,DISP','001,3002010101,40,000456,DISP','002,3002010101,5,000456,DISP']),
maestro:archivo('cod,zona_rec,alto,largo,ancho,estado_m,elegible_slot,zona_slot,uom_slot',['3001010101,Picking,40,60,50,Activo,1,06,UNIT','3002010101,Reserva,120,120,100,Activo,0,04,LPN','3003010101,Picking,50,60,50,Bloqueado,1,06,UNIT','3004010101,Picking,50,60,50,Activo,1,06,UNIT']),
articulos:archivo('sku,vol_u,peso_u,ancho_cm,alto_cm,largo_cm,uom_demanda,grupo_slot,ean',['001,1000,1,10,10,10,UNIT,Llantas,00001','002,1000,1,10,10,10,UNIT,Consumo,00002']),
salidas:archivo('fecha,sku,qty',Array.from({length:91},(_,i)=>new Date(Date.UTC(2026,6,i+1)).toISOString().slice(0,10)+',001,3'))};
const {paquete:E}=await construir(data,{estadosDisponibles:[],areasNoVendibles:[]});
E.items=E.items.sku.map((_,idx)=>({idx,...Object.fromEntries(Object.entries(E.items).map(([k,v])=>[k,v[idx]]))}));
E.detPorItem=E.items.map(({idx})=>E.det.i.flatMap((i,d)=>idx===i?[d]:[]));
E.detPorUbic=E.ubic.cod.map((_,u)=>E.det.u.flatMap((x,d)=>x===u?[d]:[]));
E.idxUbic=new Map(E.ubic.cod.map((x,i)=>[x,i]));
console.log(E.items[0].v84,E.items[0].v90,E.meta.zonas,E.det.l,E.ubic.elegible);
assert.equal(E.items[0].v84,252);assert.equal(E.items[0].v90,270);
const S=calcularSlotting(E),Q=calidadSlotting(E,S,u=>({clase:u===0?3:1,d:10}));
console.log(Q.tareas.map(t=>[t.tipo,t.de,t.a]),S.art[0].ventana);
assert.equal(S.art[0].ventana,84);assert(!Q.tareas.some(t=>t.a===2));
assert.equal(capacidadEn(E,{...S.ub[0],capU:8},E.items[0],20,.6).cap,8);
assert.equal(capacidadEn(E,S.ub[0],{...E.items[0],ancho_cm:200},20,.6).cap,0);
assert(!compatible(E,S.ub[0],{...E.items[0],uom_demanda:'PACK'}));
assert(!compatible(E,S.ub[2],E.items[0]));assert.deepEqual(objetivoWips(E.items[0]),[7,14]);
for(const [q,msg] of [[20,'Coincide'],[19,'Revisión de supervisor'],[18,'Reconteo de supervisor']]){
const s=conteo(E);s.leer('30-01-01-01-01');assert.throws(()=>s.leer('002'));s.leer('001');assert.throws(()=>s.leer(-2));s.leer(q);s.leer('Sin atributos');assert.throws(()=>s.leer('001'));assert.equal(s.cerrar().estado,msg)}
const s=conteo(E);s.leer('3002010101');assert.throws(()=>s.leer('000123'));s.leer('000456');s.leer('001');s.leer(40);s.leer('Normal');s.leer('002');s.leer(5);s.leer('Normal');assert.throws(()=>s.cerrar());s.finLpn();assert.equal(s.cerrar().estado,'Coincide');
const n=conteo(E,'numero');n.leer('3002010101');n.leer(2);assert.equal(n.c.paso,'lpn');n.leer('000456');assert.throws(()=>n.leer('000456'));assert.equal(n.cerrar().estado,'Coincide');
console.log('OK');
const ean=conteo(E);ean.leer('3001010101');ean.leer('00001');assert.equal(ean.c.sku,'001');
const r=conteo(E);r.leer('3002010101');r.leer('000456');r.leer('001');r.leer(40);r.leer('Sin atributos');r.finLpn();assert.equal(r.cerrar().estado,'Reconteo de supervisor');
const check=()=>{const slot=calcularSlotting(E);return calidadSlotting(E,slot,u=>({clase:u===0?3:1,d:10}))};
for(const [campo,valor] of [['cp',1],['pe',1],['seguimiento',1],['elegible',0],['ut',0],['as',1]]){
 const antes=E.ubic[campo][3];E.ubic[campo][3]=valor;assert(!check().tareas.some(t=>t.a===3),campo);E.ubic[campo][3]=antes;
}
const antes=E.items[0].uom_demanda;E.items[0].uom_demanda='PACK';assert(!check().tareas.some(t=>t.i===0&&t.a!=null));E.items[0].uom_demanda=antes;
E.reab={i:[0],u:[3],max:[15],min:[4]};const qs=check();assert(qs.tareas.some(t=>t.a===3&&t.tipo==='RESURTIR'&&t.q===15));
E.det.r[E.det.l.indexOf('000456')]=1;assert(!check().tareas.some(t=>t.i===0&&t.tipo==='RESURTIR'));
console.log('OK verificación de restricciones, EAN, saldos retenidos y resurtido de cara vacía');

E.meta.ventas={disponible:false};for(const it of E.items){it.v90=null;it.l90=null}assert(!check().tareas.some(t=>['SIN_VENTA','LIBERAR'].includes(t.tipo)));
