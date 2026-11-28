// PDF documents with pdfMake: general reports (A4) and the sales receipt
// (80 mm ticket). pdfMake is loaded on demand, so it only weighs on the
// bundle when someone actually opens a PDF.
import monoRegular from '@fontsource/roboto-mono/files/roboto-mono-latin-400-normal.woff?url'
import monoNegrita from '@fontsource/roboto-mono/files/roboto-mono-latin-700-normal.woff?url'
import { EMPRESA } from '../utils/empresa'
import { dinero, fechaHora, numeroComprobante } from '../utils/formato'
import { celda, COLORES, esNumerico, formatear } from './modelo'

// Base64 of a font file served by Vite (pdfMake's virtual file system
// takes base64 strings).
async function base64(url) {
  const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer())
  let binario = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binario)
}

let cargado

async function pdfMake() {
  if (!cargado) {
    cargado = Promise.all([
      import('pdfmake/build/pdfmake'),
      import('pdfmake/build/vfs_fonts'),
      base64(monoRegular),
      base64(monoNegrita),
    ]).then(([{ default: pdf }, { default: vfs }, regular, negrita]) => {
      pdf.addVirtualFileSystem({ ...vfs, 'RobotoMono-Regular.woff': regular, 'RobotoMono-Bold.woff': negrita })
      // The ticket uses an EMBEDDED monospace font: the standard PDF Courier
      // is not embedded and each viewer replaces it with a font of different
      // metrics, which made lines overlap.
      pdf.addFonts({
        Mono: {
          normal: 'RobotoMono-Regular.woff',
          bold: 'RobotoMono-Bold.woff',
          italics: 'RobotoMono-Regular.woff',
          bolditalics: 'RobotoMono-Bold.woff',
        },
      })
      // Documents only use embedded fonts: no external resource is ever fetched.
      pdf.setUrlAccessPolicy(() => false)
      return pdf
    })
  }
  return cargado
}

export async function generarPdf(definicion) {
  const pdf = await pdfMake()
  return pdf.createPdf(definicion).getBlob()
}

// ---------------------------------------------------------------- reports

const MARGEN_X = 32

function cabeceraPdf(c) {
  return {
    margin: [MARGEN_X, 22, MARGEN_X, 0],
    table: {
      widths: ['*', '*', '*'],
      body: [
        [
          { text: c.ruc, bold: true },
          { text: c.titulo, bold: true, fontSize: 11, color: COLORES.marca, alignment: 'center' },
          { text: c.usuario, alignment: 'right' },
        ],
        [
          { text: c.empresa, bold: true, color: COLORES.oscuro },
          { text: c.rango || ' ', alignment: 'center', color: COLORES.suave },
          { text: c.emitido, alignment: 'right', color: COLORES.suave },
        ],
      ],
    },
    layout: {
      hLineWidth: (i, node) => (i === node.table.body.length ? 1.5 : 0),
      hLineColor: () => COLORES.marca,
      vLineWidth: () => 0,
      paddingLeft: () => 0,
      paddingRight: () => 0,
      paddingTop: () => 1.5,
      paddingBottom: (i) => (i === 1 ? 6 : 1.5),
    },
  }
}

function tablaPdf(seccion) {
  const { columnas, filas, totales } = seccion
  const encabezado = columnas.map((col) => ({
    text: col.titulo.toUpperCase(),
    style: 'th',
    alignment: col.alinear || 'left',
  }))

  const cuerpo = filas.length
    ? filas.map((f) =>
        columnas.map((col) => {
          const { valor, tipo } = celda(f, col)
          return { text: formatear(valor, tipo), alignment: col.alinear || 'left', noWrap: col.noWrap || esNumerico(tipo) }
        }),
      )
    : [[{ text: seccion.vacio || 'Sin registros.', colSpan: columnas.length, alignment: 'center', italics: true, color: COLORES.suave }, ...columnas.slice(1).map(() => ({}))]]

  const filaTotal =
    totales && filas.length
      ? [
          columnas.map((col) => {
            const v = totales[col.campo]
            return { text: typeof v === 'string' ? v : formatear(v, col.tipo), bold: true, alignment: col.alinear || 'left' }
          }),
        ]
      : []

  const total = 1 + cuerpo.length + filaTotal.length
  return {
    table: {
      headerRows: 1,
      dontBreakRows: true,
      widths: columnas.map((c) => c.ancho || '*'),
      body: [encabezado, ...cuerpo, ...filaTotal],
    },
    layout: {
      fillColor: (i) => {
        if (i === 0) return COLORES.oscuro
        if (filaTotal.length && i === total - 1) return COLORES.total
        return i % 2 === 0 ? COLORES.zebra : null
      },
      hLineWidth: (i) => (i === 0 || i === total ? 0 : filaTotal.length && i === total - 1 ? 1 : 0.4),
      hLineColor: (i) => (filaTotal.length && i === total - 1 ? COLORES.marca : COLORES.borde),
      vLineWidth: () => 0,
      paddingLeft: () => 5,
      paddingRight: () => 5,
      paddingTop: () => 3.5,
      paddingBottom: () => 3.5,
    },
  }
}

