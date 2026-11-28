import { useEffect, useRef, useState } from 'react'
import { Download, ExternalLink, FileText, Loader2, Printer, X } from 'lucide-react'
import { descargar } from '../utils/descarga'

// Browsers without a built-in PDF viewer (most phones) cannot show a PDF
// inside an iframe: for them the modal offers to open or download it.
const visorIntegrado = typeof navigator === 'undefined' || navigator.pdfViewerEnabled !== false

// In-app PDF preview: the document is generated in the browser and shown in
// an iframe inside a modal (no new window). `generar` returns a Promise<Blob>
// and runs once, when the modal opens.
export default function VistaPreviaPdf({ titulo, archivo, generar, alCerrar, ancho = 'max-w-5xl' }) {
  const [pdf, setPdf] = useState(null) // { blob, url }
  const [error, setError] = useState('')
  const marco = useRef(null)
  const generarInicial = useRef(generar)

  useEffect(() => {
    let vigente = true
    let url
    generarInicial
      .current()
      .then((blob) => {
        if (!vigente) return
        url = URL.createObjectURL(blob)
        setPdf({ blob, url })
      })
      .catch((e) => vigente && setError(e?.message || 'No se pudo generar el PDF.'))
    return () => {
      vigente = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [])

  useEffect(() => {
    const alPulsar = (e) => e.key === 'Escape' && alCerrar()
    window.addEventListener('keydown', alPulsar)
    return () => window.removeEventListener('keydown', alPulsar)
  }, [alCerrar])

  const imprimir = () => {
    if (!visorIntegrado) {
      window.open(pdf.url, '_blank', 'noopener')
      return
    }
    try {
      marco.current.contentWindow.focus()
      marco.current.contentWindow.print()
    } catch {
      // Some browsers block printing a PDF viewer from the parent page:
      // the viewer's own print button still works.
      setError('Use el botón de impresión del visor del PDF.')
    }
  }

  const boton = 'p-2 sm:px-3 rounded-lg font-bold text-xs flex items-center gap-1.5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed'

  return (
    <div
      className="fixed inset-0 z-60 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={titulo}
    >
      <div className={`bg-slate-900 border border-slate-800 sm:rounded-2xl w-full ${ancho} h-full sm:max-h-[92vh] flex flex-col overflow-hidden shadow-2xl`}>
        <div className="p-2.5 sm:p-3 border-b border-slate-800 flex items-center justify-between gap-2">
          <h3 className="font-bold text-slate-100 text-sm flex items-center gap-2 min-w-0">
            <FileText className="w-4 h-4 text-orange-400 shrink-0" />
            <span className="truncate">{titulo}</span>
          </h3>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button onClick={imprimir} disabled={!pdf} className={`${boton} bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700`} aria-label="Imprimir">
              <Printer className="w-4 h-4 text-blue-400" /> <span className="hidden sm:inline">Imprimir</span>
            </button>
            <button
              onClick={() => descargar(pdf.blob, `${archivo}.pdf`)}
              disabled={!pdf}
              className={`${boton} bg-orange-600 hover:bg-orange-500 text-white`}
              aria-label="Descargar"
            >
              <Download className="w-4 h-4" /> <span className="hidden sm:inline">Descargar</span>
            </button>
            <button onClick={alCerrar} className="p-2 text-slate-400 hover:text-slate-200" aria-label="Cerrar">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {error && <div className="px-4 py-2 text-xs text-amber-300 bg-amber-500/10 border-b border-amber-500/20">{error}</div>}

        <div className="flex-1 bg-slate-950 relative">
          {!pdf && !error && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-slate-400 text-xs">
              <Loader2 className="w-6 h-6 animate-spin text-orange-400" />
              Generando PDF…
            </div>
          )}
          {pdf && visorIntegrado && <iframe ref={marco} src={pdf.url} title={titulo} className="absolute inset-0 w-full h-full border-0" />}
          {pdf && !visorIntegrado && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center">
              <FileText className="w-12 h-12 text-orange-400 stroke-1" />
              <p className="text-sm text-slate-300">El PDF está listo.</p>
              <p className="text-xs text-slate-500 max-w-xs">Este navegador no muestra PDF dentro de la página: ábralo o descárguelo.</p>
              <div className="flex gap-2">
                <a href={pdf.url} target="_blank" rel="noopener" className="px-4 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5">
                  <ExternalLink className="w-4 h-4" /> Abrir PDF
                </a>
                <button onClick={() => descargar(pdf.blob, `${archivo}.pdf`)} className="px-4 py-2.5 rounded-xl bg-orange-600 text-white text-xs font-bold flex items-center gap-1.5">
                  <Download className="w-4 h-4" /> Descargar
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
