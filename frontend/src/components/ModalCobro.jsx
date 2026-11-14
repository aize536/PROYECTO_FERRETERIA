import { useMemo, useState } from 'react'
import { Banknote, CheckCircle, CreditCard, Landmark, Plus, QrCode, Smartphone, Trash2, Wallet } from 'lucide-react'
import Aviso from './Aviso'
import Modal from './Modal'
import { centimos, convertir, dinero } from '../utils/formato'

const ICONOS = {
  EFECTIVO: Banknote,
  YAPE: QrCode,
  PLIN: Smartphone,
  TARJETA_DEBITO: CreditCard,
  TARJETA_CREDITO: CreditCard,
  TRANSFERENCIA: Landmark,
}

// Suggested amount in "moneda" for what is still missing. Cash may exceed
// (it gives change), so it rounds up to never fall one cent short; other
// methods cannot exceed the total, so they round down.
function sugerirMonto(faltante, monedaVenta, moneda, tc, puedeExceder = true) {
  if (faltante <= 0) return 0
  if (moneda === monedaVenta) return faltante
  let monto = convertir(faltante, monedaVenta, moneda, tc)
  if (puedeExceder) {
    while (convertir(monto, moneda, monedaVenta, tc) < faltante) monto = (centimos(monto) + 1) / 100
  } else {
    while (monto > 0 && convertir(monto, moneda, monedaVenta, tc) > faltante) monto = (centimos(monto) - 1) / 100
  }
  return monto
}

/**
 * Payment modal: lets the cashier combine several payments (cash, Yape,
 * card...) in soles or dollars. The backend validates everything again.
 */
