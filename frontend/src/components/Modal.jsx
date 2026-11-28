import { X } from 'lucide-react'

// Dialog with a fixed title bar; its body scrolls when it does not fit the
// screen (phones, long forms).
export default function Modal({ titulo, alCerrar, children, ancho = 'max-w-md' }) {
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      <div className={`bg-slate-900 border border-slate-800 rounded-2xl w-full ${ancho} max-h-full flex flex-col overflow-hidden shadow-2xl`}>
        <div className="p-4 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <h3 className="font-bold text-slate-100 text-sm min-w-0 truncate">{titulo}</h3>
          <button onClick={alCerrar} className="text-slate-400 hover:text-slate-200 shrink-0" aria-label="Cerrar">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="overflow-y-auto">{children}</div>
      </div>
    </div>
  )
}

export const claseInput =
  'w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-blue-500'
