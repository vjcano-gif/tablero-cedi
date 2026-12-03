# Tablero CEDI

Tablero de inventario con gemelo 3D de la bodega y slotting. Funciona en el navegador: abra la página, cargue sus archivos y listo.

**Privacidad:** los archivos se leen y se procesan **en su navegador**. No se suben a ningún servidor. El resultado queda guardado en ese navegador (IndexedDB) hasta que cargue otros o use "Borrar los datos de este navegador".

## Cómo se usa

1. Abra la página y pulse **Cargar datos…**.
2. Escoja sus archivos (Excel `.xlsx` o CSV). Para cada uno, revise qué columna corresponde a cada campo. El tablero lo propone solo según los encabezados y lo recuerda para la próxima vez.
3. Pulse **Procesar y abrir el tablero**.

## Archivos

| Archivo | ¿Obligatorio? | Campos (* = requerido) |
|---|---|---|
| Inventario por ubicación | Sí | Artículo*, Ubicación*, Cantidad*, Descripción, Área, Estado, LPN, Fecha de recepción, Fecha FIFO, Caducidad, Último movimiento |
| Maestro de ubicaciones | No | Ubicación*, Área, Alto / Largo / Ancho (cm), Zona de recogida (picking / reserva), Estado, Fecha de conteo |
| Maestro de artículos / contable | No | Artículo*, Costo, Valor, Saldos, Sublínea, Marca, Peso, Volumen |
| Ventas y traslados (salidas) | No, varios archivos | Fecha*, Artículo*, Cantidad* |

- **Archivos sin fila de encabezado:** ponga 0 en "Fila del encabezado" y elija las columnas por número.
- **Salidas con otras bodegas o motivos:** use los filtros. Por ejemplo, Unidad = MI_BODEGA y Motivo = VENTA.
- **Fechas repetidas:** si una fecha aparece en varios archivos de salidas, se toma del archivo que trae más líneas ese día, para no duplicar exportaciones que se solapan.
- **Archivos grandes:** los CSV de varios GB se leen por partes.

## Qué incluye

- Resumen operativo, cola de acciones, demanda y cobertura, antigüedad e inventario por estado.
- **Gemelo 3D:**
  - Detecta el formato del código de ubicación y arma las áreas automáticamente.
  - La distribución se ajusta en "Distribución física" y se guarda por bodega.
  - Incluye recorrido a pie y calificación oro / plata / bronce de las ubicaciones.
- **Slotting:**
  - Calidad, cobertura de las posiciones de picking y tareas de reubicación.
  - Ahorro estimado para picking por ondas, medido hacia las zonas de destelle y empaque que se configuren.

## Publicarlo o correrlo localmente

Son archivos estáticos. En GitHub Pages basta con publicar la rama principal. En un equipo, se puede servir con cualquier servidor estático, por ejemplo:

```
python -m http.server 8000
```

Luego abra `http://localhost:8000`.

Para leer Excel se usa [SheetJS](https://sheetjs.com), que se descarga desde su CDN al cargar un `.xlsx`. Para el 3D se usa [three.js](https://threejs.org); su licencia está en `vendor/LICENSE-three.txt`.
