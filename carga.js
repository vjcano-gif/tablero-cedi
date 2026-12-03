// Pantalla "Cargar datos": el usuario escoge sus archivos, revisa qué columna es cada campo y el motor (Web Worker) arma el tablero.
import { CAMPOS, REQUERIDOS, adivinarMapeo, vista } from './motor.js';
import { guardar, borrarTodo, olvidarCache, bodegaActual, layoutActual } from './datos_local.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const FUENTES = [
  { k: 'inventario', t: 'Inventario por ubicación', req: true, mult: false, ayuda: 'Exportación del WMS: una fila por artículo y ubicación (o por LPN) con su cantidad. Excel o CSV.' },
  { k: 'maestro', t: 'Maestro de ubicaciones', req: false, mult: false, ayuda: 'Todas las ubicaciones, también las vacías, con área, medidas (cm) y zona de picking o reserva. Mejora el gemelo 3D y el slotting.' },
  { k: 'articulos', t: 'Maestro de artículos / contable', req: false, mult: false, ayuda: 'Costo, valor, sublínea, peso y volumen por artículo. Habilita valores en dinero y el cálculo de capacidad del slotting.' },
  { k: 'salidas', t: 'Ventas y traslados (salidas)', req: false, mult: true, ayuda: 'Uno o varios archivos con fecha, artículo y cantidad. Si traen otras bodegas o motivos, use los filtros. Los CSV de varios GB se leen por partes.' },
];
const NOMBRES = { sku: 'Artículo', desc: 'Descripción', ubic: 'Ubicación', area: 'Área', qty: 'Cantidad', estado: 'Estado del inventario', lpn: 'LPN / estiba', recogido: 'Recogido (sí/no)',
  retencion: 'En retención (sí/no)', f_rec: 'Fecha de recepción', f_fifo: 'Fecha FIFO', f_cad: 'Fecha de caducidad', f_mov: 'Último movimiento', est_ubic: 'Estado de la ubicación',
  cod: 'Ubicación', estado_m: 'Estado de la ubicación', alto: 'Alto (cm)', largo: 'Largo / fondo (cm)', ancho: 'Ancho / frente (cm)', acceso: 'Acceso', categoria: 'Tipo de ubicación',
  zona_rec: 'Zona de recogida', f_conteo: 'Fecha de conteo', costo: 'Costo unitario', valor: 'Valor', erp_total: 'Saldo contable', erp_disp: 'Saldo disponible', erp_reserv: 'Saldo reservado',
  erp_restr: 'Saldo restringido', sublinea: 'Sublínea / categoría', marca: 'Marca', fam: 'Familia', peso_u: 'Peso unitario', vol_u: 'Volumen unitario', f_alta: 'Fecha de alta', fecha: 'Fecha' };

