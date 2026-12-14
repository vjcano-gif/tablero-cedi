// Conteo dirigido por usuario. Datos de referencia de solo lectura.
const clave=(l,s)=>JSON.stringify([l,s]);
export function conteo(E,modo='auto') {
  const c={paso:'ubic',u:null,l:'',sku:'',modo,esperado:new Map(),leido:new Map(),lpn:new Set(),vistos:new Set()};
  const error=m=>{throw Error(m)};
  function leer(valor) {
    const v=String(valor??'').trim();
    if(!v) error('Falta la lectura');
    if(c.paso==='ubic'){
      const u=E.idxUbic.get(v) ?? (/^\d\d(-\d\d){4}$/.test(v)?E.idxUbic.get(v.replaceAll('-','')):undefined);
      if(u==null) error('Ubicación desconocida');
      const ds=E.detPorUbic[u].filter(d=>E.det.q[d]>0);
      const reserva=E.ubic.seguimiento?.[u]!=null ? !!E.ubic.seguimiento[u] : E.meta.zonas[E.ubic.zo[u]]==='Reserva';
      const tipo=modo==='auto' ? (reserva?'detalle':'unidad'):modo;
      if(!['unidad','cada'].includes(tipo) && ds.some(d=>!E.det.l?.[d])) error('Faltan iLPN en la fuente. Valide el archivo de reserva.');
      c.u=u; c.modo=tipo;
      for(const d of ds){
        const sku=E.items[E.det.i[d]].sku,l=['unidad','cada'].includes(tipo)?'':E.det.l[d], k=clave(l,sku);
        if(l)c.lpn.add(l);
        c.esperado.set(k,(c.esperado.get(k)||0)+E.det.q[d]);
      }
      c.paso=['unidad','cada'].includes(tipo)?'art':tipo==='numero'?'numero':'lpn';
    }else if(c.paso==='numero'){
      if(!/^\d+$/.test(v)||!Number.isSafeInteger(+v)) error('Ingrese un número entero');
      if(+v!==c.lpn.size){c.modo='placas';c.paso='lpn';return 'Diferencia en cantidad. Verifique cada iLPN.'}
      c.paso='fin'; c.numero=+v;
    }else if(c.paso==='lpn'){
      if(!c.lpn.has(v)){
        if(E.idxUbic.has(v)||E.items.some(it=>it.sku===v||it.ean===v))error('Lea la placa iLPN, no la ubicación ni el artículo');
        if(c.modo!=='placas'||E.det.l?.includes(v))error('iLPN ajeno o nuevo. Verifique con el supervisor.');
        if(c.vistos.has(v))error('iLPN ya registrado');
        c.l=v;c.nuevo=true;c.vistos.add(v);c.paso='art';
        return 'Nuevo iLPN · Verifique la placa y capture el contenido';
      }
      if(c.vistos.has(v)) error('iLPN ya registrado');
      c.l=v;c.vistos.add(v);
      if(c.modo==='detalle') c.paso='art';
    }else if(c.paso==='art'){
      const candidatos=new Set((c.nuevo?E.items:E.detPorUbic[c.u].filter(d=>!c.l||E.det.l[d]===c.l).map(d=>E.items[E.det.i[d]])).filter(it=>it.sku===v||it.ean===v).map(it=>it.sku));
      if(candidatos.size>1)error('Código ambiguo. Verifique el maestro.');
      const sku=[...candidatos][0], k=clave(c.l,sku);
      if(c.nuevo&&!sku)error('Artículo desconocido en el maestro');
      if(c.modo==='cada'&&c.esperado.has(k)){
        const q=(c.leido.get(k)?.q||0)+1;
        c.leido.set(k,{q});return sku+' · '+q+' unidades escaneadas';
      }
      if(!c.nuevo&&!c.esperado.has(k)) error('Artículo ajeno a esta ubicación o iLPN. Verifique la etiqueta.');
      if(c.leido.has(k)) error('SKU ya contado. Ingrese el total en una sola línea.');
      c.sku=sku;c.paso='qty';
    }else if(c.paso==='qty'){
      if(!/^\d+$/.test(v)||!Number.isSafeInteger(+v)) error('Cantidad inválida. Use unidades enteras.');
      if(c.nuevo&&!+v)error('Indique unidades para el nuevo iLPN');c.cantidad=+v;c.paso='atrib';
    }else if(c.paso==='atrib'){
      const campos=v.split('/').map(x=>x.trim());
      if(campos.length>6)error('Se admite el tipo y hasta cinco atributos');
      const atributos=Object.fromEntries(['tipo','A1','A2','A3','A4','A5'].map((nombre,i)=>[nombre,campos[i]||'']));
      c.leido.set(clave(c.l,c.sku),{q:c.cantidad,atributos}); c.sku='';c.paso='art';
    }else error('Conteo cerrado');
    return 'Registrado · '+(c.paso==='atrib'?'Cantidad recibida':v);
  }
  function finLpn(){
    if(c.paso!=='art'||!c.l||![...c.leido.keys()].some(k=>JSON.parse(k)[0]===c.l))error('Falta contar el contenido del iLPN');
    c.nuevo=false;c.l='';c.paso='lpn';
  }
  function cerrar(){
    if(c.paso==='art'&&c.l)error('Finalice el iLPN antes de cerrar');
    if(!['lpn','art','fin'].includes(c.paso)) error('Complete la captura actual');
    const filas=[];
    function fila(lpn,sku,sistema,fisico,atributos=''){
      const delta=fisico-sistema;
      filas.push({lpn,sku,sistema,fisico,delta,atributos,reconteo:Math.abs(delta)*100>sistema*5});
    }
    if(c.modo==='numero')fila('','Total iLPN',c.lpn.size,c.numero);
    else if(c.modo==='placas'){
      for(const l of c.lpn)fila(l,'',1,+c.vistos.has(l));
      for(const [k,p] of c.leido)fila(...JSON.parse(k),0,p.q,p.atributos);
    }
    else for(const [k,q] of c.esperado){const p=c.leido.get(k);fila(...JSON.parse(k),q,p?.q??0,p?.atributos);}
    c.paso='fin';
    return {ubicacion:E.ubic.cod[c.u],modo:c.modo,fecha:new Date().toISOString(),filas,
      estado:filas.some(f=>f.reconteo)?'Reconteo de supervisor':filas.some(f=>f.delta)?'Revisión de supervisor':'Coincide'};
  }
  return {c,leer,cerrar,finLpn};
}