export function documentoReporte(reporte) {
  const contenido = reporte.secciones.flatMap((s, i) => [
    {
      text: s.titulo.toUpperCase(),
      style: 'seccion',
      margin: [0, i === 0 ? 0 : 16, 0, 6],
    },
    tablaPdf(s),
  ])

  return {
    pageSize: 'A4',
    pageOrientation: reporte.orientacion,
    pageMargins: [MARGEN_X, 78, MARGEN_X, 42],
    info: { title: reporte.titulo, author: EMPRESA.razonSocial, creator: EMPRESA.razonSocial },
    header: () => cabeceraPdf(reporte.cabecera),
    footer: (pagina, paginas) => ({
      margin: [MARGEN_X, 12, MARGEN_X, 0],
      columns: [
        { text: `${EMPRESA.razonSocial} · ${reporte.titulo}`, color: COLORES.suave },
        { text: `Página ${pagina} de ${paginas}`, alignment: 'right', bold: true, color: COLORES.oscuro },
      ],
      fontSize: 7.5,
    }),
    content: contenido,
    styles: {
      seccion: { fontSize: 9, bold: true, color: COLORES.marca, characterSpacing: 0.4 },
      th: { bold: true, color: '#FFFFFF', fontSize: 7.5 },
    },
    defaultStyle: { font: 'Roboto', fontSize: 8, color: COLORES.texto, lineHeight: 1.1 },
  }
}

// ---------------------------------------------------------------- 80 mm ticket

const ANCHO_TICKET = 226.77 // 80 mm in points
const MARGEN_TICKET = 12
const ANCHO_UTIL = ANCHO_TICKET - MARGEN_TICKET * 2

// Discounts are shown with a plain hyphen as minus sign.
const menos = (texto) => `-${texto}`

const separador = {
  canvas: [{ type: 'line', x1: 0, y1: 0, x2: ANCHO_UTIL, y2: 0, dash: { length: 2, space: 2 }, lineWidth: 0.6, lineColor: '#94A3B8' }],
  margin: [0, 6, 0, 6],
}

const dato = (etiqueta, valor) => ({ text: [{ text: `${etiqueta}: `, bold: true }, valor ?? ''] })

const linea = (izquierda, derecha, estilo = {}) => ({
  columns: [
    { width: '*', text: izquierda },
    { width: 'auto', text: derecha, alignment: 'right', noWrap: true },
  ],
  columnGap: 6,
  ...estilo,
})

