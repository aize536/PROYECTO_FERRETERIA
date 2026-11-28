import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Building2,
  CheckCircle,
  FileText,
  Minus,
  Plus,
  Search,
  ShoppingCart,
  Tag,
  Trash2,
  User,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react'
import { api } from '../api/cliente'
import Aviso from '../components/Aviso'
import Comprobante from '../components/Comprobante'
import ModalCobro from '../components/ModalCobro'
import { convertir, dinero, etiquetaPromo, fechaCorta } from '../utils/formato'

const LIMITE_BOLETA_ANONIMA = 700 // soles

export default function PuntoVenta({ productos, clientes, catalogos, alVender, irAClientes }) {
  const [carrito, setCarrito] = useState([]) // [{ producto, cantidad }]
  const [busqueda, setBusqueda] = useState('')
  const [categoria, setCategoria] = useState('Todas')
  const [moneda, setMoneda] = useState('PEN')
  const [tipoCambio, setTipoCambio] = useState(null)
  const [promociones, setPromociones] = useState([])

  const [tipoComprobante, setTipoComprobante] = useState('Boleta')
  const [cliente, setCliente] = useState(null)
  const [busquedaCliente, setBusquedaCliente] = useState('')
  const [mostrarSugerencias, setMostrarSugerencias] = useState(false)

  const [cotizacion, setCotizacion] = useState(null)
  const [cotizando, setCotizando] = useState(false)
  const [errorCotizacion, setErrorCotizacion] = useState('')
  const [error, setError] = useState('')
  const [cobrando, setCobrando] = useState(false)
  const [errorCobro, setErrorCobro] = useState('')
  const [procesando, setProcesando] = useState(false)
  const [comprobante, setComprobante] = useState(null)

  const tc = tipoCambio?.venta ?? 0

  useEffect(() => {
    api.tipoCambioVigente().then(setTipoCambio).catch(() => {})
    api.promociones(true).then(setPromociones).catch(() => {})
  }, [])

  // The backend prices the cart (conversion + promotions): one source of truth.
  useEffect(() => {
    if (carrito.length === 0) return
    let vigente = true
    const espera = setTimeout(() => {
      setCotizando(true)
      api
        .cotizar({ moneda, items: carrito.map((it) => ({ productoId: it.producto.id, cantidad: it.cantidad })) })
        .then((c) => {
          if (!vigente) return
          setCotizacion(c)
          setErrorCotizacion('')
        })
        .catch((e) => vigente && setErrorCotizacion(e.message))
        .finally(() => vigente && setCotizando(false))
    }, 200)
    return () => {
      vigente = false
      clearTimeout(espera)
    }
  }, [carrito, moneda])

  const cotizacionVisible = carrito.length > 0 ? cotizacion : null

  const promoDe = (p) =>
    promociones.find((pr) => pr.productoId === p.id) ?? promociones.find((pr) => !pr.productoId && pr.categoriaId === p.categoriaId)

  const productosVisibles = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    return productos.filter(
      (p) =>
        p.activo &&
        (categoria === 'Todas' || p.categoria === categoria) &&
        (!q || p.nombre.toLowerCase().includes(q) || String(p.id) === q),
    )
  }, [productos, busqueda, categoria])

  const sugerencias = useMemo(() => {
    const q = busquedaCliente.trim().toLowerCase()
    if (!q) return []
    return clientes
      .filter((c) => c.nombre.toLowerCase().includes(q) || c.numDoc.includes(q))
      .filter((c) => tipoComprobante !== 'Factura' || c.tipoDoc === 'RUC')
      .slice(0, 8)
  }, [clientes, busquedaCliente, tipoComprobante])

  // --- Cart ---
  const agregar = (producto) => {
    setError('')
    setCarrito((prev) => {
      const existente = prev.find((it) => it.producto.id === producto.id)
      if (!existente) return [...prev, { producto, cantidad: 1 }]
      if (existente.cantidad >= producto.stock) return prev
      return prev.map((it) => (it.producto.id === producto.id ? { ...it, cantidad: it.cantidad + 1 } : it))
    })
  }

  const cambiarCantidad = (id, delta) =>
    setCarrito((prev) =>
      prev
        .map((it) => {
          if (it.producto.id !== id) return it
          const nueva = it.cantidad + delta
          if (nueva <= 0) return null
          if (nueva > it.producto.stock) return it
          return { ...it, cantidad: nueva }
        })
        .filter(Boolean),
    )

  const quitar = (id) => setCarrito((prev) => prev.filter((it) => it.producto.id !== id))

  const limpiarCliente = () => {
    setCliente(null)
    setBusquedaCliente('')
  }

  const vaciar = () => {
    setCarrito([])
    setCotizacion(null)
    limpiarCliente()
    setError('')
    setErrorCotizacion('')
  }

  const cambiarTipo = (tipo) => {
    setTipoComprobante(tipo)
    if (tipo === 'Factura' && cliente && cliente.tipoDoc !== 'RUC') limpiarCliente()
  }

  const elegirCliente = (c) => {
    setCliente(c)
    setBusquedaCliente(`${c.nombre} (${c.tipoDoc}: ${c.numDoc})`)
    setMostrarSugerencias(false)
  }

  // --- Charge ---
  const abrirCobro = () => {
    setError('')
    if (!cotizacionVisible) return
    if (tipoComprobante === 'Factura' && cliente?.tipoDoc !== 'RUC') {
      setError('Las facturas requieren obligatoriamente un cliente registrado con RUC (11 dígitos).')
      return
    }
    const totalSoles = convertir(cotizacionVisible.total, moneda, 'PEN', tc)
    if (tipoComprobante === 'Boleta' && !cliente && totalSoles > LIMITE_BOLETA_ANONIMA) {
      setError('Las boletas mayores a S/ 700.00 deben identificar al cliente (DNI o RUC).')
      return
    }
    setErrorCobro('')
    setCobrando(true)
  }

  const emitir = async (pagos) => {
    setErrorCobro('')
    setProcesando(true)
    try {
      const venta = await api.registrarVenta({
        tipoComprobante,
        clienteId: cliente?.id ?? null,
        moneda,
        items: carrito.map((it) => ({ productoId: it.producto.id, cantidad: it.cantidad })),
        pagos,
      })
      setCobrando(false)
      setComprobante(venta)
      vaciar()
      alVender()
    } catch (e) {
      setErrorCobro(e.message)
      alVender() // refresh stock in case another cashier sold first
    } finally {
      setProcesando(false)
    }
  }

  const listaCategorias = ['Todas', ...catalogos.categorias.map((c) => c.nombre)]
  const lineaDe = (id) => cotizacionVisible?.lineas.find((l) => l.productoId === id)

  return (
    <div className="flex flex-col lg:flex-row flex-1 min-h-0 overflow-y-auto lg:overflow-hidden">
      {/* Catalog */}
      <div className="lg:flex-1 flex flex-col lg:h-full lg:min-w-0 lg:border-r border-slate-800 bg-slate-950/50 p-3 sm:p-4 space-y-4 lg:overflow-hidden">
        <div className="space-y-3">
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Buscar producto por nombre o ID..."
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 bg-slate-900 border border-slate-800 rounded-xl text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500"
            />
            {busqueda && (
              <button
                onClick={() => setBusqueda('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
                aria-label="Limpiar búsqueda"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center space-x-2 overflow-x-auto pb-1 scrollbar-none">
            {listaCategorias.map((cat) => (
              <button
                key={cat}
                onClick={() => setCategoria(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${
                  categoria === cat
                    ? 'bg-orange-500 text-slate-950 font-bold shadow-md shadow-orange-500/20'
                    : 'bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200 border border-slate-800'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="lg:flex-1 lg:overflow-y-auto pr-1 pt-2 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3 content-start">
          {productosVisibles.length === 0 && (
            <p className="col-span-full text-center text-xs text-slate-500 py-10">No hay productos que coincidan.</p>
          )}
          {productosVisibles.map((p) => {
            const agotado = p.stock === 0
            const critico = !agotado && p.stock <= p.stockMinimo
            const enCarrito = carrito.find((it) => it.producto.id === p.id)?.cantidad || 0
            const promo = promoDe(p)
            return (
              <button
                key={p.id}
                onClick={() => agregar(p)}
                disabled={agotado}
                className={`relative flex flex-col justify-between p-3.5 rounded-xl border text-left transition-all group ${
                  agotado
                    ? 'bg-slate-900/40 border-slate-800/50 opacity-50 cursor-not-allowed'
                    : 'bg-slate-900 border-slate-800 hover:border-blue-500/50 hover:bg-slate-850'
                }`}
              >
                {promo && (
                  <span
                    title={promo.nombre}
                    className="absolute -top-2 left-3 px-1.5 py-0.5 rounded-md text-[10px] font-extrabold bg-rose-500 text-white shadow flex items-center gap-0.5"
                  >
                    <Tag className="w-2.5 h-2.5" /> {etiquetaPromo(promo)}
                  </span>
                )}
                <div className="flex items-start justify-between w-full mb-2">
                  <span className="text-2xl p-1.5 bg-slate-950 rounded-lg border border-slate-800/80">{p.icono}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                      agotado
                        ? 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                        : critico
                          ? 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                          : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                    }`}
                  >
                    {agotado ? 'Agotado' : `Stock: ${p.stock}`}
                  </span>
                </div>
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500">{p.categoria}</span>
                    <span className="text-[10px] text-blue-400 bg-blue-500/10 px-1.5 py-0.5 rounded border border-blue-500/20 font-medium">
                      {p.unidad}
                    </span>
                  </div>
                  <h4 className="text-xs font-semibold text-slate-200 line-clamp-2 mt-1 group-hover:text-blue-400 transition-colors">
                    {p.nombre}
                  </h4>
                </div>
                <div className="flex items-end justify-between mt-3 pt-2 border-t border-slate-800/60 w-full gap-1">
                  <div>
                    <span className="block text-sm font-bold text-emerald-400 font-mono">{dinero(p.precio, p.moneda)}</span>
                    {p.moneda !== moneda && tc > 0 && (
                      <span className="block text-[10px] text-slate-500 font-mono">
                        ≈ {dinero(convertir(p.precio, p.moneda, moneda, tc), moneda)}
                      </span>
                    )}
                  </div>
                  {enCarrito > 0 && (
                    <span className="bg-blue-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-full">{enCarrito} en carrito</span>
                  )}
                </div>
              </button>
            )
          })}
        </div>
      </div>

      {/* Ticket */}
      <div id="ticket-venta" className="w-full lg:w-96 bg-slate-900 border-t lg:border-t-0 lg:border-l border-slate-800 flex flex-col lg:h-full shrink-0 scroll-mt-2">
        <div className="p-3 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <ShoppingCart className="w-5 h-5 text-blue-400" />
            <h2 className="font-bold text-sm text-slate-100">Ticket de Venta</h2>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex rounded-lg bg-slate-950 p-0.5 border border-slate-800 text-[11px] font-bold" role="group" aria-label="Moneda de la venta">
              {['PEN', 'USD'].map((m) => (
                <button
                  key={m}
                  onClick={() => setMoneda(m)}
                  disabled={m === 'USD' && !tc}
                  aria-pressed={moneda === m}
                  className={`px-2 py-1 rounded-md disabled:opacity-40 ${moneda === m ? 'bg-emerald-600 text-white' : 'text-slate-400'}`}
                >
                  {m === 'PEN' ? 'S/ Soles' : 'US$ Dólares'}
                </button>
              ))}
            </div>
            {carrito.length > 0 && (
              <button onClick={vaciar} className="text-xs text-rose-400 hover:text-rose-300 font-medium">
                Vaciar
              </button>
            )}
          </div>
        </div>

        <div
          className={`px-3 py-1.5 text-[11px] border-b border-slate-800 flex items-center justify-between ${
            !tipoCambio ? 'bg-rose-500/10 text-rose-300' : tipoCambio.esDeHoy ? 'bg-slate-950 text-slate-400' : 'bg-amber-500/10 text-amber-300'
          }`}
        >
          {tipoCambio ? (
            <>
              <span>
                T.C. venta: <b className="font-mono">{tipoCambio.venta.toFixed(4)}</b> · compra{' '}
                <span className="font-mono">{tipoCambio.compra.toFixed(4)}</span>
              </span>
              <span>{tipoCambio.esDeHoy ? 'Hoy' : `del ${fechaCorta(tipoCambio.fecha)}`}</span>
            </>
          ) : (
            <span className="flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5" /> Sin tipo de cambio: solo ventas en soles.
            </span>
          )}
        </div>

        <div className="p-3 bg-slate-950/60 border-b border-slate-800 space-y-3">
          <div className="flex rounded-lg bg-slate-900 p-1 border border-slate-800 text-xs font-medium">
            <button
              onClick={() => cambiarTipo('Boleta')}
              className={`flex-1 py-1.5 rounded-md transition-all flex items-center justify-center space-x-1 ${
                tipoComprobante === 'Boleta' ? 'bg-blue-600 text-white font-bold shadow' : 'text-slate-400'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>BOLETA</span>
            </button>
            <button
              onClick={() => cambiarTipo('Factura')}
              className={`flex-1 py-1.5 rounded-md transition-all flex items-center justify-center space-x-1 ${
                tipoComprobante === 'Factura' ? 'bg-purple-600 text-white font-bold shadow' : 'text-slate-400'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>FACTURA</span>
            </button>
          </div>

          {tipoComprobante === 'Factura' && cliente?.tipoDoc !== 'RUC' && (
            <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[11px] flex items-start space-x-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                La factura requiere obligatoriamente un cliente con <b>RUC (11 dígitos)</b>.
              </span>
            </div>
          )}

          <div className="p-2.5 bg-slate-900 border border-slate-800 rounded-xl space-y-2 relative">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300 font-semibold flex items-center space-x-1">
                <User className="w-3.5 h-3.5 text-orange-400" />
                <span>Cliente {tipoComprobante === 'Factura' ? '(Solo RUC)' : ''}:</span>
              </span>
              {irAClientes && (
                <button onClick={irAClientes} className="text-[11px] text-orange-400 hover:underline flex items-center space-x-1">
                  <UserPlus className="w-3 h-3" />
                  <span>Nuevo</span>
                </button>
              )}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder={tipoComprobante === 'Factura' ? 'Buscar por RUC o Razón Social...' : 'Escriba Nombre, DNI o RUC...'}
                value={busquedaCliente}
                onChange={(e) => {
                  setBusquedaCliente(e.target.value)
                  setMostrarSugerencias(true)
                  if (cliente) setCliente(null)
                }}
                onFocus={() => setMostrarSugerencias(true)}
                className="w-full pl-8 pr-7 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500"
              />
              {busquedaCliente && (
                <button
                  onClick={limpiarCliente}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200"
                  aria-label="Quitar cliente"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {mostrarSugerencias && !cliente && sugerencias.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl z-30 max-h-48 overflow-y-auto divide-y divide-slate-800">
                {sugerencias.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => elegirCliente(c)}
                    className="w-full text-left p-2 hover:bg-slate-800 transition-colors flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-semibold text-slate-200">{c.nombre}</div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        {c.tipoDoc}: {c.numDoc}
                      </div>
                    </div>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                        c.tipoDoc === 'RUC' ? 'bg-purple-500/20 text-purple-300' : 'bg-blue-500/20 text-blue-300'
                      }`}
                    >
                      {c.tipoDoc}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {cliente ? (
              <div className="p-2 bg-emerald-500/10 border border-emerald-500/20 rounded-lg flex items-center justify-between text-xs">
                <div>
                  <span className="font-bold text-emerald-300">{cliente.nombre}</span>
                  <p className="text-[10px] text-slate-400 font-mono">
                    {cliente.tipoDoc}: {cliente.numDoc}
                  </p>
                </div>
                <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
              </div>
            ) : (
              tipoComprobante === 'Boleta' && (
                <p className="text-[10px] text-slate-400 italic">Sin selección se emitirá a Público General.</p>
              )
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {carrito.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-6 text-slate-500 space-y-2">
              <ShoppingCart className="w-10 h-10 stroke-1 text-slate-600" />
              <p className="text-xs">
                El carrito está vacío.
                <br />
                Seleccione productos del catálogo.
              </p>
            </div>
          ) : (
            carrito.map(({ producto: p, cantidad }) => {
              const l = lineaDe(p.id)
              return (
                <div key={p.id} className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-xs">
                  <div className="flex items-center justify-between">
                    <div className="flex-1 pr-2 min-w-0">
                      <div className="flex items-center space-x-1.5">
                        <h5 className="font-semibold text-slate-200 line-clamp-1">{p.nombre}</h5>
                        <span className="text-[9px] text-slate-400 bg-slate-900 px-1 rounded border border-slate-800 shrink-0">
                          {p.abreviatura}
                        </span>
                      </div>
                      {l && (
                        <div className="text-slate-400 font-mono text-[11px] mt-0.5">
                          {dinero(l.precioUnitario, moneda)} x {l.cantidad} ={' '}
                          <span className="text-slate-200 font-bold">{dinero(l.importe, moneda)}</span>
                        </div>
                      )}
                    </div>
                    <div className="flex items-center space-x-1.5">
                      <button
                        onClick={() => cambiarCantidad(p.id, -1)}
                        className="p-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800"
                        aria-label="Restar uno"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-6 text-center font-bold text-slate-100 font-mono">{cantidad}</span>
                      <button
                        onClick={() => cambiarCantidad(p.id, 1)}
                        disabled={cantidad >= p.stock}
                        className="p-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 disabled:opacity-40"
                        aria-label="Sumar uno"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      <button onClick={() => quitar(p.id)} className="p-1 rounded text-rose-400 hover:bg-rose-500/10 ml-1" aria-label="Quitar producto">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  {l?.descuento > 0 && (
                    <div className="mt-1 text-[10px] text-rose-300 flex items-center gap-1">
                      <Tag className="w-3 h-3" /> {l.promocion}: −{dinero(l.descuento, moneda)}
                    </div>
                  )}
                </div>
              )
            })
          )}
        </div>

        <div className="p-4 bg-slate-950 border-t border-slate-800 space-y-3">
          <div className={`space-y-1 text-xs font-mono ${cotizando ? 'opacity-60' : ''}`} aria-busy={cotizando}>
            {cotizacionVisible?.descuento > 0 && (
              <div className="flex justify-between text-rose-300">
                <span>Descuentos:</span>
                <span>−{dinero(cotizacionVisible.descuento, moneda)}</span>
              </div>
            )}
            <div className="flex justify-between text-slate-400">
              <span>Op. gravada:</span>
              <span>{dinero(cotizacionVisible?.subtotal, moneda)}</span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>IGV (18%):</span>
              <span>{dinero(cotizacionVisible?.igv, moneda)}</span>
            </div>
            <div className="flex justify-between text-sm font-bold text-slate-100 pt-1 border-t border-slate-800">
              <span>TOTAL:</span>
              <span className="text-emerald-400 text-base">{dinero(cotizacionVisible?.total, moneda)}</span>
            </div>
            {moneda === 'USD' && cotizacionVisible && (
              <div className="flex justify-between text-[10px] text-slate-500">
                <span>Equivalente en soles:</span>
                <span>{dinero(convertir(cotizacionVisible.total, 'USD', 'PEN', tc), 'PEN')}</span>
              </div>
            )}
          </div>

          <Aviso>{errorCotizacion}</Aviso>
          <Aviso alCerrar={() => setError('')}>{error}</Aviso>

          <button
            onClick={abrirCobro}
            disabled={!cotizacionVisible || cotizando || Boolean(errorCotizacion)}
            className="w-full py-3 rounded-xl font-bold text-sm tracking-wide shadow-lg transition-all flex items-center justify-center space-x-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-emerald-500/20 active:scale-[0.98] disabled:bg-slate-800 disabled:text-slate-500 disabled:shadow-none disabled:cursor-not-allowed"
          >
            <Wallet className="w-5 h-5" />
            <span>COBRAR {tipoComprobante.toUpperCase()}</span>
          </button>
        </div>
      </div>

      {cobrando && cotizacionVisible && (
        <ModalCobro
          total={cotizacionVisible.total}
          moneda={moneda}
          tipoCambio={tipoCambio}
          metodos={catalogos.metodosPago}
          procesando={procesando}
          error={errorCobro}
          alConfirmar={emitir}
          alCerrar={() => setCobrando(false)}
        />
      )}
      {/* Phones and tablets: the ticket sits below the catalog; this jumps to it */}
      {carrito.length > 0 && (
        <button
          onClick={() => document.getElementById('ticket-venta')?.scrollIntoView({ behavior: 'smooth' })}
          className="lg:hidden fixed bottom-4 right-4 z-30 px-4 py-3 rounded-full bg-emerald-500 text-slate-950 font-bold text-sm shadow-xl shadow-emerald-500/30 flex items-center gap-2"
        >
          <ShoppingCart className="w-5 h-5" />
          Ver ticket ({carrito.reduce((n, l) => n + l.cantidad, 0)})
        </button>
      )}

      {comprobante && <Comprobante venta={comprobante} alCerrar={() => setComprobante(null)} />}
    </div>
  )
}
