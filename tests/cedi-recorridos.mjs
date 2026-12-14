import * as T from '../vendor/three.module.min.js';
import {construirModelo} from '../geometria.js';
import {crearTrafico,obstaculos,pasillosSimulados,crearPersonaje} from '../caminar.js';
import assert from 'node:assert/strict';
const datos=[];
for(let rack=1;rack<=18;rack++)for(let mod=1;mod<=14;mod++)for(let n=1;n<=4;n++) datos.push({cod:'30'+String(rack).padStart(2,'0')+String(mod).padStart(2,'0')+'0'+n+'01',w:110,h:130,l:95});
for(const rot of [0,90,180,270]){
const modelo=construirModelo(datos,{areas:{30:{x:10,y:0,z:10,rot,esc:1}}});
const scene=new T.Scene(),obs=obstaculos(modelo),sim=crearTrafico(T,scene,modelo,[]);
console.log(rot,obs.cajas.length,sim.flota.length);
assert.equal(sim.flota.length,8);
for(const {r} of sim.flota)for(const b of obs.cajas)assert(r.x1<b.x0||r.x0>b.x1||r.z1<b.z0||r.z0>b.z1);
let cambios=0;
for(let i=0;i<2000;i++){
 const dir=sim.flota[0].dir;
 sim.avanzar(.05,null,()=>true);
 if(dir!==sim.flota[0].dir)cambios++;
 for(const q of sim.flota)assert(q.s>=q.min-.001&&q.s<=q.max+.001);
}
assert(cambios>=2);
const q=sim.flota[1],s=q.s;
sim.avanzar(.1,{...q.fig.position,parq:[]},()=>true);
assert.equal(q.s,s);
sim.avanzar(.1,null,()=>false);assert(sim.flota.every(q=>!q.fig.visible));
sim.quitar();assert.equal(scene.children.length,0);
}
assert.equal(pasillosSimulados({cajas:[],tuneles:[]}).length,0);
for(const tipo of ['apilador','montacargas','estibador_pie','stockpicker','estibador_bordo','kart']){
const fig=crearPersonaje(T,tipo),bb=new T.Box3().setFromObject(fig);
console.log(tipo,bb.min.toArray().map(x=>x.toFixed(2)),bb.max.toArray().map(x=>x.toFixed(2)));
}
for(const pasillo of [1,1.7,2,3.5]){
const modelo=construirModelo(datos,{pasillo}),obs=obstaculos(modelo);
const rutas=pasillosSimulados(obs);
console.log('ancho',pasillo,'rutas',rutas.length);
for(const r of rutas) for(const b of obs.cajas)assert(r.x1<b.x0||r.x0>b.x1||r.z1<b.z0||r.z0>b.z1);
}
