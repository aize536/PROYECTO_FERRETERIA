import {
  BarChart3,
  DollarSign,
  History,
  LayoutDashboard,
  Package,
  ShieldCheck,
  ShoppingCart,
  Tag,
  Users,
} from 'lucide-react'

// Every module of the system, in menu order. The code matches table "modulos".
export const MODULOS = [
  { id: 'dashboard', texto: 'Dashboard', Icono: LayoutDashboard },
  { id: 'pos', texto: 'Punto de Venta (POS)', Icono: ShoppingCart },
  { id: 'ventas', texto: 'Historial de Ventas', Icono: History },
  { id: 'clientes', texto: 'Clientes', Icono: Users },
  { id: 'inventario', texto: 'Inventario y Kardex', Icono: Package },
  { id: 'promociones', texto: 'Promociones', Icono: Tag },
  { id: 'reportes', texto: 'Reportes & Exportación', Icono: BarChart3 },
  { id: 'tipo_cambio', texto: 'Tipo de Cambio', Icono: DollarSign },
  { id: 'usuarios', texto: 'Usuarios y Permisos', Icono: ShieldCheck },
]
