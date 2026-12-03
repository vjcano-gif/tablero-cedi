// Guía paso a paso para armar el layout y el gemelo 3D: la ventana "Distribución física" se muestra por pasos, con una explicación en cada uno.
// "Ver todo de una vez" vuelve a la ventana completa (se recuerda). La primera vez que se abre el gemelo de una bodega, la guía se abre sola.
export function instalarGuiaGemelo() {
  const d = document.querySelector('#dlgDistrib'); if (!d) return;
  const pasos = [...d.querySelectorAll('.paso-g')], ol = d.querySelector('#gPasos'), txt = d.querySelector('#gTexto');
  const st = { i: 0, todo: localStorage.getItem('cedi.guiaTodo') === '1' };
  const pintar = () => {
    pasos.forEach((p, k) => p.hidden = !st.todo && k !== st.i);
    d.querySelector('.guia-g').hidden = st.todo;
    ol.innerHTML = pasos.map((p, k) => `<li class="${k === st.i ? 'actual' : k < st.i ? 'hecho' : ''}"><button type="button" data-g="${k}">${p.dataset.t}</button></li>`).join('');
    txt.textContent = pasos[st.i].dataset.guia;
    d.querySelector('#gAtras').hidden = st.todo || st.i === 0;
    d.querySelector('#gSig').hidden = st.todo || st.i === pasos.length - 1;
    d.querySelector('#gTodo').textContent = st.todo ? 'Ver por pasos' : 'Ver todo de una vez';
    ol.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { st.i = +b.dataset.g; pintar(); });
    d.querySelector('form').scrollTop = 0;
  };
  d.querySelector('#gAtras').onclick = () => { st.i = Math.max(0, st.i - 1); pintar(); };
  d.querySelector('#gSig').onclick = () => { st.i = Math.min(pasos.length - 1, st.i + 1); pintar(); };
  d.querySelector('#gTodo').onclick = () => { st.todo = !st.todo; localStorage.setItem('cedi.guiaTodo', st.todo ? '1' : '0'); pintar(); };
  // se reinicia al paso 1 cada vez que se abre la ventana (el botón del mapa ya llenó los campos)
  document.querySelector('#mDistrib').addEventListener('click', () => { st.i = 0; pintar(); });
  return {
    /** Abre la guía la primera vez que se ve el gemelo de esta bodega. */
    primeraVez(bodega) { const k = 'cedi.guiaVista.' + bodega; if (localStorage.getItem(k)) return; localStorage.setItem(k, '1'); st.todo = false; document.querySelector('#mDistrib').click(); },
  };
}
