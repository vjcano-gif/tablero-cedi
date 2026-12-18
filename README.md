# Tablero CEDI

Tablero de inventario con gemelo 3D de la bodega y slotting. Funciona en el navegador: abra la página, cargue sus archivos y listo.

**Privacidad:** los archivos se leen y se procesan **en su navegador**. No se suben a ningún servidor. El resultado queda guardado en ese navegador (IndexedDB) hasta que cargue otros o use "Borrar los datos de este navegador".

## Cómo se usa

Al entrar, el asistente **Conectar fuentes** lo guía paso a paso:

1. Nombre de la bodega.
2. Inventario (obligatorio).
3. Ubicaciones.
4. Artículos.
5. Historial diario de existencias.
6. Slotting del WMS (operaciones de reabastecimiento).
7. Salidas.
8. Revisar y procesar.

En cada fuente puede escoger **uno o varios archivos** o **una carpeta**. De una carpeta se unen todos los archivos legibles, también los de subcarpetas.

- Formatos: CSV, TXT y TSV (separados por coma, punto y coma, tabulador o barra) y Excel XLSX, XLSM y XLS.
- Para cada archivo, el tablero propone qué columna es cada campo según los encabezados y lo recuerda para la próxima vez.
- Los archivos con los mismos encabezados comparten el mapeo: corrija uno y se aplica a todos.

## Archivos

| Fuente | ¿Obligatoria? | Campos (* = requerido) |
|---|---|---|
| Inventario por ubicación | Sí | Artículo*, Ubicación*, Cantidad*, Descripción, Área, Estado, LPN, Fecha de recepción, Fecha FIFO, Caducidad, Último movimiento |
| Ubicaciones (visualización de ubicaciones del WMS) | No | Ubicación*, Área, Alto / Largo / Ancho (cm), Zona de recogida (picking / reserva), Estado, Fecha de conteo |
| Artículos / contable | No | Artículo*, Costo, Valor, Saldos, Sublínea, Marca, Peso, Volumen, Lead time, Lote mínimo, Órdenes abiertas |
| Historial diario de existencias | No, una foto por día | Artículo*, Cantidad*, Disponible. Por ejemplo, el contable del ERP de cada día. La fecha sale del nombre del archivo y los días ya leídos se guardan resumidos. |
| Slotting del WMS (operaciones de reabastecimiento) | Sí | Artículo*, Ubicación*, Máximo y Mínimo de unidades, Zona de movimiento. Es el slotting amarrado hoy: la pestaña Slotting lo compara con el ideal y usa el máximo como capacidad de la ubicación |
| Ventas y traslados (salidas) | No | Fecha*, Artículo*, Cantidad* |

- **Archivos sin fila de encabezado:** ponga 0 en "Fila del encabezado" y elija las columnas por número. Si hay filas de título antes del encabezado, indique en qué fila está.
- **Salidas con otras bodegas o motivos:** use los filtros. Por ejemplo, Unidad = MI_BODEGA y Motivo = VENTA.
- **Un solo archivo de estado de pedidos** (ventas y traslados juntos) también sirve: use la fecha y la cantidad enviadas y filtre por el estado de enviado. La casilla "Quitar filas repetidas idénticas" viene desmarcada: en un archivo de pedidos, varias líneas iguales de 1 unidad en el mismo pedido son unidades reales. Márquela solo si su exportación duplica líneas. Si trae una columna de estado, el asistente pide qué valores son **enviado** (demanda), **pendiente** (demanda calificada que el DDMRP descuenta del flujo neto) y **cancelado** (venta no atendida, que se puede sumar al consumo).
- **Fechas repetidas:** si una fecha aparece en varios archivos de salidas, se toma del archivo que trae más líneas ese día, para no duplicar exportaciones que se solapan.
- **Archivos grandes:** los CSV de varios GB se leen por partes.

## Qué incluye

- Resumen operativo, cola de acciones, demanda y cobertura, antigüedad e inventario por estado.
- **Gemelo 3D:**
  - Detecta el formato del código de ubicación y arma las áreas automáticamente.
  - Una guía paso a paso lo acompaña a armar el layout: formato, muelles y destello, medidas, ubicación de las áreas y ajustes finos.
  - Medidas por área (pasillo, fondo, frente de la viga, altura) y ejes X, Y, Z visibles en el 3D.
  - Los puntos de salida (destellos y empaque) se marcan con un clic en el mapa, y para cada área se elige hacia dónde fluye; las medallas oro, plata y bronce se miden hacia ese punto.
  - La distribución se ajusta en "Distribución física" y se guarda por bodega.
  - Incluye recorrido a pie y calificación oro / plata / bronce de las ubicaciones.
- **DDMRP:**
  - Amortiguador por artículo: zonas roja, amarilla y verde a partir del consumo promedio diario, el lead time y la variabilidad.
  - Posición de flujo neto, órdenes sugeridas e historial de la existencia contra el amortiguador.
  - Los factores se ajustan en la misma pestaña.
- **Slotting:**
  - Calidad, cobertura de las posiciones de picking y tareas de reubicación.
  - Antes de proponer tareas pregunta la regla para artículos nuevos (cuándo lo son y dónde ubicarlos) para los sin venta (sacarlos de oro, a bronce, a reserva o dejarlos) y para los C que solo están en reserva.
  - Capacidad de picking instalada frente a la requerida, por medalla y por área.
  - Necesidad de ubicaciones: con la política de días por clase (A, B, C) y la ocupación objetivo, cuántas posiciones de picking pide el portafolio por área, tipo, tamaño y medalla (A oro, B plata, C bronce), frente a las instaladas, y cuántas de reserva.
- **Capacidades creíbles**: si la capacidad volumétrica del WMS y las medidas de una ubicación difieren más de un 25 %, se calcula con la menor y la tarea pide validarla en piso; un volumen unitario más denso que el acero se trata como «sin volumen». Al crear picking, B prefiere plata, un C nunca ocupa oro y se agota el área propia antes de proponer otra. Pruebas en `tests/cedi-auditoria.mjs`.
  - Tamaño de ubicación sugerido: con la capacidad volumétrica de cada ubicación y la caja de cada artículo (unidades por caja × volumen), en cajas completas.
  - Flujos de demanda por prefijo del pedido (ej. maquila vs. general): cada flujo con su propio slotting y sus áreas.
  - Bajada preventiva: sin datos de las olas, lista lo que conviene bajar de reserva al inicio del turno según la venta promedio.
  - Ahorro estimado para picking por ondas, medido hacia las zonas de destelle y empaque que se configuren.

## Publicarlo o correrlo localmente

Son archivos estáticos. En GitHub Pages basta con publicar la rama principal. En un equipo, se puede servir con cualquier servidor estático, por ejemplo:

```
python -m http.server 8000
```

Luego abra `http://localhost:8000`.

Para leer Excel se usa [SheetJS](https://sheetjs.com) 0.20.3, incluida en `vendor/xlsx.mjs` (licencia Apache 2.0 en `vendor/LICENSE-sheetjs.txt`); la página no depende de ningún CDN. Para el 3D se usa [three.js](https://threejs.org); su licencia está en `vendor/LICENSE-three.txt`.
