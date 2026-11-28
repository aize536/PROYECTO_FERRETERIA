import { useCallback, useEffect, useState } from 'react'
import { Edit3, Plus, Tag } from 'lucide-react'
import { api } from '../api/cliente'
import Aviso from '../components/Aviso'
import ExportarTabla from '../components/ExportarTabla'
import Modal, { claseInput } from '../components/Modal'
import { col, reporte } from '../reportes/modelo'
import { etiquetaPromo, fechaCorta, hoyLima } from '../utils/formato'

const TIPOS = [
  { id: 'PORCENTAJE', nombre: 'Porcentaje de descuento', ayuda: 'Ej. 10 % menos en toda la categoría Pinturas.' },
  { id: 'MONTO', nombre: 'Monto fijo por unidad', ayuda: 'Ej. S/ 5 menos por cada martillo (solo para un producto).' },
  { id: 'LLEVA_PAGA', nombre: 'Lleva N, paga M', ayuda: 'Ej. 2x1 (lleva 2 paga 1) o 3x2 (lleva 3 paga 2).' },
]

const VACIO = {
  nombre: '',
  tipo: 'PORCENTAJE',
  alcance: 'producto',
  productoId: '',
  categoriaId: '',
  porcentaje: '',
  monto: '',
  lleva: 2,
  paga: 1,
  fechaInicio: hoyLima(),
  fechaFin: '',
  activo: true,
}

