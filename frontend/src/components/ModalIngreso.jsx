import { useState } from 'react'
import { AlertTriangle, PackagePlus, Plus, Trash2 } from 'lucide-react'
import { api } from '../api/cliente'
import Aviso from './Aviso'
import Modal, { claseInput } from './Modal'
import { dinero } from '../utils/formato'

const lineaVacia = () => ({ productoId: '', cantidad: '', costoUnitario: '', lote: '', precioVentaNuevo: '' })

// Weighted average cost, same formula as fn_ingreso_registrar.
function costoPromedio(p, cantidad, costoLote) {
  if (!p || !(cantidad > 0) || !(costoLote >= 0)) return null
  if (p.stock === 0) return costoLote
  return Math.round(((p.stock * p.costo + cantidad * costoLote) / (p.stock + cantidad)) * 100) / 100
}

/**
 * Merchandise intake: one or more lots (product, quantity, unit cost and,
 * optionally, a new sale price). Shows the resulting average cost and margin.
 */
export default function ModalIngreso({ productos, alCerrar, alGuardar }) {
  const [proveedor, setProveedor] = useState('')
  const [documento, setDocumento] = useState('')
  const [observacion, setObservacion] = useState('')
  const [lineas, setLineas] = useState([lineaVacia()])
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)

  const cambiar = (i, campo, valor) => setLineas((prev) => prev.map((l, j) => (j === i ? { ...l, [campo]: valor } : l)))
  const quitar = (i) => setLineas((prev) => (prev.length === 1 ? prev : prev.filter((_, j) => j !== i)))

  const guardar = async (e) => {
    e.preventDefault()
    setError('')
    setGuardando(true)
    try {
      await api.registrarIngreso({
        proveedor,
        documento,
        observacion,
        lineas: lineas.map((l) => ({
          productoId: Number(l.productoId),
          cantidad: parseInt(l.cantidad, 10),
          costoUnitario: parseFloat(l.costoUnitario),
          lote: l.lote,
          precioVentaNuevo: l.precioVentaNuevo === '' ? null : parseFloat(l.precioVentaNuevo),
        })),
      })
      alGuardar()
    } catch (err) {
      setError(err.message)
      setGuardando(false)
    }
  }

  return (
    <Modal titulo="Ingreso de mercadería (nuevo lote)" alCerrar={guardando ? () => {} : alCerrar} ancho="max-w-5xl">
      <form onSubmit={guardar} className="p-4 space-y-4 text-xs max-h-[80vh] overflow-y-auto">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label htmlFor="proveedor" className="block text-slate-400 mb-1">
              Proveedor
            </label>
            <input id="proveedor" required maxLength={150} value={proveedor} onChange={(e) => setProveedor(e.target.value)} className={claseInput} placeholder="Ej. Distribuidora Andina S.A.C." />
          </div>
          <div>
            <label htmlFor="documento" className="block text-slate-400 mb-1">
              Documento del proveedor (opcional)
            </label>
            <input id="documento" maxLength={40} value={documento} onChange={(e) => setDocumento(e.target.value)} className={claseInput} placeholder="Factura F001-889 / Guía" />
          </div>
          <div>
            <label htmlFor="observacion" className="block text-slate-400 mb-1">
              Observación (opcional)
            </label>
            <input id="observacion" maxLength={250} value={observacion} onChange={(e) => setObservacion(e.target.value)} className={claseInput} />
          </div>
        </div>

        <p className="text-[11px] text-slate-400">
          El costo del producto se recalcula como <b>costo promedio ponderado</b> entre lo que hay en stock y el lote que entra. Si el lote
          llegó más caro y quiere vender a un precio nuevo, indíquelo en «Nuevo precio»; si lo deja vacío, el precio de venta no cambia.
        </p>

        <div className="space-y-2">
          {lineas.map((l, i) => {
            const p = productos.find((x) => x.id === Number(l.productoId))
            const cant = parseInt(l.cantidad, 10)
            const cu = parseFloat(l.costoUnitario)
            const nuevoCosto = costoPromedio(p, cant, cu)
            const precio = l.precioVentaNuevo !== '' ? parseFloat(l.precioVentaNuevo) : p?.precio
            const margen = nuevoCosto !== null && precio > 0 ? ((precio - nuevoCosto) / precio) * 100 : null
            const m = p?.moneda ?? 'PEN'
            return (
              <fieldset key={i} className="p-3 rounded-lg bg-slate-950 border border-slate-800 space-y-2">
                <legend className="sr-only">Lote {i + 1}</legend>
                <div className="grid grid-cols-2 md:grid-cols-[2fr_1fr_1fr_1fr_1fr_auto] gap-2 items-end">
                  <div className="col-span-2 md:col-span-1">
                    <label htmlFor={`prod-${i}`} className="block text-slate-400 mb-1">
                      Producto
                    </label>
                    <select id={`prod-${i}`} required value={l.productoId} onChange={(e) => cambiar(i, 'productoId', e.target.value)} className={claseInput}>
                      <option value="">Seleccione…</option>
                      {productos.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.icono} {x.nombre}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor={`cant-${i}`} className="block text-slate-400 mb-1">
                      Cantidad
                    </label>
                    <input id={`cant-${i}`} type="number" min="1" step="1" required value={l.cantidad} onChange={(e) => cambiar(i, 'cantidad', e.target.value)} className={`${claseInput} font-mono`} />
                  </div>
                  <div>
                    <label htmlFor={`costo-${i}`} className="block text-slate-400 mb-1">
                      Costo unit. ({m === 'USD' ? 'US$' : 'S/'})
                    </label>
                    <input id={`costo-${i}`} type="number" min="0" step="0.01" required value={l.costoUnitario} onChange={(e) => cambiar(i, 'costoUnitario', e.target.value)} className={`${claseInput} font-mono`} />
                  </div>
                  <div>
                    <label htmlFor={`lote-${i}`} className="block text-slate-400 mb-1">
                      Lote (opcional)
                    </label>
                    <input id={`lote-${i}`} maxLength={40} value={l.lote} onChange={(e) => cambiar(i, 'lote', e.target.value)} className={claseInput} />
                  </div>
                  <div>
                    <label htmlFor={`precio-${i}`} className="block text-slate-400 mb-1">
                      Nuevo precio (opcional)
                    </label>
                    <input
                      id={`precio-${i}`}
                      type="number"
                      min="0.01"
                      step="0.01"
                      placeholder={p ? p.precio.toFixed(2) : ''}
                      value={l.precioVentaNuevo}
                      onChange={(e) => cambiar(i, 'precioVentaNuevo', e.target.value)}
                      className={`${claseInput} font-mono`}
                    />
                  </div>
                  <button type="button" onClick={() => quitar(i)} disabled={lineas.length === 1} className="p-2 rounded text-rose-400 hover:bg-rose-500/10 disabled:opacity-30" aria-label={`Quitar lote ${i + 1}`}>
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                {p && (
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-400 font-mono">
                    <span>
                      Stock: {p.stock} → <b className="text-slate-200">{p.stock + (cant > 0 ? cant : 0)}</b>
                    </span>
                    <span>
                      Costo: {dinero(p.costo, m)} → <b className="text-slate-200">{nuevoCosto !== null ? dinero(nuevoCosto, m) : '—'}</b>
                    </span>
                    <span>
                      Precio: {dinero(p.precio, m)}
                      {l.precioVentaNuevo !== '' && (
                        <>
                          {' '}
                          → <b className="text-slate-200">{dinero(precio, m)}</b>
                        </>
                      )}
                    </span>
                    {margen !== null && (
                      <span className={margen < 0 ? 'text-rose-400 font-bold' : margen < 15 ? 'text-amber-300' : 'text-emerald-400'}>
                        Margen: {margen.toFixed(1)} %
                      </span>
                    )}
                    {margen !== null && margen < 0 && (
                      <span className="text-rose-400 flex items-center gap-1 font-sans">
                        <AlertTriangle className="w-3 h-3" /> El precio de venta queda por debajo del costo
                      </span>
                    )}
                  </div>
                )}
              </fieldset>
            )
          })}
          <button type="button" onClick={() => setLineas((prev) => [...prev, lineaVacia()])} className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold inline-flex items-center gap-1.5">
            <Plus className="w-4 h-4" /> Agregar otro producto
          </button>
        </div>

        <Aviso>{error}</Aviso>

        <div className="pt-3 border-t border-slate-800 flex justify-end gap-2">
          <button type="button" onClick={alCerrar} disabled={guardando} className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold">
            Cancelar
          </button>
          <button type="submit" disabled={guardando} className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-semibold inline-flex items-center gap-1.5">
            <PackagePlus className="w-4 h-4" /> {guardando ? 'Registrando…' : 'Registrar ingreso'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