export function instalarRF(E,cont,st,detalle) {
  const panel=document.createElement('section');
  panel.style.cssText='position:absolute;z-index:9;right:8px;top:52px;width:min(302px,94%);max-height:calc(100% - 64px);overflow:auto;border:4px solid #193340;border-radius:15px;background:#f3f7fa;color:#163643;box-shadow:0 9px 28px #09213342;font:13px system-ui';
  panel.hidden=true;
  panel.innerHTML=`<header style="background:#0a2463;color:white;padding:8px;display:flex;align-items:center;justify-content:space-between"><b>WM Mobile · Cycle Count</b><button type="button" data-hide>Ocultar</button></header>
  <div style="padding:10px;display:grid;gap:8px">
  <small>PRÁCTICA LOCAL · Sin ajustes al inventario</small>
  <select aria-label="Método de conteo"><option value="auto">Según zona · automático</option><option value="unidad">Picking · artículo y unidades</option><option value="cada">Picking · cada unidad</option><option value="detalle">Reserva · detalle por iLPN</option><option value="placas">Reserva · escanear iLPN</option><option value="numero">Reserva · cantidad de iLPN</option></select>
  <b data-dir style="overflow-wrap:anywhere"></b><label style="display:grid;gap:5px"><strong></strong><input type="text" autocomplete="off" style="font:600 17px monospace;padding:9px;width:100%;box-sizing:border-box" placeholder="Lectura + Enter"></label>
  <div role="status" style="padding:8px;background:#dfedf1;overflow-wrap:anywhere"></div>
  <div data-actions style="display:flex;flex-wrap:wrap;gap:5px"></div>
  <details><summary>Bitácora de sesión · <span>0</span></summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere;font-size:11px"></pre></details>
  <small>F en recorrido o clic sobre la etiqueta. También admite lector de teclado. Las diferencias superiores al 5 % por línea requieren reconteo. Los atributos quedan como observación.</small></div>`;
  cont.append(panel);
  const get=s=>panel.querySelector(s), input=get('input'), msg=get('[role=status]'),modo=get('select'),acciones=get('[data-actions]');
  const abrir=document.createElement('button');abrir.type='button';abrir.textContent='RF · Conteo';
  abrir.style.cssText='position:absolute;z-index:6;bottom:150px;right:10px;background:#123f53;color:white;border-radius:8px;padding:7px 12px';
  const accesos=document.createElement('div');
  accesos.style.cssText='position:absolute;z-index:6;bottom:150px;right:10px;display:flex;gap:5px';
  abrir.style.position='static';
  accesos.append(abrir);
  if(st.laboratorio){
    const lab=document.createElement('button');lab.type='button';lab.textContent='Laboratorio WMS';
    lab.style.cssText='color:white;background:#007568;border-radius:8px;padding:7px 10px';
    lab.onclick=()=>{panel.hidden=true;st.laboratorio.volver()};
    accesos.append(lab);
  }
  cont.append(accesos);
  const nombres={ubic:'01 · Escanee ubicación',lpn:'Escanee iLPN',numero:'Número de iLPN',art:'Escanee artículo (SKU)',qty:'Cantidad total en unidades',atrib:'Tipo de inventario y atributos 1–5',fin:'Conteo cerrado'};
  let ses=conteo(E),hist=[],confirmar=false,objetivo=null;
  function boton(t,fn){const b=document.createElement('button');b.type='button';b.textContent=t;b.onclick=()=>accion(fn);acciones.append(b);}
  function pintar(){
    const c=ses.c;
    get('strong').textContent=nombres[c.paso];modo.disabled=c.u!=null;
    get('[data-dir]').textContent=[c.u==null?'':E.ubic.cod[c.u],c.l,c.sku].filter(Boolean).join(' · ');
    if(c.u==null && objetivo!=null)get('[data-dir]').textContent='Tarea pendiente · '+E.ubic.cod[objetivo];
    input.hidden=c.paso==='fin';input.inputMode=['qty','numero'].includes(c.paso)?'numeric':'text';
    input.placeholder=c.paso==='atrib'?'Tipo / A1 / A2 / A3 / A4 / A5':'Lectura + Enter';
    acciones.replaceChildren();
    if(c.paso==='ubic' && E.ubic.cp?.some(Boolean))boton('Tomar pendiente',()=>{
      const hechas=new Set([...hist.filter(h=>h.modo).map(h=>h.ubicacion),...(st.laboratorio?.hechas()||[])]);
      const u=E.ubic.cp.findIndex((x,i)=>x&&!hechas.has(E.ubic.cod[i]));
      if(u<0)return 'Sin pendientes en este archivo';
      objetivo=u;return 'Confirme la ubicación indicada con una lectura.';
    });
    if(c.paso!=='fin') boton('Registrar',()=>leer(input.value));
    if(c.paso==='atrib')boton('Sin atributos',()=>leer('Sin atributos'));
    if(['art','qty','atrib','lpn'].includes(c.paso))boton('Novedad',()=>{
      const motivo=prompt('Código observado y motivo para revisión del supervisor',input.value);
      if(!motivo?.trim())return;
      hist.push({ubicacion:E.ubic.cod[c.u],fecha:new Date().toISOString(),estado:'Novedad · '+motivo.trim(),filas:[]});
      mostrarHistorial();return 'Novedad registrada en la bitácora';
    });
    if(c.modo!=='cada'&&c.modo!=='placas'&&c.leido.size && ['art','lpn'].includes(c.paso))boton('Corregir última línea',()=>{
      const k=[...c.leido.keys()].at(-1);const [l,sku]=JSON.parse(k);
      if(c.l && c.l!==l)c.vistos.delete(c.l);
      c.l=l;c.sku=sku;c.paso='qty';c.leido.delete(k);confirmar=false;input.value='';return 'Ingrese la cantidad corregida';
    });
    if(c.paso==='art' && c.l && [...c.leido.keys()].some(k=>JSON.parse(k)[0]===c.l)) boton('Finalizar iLPN',()=>{ses.finLpn();confirmar=false;return 'iLPN cerrado. Escanee el siguiente o finalice el conteo.'});
    if(c.paso==='lpn'||(c.paso==='art'&&!c.l))boton(confirmar?'Confirmar cierre':'Finalizar conteo',()=>{
      if(!confirmar){confirmar=true;return 'Las líneas omitidas se contarán como cero. Confirme para cerrar.'}
      return guardar();
    });
    boton(c.paso==='fin'?'Nueva ubicación':'Reiniciar',()=>{
      if(c.u!=null&&c.paso!=='fin'&&!confirm('¿Descartar esta captura sin guardar?'))return;
      reiniciar();return 'Listo para escanear';
    });
    if(c.paso==='fin' && hist.at(-1)?.filas.some(f=>f.delta))boton('Motivo',()=>{
      const motivo=prompt('Código de motivo del centro de distribución');
      if(motivo?.trim()){hist.at(-1).motivo=motivo.trim();mostrarHistorial();return 'Motivo guardado sin ajustar inventario';}
    });
    if(!st.laboratorio&&c.paso==='fin'&&hist.at(-1)?.estado==='Reconteo de supervisor')boton('Practicar reconteo',()=>{
      const u=c.u;reiniciar();return leer(E.ubic.cod[u]);
    });
    if(st.laboratorio)boton('Laboratorio WMS',()=>{panel.hidden=true;st.laboratorio.volver()});
    if(hist.length)boton('Exportar JSON',()=>{
      const a=document.createElement('a');a.download='Conteos_RF.json';a.href=URL.createObjectURL(new Blob([JSON.stringify(hist,null,2)],{type:'application/json'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
    });
    get('span').textContent=hist.length;
  }
  function guardar(){
    const r=ses.cerrar();r.origen=objetivo!=null?'Select Task':'Mobile Cycle Count';hist.push(r);st.laboratorio?.registrar(r);
    mostrarHistorial();
    return r.estado+' · '+r.filas.filter(f=>f.delta).length+' diferencias';
  }
  function mostrarHistorial(){
    get('pre').textContent=hist.slice(-8).reverse().map(h=>h.ubicacion+' · '+h.estado+(h.motivo?' · '+h.motivo:'')+'\n'+h.filas.map(f=>[f.lpn,f.sku,'Físico '+f.fisico,'Sistema '+f.sistema,'Δ '+f.delta].join(' ')).join('\n')).join('\n');
  }
  function reiniciar(){objetivo=null;ses=conteo(E,modo.value);input.value='';confirmar=false}
  function leer(v){
    confirmar=false;
    if(ses.c.paso==='ubic'){
      const id=E.idxUbic.get(v.trim())??E.idxUbic.get(v.trim().replaceAll('-',''));
      if(id!=null&&st.laboratorio?.bloqueada(id))throw Error('Captura abierta o diferencia en revisión. Consulte Laboratorio WMS.');
      const u=E.idxUbic.get(v.trim())??E.idxUbic.get(v.trim().replaceAll('-',''));
      if(u!=null&&modo.value!=='auto'){
        const reserva=E.ubic.seguimiento?.[u]!=null?!!E.ubic.seguimiento[u]:E.meta.zonas[E.ubic.zo[u]]==='Reserva';
        if(reserva===['unidad','cada'].includes(modo.value))throw Error('Método incompatible con la ubicación');
      }
    }
    if(ses.c.paso==='ubic' && objetivo!=null && String(v).trim()!==E.ubic.cod[objetivo] &&
      !(/^\d\d(-\d\d){4}$/.test(v)&&v.replaceAll('-','')===E.ubic.cod[objetivo]))throw Error('Ubicación distinta de la tarea pendiente');
    const r=ses.leer(v);input.value='';
    if(document.pointerLockElement && ['qty','numero','atrib'].includes(ses.c.paso)){
      document.exitPointerLock();input.focus();
    }
    return ses.c.paso==='fin'?guardar():r;
  }
  function accion(fn){
    try{const t=fn();pintar();msg.style.background='#def3ea';msg.textContent=t||nombres[ses.c.paso];return true}
    catch(e){msg.style.background='#ffe1da';msg.textContent=e.message;input.select();return false}
  }
  input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();accion(()=>leer(input.value))}};
  modo.onchange=()=>accion(()=>{const pendiente=objetivo;reiniciar();objetivo=pendiente;});
  get('[data-hide]').onclick=()=>{panel.hidden=true;input.blur()};
  abrir.onclick=()=>{panel.hidden=false;detalle();pintar();if(!st.caminata?.activo)input.focus();if(!msg.textContent)msg.textContent='Apunte a la etiqueta de ubicación o use el lector.'};
  return {
    tarea(tipo,u){
      if(ses.c.u!=null&&ses.c.paso!=='fin'&&!confirm('¿Reemplazar la captura RF en curso?'))return;
      modo.value=tipo;reiniciar();objetivo=u;msg.textContent='Confirme la ubicación de la tarea';abrir.onclick();
    },
    enCurso(){return ses.c.paso==='fin'?null:ses.c.u},
    meta(){return panel.hidden||objetivo==null||ses.c.paso==='fin'?null:E.ubic.cod[objetivo]},
    get activo(){return !panel.hidden},
    reset(){reiniciar();hist=[];get('pre').textContent='';msg.textContent='';panel.hidden=true},
    leer3D(u,carga){
      return accion(()=>{
        const c=ses.c;
        if(c.paso==='ubic'&&!carga)return leer(E.ubic.cod[u]);
        if(c.nuevo)throw Error('Use el lector para identificar el contenido del nuevo iLPN');
        if(c.u!==u||!carga||!['art','lpn'].includes(c.paso))throw Error('Etiqueta incorrecta. '+nombres[c.paso]);
        const codigos=new Set(E.detPorUbic[u].filter(d=>E.det.q[d]>0&&(!c.l||c.paso==='lpn'||E.det.l[d]===c.l)).map(d=>c.paso==='lpn'?E.det.l[d]:E.items[E.det.i[d]].sku));
        if(codigos.size!==1) throw Error('Carga mixta. Escanee el código individual con el lector.');
        return leer([...codigos][0]);
      });
    },
    aviso(t){msg.style.background='#ffe1da';msg.textContent=t}
  };
}
