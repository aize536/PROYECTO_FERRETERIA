import { useCallback, useEffect, useState } from 'react'
import { api } from './api/cliente'
import Aviso from './components/Aviso'
import BarraLateral from './components/BarraLateral'
import { useSesion } from './context/Sesion'
import Clientes from './pages/Clientes'
import Dashboard from './pages/Dashboard'
import HistorialVentas from './pages/HistorialVentas'
import Inventario from './pages/Inventario'
import Login from './pages/Login'
import Promociones from './pages/Promociones'
import PuntoVenta from './pages/PuntoVenta'
import Reportes from './pages/Reportes'
import TipoCambio from './pages/TipoCambio'
import Usuarios from './pages/Usuarios'
import { MODULOS } from './utils/modulos'

export default function App() {
  const { usuario, cargando } = useSesion()

  if (cargando) {
    return <div className="h-full flex items-center justify-center text-slate-400 text-sm">Cargando…</div>
  }
  return usuario ? <Sistema /> : <Login />
}

function Sistema() {
  const { usuario, puede } = useSesion()
  const permitidos = MODULOS.filter((m) => puede(m.id)).map((m) => m.id)

  const [vistaElegida, setVista] = useState(permitidos[0])
  // If the admin removed access to the current module, fall back to the first allowed one.
  const vista = permitidos.includes(vistaElegida) ? vistaElegida : permitidos[0]

  const [productos, setProductos] = useState([])
  const [clientes, setClientes] = useState([])
  const [catalogos, setCatalogos] = useState({ categorias: [], unidades: [], monedas: [], metodosPago: [] })
  const [error, setError] = useState('')

  const veProductos = puede('pos') || puede('inventario') || puede('promociones')
  const veClientes = puede('pos') || puede('clientes')

  const recargarProductos = useCallback(
    () => veProductos && api.productos().then(setProductos).catch((e) => setError(e.message)),
    [veProductos],
  )
  const recargarClientes = useCallback(
    () => veClientes && api.clientes().then(setClientes).catch((e) => setError(e.message)),
    [veClientes],
  )

  useEffect(() => {
    api.catalogos().then(setCatalogos).catch((e) => setError(e.message))
    recargarProductos()
    recargarClientes()
  }, [recargarProductos, recargarClientes])

  if (permitidos.length === 0) {
    return (
      <div className="h-full flex items-center justify-center p-6">
        <Aviso>
          {usuario.nombre}, su rol «{usuario.rol}» no tiene módulos asignados. Pida acceso al administrador.
        </Aviso>
      </div>
    )
  }

  return (
    <div className="flex h-screen bg-slate-950 text-slate-100 overflow-hidden">
      <BarraLateral vista={vista} setVista={setVista} />

      <main className="flex-1 flex flex-col h-full bg-slate-950 overflow-hidden">
        {error && (
          <div className="p-3 print:hidden">
            <Aviso alCerrar={() => setError('')}>{error}</Aviso>
          </div>
        )}

        {vista === 'dashboard' && <Dashboard irA={setVista} />}
        {vista === 'pos' && (
          <PuntoVenta
            productos={productos}
            clientes={clientes}
            catalogos={catalogos}
            alVender={recargarProductos}
            irAClientes={puede('clientes') ? () => setVista('clientes') : null}
          />
        )}
        {vista === 'ventas' && <HistorialVentas />}
        {vista === 'clientes' && <Clientes clientes={clientes} alCambiar={recargarClientes} />}
        {vista === 'inventario' && (
          <Inventario productos={productos} catalogos={catalogos} alCambiar={recargarProductos} />
        )}
        {vista === 'promociones' && <Promociones productos={productos} catalogos={catalogos} />}
        {vista === 'reportes' && <Reportes />}
        {vista === 'tipo_cambio' && <TipoCambio />}
        {vista === 'usuarios' && <Usuarios />}
      </main>
    </div>
  )
}
