import { X } from 'lucide-react'

export default function Modal({ titulo, alCerrar, children, ancho = 'max-w-md' }) {
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className={`bg-slate-900 border border-slate-800 rounded-2xl w-full ${ancho} overflow-hidden shadow-2xl`}>
        <div className="p-4 border-b border-slate-800 flex items-center justify-between">
          <h3 className="font-bold text-slate-100 text-sm">{titulo}</h3>
          <button onClick={alCerrar} className="text-slate-400 hover:text-slate-200" aria-label="Cerrar">
            <X className="w-5 h-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

export const claseInput =
  'w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-blue-500'
