import { useCallback, useEffect, useState } from 'react'
import { DollarSign, Save } from 'lucide-react'
import { api } from '../api/cliente'
import Aviso from '../components/Aviso'
import ExportarTabla from '../components/ExportarTabla'
import { claseInput } from '../components/Modal'
import { col, reporte } from '../reportes/modelo'
import { fechaCorta, hoyLima } from '../utils/formato'

export default function TipoCambio() {
  const [lista, setLista] = useState([])
  const [form, setForm] = useState({ fecha: hoyLima(), compra: '', venta: '' })
  const [error, setError] = useState('')
  const [ok, setOk] = useState('')
  const [guardando, setGuardando] = useState(false)

  const recargar = useCallback(() => api.tiposCambio().then(setLista).catch((e) => setError(e.message)), [])
  useEffect(() => {
    recargar()
  }, [recargar])

  const guardar = async (e) => {
    e.preventDefault()
    setError('')
    setOk('')
    setGuardando(true)
    try {
      await api.guardarTipoCambio(form.fecha, { compra: parseFloat(form.compra), venta: parseFloat(form.venta) })
      setOk(`Tipo de cambio del ${fechaCorta(form.fecha)} guardado.`)
      recargar()
    } catch (err) {
      setError(err.message)
    } finally {
      setGuardando(false)
    }
  }

  const editar = (r) => setForm({ fecha: r.fecha, compra: r.compra.toFixed(4), venta: r.venta.toFixed(4) })
  const tieneHoy = lista.some((r) => r.fecha === hoyLima())

  return (
    <div className="flex-1 flex flex-col p-4 sm:p-6 space-y-4 overflow-y-auto">
      <div>
        <h2 className="text-xl font-bold text-slate-100 flex items-center space-x-2">
          <DollarSign className="w-6 h-6 text-emerald-400" />
          <span>Tipo de Cambio del Día (US$ → S/)</span>
        </h2>
        <p className="text-xs text-slate-400 mt-0.5">
          Registre cada día el tipo de cambio publicado por SUNAT. El sistema usa el de <b>venta</b> para convertir precios y pagos.
          Si un día no se registra (feriado, fin de semana), se usa el último disponible.
        </p>
      </div>

      {!tieneHoy && lista.length > 0 && <Aviso>Aún no se registra el tipo de cambio de hoy.</Aviso>}

      <form onSubmit={guardar} className="p-4 rounded-xl bg-slate-900 border border-slate-800 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end text-xs">
        <div>
          <label htmlFor="fechaTc" className="block text-slate-400 mb-1">
            Fecha
          </label>
          <input
            id="fechaTc"
            type="date"
            required
            max={hoyLima()}
            value={form.fecha}
            onChange={(e) => setForm({ ...form, fecha: e.target.value })}
            className={`${claseInput} scheme-dark`}
          />
        </div>
        <div>
          <label htmlFor="compraTc" className="block text-slate-400 mb-1">
            Compra
          </label>
          <input
            id="compraTc"
            type="number"
            step="0.0001"
            min="1"
            max="20"
            required
            placeholder="3.3700"
            value={form.compra}
            onChange={(e) => setForm({ ...form, compra: e.target.value })}
            className={`${claseInput} font-mono`}
          />
        </div>
        <div>
          <label htmlFor="ventaTc" className="block text-slate-400 mb-1">
            Venta
          </label>
          <input
            id="ventaTc"
            type="number"
            step="0.0001"
            min="1"
            max="20"
            required
            placeholder="3.3780"
            value={form.venta}
            onChange={(e) => setForm({ ...form, venta: e.target.value })}
            className={`${claseInput} font-mono`}
          />
        </div>
        <button
          type="submit"
          disabled={guardando}
          className="py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-bold flex items-center justify-center gap-1.5"
        >
          <Save className="w-4 h-4" /> {guardando ? 'Guardando…' : 'Guardar'}
        </button>
      </form>

      <Aviso alCerrar={() => setError('')}>{error}</Aviso>
      <Aviso tipo="ok" alCerrar={() => setOk('')}>
        {ok}
      </Aviso>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs max-w-xl">
        <span className="text-slate-400">Historial de tipos de cambio registrados</span>
        <ExportarTabla crear={(usuario) => reporteTiposCambio(lista, usuario)} deshabilitado={lista.length === 0} />
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-x-auto shadow-xl max-w-xl">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-950 text-slate-400 uppercase font-semibold border-b border-slate-800">
            <tr>
              <th className="p-3">Fecha</th>
              <th className="p-3 text-right">Compra</th>
              <th className="p-3 text-right">Venta</th>
              <th className="p-3 text-right">Acción</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800 text-slate-300 font-mono">
            {lista.map((r) => (
              <tr key={r.fecha} className="hover:bg-slate-850/50">
                <td className="p-3">
                  {fechaCorta(r.fecha)} {r.fecha === hoyLima() && <span className="font-sans text-emerald-400 text-[10px] font-bold ml-1">HOY</span>}
                </td>
                <td className="p-3 text-right">{r.compra.toFixed(4)}</td>
                <td className="p-3 text-right font-bold text-slate-100">{r.venta.toFixed(4)}</td>
                <td className="p-3 text-right font-sans">
                  <button onClick={() => editar(r)} className="text-blue-400 hover:underline">
                    Corregir
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function reporteTiposCambio(lista, usuario) {
  return reporte({
    titulo: 'Tipo de Cambio US$ a S/',
    archivo: 'Tipo_Cambio',
    usuario,
    secciones: [
      {
        titulo: 'Tipos de cambio registrados (referencia SUNAT)',
        columnas: [col.texto('Fecha', 'fecha', '*', 16), col.num('Compra', 'compra', 'tc', '*', 14), col.num('Venta', 'venta', 'tc', '*', 14)],
        filas: lista.map((r) => ({ ...r, fecha: fechaCorta(r.fecha) })),
        vacio: 'No hay tipos de cambio registrados.',
      },
    ],
  })
}
