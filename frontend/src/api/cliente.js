// Thin HTTP client for the Go API. Every request carries the session token.

const CLAVE_TOKEN = 'ferreteria.token'

export function guardarToken(token, recordar) {
  try {
    sessionStorage.removeItem(CLAVE_TOKEN)
    localStorage.removeItem(CLAVE_TOKEN)
    if (token) (recordar ? localStorage : sessionStorage).setItem(CLAVE_TOKEN, token)
  } catch {
    // Storage may be unavailable (private mode); the session just won't persist.
  }
}

export function leerToken() {
  try {
    return sessionStorage.getItem(CLAVE_TOKEN) || localStorage.getItem(CLAVE_TOKEN)
  } catch {
    return null
  }
}

export class ErrorApi extends Error {
  constructor(mensaje, estado) {
    super(mensaje)
    this.estado = estado
  }
}

// Called when the API answers 401 (expired session or deactivated user).
let alExpirarSesion = () => {}
export function configurarExpiracion(fn) {
  alExpirarSesion = fn
}

async function solicitar(metodo, ruta, cuerpo, { comoBlob = false } = {}) {
  const headers = {}
  const token = leerToken()
  if (token) headers.Authorization = `Bearer ${token}`
  if (cuerpo !== undefined) headers['Content-Type'] = 'application/json'

  let resp
  try {
    resp = await fetch(`/api${ruta}`, {
      method: metodo,
      headers,
      body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
    })
  } catch {
    throw new ErrorApi('No se pudo conectar con el servidor. ¿Está encendido el backend?', 0)
  }

  if (resp.status === 401 && ruta !== '/auth/login') alExpirarSesion()
  if (!resp.ok) {
    let mensaje = `Error ${resp.status}`
    try {
      mensaje = (await resp.json()).error || mensaje
    } catch {
      // Non-JSON error body (e.g. proxy error).
    }
    throw new ErrorApi(mensaje, resp.status)
  }
  if (resp.status === 204) return null
  return comoBlob ? resp.blob() : resp.json()
}

const rango = (desde, hasta) => `desde=${desde}&hasta=${hasta}`

export const api = {
  login: (email, password) => solicitar('POST', '/auth/login', { email, password }),
  yo: () => solicitar('GET', '/auth/yo'),
  catalogos: () => solicitar('GET', '/catalogos'),
  dashboard: () => solicitar('GET', '/dashboard'),

  productos: () => solicitar('GET', '/productos'),
  crearProducto: (datos) => solicitar('POST', '/productos', datos),
  actualizarProducto: (id, datos) => solicitar('PUT', `/productos/${id}`, datos),
  cambiarEstadoProducto: (id) => solicitar('PATCH', `/productos/${id}/estado`),
  kardex: (id) => solicitar('GET', `/productos/${id}/kardex`),
  ingresos: (desde, hasta) => solicitar('GET', `/inventario/ingresos?${rango(desde, hasta)}`),
  registrarIngreso: (datos) => solicitar('POST', '/inventario/ingresos', datos),

  promociones: (soloVigentes = false) => solicitar('GET', `/promociones${soloVigentes ? '?vigentes=1' : ''}`),
  crearPromocion: (datos) => solicitar('POST', '/promociones', datos),
  actualizarPromocion: (id, datos) => solicitar('PUT', `/promociones/${id}`, datos),

  clientes: () => solicitar('GET', '/clientes'),
  // External registry lookup (Adapter pattern: SUNAT for RUC, RENIEC for DNI).
  consultarDocumento: (tipoDoc, numDoc) =>
    solicitar('GET', `/clientes/consulta/${encodeURIComponent(tipoDoc)}/${encodeURIComponent(numDoc)}`),
  crearCliente: (datos) => solicitar('POST', '/clientes', datos),
  actualizarCliente: (id, datos) => solicitar('PUT', `/clientes/${id}`, datos),
  eliminarCliente: (id) => solicitar('DELETE', `/clientes/${id}`),

  cotizar: (datos) => solicitar('POST', '/ventas/cotizacion', datos),
  registrarVenta: (datos) => solicitar('POST', '/ventas', datos),
  venta: (id) => solicitar('GET', `/ventas/${id}`),
  ventas: (desde, hasta, estado, q) =>
    solicitar('GET', `/ventas?${rango(desde, hasta)}&estado=${estado}&q=${encodeURIComponent(q)}`),
  anularVenta: (id, motivo) => solicitar('POST', `/ventas/${id}/anulacion`, { motivo }),

  tipoCambioVigente: () => solicitar('GET', '/tipo-cambio/vigente'),
  tiposCambio: () => solicitar('GET', '/tipo-cambio'),
  guardarTipoCambio: (fecha, datos) => solicitar('PUT', `/tipo-cambio/${fecha}`, datos),

  usuarios: () => solicitar('GET', '/usuarios'),
  crearUsuario: (datos) => solicitar('POST', '/usuarios', datos),
  actualizarUsuario: (id, datos) => solicitar('PUT', `/usuarios/${id}`, datos),
  cambiarPassword: (id, password) => solicitar('PUT', `/usuarios/${id}/password`, { password }),
  roles: () => solicitar('GET', '/roles'),
  crearRol: (datos) => solicitar('POST', '/roles', datos),
  actualizarRol: (id, datos) => solicitar('PUT', `/roles/${id}`, datos),

  reporteVentas: (desde, hasta) => solicitar('GET', `/reportes/ventas?${rango(desde, hasta)}`),
  reporteInventario: () => solicitar('GET', '/reportes/inventario'),
  reporteTop: (desde, hasta) => solicitar('GET', `/reportes/top?${rango(desde, hasta)}`),
  // Analytical reports: every one answers { filas: [...] }.
  reporteAnalitico: (nombre, desde, hasta) =>
    solicitar('GET', `/reportes/${nombre}${desde ? `?${rango(desde, hasta)}` : ''}`),
}
