import { useMemo, useState } from 'react'
import { Edit3, Search, Trash2, UserPlus, Users } from 'lucide-react'
import { api } from '../api/cliente'
import Aviso from '../components/Aviso'
import ExportarTabla from '../components/ExportarTabla'
import Modal, { claseInput } from '../components/Modal'
import { col, reporte } from '../reportes/modelo'

const VACIO = { tipoDoc: 'DNI', numDoc: '', nombre: '', telefono: '', direccion: '', email: '' }

export default function Clientes({ clientes, alCambiar }) {
  const [busqueda, setBusqueda] = useState('')
  const [editando, setEditando] = useState(null) // null | 'nuevo' | client
  const [form, setForm] = useState(VACIO)
  const [error, setError] = useState('')
  const [infoConsulta, setInfoConsulta] = useState('')
  const [consultando, setConsultando] = useState(false)
  const [errorTabla, setErrorTabla] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [porEliminar, setPorEliminar] = useState(null)

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    return clientes.filter((c) => !q || c.nombre.toLowerCase().includes(q) || c.numDoc.includes(q))
  }, [clientes, busqueda])

  const abrir = (cliente) => {
    setForm(cliente === 'nuevo' ? VACIO : { ...cliente })
    setError('')
    setInfoConsulta('')
    setEditando(cliente)
  }

  // Autocompletes name and address from SUNAT (RUC) or RENIEC (DNI) through
  // the backend adapters (Adapter pattern).
  const consultarPadron = async () => {
    setError('')
    setInfoConsulta('')
    const largo = form.tipoDoc === 'DNI' ? 8 : 11
    if (!new RegExp(`^\\d{${largo}}$`).test(form.numDoc)) {
      setError(`Ingrese un ${form.tipoDoc} de ${largo} dígitos para consultar en ${form.tipoDoc === 'RUC' ? 'SUNAT' : 'RENIEC'}.`)
      return
    }
    setConsultando(true)
    try {
      const res = await api.consultarDocumento(form.tipoDoc, form.numDoc)
      setForm((prev) => ({ ...prev, nombre: res.nombre || prev.nombre, direccion: res.direccion || prev.direccion }))
      setInfoConsulta(`Datos autocompletados desde ${res.fuente} (${res.estado}).`)
    } catch (err) {
      setError(err.message)
    } finally {
      setConsultando(false)
    }
  }

  const guardar = async (e) => {
    e.preventDefault()
    setError('')
    const largo = form.tipoDoc === 'DNI' ? 8 : 11
    if (!new RegExp(`^\\d{${largo}}$`).test(form.numDoc)) {
      setError(`El ${form.tipoDoc} debe contener exactamente ${largo} dígitos.`)
      return
    }
    const datos = {
      tipoDoc: form.tipoDoc,
      numDoc: form.numDoc,
      nombre: form.nombre,
      telefono: form.telefono,
      direccion: form.direccion,
      email: form.email,
    }
    setGuardando(true)
    try {
      if (editando === 'nuevo') await api.crearCliente(datos)
      else await api.actualizarCliente(editando.id, datos)
      setEditando(null)
      alCambiar()
    } catch (err) {
      setError(err.message)
    } finally {
      setGuardando(false)
    }
  }

  const eliminar = async () => {
    setErrorTabla('')
    try {
      await api.eliminarCliente(porEliminar.id)
      alCambiar()
    } catch (err) {
      setErrorTabla(err.message)
    } finally {
      setPorEliminar(null)
    }
  }

  const campo = (k) => ({ value: form[k], onChange: (e) => setForm({ ...form, [k]: e.target.value }) })

  return (
    <div className="flex-1 flex flex-col p-4 sm:p-6 space-y-4 overflow-y-auto">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-100 flex items-center space-x-2">
            <Users className="w-6 h-6 text-blue-400" />
            <span>Directorio y Registro de Clientes</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Administre datos de personas (DNI) y empresas (RUC) para facturación rápida.
          </p>
        </div>
        <button
          onClick={() => abrir('nuevo')}
          className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs rounded-xl shadow-lg shadow-blue-600/20 flex items-center space-x-2"
        >
          <UserPlus className="w-4 h-4" />
          <span>NUEVO CLIENTE</span>
        </button>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
      <div className="relative flex-1">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
        <input
          type="text"
          placeholder="Buscar cliente por nombre o número de DNI/RUC..."
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          className="w-full pl-10 pr-4 py-2.5 bg-slate-900 border border-slate-800 rounded-xl text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500"
        />
      </div>
      <ExportarTabla crear={(usuario) => reporteClientes(filtrados, busqueda, usuario)} deshabilitado={filtrados.length === 0} />
      </div>

      <Aviso alCerrar={() => setErrorTabla('')}>{errorTabla}</Aviso>

      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-x-auto shadow-xl">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-950 text-slate-400 uppercase font-semibold border-b border-slate-800">
            <tr>
              <th className="p-3.5">Documento</th>
              <th className="p-3.5">Nombre / Razón Social</th>
              <th className="p-3.5">Teléfono</th>
              <th className="p-3.5">Dirección</th>
              <th className="p-3.5">Correo Electrónico</th>
              <th className="p-3.5 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800 text-slate-300">
            {filtrados.length === 0 && (
              <tr>
                <td colSpan={6} className="p-4 text-center text-slate-500 italic">
                  No se encontraron clientes.
                </td>
              </tr>
            )}
            {filtrados.map((c) => (
              <tr key={c.id} className="hover:bg-slate-850/50 transition-colors">
                <td className="p-3.5 font-mono whitespace-nowrap">
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-bold border ${
                      c.tipoDoc === 'RUC'
                        ? 'bg-purple-500/10 text-purple-400 border-purple-500/20'
                        : 'bg-blue-500/10 text-blue-400 border-blue-500/20'
                    }`}
                  >
                    {c.tipoDoc}: {c.numDoc}
                  </span>
                </td>
                <td className="p-3.5 font-semibold text-slate-100">{c.nombre}</td>
                <td className="p-3.5 font-mono text-slate-400">{c.telefono || '-'}</td>
                <td className="p-3.5 text-slate-400">{c.direccion || '-'}</td>
                <td className="p-3.5 text-slate-400">{c.email || '-'}</td>
                <td className="p-3.5 text-right space-x-2 whitespace-nowrap">
                  <button
                    onClick={() => abrir(c)}
                    className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-blue-400"
                    title="Editar cliente"
                    aria-label={`Editar ${c.nombre}`}
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setPorEliminar(c)}
                    className="p-1.5 rounded bg-slate-800 hover:bg-rose-500/20 text-rose-400"
                    title="Eliminar cliente"
                    aria-label={`Eliminar ${c.nombre}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editando && (
        <Modal titulo={editando === 'nuevo' ? 'Registrar Nuevo Cliente' : 'Editar Cliente'} alCerrar={() => setEditando(null)}>
          <form onSubmit={guardar} className="p-4 space-y-3 text-xs">
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label htmlFor="tipoDoc" className="block text-slate-400 mb-1">
                  Tipo Doc.
                </label>
                <select id="tipoDoc" {...campo('tipoDoc')} className={claseInput}>
                  <option value="DNI">DNI (8 dgt)</option>
                  <option value="RUC">RUC (11 dgt)</option>
                </select>
              </div>
              <div className="col-span-2">
                <label htmlFor="numDoc" className="block text-slate-400 mb-1">
                  N° Documento
                </label>
                <div className="flex gap-2">
                  <input
                    id="numDoc"
                    type="text"
                    inputMode="numeric"
                    required
                    maxLength={form.tipoDoc === 'DNI' ? 8 : 11}
                    placeholder={form.tipoDoc === 'DNI' ? '8 dígitos...' : '11 dígitos...'}
                    value={form.numDoc}
                    onChange={(e) => setForm({ ...form, numDoc: e.target.value.replace(/\D/g, '') })}
                    className={`${claseInput} font-mono`}
                  />
                  <button
                    type="button"
                    onClick={consultarPadron}
                    disabled={consultando}
                    className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-blue-300 font-semibold whitespace-nowrap border border-slate-700"
                    title={`Consultar en ${form.tipoDoc === 'RUC' ? 'SUNAT' : 'RENIEC'}`}
                  >
                    {consultando ? 'Buscando…' : form.tipoDoc === 'RUC' ? 'SUNAT' : 'RENIEC'}
                  </button>
                </div>
              </div>
            </div>

            <Aviso tipo="ok" alCerrar={() => setInfoConsulta('')}>
              {infoConsulta}
            </Aviso>

            <div>
              <label htmlFor="nombreCliente" className="block text-slate-400 mb-1">
                Nombre Completo o Razón Social
              </label>
              <input id="nombreCliente" type="text" required maxLength={200} placeholder="Ej. Juan Pérez / Empresa S.A.C." {...campo('nombre')} className={claseInput} />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="telefono" className="block text-slate-400 mb-1">
                  Teléfono / Celular
                </label>
                <input id="telefono" type="tel" maxLength={20} placeholder="987654321" {...campo('telefono')} className={claseInput} />
              </div>
              <div>
                <label htmlFor="emailCliente" className="block text-slate-400 mb-1">
                  Correo Electrónico
                </label>
                <input id="emailCliente" type="email" maxLength={160} placeholder="cliente@correo.com" {...campo('email')} className={claseInput} />
              </div>
            </div>

            <div>
              <label htmlFor="direccion" className="block text-slate-400 mb-1">
                Dirección Fiscal / Domicilio
              </label>
              <input id="direccion" type="text" maxLength={250} placeholder="Av. Los Olivos 456, Lima" {...campo('direccion')} className={claseInput} />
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
                {guardando ? 'Guardando…' : 'Guardar Cliente'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {porEliminar && (
        <Modal titulo="Eliminar cliente" alCerrar={() => setPorEliminar(null)} ancho="max-w-sm">
          <div className="p-4 space-y-4 text-xs">
            <p className="text-slate-300">
              ¿Eliminar a <b>{porEliminar.nombre}</b> del directorio? Sus ventas anteriores se conservan.
            </p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setPorEliminar(null)} className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold">
                Cancelar
              </button>
              <button onClick={eliminar} className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold">
                Eliminar
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}

function reporteClientes(clientes, busqueda, usuario) {
  return reporte({
    titulo: 'Directorio de Clientes',
    archivo: 'Clientes',
    usuario,
    orientacion: 'landscape',
    secciones: [
      {
        titulo: busqueda.trim() ? `Clientes (búsqueda: "${busqueda.trim()}")` : 'Clientes',
        columnas: [
          col.texto('Tipo', 'tipoDoc', 32, 8),
          col.texto('N° documento', 'numDoc', 70, 16),
          col.texto('Nombre / Razón social', 'nombre', '*', 38),
          col.texto('Teléfono', 'telefono', 70, 14),
          col.texto('Dirección', 'direccion', '*', 36),
          col.texto('Correo electrónico', 'email', 130, 28),
        ],
        filas: clientes.map((c) => ({ ...c, telefono: c.telefono || '—', direccion: c.direccion || '—', email: c.email || '—' })),
        vacio: 'No se encontraron clientes.',
      },
    ],
  })
}
