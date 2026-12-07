// Asistente "Conectar fuentes": guía paso a paso. Cada fuente puede ser uno o varios archivos o una carpeta completa (se unen sus archivos).
// Formatos: CSV, TXT y TSV (delimitados por coma, punto y coma, tabulador o barra) y Excel XLSX, XLSM y XLS. El motor (Web Worker) arma el tablero.
import { CAMPOS, REQUERIDOS, FORMATOS, adivinarMapeo, vista } from './motor.js';
import { guardar, borrarTodo, olvidarCache, bodegaActual, layoutActual } from './datos_local.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const FUENTES = [
  { k: 'inventario', t: 'Inventario por ubicación', req: true, ayuda: 'La existencia del WMS: una fila por artículo y ubicación (o por LPN) con su cantidad. Si el reporte sale en varias partes, escoja la carpeta y se unen.' },
  { k: 'maestro', t: 'Ubicaciones (visualización de ubicaciones del WMS)', req: false, ayuda: 'Todas las ubicaciones, también las vacías: área, medidas (cm), zona de picking o reserva, estado y fecha de conteo. Mejora el gemelo 3D y el slotting. Si su exportación no trae fila de encabezados, ponga 0 en "Fila del encabezado" y elija las columnas por número.' },
  { k: 'articulos', t: 'Artículos / contable', req: false, ayuda: 'Costo, valor, saldos, sublínea, peso y volumen por artículo. Habilita valores en dinero y la capacidad de las posiciones en el slotting.' },
  { k: 'historial', t: 'Historial diario de existencias (DDMRP)', req: false, ayuda: 'Una foto por día de la existencia por artículo, sin ubicaciones: por ejemplo el contable del ERP de cada día. Escoja la carpeta: la fecha sale del nombre de cada archivo (02-12-2026, 2026-12-02…) y se puede corregir. Los días ya leídos se guardan resumidos, así cada actualización solo lee el archivo nuevo.' },
  { k: 'reabasto', t: 'Slotting del WMS (operaciones de reabastecimiento)', req: true, ayuda: 'El slotting que tiene amarrado hoy el WMS: artículo, ubicación fija de picking y máximo / mínimo en unidades. Con él, la pestaña Slotting compara el ideal contra lo que está configurado hoy y usa el máximo como capacidad real de la ubicación.' },
  { k: 'salidas', t: 'Ventas y traslados (salidas)', req: false, ayuda: 'Fecha, artículo y cantidad de lo que sale. Puede ser una carpeta con un archivo por mes. Si traen otras bodegas o motivos, use los filtros. Los CSV de varios GB se leen por partes.' },
];
const NOMBRES = { utilizable: 'Ubicación utilizable / activa (sí/no)', max_u: 'Máximo de unidades', min_u: 'Mínimo de unidades', zona_mov: 'Zona de movimiento', sku: 'Artículo', desc: 'Descripción', ubic: 'Ubicación', area: 'Área', qty: 'Cantidad', estado: 'Estado del inventario', lpn: 'LPN / estiba', recogido: 'Recogido (sí/no)',
  retencion: 'En retención (sí/no)', f_rec: 'Fecha de recepción', f_fifo: 'Fecha FIFO', f_cad: 'Fecha de caducidad', f_mov: 'Último movimiento', est_ubic: 'Estado de la ubicación',
  cod: 'Ubicación', estado_m: 'Estado de la ubicación', alto: 'Alto (cm)', largo: 'Largo / fondo (cm)', ancho: 'Ancho / frente (cm)', acceso: 'Acceso', categoria: 'Tipo de ubicación',
  zona_rec: 'Zona de recogida', f_conteo: 'Fecha de conteo', costo: 'Costo unitario', valor: 'Valor', erp_total: 'Saldo contable', erp_disp: 'Saldo disponible', erp_reserv: 'Saldo reservado',
  erp_restr: 'Saldo restringido', disp: 'Disponible', solic: 'Cantidad solicitada', pedido: 'Número de pedido', cap_max: 'Capacidad máxima (cm³)', cap_tipo: 'Tipo de capacidad', asignada: 'Asignada a un artículo (sí/no)', u_caja: 'Unidades por caja', fecha_dem: 'Fecha de demanda', lt: 'Lead time (días)', moq: 'Lote mínimo', en_orden: 'Órdenes abiertas / en tránsito', sublinea: 'Sublínea / categoría', marca: 'Marca', fam: 'Familia', peso_u: 'Peso unitario', vol_u: 'Volumen unitario', f_alta: 'Fecha de alta', fecha: 'Fecha' };

