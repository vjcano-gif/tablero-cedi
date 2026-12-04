// DDMRP: amortiguadores por artículo (zonas roja, amarilla y verde), posición de flujo neto, órdenes sugeridas e historial de existencias
// contra el amortiguador, con las fotos diarias de inventario. Fórmulas del método (Ptak y Smith), con factores editables.
export const P_DDMRP = {
  aduVentana: '90',       // consumo promedio diario: últimos 30 o 90 días de salidas
  aduCancelados: false,   // sumar al consumo lo cancelado de los últimos 90 días (venta no atendida, p. ej. por falta de stock)
  dltDef: 30,             // lead time desacoplado (días) cuando el archivo de artículos no lo trae
  ciclo: 7,               // ciclo de pedido deseado (días): mínimo de la zona verde
  ltCorto: 15, ltLargo: 45,          // límites de lead time corto / largo (días)
  fltCorto: 0.7, fltMedio: 0.5, fltLargo: 0.3,   // factor de lead time: base de la zona roja
  cvBaja: 0.5, cvAlta: 1.0,          // límites de variabilidad (coeficiente de variación de la demanda diaria)
  fvBaja: 0.3, fvMedia: 0.5, fvAlta: 0.7,        // factor de variabilidad: seguridad de la zona roja
};
export const ESTADOS = { sin: ['Sin cobertura (flujo neto ≤ 0)', '#212529'], rojo: ['Rojo', '#e03131'], amarillo: ['Amarillo', '#f59f00'], verde: ['Verde', '#2f9e44'], exceso: ['Exceso', '#1c7ed6'], sinDemanda: ['Sin demanda', '#adb5bd'] };

/** Amortiguador de un artículo. it: v30, v90, cv90, q_disp, lt, moq, en_orden, dem_calif (pedidos pendientes ya vencidos), canc90. */
export function amortiguador(it, P = P_DDMRP) {
  const canc = P.aduCancelados ? (it.canc90 || 0) : 0, adu = P.aduVentana === '30' ? ((it.v30 || 0) + canc / 3) / 30 : ((it.v90 || 0) + canc) / 90;
  const dlt = it.lt > 0 ? it.lt : P.dltDef, moq = it.moq > 0 ? it.moq : 0, cv = it.cv90 ?? null;
  const flt = dlt <= P.ltCorto ? P.fltCorto : dlt >= P.ltLargo ? P.fltLargo : P.fltMedio;
  const fv = cv == null ? P.fvMedia : cv <= P.cvBaja ? P.fvBaja : cv > P.cvAlta ? P.fvAlta : P.fvMedia;
  const amarillo = adu * dlt, rojoBase = amarillo * flt, rojo = rojoBase * (1 + fv), verde = Math.max(adu * P.ciclo, rojoBase, moq);
  const tor = rojo, toy = rojo + amarillo, tog = toy + verde, mano = it.q_disp || 0, orden = it.en_orden || 0, calif = it.dem_calif || 0, nfp = mano + orden - calif;   // flujo neto = disponible + en orden − pedidos pendientes ya vencidos
  const estado = !(adu > 0) ? 'sinDemanda' : nfp <= 0 ? 'sin' : nfp <= tor ? 'rojo' : nfp <= toy ? 'amarillo' : nfp <= tog ? 'verde' : 'exceso';
  let sugerido = adu > 0 && nfp <= toy ? tog - nfp : 0;
  if (sugerido > 0 && moq > 0) sugerido = Math.ceil(sugerido / moq) * moq;
  return { adu, dlt, ltPropio: it.lt > 0, moq, cv, flt, fv, rojoBase, rojo, amarillo, verde, tor, toy, tog, mano, orden, calif, canc90: it.canc90 || 0, nfp, prioridad: adu > 0 && tog > 0 ? nfp / tog : null, estado, sugerido: Math.ceil(sugerido) };
}
/** Zona de una existencia frente a un amortiguador. */
export const zonaDe = (q, b) => q <= 0 ? 'sin' : q <= b.tor ? 'rojo' : q <= b.toy ? 'amarillo' : q <= b.tog ? 'verde' : 'exceso';

