import { LogOut, Store, User } from 'lucide-react'
import { useSesion } from '../context/Sesion'
import { MODULOS } from '../utils/modulos'

export default function BarraLateral({ vista, setVista }) {
  const { usuario, puede, cerrarSesion } = useSesion()

  return (
    <aside className="w-64 bg-slate-900 border-r border-slate-800 flex flex-col justify-between shrink-0 print:hidden">
      <div className="min-h-0 flex flex-col">
        <div className="p-4 border-b border-slate-800 flex items-center space-x-3">
          <div className="bg-orange-500 p-2.5 rounded-xl text-slate-950 font-bold shadow-lg shadow-orange-500/20">
            <Store className="w-6 h-6" />
          </div>
          <div>
            <h1 className="font-bold text-sm tracking-wide text-orange-400">FIERRO & HERRAMIENTAS</h1>
            <span className="text-xs text-slate-400 font-mono">S.A.C. · POS v5.0</span>
          </div>
        </div>

        <nav className="p-3 space-y-1.5 overflow-y-auto">
          {MODULOS.filter((m) => puede(m.id)).map(({ id, texto, Icono }) => (
            <button
              key={id}
              onClick={() => setVista(id)}
              aria-current={vista === id ? 'page' : undefined}
              className={`w-full flex items-center space-x-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                vista === id
                  ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/30'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
              }`}
            >
              <Icono className="w-5 h-5" />
              <span>{texto}</span>
            </button>
          ))}
        </nav>
      </div>

      <div className="p-3 m-3 bg-slate-950/70 rounded-xl border border-slate-800 text-xs space-y-3">
        <div className="space-y-1">
          <span className="flex items-center space-x-1.5">
            <User className="w-3.5 h-3.5 text-orange-400" />
            <span className="font-semibold text-slate-200">{usuario?.nombre}</span>
          </span>
          <p className="text-[10px] text-slate-500 pl-5">{usuario?.rol}</p>
        </div>
        <button
          onClick={cerrarSesion}
          className="w-full py-2 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/20 rounded-lg text-xs font-semibold flex items-center justify-center space-x-2 transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Cerrar Sesión</span>
        </button>
      </div>
    </aside>
  )
}
