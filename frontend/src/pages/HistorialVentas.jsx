import { useCallback, useEffect, useState } from 'react'
import { Ban, Calendar, Eye, History, Search } from 'lucide-react'
import { api } from '../api/cliente'
import Aviso from '../components/Aviso'
import Comprobante from '../components/Comprobante'
import ExportarTabla from '../components/ExportarTabla'
import Modal, { claseInput } from '../components/Modal'
import { col, reporte, sumar } from '../reportes/modelo'
import { dinero, fechaHora, hoyLima, inicioDeMes, soles } from '../utils/formato'

const PLAZO_DIAS = 7 // must match fn_plazo_anulacion_dias()

export default function HistorialVentas() {
  const [desde, setDesde] = useState(inicioDeMes)
  const [hasta, setHasta] = useState(hoyLima)
  const [estado, setEstado] = useState('')
  const [busqueda, setBusqueda] = useState('')
  const [ventas, setVentas] = useState([])
  const [error, setError] = useState('')
  const [ok, setOk] = useState('')
  const [comprobante, setComprobante] = useState(null)
  const [porAnular, setPorAnular] = useState(null)

  const recargar = useCallback(
    () => api.ventas(desde, hasta, estado, busqueda).then(setVentas).catch((e) => setError(e.message)),
    [desde, hasta, estado, busqueda],
  )

  useEffect(() => {
    const espera = setTimeout(recargar, 250)
    return () => clearTimeout(espera)
  }, [recargar])

  const ver = async (id) => {
    setError('')
    try {
      setComprobante(await api.venta(id))
    } catch (e) {
      setError(e.message)
    }
  }

  const alAnular = (venta) => {
    setPorAnular(null)
    setOk(`Comprobante ${venta.serie}-${String(venta.numero).padStart(8, '0')} anulado. El stock de sus productos fue restablecido.`)
    setComprobante(venta)
    recargar()
  }

  return (
    <div className="flex-1 flex flex-col p-4 sm:p-6 space-y-4 overflow-y-auto">
      <div>
        <h2 className="text-xl font-bold text-slate-100 flex items-center space-x-2">
          <History className="w-6 h-6 text-blue-400" />
          <span>Historial de Ventas</span>
        </h2>
        <p className="text-xs text-slate-400 mt-0.5">
          Consulte y reimprima comprobantes. Una venta se puede anular dentro de los {PLAZO_DIAS} días siguientes a su emisión:
          el comprobante queda marcado como ANULADO y los productos vuelven al stock.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-xs">
        <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 p-1.5 rounded-xl">
          <Calendar className="w-4 h-4 text-orange-400 ml-1" />
          <input
            type="date"
            aria-label="Desde"
            value={desde}
            max={hasta}
            onChange={(e) => setDesde(e.target.value)}
            className="bg-slate-950 border border-slate-800 rounded px-2 py-1 text-slate-200 scheme-dark"
          />
          <span className="text-slate-500">a</span>
          <input
            type="date"
            aria-label="Hasta"
            value={hasta}
            min={desde}
            onChange={(e) => setHasta(e.target.value)}
            className="bg-slate-950 border border-slate-800 rounded px-2 py-1 text-slate-200 scheme-dark"
          />
        </div>
        <select
          aria-label="Estado"
          value={estado}
          onChange={(e) => setEstado(e.target.value)}
          className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-200"
        >
          <option value="">Todas</option>
          <option value="Pagada">Pagadas</option>
          <option value="Anulada">Anuladas</option>
        </select>
        <div className="relative flex-1 min-w-0 basis-full sm:basis-56">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="search"
            placeholder="Buscar por N° de comprobante, cliente, DNI o RUC..."
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            className="w-full pl-9 pr-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500"
          />
        </div>
      </div>

      <Aviso alCerrar={() => setError('')}>{error}</Aviso>
      <Aviso tipo="ok" alCerrar={() => setOk('')}>
        {ok}
      </Aviso>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-slate-400">
          {ventas.length} comprobante{ventas.length === 1 ? '' : 's'}
        </span>
        <ExportarTabla
          crear={(usuario) => reporteHistorial(ventas, { desde, hasta, estado, busqueda, usuario })}
          deshabilitado={ventas.length === 0}
        />
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-x-auto shadow-xl">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-950 text-slate-400 uppercase font-semibold border-b border-slate-800">
            <tr>
              <th className="p-3">Comprobante</th>
              <th className="p-3">Fecha</th>
              <th className="p-3">Cliente</th>
              <th className="p-3">Vendedor</th>
              <th className="p-3 text-right">Total</th>
              <th className="p-3">Estado</th>
              <th className="p-3 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800 text-slate-300">
            {ventas.length === 0 && (
              <tr>
                <td colSpan={7} className="p-4 text-center text-slate-500 italic">
                  No hay ventas con esos filtros.
                </td>
              </tr>
            )}
            {ventas.map((v) => (
              <tr key={v.id} className={`hover:bg-slate-850/50 ${v.estado === 'Anulada' ? 'text-slate-500' : ''}`}>
                <td className="p-3 font-mono font-bold whitespace-nowrap">
                  <span className={v.estado === 'Anulada' ? 'line-through' : ''}>{v.comprobante}</span>
                  <span className={`ml-2 px-1.5 py-0.5 rounded text-[10px] font-sans ${v.tipoComprobante === 'Factura' ? 'bg-purple-500/20 text-purple-300' : 'bg-blue-500/20 text-blue-300'}`}>
                    {v.tipoComprobante}
                  </span>
                </td>
                <td className="p-3 font-mono whitespace-nowrap">{fechaHora(v.fecha)}</td>
                <td className="p-3">{v.cliente}</td>
                <td className="p-3">{v.vendedor}</td>
                <td className="p-3 text-right font-mono whitespace-nowrap">
                  {dinero(v.total, v.moneda)}
                  {v.moneda === 'USD' && <span className="block text-[10px] text-slate-500">{soles(v.totalSoles)}</span>}
                </td>
                <td className="p-3">
                  {v.estado === 'Anulada' ? (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/20">
                      Anulada
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                      Pagada
                    </span>
                  )}
                </td>
                <td className="p-3 text-right whitespace-nowrap space-x-2">
                  <button
                    onClick={() => ver(v.id)}
                    className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-blue-400 inline-flex items-center gap-1"
                  >
                    <Eye className="w-3.5 h-3.5" /> Ver
                  </button>
                  {v.anulable && (
                    <button
                      onClick={() => setPorAnular(v)}
                      className="px-2 py-1 rounded bg-slate-800 hover:bg-rose-500/20 text-rose-400 inline-flex items-center gap-1"
                    >
                      <Ban className="w-3.5 h-3.5" /> Anular
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {porAnular && <ModalAnular venta={porAnular} alCerrar={() => setPorAnular(null)} alAnular={alAnular} />}
      {comprobante && <Comprobante venta={comprobante} alCerrar={() => setComprobante(null)} />}
    </div>
  )
}

function ModalAnular({ venta, alCerrar, alAnular }) {
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState('')
  const [procesando, setProcesando] = useState(false)

  const anular = async (e) => {
    e.preventDefault()
    setError('')
    setProcesando(true)
    try {
      alAnular(await api.anularVenta(venta.id, motivo))
    } catch (err) {
      setError(err.message)
      setProcesando(false)
    }
  }

  return (
    <Modal titulo={`Anular ${venta.comprobante}`} alCerrar={procesando ? () => {} : alCerrar}>
      <form onSubmit={anular} className="p-4 space-y-3 text-xs">
        <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-200 space-y-1">
          <p className="font-bold">Esta acción no se puede deshacer.</p>
          <p>
            El comprobante de {venta.cliente} por <b>{dinero(venta.total, venta.moneda)}</b> quedará marcado como ANULADO, dejará de
            contar en los reportes y sus productos volverán al stock.
          </p>
        </div>
        <div>
          <label htmlFor="motivo" className="block text-slate-400 mb-1">
            Motivo de la anulación (obligatorio)
          </label>
          <textarea
            id="motivo"
            required
            minLength={5}
            maxLength={200}
            rows={3}
            placeholder="Ej. El cliente devolvió los productos / error al registrar la venta"
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            className={claseInput}
          />
        </div>
        <Aviso>{error}</Aviso>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={alCerrar} disabled={procesando} className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={procesando || motivo.trim().length < 5}
            className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-semibold inline-flex items-center gap-1.5"
          >
            <Ban className="w-4 h-4" /> {procesando ? 'Anulando…' : 'Anular comprobante'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function reporteHistorial(ventas, { desde, hasta, estado, busqueda, usuario }) {
  const filtro = [estado && `Estado: ${estado}`, busqueda.trim() && `Búsqueda: "${busqueda.trim()}"`].filter(Boolean).join(' · ')
  const pagadas = ventas.filter((v) => v.estado === 'Pagada')
  return reporte({
    titulo: 'Historial de Ventas',
    archivo: 'Historial_Ventas',
    desde,
    hasta,
    usuario,
    orientacion: 'landscape',
    secciones: [
      {
        titulo: filtro ? `Comprobantes (${filtro})` : 'Comprobantes',
        columnas: [
          col.texto('Comprobante', 'comprobante', 74, 16),
          col.texto('Tipo', 'tipoComprobante', 42, 10),
          col.texto('Fecha', 'fecha', 80, 18, { noWrap: true }),
          col.texto('Cliente', 'cliente', '*', 36),
          col.texto('Vendedor', 'vendedor', 90, 20),
          col.num('Total', 'total', 'dinero', 64, 14),
          col.num('Total (S/)', 'totalSoles', 'soles', 64, 14),
          col.texto('Estado', 'estado', 50, 11),
        ],
        filas: ventas.map((v) => ({ ...v, fecha: fechaHora(v.fecha), total: { monto: v.total, moneda: v.moneda } })),
        vacio: 'No hay ventas con esos filtros.',
        totales: { comprobante: 'TOTAL PAGADAS', totalSoles: sumar(pagadas, 'totalSoles') },
      },
    ],
  })
}
