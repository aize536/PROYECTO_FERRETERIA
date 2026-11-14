import { useEffect, useState } from 'react'
import { AlertTriangle, BarChart3, Calendar, Download, Package, PieChart, Printer, TrendingUp, Users } from 'lucide-react'
import { api } from '../api/cliente'
import Aviso from '../components/Aviso'
import { dinero, fechaHora, hoyLima, inicioDeMes, soles } from '../utils/formato'

const PESTANAS = [
  { id: 'ventas', texto: '1. Ventas por Rango de Fechas', Icono: TrendingUp, activo: 'border-emerald-500 text-emerald-400 bg-emerald-500/10' },
  { id: 'inventario', texto: '2. Stock & Valorización Inventario', Icono: Package, activo: 'border-blue-500 text-blue-400 bg-blue-500/10' },
  { id: 'top', texto: '3. Top Productos & Clientes', Icono: PieChart, activo: 'border-orange-500 text-orange-400 bg-orange-500/10' },
]

function Tarjeta({ titulo, valor, nota, color }) {
  return (
    <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 shadow-lg">
      <span className="text-xs font-semibold text-slate-400 uppercase">{titulo}</span>
      <h3 className={`text-2xl font-extrabold font-mono mt-1 ${color}`}>{valor}</h3>
      <span className="text-[10px] text-slate-500">{nota}</span>
    </div>
  )
}

