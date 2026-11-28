import { useEffect, useMemo, useState } from 'react'
import { BarChart3, Calendar, Loader2 } from 'lucide-react'
import Aviso from '../components/Aviso'
import ExportarTabla from '../components/ExportarTabla'
import VistaReporte from '../components/VistaReporte'
import { CATALOGO, GRUPOS } from '../reportes/catalogo'
import { hoyLima, inicioDeMes } from '../utils/formato'

export default function Reportes() {
  const [elegido, setElegido] = useState(CATALOGO[0].id)
  const [desde, setDesde] = useState(inicioDeMes)
  const [hasta, setHasta] = useState(hoyLima)
  const [carga, setCarga] = useState({ clave: '', datos: null })
  const [error, setError] = useState('')

  const actual = CATALOGO.find((r) => r.id === elegido)
  // Identifies the data on screen: report plus period (when it uses one).
  const clave = actual.conRango ? `${actual.id}|${desde}|${hasta}` : actual.id
  const datos = carga.clave === clave ? carga.datos : null

  useEffect(() => {
    if (actual.conRango && (!desde || !hasta || desde > hasta)) return
    let vigente = true
    actual
      .cargar(desde, hasta)
      .then((d) => vigente && setCarga({ clave, datos: d }))
      .catch((e) => vigente && setError(e.message))
    return () => {
      vigente = false
    }
  }, [actual, clave, desde, hasta])

  // Screen preview without user (the exports add it).
  const vista = useMemo(() => datos && actual.armar(datos, actual.conRango ? { desde, hasta } : {}), [datos, actual, desde, hasta])

  const crearExportacion = (usuario) => actual.armar(datos, { usuario, ...(actual.conRango ? { desde, hasta } : {}) })

  const claseFecha = 'bg-slate-950 border border-slate-800 rounded px-2 py-1 text-slate-200 text-xs focus:outline-none scheme-dark min-w-0'

  return (
    <div className="flex-1 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
      {/* Report selector: side list on desktop */}
      <aside className="hidden lg:flex flex-col w-64 shrink-0 border-r border-slate-800 bg-slate-900/40 overflow-y-auto p-3 space-y-4">
        {GRUPOS.map((g) => (
          <div key={g} className="space-y-1">
            <p className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">{g}</p>
            {CATALOGO.filter((r) => r.grupo === g).map(({ id, nombre, Icono }) => (
              <button
                key={id}
                onClick={() => setElegido(id)}
                aria-current={elegido === id ? 'page' : undefined}
                className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-left transition-colors ${
                  elegido === id ? 'bg-orange-500/15 text-orange-300 border border-orange-500/30' : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Icono className="w-4 h-4 shrink-0" />
                <span>{nombre}</span>
              </button>
            ))}
          </div>
        ))}
      </aside>

      <div className="flex-1 flex flex-col p-4 sm:p-6 space-y-5 lg:overflow-y-auto min-w-0">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold text-slate-100 flex items-center gap-2">
              <BarChart3 className="w-6 h-6 text-emerald-400 shrink-0" />
              <span className="truncate">{actual.nombre}</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">{actual.descripcion}</p>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            {/* Report selector: dropdown on mobile and tablet */}
            <select
              aria-label="Reporte"
              value={elegido}
              onChange={(e) => setElegido(e.target.value)}
              className="lg:hidden w-full sm:w-auto bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-200"
            >
              {GRUPOS.map((g) => (
                <optgroup key={g} label={g}>
                  {CATALOGO.filter((r) => r.grupo === g).map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.nombre}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>

            {actual.conRango && (
              <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 p-1.5 rounded-xl">
                <Calendar className="w-4 h-4 text-orange-400 ml-1 shrink-0" />
                <input type="date" aria-label="Desde" value={desde} max={hasta} onChange={(e) => setDesde(e.target.value)} className={claseFecha} />
                <span className="text-slate-500">a</span>
                <input type="date" aria-label="Hasta" value={hasta} min={desde} onChange={(e) => setHasta(e.target.value)} className={claseFecha} />
              </div>
            )}

            <ExportarTabla crear={crearExportacion} deshabilitado={!datos} />
          </div>
        </div>

        <Aviso alCerrar={() => setError('')}>{error}</Aviso>

        {vista ? (
          <VistaReporte reporte={vista} />
        ) : (
          !error && (
            <div className="flex items-center justify-center gap-2 py-16 text-xs text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin text-orange-400" /> Cargando reporte…
            </div>
          )
        )}
      </div>
    </div>
  )
}
