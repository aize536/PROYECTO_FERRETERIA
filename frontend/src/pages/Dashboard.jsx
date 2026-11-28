import { useEffect, useState } from 'react'
import { AlertTriangle, DollarSign, LayoutDashboard, Receipt, Tag, TrendingUp, User } from 'lucide-react'
import { api } from '../api/cliente'
import Aviso from '../components/Aviso'
import { useSesion } from '../context/Sesion'
import { fechaCorta, soles } from '../utils/formato'

const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
const diaSemana = (iso) => DIAS[new Date(`${iso}T12:00:00`).getDay()]

function Tarjeta({ titulo, valor, nota, Icono }) {
  return (
    <div className="p-4 rounded-xl bg-slate-900 border border-slate-800">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-400 uppercase">{titulo}</span>
        <Icono className="w-4 h-4 text-slate-500" aria-hidden="true" />
      </div>
      <div className="text-2xl font-extrabold font-mono mt-1 text-slate-100">{valor}</div>
      <span className="text-[11px] text-slate-500">{nota}</span>
    </div>
  )
}

// Bar with only the top corners rounded (data end), anchored to the baseline.
function barra(x, y, ancho, alto, radio) {
  const r = Math.min(radio, alto, ancho / 2)
  return `M${x},${y + alto} V${y + r} Q${x},${y} ${x + r},${y} H${x + ancho - r} Q${x + ancho},${y} ${x + ancho},${y + r} V${y + alto} Z`
}

