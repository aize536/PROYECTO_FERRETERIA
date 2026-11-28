// Excel export with ExcelJS. Draws the same report description as pdf.js:
// the same two-row header, section titles, dark table headers, zebra rows
// and totals, with real numbers (not text) so the sheet can be recalculated.
import { EMPRESA } from '../utils/empresa'
import { celda, COLORES } from './modelo'

const argb = (hex) => `FF${hex.replace('#', '')}`
const relleno = (hex) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb: argb(hex) } })
const borde = (hex, style = 'thin') => ({ style, color: { argb: argb(hex) } })
const FUENTE = 'Calibri'

const FORMATOS = {
  soles: '"S/" #,##0.00',
  tc: '0.0000',
  entero: '0',
  cantidad: 'General',
  porcentaje: '0.00" %"',
}

// Value and number format of a cell for Excel.
function valorExcel(valor, tipo) {
  if (valor === null || valor === undefined || valor === '') return { value: null }
  if (tipo === 'dinero') {
    return { value: Number(valor.monto), numFmt: `"${valor.moneda === 'USD' ? 'US$' : 'S/'}" #,##0.00` }
  }
  if (FORMATOS[tipo]) return { value: Number(valor), numFmt: FORMATOS[tipo] }
  return { value: String(valor) }
}

// Splits the sheet width in three blocks (left, center, right) for the header.
function bloques(n) {
  const lado = Math.max(1, Math.floor(n / 3))
  return [
    [1, lado],
    [lado + 1, n - lado],
    [n - lado + 1, n],
  ]
}

function cabeceraExcel(hoja, c, n) {
  const filas = [
    [
      { texto: c.ruc, font: { bold: true }, alinear: 'left' },
      { texto: c.titulo, font: { bold: true, size: 13, color: { argb: argb(COLORES.marca) } }, alinear: 'center' },
      { texto: c.usuario, font: {}, alinear: 'right' },
    ],
    [
      { texto: c.empresa, font: { bold: true, color: { argb: argb(COLORES.oscuro) } }, alinear: 'left' },
      { texto: c.rango, font: { color: { argb: argb(COLORES.suave) } }, alinear: 'center' },
      { texto: c.emitido, font: { color: { argb: argb(COLORES.suave) } }, alinear: 'right' },
    ],
  ]
  filas.forEach((partes, i) => {
    const r = i + 1
    hoja.getRow(r).height = i === 0 ? 22 : 18
    bloques(n).forEach(([desde, hasta], j) => {
      if (hasta > desde) hoja.mergeCells(r, desde, r, hasta)
      const cel = hoja.getCell(r, desde)
      cel.value = partes[j].texto || null
      cel.font = { name: FUENTE, size: 10, ...partes[j].font }
      cel.alignment = { horizontal: partes[j].alinear, vertical: 'middle' }
    })
  })
  for (let col = 1; col <= n; col++) hoja.getCell(2, col).border = { bottom: borde(COLORES.marca, 'medium') }
}

// Sheet columns used by each column of a section. The widest table defines
// the sheet's columns; a section with fewer columns (summary, payment
// methods) spreads each of its columns over several merged sheet columns,
// in proportion to its width, so it never distorts the main table.
function tramos(columnas, anchosHoja) {
  const n = anchosHoja.length
  if (columnas.length >= n) return columnas.map((_, i) => [i + 1, i + 1])
  const total = anchosHoja.reduce((a, b) => a + b, 0)
  const pedido = columnas.reduce((a, c) => a + (c.anchoExcel || 12), 0)
  const resultado = []
  let desde = 1
  let acumulado = 0
  let objetivo = 0
  columnas.forEach((c, k) => {
    objetivo += ((c.anchoExcel || 12) / pedido) * total
    const restantes = columnas.length - k - 1
    let hasta = desde
    acumulado += anchosHoja[hasta - 1]
    // Take more sheet columns while it gets closer to the target and leaves
    // at least one column for each remaining section column.
    while (hasta < n - restantes && Math.abs(acumulado + anchosHoja[hasta] - objetivo) < Math.abs(acumulado - objetivo)) {
      hasta++
      acumulado += anchosHoja[hasta - 1]
    }
    if (restantes === 0) hasta = n
    resultado.push([desde, hasta])
    desde = hasta + 1
  })
  return resultado
}

