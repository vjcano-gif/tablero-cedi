// Ayuda flotante: explica cada pestaña y cada opción. Abre primero la sección de la pestaña actual.
const G = {
  general: ['Cabecera y datos', [
    ['Cortes (WMS, Ventas, ERP)', 'Fecha de cada fuente y cuántos días de atraso tiene. Son cortes distintos: comparar WMS con ERP no es una conciliación del mismo día.'],
    ['Conectar fuentes', 'Asistente paso a paso: inventario, ubicaciones, artículos y salidas (ventas y traslados). Cada fuente puede ser uno o varios archivos o una carpeta (se unen sus archivos CSV, TXT, TSV, XLSX, XLSM o XLS). Se procesan en este navegador y no se suben a ningún servidor. El tablero recuerda qué columna es cada campo para la próxima vez.'],
    ['Sin artículo identificado', 'Cuando el inventario trae un texto en vez del código del artículo (p. ej. “Artículos combinados”: un LPN con varios artículos sin detalle), esas unidades cuentan en la existencia y la ubicación queda ocupada, pero no entran en la demanda, el DDMRP ni el slotting. Su acción es “Identificar los artículos”.'],
    ['Parámetros', 'Días objetivo de inventario, umbral de baja cobertura (riesgo de agotamiento), umbral de sobrestock, edad para considerar stock antiguo, ventana para “sin venta” y media (30 o 90 días) usada en la cobertura. Son valores de trabajo, no política aprobada; se guardan en este navegador.'],
    ['Exportar', 'Todas las tablas exportan a CSV la selección completa (no solo las filas visibles), con los cortes al final.'],
  ]],
  resumen: ['Resumen operativo', [
    ['Tarjetas', 'Existencia total y disponible, valor contable, riesgo de agotamiento, sin venta, exceso, stock antiguo, restringido y pendientes. Clic en una tarjeta para ver la lista en la Cola de acciones.'],
    ['Disponible', 'Lo que no está restringido, en carga, por caducar ni recogido, y está fuera de las áreas no vendibles (averías, mermas, ajustes: se cambian al cargar datos). Solo lo disponible cuenta para la cobertura.'],
    ['Gráfico de demanda', 'Salidas diarias de los últimos 90 días hasta el corte de ventas, no hasta hoy.'],
    ['Dónde se concentra', 'Áreas con más stock antiguo, no disponible o sin venta.'],
  ]],
  acciones: ['Cola de acciones', [
    ['Filtros', 'Por alerta, área o texto.'],
    ['Priorizar por', 'Criticidad (orden de trabajo 0–100 según los parámetros), valor ERP, unidades o antigüedad.'],
    ['Razón', 'Explica con números por qué el artículo tiene esa acción. “Sin venta” nunca significa obsoleto: puede ser ensamble, consumo interno, referencia nueva o sustitución.'],
    ['Clic en una fila', 'Abre la ficha del artículo: existencia por estado, demanda, contable, antigüedad, slotting y todas sus partidas por ubicación.'],
  ]],
  demanda: ['Demanda y cobertura', [
    ['Media diaria 30 / 90 d', 'Unidades que salen en la ventana (los archivos de ventas y traslados cargados) ÷ 30 o 90 días calendario (los días sin salidas cuentan como cero).'],
    ['30 d vs 30 previos', 'Variación de la demanda. Si el período anterior fue cero, dice “Sin base comparable”.'],
    ['Cobertura', 'Stock disponible ÷ demanda diaria media. Bajo el umbral = riesgo de agotamiento; sobre el umbral = exceso.'],
    ['Días de inventario', 'Existencia total ÷ demanda diaria de 90 días.'],
  ]],
  antiguedad: ['Antigüedad', [
    ['Edad', 'Días desde la recepción de cada partida (si falta, la fecha FIFO). No es fecha de fabricación.'],
    ['Unidades antiguas', 'Solo las partidas con edad mayor o igual al umbral; una partida vieja no vuelve viejo todo el artículo.'],
    ['Vencimiento', 'Opción “Con fecha de caducidad”: vencidos y por vencer. Las caducidades iguales a la recepción se marcan “a validar”.'],
  ]],
  estados: ['Inventario por estado', [
    ['Categorías', 'Disponible, recogido / comprometido, restringido, carga, próximo a caducar, disponible en área no vendible y otros.'],
    ['Tabla de estados', 'Cómo se interpreta cada estado del WMS y cuántas unidades tiene.'],
  ]],
  mapa: ['Gemelo 3D', [
    ['Reabasto (control de resurtido)', 'Indicador “Reabasto”: colorea cada posición de picking con stock según los días que le dura lo que tiene hoy (unidades ÷ venta diaria de 90 días) y si el artículo tiene stock en reserva. Con reserva: rojo = menos de 3 días, resurtir hoy; naranja = 3 a 7 días, programar; verde = 7 a 30 días, bien. Sin reserva (morados): no hay de dónde resurtir, hay que pedir compra o traslado. Azul = más de 30 días, sobra en picking. La lista de trabajo ordena primero los quiebres sin reserva y dice de qué ubicación de reserva bajar y cuántas unidades hay.'],
    ['Calificación oro / plata / bronce', 'Cada área se evalúa aparte. Primero manda la cercanía a la salida: el recorrido hasta la zona de destelle y empaque que atiende el área o, si no está definida, hasta la puerta de muelle más cercana, medido desde el frente del módulo (en el mezanine, hasta la escalera, bajar y luego a la salida). Se reparte en tercios dentro del área: cerca = oro, medio = plata, lejos = bronce. Después la ergonomía. En estibas se mide la altura real de la posición (en el piso, hasta 3,2 m, más alto), igual para picking y reserva, así nunca mejora al subir. Donde toma una persona a mano (canastas, estantería, mezanine), según SST: oro de la rodilla al hombro; bajo la rodilla, plata (hay que agacharse; ahí va lo pesado); sobre el hombro, bronce (requiere banca o levantar el brazo). Las alturas de rodilla y hombro se cambian en los parámetros del slotting.'],
    ['Muelles de cargue', 'Puertas en el borde exterior del área que se indique en Distribución física (área de muelles y número de puertas).'],
    ['Modulas (área MD)', 'Las ubicaciones MOD del WMS son compartimentos de las Modulas (almacenes verticales de bandejas). El código se lee así: MOD0 + Modula (1 dígito) + bandeja (2 dígitos) + compartimento (1 dígito). Ejemplo: MOD01789 = Modula 1, bandeja 79, compartimento 10. Se activa en Distribución física → “Tiene Modulas”. La ficha muestra Modula, bandeja y compartimento; se mueven con Distribución (área MD).'],
    ['Caminar (recorrido a pie)', 'Botón “🚶 Caminar” y luego un clic donde quiere poner al operario: en el piso o sobre el mezanine (un segundo clic en el botón lo pone frente a la vista; Esc cancela). Al mezanine se sube por la escalera; arriba no se puede caer por el borde. Durante el recorrido se ocultan los rótulos para despejar la vista. W A S D o flechas ↑↓: caminar · ← →: girar · Shift: correr · clic en el mapa y mover el mouse: mirar alrededor (Esc suelta el mouse) · V: primera o tercera persona. Velocidad: teclas 1 a 6 (×0,5 a ×4) o los botones − / + del recuadro de abajo; Shift sigue sirviendo para correr. Seleccionar: con el mouse tomado aparece una mira (+) en el centro; clic o F selecciona la ubicación o el módulo que está en la mira y abre su ficha en el panel de la derecha. Rueda del mouse o + / −: acercar o alejar la cámara (acercar del todo pasa a primera persona; de lejos se ve por encima de los racks). Las franjas verdes en el piso son túneles: módulos sin ubicaciones en los niveles de abajo (2 m libres o más), por donde se puede pasar al otro pasillo. Bajo un mezanine se camina entre las columnas. No atraviesa los racks. Abajo se ve en qué área, rack y módulo está. “Salir del recorrido” o Esc vuelve a la vista general en ese punto. Se ve con el indicador y los filtros activos.'],
    ['Mover la vista', 'Botón “Girar / Desplazar” (arriba a la derecha del mapa): define qué hace arrastrar con el botón izquierdo o un dedo. Rueda: acercar o alejar. Flechas del teclado: desplazar (haga clic en el mapa primero). Clic derecho o Ctrl + arrastrar: lo contrario del modo elegido. Clic en una caja: ver su ficha.'],
    ['Buscar', 'Escriba un código de ubicación, un artículo o parte de la descripción. Un artículo resalta en rosado todas sus ubicaciones.'],
    ['Área y Zona', 'Listas de casillas: marque una o varias áreas, y una o varias zonas (picking, picking a todo nivel, Modula, reserva, averías). Sin marcar = todas. “Todas” limpia la selección.'],
    ['Rack, Nivel', 'Filtran lo que se dibuja. Filtrar nunca cambia la posición física de nada.'],
    ['Indicador Conteo', 'Por ubicación: año del último recuento (verde = este año, amarillo = año anterior, naranja = antes, rojo = sin fecha, gris = no está en el maestro). Por módulo: porcentaje de sus ubicaciones contadas este año. La lista de trabajo da las ubicaciones con stock sin contar este año. Fuente: fecha de recuento del maestro; los conteos posteriores a su exportación no se ven.'],
    ['Indicador Zona', '“Zona: picking / picking a todo nivel / reserva” colorea cada ubicación según su zona de recogida del maestro WMS, incluidas las vacías.'],
    ['Indicador', 'Qué significa el color: antigüedad, estado, stock sin venta, rotación, vencimiento, ocupación, días sin movimiento, uni / multiproducto, universo, definición en el maestro y los tres de slotting (zona, tipo de estiba, ABC). La leyenda abajo a la izquierda lo explica; clic en su título para mostrarla u ocultarla.'],
    ['Vista', 'Detalle por ubicación (predeterminada: una caja por nivel y posición, siempre visible), General por módulos (un bloque por módulo) o Automática: desde lejos muestra módulos y al acercarse con la rueda (a menos de unos 90 m) pasa sola a detalle por ubicación, aunque estén todas las áreas; con un área filtrada siempre muestra detalle.'],
    ['Encuadre general / Vista superior', 'Centra la cámara en lo filtrado, en perspectiva o desde arriba.'],
    ['Quitar filtros', 'Vuelve a mostrar todas las áreas.'],
    ['Estantería fantasma', 'Dibuja la estructura de los racks (postes, niveles y volumen translúcido).'],
    ['Rótulos', 'Al acercarse muestra el código AA-RR-MM-NN-PP, las medidas y las unidades de cada ubicación.'],
    ['Lista de trabajo (panel derecho)', 'Qué hacer con el indicador elegido, ubicaciones a atender (clic para ir) y exportación. Aparece cuando no hay nada seleccionado.'],
    ['Cajas tenues', 'Ubicaciones definidas en el maestro pero sin stock. Lo que no está en el maestro ni tiene stock no se dibuja. Los códigos fuera del formato (Modula, PTL, stage) no tienen coordenadas.'],
  ]],
  distribucion: ['Distribución… (orientación del mapa)', [
    ['Fondo, pasillo, frentes', 'Medidas físicas: fondo del rack, pasillo libre entre bloques, frente del módulo de 2 y de 3 posiciones, y frente de los demás.'],
    ['Altura', 'Altura indicada y si es por nivel o de toda la estantería.'],
    ['Medidas por área', 'En el paso “Medidas de los racks”, una fila por área con pasillo, fondo, frente de 2 y de 3 posiciones (largo de la viga), frente de los demás módulos y altura, en metros. Lo vacío toma la medida general. Para un solo rack o unos módulos distintos, use los ajustes finos (remodulación por rangos).'],
    ['Ejes X, Y, Z', 'El círculo de la esquina inferior derecha del 3D muestra hacia dónde apuntan los ejes con la cámara actual: X rojo, Y verde (altura), Z azul. En el mapa, las flechas de colores salen del origen 0, 0, 0, desde donde se miden las X y Z de “Ubicar las áreas”.'],
    ['Ancho de los módulos', 'Regla de frentes (2,4 / 2,6 m por defecto) o las anchuras del maestro de ubicaciones.'],
    ['X, Y, Z', 'Dónde se ubica el origen del área (inicio del módulo 01, pared del rack 00), en metros.'],
    ['Giro (°)', 'Rota el área completa sobre su origen.'],
    ['Escala', '1 = metros reales.'],
    ['Espejo módulos', 'Invierte el sentido longitudinal: el módulo 01 pasa al otro extremo.'],
    ['Espejo racks', 'Pasa la pared y el rack 00 al lado opuesto. Si varias áreas comparten ejes, aplique el mismo espejo a todas para que sigan juntas.'],
    ['Remodulación por rangos', 'Para un área, unos racks y opcionalmente unos módulos: frente del módulo, fondo, alto de nivel, posiciones por nivel, número de niveles, número de módulos y pasillo antes del rack. Así un área puede tener tamaños distintos. Los módulos nuevos se dibujan en naranja y se compara cuántas ubicaciones hay hoy contra las de la propuesta. Las ubicaciones que no caben quedan marcadas en su ficha. “Posiciones por fila” sirve para áreas donde el WMS registra un solo nivel con muchas posiciones: las reparte en filas hacia arriba. “Numeración” (fila por fila o columna por columna) y “Posición 01” (abajo o arriba) definen el orden; compárelo con el piso: si la posición 02 está al lado de la 01 es fila por fila, si está encima o debajo, columna por columna.'],
    ['Grupos de racks', 'Mueven solo algunos racks de un área (ej. 1-7) en X y Z, con espejo de sus módulos o invirtiendo su orden. Sirve cuando un área tiene racks que siguen a lo largo de otros en vez de estar detrás.'],
    ['Destellos, punto de salida y flujo por área', 'En el paso “Muelles y destello”: cada zona de destelle y empaque se escribe como “Nombre: áreas: palabras”. Su punto de salida queda entre esas áreas o donde se marque con “Marcar en el mapa” (un clic en el piso del 3D; Esc cancela). En “Hacia dónde fluye cada área” se elige para cada área un destello, los muelles o Automático. Las medallas oro, plata y bronce y el ahorro del picking por ondas se miden hacia ese punto. En el 3D cada destello se ve como un poste morado con su nombre.'],
    ['Restablecer todo', 'Vuelve a la cuadrícula automática y a las medidas iniciales.'],
    ['Corregir un módulo', 'Clic en un módulo del mapa → “Corregir este módulo”: frente, posiciones por nivel, alto de nivel y tipo.'],
  ]],
  slotting: ['Slotting', [
    ['Hoy frente al propuesto', 'Compara los indicadores de hoy con cómo quedarían si se ejecutan las tareas. Con el archivo de operaciones de reabastecimiento conectado, también compara el slotting amarrado en el WMS con el ideal: medalla, máximo corto, amarrados sin venta y artículos con venta sin slotting.'],
    ['Ubicación ideal', 'Lista de cada artículo con su ABC del flujo y su ABC dentro del área, la posición de hoy con su capacidad en unidades y cajas, la medalla que le toca y la tarea que lo corrige. Se filtra por área, ABC y estado, y se exporta a CSV.'],
    ['Zona dorada y viga por área', 'En Detalle → parámetros: rodilla, hombro y alto de la viga por área (SST). Vacío = el general.'],
    ['Nuevos y sin venta', 'Antes de proponer tareas, la pestaña pregunta: cuántos días un artículo cuenta como nuevo (por la fecha de alta del archivo de artículos; sin ella, nunca vendido y recibido en esos días), dónde se ubica un nuevo (como A, B, C o en reserva; es un piso, si ya vende más se queda con su clase) qué hacer con los sin venta en 90 días (solo sacarlos de oro, todos a bronce, a reserva o dejarlos) y si los C que solo están en reserva reciben picking cuando hay espacio. Se cambia con “Cambiar” en la tarjeta de la regla.'],
    ['Capacidad instalada vs requerida', 'Posiciones de picking que hay (por medalla y por área; vacías, ocupadas por artículos con venta y ocupadas solo por sin venta) frente a las que pide el slotting: 1 por artículo que debe estar en picking, o más si su cara no aguanta los días mínimos. El balance total puede ser positivo aunque un área esté llena: mire la tabla por área, porque el slotting busca espacio en la misma área de la reserva.'],
    ['Bajada preventiva', 'Sin datos de las olas: artículos que se venden y dependen de la reserva (sin posición de picking o con picking para menos de un día), ordenados por la probabilidad de pedirse hoy según su venta promedio. Bajarlos al inicio del turno evita parar la recogida. Respeta el cupo de resurtidos al día y se exporta a CSV.'],
    ['Slotting por flujo', 'Si en Conectar fuentes se definen flujos de demanda por prefijo del pedido (ej. “Maquila: PET, PEE, PEA: M”), arriba aparece “Slotting de”: cada flujo usa solo la demanda de sus pedidos y solo reubica dentro de sus áreas; General usa los demás pedidos en las demás áreas.'],
    ['Tamaño de ubicación sugerido', 'Con la caja del artículo (unidades por caja × volumen unitario) y la capacidad volumétrica de la ubicación (la del WMS o alto × largo × ancho): cuántas cajas caben hoy, cuántas necesita para los días mínimos y máximos de cara, y el tamaño de ubicación de picking más pequeño donde caben. Veredicto: pequeña, adecuada o grande para lo que vende.'],
    ['Calidad del slotting', 'Puntaje de 0 a 100 del CEDI, de cada área y de cada tipo de zona: 50 % líneas de artículos A que salen de ubicaciones oro (plata vale la mitad), 25 % ubicaciones oro que no están ocupadas por C o sin venta, 25 % posiciones de A y B que aguantan la cobertura mínima. Oro ≥ 75, plata ≥ 50.'],
    ['Cobertura de la posición', 'Días de venta que aguanta la posición de picking llena: unidades que caben (volumen de la ubicación × % aprovechable ÷ volumen unitario del ERP) ÷ venta diaria de 90 días. Si el artículo tiene varias caras, se suman. Una posición bajo el mínimo obliga a resurtir a diario aunque el artículo esté en oro.'],
    ['Resurtidos al día', 'Cuántas veces al día hay que bajar de reserva con las posiciones como están hoy. Escriba cuántos alcanza a hacer la operación y la tarjeta avisa si no da.'],
    ['Tareas', 'Resurtir hoy, mover A a oro, cambiar a ubicación más grande, crear posición de picking, sin respaldo en reserva y liberar oro. Cada una dice de dónde a dónde, cuánto, y cómo queda la cobertura. Clic en la ubicación para verla en el Gemelo 3D; se exportan a CSV.'],
    ['En el Gemelo 3D', 'Indicador “Slotting: cobertura de la posición de picking”, placa con los días en cada posición (junto a la medalla), resumen de cobertura del CEDI y del filtro arriba a la izquierda, y en la ficha de la ubicación la reserva con más inventario.'],
    ['Zonas', 'Picking (picking, PTL, cluster), Picking a todo nivel, Modula y Reserva (almacenamiento, reabasto, respaldo, reserva), según la zona de recogida del maestro.'],
    ['Tipo de estiba', 'Por ancho × largo del maestro: estiba completa, 80×120, media, tercio, cuarto, quinto, canastas, gavetas, bandeja Modula.'],
    ['ABC por frecuencia', 'Por líneas de pedido de 90 días (no unidades): los A son los que más visitas de picking generan.'],
    ['Zona dorada', 'Ubicaciones de picking con la base a la altura de la mano (≤ altura dorada). Modula cuenta como dorada.'],
    ['Parámetros', 'Umbrales de A y B, altura dorada, peso “pesado”, días mínimos y máximos de la cara de picking, máximo de ubicaciones de picking por artículo y llenado mínimo de una estiba. Pulse Recalcular.'],
    ['Recomendaciones', 'Asignar picking, bajar a zona dorada, bajar por peso, ampliar cara, liberar zona dorada, pasar excedente a reserva, consolidar, uniproducto para el A. Clic en una tarjeta para listarlos.'],
    ['Matriz zona × estiba', 'Definidas, ocupadas, uniproducto, multiproducto, unidades, mezcla ABC y llenado por volumen. Clic en una fila para ver sus artículos.'],
  ]],
  ddmrp: ['DDMRP', [
    ['Amortiguador', 'Por artículo: amarillo = consumo promedio diario (ADU) × lead time; rojo = amarillo × factor de lead time × (1 + factor de variabilidad); verde = el mayor de ADU × ciclo de pedido, el rojo base y el lote mínimo. Topes: rojo, rojo + amarillo, y verde encima.'],
    ['Flujo neto', 'Disponible + órdenes abiertas (si el archivo de artículos las trae) − demanda calificada: pedidos de clientes pendientes con fecha de demanda vencida o de hoy, si las salidas traen estados de pedido. Lo cancelado en 90 días se muestra aparte y se puede sumar al consumo (ADU).'],
    ['Sugerido', 'Cuando el flujo neto cae en amarillo o rojo: lo que falta para llegar al tope verde, redondeado al lote mínimo.'],
    ['Historial', 'Con el historial diario de existencias (por ejemplo, el contable del ERP de cada día) se ve en qué zona estuvo cada artículo cada día, contra su amortiguador de hoy.'],
    ['Parámetros', 'Lead time por defecto, ciclo de pedido y factores de lead time y variabilidad. Son valores de trabajo para empezar: defina los perfiles con su equipo.'],
  ]],
  fuentes: ['Fuentes y calidad', [
    ['Cortes por fuente', 'Archivo usado, fecha y cómo se validó.'],
        ['Ventas', 'Cobertura de fechas y superposición entre archivos (cada día se toma del archivo que más líneas trae).'],
    ['ERP y ubicaciones', 'Consistencia del valor contable y cuántas ubicaciones son válidas, excepciones o no están en el maestro.'],
  ]],
};
const ORDEN = ['resumen', 'acciones', 'demanda', 'antiguedad', 'estados', 'mapa', 'distribucion', 'slotting', 'ddmrp', 'fuentes', 'general'];

