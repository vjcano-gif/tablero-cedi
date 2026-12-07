// Libro de Excel (.xlsx) armado en el navegador, sin librerías: un zip sin compresión con el XML mínimo de cada hoja.
// hojas: [{ nombre, titulo, nota, cols: [{ t, w }], filas: [[valor...]], lista: { col, valores } , color: (fila) => { col, rgb } }]
const xe = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');
const letra = (i) => { let s = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zip(archivos) {   // [{ nombre, texto }] → Blob (método "stored")
  const enc = new TextEncoder(), partes = [], central = []; let off = 0;
  for (const f of archivos) {
    const n = enc.encode(f.nombre), d = enc.encode(f.texto), crc = crc32(d), h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint32(14, crc, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, n.length, true);
    partes.push(h.buffer, n, d);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint32(16, crc, true); c.setUint32(20, d.length, true); c.setUint32(24, d.length, true); c.setUint16(28, n.length, true); c.setUint32(42, off, true);
    central.push(c.buffer, n); off += 30 + n.length + d.length;
  }
  const tam = central.reduce((s, x) => s + x.byteLength, 0), fin = new DataView(new ArrayBuffer(22));
  fin.setUint32(0, 0x06054b50, true); fin.setUint16(8, archivos.length, true); fin.setUint16(10, archivos.length, true); fin.setUint32(12, tam, true); fin.setUint32(16, off, true);
  return new Blob([...partes, ...central, fin.buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

// estilos: 0 normal · 1 título · 2 encabezado · 3 texto largo · 4 casilla para llenar · 5.. relleno de color de la tarea
export function libroXlsx(hojas) {
  const colores = [...new Set(hojas.flatMap(h => h.color ? h.filas.map(h.color).filter(Boolean).map(c => c.rgb) : []))];
  const estiloColor = new Map(colores.map((c, i) => [c, 5 + i]));
  const celda = (ref, v, s) => v == null || v === '' ? (s ? `<c r="${ref}" s="${s}"/>` : '')
    : typeof v === 'number' && isFinite(v) ? `<c r="${ref}"${s ? ` s="${s}"` : ''}><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"${s ? ` s="${s}"` : ''}><is><t xml:space="preserve">${xe(v)}</t></is></c>`;
  const hojaXml = (h) => {
    const nc = h.cols.length, ultima = letra(nc - 1), f0 = 4, largas = new Set(h.cols.map((c, j) => c.largo ? j : -1));
    let x = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">`
      + `<sheetViews><sheetView workbookViewId="0" zoomScale="90">${h.filas.length ? `<pane ySplit="${f0}" topLeftCell="A${f0 + 1}" activePane="bottomLeft" state="frozen"/>` : ''}</sheetView></sheetViews>`
      + `<cols>${h.cols.map((c, j) => `<col min="${j + 1}" max="${j + 1}" width="${c.w || 12}" customWidth="1"/>`).join('')}</cols><sheetData>`
      + `<row r="1">${celda('A1', h.titulo, 1)}</row>` + (h.nota ? `<row r="2" ht="${h.notaAlto || 48}" customHeight="1">${celda('A2', h.nota, 3)}</row>` : '')
      + `<row r="${f0}" ht="32" customHeight="1">${h.cols.map((c, j) => celda(letra(j) + f0, c.t, 2)).join('')}</row>`;
    h.filas.forEach((f, i) => { const r = f0 + 1 + i, col = h.color && h.color(f);
      x += `<row r="${r}">${f.map((v, j) => celda(letra(j) + r, v, col && col.col === j ? estiloColor.get(col.rgb) : h.lista && h.lista.col === j ? 4 : largas.has(j) ? 3 : 0)).join('')}</row>`; });
    x += `</sheetData>`;
    if (h.filas.length && h.filtro !== false) x += `<autoFilter ref="A${f0}:${ultima}${f0 + h.filas.length}"/>`;
    if (h.nota) x += `<mergeCells count="1"><mergeCell ref="A2:${ultima}2"/></mergeCells>`;
    if (h.lista && h.filas.length) { const c = letra(h.lista.col);
      x += `<dataValidations count="1"><dataValidation type="list" allowBlank="1" sqref="${c}${f0 + 1}:${c}${f0 + h.filas.length}"><formula1>"${xe(h.lista.valores.join(','))}"</formula1></dataValidation></dataValidations>`; }
    return x + `</worksheet>`;
  };
  const relleno = (rgb) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${rgb}"/></patternFill></fill>`;
  const estilos = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`
    + `<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><color rgb="FF12404F"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>`
    + `<fills count="${4 + colores.length}"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${relleno('12404F')}${relleno('F1F3F5')}${colores.map(relleno).join('')}</fills>`
    + `<borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="${5 + colores.length}">`
    + `<xf applyAlignment="1"><alignment vertical="top"/></xf><xf fontId="1" applyFont="1"/>`
    + `<xf fontId="2" fillId="2" applyFont="1" applyFill="1" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf>`
    + `<xf applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf><xf fillId="3" applyFill="1"/>`
    + colores.map((c, i) => `<xf fillId="${4 + i}" applyFill="1" applyAlignment="1"><alignment vertical="top"/></xf>`).join('') + `</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  const ns = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  return zip([
    { nombre: '[Content_Types].xml', texto: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${hojas.map((h, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>` },
    { nombre: '_rels/.rels', texto: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { nombre: 'xl/workbook.xml', texto: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${ns}"><sheets>${hojas.map((h, i) => `<sheet name="${xe(h.nombre.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>`
      + `<definedNames>${hojas.map((h, i) => h.filas.length && h.filtro !== false ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${xe(h.nombre.slice(0, 31))}'!$A$4:$${letra(h.cols.length - 1)}$${4 + h.filas.length}</definedName>` : '').join('')}</definedNames></workbook>` },
    { nombre: 'xl/_rels/workbook.xml.rels', texto: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${hojas.map((h, i) => `<Relationship Id="rId${i + 1}" Type="${ns}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${hojas.length + 1}" Type="${ns}/styles" Target="styles.xml"/></Relationships>` },
    { nombre: 'xl/styles.xml', texto: estilos },
    ...hojas.map((h, i) => ({ nombre: `xl/worksheets/sheet${i + 1}.xml`, texto: hojaXml(h) })),
  ]);
}