export function crearDDMRP({ E, $, esc, N, nf1, fechaCorta, abrirItem }) {
  const st = { filtro: '', texto: '', hist: null, lim: 200 };
  const P = () => ({ ...P_DDMRP, ...JSON.parse(localStorage.getItem('cedi.ddmrp') || '{}') });
  const svgHist = (fechas, serie, b) => {
    if (fechas.length < 2) return '<p class="nota-mini">Con una sola foto no hay historial: cargue el inventario como fotos de varios días.</p>';
    const W = 900, H = 180, m = { l: 50, r: 8, t: 8, b: 20 }, mx = Math.max(1, b.tog * 1.15, ...serie), x = (i) => m.l + (W - m.l - m.r) * i / (fechas.length - 1), y = (v) => H - m.b - (H - m.t - m.b) * Math.min(v, mx) / mx;
    const banda = (a, z, c) => `<rect x="${m.l}" y="${y(z)}" width="${W - m.l - m.r}" height="${Math.max(0, y(a) - y(z))}" fill="${c}" opacity=".18"/>`;
    return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:${H}px" preserveAspectRatio="none">${banda(0, b.tor, ESTADOS.rojo[1])}${banda(b.tor, b.toy, ESTADOS.amarillo[1])}${banda(b.toy, b.tog, ESTADOS.verde[1])}
      <polyline points="${serie.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}" fill="none" stroke="#212529" stroke-width="1.6" vector-effect="non-scaling-stroke"/>
      <text x="${m.l - 5}" y="${y(b.tog) + 4}" font-size="10" text-anchor="end">${N(b.tog)}</text><text x="${m.l - 5}" y="${y(0) + 3}" font-size="10" text-anchor="end">0</text>
      <text x="${m.l}" y="${H - 5}" font-size="10">${fechaCorta(fechas[0])}</text><text x="${W - m.r}" y="${H - 5}" font-size="10" text-anchor="end">${fechaCorta(fechas.at(-1))}</text></svg>`;
  };
  async function mostrar() {
    const v = $('#v-ddmrp'), p = P(), V = E.meta.ventas;
    if (!V.disponible) { v.innerHTML = '<div class="tarjeta"><h2>DDMRP</h2><p>Hace falta la fuente de <b>ventas y traslados</b> para calcular el consumo promedio diario. Conéctela en <b>Conectar fuentes…</b>.</p></div>'; return; }
    if (!st.hist) st.hist = await fetch('/api/historial').then(r => r.json()).catch(() => ({ fechas: [], sku: [], total: [], disp: [] }));
    const H = st.hist, hIdx = new Map(H.sku.map((s, i) => [s, i]));
    const filas = E.items.map(it => ({ it, b: amortiguador(it, p) }));
    const cuenta = {}; for (const f of filas) cuenta[f.b.estado] = (cuenta[f.b.estado] || 0) + 1;
    // desempeño histórico: días de cada artículo con demanda en cada zona (con el amortiguador de hoy)
    const dias = { sin: 0, rojo: 0, amarillo: 0, verde: 0, exceso: 0 }; let nDias = 0;
    if (H.fechas.length > 1) for (const f of filas) { if (f.b.estado === 'sinDemanda') continue; const i = hIdx.get(f.it.sku); const s = i == null ? H.fechas.map(() => 0) : H.disp[i]; for (const q of s) { dias[zonaDe(q, f.b)]++; nDias++; } }
    const tx = st.texto.toLowerCase(), L = filas.filter(f => (!st.filtro || f.b.estado === st.filtro) && (!tx || f.it.buscable.includes(tx))).sort((a, b) => (a.b.prioridad ?? 9) - (b.b.prioridad ?? 9));
    const conLt = E.items.filter(it => it.lt > 0).length, valorSug = filas.reduce((t, f) => t + (f.b.sugerido && f.it.costo ? f.b.sugerido * f.it.costo : 0), 0);
    const num = (k, t, paso) => `<label>${t}<input type="number" data-p="${k}" value="${p[k]}" step="${paso}" min="0" style="width:80px"></label>`;
    const pct = (a, b) => b ? N(100 * a / b, nf1) + ' %' : '—';
    v.innerHTML = `
    <div class="tarjeta"><h2>DDMRP · amortiguadores y posición de flujo neto</h2>
      <div class="nota-mini">Consumo promedio diario (ADU) de las salidas de ${p.aduVentana} días al ${fechaCorta(V.corte)}; existencia disponible del inventario al ${fechaCorta(E.meta.wms.corte)}.
      Lead time: ${conLt ? `${N(conLt)} artículos con lead time propio; el resto` : 'ningún artículo trae lead time en el archivo de artículos; todos'} usan ${p.dltDef} días.
      Amarillo = ADU × lead time · rojo = amarillo × factor de lead time × (1 + factor de variabilidad) · verde = el mayor de ADU × ciclo, rojo base y lote mínimo.
      Posición de flujo neto = disponible + órdenes abiertas − demanda calificada (pedidos de clientes pendientes con fecha de demanda vencida o de hoy${V.estados ? `: ${N(V.estados.calificada)} u en total` : '; las salidas cargadas no traen estados de pedido'}).${V.estados ? ` Cancelado en 90 días: ${N(V.estados.cancelado90)} u (${N(V.estados.lineasCanceladas90)} líneas)${p.aduCancelados ? ', sumado al consumo' : ', no sumado al consumo'}.` : ''} Se sugiere pedir cuando la posición cae a amarillo o rojo, hasta el tope verde.</div>
      <div class="kpis">${Object.entries(ESTADOS).map(([k, [t, c]]) => `<div class="kpi clic ${st.filtro === k ? 'sel' : ''}" data-est="${k}" style="border-top:4px solid ${c}"><span class="t">${t}</span><span class="v">${N(cuenta[k] || 0)}</span><span class="s">artículos</span></div>`).join('')}
        <div class="kpi"><span class="t">Sugerido a pedir</span><span class="v">${N(filas.filter(f => f.b.sugerido > 0).length)}</span><span class="s">artículos${valorSug ? ' · valor ' + N(valorSug) : ''}</span></div></div>
      <details><summary>Parámetros del amortiguador</summary><div class="filtros" style="margin-top:6px">
        <label>Consumo diario (ADU)<select data-p="aduVentana"><option value="90" ${p.aduVentana === '90' ? 'selected' : ''}>90 días</option><option value="30" ${p.aduVentana === '30' ? 'selected' : ''}>30 días</option></select></label>
        <label><input type="checkbox" data-p="aduCancelados" ${p.aduCancelados ? 'checked' : ''} style="width:auto"> Sumar lo cancelado al consumo</label>
        ${num('dltDef', 'Lead time por defecto (d)', 1)}${num('ciclo', 'Ciclo de pedido (d)', 1)}${num('ltCorto', 'LT corto hasta (d)', 1)}${num('ltLargo', 'LT largo desde (d)', 1)}
        ${num('fltCorto', 'Factor LT corto', 0.05)}${num('fltMedio', 'Factor LT medio', 0.05)}${num('fltLargo', 'Factor LT largo', 0.05)}
        ${num('cvBaja', 'Variabilidad baja hasta (CV)', 0.05)}${num('cvAlta', 'Variabilidad alta desde (CV)', 0.05)}${num('fvBaja', 'Factor var. baja', 0.05)}${num('fvMedia', 'Factor var. media', 0.05)}${num('fvAlta', 'Factor var. alta', 0.05)}
        <button id="ddAplicar">Recalcular</button> <button id="ddDef">Valores por defecto</button></div>
        <div class="nota-mini">Valores de trabajo para arrancar, no un perfil aprobado: defina con su equipo los perfiles de amortiguador (lead time × variabilidad) y ajústelos aquí. Se guardan en este navegador.</div></details></div>
    <div class="tarjeta"><h2>Historial: ¿en qué zona estuvo la existencia?</h2>
      ${H.fechas.length > 1 ? `<div class="nota-mini">${N(H.fechas.length)} fotos de inventario del ${fechaCorta(H.fechas[0])} al ${fechaCorta(H.fechas.at(-1))}: cada día de cada artículo con demanda, comparado con su amortiguador de hoy.</div>
        <div class="kpis">${Object.entries(dias).map(([k, n]) => `<div class="kpi" style="border-top:4px solid ${ESTADOS[k][1]}"><span class="t">${ESTADOS[k][0]}</span><span class="v">${pct(n, nDias)}</span><span class="s">${N(n)} artículo-días</span></div>`).join('')}</div>`
        : '<p class="nota-mini">Hay una sola foto de inventario. Para ver el historial, en <b>Conectar fuentes…</b> cargue la carpeta de inventarios y marque “Fotos de distintos días”.</p>'}</div>
    <div class="tarjeta"><h2>Artículos por prioridad (posición de flujo neto ÷ tope verde)</h2>
      <div class="filtros"><label>Estado<select id="ddEst"><option value="">Todos</option>${Object.entries(ESTADOS).map(([k, [t]]) => `<option value="${k}" ${st.filtro === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label>Buscar<input id="ddTx" value="${esc(st.texto)}" placeholder="artículo o descripción"></label><button id="ddCsv">Exportar CSV (${N(L.length)})</button></div>
      <div class="envoltura-tabla"><table class="tabla compacta"><thead><tr><th>Artículo</th><th>Estado</th><th class="num">Prioridad</th><th class="num">Consumo diario (ADU)</th><th class="num">Variabilidad (CV)</th><th class="num">Tiempo de entrega (d)</th><th class="num">Rojo</th><th class="num">Amarillo</th><th class="num">Verde</th><th class="num">Máximo (tope verde)</th><th class="num">Disponible</th><th class="num">En orden</th><th class="num">Pedidos pendientes</th><th class="num">Flujo neto</th><th class="num">Cancelado 90 d</th><th class="num">Sugerido</th></tr></thead><tbody>
      ${L.slice(0, st.lim).map(({ it, b }) => `<tr class="clic" data-i="${it.idx}"><td><b>${esc(it.sku)}</b><br><span class="nota-mini">${esc((it.desc || '').slice(0, 40))}</span></td>
        <td><span class="etq" style="background:${ESTADOS[b.estado][1]};color:#fff">${ESTADOS[b.estado][0]}</span></td><td class="num">${b.prioridad == null ? '—' : N(100 * b.prioridad, nf1) + ' %'}</td>
        <td class="num">${b.adu > 0 && b.adu < 1 ? b.adu.toLocaleString('es-CO', { maximumFractionDigits: 2 }) : N(b.adu, nf1)}</td><td class="num">${b.cv == null ? '—' : N(b.cv, nf1)}</td><td class="num">${N(b.dlt)}${b.ltPropio ? '' : '*'}</td><td class="num">${N(b.rojo)}</td><td class="num">${N(b.amarillo)}</td><td class="num">${N(b.verde)}</td><td class="num">${N(b.tog)}</td>
        <td class="num">${N(b.mano)}</td><td class="num">${N(b.orden)}</td><td class="num">${b.calif ? N(b.calif) : ''}</td><td class="num">${N(b.nfp)}</td><td class="num">${b.canc90 ? N(b.canc90) : ''}</td><td class="num"><b>${b.sugerido ? N(b.sugerido) : ''}</b></td></tr>`).join('')}</tbody></table></div>
      ${L.length > st.lim ? `<button id="ddMas">Ver más (${N(L.length - st.lim)} restantes)</button>` : ''}<div class="nota-mini">* lead time por defecto. Clic en un artículo para ver su historial contra el amortiguador.</div></div>`;
    v.querySelectorAll('[data-est]').forEach(k => k.onclick = () => { st.filtro = st.filtro === k.dataset.est ? '' : k.dataset.est; mostrar(); });
    $('#ddEst').onchange = (e) => { st.filtro = e.target.value; mostrar(); };
    $('#ddTx').onchange = (e) => { st.texto = e.target.value.trim(); mostrar(); };
    const mas = $('#ddMas'); if (mas) mas.onclick = () => { st.lim += 500; mostrar(); };
    $('#ddAplicar').onclick = () => { const o = {}; v.querySelectorAll('[data-p]').forEach(x => o[x.dataset.p] = x.type === 'checkbox' ? x.checked : x.tagName === 'SELECT' ? x.value : +x.value); localStorage.setItem('cedi.ddmrp', JSON.stringify(o)); mostrar(); };
    $('#ddDef').onclick = () => { localStorage.removeItem('cedi.ddmrp'); mostrar(); };
    $('#ddCsv').onclick = () => {
      const c = ['Artículo', 'Descripción', 'Estado', 'Prioridad %', 'ADU', 'CV', 'Lead time', 'LT propio', 'Lote mínimo', 'Rojo', 'Amarillo', 'Verde', 'Tope rojo', 'Tope amarillo', 'Tope verde', 'Disponible', 'En orden', 'Pedidos pendientes', 'Flujo neto', 'Cancelado 90 d', 'Sugerido'];
      const q = (x) => x == null ? '' : typeof x === 'number' ? String(Math.round(x * 100) / 100).replace('.', ',') : /[";\n]/.test(x) ? '"' + String(x).replace(/"/g, '""') + '"' : x;
      const l = [c.join(';'), ...L.map(({ it, b }) => [it.sku, it.desc, ESTADOS[b.estado][0], b.prioridad == null ? null : 100 * b.prioridad, b.adu, b.cv, b.dlt, b.ltPropio ? 'sí' : 'no', b.moq, b.rojo, b.amarillo, b.verde, b.tor, b.toy, b.tog, b.mano, b.orden, b.calif, b.nfp, b.canc90, b.sugerido].map(q).join(';'))];
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + l.join('\r\n')], { type: 'text/csv;charset=utf-8' })); a.download = `ddmrp_${E.meta.wms.corte}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
    v.querySelectorAll('tr[data-i]').forEach(tr => tr.onclick = async () => {
      const it = E.items[+tr.dataset.i], b = amortiguador(it, p), i = hIdx.get(it.sku), serie = i == null ? H.fechas.map(() => 0) : H.disp[i];
      await abrirItem(it.idx);
      const c = $('#cajonCuerpo'), d = document.createElement('div');
      d.innerHTML = `<h3>DDMRP · existencia disponible contra el amortiguador</h3>${svgHist(H.fechas, serie, b)}
        <div class="pares"><div><span>Consumo diario (ADU)</span>${N(b.adu, nf1)} u/día</div><div><span>Tiempo de entrega (d)</span>${N(b.dlt)} d${b.ltPropio ? '' : ' (por defecto)'}</div><div><span>Zonas</span>rojo ${N(b.rojo)} · amarillo ${N(b.amarillo)} · verde ${N(b.verde)}</div><div><span>Flujo neto</span>${N(b.nfp)} (${ESTADOS[b.estado][0]})${b.calif ? ` · descuenta ${N(b.calif)} u de pedidos pendientes` : ''}</div>${b.canc90 ? `<div><span>Cancelado 90 d</span>${N(b.canc90)} u</div>` : ''}<div><span>Sugerido</span>${N(b.sugerido)}</div></div>`;
      c.insertBefore(d, c.children[3] || null);
    });
  }
  return { mostrar, recargar: () => { st.hist = null; } };
}
