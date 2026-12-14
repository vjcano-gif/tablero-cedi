import {conteo} from './rf.js';

export function ejemplo(){
  const cod=['3001010101','3001020101','3001030101'];
  return {ubic:{cod,seguimiento:[0,1,0],cp:[1,1,0]},idxUbic:new Map(cod.map((x,i)=>[x,i])),
    items:[{sku:'ART-101'},{sku:'ART-202'}],detPorUbic:[[0],[1,2],[]],
    det:{u:[0,1,1],l:['','ILPN-01','ILPN-02'],q:[20,8,12],i:[0,1,1]}};
}

export function sesion(E){
  const casos=[], eventos=[], condiciones=new Map(), placas=new Map();
  E.det.l?.forEach((l,d)=>{if(l && E.det.q[d]>0)placas.set(l,E.det.u[d])});
  const log=(accion,datos)=>eventos.push({fecha:new Date().toISOString(),accion,...datos});
  function registrar(r,caso){
    if(caso && (caso.estado!=='Reconteo de supervisor'||caso.ubicacion!==r.ubicacion||caso.modo!==r.modo))throw Error('Reconteo incompatible');
    if(!caso){caso={ubicacion:r.ubicacion,modo:r.modo,inicial:r,estado:r.estado};casos.unshift(caso)}
    else {caso.segundo=r;caso.estado='Revisión de supervisor'}
    log(caso.segundo?'Reconteo':'Conteo',{resultado:r});
    return caso.estado;
  }
  function resolver(caso,aprobar,motivo){
    if(caso.estado!=='Revisión de supervisor'||!motivo.trim())throw Error('Complete el reconteo requerido e indique el motivo');
    caso.estado=aprobar?'Aprobado en práctica':'Rechazado en práctica';
    caso.motivo=motivo.trim();
    log(caso.estado,{ubicacion:caso.ubicacion,motivo:caso.motivo,referencia:caso.inicial.fecha});
  }
  function condicion(l,c,quitar=false){
    if(!placas.has(l))throw Error('iLPN desconocido');
    const set=condiciones.get(l)||new Set();
    if(quitar){
      if(!set.size||c!==null&&!set.has(c))throw Error('Condición no aplicada');
      if(c===null)set.clear();else set.delete(c);
    }else{
      if(!c?.trim()||set.has(c))throw Error('Código vacío o ya asignado');
      set.add(c);
    }
    if(set.size)condiciones.set(l,set);else condiciones.delete(l);
    log(quitar?'Retiro':'Asignación',{ilpn:l,codigo:c,activas:[...set]});
  }
  return {casos,eventos,condiciones,placas,registrar,resolver,condicion,log};
}

// Ejercicio aislado de un movimiento simple. No se informa a Inventory.
export function movimiento(s){
  const pasos=['Aceptar propuesta','To Be Picked','To Be Filled','Liberar tarea','Ubicación origen','Artículo','Unidades','Ubicación destino'];
  let i=0;
  function leer(v){
    if(i>=pasos.length)throw Error('Tarea terminada');
    if(i===1||i===2){
      if(v!=='0')throw Error('Asignación diferida. Complete la actividad pendiente antes de liberar.');
    }else if(v!==['Aceptar','','','Liberar','3001010101','ART-101','20','3001030101'][i])throw Error('La lectura no coincide con la tarea');
    s.log('Forward Move',{paso:pasos[i],valor:v});i++;
  }
  return {pasos,leer,get i(){return i}};
}

