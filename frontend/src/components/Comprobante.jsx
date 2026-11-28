import { documentoTicket, generarPdf } from '../reportes/pdf'
import { numeroComprobante } from '../utils/formato'
import VistaPreviaPdf from './VistaPreviaPdf'

// A boleta or factura returned by the API, shown directly as its 80 mm
// ticket PDF (with the "ANULADO" watermark when annulled), ready to print.
export default function Comprobante({ venta, alCerrar }) {
  const numero = numeroComprobante(venta.serie, venta.numero)
  return (
    <VistaPreviaPdf
      titulo={`${venta.tipoComprobante} ${numero}${venta.estado === 'Anulada' ? ' · ANULADO' : ''}`}
      archivo={`${venta.tipoComprobante}_${numero}`}
      generar={() => generarPdf(documentoTicket(venta))}
      alCerrar={alCerrar}
      ancho="max-w-md"
    />
  )
}
