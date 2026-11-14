import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api, configurarExpiracion, guardarToken, leerToken } from '../api/cliente'

const SesionContext = createContext(null)

export function ProveedorSesion({ children }) {
  const [usuario, setUsuario] = useState(null)
  const [cargando, setCargando] = useState(() => Boolean(leerToken()))

  const cerrarSesion = useCallback(() => {
    guardarToken(null)
    setUsuario(null)
  }, [])

  useEffect(() => {
    configurarExpiracion(cerrarSesion)
    if (!leerToken()) return
    api
      .yo()
      .then(setUsuario)
      .catch(() => guardarToken(null))
      .finally(() => setCargando(false))
  }, [cerrarSesion])

  const iniciarSesion = useCallback(async (email, password, recordar) => {
    const { token, usuario } = await api.login(email, password)
    guardarToken(token, recordar)
    setUsuario(usuario)
  }, [])

  // Re-reads role and permissions (e.g. after the admin edits roles).
  const refrescarUsuario = useCallback(() => api.yo().then(setUsuario), [])

  const valor = useMemo(
    () => ({
      usuario,
      cargando,
      // The backend enforces permissions; this only hides what the user cannot open.
      puede: (modulo) => Boolean(usuario?.permisos?.includes(modulo)),
      iniciarSesion,
      cerrarSesion,
      refrescarUsuario,
    }),
    [usuario, cargando, iniciarSesion, cerrarSesion, refrescarUsuario],
  )

  return <SesionContext.Provider value={valor}>{children}</SesionContext.Provider>
}

export const useSesion = () => useContext(SesionContext)
