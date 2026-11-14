import { Printer } from 'lucide-react'
import { dinero, fechaHora, numeroComprobante } from '../utils/formato'

// Printed representation of a boleta or factura returned by the API.
// An annulled receipt carries an "ANULADO" watermark, also when printed or
// saved as PDF.
export default function Comprobante({ venta, alCerrar }) {
  const m = venta.moneda
  const abreviar = (unidad) => unidad.split(' ')[0]
  const anulada = venta.estado === 'Anulada'

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="zona-impresion relative bg-white text-slate-900 rounded-2xl w-full max-w-sm max-h-full overflow-y-auto shadow-2xl font-mono text-xs p-6 space-y-4">
        {anulada && (
          <div aria-hidden="true" className="marca-anulado pointer-events-none absolute inset-0 z-10 flex items-center justify-center overflow-hidden">
            <span className="-rotate-35 select-none whitespace-nowrap rounded-xl border-[5px] border-rose-600/35 px-4 py-1 font-sans text-5xl font-black tracking-[0.15em] text-rose-600/35">
              ANULADO
            </span>
          </div>
        )}

        {anulada && venta.anulacion && (
          <div role="note" className="rounded-lg border border-rose-300 bg-rose-50 p-2 font-sans text-[11px] text-rose-800">
            <p className="font-bold uppercase">Comprobante anulado</p>
            <p>
              {fechaHora(venta.anulacion.fecha)} · por {venta.anulacion.por}
            </p>
            <p>Motivo: {venta.anulacion.motivo}</p>
          </div>
        )}

        <div className="text-center space-y-1">
          <h2 className="font-extrabold text-sm tracking-wider">FIERRO & HERRAMIENTAS S.A.C.</h2>
          <p className="text-[10px] text-slate-600">RUC: 20554890123</p>
          <p className="text-[10px] text-slate-600">Av. Industrial N° 458, Lima - Perú</p>
          <div className="border-b border-dashed border-slate-400 my-2" />
          <p className="font-bold uppercase text-slate-800">{venta.tipoComprobante} de venta electrónica</p>
          <p className="text-[11px] font-bold">{numeroComprobante(venta.serie, venta.numero)}</p>
        </div>

        <div className="space-y-1 text-[11px]">
          <div>
            <span className="font-bold">Fecha:</span> {fechaHora(venta.fecha)}
          </div>
          {venta.cliente ? (
            <>
              <div>
                <span className="font-bold">{venta.cliente.tipoDoc === 'RUC' ? 'Razón social' : 'Cliente'}:</span> {venta.cliente.nombre}
              </div>
              <div>
                <span className="font-bold">{venta.cliente.tipoDoc}:</span> {venta.cliente.numDoc}
              </div>
              {venta.cliente.direccion && (
                <div>
                  <span className="font-bold">Dirección:</span> {venta.cliente.direccion}
                </div>
              )}
            </>
          ) : (
            <div>
              <span className="font-bold">Cliente:</span> Público General
            </div>
          )}
          <div>
            <span className="font-bold">Moneda:</span> {m === 'USD' ? 'Dólares americanos' : 'Soles'}
            {m === 'USD' && venta.tipoCambio && ` (T.C. ${venta.tipoCambio.toFixed(4)})`}
          </div>
          <div>
            <span className="font-bold">Vendedor:</span> {venta.vendedor}
          </div>
        </div>

        <div className="border-b border-dashed border-slate-400" />

        <div className="space-y-1.5 text-[11px]">
          {venta.items.map((item) => (
            <div key={item.productoId}>
              <div className="flex justify-between gap-2">
                <span>
                  {item.cantidad} {abreviar(item.unidad)} x {item.nombre}
                  <span className="block text-[10px] text-slate-500">P.U. {dinero(item.precioUnitario, m)}</span>
                </span>
                <span className="shrink-0">{dinero(item.cantidad * item.precioUnitario, m)}</span>
              </div>
              {item.descuento > 0 && (
                <div className="flex justify-between text-[10px] text-slate-600">
                  <span>  {item.promocion}</span>
                  <span>−{dinero(item.descuento, m)}</span>
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="border-b border-dashed border-slate-400" />

        <div className="space-y-1 text-[11px] text-right">
          {venta.descuento > 0 && <div>Descuentos: −{dinero(venta.descuento, m)}</div>}
          <div>Op. gravada: {dinero(venta.subtotal, m)}</div>
          <div>IGV (18%): {dinero(venta.igv, m)}</div>
          <div className="font-extrabold text-sm pt-1">TOTAL: {dinero(venta.total, m)}</div>
        </div>

        <div className="border-b border-dashed border-slate-400" />

        <div className="space-y-1 text-[11px]">
          <div className="font-bold">Pagos:</div>
          {venta.pagos.map((p, i) => (
            <div key={i} className="flex justify-between gap-2">
              <span>
                {p.metodo}
                {p.referencia && <span className="text-[10px] text-slate-500"> · Op. {p.referencia}</span>}
              </span>
              <span className="shrink-0">
                {dinero(p.monto, p.moneda)}
                {p.moneda !== m && <span className="text-[10px] text-slate-500"> ({dinero(p.equivalente, m)})</span>}
              </span>
            </div>
          ))}
          {venta.vuelto > 0 && (
            <div className="flex justify-between font-bold">
              <span>Vuelto:</span>
              <span>{dinero(venta.vuelto, m)}</span>
            </div>
          )}
        </div>

        <div className="border-b border-dashed border-slate-400" />

        <div className="text-center space-y-1 pt-1">
          <p className="text-[10px] text-slate-600">¡Gracias por su compra!</p>
          <p className="text-[9px] text-slate-400">Representación impresa del comprobante electrónico</p>
        </div>

        <div className="grid grid-cols-2 gap-2 print:hidden">
          <button
            onClick={() => window.print()}
            className="py-2.5 bg-slate-200 text-slate-900 rounded-xl font-bold font-sans text-xs hover:bg-slate-300 transition-colors flex items-center justify-center gap-1.5"
          >
            <Printer className="w-4 h-4" /> IMPRIMIR
          </button>
          <button
            onClick={alCerrar}
            className="py-2.5 bg-slate-900 text-white rounded-xl font-bold font-sans text-xs hover:bg-slate-800 transition-colors"
          >
            CERRAR Y CONTINUAR
          </button>
        </div>
      </div>
    </div>
  )
}
