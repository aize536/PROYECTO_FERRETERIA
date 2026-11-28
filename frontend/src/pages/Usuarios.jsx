import { useCallback, useEffect, useState } from 'react'
import { Edit3, KeyRound, Lock, Plus, Save, ShieldCheck, UserPlus, Users as IconoUsuarios } from 'lucide-react'
import { api } from '../api/cliente'
import Aviso from '../components/Aviso'
import ExportarTabla from '../components/ExportarTabla'
import Modal, { claseInput } from '../components/Modal'
import { useSesion } from '../context/Sesion'
import { col, reporte } from '../reportes/modelo'

export default function Usuarios() {
  const [pestana, setPestana] = useState('usuarios')
  const [usuarios, setUsuarios] = useState([])
  const [roles, setRoles] = useState([])
  const [modulos, setModulos] = useState([])
  const [error, setError] = useState('')

  const recargar = useCallback(() => {
    api.usuarios().then(setUsuarios).catch((e) => setError(e.message))
    api
      .roles()
      .then((d) => {
        setRoles(d.roles)
        setModulos(d.modulos)
      })
      .catch((e) => setError(e.message))
  }, [])

  useEffect(() => {
    recargar()
  }, [recargar])

  return (
    <div className="flex-1 flex flex-col p-4 sm:p-6 space-y-4 overflow-y-auto">
      <div>
        <h2 className="text-xl font-bold text-slate-100 flex items-center space-x-2">
          <ShieldCheck className="w-6 h-6 text-blue-400" />
          <span>Usuarios, Roles y Permisos</span>
        </h2>
        <p className="text-xs text-slate-400 mt-0.5">
          Cada usuario tiene un rol, y cada rol define a qué módulos puede entrar. Los cambios se aplican de inmediato.
        </p>
      </div>

      <div className="flex items-center gap-2 border-b border-slate-800">
        {[
          ['usuarios', 'Usuarios', IconoUsuarios],
          ['roles', 'Roles y permisos', Lock],
        ].map(([id, texto, Icono]) => (
          <button
            key={id}
            onClick={() => setPestana(id)}
            className={`px-4 py-2.5 font-bold text-xs border-b-2 flex items-center gap-2 ${
              pestana === id ? 'border-blue-500 text-blue-400 bg-blue-500/10' : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Icono className="w-4 h-4" /> {texto}
          </button>
        ))}
      </div>

      <Aviso alCerrar={() => setError('')}>{error}</Aviso>

      {pestana === 'usuarios' ? (
        <PestanaUsuarios usuarios={usuarios} roles={roles} alCambiar={recargar} />
      ) : (
        <PestanaRoles roles={roles} modulos={modulos} alCambiar={recargar} />
      )}
    </div>
  )
}

// ---------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------

function PestanaUsuarios({ usuarios, roles, alCambiar }) {
  const { usuario: yo } = useSesion()
  const [editando, setEditando] = useState(null) // null | 'nuevo' | user
  const [cambiandoClave, setCambiandoClave] = useState(null)
  const [form, setForm] = useState({})
  const [clave, setClave] = useState('')
  const [error, setError] = useState('')
  const [ok, setOk] = useState('')
  const [guardando, setGuardando] = useState(false)

  const abrir = (u) => {
    setError('')
    setForm(
      u === 'nuevo'
        ? { nombre: '', email: '', rolId: roles.find((r) => !r.accesoTotal)?.id ?? roles[0]?.id ?? '', activo: true, password: '' }
        : { nombre: u.nombre, email: u.email, rolId: u.rolId, activo: u.activo },
    )
    setEditando(u)
  }

  const guardar = async (e) => {
    e.preventDefault()
    setError('')
    setGuardando(true)
    try {
      const datos = { ...form, rolId: Number(form.rolId) }
      if (editando === 'nuevo') await api.crearUsuario(datos)
      else await api.actualizarUsuario(editando.id, { ...datos, password: '' })
      setEditando(null)
      alCambiar()
    } catch (err) {
      setError(err.message)
    } finally {
      setGuardando(false)
    }
  }

  const guardarClave = async (e) => {
    e.preventDefault()
    setError('')
    setGuardando(true)
    try {
      await api.cambiarPassword(cambiandoClave.id, clave)
      setOk(`Contraseña de ${cambiandoClave.nombre} actualizada.`)
      setCambiandoClave(null)
      setClave('')
    } catch (err) {
      setError(err.message)
    } finally {
      setGuardando(false)
    }
  }

  const campo = (k) => ({ value: form[k] ?? '', onChange: (e) => setForm({ ...form, [k]: e.target.value }) })
  const esYo = editando && editando !== 'nuevo' && editando.id === yo.id

  return (
    <>
      <div className="flex flex-wrap justify-between items-center gap-2">
        <Aviso tipo="ok" alCerrar={() => setOk('')}>
          {ok}
        </Aviso>
        <ExportarTabla className="ml-auto" crear={(usuario) => reporteUsuarios(usuarios, usuario)} deshabilitado={usuarios.length === 0} />
        <button
          onClick={() => abrir('nuevo')}
          className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs rounded-xl flex items-center gap-2"
        >
          <UserPlus className="w-4 h-4" /> NUEVO USUARIO
        </button>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-x-auto shadow-xl">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-950 text-slate-400 uppercase font-semibold border-b border-slate-800">
            <tr>
              <th className="p-3.5">Nombre</th>
              <th className="p-3.5">Correo</th>
              <th className="p-3.5">Rol</th>
              <th className="p-3.5">Estado</th>
              <th className="p-3.5 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800 text-slate-300">
            {usuarios.map((u) => (
              <tr key={u.id} className={`hover:bg-slate-850/50 ${u.activo ? '' : 'opacity-60'}`}>
                <td className="p-3.5 font-semibold text-slate-100">
                  {u.nombre} {u.id === yo.id && <span className="text-[10px] text-blue-400 font-normal">(usted)</span>}
                </td>
                <td className="p-3.5 font-mono text-slate-400">{u.email}</td>
                <td className="p-3.5">
                  <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-medium">{u.rol}</span>
                </td>
                <td className="p-3.5">
                  {u.activo ? (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                      Activo
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-700/40 text-slate-400 border border-slate-700">
                      Desactivado
                    </span>
                  )}
                </td>
                <td className="p-3.5 text-right space-x-2 whitespace-nowrap">
                  <button onClick={() => abrir(u)} className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-blue-400" aria-label={`Editar ${u.nombre}`}>
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => {
                      setError('')
                      setClave('')
                      setCambiandoClave(u)
                    }}
                    className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-amber-400"
                    aria-label={`Cambiar contraseña de ${u.nombre}`}
                  >
                    <KeyRound className="w-4 h-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editando && (
        <Modal titulo={editando === 'nuevo' ? 'Nuevo usuario' : 'Editar usuario'} alCerrar={() => setEditando(null)}>
          <form onSubmit={guardar} className="p-4 space-y-3 text-xs">
            <div>
              <label htmlFor="nombreUsuario" className="block text-slate-400 mb-1">
                Nombre completo
              </label>
              <input id="nombreUsuario" required maxLength={120} {...campo('nombre')} className={claseInput} />
            </div>
            <div>
              <label htmlFor="emailUsuario" className="block text-slate-400 mb-1">
                Correo (usuario de acceso)
              </label>
              <input id="emailUsuario" type="email" required maxLength={160} {...campo('email')} className={claseInput} />
            </div>
            <div>
              <label htmlFor="rolUsuario" className="block text-slate-400 mb-1">
                Rol
              </label>
              <select id="rolUsuario" {...campo('rolId')} disabled={esYo} className={claseInput}>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.nombre}
                  </option>
                ))}
              </select>
            </div>
            {editando === 'nuevo' ? (
              <div>
                <label htmlFor="claveNueva" className="block text-slate-400 mb-1">
                  Contraseña inicial (mínimo 8 caracteres)
                </label>
                <input id="claveNueva" type="password" required minLength={8} maxLength={72} autoComplete="new-password" {...campo('password')} className={claseInput} />
              </div>
            ) : (
              <label className="flex items-center gap-2 text-slate-300">
                <input
                  type="checkbox"
                  checked={form.activo}
                  disabled={esYo}
                  onChange={(e) => setForm({ ...form, activo: e.target.checked })}
                  className="accent-blue-500"
                />
                Usuario activo (si se desactiva, no podrá iniciar sesión)
              </label>
            )}
            {esYo && <p className="text-[11px] text-slate-500">No puede cambiar su propio rol ni desactivarse.</p>}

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

      {cambiandoClave && (
        <Modal titulo={`Cambiar contraseña · ${cambiandoClave.nombre}`} alCerrar={() => setCambiandoClave(null)} ancho="max-w-sm">
          <form onSubmit={guardarClave} className="p-4 space-y-3 text-xs">
            <label htmlFor="claveCambio" className="block text-slate-400">
              Nueva contraseña (mínimo 8 caracteres)
            </label>
            <input
              id="claveCambio"
              type="password"
              required
              minLength={8}
              maxLength={72}
              autoComplete="new-password"
              value={clave}
              onChange={(e) => setClave(e.target.value)}
              className={claseInput}
            />
            <Aviso>{error}</Aviso>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCambiandoClave(null)} className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold">
                Cancelar
              </button>
              <button type="submit" disabled={guardando} className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-semibold">
                Cambiar
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}

// ---------------------------------------------------------------------
// Roles and permissions
// ---------------------------------------------------------------------

function PestanaRoles({ roles, modulos, alCambiar }) {
  const [creando, setCreando] = useState(false)

  return (
    <>
      <div className="flex justify-end">
        <button
          onClick={() => setCreando(true)}
          className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs rounded-xl flex items-center gap-2"
        >
          <Plus className="w-4 h-4" /> NUEVO ROL
        </button>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {creando && (
          <TarjetaRol
            rol={{ id: null, nombre: '', descripcion: '', accesoTotal: false, modulos: ['dashboard'], usuarios: 0 }}
            modulos={modulos}
            alGuardar={() => {
              setCreando(false)
              alCambiar()
            }}
            alCancelar={() => setCreando(false)}
          />
        )}
        {roles.map((r) => (
          <TarjetaRol key={r.id} rol={r} modulos={modulos} alGuardar={alCambiar} />
        ))}
      </div>
    </>
  )
}

function TarjetaRol({ rol, modulos, alGuardar, alCancelar }) {
  const { refrescarUsuario } = useSesion()
  const [nombre, setNombre] = useState(rol.nombre)
  const [descripcion, setDescripcion] = useState(rol.descripcion)
  const [marcados, setMarcados] = useState(() => new Set(rol.modulos))
  const [error, setError] = useState('')
  const [ok, setOk] = useState('')
  const [guardando, setGuardando] = useState(false)

  const alternar = (codigo) =>
    setMarcados((prev) => {
      const s = new Set(prev)
      if (s.has(codigo)) s.delete(codigo)
      else s.add(codigo)
      return s
    })

  const guardar = async () => {
    setError('')
    setOk('')
    setGuardando(true)
    const datos = { nombre, descripcion, modulos: [...marcados] }
    try {
      if (rol.id) await api.actualizarRol(rol.id, datos)
      else await api.crearRol(datos)
      setOk('Permisos guardados.')
      await refrescarUsuario()
      alGuardar()
    } catch (err) {
      setError(err.message)
    } finally {
      setGuardando(false)
    }
  }

  const bloqueado = rol.accesoTotal

  return (
    <section className={`p-4 rounded-xl border space-y-3 text-xs ${bloqueado ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-900 border-slate-700'}`}>
      <div className="space-y-1.5">
        {bloqueado ? (
          <h3 className="text-sm font-bold text-slate-100 flex items-center gap-1.5">
            <Lock className="w-4 h-4 text-slate-500" /> {rol.nombre}
          </h3>
        ) : (
          <input
            aria-label="Nombre del rol"
            value={nombre}
            maxLength={40}
            placeholder="Nombre del rol"
            onChange={(e) => setNombre(e.target.value)}
            className={`${claseInput} font-bold text-sm`}
          />
        )}
        {bloqueado ? (
          <p className="text-slate-400">{rol.descripcion}</p>
        ) : (
          <input
            aria-label="Descripción del rol"
            value={descripcion}
            maxLength={200}
            placeholder="Descripción (opcional)"
            onChange={(e) => setDescripcion(e.target.value)}
            className={claseInput}
          />
        )}
        <p className="text-[11px] text-slate-500">
          {rol.usuarios} usuario{rol.usuarios === 1 ? '' : 's'} activo{rol.usuarios === 1 ? '' : 's'}
          {bloqueado && ' · acceso total, no editable'}
        </p>
      </div>

      <fieldset className="space-y-1.5">
        <legend className="text-[11px] font-semibold text-slate-400 mb-1">Módulos a los que accede</legend>
        {modulos.map((m) => (
          <label
            key={m.codigo}
            className={`flex items-center gap-2 px-2 py-1.5 rounded-lg ${bloqueado ? '' : 'hover:bg-slate-800 cursor-pointer'} ${
              marcados.has(m.codigo) ? 'text-slate-100' : 'text-slate-500'
            }`}
          >
            <input
              type="checkbox"
              checked={bloqueado || marcados.has(m.codigo)}
              disabled={bloqueado}
              onChange={() => alternar(m.codigo)}
              className="accent-blue-500"
            />
            {m.nombre}
          </label>
        ))}
      </fieldset>

      <Aviso>{error}</Aviso>
      <Aviso tipo="ok">{ok}</Aviso>

      {!bloqueado && (
        <div className="flex justify-end gap-2">
          {alCancelar && (
            <button onClick={alCancelar} className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold">
              Cancelar
            </button>
          )}
          <button
            onClick={guardar}
            disabled={guardando}
            className="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-semibold flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" /> {guardando ? 'Guardando…' : rol.id ? 'Guardar permisos' : 'Crear rol'}
          </button>
        </div>
      )}
    </section>
  )
}

function reporteUsuarios(usuarios, usuario) {
  return reporte({
    titulo: 'Usuarios del Sistema',
    archivo: 'Usuarios',
    usuario,
    secciones: [
      {
        titulo: 'Usuarios registrados',
        columnas: [
          col.texto('Nombre', 'nombre', '*', 30),
          col.texto('Correo', 'email', '*', 32),
          col.texto('Rol', 'rol', 90, 20),
          col.texto('Estado', 'estado', 60, 14),
        ],
        filas: usuarios.map((u) => ({ ...u, estado: u.activo ? 'Activo' : 'Desactivado' })),
        vacio: 'No hay usuarios.',
      },
    ],
  })
}
