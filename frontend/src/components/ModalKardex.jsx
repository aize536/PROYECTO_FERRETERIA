import { useEffect, useState } from 'react'
import Aviso from './Aviso'
import ExportarTabla from './ExportarTabla'
import Modal from './Modal'
import { api } from '../api/cliente'
import { col, reporte } from '../reportes/modelo'
import { dinero, fechaHora } from '../utils/formato'

const ESTILO_TIPO = {
  INICIAL: 'bg-slate-700/50 text-slate-300',
  INGRESO: 'bg-emerald-500/15 text-emerald-300',
  VENTA: 'bg-blue-500/15 text-blue-300',
  ANULACION: 'bg-amber-500/15 text-amber-300',
  AJUSTE: 'bg-purple-500/15 text-purple-300',
}
const NOMBRE_TIPO = { INICIAL: 'Inicial', INGRESO: 'Ingreso', VENTA: 'Venta', ANULACION: 'Anulación', AJUSTE: 'Ajuste' }

/** Kardex (stock movements) and price history of one product. */
export default function ModalKardex({ producto, alCerrar }) {
  const [datos, setDatos] = useState(null)
  const [pestana, setPestana] = useState('movimientos')
  const [error, setError] = useState('')
  const m = producto.moneda

  useEffect(() => {
    api.kardex(producto.id).then(setDatos).catch((e) => setError(e.message))
  }, [producto.id])

  return (
    <Modal titulo={`Kardex · ${producto.icono} ${producto.nombre}`} alCerrar={alCerrar} ancho="max-w-4xl">
      <div className="p-4 space-y-3 text-xs">
        <div className="flex flex-wrap gap-4 text-slate-400">
          <span>
            Stock actual: <b className="text-slate-100 font-mono">{producto.stock} {producto.abreviatura}</b>
          </span>
          <span>
            Costo promedio: <b className="text-slate-100 font-mono">{dinero(producto.costo, m)}</b>
          </span>
          <span>
            Precio de venta: <b className="text-slate-100 font-mono">{dinero(producto.precio, m)}</b>
          </span>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-2 border-b border-slate-800">
          <div className="flex gap-2 overflow-x-auto scrollbar-none">
          {[
            ['movimientos', 'Movimientos de stock'],
            ['precios', 'Historial de precios y costos'],
          ].map(([id, texto]) => (
            <button
              key={id}
              onClick={() => setPestana(id)}
              className={`px-3 py-2 font-bold border-b-2 whitespace-nowrap ${pestana === id ? 'border-blue-500 text-blue-400' : 'border-transparent text-slate-400 hover:text-slate-200'}`}
            >
              {texto}
            </button>
          ))}
          </div>
          <ExportarTabla className="pb-2" crear={(usuario) => reporteKardex(producto, datos, pestana, usuario)} deshabilitado={!datos} />
        </div>

        <Aviso>{error}</Aviso>

        <div className="max-h-[60vh] overflow-auto">
          {datos && pestana === 'movimientos' && (
            <table className="w-full text-left">
              <thead className="text-slate-400 uppercase border-b border-slate-800 sticky top-0 bg-slate-900">
                <tr>
                  <th className="p-2">Fecha</th>
                  <th className="p-2">Tipo</th>
                  <th className="p-2 text-right">Cantidad</th>
                  <th className="p-2 text-right">Stock</th>
                  <th className="p-2 text-right">Costo lote</th>
                  <th className="p-2 text-right">Costo prom.</th>
                  <th className="p-2">Referencia</th>
                  <th className="p-2">Usuario</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 text-slate-300">
                {datos.movimientos.map((mv, i) => (
                  <tr key={i} title={mv.observacion}>
                    <td className="p-2 font-mono whitespace-nowrap">{fechaHora(mv.fecha)}</td>
                    <td className="p-2">
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${ESTILO_TIPO[mv.tipo]}`}>{NOMBRE_TIPO[mv.tipo]}</span>
                    </td>
                    <td className={`p-2 text-right font-mono font-bold ${mv.cantidad > 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {mv.cantidad > 0 ? '+' : ''}
                      {mv.cantidad}
                    </td>
                    <td className="p-2 text-right font-mono">{mv.stockResultante}</td>
                    <td className="p-2 text-right font-mono">{mv.costoUnitario !== null ? dinero(mv.costoUnitario, m) : '—'}</td>
                    <td className="p-2 text-right font-mono">{dinero(mv.costoPromedio, m)}</td>
                    <td className="p-2">{mv.referencia || mv.observacion || '—'}</td>
                    <td className="p-2">{mv.usuario}</td>
                  </tr>
                ))}
                {datos.movimientos.length === 0 && (
                  <tr>
                    <td colSpan={8} className="p-3 text-center text-slate-500 italic">
                      Sin movimientos registrados.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}

          {datos && pestana === 'precios' && (
            <table className="w-full text-left">
              <thead className="text-slate-400 uppercase border-b border-slate-800 sticky top-0 bg-slate-900">
                <tr>
                  <th className="p-2">Fecha</th>
                  <th className="p-2 text-right">Precio</th>
                  <th className="p-2 text-right">Costo</th>
                  <th className="p-2">Motivo</th>
                  <th className="p-2">Usuario</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 text-slate-300">
                {datos.precios.map((h, i) => (
                  <tr key={i}>
                    <td className="p-2 font-mono whitespace-nowrap">{fechaHora(h.fecha)}</td>
                    <td className="p-2 text-right font-mono whitespace-nowrap">
                      {dinero(h.precioAnterior, m)} → <b>{dinero(h.precioNuevo, m)}</b>
                    </td>
                    <td className="p-2 text-right font-mono whitespace-nowrap">
                      {dinero(h.costoAnterior, m)} → <b>{dinero(h.costoNuevo, m)}</b>
                    </td>
                    <td className="p-2">{h.motivo}</td>
                    <td className="p-2">{h.usuario}</td>
                  </tr>
                ))}
                {datos.precios.length === 0 && (
                  <tr>
                    <td colSpan={5} className="p-3 text-center text-slate-500 italic">
                      El precio y el costo no han cambiado desde que se registró el producto.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </Modal>
  )
}

function reporteKardex(producto, datos, pestana, usuario) {
  const m = producto.moneda
  const din = (monto) => (monto === null || monto === undefined ? null : { monto, moneda: m })
  const nombre = `${producto.nombre} (stock ${producto.stock} ${producto.abreviatura})`
  const seccion =
    pestana === 'movimientos'
      ? {
          titulo: `Movimientos de stock · ${nombre}`,
          columnas: [
            col.texto('Fecha', 'fecha', 80, 18, { noWrap: true }),
            col.texto('Tipo', 'tipo', 52, 12),
            col.num('Cantidad', 'cantidad', 'cantidad', 46, 11),
            col.num('Stock', 'stockResultante', 'cantidad', 40, 10),
            col.num('Costo lote', 'costoUnitario', 'dinero', 60, 13),
            col.num('Costo prom.', 'costoPromedio', 'dinero', 60, 13),
            col.texto('Referencia', 'referencia', '*', 32),
            col.texto('Usuario', 'usuario', 80, 20),
          ],
          filas: datos.movimientos.map((mv) => ({
            ...mv,
            fecha: fechaHora(mv.fecha),
            tipo: NOMBRE_TIPO[mv.tipo],
            costoUnitario: din(mv.costoUnitario),
            costoPromedio: din(mv.costoPromedio),
            referencia: mv.referencia || mv.observacion || '—',
          })),
          vacio: 'Sin movimientos registrados.',
        }
      : {
          titulo: `Historial de precios y costos · ${nombre}`,
          columnas: [
            col.texto('Fecha', 'fecha', 80, 18, { noWrap: true }),
            col.num('Precio anterior', 'precioAnterior', 'dinero', 64, 15),
            col.num('Precio nuevo', 'precioNuevo', 'dinero', 64, 15),
            col.num('Costo anterior', 'costoAnterior', 'dinero', 64, 15),
            col.num('Costo nuevo', 'costoNuevo', 'dinero', 64, 15),
            col.texto('Motivo', 'motivo', '*', 30),
            col.texto('Usuario', 'usuario', 80, 20),
          ],
          filas: datos.precios.map((h) => ({
            ...h,
            fecha: fechaHora(h.fecha),
            precioAnterior: din(h.precioAnterior),
            precioNuevo: din(h.precioNuevo),
            costoAnterior: din(h.costoAnterior),
            costoNuevo: din(h.costoNuevo),
          })),
          vacio: 'El precio y el costo no han cambiado desde que se registró el producto.',
        }
  return reporte({
    titulo: pestana === 'movimientos' ? 'Kardex de Producto' : 'Historial de Precios',
    archivo: `${pestana === 'movimientos' ? 'Kardex' : 'Historial_Precios'}_${producto.id}`,
    usuario,
    orientacion: 'landscape',
    secciones: [seccion],
  })
}