// Sales of the last 7 days: one series, one hue, tooltip on hover.
function GraficoSemana({ dias }) {
  const [activo, setActivo] = useState(null)
  const W = 560
  const H = 200
  const M = { arriba: 24, abajo: 28, izq: 8, der: 8 }
  const alto = H - M.arriba - M.abajo
  const max = Math.max(...dias.map((d) => d.total), 1)
  const columna = (W - M.izq - M.der) / dias.length
  const anchoBarra = Math.min(36, columna - 12)
  const hoy = dias.length - 1

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Ventas en soles de los últimos 7 días">
        {/* Recessive guide lines */}
        {[0.5, 1].map((f) => (
          <line
            key={f}
            x1={M.izq}
            x2={W - M.der}
            y1={M.arriba + alto * (1 - f)}
            y2={M.arriba + alto * (1 - f)}
            className="stroke-slate-800"
            strokeDasharray="2 4"
          />
        ))}
        <line x1={M.izq} x2={W - M.der} y1={M.arriba + alto} y2={M.arriba + alto} className="stroke-slate-700" />

        {dias.map((d, i) => {
          const h = (d.total / max) * alto
          const cx = M.izq + columna * i + columna / 2
          const x = cx - anchoBarra / 2
          const y = M.arriba + alto - h
          return (
            <g key={d.fecha}>
              {h > 0 && (
                <path
                  d={barra(x, y, anchoBarra, h, 4)}
                  className={activo === null || activo === i ? 'fill-emerald-500' : 'fill-emerald-500/40'}
                />
              )}
              {i === hoy && d.total > 0 && (
                <text x={cx} y={y - 6} textAnchor="middle" className="fill-slate-300 text-[11px] font-mono">
                  {soles(d.total)}
                </text>
              )}
              <text x={cx} y={H - 10} textAnchor="middle" className={`text-[11px] ${i === hoy ? 'fill-slate-200 font-bold' : 'fill-slate-500'}`}>
                {i === hoy ? 'Hoy' : diaSemana(d.fecha)}
              </text>
              {/* Hit target: the whole column, larger than the bar */}
              <rect
                x={M.izq + columna * i}
                y={M.arriba}
                width={columna}
                height={alto}
                fill="transparent"
                tabIndex={0}
                aria-label={`${fechaCorta(d.fecha)}: ${soles(d.total)}, ${d.ventas} ventas`}
                onMouseEnter={() => setActivo(i)}
                onMouseLeave={() => setActivo(null)}
                onFocus={() => setActivo(i)}
                onBlur={() => setActivo(null)}
                className="outline-none"
              />
            </g>
          )
        })}
      </svg>

      {activo !== null && (
        <div
          className="pointer-events-none absolute top-0 -translate-x-1/2 px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs shadow-xl whitespace-nowrap"
          style={{ left: `${((M.izq + columna * activo + columna / 2) / W) * 100}%` }}
        >
          <div className="text-slate-400">
            {diaSemana(dias[activo].fecha)} {fechaCorta(dias[activo].fecha)}
          </div>
          <div className="font-mono font-bold text-slate-100">{soles(dias[activo].total)}</div>
          <div className="text-slate-400">
            {dias[activo].ventas} venta{dias[activo].ventas === 1 ? '' : 's'}
          </div>
        </div>
      )}

      {/* Table view for screen readers */}
      <table className="sr-only">
        <caption>Ventas de los últimos 7 días</caption>
        <thead>
          <tr>
            <th>Fecha</th>
            <th>Ventas</th>
            <th>Total</th>
          </tr>
        </thead>
        <tbody>
          {dias.map((d) => (
            <tr key={d.fecha}>
              <td>{fechaCorta(d.fecha)}</td>
              <td>{d.ventas}</td>
              <td>{soles(d.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function Dashboard({ irA }) {
  const { usuario, puede } = useSesion()
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api.dashboard().then(setDatos).catch((e) => setError(e.message))
  }, [])

  const tc = datos?.tipoCambio
  const semana = datos?.ultimos7Dias ?? []
  const totalSemana = semana.reduce((a, d) => a + d.total, 0)

  return (
    <div className="flex-1 flex flex-col p-4 sm:p-6 space-y-6 overflow-y-auto">
      <div>
        <h2 className="text-xl font-bold text-slate-100 flex items-center space-x-2">
          <LayoutDashboard className="w-6 h-6 text-orange-400" />
          <span>Hola, {usuario.nombre.split(' ')[0]}</span>
        </h2>
        <p className="text-xs text-slate-400 mt-0.5">Resumen del día. Los montos en dólares se muestran convertidos a soles.</p>
      </div>

      <Aviso alCerrar={() => setError('')}>{error}</Aviso>

      {datos && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <Tarjeta titulo="Ventas de hoy" valor={soles(datos.hoy.total)} nota="Toda la tienda" Icono={TrendingUp} />
            <Tarjeta
              titulo="Comprobantes hoy"
              valor={datos.hoy.ventas}
              nota={datos.hoy.ventas ? `Ticket promedio ${soles(datos.hoy.total / datos.hoy.ventas)}` : 'Aún sin ventas'}
              Icono={Receipt}
            />
            <Tarjeta
              titulo="Mis ventas de hoy"
              valor={soles(datos.misVentasHoy.total)}
              nota={`${datos.misVentasHoy.ventas} comprobante${datos.misVentasHoy.ventas === 1 ? '' : 's'}`}
              Icono={User}
            />
            <Tarjeta
              titulo="Tipo de cambio"
              valor={tc ? tc.venta.toFixed(4) : '—'}
              nota={tc ? `Venta · compra ${tc.compra.toFixed(4)} · ${tc.esDeHoy ? 'hoy' : `del ${fechaCorta(tc.fecha)}`}` : 'No registrado'}
              Icono={DollarSign}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <section className="lg:col-span-2 p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-2">
              <div className="flex items-baseline justify-between">
                <h3 className="text-sm font-bold text-slate-200">Ventas de los últimos 7 días (S/)</h3>
                <span className="text-xs text-slate-400 font-mono">Total {soles(totalSemana)}</span>
              </div>
              <GraficoSemana dias={semana} />
            </section>

            <section className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
              <h3 className="text-sm font-bold text-slate-200">Más vendidos (7 días)</h3>
              {datos.topProductos.length === 0 ? (
                <p className="text-xs text-slate-500 italic">Sin ventas en la semana.</p>
              ) : (
                <ol className="space-y-2">
                  {datos.topProductos.map((p, i) => (
                    <li key={p.nombre} className="flex items-center justify-between gap-2 text-xs">
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="w-5 h-5 shrink-0 rounded-full bg-slate-800 text-slate-300 font-bold text-[10px] flex items-center justify-center font-mono">
                          {i + 1}
                        </span>
                        <span className="text-slate-200 truncate">{p.nombre}</span>
                      </span>
                      <span className="font-mono text-slate-400 shrink-0">{p.cantidad} und</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <button
              onClick={() => puede('inventario') && irA('inventario')}
              disabled={!puede('inventario')}
              className="p-3 rounded-xl bg-slate-900 border border-slate-800 flex items-center gap-3 text-left enabled:hover:border-amber-500/50 disabled:cursor-default"
            >
              <AlertTriangle className={`w-5 h-5 ${datos.stockCritico ? 'text-amber-400' : 'text-slate-600'}`} />
              <span>
                <b className="text-slate-100">{datos.stockCritico} productos</b>
                <span className="block text-slate-400">en stock crítico (requieren reposición)</span>
              </span>
            </button>
            <button
              onClick={() => irA('pos')}
              disabled={!puede('pos')}
              className="p-3 rounded-xl bg-slate-900 border border-slate-800 flex items-center gap-3 text-left enabled:hover:border-rose-500/50 disabled:cursor-default"
            >
              <Tag className="w-5 h-5 text-rose-400" />
              <span>
                <b className="text-slate-100">{datos.promocionesVigentes} promociones</b>
                <span className="block text-slate-400">vigentes hoy en el punto de venta</span>
              </span>
            </button>
            {!tc?.esDeHoy && (
              <button
                onClick={() => puede('tipo_cambio') && irA('tipo_cambio')}
                disabled={!puede('tipo_cambio')}
                className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center gap-3 text-left text-amber-200"
              >
                <DollarSign className="w-5 h-5" />
                <span>
                  <b>Falta el tipo de cambio de hoy</b>
                  <span className="block opacity-80">
                    {puede('tipo_cambio') ? 'Regístrelo para vender en dólares.' : 'Pida al administrador que lo registre.'}
                  </span>
                </span>
              </button>
            )}
          </div>
        </>
      )}
    </div>
  )
}
