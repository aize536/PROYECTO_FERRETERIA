export const ZONA_HORARIA = 'America/Lima'

export const SIMBOLO = { PEN: 'S/', USD: 'US$' }

// Formats an amount with its currency symbol: "S/ 12.50", "US$ 3.20".
export const dinero = (n, moneda = 'PEN') => `${SIMBOLO[moneda] ?? moneda} ${Number(n || 0).toFixed(2)}`
export const soles = (n) => dinero(n, 'PEN')

export const fechaHora = (iso) =>
  new Date(iso).toLocaleString('es-PE', {
    timeZone: ZONA_HORARIA,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })

// Moment a report is generated, in Lima: "27/11/2026 07:21 PM".
export function fechaHoraReporte(fecha = new Date()) {
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: ZONA_HORARIA,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })
      .formatToParts(fecha)
      .map((p) => [p.type, p.value]),
  )
  return `${partes.day}/${partes.month}/${partes.year} ${partes.hour}:${partes.minute} ${partes.dayPeriod.toUpperCase()}`
}

// "2026-11-13" -> "13/11/2026" without time zone shifts.
export const fechaCorta = (iso) => iso.split('-').reverse().join('/')

// Today's date in Lima as YYYY-MM-DD.
export const hoyLima = () => new Date().toLocaleDateString('en-CA', { timeZone: ZONA_HORARIA })
export const inicioDeMes = () => `${hoyLima().slice(0, 8)}01`

// Currency conversion with the same rounding as the backend (integers:
// cents and ten-thousandths of the rate), so the payment modal matches.
export function convertir(monto, de, a, tc) {
  if (de === a || !monto) return monto
  const m = Math.round(monto * 100)
  const r = Math.round(tc * 10000)
  if (!r) return 0
  const cent = de === 'USD' ? Math.floor((m * r + 5000) / 10000) : Math.floor((m * 10000 + Math.floor(r / 2)) / r)
  return cent / 100
}

export const centimos = (n) => Math.round(Number(n || 0) * 100)

export const numeroComprobante = (serie, numero) => `${serie}-${String(numero).padStart(8, '0')}`

// Short label for a promotion: "2x1", "-10%", "-S/ 5.00".
export function etiquetaPromo(p) {
  if (p.tipo === 'LLEVA_PAGA') return `${p.lleva}x${p.paga}`
  if (p.tipo === 'PORCENTAJE') return `-${Number(p.porcentaje)}%`
  return `-${dinero(p.monto, p.moneda || 'PEN')}`
}