const opciones={unidad:'Picking · unidades',numero:'Reserva · número de iLPN',placas:'Reserva · escanear iLPN',detalle:'Reserva · detalle por iLPN',alta:'Asignar condición',baja:'Retirar condición',mov:'Slotting · Forward Move',control:'Control de inventario'};
const nombres={ubic:'Escanee ubicación',art:'Escanee SKU o EAN',qty:'Unidades contadas',numero:'Cantidad de iLPN',atrib:'Atributos del artículo',lpn:'Escanee iLPN'};
export function laboratorio(datos,esc,ir){
  const E=datos||ejemplo(),s=sesion(E),root=document.querySelector('#v-laboratorio');
  const reserva=u=>E.ubic.seguimiento?.[u]!=null?!!E.ubic.seguimiento[u]:E.meta.zonas[E.ubic.zo[u]]==='Reserva';
  let modo,tx,caso,objetivo,codigo,placa,mov,msg='',error=false;
  function iniciar(m,r=null){
    modo=m;caso=r;codigo=placa='';msg='';error=false;
    tx=['unidad','numero','placas','detalle'].includes(m)?conteo(E,m):null;
    mov=m==='mov'?movimiento(s):null;
    objetivo=r?E.idxUbic.get(r.ubicacion):null;
    if(tx&&!r){
      const apta=u=>reserva(u)===(m!=='unidad')&&E.detPorUbic[u].some(d=>E.det.q[d]>0);
      const p=E.ubic.cp?.findIndex((x,u)=>x&&apta(u)&&!s.casos.some(h=>h.ubicacion===E.ubic.cod[u]));
      objetivo=p>=0?p:E.ubic.cod.findIndex((_,u)=>apta(u));
    }
  }
  iniciar('unidad');
  const btn=(a,t,v='')=>`<button type="button" data-a="${a}" data-val="${esc(v)}">${esc(t)}</button>`;
  const tag=v=>btn('scan',v,v);
  const entrada=(titulo,numero=false)=>`<form><label>${titulo}<input name="valor" required autocomplete="off" placeholder="Lectura + Enter" ${numero?'inputmode="numeric"':''}></label><button>Registrar</button></form>`;
  function render(){
    const c=tx?.c;
    let pantalla='',guia='',ayuda='',tags=[];
    if(c){
      const u=c.u??objetivo;
      guia=caso?'Reconteo independiente':'Conteo cíclico';
      ayuda='Lea la etiqueta con el lector o pulse un código de práctica. Complete todas las líneas antes de cerrar. Las omitidas cuentan como cero.';
      if(u>=0&&u!=null)pantalla+='<b>'+esc(E.ubic.cod[u])+'</b> · '+(reserva(u)?'Reserva':'Picking');
      if(c.paso==='ubic'){
        if(u>=0&&u!=null)tags=[E.ubic.cod[u]];
        if(!caso)pantalla+='<small>Ubicación sugerida. Puede leer otra de la misma clase.</small>';
      }else{
        pantalla+='<small>'+esc([c.l,c.sku].filter(Boolean).join(' / '))+' · '+c.leido.size+' líneas · '+c.vistos.size+' iLPN</small>';
        if(c.paso==='lpn')tags=[...c.lpn].filter(l=>!c.vistos.has(l));
        if(c.paso==='art')tags=[...c.esperado.keys()].filter(k=>!c.leido.has(k)&&JSON.parse(k)[0]===c.l).map(k=>JSON.parse(k)[1]);
      }
      if(c.paso==='atrib')pantalla+='<form class="atrib">'+['Tipo de inventario','A1','A2','A3','A4','A5'].map((a,i)=>`<label>${a}<input name="a${i}" maxlength="60" pattern="[^/]*"></label>`).join('')+'<button>Guardar atributos</button></form>';
      else pantalla+=entrada(nombres[c.paso],['numero','qty'].includes(c.paso));
      if(c.paso==='art'&&c.l)pantalla+=btn('end','Finalizar iLPN');
      else if(['art','lpn'].includes(c.paso))pantalla+=btn('close','Finalizar conteo');
      if(!datos)ayuda+=' En el ejercicio hay 19 unidades físicas de ART-101 y dos iLPN de ART-202 con 8 y 12 unidades respectivamente.';
      if(datos&&c.paso==='ubic'&&!caso&&objetivo>=0)pantalla+=btn('map','Realizar esta tarea en 3D');
    }else if(modo==='control'){
      guia='Supervisor · práctica';
      ayuda='Toda diferencia se difiere. Si supera el 5 % por línea, primero haga el reconteo. El motivo es el código de su CD. Las decisiones solo quedan en esta sesión.';
      pantalla=s.casos.map((r,i)=>{
        const revisar=r.estado==='Revisión de supervisor';
        return '<article><b>'+esc(r.ubicacion)+' · '+esc(r.estado)+'</b>'+
          [r.inicial,r.segundo].filter(Boolean).map((h,j)=>'<p>'+(j?'Reconteo':'Inicial')+' · '+esc(h.modo)+'</p>'+h.filas.map(f=>esc([f.lpn,f.sku].filter(Boolean).join(' '))+' · Sistema '+f.sistema+' / Físico '+f.fisico+' / Δ '+f.delta+'<br>').join('')).join('')+
          (r.estado==='Reconteo de supervisor'?btn('again','Iniciar reconteo',i):revisar?'<input aria-label="Motivo" placeholder="Código de motivo">'+btn('ok','Aprobar',i)+btn('no','Rechazar',i):esc(r.motivo||''))+'</article>';
      }).join('')||'Aún no hay conteos cerrados.';
    }else if(mov){
      const i=mov.i;
      guia='Forward Move · ejercicio ficticio';
      ayuda='Mover 20 UNIT de ART-101 desde 3001010101 hasta la posición libre 3001030101. Pruebe una actividad pendiente mayor que cero y después simule que terminó ingresando 0.';
      pantalla=['Propuesta','Released · verificar pendientes','Released · verificar pendientes','Ready for Work Release','Pick','Pick','Pick','Putaway','Movimiento completado'][i];
      if(i===0||i===3)pantalla+=tag(i?'Liberar':'Aceptar');
      else if(i<8)pantalla+=entrada(mov.pasos[i],[1,2,6].includes(i));
      if([4,5,7].includes(i))tags=[{4:'3001010101',5:'ART-101',7:'3001030101'}[i]];
    }else{
      guia='Condiciones de iLPN';
      ayuda='Use un código de su CD. La asignación conserva el código para lecturas consecutivas. El retiro muestra solo condiciones aplicadas durante esta práctica.';
      if(modo==='alta'&&!codigo)pantalla=entrada('Código de condición');
      else if(!placa){
        pantalla=esc(codigo)+entrada('Escanee iLPN');
        for(const l of (modo==='alta'?s.placas:s.condiciones).keys()){tags.push(l);if(tags.length===6)break}
      }else pantalla=esc(placa)+'<select aria-label="Condición">'+[...s.condiciones.get(placa)].map(v=>'<option>'+esc(v)+'</option>').join('')+'</select>'+btn('remove','Retirar seleccionada')+btn('all','Retirar todas');
    }
    root.innerHTML=`<div class="lhead"><div><h2>Laboratorio WMS</h2>${datos?'Fuentes locales':'Datos de ejemplo'} · Simulación sin cambios en inventario</div>${btn('export','Exportar bitácora ('+s.eventos.length+')')}</div>
    <div class="lgrid"><div class="lmenu"><small>TRANSACCIONES</small>${Object.entries(opciones).map(([k,t])=>btn('start',t,k)).join('')}</div>
    <div class="lrf"><small>${guia}</small><h3>${opciones[modo]}</h3>${pantalla}<div role="status" class="${error?'bad':''}">${esc(msg)}</div>${modo!=='control'?btn('start','Reiniciar tarea',modo):''}</div>
    <div class="lnote"><b>Guía de práctica</b><p>${ayuda}</p>${tags.length?'<small>ETIQUETAS DE PRÁCTICA</small>'+tags.slice(0,8).map(tag).join(''):''}
    <hr><b>Sesión</b><p>${s.casos.length} conteos · ${s.condiciones.size} iLPN con condiciones</p>${s.eventos.slice(-4).reverse().map(e=>'<p>'+esc([e.accion,e.ilpn,e.codigo,e.resultado?.ubicacion,e.paso].filter(Boolean).join(' · '))+'</p>').join('')}
    <small>Cycle Counting · Condition Code Assignment Process · Slotting ALKO CEREM v1.3</small></div></div>`;
    root.querySelector('[data-val="'+modo+'"]').classList.add('sel');
    root.querySelector('form input')?.focus({preventScroll:true});
  }
  function cerrar(){
    const c=tx.c;
    if(c.modo!=='numero'&&(c.modo==='placas'?c.vistos.size<c.lpn.size:c.leido.size<c.esperado.size)&&!confirm('Faltan lecturas. ¿Cerrar y registrar lo omitido como cero?'))return;
    const estado=s.registrar(tx.cerrar(),caso);iniciar('control');msg=estado;
  }
  function leer(v){
    if(!v)throw Error('Falta la lectura');
    if(tx){
      if(tx.c.paso==='ubic'){
        const u=E.idxUbic.get(v)??E.idxUbic.get(v.replaceAll('-',''));
        if(caso&&u!==objetivo)throw Error('Ubicación distinta de la tarea');
        if(u!=null&&reserva(u)!==(modo!=='unidad'))throw Error('La ubicación requiere otro método de conteo');
      }
      msg=tx.leer(v);
      if(tx.c.paso==='fin')cerrar();
    }else if(mov)mov.leer(v);
    else if(modo==='alta'){
      if(!codigo)codigo=v;else{s.condicion(v,codigo);msg='Asignado · '+v}
    }else if(modo==='baja'){
      if(!s.condiciones.has(v))throw Error('Sin condiciones de práctica para ese iLPN');
      placa=v;
    }
  }
  function ejecutar(fn){
    error=false;msg='';
    try{fn();render()}catch(e){const out=root.querySelector('[role=status]');out.textContent=e.message;out.className='bad';root.querySelector('form input')?.select()}
  }
  root.onsubmit=e=>{
    e.preventDefault();const f=new FormData(e.target);
    ejecutar(()=>leer(f.has('valor')?f.get('valor').trim():[...f.values()].join('/')));
  };
  root.onclick=async e=>{
    const b=e.target.closest('[data-a]');if(!b)return;
    const {a,val:v}=b.dataset;
    if(a==='map'){
      await ir('mapa');datos.mapa.st.rf.tarea(modo,objetivo);return;
    }
    ejecutar(()=>{
      if(a==='start'){
        if(tx?.c.u!=null&&!confirm('¿Descartar la captura en curso?'))return;
        iniciar(v);
      }
      if(a==='scan')leer(v);
      if(a==='end')tx.finLpn();
      if(a==='close')cerrar();
      if(a==='again')iniciar(s.casos[v].modo,s.casos[v]);
      if(a==='ok'||a==='no')s.resolver(s.casos[v],a==='ok',b.parentElement.querySelector('input').value);
      if(a==='remove'||a==='all'){s.condicion(placa,a==='all'?null:root.querySelector('select').value,true);msg='Retiro registrado · '+placa;placa=''}
      if(a==='export'){
        const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([JSON.stringify(s.eventos,null,2)],{type:'application/json'}));link.download='Laboratorio_WMS.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),2000);
      }
    });
  };
  if(datos)datos.mapa.st.laboratorio={registrar:r=>{s.registrar(r);if(tx?.c.u==null&&!caso)iniciar('control')},volver:()=>ir('laboratorio')};
  return render;
}
