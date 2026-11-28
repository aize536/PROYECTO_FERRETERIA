// Neutral description of a report. pdf.js and excel.js draw the same
// description (and VistaReporte shows it on screen), so the PDF, the Excel
// file and the screen always share one layout:
//
//   { titulo, archivo, orientacion, cabecera, secciones: [seccion] }
//   seccion = { titulo, columnas: [columna], filas: [obj], vacio, totales, esResumen }
//   columna = { titulo, campo, tipo, ancho, anchoExcel, alinear, noWrap }
//
// Column types: texto · entero · cantidad · soles · dinero ({ monto, moneda })
// · tc (exchange rate, 4 decimals) · porcentaje. A cell may override its
// column type with { v, tipo } (used by the summary tables, which mix money
// and counts).
import { EMPRESA } from '../utils/empresa'
import { dinero, fechaCorta, fechaHoraReporte, hoyLima, soles } from '../utils/formato'

export const COLORES = {
  marca: '#EA580C', // orange-600, the brand accent
  oscuro: '#1E293B', // slate-800, table headers
  texto: '#0F172A',
  suave: '#64748B',
  borde: '#CBD5E1',
  zebra: '#F1F5F9',
  total: '#FFF7ED',
}

const NUMERICOS = new Set(['entero', 'cantidad', 'soles', 'dinero', 'tc', 'porcentaje'])
export const esNumerico = (tipo) => NUMERICOS.has(tipo)

// Splits a cell into its value and effective type.
export function celda(fila, columna) {
  const crudo = fila[columna.campo]
  if (crudo && typeof crudo === 'object' && 'tipo' in crudo) return { valor: crudo.v, tipo: crudo.tipo }
  return { valor: crudo, tipo: columna.tipo || 'texto' }
}

// Text representation, used by the PDF and the screen.
export function formatear(valor, tipo) {
  if (valor === null || valor === undefined || valor === '') return ''
  switch (tipo) {
    case 'soles':
      return soles(valor)
    case 'dinero':
      return dinero(valor.monto, valor.moneda)
    case 'tc':
      return Number(valor).toFixed(4)
    case 'porcentaje':
      return `${Number(valor).toFixed(2)} %`
    case 'entero':
    case 'cantidad':
      return String(Number(valor))
    default:
      return String(valor)
  }
}

export const textoRango = (desde, hasta) => `Del ${fechaCorta(desde)} hasta ${fechaCorta(hasta)}`

export const sumar = (filas, campo) => Math.round(filas.reduce((s, f) => s + Number(f[campo] || 0), 0) * 100) / 100

// Builds a complete report: header (company, title, user, period, moment)
// and file name. With desde/hasta the header shows the period.
export function reporte({ titulo, archivo, desde, hasta, usuario, orientacion = 'portrait', secciones }) {
  return {
    titulo,
    archivo: `${archivo}_${desde ? `${desde}_a_${hasta}` : hoyLima()}`.replace(/[^\w.-]+/g, '_'),
    orientacion,
    cabecera: {
      ruc: `RUC: ${EMPRESA.ruc}`,
      empresa: EMPRESA.razonSocial,
      titulo: titulo.toUpperCase(),
      rango: desde ? textoRango(desde, hasta) : '',
      usuario: `Usuario: ${usuario || '—'}`,
      emitido: fechaHoraReporte(),
    },
    secciones,
  }
}

// Summary block: on screen it is shown as cards, on paper as a table.
export const resumen = (filas) => ({
  titulo: 'Resumen',
  esResumen: true,
  columnas: [
    { titulo: 'Indicador', campo: 'indicador', ancho: '*', anchoExcel: 34 },
    { titulo: 'Valor', campo: 'valor', ancho: 110, anchoExcel: 18, alinear: 'right' },
    { titulo: 'Detalle', campo: 'detalle', ancho: '*', anchoExcel: 44 },
  ],
  filas,
})

export const fila = (indicador, valor, tipo, detalle = '') => ({ indicador, valor: { v: valor, tipo }, detalle })

// Column shorthands. `ancho` is the PDF width (points or '*'), `excel` the
// Excel width (characters).
export const col = {
  texto: (titulo, campo, ancho = '*', excel = 20, extra = {}) => ({ titulo, campo, ancho, anchoExcel: excel, ...extra }),
  num: (titulo, campo, tipo, ancho = 60, excel = 14, extra = {}) => ({
    titulo,
    campo,
    tipo,
    ancho,
    anchoExcel: excel,
    alinear: 'right',
    ...extra,
  }),
}