let worker = null, sec = 0; const pend = new Map();
function llamar(op, args, alAvance) {
  if (!worker) { worker = new Worker(new URL('./motor.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => { const p = pend.get(e.data.id); if (!p) return; if (e.data.avance) return p.av && p.av(e.data.avance);
      pend.delete(e.data.id); e.data.error ? p.mal(new Error(e.data.error)) : p.ok(e.data.ok); }; }
  return new Promise((ok, mal) => { const id = ++sec; pend.set(id, { ok, mal, av: alAvance }); worker.postMessage({ id, op, args }); });
}

const firmaEnc = (enc) => enc.map(c => String(c).trim().toLowerCase()).join('|');
const leerMapeos = (k) => { try { return JSON.parse(localStorage.getItem('cedi.mapeo.' + k) || '{}'); } catch { return {}; } };
const recordarMapeo = (k, enc, conf) => { const o = leerMapeos(k); o[firmaEnc(enc)] = conf; localStorage.setItem('cedi.mapeo.' + k, JSON.stringify(o)); };
const encDe = (a) => vista(a.muestra, a.conf.filaEnc).encabezado;
/** Fecha de una foto de inventario según el nombre del archivo (02-12-2026, 2026-12-02, 02_12_2026, 20261202); si no trae, null. */
export function fechaDeNombre(n) {
  let m = n.match(/(20\d\d)[-_. ]?(\d\d)[-_. ]?(\d\d)/); if (m && +m[2] <= 12 && +m[3] <= 31) return `${m[1]}-${m[2]}-${m[3]}`;
  m = n.match(/(\d\d)[-_. ](\d\d)[-_. ](20\d\d)/); if (m && +m[2] <= 12 && +m[1] <= 31) return `${m[3]}-${m[2]}-${m[1]}`;
  m = n.match(/(\d\d)(\d\d)(20\d\d)/); if (m && +m[2] <= 12 && +m[1] <= 31) return `${m[3]}-${m[2]}-${m[1]}`;
  return null;
}
const isoDe = (ms) => new Date(ms - new Date(ms).getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const faltan = (k, a) => REQUERIDOS[k].filter(c => a.conf.mapeo[c] == null);

export function instalarCarga() {
  const d = document.createElement('dialog'); d.id = 'dlgCarga'; document.body.appendChild(d);
  const st = { paso: 0, archivos: {}, ignorados: {}, corte: '', corteArt: '' };   // archivos[k] = [{ file, muestra, conf, firma }]
  const PASOS = ['Bienvenida', ...FUENTES.map(f => f.t), 'Revisar y procesar'];
  const $msg = (t) => { const m = d.querySelector('#cgMsg'); if (m) m.textContent = t; };

  // ---- tarjeta de mapeo de un archivo; los cambios pasan a los demás archivos de la fuente con los mismos encabezados
  const tarjeta = (k, i, a) => {
    const V = vista(a.muestra, a.conf.filaEnc), enc = V.encabezado, F = faltan(k, a);
    const op = (sel) => `<option value="">—</option>` + enc.map((c, j) => `<option value="${j}" ${String(sel) === String(j) ? 'selected' : ''}>${esc(c)}</option>`).join('');
    const ej = (j) => j === '' || j == null ? '' : V.filas.map(f => f[j]).filter(v => v != null && v !== '').slice(0, 2).map(v => esc(v instanceof Date ? v.toISOString().slice(0, 10) : v)).join(' · ');
    const filtros = k === 'salidas' ? `<div class="nota-mini" style="margin-top:6px">Filtros (opcional): solo las filas cuyo valor en la columna esté en la lista (separados por coma). Ej.: Unidad de negocio = MI_BODEGA · Motivo = VENTA, TRASLADO · Estado = 70 (enviado). En un archivo de estado de pedidos, use la fecha y la cantidad <b>enviadas</b> y filtre por el estado de enviado.</div>
      ${a.conf.mapeo.estado != null ? (() => { const e = a.conf.estados || {}, vistos = [...new Set(V.filas.concat(a.muestra.primeras.slice(a.conf.filaEnc + 1)).map(f => f[a.conf.mapeo.estado]).filter(v => v != null && v !== '').map(String))].sort();
        return `<div class="nota" style="margin-top:6px"><b>Estados del pedido</b> (columna ${esc(enc[a.conf.mapeo.estado])}). Escriba qué valores son cada cosa, separados por coma. Valores vistos en las primeras filas: ${vistos.map(esc).join(', ') || '—'}.
        <div class="rejilla-form"><label>Enviado (cuenta como demanda)<input data-est="enviado" value="${esc((e.enviado || []).join(', '))}" placeholder="ej. 70"></label>
          <label>Pendiente (demanda calificada del DDMRP)<input data-est="pendiente" value="${esc((e.pendiente || []).join(', '))}" placeholder="ej. 20, 30, 40, 60"></label>
          <label>Cancelado (venta no atendida)<input data-est="cancelado" value="${esc((e.cancelado || []).join(', '))}" placeholder="ej. 90, 91"></label></div>
        <span class="nota-mini">Sin estados escritos, todo lo que tenga cantidad enviada cuenta como demanda. Pendiente y cancelado usan lo que falta por enviar (cantidad solicitada − enviada) y la fecha de demanda. No ponga además un filtro por estado: excluiría los pendientes y cancelados.</span></div>`; })() : ''}
      <label class="nota-mini"><input type="checkbox" data-sinrep ${a.conf.sinRepetidas === true ? 'checked' : ''}> Quitar filas repetidas idénticas. Márquela solo si la exportación duplica líneas: en un archivo de pedidos, varias líneas iguales de 1 unidad en el mismo pedido suelen ser unidades reales y quitarlas baja la demanda</label>
      ${[0, 1].map(n => { const f = (a.conf.filtros || [])[n] || {}; return `<div class="rejilla-form"><label>Columna<select data-filtro-col="${n}">${op(f.col)}</select></label><label>Valores<input data-filtro-val="${n}" value="${esc((f.valores || []).join(', '))}"></label></div>`; }).join('')}` : '';
    return `<details class="tarjeta" data-k="${k}" data-i="${i}" style="margin:6px 0" ${i === 0 || F.length ? 'open' : ''}>
      <summary><b>${esc(a.file.webkitRelativePath || a.file.name)}</b> <span class="nota-mini">${(a.file.size / 1e6).toFixed(1)} MB</span>${k === 'historial' ? ` · día <input type="date" data-fecha value="${a.fecha || ''}">` : ''}
        ${F.length ? `<b style="color:#c92a2a"> · falta: ${F.map(c => NOMBRES[c]).join(', ')}</b>` : '<span style="color:#2b8a3e"> · listo</span>'}</summary>
      <div class="fila botones"><label class="nota-mini">Fila del encabezado (0 = no tiene) <input type="number" min="0" max="30" data-enc value="${a.conf.filaEnc + 1}" style="width:56px"></label> <button type="button" data-quitar>Quitar este archivo</button></div>
      <table class="tabla compacta"><thead><tr><th>Campo del tablero</th><th>Columna del archivo</th><th>Ejemplo</th></tr></thead><tbody>
      ${Object.keys(CAMPOS[k]).map(c => `<tr><td>${esc(k === 'salidas' && c === 'estado' ? 'Estado del pedido' : NOMBRES[c] || c)}${REQUERIDOS[k].includes(c) ? ' <b style="color:#c92a2a">*</b>' : ''}</td><td><select data-campo="${c}">${op(a.conf.mapeo[c])}</select></td><td class="nota-mini">${ej(a.conf.mapeo[c])}</td></tr>`).join('')}
      </tbody></table>${filtros}</details>`;
  };
  const propagar = (k, a) => { for (const b of st.archivos[k] || []) if (b !== a && b.firma === a.firma) b.conf = JSON.parse(JSON.stringify(a.conf)); };

  const pasoFuente = (f) => {
    const l = st.archivos[f.k] || [], ign = st.ignorados[f.k] || [];
    return `<h3>${esc(f.t)} ${f.req ? '<b style="color:#c92a2a">· obligatorio</b>' : '<span class="nota-mini">· opcional</span>'}</h3><p class="nota-mini">${esc(f.ayuda)}</p>
      <div class="fila botones"><label class="boton">Escoger archivo(s)<input type="file" data-subir="${f.k}" accept=".csv,.txt,.tsv,.xlsx,.xlsm,.xls" multiple hidden></label>
        <label class="boton">Escoger carpeta<input type="file" data-carpeta="${f.k}" webkitdirectory multiple hidden></label>
        ${l.length ? `<button type="button" data-vaciar="${f.k}">Quitar todos</button>` : ''}</div>
      <p class="nota-mini">Formatos: CSV, TXT o TSV (separados por coma, punto y coma o tabulador) y Excel XLSX, XLSM o XLS. Una carpeta une todos sus archivos (también los de subcarpetas).</p>
      ${ign.length ? `<p class="nota-mini">No se leen (formato distinto): ${ign.slice(0, 8).map(esc).join(', ')}${ign.length > 8 ? ` y ${ign.length - 8} más` : ''}.</p>` : ''}
      ${f.k === 'historial' && l.length ? `<p class="nota-mini"><b>${new Set(l.map(a => a.fecha)).size} días</b>, del ${esc([...l.map(a => a.fecha)].sort()[0])} al ${esc([...l.map(a => a.fecha)].sort().at(-1))}. Varios archivos con la misma fecha se suman.</p>` : ''}
      ${f.k === 'maestro' ? `<div class="rejilla-form"><label>Palabras que identifican zonas de reserva (en la zona de recogida)<input id="cgReserva" value="${esc(localStorage.getItem('cedi.palReserva') ?? 'almacenamiento, reabasto, respaldo, reserva, altura')}"></label></div>
        <p class="nota-mini">Una ubicación cuya zona de recogida tenga alguna de estas palabras es <b>reserva</b> (de ahí se baja con equipo); las demás de picking son <b>picking</b>. Ej.: si lo de alturas lo baja un montacargas, deje “altura”. Después de procesar, en Fuentes y calidad se ve qué quedó en cada zona.</p>` : ''}
      ${f.k === 'salidas' ? `<div class="nota" style="margin-top:8px"><b>Flujos de demanda por prefijo del pedido</b> (opcional): si una parte de la demanda sale de otras áreas, sepárela; cada flujo tiene su propio slotting.
        Una línea por flujo: <code>Nombre: prefijos: áreas</code>. Ej.: <code>Maquila: PET, PEE, PEA: M</code>. Lo que no coincida es el flujo <b>General</b>, en las demás áreas; para darle otro nombre agregue una línea <code>Nombre: *</code> (ej. <code>Almacén: *</code>). Requiere la columna de número de pedido.
        <textarea id="cgFlujos" rows="2" style="width:100%;font-family:monospace">${esc(localStorage.getItem('cedi.flujos') || '')}</textarea></div>` : ''}
      ${l.length > 1 && f.k !== 'historial' ? `<p class="nota-mini"><b>${l.length} archivos</b> se unirán. Los que tienen los mismos encabezados comparten el mapeo: corrija uno y se aplica a todos.</p>` : ''}
      ${l.map((a, i) => tarjeta(f.k, i, a)).join('')}`;
  };
  const resumen = () => FUENTES.map(f => { const l = st.archivos[f.k] || [], mal = l.filter(a => faltan(f.k, a).length);
    return `<tr><td>${esc(f.t)}</td><td>${l.length ? `${l.length} archivo(s) · ${(l.reduce((t, a) => t + a.file.size, 0) / 1e6).toFixed(1)} MB` : (f.req ? '<b style="color:#c92a2a">Falta</b>' : 'Sin conectar')}</td>
      <td>${mal.length ? `<b style="color:#c92a2a">${mal.length} sin campos obligatorios</b>` : l.length ? '<span style="color:#2b8a3e">Listo</span>' : '—'}</td></tr>`; }).join('');
  const listo = () => FUENTES.every(f => !f.req || (st.archivos[f.k] || []).length) && FUENTES.every(f => (st.archivos[f.k] || []).every(a => !faltan(f.k, a).length));

  const pintar = () => {
    const p = st.paso, f = FUENTES[p - 1], ultimo = p === PASOS.length - 1;
    d.innerHTML = `<form method="dialog" class="dlg ancho" style="width:980px">
      <h2>Conectar fuentes · paso ${p + 1} de ${PASOS.length}</h2>
      <ol class="pasos">${PASOS.map((t, i) => `<li class="${i === p ? 'actual' : i < p ? 'hecho' : ''}"><button type="button" data-ir="${i}">${esc(t)}</button></li>`).join('')}</ol>
      ${p === 0 ? `<p>Este tablero arma indicadores de inventario, un gemelo 3D de su bodega y el slotting a partir de <b>sus propios archivos</b>.</p>
        <p class="nota-mini">Los archivos se leen y se procesan <b>en este navegador</b>: no se suben a ningún servidor. El resultado queda guardado en este equipo hasta que cargue otros.
        En los pasos siguientes conecte cada fuente con un archivo o con una carpeta; solo el inventario es obligatorio.</p>
        <div class="rejilla-form"><label>Nombre de la bodega<input id="cgBodega" value="${esc(bodegaActual())}"></label></div>`
      : f ? pasoFuente(f)
      : `<h3>Revisar y procesar</h3><table class="tabla compacta"><thead><tr><th>Fuente</th><th>Conectado</th><th>Estado</th></tr></thead><tbody>${resumen()}</tbody></table>
        <div class="rejilla-form"><label>Fecha de corte del inventario<input type="date" id="cgCorte" value="${st.corte}"></label>
          <label>Fecha de corte de artículos / contable<input type="date" id="cgCorteArt" value="${st.corteArt || st.corte}"></label>
          <label>Estados que cuentan como disponibles (opcional)<input id="cgEstados" placeholder="vacío = todo lo que no esté restringido" value="${esc(localStorage.getItem('cedi.estadosDisp') || '')}"></label>
          <label>Áreas no vendibles (palabras)<input id="cgNoVend" value="${esc(localStorage.getItem('cedi.noVend') ?? 'averia, merma, ajuste')}"></label></div>`}
      <p id="cgMsg" class="nota-mini"></p><progress id="cgProg" max="1" value="0" hidden style="width:100%"></progress>
      <div class="fila botones"><button value="x">Cerrar</button> <button type="button" id="cgBorrar">Borrar los datos de este navegador</button>
        <span style="flex:1"></span>${p > 0 ? '<button type="button" id="cgAtras">Atrás</button>' : ''}
        ${ultimo ? `<button type="button" id="cgProcesar" ${listo() ? '' : 'disabled'}>Procesar y abrir el tablero</button>`
          : `<button type="button" id="cgSig" ${f && f.req && !(st.archivos[f.k] || []).length ? 'disabled' : ''}>${f && !f.req && !(st.archivos[f.k] || []).length ? 'Omitir' : 'Siguiente'}</button>`}</div></form>`;
    enlazar();
  };
  const ir = (p) => { const b = d.querySelector('#cgBodega'); if (b) localStorage.setItem('cedi.bodega', b.value.trim() || 'Mi bodega'); st.paso = Math.max(0, Math.min(PASOS.length - 1, p)); pintar(); d.querySelector('form').scrollTop = 0; };

  async function agregar(k, archivos, esCarpeta) {
    const ok = [...archivos].filter(x => FORMATOS.test(x.name) && !x.name.startsWith('~$')), no = [...archivos].filter(x => !ok.includes(x)).map(x => x.webkitRelativePath || x.name);
    st.ignorados[k] = esCarpeta ? no : [...(st.ignorados[k] || []), ...no];
    if (!ok.length) { $msg(esCarpeta ? 'La carpeta no tiene archivos CSV, TXT, TSV, XLSX, XLSM ni XLS.' : 'Formato no soportado.'); pintar(); return; }
    const nuevos = [], guardados = leerMapeos(k);
    for (const [n, file] of ok.sort((a, b) => (a.webkitRelativePath || a.name).localeCompare(b.webkitRelativePath || b.name)).entries()) {
      $msg(`Leyendo encabezados ${n + 1} de ${ok.length}: ${file.name}…`);
      try { const m = await llamar('muestra', { file }), enc = vista(m, m.filaEnc).encabezado, firma = firmaEnc(enc), previo = nuevos.find(a => a.firma === firma);
        const g = guardados[firma] || Object.entries(guardados).map(([k2, c2]) => c2 && c2.filaEnc !== m.filaEnc && firmaEnc(vista(m, c2.filaEnc).encabezado) === k2 ? c2 : null).find(Boolean), conf = previo ? JSON.parse(JSON.stringify(previo.conf))
          : g ? { ...g, mapeo: { ...adivinarMapeo(k, vista(m, g.filaEnc ?? m.filaEnc).encabezado), ...g.mapeo } }   // lo guardado manda; los campos nuevos se detectan solos
          : { mapeo: adivinarMapeo(k, enc), filaEnc: m.filaEnc, filtros: [] };
        nuevos.push({ file, muestra: m, conf, firma, fecha: fechaDeNombre(file.name) || isoDe(file.lastModified) });
      } catch (e) { st.ignorados[k].push(`${file.name} (no se pudo leer: ${e.message})`); }
    }
    st.archivos[k] = esCarpeta ? nuevos : [...(st.archivos[k] || []), ...nuevos];
    if (k === 'inventario' && !st.corte && nuevos[0]) st.corte = isoDe(Math.max(...nuevos.map(a => a.file.lastModified)));
    if (k === 'articulos' && !st.corteArt && nuevos[0]) st.corteArt = isoDe(Math.max(...nuevos.map(a => a.file.lastModified)));
    pintar(); $msg(`${nuevos.length} archivo(s) conectados.`);
  }

  function enlazar() {
    d.querySelectorAll('[data-ir]').forEach(b => b.onclick = () => ir(+b.dataset.ir));
    const sig = d.querySelector('#cgSig'); if (sig) sig.onclick = () => ir(st.paso + 1);
    const atr = d.querySelector('#cgAtras'); if (atr) atr.onclick = () => ir(st.paso - 1);
    d.querySelectorAll('[data-subir]').forEach(inp => inp.onchange = () => agregar(inp.dataset.subir, inp.files, false));
    d.querySelectorAll('[data-carpeta]').forEach(inp => inp.onchange = () => agregar(inp.dataset.carpeta, inp.files, true));
    d.querySelectorAll('[data-vaciar]').forEach(b => b.onclick = () => { st.archivos[b.dataset.vaciar] = []; st.ignorados[b.dataset.vaciar] = []; pintar(); });
    d.querySelectorAll('.tarjeta[data-k]').forEach(t => { const k = t.dataset.k, a = st.archivos[k][+t.dataset.i];
      t.querySelectorAll('[data-campo]').forEach(s => s.onchange = () => { a.conf.mapeo[s.dataset.campo] = s.value === '' ? null : +s.value; propagar(k, a); pintar(); });
      t.querySelectorAll('[data-filtro-col],[data-filtro-val]').forEach(x => x.onchange = () => {
        a.conf.filtros = [0, 1].map(n => ({ col: t.querySelector(`[data-filtro-col="${n}"]`).value, valores: t.querySelector(`[data-filtro-val="${n}"]`).value.split(',').map(v => v.trim()).filter(Boolean) })); propagar(k, a); });
      t.querySelectorAll('[data-est]').forEach(x => x.onchange = () => { a.conf.estados = { ...(a.conf.estados || {}), [x.dataset.est]: x.value.split(',').map(v => v.trim()).filter(Boolean) }; propagar(k, a); });
      const sr = t.querySelector('[data-sinrep]'); if (sr) sr.onchange = () => { a.conf.sinRepetidas = sr.checked; propagar(k, a); };
      t.querySelector('[data-enc]').onchange = (e) => { a.conf.filaEnc = Math.max(0, +e.target.value || 0) - 1; a.conf.mapeo = adivinarMapeo(k, encDe(a)); propagar(k, a); pintar(); };
      t.querySelector('[data-quitar]').onclick = () => { st.archivos[k].splice(+t.dataset.i, 1); pintar(); }; });
    d.querySelectorAll('.tarjeta[data-k="historial"] [data-fecha]').forEach(x => { x.onclick = (e) => e.stopPropagation(); x.onchange = () => { st.archivos.historial[+x.closest('.tarjeta').dataset.i].fecha = x.value; pintar(); }; });
    const fj = d.querySelector('#cgFlujos'); if (fj) fj.onchange = () => localStorage.setItem('cedi.flujos', fj.value);
    const rv = d.querySelector('#cgReserva'); if (rv) rv.onchange = () => localStorage.setItem('cedi.palReserva', rv.value);
    const c = d.querySelector('#cgCorte'); if (c) c.onchange = () => st.corte = c.value;
    const ca = d.querySelector('#cgCorteArt'); if (ca) ca.onchange = () => st.corteArt = ca.value;
    d.querySelector('#cgBorrar').onclick = async () => { if (!confirm('¿Borrar los datos procesados guardados en este navegador? Sus archivos originales no se tocan.')) return; await borrarTodo(); olvidarCache(); location.reload(); };
    const pr = d.querySelector('#cgProcesar'); if (pr) pr.onclick = procesar;
  }

  async function procesar() {
    const bodega = bodegaActual(), estados = d.querySelector('#cgEstados').value, noVend = d.querySelector('#cgNoVend').value;
    localStorage.setItem('cedi.estadosDisp', estados); localStorage.setItem('cedi.noVend', noVend);
    for (const [k, l] of Object.entries(st.archivos)) for (const a of l) recordarMapeo(k, encDe(a), a.conf);
    const lista = (s) => s.split(',').map(x => x.trim()).filter(Boolean), partes = (k) => (st.archivos[k] || []).map(a => ({ file: a.file, conf: k === 'salidas' ? { ...a.conf, sinRepetidas: a.conf.sinRepetidas === true } : a.conf, fecha: a.fecha }));   // fecha del archivo (del nombre o de cuando se guardó)   // salidas: se quitan repetidas solo si se marca la casilla
    const L = layoutActual(), cfg = { bodega, estadosDisponibles: lista(estados), areasNoVendibles: lista(noVend).map(x => x.toLowerCase()), palabrasReserva: lista(localStorage.getItem('cedi.palReserva') ?? 'almacenamiento, reabasto, respaldo, reserva, altura').map(x => x.toLowerCase()),
      flujoResto: ((localStorage.getItem('cedi.flujos') || '').split('\n').map(l => l.split(':').map(x => x.trim())).find(p => p[0] && p[1] === '*') || [])[0] || 'General',   // "Nombre: *" = el flujo de todo lo demás
      flujos: (localStorage.getItem('cedi.flujos') || '').split('\n').map(l => l.split(':').map(x => x.trim())).filter(p => p[0] && p[1] && p[1] !== '*').map(([nombre, pre, ar]) => ({ nombre, prefijos: lista(pre).map(x => x.toUpperCase()), areas: lista(ar || '').map(x => x.toUpperCase()) })), patron: L && L.formato ? L.formato.re_py : '.+' };
    const archivos = { inventario: partes('inventario'), maestro: partes('maestro'), articulos: partes('articulos'), historial: partes('historial'), reabasto: partes('reabasto'), salidas: partes('salidas'), corte: st.corte, corteArticulos: st.corteArt || st.corte };
    const prog = d.querySelector('#cgProg'); prog.hidden = false; d.querySelector('#cgProcesar').disabled = true;
    try {
      const r = await llamar('construir', { archivos, cfg }, ({ msg, p }) => { $msg(msg); prog.value = p || 0; });
      $msg('Guardando…'); await guardar('paquete', r.paquete); await guardar('diarias', r.diarias); await guardar('historial', r.historial); olvidarCache();
      location.reload();
    } catch (e) { $msg('No se pudo procesar: ' + e.message); d.querySelector('#cgProcesar').disabled = false; prog.hidden = true; }
  }
  const abrir = () => { st.paso = 0; pintar(); if (!d.open) d.showModal(); };
  window.addEventListener('cedi:cargar', abrir);
  return { abrir };
}