let worker = null, sec = 0; const pend = new Map();
function llamar(op, args, alAvance) {
  if (!worker) { worker = new Worker(new URL('./motor.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => { const p = pend.get(e.data.id); if (!p) return; if (e.data.avance) return p.av && p.av(e.data.avance);
      pend.delete(e.data.id); e.data.error ? p.mal(new Error(e.data.error)) : p.ok(e.data.ok); }; }
  return new Promise((ok, mal) => { const id = ++sec; pend.set(id, { ok, mal, av: alAvance }); worker.postMessage({ id, op, args }); });
}

const firmaEnc = (enc) => enc.map(c => String(c).trim().toLowerCase()).join('|');
const mapeoGuardado = (k, enc) => { try { return JSON.parse(localStorage.getItem('cedi.mapeo.' + k) || '{}')[firmaEnc(enc)] || null; } catch { return null; } };
const recordarMapeo = (k, enc, conf) => { const o = JSON.parse(localStorage.getItem('cedi.mapeo.' + k) || '{}'); o[firmaEnc(enc)] = conf; localStorage.setItem('cedi.mapeo.' + k, JSON.stringify(o)); };

export function instalarCarga() {
  const d = document.createElement('dialog'); d.id = 'dlgCarga'; document.body.appendChild(d);
  const st = { archivos: {} };   // k → [{ file, muestra, conf }]
  const fila = (k, i, a) => {
    const V = vista(a.muestra, a.conf.filaEnc), enc = V.encabezado, op = (sel) => `<option value="">—</option>` + enc.map((c, j) => `<option value="${j}" ${String(sel) === String(j) ? 'selected' : ''}>${esc(c || 'Columna ' + (j + 1))}</option>`).join('');
    const ej = (j) => j === '' || j == null ? '' : V.filas.map(f => f[j]).filter(v => v != null && v !== '').slice(0, 2).map(v => esc(v instanceof Date ? v.toISOString().slice(0, 10) : v)).join(' · ');
    const filtros = k === 'salidas' ? `<div class="nota-mini" style="margin-top:6px">Filtros (opcional): solo filas cuyo valor en la columna esté en la lista, separados por coma. Ej.: Unidad de negocio = MI_BODEGA; Motivo = VENTA, TRASLADO.</div>
      ${[0, 1].map(n => { const f = (a.conf.filtros || [])[n] || {}; return `<div class="rejilla-form"><label>Columna<select data-filtro-col="${n}">${op(f.col)}</select></label><label>Valores<input data-filtro-val="${n}" value="${esc((f.valores || []).join(', '))}"></label></div>`; }).join('')}` : '';
    return `<div class="tarjeta" data-k="${k}" data-i="${i}" style="margin:8px 0"><b>${esc(a.file.name)}</b> <span class="nota-mini">${(a.file.size / 1e6).toFixed(1)} MB</span> <label class="nota-mini">Fila del encabezado (0 = no tiene) <input type="number" min="0" max="30" data-enc value="${a.conf.filaEnc + 1}" style="width:56px"></label> <button type="button" data-quitar>Quitar</button>
      <table class="tabla compacta"><thead><tr><th>Campo del tablero</th><th>Columna del archivo</th><th>Ejemplo</th></tr></thead><tbody>
      ${Object.keys(CAMPOS[k]).map(c => `<tr><td>${esc(NOMBRES[c] || c)}${REQUERIDOS[k].includes(c) ? ' <b style="color:#c92a2a">*</b>' : ''}</td><td><select data-campo="${c}">${op(a.conf.mapeo[c])}</select></td><td class="nota-mini">${ej(a.conf.mapeo[c])}</td></tr>`).join('')}
      </tbody></table>${filtros}</div>`;
  };
  const pintar = () => {
    const hay = (k) => (st.archivos[k] || []).length;
    d.innerHTML = `<form method="dialog" class="dlg ancho" style="width:980px"><h2>Cargar datos</h2>
      <p class="nota-mini">Los archivos se procesan <b>en este navegador</b>: no se suben a ningún servidor. El resultado queda guardado en este equipo hasta que cargue otros. Excel (.xlsx) o CSV.</p>
      <div class="rejilla-form"><label>Nombre de la bodega<input id="cgBodega" value="${esc(bodegaActual())}"></label>
        <label>Fecha de corte del inventario<input type="date" id="cgCorte" value="${st.corte || ''}"></label>
        <label>Estados que cuentan como disponibles (opcional)<input id="cgEstados" placeholder="vacío = todo lo que no esté restringido" value="${esc(localStorage.getItem('cedi.estadosDisp') || '')}"></label>
        <label>Áreas no vendibles (palabras)<input id="cgNoVend" value="${esc(localStorage.getItem('cedi.noVend') ?? 'averia, merma, ajuste')}"></label></div>
      ${FUENTES.map(f => `<h3>${esc(f.t)} ${f.req ? '<b style="color:#c92a2a">*</b>' : '<span class="nota-mini">(opcional)</span>'}</h3><p class="nota-mini">${esc(f.ayuda)}</p>
        <input type="file" data-subir="${f.k}" accept=".xlsx,.xls,.csv,.txt" ${f.mult ? 'multiple' : ''}>
        ${(st.archivos[f.k] || []).map((a, i) => fila(f.k, i, a)).join('')}`).join('')}
      <p id="cgMsg" class="nota-mini"></p><progress id="cgProg" max="1" value="0" hidden style="width:100%"></progress>
      <div class="acciones-dlg"><button value="x">Cerrar</button> <button type="button" id="cgBorrar">Borrar los datos de este navegador</button> <button type="button" id="cgProcesar" ${hay('inventario') ? '' : 'disabled'}>Procesar y abrir el tablero</button></div></form>`;
    d.querySelectorAll('[data-subir]').forEach(inp => inp.onchange = async () => {
      const k = inp.dataset.subir, f = FUENTES.find(x => x.k === k); $msg('Leyendo encabezados…');
      try {
        const nuevos = [];
        for (const file of inp.files) { const m = await llamar('muestra', { file }), enc = vista(m, m.filaEnc).encabezado;
          nuevos.push({ file, muestra: m, conf: mapeoGuardado(k, enc) || { mapeo: adivinarMapeo(k, enc), filaEnc: m.filaEnc, filtros: [] } }); }
        st.archivos[k] = f.mult ? [...(st.archivos[k] || []), ...nuevos] : nuevos;
        if (k === 'inventario' && !st.corte && nuevos[0]) st.corte = new Date(nuevos[0].file.lastModified).toISOString().slice(0, 10);
        pintar();
      } catch (e) { $msg('No se pudo leer el archivo: ' + e.message); }
    });
    d.querySelectorAll('.tarjeta[data-k]').forEach(t => { const a = st.archivos[t.dataset.k][+t.dataset.i];
      t.querySelectorAll('[data-campo]').forEach(s => s.onchange = () => { a.conf.mapeo[s.dataset.campo] = s.value === '' ? null : +s.value; pintar(); });
      t.querySelectorAll('[data-filtro-col],[data-filtro-val]').forEach(x => x.onchange = () => { a.conf.filtros = [0, 1].map(n => ({ col: t.querySelector(`[data-filtro-col="${n}"]`).value, valores: t.querySelector(`[data-filtro-val="${n}"]`).value.split(',').map(v => v.trim()).filter(Boolean) })); });
      t.querySelector('[data-enc]').onchange = (e) => { a.conf.filaEnc = Math.max(0, +e.target.value || 0) - 1; a.conf.mapeo = adivinarMapeo(t.dataset.k, vista(a.muestra, a.conf.filaEnc).encabezado); pintar(); };
      t.querySelector('[data-quitar]').onclick = () => { st.archivos[t.dataset.k].splice(+t.dataset.i, 1); pintar(); }; });
    d.querySelector('#cgCorte').onchange = (e) => st.corte = e.target.value;
    d.querySelector('#cgBorrar').onclick = async () => { if (!confirm('¿Borrar los datos procesados guardados en este navegador? Sus archivos originales no se tocan.')) return; await borrarTodo(); olvidarCache(); location.reload(); };
    d.querySelector('#cgProcesar').onclick = procesar;
  };
  const $msg = (t) => { const m = d.querySelector('#cgMsg'); if (m) m.textContent = t; };
  async function procesar() {
    for (const [k, l] of Object.entries(st.archivos)) for (const a of l) { const falta = REQUERIDOS[k].filter(c => a.conf.mapeo[c] == null);
      if (falta.length) return $msg(`${a.file.name}: falta indicar ${falta.map(c => NOMBRES[c]).join(', ')}.`); }
    const bodega = d.querySelector('#cgBodega').value.trim() || 'Mi bodega', estados = d.querySelector('#cgEstados').value, noVend = d.querySelector('#cgNoVend').value;
    localStorage.setItem('cedi.bodega', bodega); localStorage.setItem('cedi.estadosDisp', estados); localStorage.setItem('cedi.noVend', noVend);
    for (const [k, l] of Object.entries(st.archivos)) for (const a of l) recordarMapeo(k, vista(a.muestra, a.muestra.filaEnc).encabezado, a.conf);
    const lista = (s) => s.split(',').map(x => x.trim()).filter(Boolean), uno = (k) => st.archivos[k] && st.archivos[k][0] ? { file: st.archivos[k][0].file, conf: st.archivos[k][0].conf } : null;
    const L = layoutActual(), cfg = { bodega, estadosDisponibles: lista(estados), areasNoVendibles: lista(noVend).map(x => x.toLowerCase()), patron: L && L.formato ? L.formato.re_py : '.+' };
    const archivos = { inventario: { ...uno('inventario'), corte: st.corte }, maestro: uno('maestro'), articulos: uno('articulos'), salidas: (st.archivos.salidas || []).map(a => ({ file: a.file, conf: a.conf })) };
    const prog = d.querySelector('#cgProg'); prog.hidden = false; d.querySelector('#cgProcesar').disabled = true;
    try {
      const r = await llamar('construir', { archivos, cfg }, ({ msg, p }) => { $msg(msg); prog.value = p || 0; });
      $msg('Guardando…'); await guardar('paquete', r.paquete); await guardar('diarias', r.diarias); olvidarCache();
      location.reload();
    } catch (e) { $msg('No se pudo procesar: ' + e.message); d.querySelector('#cgProcesar').disabled = false; prog.hidden = true; }
  }
  const abrirDlg = () => { pintar(); if (!d.open) d.showModal(); };
  window.addEventListener('cedi:cargar', abrirDlg);
  return { abrir: abrirDlg };
}
