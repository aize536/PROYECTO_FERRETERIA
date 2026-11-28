import { celda, esNumerico, formatear } from '../reportes/modelo'

const TONOS = ['text-emerald-400', 'text-blue-400', 'text-purple-400', 'text-amber-400', 'text-orange-400', 'text-rose-400']

// On-screen rendering of a report description (reportes/modelo.js): the
// summary block as cards and every other section as a table. It is the same
// description the PDF and the Excel file are drawn from.
export default function VistaReporte({ reporte }) {
  return (
    <div className="space-y-6">
      {reporte.secciones.map((s) => (s.esResumen ? <Tarjetas key={s.titulo} seccion={s} /> : <Tabla key={s.titulo} seccion={s} />))}
    </div>
  )
}

function Tarjetas({ seccion }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
      {seccion.filas.map((f, i) => {
        const { valor, tipo } = celda(f, { campo: 'valor' })
        return (
          <div key={f.indicador} className="p-4 rounded-xl bg-slate-900 border border-slate-800 shadow-lg min-w-0">
            <span className="text-[11px] font-semibold text-slate-400 uppercase">{f.indicador}</span>
            <h3 className={`text-xl sm:text-2xl font-extrabold font-mono mt-1 truncate ${TONOS[i % TONOS.length]}`}>{formatear(valor, tipo)}</h3>
            {f.detalle && <span className="text-[10px] text-slate-500">{f.detalle}</span>}
          </div>
        )
      })}
    </div>
  )
}

// Flexible text columns (PDF width '*': product, customer, reason...) keep a
// readable minimum width; the rest never wrap. Wide tables scroll sideways.
function anchoTexto(columna, numerica) {
  if (numerica) return 'font-mono whitespace-nowrap'
  if (columna.noWrap) return 'font-mono whitespace-nowrap'
  return columna.ancho === '*' ? 'min-w-44' : 'whitespace-nowrap'
}

function Tabla({ seccion }) {
  const { columnas, filas, totales } = seccion
  const alinear = (c) => (c.alinear === 'right' ? 'text-right' : c.alinear === 'center' ? 'text-center' : 'text-left')

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-xl">
      <div className="p-3.5 bg-slate-950 border-b border-slate-800 font-bold text-xs text-orange-400 uppercase tracking-wide">{seccion.titulo}</div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-950 text-slate-400 uppercase font-semibold border-b border-slate-800">
            <tr>
              {columnas.map((c) => (
                <th key={c.campo} className={`p-3 whitespace-nowrap ${alinear(c)}`}>
                  {c.titulo}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800 text-slate-300">
            {filas.length === 0 && (
              <tr>
                <td colSpan={columnas.length} className="p-4 text-center text-slate-500 italic">
                  {seccion.vacio || 'Sin registros.'}
                </td>
              </tr>
            )}
            {filas.map((f, i) => (
              <tr key={i} className="hover:bg-slate-850/50">
                {columnas.map((c) => {
                  const { valor, tipo } = celda(f, c)
                  const num = esNumerico(tipo)
                  return (
                    <td key={c.campo} className={`p-3 ${alinear(c)} ${anchoTexto(c, num)}`}>
                      {formatear(valor, tipo)}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
          {totales && filas.length > 0 && (
            <tfoot className="bg-orange-500/10 border-t-2 border-orange-500/40 font-bold text-slate-100">
              <tr>
                {columnas.map((c) => {
                  const v = totales[c.campo]
                  return (
                    <td key={c.campo} className={`p-3 whitespace-nowrap ${alinear(c)} ${typeof v === 'string' ? '' : 'font-mono'}`}>
                      {typeof v === 'string' ? v : formatear(v, c.tipo)}
                    </td>
                  )
                })}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  )
}