export default function Reportes() {
  const [pestana, setPestana] = useState('ventas')
  const [desde, setDesde] = useState(inicioDeMes)
  const [hasta, setHasta] = useState(hoyLima)
  const [ventas, setVentas] = useState(null)
  const [inventario, setInventario] = useState(null)
  const [top, setTop] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!desde || !hasta) return
    let vigente = true
    Promise.all([api.reporteVentas(desde, hasta), api.reporteTop(desde, hasta)])
      .then(([v, t]) => {
        if (!vigente) return
        setVentas(v)
        setTop(t)
      })
      .catch((e) => vigente && setError(e.message))
    return () => {
      vigente = false
    }
  }, [desde, hasta])

  useEffect(() => {
    if (pestana !== 'inventario') return
    api.reporteInventario().then(setInventario).catch((e) => setError(e.message))
  }, [pestana])

  const exportarCSV = async () => {
    try {
      const blob = await api.ventasCSV(desde, hasta)
      const url = URL.createObjectURL(blob)
      const enlace = document.createElement('a')
      enlace.href = url
      enlace.download = `Reporte_Ventas_Fierro_${desde}_a_${hasta}.csv`
      document.body.appendChild(enlace)
      enlace.click()
      enlace.remove()
      URL.revokeObjectURL(url)
    } catch (e) {
      setError(e.message)
    }
  }

  const r = ventas?.resumen

  return (
    <div className="zona-impresion flex-1 flex flex-col p-6 space-y-6 overflow-y-auto">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 className="text-xl font-bold text-slate-100 flex items-center space-x-2">
            <BarChart3 className="w-6 h-6 text-emerald-400" />
            <span>Módulo de Reportes & Exportación</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Ventas por rango de fechas, inventario valorizado y exportación en Excel/PDF.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center space-x-2 bg-slate-900 border border-slate-800 p-1.5 rounded-xl">
            <Calendar className="w-4 h-4 text-orange-400 ml-1" />
            <input
              type="date"
              aria-label="Desde"
              value={desde}
              max={hasta}
              onChange={(e) => setDesde(e.target.value)}
              className="bg-slate-950 border border-slate-800 rounded px-2 py-1 text-slate-200 text-xs focus:outline-none scheme-dark"
            />
            <span className="text-slate-500">a</span>
            <input
              type="date"
              aria-label="Hasta"
              value={hasta}
              min={desde}
              onChange={(e) => setHasta(e.target.value)}
              className="bg-slate-950 border border-slate-800 rounded px-2 py-1 text-slate-200 text-xs focus:outline-none scheme-dark"
            />
          </div>
          <button
            onClick={exportarCSV}
            className="print:hidden px-3.5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl shadow-lg shadow-emerald-600/20 flex items-center space-x-2"
          >
            <Download className="w-4 h-4" />
            <span>Exportar Excel (.csv)</span>
          </button>
          <button
            onClick={() => window.print()}
            className="print:hidden px-3.5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold rounded-xl flex items-center space-x-2"
          >
            <Printer className="w-4 h-4 text-blue-400" />
            <span>Imprimir / PDF</span>
          </button>
        </div>
      </div>

      <Aviso alCerrar={() => setError('')}>{error}</Aviso>

      <div className="flex items-center space-x-2 border-b border-slate-800 overflow-x-auto print:hidden">
        {PESTANAS.map(({ id, texto, Icono, activo }) => (
          <button
            key={id}
            onClick={() => setPestana(id)}
            className={`px-4 py-2.5 font-bold text-xs border-b-2 transition-all flex items-center space-x-2 whitespace-nowrap ${
              pestana === id ? activo : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Icono className="w-4 h-4" />
            <span>{texto}</span>
          </button>
        ))}
      </div>

      {pestana === 'ventas' && r && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <Tarjeta
              titulo="Ventas Totales (S/)"
              valor={soles(r.total)}
              nota={`${r.cantidad} comprobantes${r.ventasEnDolares ? `, ${r.ventasEnDolares} en dólares convertidas` : ''}`}
              color="text-emerald-400"
            />
            <Tarjeta
              titulo="IGV Recaudado (18%)"
              valor={soles(r.igv)}
              nota={r.descuentos > 0 ? `Descuentos otorgados: ${soles(r.descuentos)}` : 'Impuesto incluido en las ventas'}
              color="text-blue-400"
            />
            <Tarjeta titulo="Facturas Emitidas" valor={`${r.facturasCantidad} Doc.`} nota={`${soles(r.facturasTotal)} acumulados`} color="text-purple-400" />
            <Tarjeta titulo="Boletas Emitidas" valor={`${r.boletasCantidad} Doc.`} nota={`${soles(r.boletasTotal)} acumulados`} color="text-amber-400" />
          </div>

          <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
            <h4 className="text-xs font-bold text-slate-200 uppercase tracking-wider">
              Cobrado por Método de Pago (S/, sin vuelto)
            </h4>
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 text-xs font-mono">
              {r.porMetodo.map((m) => (
                <div key={m.codigo} className="p-3 bg-slate-950 rounded-lg border border-slate-800">
                  <span className="text-slate-400 text-[10px] block uppercase">{m.nombre}</span>
                  <span className={`font-bold text-sm ${m.total > 0 ? 'text-slate-100' : 'text-slate-600'}`}>{soles(m.total)}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-x-auto shadow-xl">
            <div className="p-3.5 bg-slate-950 border-b border-slate-800 font-bold text-xs text-slate-200">
              Registro de Ventas ({desde} a {hasta})
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950 text-slate-400 uppercase font-semibold border-b border-slate-800">
                <tr>
                  <th className="p-3">Comprobante</th>
                  <th className="p-3">Fecha</th>
                  <th className="p-3">Cliente</th>
                  <th className="p-3">Tipo</th>
                  <th className="p-3">Vendedor</th>
                  <th className="p-3">Pagos</th>
                  <th className="p-3 text-right">Total</th>
                  <th className="p-3 text-right">IGV (S/)</th>
                  <th className="p-3 text-right">Total (S/)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 text-slate-300 font-mono">
                {ventas.ventas.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="p-4 text-center text-slate-500 italic">
                      No existen ventas registradas en el rango de fechas seleccionado.
                    </td>
                  </tr>
                ) : (
                  ventas.ventas.map((v) => (
                    <tr key={v.id} className="hover:bg-slate-850/50">
                      <td className="p-3 font-bold text-slate-400 whitespace-nowrap">{v.comprobante}</td>
                      <td className="p-3 text-slate-400 whitespace-nowrap">{fechaHora(v.fecha)}</td>
                      <td className="p-3 font-sans text-slate-200 font-semibold">{v.cliente}</td>
                      <td className="p-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            v.tipoComprobante === 'Factura' ? 'bg-purple-500/20 text-purple-300' : 'bg-blue-500/20 text-blue-300'
                          }`}
                        >
                          {v.tipoComprobante}
                        </span>
                      </td>
                      <td className="p-3 font-sans text-slate-400">{v.vendedor}</td>
                      <td className="p-3 font-sans text-slate-400">{v.pagos}</td>
                      <td className="p-3 text-right text-slate-300 whitespace-nowrap">
                        {dinero(v.total, v.moneda)}
                        {v.moneda === 'USD' && <span className="block text-[10px] text-slate-500">T.C. {v.tipoCambio?.toFixed(4)}</span>}
                      </td>
                      <td className="p-3 text-right text-slate-400 whitespace-nowrap">{soles(v.igvSoles)}</td>
                      <td className="p-3 text-right font-bold text-emerald-400 whitespace-nowrap">{soles(v.totalSoles)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {pestana === 'inventario' && inventario && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Tarjeta titulo="Valorización a Precio Venta" valor={soles(inventario.valorVenta)} nota={inventario.tipoCambio ? `Productos en US$ al T.C. ${inventario.tipoCambio.venta.toFixed(4)}` : "Valor potencial total en estantería"} color="text-emerald-400" />
            <Tarjeta titulo="Valorización a Precio Costo" valor={soles(inventario.valorCosto)} nota="Capital invertido en almacén" color="text-blue-400" />
            <Tarjeta
              titulo="Productos Críticos"
              valor={`${inventario.criticos.length} ítems`}
              nota="En o por debajo de su stock mínimo"
              color="text-amber-400"
            />
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-x-auto shadow-xl">
            <div className="p-3.5 bg-slate-950 border-b border-slate-800 font-bold text-xs text-amber-400 flex items-center space-x-2">
              <AlertTriangle className="w-4 h-4" />
              <span>Productos en Alerta de Reposición</span>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950 text-slate-400 uppercase font-semibold border-b border-slate-800">
                <tr>
                  <th className="p-3">ID</th>
                  <th className="p-3">Producto</th>
                  <th className="p-3">Categoría</th>
                  <th className="p-3">Unidad Medida</th>
                  <th className="p-3">Stock Actual</th>
                  <th className="p-3">Stock Mínimo</th>
                  <th className="p-3">Sugerido Reponer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 text-slate-300">
                {inventario.criticos.length === 0 && (
                  <tr>
                    <td colSpan={7} className="p-4 text-center text-slate-500 italic">
                      Ningún producto requiere reposición.
                    </td>
                  </tr>
                )}
                {inventario.criticos.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-850/50">
                    <td className="p-3 font-mono text-slate-500">#{p.id}</td>
                    <td className="p-3 font-semibold text-slate-100">
                      {p.icono} {p.nombre}
                    </td>
                    <td className="p-3">{p.categoria}</td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/20">{p.unidad}</span>
                    </td>
                    <td className="p-3 font-mono font-bold text-amber-400">
                      {p.stock} {p.abreviatura}
                    </td>
                    <td className="p-3 font-mono text-slate-400">
                      {p.stockMinimo} {p.abreviatura}
                    </td>
                    <td className="p-3 font-mono font-bold text-emerald-400">
                      + {p.sugerido} {p.abreviatura}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {pestana === 'top' && top && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-xl">
            <div className="p-3.5 bg-slate-950 border-b border-slate-800 font-bold text-xs text-orange-400 flex items-center space-x-2">
              <TrendingUp className="w-4 h-4" />
              <span>Top 5 Productos Más Vendidos</span>
            </div>
            <div className="p-3 space-y-2">
              {top.productos.length === 0 ? (
                <p className="text-slate-500 text-xs italic text-center py-4">No hay ventas en el rango seleccionado.</p>
              ) : (
                top.productos.map((p, i) => (
                  <div key={p.nombre} className="p-2.5 bg-slate-950 rounded-lg border border-slate-800 flex items-center justify-between text-xs">
                    <div className="flex items-center space-x-2">
                      <span className="w-5 h-5 rounded-full bg-orange-500/20 text-orange-400 font-bold text-[10px] flex items-center justify-center font-mono">
                        {i + 1}
                      </span>
                      <div>
                        <div className="font-semibold text-slate-200">{p.nombre}</div>
                        <div className="text-[10px] text-slate-500">{p.unidad}</div>
                      </div>
                    </div>
                    <div className="text-right font-mono">
                      <div className="font-bold text-emerald-400">{p.cantidad} vendidos</div>
                      <div className="text-[10px] text-slate-400">{soles(p.total)}</div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-xl">
            <div className="p-3.5 bg-slate-950 border-b border-slate-800 font-bold text-xs text-blue-400 flex items-center space-x-2">
              <Users className="w-4 h-4" />
              <span>Top 5 Clientes por Monto de Compra</span>
            </div>
            <div className="p-3 space-y-2">
              {top.clientes.length === 0 ? (
                <p className="text-slate-500 text-xs italic text-center py-4">No hay compras de clientes identificados en el rango.</p>
              ) : (
                top.clientes.map((c) => (
                  <div key={c.numDoc} className="p-2.5 bg-slate-950 rounded-lg border border-slate-800 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-semibold text-slate-200">{c.nombre}</div>
                      <div className="text-[10px] text-slate-500 font-mono">
                        {c.tipoDoc}: {c.numDoc} · {c.compras} compra{c.compras === 1 ? '' : 's'}
                      </div>
                    </div>
                    <span className="font-mono font-bold text-emerald-400">{soles(c.total)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
