import { useState } from 'react'
import { FileSpreadsheet, FileText, Loader2 } from 'lucide-react'
import { useSesion } from '../context/Sesion'
import { generarExcel } from '../reportes/excel'
import { documentoReporte, generarPdf } from '../reportes/pdf'
import { descargar } from '../utils/descarga'
import VistaPreviaPdf from './VistaPreviaPdf'

// "PDF" and "Excel" buttons for any table. `crear(usuario)` returns the
// report description (reportes/modelo.js → reporte()) of what the table
// shows right now, filters included. The PDF opens in the in-app preview;
// the Excel file is downloaded.
export default function ExportarTabla({ crear, deshabilitado = false, className = '' }) {
  const { usuario } = useSesion()
  const [vista, setVista] = useState(null)
  const [exportando, setExportando] = useState(false)
  const [error, setError] = useState('')

  const armar = () => crear(usuario?.nombre)

  const excel = async () => {
    setError('')
    setExportando(true)
    try {
      const r = armar()
      descargar(await generarExcel(r), `${r.archivo}.xlsx`)
    } catch (e) {
      setError(e?.message || 'No se pudo generar el Excel.')
    } finally {
      setExportando(false)
    }
  }

  const boton =
    'px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-colors disabled:opacity-40 disabled:cursor-not-allowed'

  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      <button
        type="button"
        onClick={() => setVista(armar())}
        disabled={deshabilitado}
        className={`${boton} bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200`}
        title="Ver e imprimir en PDF"
      >
        <FileText className="w-4 h-4 text-orange-400" /> PDF
      </button>
      <button
        type="button"
        onClick={excel}
        disabled={deshabilitado || exportando}
        className={`${boton} bg-emerald-600/15 hover:bg-emerald-600/25 border-emerald-500/30 text-emerald-300`}
        title="Descargar en Excel"
      >
        {exportando ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />} Excel
      </button>
      {error && <span className="text-[11px] text-rose-400">{error}</span>}

      {vista && (
        <VistaPreviaPdf
          titulo={vista.titulo}
          archivo={vista.archivo}
          generar={() => generarPdf(documentoReporte(vista))}
          alCerrar={() => setVista(null)}
        />
      )}
    </div>
  )
}