// Writes a value over a range of sheet columns (merged when it spans more
// than one) and gives every cell of the range the same style.
function pintar(hoja, r, [desde, hasta], value, estilo = {}) {
  if (hasta > desde) hoja.mergeCells(r, desde, r, hasta)
  for (let c = desde; c <= hasta; c++) {
    const cel = hoja.getCell(r, c)
    if (c === desde) cel.value = value
    Object.assign(cel, estilo)
  }
}

function seccionExcel(hoja, seccion, filaInicio, anchosHoja) {
  const { columnas, filas, totales } = seccion
  const n = anchosHoja.length
  const rangos = tramos(columnas, anchosHoja)
  const ultima = rangos[rangos.length - 1][1]
  let r = filaInicio

  pintar(hoja, r, [1, n], seccion.titulo.toUpperCase(), {
    font: { name: FUENTE, size: 10, bold: true, color: { argb: argb(COLORES.marca) } },
  })
  hoja.getRow(r).height = 18
  r++

  columnas.forEach((col, i) =>
    pintar(hoja, r, rangos[i], col.titulo.toUpperCase(), {
      font: { name: FUENTE, size: 9, bold: true, color: { argb: 'FFFFFFFF' } },
      fill: relleno(COLORES.oscuro),
      alignment: { horizontal: col.alinear || 'left', vertical: 'middle', wrapText: true },
    }),
  )
  hoja.getRow(r).height = 20
  r++

  if (!filas.length) {
    pintar(hoja, r, [1, ultima], seccion.vacio || 'Sin registros.', {
      font: { name: FUENTE, size: 9, italic: true, color: { argb: argb(COLORES.suave) } },
      alignment: { horizontal: 'center' },
    })
    return r + 1
  }

  filas.forEach((f, k) => {
    columnas.forEach((col, i) => {
      const { valor, tipo } = celda(f, col)
      const { value, numFmt } = valorExcel(valor, tipo)
      pintar(hoja, r, rangos[i], value, {
        ...(numFmt ? { numFmt } : {}),
        font: { name: FUENTE, size: 9, color: { argb: argb(COLORES.texto) } },
        alignment: { horizontal: col.alinear || 'left', vertical: 'top', wrapText: true },
        border: { bottom: borde(COLORES.borde, 'hair') },
        ...(k % 2 === 1 ? { fill: relleno(COLORES.zebra) } : {}),
      })
    })
    r++
  })

  if (totales) {
    columnas.forEach((col, i) => {
      const v = totales[col.campo]
      const { value, numFmt } = typeof v === 'string' ? { value: v } : valorExcel(v, col.tipo)
      pintar(hoja, r, rangos[i], value, {
        ...(numFmt ? { numFmt } : {}),
        font: { name: FUENTE, size: 9, bold: true },
        fill: relleno(COLORES.total),
        alignment: { horizontal: col.alinear || 'left' },
        border: { top: borde(COLORES.marca) },
      })
    })
    r++
  }
  return r
}

export async function generarExcel(reporte) {
  const { default: ExcelJS } = await import('exceljs')
  const libro = new ExcelJS.Workbook()
  libro.creator = EMPRESA.razonSocial
  libro.created = new Date()

  // The table with the most columns defines the sheet's columns and widths.
  const principal = reporte.secciones.reduce((a, b) => (b.columnas.length > a.columnas.length ? b : a))
  const n = Math.max(3, principal.columnas.length)
  const anchos = Array.from({ length: n }, (_, i) => Math.max(8, principal.columnas[i]?.anchoExcel || 12))
  const hoja = libro.addWorksheet(reporte.titulo.slice(0, 31), {
    views: [{ state: 'frozen', ySplit: 2, showGridLines: false }],
    pageSetup: {
      paperSize: 9, // A4
      orientation: reporte.orientacion,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: '1:2',
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.2, footer: 0.3 },
    },
    // In Excel headers and footers "&" starts a code: a literal ampersand is "&&".
    headerFooter: { oddFooter: `&L&8${`${EMPRESA.razonSocial} · ${reporte.titulo}`.replace(/&/g, '&&')}&R&8Página &P de &N` },
  })

  anchos.forEach((ancho, i) => {
    hoja.getColumn(i + 1).width = ancho
  })

  cabeceraExcel(hoja, reporte.cabecera, n)
  let fila = 4
  for (const seccion of reporte.secciones) fila = seccionExcel(hoja, seccion, fila, anchos) + 1

  const buffer = await libro.xlsx.writeBuffer()
  return new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}