export function documentoTicket(venta) {
  const m = venta.moneda
  const anulada = venta.estado === 'Anulada'
  const abreviar = (unidad) => unidad.split(' ')[0]

  const aviso =
    anulada && venta.anulacion
      ? [
          {
            table: {
              widths: ['*'],
              body: [
                [
                  {
                    stack: [
                      { text: 'COMPROBANTE ANULADO', bold: true },
                      `${fechaHora(venta.anulacion.fecha)} · por ${venta.anulacion.por}`,
                      `Motivo: ${venta.anulacion.motivo}`,
                    ],
                    fontSize: 7,
                    color: '#9F1239',
                    fillColor: '#FFF1F2',
                  },
                ],
              ],
            },
            layout: {
              hLineColor: () => '#FDA4AF',
              vLineColor: () => '#FDA4AF',
              hLineWidth: () => 0.6,
              vLineWidth: () => 0.6,
              paddingLeft: () => 5,
              paddingRight: () => 5,
              paddingTop: () => 4,
              paddingBottom: () => 4,
            },
            margin: [0, 0, 0, 8],
          },
        ]
      : []

  const cliente = venta.cliente
    ? [
        dato(venta.cliente.tipoDoc === 'RUC' ? 'Razón social' : 'Cliente', venta.cliente.nombre),
        dato(venta.cliente.tipoDoc, venta.cliente.numDoc),
        ...(venta.cliente.direccion ? [dato('Dirección', venta.cliente.direccion)] : []),
      ]
    : [dato('Cliente', 'Público General')]

  const items = venta.items.flatMap((item) => [
    linea(
      {
        text: [
          `${item.cantidad} ${abreviar(item.unidad)} x ${item.nombre}\n`,
          { text: `P.U. ${dinero(item.precioUnitario, m)}`, fontSize: 7, color: COLORES.suave },
        ],
      },
      dinero(item.cantidad * item.precioUnitario, m),
      { margin: [0, 0, 0, item.descuento > 0 ? 0 : 3] },
    ),
    ...(item.descuento > 0
      ? [linea(`  ${item.promocion}`, menos(dinero(item.descuento, m)), { fontSize: 7, color: '#475569', margin: [0, 0, 0, 3] })]
      : []),
  ])

  const pagos = venta.pagos.map((p) =>
    linea(
      { text: [p.metodo, ...(p.referencia ? [{ text: ` · Op. ${p.referencia}`, fontSize: 7, color: COLORES.suave }] : [])] },
      {
        text: [
          dinero(p.monto, p.moneda),
          ...(p.moneda !== m ? [{ text: ` (${dinero(p.equivalente, m)})`, fontSize: 7, color: COLORES.suave }] : []),
        ],
      },
    ),
  )

  return {
    pageSize: { width: ANCHO_TICKET, height: 'auto' },
    pageMargins: [MARGEN_TICKET, 14, MARGEN_TICKET, 14],
    info: { title: `${venta.tipoComprobante} ${numeroComprobante(venta.serie, venta.numero)}`, author: EMPRESA.razonSocial },
    watermark: anulada ? { text: 'ANULADO', color: '#E11D48', opacity: 0.3, bold: true, fontSize: 36, angle: -35, font: 'Roboto' } : undefined,
    content: [
      ...aviso,
      {
        stack: [
          { text: EMPRESA.razonSocial, bold: true, fontSize: 9.5, characterSpacing: 0.5 },
          { text: `RUC: ${EMPRESA.ruc}`, fontSize: 7, color: '#475569' },
          { text: EMPRESA.direccion, fontSize: 7, color: '#475569' },
        ],
        alignment: 'center',
      },
      separador,
      {
        stack: [
          { text: `${venta.tipoComprobante} de venta electrónica`.toUpperCase(), bold: true },
          { text: numeroComprobante(venta.serie, venta.numero), bold: true, fontSize: 8.5 },
        ],
        alignment: 'center',
        margin: [0, 0, 0, 8],
      },
      {
        stack: [
          dato('Fecha', fechaHora(venta.fecha)),
          ...cliente,
          dato('Moneda', `${m === 'USD' ? 'Dólares americanos' : 'Soles'}${m === 'USD' && venta.tipoCambio ? ` (T.C. ${venta.tipoCambio.toFixed(4)})` : ''}`),
          dato('Vendedor', venta.vendedor),
        ],
        lineHeight: 1.15,
      },
      separador,
      ...items,
      separador,
      {
        stack: [
          ...(venta.descuento > 0 ? [`Descuentos: ${menos(dinero(venta.descuento, m))}`] : []),
          `Op. gravada: ${dinero(venta.subtotal, m)}`,
          `IGV (18%): ${dinero(venta.igv, m)}`,
          { text: `TOTAL: ${dinero(venta.total, m)}`, bold: true, fontSize: 10, margin: [0, 3, 0, 0] },
        ],
        alignment: 'right',
        lineHeight: 1.15,
      },
      separador,
      { text: 'Pagos:', bold: true, margin: [0, 0, 0, 2] },
      ...pagos,
      ...(venta.vuelto > 0 ? [linea('Vuelto:', dinero(venta.vuelto, m), { bold: true, margin: [0, 2, 0, 0] })] : []),
      separador,
      {
        stack: [
          { text: '¡Gracias por su compra!', fontSize: 7, color: '#475569' },
          { text: 'Representación impresa del comprobante electrónico', fontSize: 6, color: '#94A3B8', margin: [0, 2, 0, 0] },
        ],
        alignment: 'center',
      },
    ],
    defaultStyle: { font: 'Mono', fontSize: 7.5, color: COLORES.texto },
  }
}
