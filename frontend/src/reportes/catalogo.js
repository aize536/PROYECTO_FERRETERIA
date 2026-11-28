// Catalog of the Reports module. Each entry knows how to load its data and
// how to describe it (modelo.js); the same description feeds the screen,
// the PDF and the Excel file.
import {
  AlertTriangle,
  Ban,
  BadgePercent,
  CalendarDays,
  ClipboardList,
  Layers,
  Package,
  PieChart,
  ShoppingBag,
  UserCheck,
} from 'lucide-react'
import { api } from '../api/cliente'
import { fechaCorta, fechaHora, soles } from '../utils/formato'
import { col, fila, reporte, resumen, sumar } from './modelo'

const NOMBRE_PROMO = { PORCENTAJE: 'Porcentaje', MONTO: 'Monto fijo', LLEVA_PAGA: 'Lleva y paga' }
const margen = (utilidad, neta) => (neta > 0 ? Math.round((utilidad * 10000) / neta) / 100 : 0)
const analitico = (nombre) => (desde, hasta) => api.reporteAnalitico(nombre, desde, hasta).then((r) => r.filas)

export const GRUPOS = ['Ventas', 'Inventario']

export const CATALOGO = [
  {
    id: 'ventas',
    grupo: 'Ventas',
    nombre: 'Registro de ventas',
    descripcion: 'Comprobantes emitidos, IGV y cobros por método de pago.',
    Icono: ClipboardList,
    conRango: true,
    cargar: (d, h) => api.reporteVentas(d, h),
    armar: (datos, ctx) => {
      const r = datos.resumen
      return reporte({
        ...ctx,
        titulo: 'Reporte de Ventas',
        archivo: 'Reporte_Ventas',
        orientacion: 'landscape',
        secciones: [
          resumen([
            fila('Ventas totales', r.total, 'soles', `${r.cantidad} comprobantes${r.ventasEnDolares ? `, ${r.ventasEnDolares} en dólares convertidas` : ''}`),
            fila('IGV recaudado (18%)', r.igv, 'soles', 'Impuesto incluido en las ventas'),
            fila('Descuentos otorgados', r.descuentos, 'soles'),
            fila('Facturas emitidas', r.facturasCantidad, 'entero', `${soles(r.facturasTotal)} acumulados`),
            fila('Boletas emitidas', r.boletasCantidad, 'entero', `${soles(r.boletasTotal)} acumulados`),
          ]),
          {
            titulo: 'Cobrado por método de pago (S/, sin vuelto)',
            columnas: [col.texto('Método de pago', 'nombre', '*', 34), col.num('Total cobrado', 'total', 'soles', 110, 18)],
            filas: r.porMetodo,
            totales: { nombre: 'TOTAL', total: sumar(r.porMetodo, 'total') },
          },
          {
            titulo: 'Registro de ventas',
            columnas: [
              col.texto('Comprobante', 'comprobante', 72, 16),
              col.texto('Fecha', 'fecha', 78, 18, { noWrap: true }),
              col.texto('Cliente', 'cliente', '*', 34),
              col.texto('Tipo', 'tipoComprobante', 40, 10),
              col.texto('Vendedor', 'vendedor', 70, 20),
              col.texto('Pagos', 'pagos', '*', 30),
              col.num('Total', 'total', 'dinero', 58, 14),
              col.num('T.C.', 'tipoCambio', 'tc', 36, 9),
              col.num('IGV (S/)', 'igvSoles', 'soles', 54, 13),
              col.num('Total (S/)', 'totalSoles', 'soles', 60, 14),
            ],
            filas: datos.ventas.map((v) => ({
              ...v,
              fecha: fechaHora(v.fecha),
              total: { monto: v.total, moneda: v.moneda },
              tipoCambio: v.moneda === 'USD' ? v.tipoCambio : null,
            })),
            vacio: 'No existen ventas registradas en el rango de fechas seleccionado.',
            totales: { comprobante: 'TOTAL', igvSoles: sumar(datos.ventas, 'igvSoles'), totalSoles: sumar(datos.ventas, 'totalSoles') },
          },
        ],
      })
    },
  },
  {
    id: 'diarias',
    grupo: 'Ventas',
    nombre: 'Ventas diarias',
    descripcion: 'Resumen día por día: comprobantes, op. gravada, IGV y total.',
    Icono: CalendarDays,
    conRango: true,
    cargar: analitico('ventas-diarias'),
    armar: (filas, ctx) => {
      const conVentas = filas.filter((f) => f.comprobantes > 0)
      const total = sumar(filas, 'total')
      const mejor = conVentas.reduce((m, f) => (!m || f.total > m.total ? f : m), null)
      return reporte({
        ...ctx,
        titulo: 'Ventas Diarias',
        archivo: 'Reporte_Ventas_Diarias',
        secciones: [
          resumen([
            fila('Total vendido', total, 'soles', `${sumar(filas, 'comprobantes')} comprobantes`),
            fila('Días con ventas', conVentas.length, 'entero', `de ${filas.length} días del periodo`),
            fila('Promedio por día con ventas', conVentas.length ? Math.round((total * 100) / conVentas.length) / 100 : 0, 'soles'),
            fila('Mejor día', mejor ? mejor.total : 0, 'soles', mejor ? fechaCorta(mejor.fecha) : 'Sin ventas'),
          ]),
          {
            titulo: 'Ventas por día',
            columnas: [
              col.texto('Fecha', 'fecha', 70, 14),
              col.num('Comprobantes', 'comprobantes', 'entero', '*', 14),
              col.num('Boletas', 'boletas', 'entero', '*', 10),
              col.num('Facturas', 'facturas', 'entero', '*', 10),
              col.num('Descuentos', 'descuento', 'soles', '*', 14),
              col.num('Op. gravada', 'subtotal', 'soles', '*', 14),
              col.num('IGV', 'igv', 'soles', '*', 14),
              col.num('Total', 'total', 'soles', '*', 14),
            ],
            filas: filas.map((f) => ({ ...f, fecha: fechaCorta(f.fecha) })),
            totales: {
              fecha: 'TOTAL',
              comprobantes: sumar(filas, 'comprobantes'),
              boletas: sumar(filas, 'boletas'),
              facturas: sumar(filas, 'facturas'),
              descuento: sumar(filas, 'descuento'),
              subtotal: sumar(filas, 'subtotal'),
              igv: sumar(filas, 'igv'),
              total,
            },
          },
        ],
      })
    },
  },
  {
    id: 'producto',
    grupo: 'Ventas',
    nombre: 'Ventas por producto',
    descripcion: 'Unidades, importe, costo y utilidad bruta de cada producto.',
    Icono: ShoppingBag,
    conRango: true,
    cargar: analitico('ventas-producto'),
    armar: (filas, ctx) => {
      const neta = sumar(filas, 'ventaNeta')
      const utilidad = sumar(filas, 'utilidad')
      return reporte({
        ...ctx,
        titulo: 'Ventas por Producto',
        archivo: 'Reporte_Ventas_Producto',
        orientacion: 'landscape',
        secciones: [
          resumen([
            fila('Importe vendido (con IGV)', sumar(filas, 'importe'), 'soles', `${filas.length} productos distintos`),
            fila('Venta neta (sin IGV)', neta, 'soles'),
            fila('Costo de lo vendido', sumar(filas, 'costo'), 'soles', 'Costo promedio del kardex al momento de la venta'),
            fila('Utilidad bruta', utilidad, 'soles', `Margen ${margen(utilidad, neta).toFixed(2)} % sobre la venta neta`),
          ]),
          {
            titulo: 'Detalle por producto',
            columnas: [
              col.texto('Producto', 'nombre', '*', 32),
              col.texto('Categoría', 'categoria', 62, 16),
              col.texto('Unidad', 'unidad', 52, 14),
              col.num('Comprob.', 'comprobantes', 'entero', 48, 11),
              col.num('Cantidad', 'cantidad', 'cantidad', 40, 10),
              col.num('Venta bruta', 'bruto', 'soles', 58, 14),
              col.num('Descuento', 'descuento', 'soles', 52, 13),
              col.num('Importe', 'importe', 'soles', 58, 14),
              col.num('Venta neta', 'ventaNeta', 'soles', 58, 14),
              col.num('Costo', 'costo', 'soles', 56, 14),
              col.num('Utilidad', 'utilidad', 'soles', 56, 14),
              col.num('Margen', 'margen', 'porcentaje', 44, 10),
            ],
            filas,
            vacio: 'No hay ventas en el rango seleccionado.',
            totales: {
              nombre: 'TOTAL',
              cantidad: sumar(filas, 'cantidad'),
              bruto: sumar(filas, 'bruto'),
              descuento: sumar(filas, 'descuento'),
              importe: sumar(filas, 'importe'),
              ventaNeta: neta,
              costo: sumar(filas, 'costo'),
              utilidad,
              margen: margen(utilidad, neta),
            },
          },
        ],
      })
    },
  },
  {
    id: 'categoria',
    grupo: 'Ventas',
    nombre: 'Ventas por categoría',
    descripcion: 'Importe, utilidad y participación de cada categoría.',
    Icono: Layers,
    conRango: true,
    cargar: analitico('ventas-categoria'),
    armar: (filas, ctx) =>
      reporte({
        ...ctx,
        titulo: 'Ventas por Categoría',
        archivo: 'Reporte_Ventas_Categoria',
        secciones: [
          resumen([
            fila('Importe vendido', sumar(filas, 'importe'), 'soles', `${filas.length} categorías con ventas`),
            fila('Utilidad bruta', sumar(filas, 'utilidad'), 'soles', 'Venta neta (sin IGV) menos costo'),
            fila('Categoría líder', filas[0]?.importe ?? 0, 'soles', filas[0] ? `${filas[0].categoria} · ${filas[0].participacion.toFixed(2)} %` : 'Sin ventas'),
          ]),
          {
            titulo: 'Detalle por categoría',
            columnas: [
              col.texto('Categoría', 'categoria', '*', 24),
              col.num('Productos', 'productos', 'entero', 50, 11),
              col.num('Unidades', 'cantidad', 'cantidad', 50, 11),
              col.num('Descuentos', 'descuento', 'soles', 64, 14),
              col.num('Importe', 'importe', 'soles', 70, 15),
              col.num('Utilidad', 'utilidad', 'soles', 66, 14),
              col.num('Participación', 'participacion', 'porcentaje', 62, 14),
            ],
            filas,
            vacio: 'No hay ventas en el rango seleccionado.',
            totales: {
              categoria: 'TOTAL',
              cantidad: sumar(filas, 'cantidad'),
              descuento: sumar(filas, 'descuento'),
              importe: sumar(filas, 'importe'),
              utilidad: sumar(filas, 'utilidad'),
              participacion: filas.length ? 100 : 0,
            },
          },
        ],
      }),
  },
  {
    id: 'vendedor',
    grupo: 'Ventas',
    nombre: 'Ventas por vendedor',
    descripcion: 'Comprobantes, total, ticket promedio y anulaciones por usuario.',
    Icono: UserCheck,
    conRango: true,
    cargar: analitico('ventas-vendedor'),
    armar: (filas, ctx) =>
      reporte({
        ...ctx,
        titulo: 'Ventas por Vendedor',
        archivo: 'Reporte_Ventas_Vendedor',
        orientacion: 'landscape',
        secciones: [
          resumen([
            fila('Total vendido', sumar(filas, 'total'), 'soles', `${sumar(filas, 'comprobantes')} comprobantes pagados`),
            fila('Vendedores con ventas', filas.filter((f) => f.comprobantes > 0).length, 'entero'),
            fila('Comprobantes anulados', sumar(filas, 'anuladas'), 'entero', `${soles(sumar(filas, 'totalAnulado'))} anulados`),
          ]),
          {
            titulo: 'Detalle por vendedor',
            columnas: [
              col.texto('Vendedor', 'vendedor', '*', 28),
              col.num('Comprobantes', 'comprobantes', 'entero', 62, 14),
              col.num('Boletas', 'boletas', 'entero', 50, 10),
              col.num('Facturas', 'facturas', 'entero', 50, 10),
              col.num('Total vendido', 'total', 'soles', 80, 16),
              col.num('Ticket promedio', 'ticketPromedio', 'soles', 76, 16),
              col.num('Anuladas', 'anuladas', 'entero', 50, 10),
              col.num('Total anulado', 'totalAnulado', 'soles', 76, 15),
            ],
            filas,
            vacio: 'No hay ventas en el rango seleccionado.',
            totales: {
              vendedor: 'TOTAL',
              comprobantes: sumar(filas, 'comprobantes'),
              boletas: sumar(filas, 'boletas'),
              facturas: sumar(filas, 'facturas'),
              total: sumar(filas, 'total'),
              anuladas: sumar(filas, 'anuladas'),
              totalAnulado: sumar(filas, 'totalAnulado'),
            },
          },
        ],
      }),
  },
  {
    id: 'top',
    grupo: 'Ventas',
    nombre: 'Top productos y clientes',
    descripcion: 'Los 5 productos más vendidos y los 5 mejores clientes.',
    Icono: PieChart,
    conRango: true,
    cargar: (d, h) => api.reporteTop(d, h),
    armar: (datos, ctx) =>
      reporte({
        ...ctx,
        titulo: 'Top Productos y Clientes',
        archivo: 'Reporte_Top',
        secciones: [
          {
            titulo: 'Top 5 productos más vendidos',
            columnas: [
              col.num('N°', 'puesto', 'entero', 22, 6, { alinear: 'center' }),
              col.texto('Producto', 'nombre', '*', 40),
              col.texto('Unidad', 'unidad', 70, 16),
              col.num('Cantidad vendida', 'cantidad', 'cantidad', 70, 16),
              col.num('Total (S/)', 'total', 'soles', 80, 16),
            ],
            filas: datos.productos.map((p, i) => ({ ...p, puesto: i + 1 })),
            vacio: 'No hay ventas en el rango seleccionado.',
          },
          {
            titulo: 'Top 5 clientes por monto de compra',
            columnas: [
              col.num('N°', 'puesto', 'entero', 22, 6, { alinear: 'center' }),
              col.texto('Cliente', 'nombre', '*', 40),
              col.texto('Documento', 'documento', 90, 18),
              col.num('Compras', 'compras', 'entero', 50, 12),
              col.num('Total (S/)', 'total', 'soles', 80, 16),
            ],
            filas: datos.clientes.map((c, i) => ({ ...c, puesto: i + 1, documento: `${c.tipoDoc}: ${c.numDoc}` })),
            vacio: 'No hay compras de clientes identificados en el rango.',
          },
        ],
      }),
  },
  {
    id: 'promociones',
    grupo: 'Ventas',
    nombre: 'Descuentos por promoción',
    descripcion: 'Cuánto se descontó con cada promoción y en cuántas ventas.',
    Icono: BadgePercent,
    conRango: true,
    cargar: analitico('descuentos-promocion'),
    armar: (filas, ctx) =>
      reporte({
        ...ctx,
        titulo: 'Descuentos por Promoción',
        archivo: 'Reporte_Descuentos_Promocion',
        secciones: [
          resumen([
            fila('Descuento total otorgado', sumar(filas, 'descuento'), 'soles', `${filas.length} promociones aplicadas`),
            fila('Importe vendido con promoción', sumar(filas, 'importe'), 'soles', 'Ya descontado'),
          ]),
          {
            titulo: 'Detalle por promoción',
            columnas: [
              col.texto('Promoción', 'promocion', '*', 32),
              col.texto('Tipo', 'tipo', 62, 14),
              col.num('Comprob.', 'comprobantes', 'entero', 48, 11),
              col.num('Unidades', 'cantidad', 'cantidad', 46, 11),
              col.num('Venta bruta', 'bruto', 'soles', 66, 14),
              col.num('Descuento', 'descuento', 'soles', 62, 14),
              col.num('Importe', 'importe', 'soles', 66, 14),
            ],
            filas: filas.map((f) => ({ ...f, tipo: NOMBRE_PROMO[f.tipo] || '—' })),
            vacio: 'No se aplicaron promociones en el rango seleccionado.',
            totales: {
              promocion: 'TOTAL',
              cantidad: sumar(filas, 'cantidad'),
              bruto: sumar(filas, 'bruto'),
              descuento: sumar(filas, 'descuento'),
              importe: sumar(filas, 'importe'),
            },
          },
        ],
      }),
  },
  {
    id: 'anuladas',
    grupo: 'Ventas',
    nombre: 'Ventas anuladas',
    descripcion: 'Comprobantes anulados en el periodo, con motivo y responsable.',
    Icono: Ban,
    conRango: true,
    cargar: analitico('ventas-anuladas'),
    armar: (filas, ctx) =>
      reporte({
        ...ctx,
        titulo: 'Ventas Anuladas',
        archivo: 'Reporte_Ventas_Anuladas',
        orientacion: 'landscape',
        secciones: [
          resumen([fila('Comprobantes anulados', filas.length, 'entero', `${soles(sumar(filas, 'totalSoles'))} en total`)]),
          {
            titulo: 'Detalle de anulaciones (por fecha de anulación)',
            columnas: [
              col.texto('Comprobante', 'comprobante', 70, 16),
              col.texto('Tipo', 'tipoComprobante', 40, 10),
              col.texto('Fecha venta', 'fecha', 72, 18, { noWrap: true }),
              col.texto('Cliente', 'cliente', '*', 28),
              col.texto('Vendedor', 'vendedor', 66, 18),
              col.num('Total', 'total', 'dinero', 56, 13),
              col.num('Total (S/)', 'totalSoles', 'soles', 58, 13),
              col.texto('Anulada el', 'anuladaEn', 72, 18, { noWrap: true }),
              col.texto('Anuló', 'anuladaPor', 66, 18),
              col.texto('Motivo', 'motivo', '*', 36),
            ],
            filas: filas.map((f) => ({
              ...f,
              fecha: fechaHora(f.fecha),
              anuladaEn: fechaHora(f.anuladaEn),
              total: { monto: f.total, moneda: f.moneda },
            })),
            vacio: 'No se anularon comprobantes en el rango seleccionado.',
            totales: { comprobante: 'TOTAL', totalSoles: sumar(filas, 'totalSoles') },
          },
        ],
      }),
  },
  {
    id: 'valorizado',
    grupo: 'Inventario',
    nombre: 'Inventario valorizado',
    descripcion: 'Todos los productos con su stock valorizado a costo y a precio.',
    Icono: Package,
    conRango: false,
    cargar: analitico('inventario-valorizado'),
    armar: (filas, ctx) => {
      const filasTabla = filas.map((p) => ({
        ...p,
        estado: p.activo ? (p.stock <= p.stockMinimo ? 'Crítico' : 'Activo') : 'Inactivo',
        costo: { monto: p.costo, moneda: p.moneda },
        precio: { monto: p.precio, moneda: p.moneda },
        utilidad: Math.round((p.valorVenta - p.valorCosto) * 100) / 100,
      }))
      const valorCosto = sumar(filas, 'valorCosto')
      const valorVenta = sumar(filas, 'valorVenta')
      return reporte({
        ...ctx,
        titulo: 'Inventario Valorizado',
        archivo: 'Reporte_Inventario_Valorizado',
        orientacion: 'landscape',
        secciones: [
          resumen([
            fila('Valor a precio de costo', valorCosto, 'soles', 'Capital invertido en almacén'),
            fila('Valor a precio de venta', valorVenta, 'soles', 'Productos en US$ al T.C. vigente'),
            fila('Utilidad potencial', Math.round((valorVenta - valorCosto) * 100) / 100, 'soles', 'Si se vendiera todo el stock a precio de lista'),
            fila('Productos', filas.length, 'entero', `${filasTabla.filter((p) => p.estado === 'Crítico').length} en stock crítico`),
          ]),
          {
            titulo: 'Detalle de productos',
            columnas: [
              col.num('ID', 'id', 'entero', 24, 7),
              col.texto('Producto', 'nombre', '*', 32),
              col.texto('Categoría', 'categoria', 66, 16),
              col.texto('Unidad', 'unidad', 56, 14),
              col.texto('Estado', 'estado', 42, 10),
              col.num('Stock', 'stock', 'cantidad', 36, 9),
              col.num('Mín.', 'stockMinimo', 'cantidad', 30, 8),
              col.num('Costo', 'costo', 'dinero', 54, 13),
              col.num('Precio', 'precio', 'dinero', 54, 13),
              col.num('Valor costo (S/)', 'valorCosto', 'soles', 66, 16),
              col.num('Valor venta (S/)', 'valorVenta', 'soles', 66, 16),
              col.num('Utilidad (S/)', 'utilidad', 'soles', 60, 14),
            ],
            filas: filasTabla,
            vacio: 'No hay productos registrados.',
            totales: { nombre: 'TOTAL', stock: sumar(filas, 'stock'), valorCosto, valorVenta, utilidad: Math.round((valorVenta - valorCosto) * 100) / 100 },
          },
        ],
      })
    },
  },
  {
    id: 'critico',
    grupo: 'Inventario',
    nombre: 'Stock crítico y reposición',
    descripcion: 'Productos en o bajo su stock mínimo, con cantidad sugerida.',
    Icono: AlertTriangle,
    conRango: false,
    cargar: () => api.reporteInventario(),
    armar: (datos, ctx) => {
      const tc = datos.tipoCambio
      return reporte({
        ...ctx,
        titulo: 'Stock Crítico y Reposición',
        archivo: 'Reporte_Stock_Critico',
        secciones: [
          resumen([
            fila('Valorización a precio de venta', datos.valorVenta, 'soles', tc ? `Productos en US$ al T.C. ${tc.venta.toFixed(4)}` : 'Valor potencial total en estantería'),
            fila('Valorización a precio de costo', datos.valorCosto, 'soles', 'Capital invertido en almacén'),
            fila('Productos críticos', datos.criticos.length, 'entero', 'En o por debajo de su stock mínimo'),
          ]),
          {
            titulo: 'Productos en alerta de reposición',
            columnas: [
              col.num('ID', 'id', 'entero', 28, 8),
              col.texto('Producto', 'nombre', '*', 36),
              col.texto('Categoría', 'categoria', 70, 18),
              col.texto('Unidad', 'unidad', 58, 14),
              col.num('Stock actual', 'stock', 'cantidad', 46, 12),
              col.num('Stock mínimo', 'stockMinimo', 'cantidad', 46, 12),
              col.num('Sugerido reponer', 'sugerido', 'cantidad', 50, 14),
            ],
            filas: datos.criticos,
            vacio: 'Ningún producto requiere reposición.',
          },
        ],
      })
    },
  },
]