export function instalarAyuda(vistaActual) {
  const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const b = document.createElement('button');
  b.id = 'btnAyuda'; b.className = 'ayuda-flotante'; b.type = 'button'; b.textContent = '?';
  b.title = 'Ayuda: qué es cada opción'; b.setAttribute('aria-label', 'Ayuda');
  document.body.appendChild(b);
  b.onclick = () => {
    const v = vistaActual(), dist = document.querySelector('#dlgDistrib[open]');
    const primero = dist ? 'distribucion' : v, orden = [primero, ...(v === 'mapa' && !dist ? ['distribucion'] : []), ...ORDEN.filter(k => k !== primero && !(v === 'mapa' && k === 'distribucion'))];
    document.querySelector('#cajonCuerpo').innerHTML = `<h2>Ayuda</h2><div class="nota-mini">Primero lo de la pantalla actual. Toque un título para abrir o cerrar.</div>` +
      orden.map((k, n) => `<details class="ayuda" ${n === 0 ? 'open' : ''}><summary>${esc(G[k][0])}</summary><dl>${G[k][1].map(([t, d]) => `<dt>${esc(t)}</dt><dd>${esc(d)}</dd>`).join('')}</dl></details>`).join('');
    document.querySelector('#cajon').hidden = false;
  };
  // La ventana Distribución es modal (bloquea el resto): lleva su propia ayuda desplegable.
  const form = document.querySelector('#dlgDistrib form');
  if (form && !form.querySelector('.ayuda')) {
    const d = document.createElement('details'); d.className = 'ayuda';
    d.innerHTML = `<summary>? Ayuda: qué es cada opción</summary><dl>${G.distribucion[1].map(([t, x]) => `<dt>${esc(t)}</dt><dd>${esc(x)}</dd>`).join('')}</dl>`;
    form.insertBefore(d, form.children[1]);
  }
}
