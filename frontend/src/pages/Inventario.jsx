import { useEffect, useState } from 'react'
import { AlertTriangle, Check, Edit3, History, Package, PackagePlus, Plus } from 'lucide-react'
import { api } from '../api/cliente'
import Aviso from '../components/Aviso'
import ExportarTabla from '../components/ExportarTabla'
import Modal, { claseInput } from '../components/Modal'
import ModalIngreso from '../components/ModalIngreso'
import ModalKardex from '../components/ModalKardex'
import { col, reporte, sumar } from '../reportes/modelo'
import { dinero, fechaHora, hoyLima, inicioDeMes } from '../utils/formato'

const ICONOS = ['📦', '🔧', '🔨', '🛠️', '🪛', '🪚', '🧱', '🎨', '🖌️', '🚰', '⚡', '🔌', '💡', '📍', '🔩', '🧰']

const formularioVacio = (catalogos) => ({
  nombre: '',
  categoriaId: catalogos.categorias[0]?.id ?? '',
  unidadId: catalogos.unidades[0]?.id ?? '',
  moneda: 'PEN',
  precio: '',
  costo: '',
  stock: '',
  stockMinimo: 5,
  icono: '📦',
  activo: true,
})

export default function Inventario({ productos, catalogos, alCambiar }) {
  const [editando, setEditando] = useState(null) // null | 'nuevo' | product
  const [form, setForm] = useState(() => formularioVacio(catalogos))
  const [error, setError] = useState('')
  const [errorTabla, setErrorTabla] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [pestana, setPestana] = useState('productos')
  const [ingresando, setIngresando] = useState(false)
  const [kardexDe, setKardexDe] = useState(null)
  const [ok, setOk] = useState('')

  const abrirNuevo = () => {
    setForm(formularioVacio(catalogos))
    setError('')
    setEditando('nuevo')
  }

  const abrirEdicion = (p) => {
    setForm({
      nombre: p.nombre,
      categoriaId: p.categoriaId,
      unidadId: p.unidadId,
      moneda: p.moneda,
      precio: p.precio,
      costo: p.costo,
      stock: p.stock,
      stockMinimo: p.stockMinimo,
      icono: p.icono,
      activo: p.activo,
    })
    setError('')
    setEditando(p)
  }

  const guardar = async (e) => {
    e.preventDefault()
    setError('')
    const precio = parseFloat(form.precio)
    const datos = {
      nombre: form.nombre,
      categoriaId: Number(form.categoriaId),
      unidadId: Number(form.unidadId),
      moneda: form.moneda,
      precio,
      // If no cost is given, estimate it at 65% of the price (as the prototype did).
      costo: form.costo === '' ? Math.round(precio * 65) / 100 : parseFloat(form.costo),
      stock: parseInt(form.stock, 10),
      stockMinimo: parseInt(form.stockMinimo, 10) || 0,
      icono: form.icono,
      activo: editando === 'nuevo' ? true : form.activo,
    }
    setGuardando(true)
    try {
      if (editando === 'nuevo') await api.crearProducto(datos)
      else await api.actualizarProducto(editando.id, datos)
      setEditando(null)
      alCambiar()
    } catch (err) {
      setError(err.message)
    } finally {
      setGuardando(false)
    }
  }

  const alternarEstado = async (p) => {
    setErrorTabla('')
    try {
      await api.cambiarEstadoProducto(p.id)
      alCambiar()
    } catch (err) {
      setErrorTabla(err.message)
    }
  }

  const campo = (k) => ({ value: form[k], onChange: (e) => setForm({ ...form, [k]: e.target.value }) })

  return (
    <div className="flex-1 flex flex-col p-4 sm:p-6 space-y-4 overflow-y-auto">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-100 flex items-center space-x-2">
            <Package className="w-6 h-6 text-orange-400" />
            <span>Control de Inventario y Medidas</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Productos, costos y stock. Cada entrada o salida queda en el kardex; los lotes nuevos se registran como ingreso de mercadería.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setIngresando(true)}
            className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs rounded-xl shadow-lg shadow-emerald-600/20 flex items-center gap-2"
          >
            <PackagePlus className="w-4 h-4" />
            <span>INGRESO DE MERCADERÍA</span>
          </button>
          <button
            onClick={abrirNuevo}
            className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs rounded-xl shadow-lg shadow-blue-600/20 flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>NUEVO PRODUCTO</span>
          </button>
        </div>
      </div>

      <div className="flex gap-2 border-b border-slate-800 text-xs overflow-x-auto scrollbar-none">
        {[
          ['productos', 'Productos'],
          ['ingresos', 'Ingresos de mercadería'],
        ].map(([id, texto]) => (
          <button
            key={id}
            onClick={() => setPestana(id)}
            className={`px-4 py-2.5 font-bold border-b-2 whitespace-nowrap ${pestana === id ? 'border-orange-500 text-orange-400 bg-orange-500/10' : 'border-transparent text-slate-400 hover:text-slate-200'}`}
          >
            {texto}
          </button>
        ))}
      </div>

      <Aviso alCerrar={() => setErrorTabla('')}>{errorTabla}</Aviso>
      <Aviso tipo="ok" alCerrar={() => setOk('')}>
        {ok}
      </Aviso>

      {pestana === 'ingresos' && <ListaIngresos version={ok} />}

      {pestana === 'productos' && (
      <>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-slate-400">{productos.length} productos registrados</span>
        <ExportarTabla crear={(usuario) => reporteProductos(productos, usuario)} deshabilitado={productos.length === 0} />
      </div>
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-x-auto shadow-xl">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-950 text-slate-400 uppercase font-semibold border-b border-slate-800">
            <tr>
              <th className="p-3.5">ID</th>
              <th className="p-3.5">Producto</th>
              <th className="p-3.5">Categoría</th>
              <th className="p-3.5">Unidad</th>
              <th className="p-3.5">Precio Venta</th>
              <th className="p-3.5">Costo Unit.</th>
              <th className="p-3.5">Stock</th>
              <th className="p-3.5">Estado</th>
              <th className="p-3.5 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800 text-slate-300">
            {productos.map((p) => {
              const agotado = p.stock === 0
              const critico = !agotado && p.stock <= p.stockMinimo
              return (
                <tr key={p.id} className={`hover:bg-slate-850/50 transition-colors ${p.activo ? '' : 'opacity-60'}`}>
                  <td className="p-3.5 font-mono text-slate-500">#{p.id}</td>
                  <td className="p-3.5 font-semibold text-slate-100">
                    <span className="flex items-center space-x-2">
                      <span className="text-lg">{p.icono}</span>
                      <span>{p.nombre}</span>
                    </span>
                  </td>
                  <td className="p-3.5">
                    <span className="px-2 py-1 rounded bg-slate-800 text-slate-300 font-medium">{p.categoria}</span>
                  </td>
                  <td className="p-3.5">
                    <span className="px-2 py-1 rounded bg-blue-500/10 text-blue-400 border border-blue-500/20 font-medium">
                      {p.unidad}
                    </span>
                  </td>
                  <td className="p-3.5 font-mono font-bold text-emerald-400">{dinero(p.precio, p.moneda)}</td>
                  <td className="p-3.5 font-mono text-slate-400">{dinero(p.costo, p.moneda)}</td>
                  <td className="p-3.5 font-mono font-bold">
                    {p.stock} {p.abreviatura}
                  </td>
                  <td className="p-3.5">
                    {!p.activo ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-700/40 text-slate-400 border border-slate-700">
                        Inactivo
                      </span>
                    ) : agotado ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/20">
                        <AlertTriangle className="w-3 h-3 mr-1" /> Agotado
                      </span>
                    ) : critico ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/20">
                        <AlertTriangle className="w-3 h-3 mr-1" /> Stock Crítico
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                        <Check className="w-3 h-3 mr-1" /> Disponible
                      </span>
                    )}
                  </td>
                    <td className="p-3.5 text-right space-x-2 whitespace-nowrap">
                      <button
                        onClick={() => setKardexDe(p)}
                        className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-amber-400"
                        title="Kardex e historial de precios"
                        aria-label={`Kardex de ${p.nombre}`}
                      >
                        <History className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => abrirEdicion(p)}
                        className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-blue-400"
                        title="Editar producto"
                        aria-label={`Editar ${p.nombre}`}
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => alternarEstado(p)}
                        className={`px-2 py-1 rounded text-[11px] font-semibold transition-colors ${
                          p.activo
                            ? 'bg-slate-800 text-slate-400 hover:bg-rose-500/20 hover:text-rose-400'
                            : 'bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30'
                        }`}
                      >
                        {p.activo ? 'Desactivar' : 'Activar'}
                      </button>
                    </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      </>
      )}

      {ingresando && (
        <ModalIngreso
          productos={productos}
          alCerrar={() => setIngresando(false)}
          alGuardar={() => {
            setIngresando(false)
            setOk('Ingreso registrado: el stock, el costo promedio y el kardex se actualizaron.')
            alCambiar()
          }}
        />
      )}
      {kardexDe && <ModalKardex producto={kardexDe} alCerrar={() => setKardexDe(null)} />}

      {editando && (
        <Modal
          titulo={editando === 'nuevo' ? 'Añadir Nuevo Producto' : 'Editar Producto'}
          alCerrar={() => setEditando(null)}
        >
          <form onSubmit={guardar} className="p-4 space-y-3 text-xs">
            <div className="grid grid-cols-[auto_1fr] gap-3">
              <div>
                <label htmlFor="icono" className="block text-slate-400 mb-1">
                  Ícono
                </label>
                <select id="icono" {...campo('icono')} className={`${claseInput} text-base`}>
                  {ICONOS.map((i) => (
                    <option key={i} value={i}>
                      {i}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="nombre" className="block text-slate-400 mb-1">
                  Nombre del Producto
                </label>
                <input id="nombre" type="text" required maxLength={150} placeholder="Ej. Taladro Percutor 750W..." {...campo('nombre')} className={claseInput} />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="categoria" className="block text-slate-400 mb-1">
                  Categoría
                </label>
                <select id="categoria" {...campo('categoriaId')} className={claseInput}>
                  {catalogos.categorias.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="unidad" className="block text-slate-400 mb-1">
                  Unidad de Medida
                </label>
                <select id="unidad" {...campo('unidadId')} className={claseInput}>
                  {catalogos.unidades.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.nombre}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <span className="block text-slate-400 mb-1">Moneda del precio y costo</span>
              <div className="flex rounded-lg bg-slate-950 p-1 border border-slate-800 w-fit" role="group">
                {catalogos.monedas.map((m) => (
                  <button
                    type="button"
                    key={m.codigo}
                    onClick={() => setForm({ ...form, moneda: m.codigo })}
                    aria-pressed={form.moneda === m.codigo}
                    className={`px-3 py-1.5 rounded-md font-bold ${form.moneda === m.codigo ? 'bg-emerald-600 text-white' : 'text-slate-400'}`}
                  >
                    {m.simbolo} {m.nombre}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="precio" className="block text-slate-400 mb-1">
                  Precio Venta con IGV ({form.moneda === 'USD' ? 'US$' : 'S/'})
                </label>
                <input id="precio" type="number" step="0.01" min="0.01" required placeholder="0.00" {...campo('precio')} className={`${claseInput} font-mono`} />
              </div>
              <div>
                <label htmlFor="costo" className="block text-slate-400 mb-1">
                  Costo Unit. ({form.moneda === 'USD' ? 'US$' : 'S/'})
                </label>
                <input id="costo" type="number" step="0.01" min="0" placeholder="65% del precio" {...campo('costo')} className={`${claseInput} font-mono`} />
              </div>
              <div>
                <label htmlFor="stock" className="block text-slate-400 mb-1">
                  {editando === 'nuevo' ? 'Stock Inicial' : 'Stock'}
                </label>
                <input id="stock" type="number" min="0" step="1" required placeholder="0" {...campo('stock')} className={`${claseInput} font-mono`} />
              </div>
              <div>
                <label htmlFor="stockMinimo" className="block text-slate-400 mb-1">
                  Stock Mínimo (alerta)
                </label>
                <input id="stockMinimo" type="number" min="0" step="1" placeholder="5" {...campo('stockMinimo')} className={`${claseInput} font-mono`} />
              </div>
            </div>

            <Aviso>{error}</Aviso>

            <div className="pt-3 border-t border-slate-800 flex items-center justify-end space-x-2">
              <button type="button" onClick={() => setEditando(null)} className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold">
                Cancelar
              </button>
              <button
                type="submit"
                disabled={guardando}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-semibold shadow-lg shadow-blue-600/20"
              >
                {guardando ? 'Guardando…' : 'Guardar Producto'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}

// Intakes registered in the selected period.
function ListaIngresos({ version }) {
  const [desde, setDesde] = useState(inicioDeMes)
  const [hasta, setHasta] = useState(hoyLima)
  const [lista, setLista] = useState([])
  const [error, setError] = useState('')

  useEffect(() => {
    api.ingresos(desde, hasta).then(setLista).catch((e) => setError(e.message))
  }, [desde, hasta, version])

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <input type="date" aria-label="Desde" value={desde} max={hasta} onChange={(e) => setDesde(e.target.value)} className="bg-slate-900 border border-slate-800 rounded px-2 py-1 text-slate-200 scheme-dark" />
        <span className="text-slate-500">a</span>
        <input type="date" aria-label="Hasta" value={hasta} min={desde} onChange={(e) => setHasta(e.target.value)} className="bg-slate-900 border border-slate-800 rounded px-2 py-1 text-slate-200 scheme-dark" />
        <ExportarTabla className="ml-auto" crear={(usuario) => reporteIngresos(lista, desde, hasta, usuario)} deshabilitado={lista.length === 0} />
      </div>
      <Aviso alCerrar={() => setError('')}>{error}</Aviso>
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-x-auto">
        <table className="w-full text-left">
          <thead className="bg-slate-950 text-slate-400 uppercase font-semibold border-b border-slate-800">
            <tr>
              <th className="p-3">N°</th>
              <th className="p-3">Fecha</th>
              <th className="p-3">Proveedor</th>
              <th className="p-3">Documento</th>
              <th className="p-3">Productos</th>
              <th className="p-3 text-right">Unidades</th>
              <th className="p-3">Registró</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800 text-slate-300">
            {lista.length === 0 && (
              <tr>
                <td colSpan={7} className="p-4 text-center text-slate-500 italic">
                  No hay ingresos en el periodo.
                </td>
              </tr>
            )}
            {lista.map((i) => (
              <tr key={i.id} title={i.observacion}>
                <td className="p-3 font-mono">#{i.id}</td>
                <td className="p-3 font-mono whitespace-nowrap">{fechaHora(i.fecha)}</td>
                <td className="p-3 font-semibold text-slate-100">{i.proveedor}</td>
                <td className="p-3">{i.documento || '—'}</td>
                <td className="p-3">{i.productos}</td>
                <td className="p-3 text-right font-mono">{i.unidades}</td>
                <td className="p-3">{i.usuario}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

const estadoProducto = (p) => (!p.activo ? 'Inactivo' : p.stock === 0 ? 'Agotado' : p.stock <= p.stockMinimo ? 'Stock crítico' : 'Disponible')

function reporteProductos(productos, usuario) {
  return reporte({
    titulo: 'Catálogo de Productos',
    archivo: 'Productos',
    usuario,
    orientacion: 'landscape',
    secciones: [
      {
        titulo: 'Productos',
        columnas: [
          col.num('ID', 'id', 'entero', 26, 7),
          col.texto('Producto', 'nombre', '*', 34),
          col.texto('Categoría', 'categoria', 80, 18),
          col.texto('Unidad', 'unidad', 70, 16),
          col.num('Precio venta', 'precio', 'dinero', 66, 14),
          col.num('Costo unit.', 'costo', 'dinero', 66, 14),
          col.num('Stock', 'stock', 'cantidad', 44, 10),
          col.num('Stock mín.', 'stockMinimo', 'cantidad', 48, 11),
          col.texto('Estado', 'estado', 66, 14),
        ],
        filas: productos.map((p) => ({
          ...p,
          precio: { monto: p.precio, moneda: p.moneda },
          costo: { monto: p.costo, moneda: p.moneda },
          estado: estadoProducto(p),
        })),
        vacio: 'No hay productos registrados.',
      },
    ],
  })
}

function reporteIngresos(lista, desde, hasta, usuario) {
  return reporte({
    titulo: 'Ingresos de Mercadería',
    archivo: 'Ingresos_Mercaderia',
    desde,
    hasta,
    usuario,
    orientacion: 'landscape',
    secciones: [
      {
        titulo: 'Ingresos registrados',
        columnas: [
          col.num('N°', 'id', 'entero', 30, 8),
          col.texto('Fecha', 'fecha', 80, 18, { noWrap: true }),
          col.texto('Proveedor', 'proveedor', '*', 30),
          col.texto('Documento', 'documento', 80, 16),
          col.texto('Productos', 'productos', '*', 40),
          col.num('Unidades', 'unidades', 'cantidad', 50, 11),
          col.texto('Registró', 'usuario', 90, 20),
          col.texto('Observación', 'observacion', '*', 30),
        ],
        filas: lista.map((i) => ({ ...i, fecha: fechaHora(i.fecha), documento: i.documento || '—' })),
        vacio: 'No hay ingresos en el periodo.',
        totales: { id: 'TOTAL', unidades: sumar(lista, 'unidades') },
      },
    ],
  })
}
