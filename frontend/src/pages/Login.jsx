import { useState } from 'react'
import { AlertTriangle, KeyRound, Lock, Mail, ShieldCheck, Store } from 'lucide-react'
import Modal from '../components/Modal'
import { useSesion } from '../context/Sesion'

export default function Login() {
  const { iniciarSesion } = useSesion()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [recordar, setRecordar] = useState(true)
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [mostrarRecuperar, setMostrarRecuperar] = useState(false)

  const enviar = async (e) => {
    e.preventDefault()
    setError('')
    setEnviando(true)
    try {
      await iniciarSesion(email, password, recordar)
    } catch (err) {
      setError(err.message)
    } finally {
      setEnviando(false)
    }
  }

  const claseCampo =
    'w-full pl-9 pr-3 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-slate-100 placeholder-slate-500 focus:outline-none focus:border-orange-500 transition-colors'

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4 relative overflow-hidden">
      <div className="absolute -top-32 -left-32 w-96 h-96 bg-orange-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-32 -right-32 w-96 h-96 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-8 shadow-2xl space-y-6 relative z-10">
        <div className="text-center space-y-2">
          <div className="inline-flex bg-orange-500 p-3 rounded-2xl text-slate-950 shadow-lg shadow-orange-500/20 mb-2">
            <Store className="w-8 h-8" />
          </div>
          <h1 className="text-xl font-extrabold text-orange-400 tracking-wide">FIERRO & HERRAMIENTAS S.A.C.</h1>
          <p className="text-xs text-slate-400">Sistema POS & Control de Inventarios</p>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs flex items-center space-x-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={enviar} className="space-y-4 text-xs">
          <div>
            <label htmlFor="email" className="block text-slate-300 font-semibold mb-1.5">
              Correo Electrónico
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="email"
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={claseCampo}
                placeholder="usuario@ferreteria.pe"
              />
            </div>
          </div>

          <div>
            <label htmlFor="password" className="block text-slate-300 font-semibold mb-1.5">
              Contraseña
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={claseCampo}
                placeholder="••••••••"
              />
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px]">
            <label className="flex items-center space-x-2 text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={recordar}
                onChange={(e) => setRecordar(e.target.checked)}
                className="rounded border-slate-800 accent-orange-500"
              />
              <span>Recordar sesión</span>
            </label>
            <button
              type="button"
              onClick={() => setMostrarRecuperar(true)}
              className="text-orange-400 hover:underline font-medium"
            >
              ¿Olvidaste tu contraseña?
            </button>
          </div>

          <button
            type="submit"
            disabled={enviando}
            className="w-full py-3 bg-orange-500 hover:bg-orange-400 disabled:opacity-60 text-slate-950 font-extrabold rounded-xl shadow-lg shadow-orange-500/20 transition-all flex items-center justify-center space-x-2 text-sm"
          >
            <ShieldCheck className="w-5 h-5" />
            <span>{enviando ? 'VERIFICANDO…' : 'INICIAR SESIÓN'}</span>
          </button>
        </form>

        {import.meta.env.DEV && (
          <div className="p-3 bg-slate-950/70 border border-slate-800/80 rounded-xl text-[11px] text-slate-400 space-y-1">
            <span className="font-bold text-slate-200">Usuarios de prueba (contraseña 123456):</span>
            <div className="font-mono text-[10px]">admin@ferreteria.pe · administrador</div>
            <div className="font-mono text-[10px]">vendedor@ferreteria.pe · vendedor</div>
          </div>
        )}
      </div>

      {mostrarRecuperar && (
        <Modal titulo="Recuperar Contraseña" alCerrar={() => setMostrarRecuperar(false)} ancho="max-w-sm">
          <div className="p-6 text-center space-y-3 text-xs">
            <div className="p-3 bg-orange-500/10 text-orange-400 rounded-full w-12 h-12 mx-auto flex items-center justify-center">
              <KeyRound className="w-6 h-6" />
            </div>
            <p className="text-slate-300">
              Por seguridad, las contraseñas las restablece el <b>administrador</b> del sistema.
            </p>
            <p className="text-slate-400">Comuníquese con él para obtener una contraseña nueva.</p>
            <button
              onClick={() => setMostrarRecuperar(false)}
              className="w-full py-2.5 bg-orange-500 hover:bg-orange-400 text-slate-950 font-bold rounded-xl"
            >
              Entendido
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