export default function Promociones({ productos, catalogos }) {
  const [lista, setLista] = useState([])
  const [editando, setEditando] = useState(null)
  const [form, setForm] = useState(VACIO)
  const [error, setError] = useState('')
  const [errorLista, setErrorLista] = useState('')
  const [guardando, setGuardando] = useState(false)

  const recargar = useCallback(() => api.promociones().then(setLista).catch((e) => setErrorLista(e.message)), [])
  useEffect(() => {
    recargar()
  }, [recargar])

  const abrir = (p) => {
    setError('')
    setForm(
      p === 'nuevo'
        ? { ...VACIO, fechaInicio: hoyLima() }
        : {
            nombre: p.nombre,
            tipo: p.tipo,
            alcance: p.productoId ? 'producto' : 'categoria',
            productoId: p.productoId ?? '',
            categoriaId: p.categoriaId ?? '',
            porcentaje: p.porcentaje ?? '',
            monto: p.monto ?? '',
            lleva: p.lleva ?? 2,
            paga: p.paga ?? 1,
            fechaInicio: p.fechaInicio,
            fechaFin: p.fechaFin ?? '',
            activo: p.activo,
          },
    )
    setEditando(p)
  }

  const guardar = async (e) => {
    e.preventDefault()
    setError('')
    const porProducto = form.alcance === 'producto' || form.tipo === 'MONTO'
    const datos = {
      nombre: form.nombre,
      tipo: form.tipo,
      productoId: porProducto ? Number(form.productoId) || null : null,
      categoriaId: porProducto ? null : Number(form.categoriaId) || null,
      porcentaje: form.tipo === 'PORCENTAJE' ? parseFloat(form.porcentaje) : null,
      monto: form.tipo === 'MONTO' ? parseFloat(form.monto) : null,
      lleva: form.tipo === 'LLEVA_PAGA' ? parseInt(form.lleva, 10) : null,
      paga: form.tipo === 'LLEVA_PAGA' ? parseInt(form.paga, 10) : null,
      fechaInicio: form.fechaInicio,
      fechaFin: form.fechaFin || null,
      activo: form.activo,
    }
    setGuardando(true)
    try {
      if (editando === 'nuevo') await api.crearPromocion(datos)
      else await api.actualizarPromocion(editando.id, datos)
      setEditando(null)
      recargar()
    } catch (err) {
      setError(err.message)
    } finally {
      setGuardando(false)
    }
  }

  const campo = (k) => ({ value: form[k], onChange: (e) => setForm({ ...form, [k]: e.target.value }) })
  const productoElegido = productos.find((p) => p.id === Number(form.productoId))
  const porProducto = form.alcance === 'producto' || form.tipo === 'MONTO'

  return (
    <div className="flex-1 flex flex-col p-4 sm:p-6 space-y-4 overflow-y-auto">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-100 flex items-center space-x-2">
            <Tag className="w-6 h-6 text-rose-400" />
            <span>Promociones, Ofertas y Descuentos</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Se aplican solas en el punto de venta. Si a un producto le corresponden varias, se usa la que más ahorra (no se acumulan).
          </p>
        </div>
        <button
          onClick={() => abrir('nuevo')}
          className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs rounded-xl shadow-lg shadow-blue-600/20 flex items-center space-x-2"
        >
          <Plus className="w-4 h-4" />
          <span>NUEVA PROMOCIÓN</span>
        </button>
      </div>

      <Aviso alCerrar={() => setErrorLista('')}>{errorLista}</Aviso>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-slate-400">
          {lista.length} promocion{lista.length === 1 ? '' : 'es'} · {lista.filter((p) => p.vigente).length} vigente{lista.filter((p) => p.vigente).length === 1 ? '' : 's'}
        </span>
        <ExportarTabla crear={(usuario) => reportePromociones(lista, usuario)} deshabilitado={lista.length === 0} />
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-x-auto shadow-xl">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-950 text-slate-400 uppercase font-semibold border-b border-slate-800">
            <tr>
              <th className="p-3.5">Promoción</th>
              <th className="p-3.5">Oferta</th>
              <th className="p-3.5">Aplica a</th>
              <th className="p-3.5">Vigencia</th>
              <th className="p-3.5">Estado</th>
              <th className="p-3.5 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800 text-slate-300">
            {lista.length === 0 && (
              <tr>
                <td colSpan={6} className="p-4 text-center text-slate-500 italic">
                  Aún no hay promociones.
                </td>
              </tr>
            )}
            {lista.map((p) => (
              <tr key={p.id} className="hover:bg-slate-850/50">
                <td className="p-3.5 font-semibold text-slate-100">{p.nombre}</td>
                <td className="p-3.5">
                  <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 font-bold font-mono">{etiquetaPromo(p)}</span>
                </td>
                <td className="p-3.5">
                  {p.productoId ? (
                    <span>{p.producto}</span>
                  ) : (
                    <span>
                      Categoría <b>{p.categoria}</b>
                    </span>
                  )}
                </td>
                <td className="p-3.5 font-mono text-slate-400 whitespace-nowrap">
                  {fechaCorta(p.fechaInicio)} → {p.fechaFin ? fechaCorta(p.fechaFin) : 'sin fin'}
                </td>
                <td className="p-3.5">
                  {p.vigente ? (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                      Vigente
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-700/40 text-slate-400 border border-slate-700">
                      {p.activo ? 'Fuera de fecha' : 'Desactivada'}
                    </span>
                  )}
                </td>
                <td className="p-3.5 text-right">
                  <button
                    onClick={() => abrir(p)}
                    className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-blue-400"
                    aria-label={`Editar ${p.nombre}`}
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editando && (
        <Modal titulo={editando === 'nuevo' ? 'Nueva promoción' : 'Editar promoción'} alCerrar={() => setEditando(null)}>
          <form onSubmit={guardar} className="p-4 space-y-3 text-xs">
            <div>
              <label htmlFor="nombrePromo" className="block text-slate-400 mb-1">
                Nombre (se muestra en el ticket)
              </label>
              <input id="nombrePromo" required maxLength={100} placeholder="Ej. 2x1 en cinta aislante" {...campo('nombre')} className={claseInput} />
            </div>

            <div>
              <label htmlFor="tipoPromo" className="block text-slate-400 mb-1">
                Tipo de oferta
              </label>
              <select id="tipoPromo" {...campo('tipo')} className={claseInput}>
                {TIPOS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nombre}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-slate-500 mt-1">{TIPOS.find((t) => t.id === form.tipo)?.ayuda}</p>
            </div>

            {form.tipo === 'PORCENTAJE' && (
              <div>
                <label htmlFor="porcentaje" className="block text-slate-400 mb-1">
                  Porcentaje (%)
                </label>
                <input id="porcentaje" type="number" min="0.01" max="99.99" step="0.01" required {...campo('porcentaje')} className={`${claseInput} font-mono`} />
              </div>
            )}
            {form.tipo === 'LLEVA_PAGA' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="lleva" className="block text-slate-400 mb-1">
                    Lleva (unidades)
                  </label>
                  <input id="lleva" type="number" min="2" max="100" required {...campo('lleva')} className={`${claseInput} font-mono`} />
                </div>
                <div>
                  <label htmlFor="paga" className="block text-slate-400 mb-1">
                    Paga (unidades)
                  </label>
                  <input id="paga" type="number" min="1" required {...campo('paga')} className={`${claseInput} font-mono`} />
                </div>
              </div>
            )}

            {form.tipo !== 'MONTO' && (
              <div className="flex gap-4">
                {[
                  ['producto', 'Un producto'],
                  ['categoria', 'Toda una categoría'],
                ].map(([v, t]) => (
                  <label key={v} className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
                    <input type="radio" name="alcance" value={v} checked={form.alcance === v} onChange={campo('alcance').onChange} className="accent-blue-500" />
                    {t}
                  </label>
                ))}
              </div>
            )}

            {porProducto ? (
              <div>
                <label htmlFor="productoPromo" className="block text-slate-400 mb-1">
                  Producto
                </label>
                <select id="productoPromo" required {...campo('productoId')} className={claseInput}>
                  <option value="">Seleccione…</option>
                  {productos.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre} ({p.moneda})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label htmlFor="categoriaPromo" className="block text-slate-400 mb-1">
                  Categoría
                </label>
                <select id="categoriaPromo" required {...campo('categoriaId')} className={claseInput}>
                  <option value="">Seleccione…</option>
                  {catalogos.categorias.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {form.tipo === 'MONTO' && (
              <div>
                <label htmlFor="montoPromo" className="block text-slate-400 mb-1">
                  Descuento por unidad ({productoElegido?.moneda === 'USD' ? 'US$' : 'S/'}, moneda del producto)
                </label>
                <input id="montoPromo" type="number" min="0.01" step="0.01" required {...campo('monto')} className={`${claseInput} font-mono`} />
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="inicio" className="block text-slate-400 mb-1">
                  Desde
                </label>
                <input id="inicio" type="date" required {...campo('fechaInicio')} className={`${claseInput} scheme-dark`} />
              </div>
              <div>
                <label htmlFor="fin" className="block text-slate-400 mb-1">
                  Hasta (vacío = sin fin)
                </label>
                <input id="fin" type="date" min={form.fechaInicio} {...campo('fechaFin')} className={`${claseInput} scheme-dark`} />
              </div>
            </div>

            <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
              <input type="checkbox" checked={form.activo} onChange={(e) => setForm({ ...form, activo: e.target.checked })} className="accent-blue-500" />
              Activa
            </label>

            <Aviso>{error}</Aviso>

            <div className="pt-3 border-t border-slate-800 flex justify-end gap-2">
              <button type="button" onClick={() => setEditando(null)} className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold">
                Cancelar
              </button>
              <button type="submit" disabled={guardando} className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-semibold">
                {guardando ? 'Guardando…' : 'Guardar'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}

function reportePromociones(lista, usuario) {
  return reporte({
    titulo: 'Promociones y Descuentos',
    archivo: 'Promociones',
    usuario,
    secciones: [
      {
        titulo: 'Promociones registradas',
        columnas: [
          col.texto('Promoción', 'nombre', '*', 34),
          col.texto('Oferta', 'oferta', 56, 12),
          col.texto('Aplica a', 'aplica', '*', 30),
          col.texto('Inicio', 'inicio', 56, 12),
          col.texto('Fin', 'fin', 56, 12),
          col.texto('Estado', 'estado', 66, 14),
        ],
        filas: lista.map((p) => ({
          nombre: p.nombre,
          oferta: etiquetaPromo(p),
          aplica: p.productoId ? p.producto : `Categoría ${p.categoria}`,
          inicio: fechaCorta(p.fechaInicio),
          fin: p.fechaFin ? fechaCorta(p.fechaFin) : 'Sin fin',
          estado: p.vigente ? 'Vigente' : p.activo ? 'Fuera de fecha' : 'Desactivada',
        })),
        vacio: 'Aún no hay promociones.',
      },
    ],
  })
}
