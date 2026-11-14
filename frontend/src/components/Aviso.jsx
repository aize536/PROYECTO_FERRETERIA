import { AlertTriangle, CheckCircle, X } from 'lucide-react'

// Inline message for errors and confirmations (replaces alert()).
export default function Aviso({ tipo = 'error', children, alCerrar }) {
  if (!children) return null
  const estilos =
    tipo === 'error'
      ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
      : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
  const Icono = tipo === 'error' ? AlertTriangle : CheckCircle
  return (
    <div role="alert" className={`p-2.5 rounded-lg border text-xs flex items-start gap-2 ${estilos}`}>
      <Icono className="w-4 h-4 shrink-0 mt-0.5" />
      <span className="flex-1">{children}</span>
      {alCerrar && (
        <button onClick={alCerrar} className="opacity-70 hover:opacity-100" aria-label="Cerrar aviso">
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  )
}