export default function ModalCobro({ total, moneda, tipoCambio, metodos, procesando, error, alConfirmar, alCerrar }) {
  const tc = tipoCambio?.venta ?? 0
  const [pagos, setPagos] = useState([])
  const [metodo, setMetodo] = useState(metodos[0]?.codigo ?? 'EFECTIVO')
  const [monedaPago, setMonedaPago] = useState(moneda)
  const [referencia, setReferencia] = useState('')
  const [errorLocal, setErrorLocal] = useState('')

  const metodoDe = (codigo) => metodos.find((m) => m.codigo === codigo)

  const resumen = useMemo(() => {
    let pagado = 0
    let efectivo = 0
    for (const p of pagos) {
      const eq = convertir(p.monto, p.moneda, moneda, tc)
      pagado += centimos(eq)
      if (metodos.find((m) => m.codigo === p.metodo)?.permiteVuelto) efectivo += centimos(eq)
    }
    const t = centimos(total)
    return {
      pagado: pagado / 100,
      faltante: Math.max(t - pagado, 0) / 100,
      vuelto: Math.max(pagado - t, 0) / 100,
      noEfectivoExcede: pagado - efectivo > t,
    }
  }, [pagos, metodos, moneda, tc, total])

  const [montoTexto, setMontoTexto] = useState(() => String(total.toFixed(2)))

  const puedeExceder = (codigo) => Boolean(metodoDe(codigo)?.permiteVuelto)

  // Changing method goes back to the sale currency (Yape, Plin, cards... charge in it).
  const elegirMetodo = (codigo) => {
    setMetodo(codigo)
    setReferencia('')
    setMonedaPago(moneda)
    if (resumen.faltante > 0) setMontoTexto(resumen.faltante.toFixed(2))
  }

  const elegirMonedaPago = (m) => {
    setMonedaPago(m)
    setMontoTexto(String(sugerirMonto(resumen.faltante, moneda, m, tc, puedeExceder(metodo)).toFixed(2)))
  }

  const agregar = (e) => {
    e?.preventDefault()
    setErrorLocal('')
    const monto = Math.round(parseFloat(montoTexto) * 100) / 100
    const m = metodoDe(metodo)
    if (!(monto > 0)) return setErrorLocal('Ingrese un monto mayor a cero.')
    if (monedaPago !== moneda && !tc) return setErrorLocal('No hay tipo de cambio registrado para recibir otra moneda.')
    if (m?.requiereReferencia && !referencia.trim()) return setErrorLocal(`${m.nombre} requiere el número de operación.`)
    if (!m?.permiteVuelto) {
      const eq = convertir(monto, monedaPago, moneda, tc)
      if (eq > resumen.faltante + 0.000001) {
        return setErrorLocal(`Con ${m?.nombre} solo puede cobrar hasta lo que falta: ${dinero(resumen.faltante, moneda)}.`)
      }
    }
    const nuevos = [...pagos, { metodo, moneda: monedaPago, monto, referencia: referencia.trim() }]
    setPagos(nuevos)
    setReferencia('')
    // Pre-fill the next payment with what is still missing.
    let pagado = 0
    for (const p of nuevos) pagado += centimos(convertir(p.monto, p.moneda, moneda, tc))
    const falta = Math.max(centimos(total) - pagado, 0) / 100
    setMontoTexto(falta > 0 ? String(sugerirMonto(falta, moneda, monedaPago, tc, puedeExceder(metodo)).toFixed(2)) : '')
  }

  const quitar = (i) => {
    const nuevos = pagos.filter((_, j) => j !== i)
    setPagos(nuevos)
    let pagado = 0
    for (const p of nuevos) pagado += centimos(convertir(p.monto, p.moneda, moneda, tc))
    const falta = Math.max(centimos(total) - pagado, 0) / 100
    setMontoTexto(String(sugerirMonto(falta, moneda, monedaPago, tc, puedeExceder(metodo)).toFixed(2)))
  }

  const listo = pagos.length > 0 && resumen.faltante === 0 && !resumen.noEfectivoExcede
  const metodoActual = metodoDe(metodo)

  return (
    <Modal titulo="Cobrar venta" alCerrar={procesando ? () => {} : alCerrar} ancho="max-w-2xl">
      <div className="grid md:grid-cols-[1fr_16rem] text-xs">
        {/* Payment entry */}
        <form onSubmit={agregar} className="p-4 space-y-3 border-b md:border-b-0 md:border-r border-slate-800">
          <div>
            <span className="block text-[11px] font-semibold text-slate-400 mb-1.5">Método de pago</span>
            <div className="grid grid-cols-3 gap-1.5">
              {metodos.map((m) => {
                const Icono = ICONOS[m.codigo] ?? Wallet
                return (
                  <button
                    type="button"
                    key={m.codigo}
                    onClick={() => elegirMetodo(m.codigo)}
                    aria-pressed={metodo === m.codigo}
                    className={`flex flex-col items-center gap-1 py-2 px-1 rounded-lg border font-medium transition-all ${
                      metodo === m.codigo
                        ? 'border-blue-500 bg-blue-500/10 text-blue-300'
                        : 'border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <Icono className="w-4 h-4" />
                    <span className="text-[10px] leading-tight text-center">{m.nombre}</span>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="grid grid-cols-[auto_1fr] gap-3 items-end">
            <div>
              <span className="block text-[11px] font-semibold text-slate-400 mb-1.5">Moneda</span>
              <div className="flex rounded-lg bg-slate-950 p-1 border border-slate-800">
                {['PEN', 'USD'].map((m) => (
                  <button
                    type="button"
                    key={m}
                    onClick={() => elegirMonedaPago(m)}
                    disabled={m !== moneda && !tc}
                    aria-pressed={monedaPago === m}
                    className={`px-3 py-1.5 rounded-md font-bold disabled:opacity-40 ${
                      monedaPago === m ? 'bg-emerald-600 text-white' : 'text-slate-400'
                    }`}
                  >
                    {m === 'PEN' ? 'S/' : 'US$'}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label htmlFor="montoPago" className="block text-[11px] font-semibold text-slate-400 mb-1.5">
                Monto recibido
              </label>
              <input
                id="montoPago"
                type="number"
                min="0.01"
                step="0.01"
                value={montoTexto}
                onChange={(e) => setMontoTexto(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-right font-mono text-base text-slate-100 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {monedaPago !== moneda && tc > 0 && (
            <p className="text-[11px] text-slate-400">
              Equivale a{' '}
              <b className="text-slate-200">{dinero(convertir(parseFloat(montoTexto) || 0, monedaPago, moneda, tc), moneda)}</b>{' '}
              (T.C. {tc.toFixed(4)})
            </p>
          )}

          {metodoActual && !metodoActual.permiteVuelto && (
            <div>
              <label htmlFor="referencia" className="block text-[11px] font-semibold text-slate-400 mb-1.5">
                N° de operación / voucher {metodoActual.requiereReferencia ? '(obligatorio)' : '(opcional)'}
              </label>
              <input
                id="referencia"
                type="text"
                maxLength={60}
                value={referencia}
                onChange={(e) => setReferencia(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-100 font-mono focus:outline-none focus:border-blue-500"
              />
            </div>
          )}

          <Aviso alCerrar={() => setErrorLocal('')}>{errorLocal}</Aviso>

          <button
            type="submit"
            disabled={resumen.faltante === 0}
            className="w-full py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-100 font-semibold flex items-center justify-center gap-1.5"
          >
            <Plus className="w-4 h-4" /> Agregar pago
          </button>
        </form>

        {/* Summary */}
        <div className="p-4 flex flex-col gap-3 bg-slate-950/50">
          <div className="text-center">
            <span className="text-[11px] text-slate-400 uppercase font-semibold">Total a cobrar</span>
            <div className="text-2xl font-extrabold font-mono text-emerald-400">{dinero(total, moneda)}</div>
          </div>

          <ul className="space-y-1.5 flex-1 min-h-16" aria-label="Pagos registrados">
            {pagos.length === 0 && <li className="text-center text-slate-500 italic py-3">Sin pagos aún</li>}
            {pagos.map((p, i) => (
              <li key={i} className="p-2 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-slate-200">{metodoDe(p.metodo)?.nombre}</div>
                  <div className="font-mono text-[11px] text-slate-400">
                    {dinero(p.monto, p.moneda)}
                    {p.moneda !== moneda && ` ≈ ${dinero(convertir(p.monto, p.moneda, moneda, tc), moneda)}`}
                  </div>
                  {p.referencia && <div className="text-[10px] text-slate-500 truncate">Op. {p.referencia}</div>}
                </div>
                <button
                  type="button"
                  onClick={() => quitar(i)}
                  disabled={procesando}
                  className="p-1 rounded text-rose-400 hover:bg-rose-500/10"
                  aria-label={`Quitar pago ${i + 1}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </li>
            ))}
          </ul>

          <div className="space-y-1 font-mono border-t border-slate-800 pt-2">
            <div className="flex justify-between text-slate-400">
              <span>Pagado:</span>
              <span>{dinero(resumen.pagado, moneda)}</span>
            </div>
            <div className={`flex justify-between font-bold ${resumen.faltante > 0 ? 'text-amber-400' : 'text-slate-500'}`}>
              <span>Falta:</span>
              <span>{dinero(resumen.faltante, moneda)}</span>
            </div>
            <div className={`flex justify-between font-bold ${resumen.vuelto > 0 ? 'text-emerald-400' : 'text-slate-500'}`}>
              <span>Vuelto:</span>
              <span>{dinero(resumen.vuelto, moneda)}</span>
            </div>
          </div>

          <Aviso>{error}</Aviso>

          <button
            onClick={() => alConfirmar(pagos)}
            disabled={!listo || procesando}
            className="w-full py-3 rounded-xl font-bold text-sm bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 flex items-center justify-center gap-2"
          >
            <CheckCircle className="w-5 h-5" />
            {procesando ? 'EMITIENDO…' : 'CONFIRMAR Y EMITIR'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
