# Fierro & Herramientas S.A.C. — POS y Control de Inventario

Sistema de punto de venta para una ferretería: ventas con boleta o factura en soles o dólares,
promociones (2x1, porcentajes, montos), pago mixto, anulación de ventas con devolución de stock,
inventario con kardex e ingresos por lote, clientes (DNI/RUC), reportes y control de acceso por roles.

```
PROYECTO_FERRETERIA/
├── frontend/   React 19 + Vite + Tailwind CSS 4 (Bun)
├── backend/    API REST en Go: llama a las funciones de la base, sin SQL propio
├── database/   PostgreSQL: esquema, funciones fn_* y datos iniciales
└── docs/       instalación, manual de usuario y decisiones de diseño
```

## Empezar

Toda la documentación está en **[docs/](docs/README.md)**:

| Documento | Para quién |
|---|---|
| [1. Base de datos](docs/instalacion/01-base-de-datos.md) · [2. Backend](docs/instalacion/02-backend.md) · [3. Frontend](docs/instalacion/03-frontend.md) | Quien instala o desarrolla |
| [Manual de usuario](docs/manual-usuario.md) | Personal de la tienda (administrador y vendedores) |
| [Decisiones de diseño](docs/decisiones.md) | Quien quiere entender por qué funciona así |

Arranque rápido (PowerShell, con Docker Desktop encendido):

```powershell
cd database;  docker compose up -d;  cd ..
cd backend;   Copy-Item .env.example .env;  go run ./cmd/api
# en otra ventana:
cd frontend;  bun install;  bun dev
```

Abra <http://127.0.0.1:5173>.

| Usuario de prueba | Contraseña | Rol |
|---|---|---|
| `admin@ferreteria.pe` | `123456` | Administrador (todo) |
| `vendedor@ferreteria.pe` | `123456` | Vendedor (Dashboard, Punto de Venta, Clientes) |

## Pruebas

- Reglas de negocio de la venta: `cd backend; go test ./...`
- Revisión del frontend: `cd frontend; bun run lint`

## Lo que queda fuera (por ahora)

- Facturación electrónica real ante SUNAT (XML firmado vía OSE/PSE) y **notas de crédito** para
  anular comprobantes de más de 7 días.
- Tipo de cambio automático desde SUNAT (hoy se registra a mano).
- Descuento manual del vendedor en caja (requeriría un permiso propio).
- Inventario por lote con PEPS/FIFO (hoy: costo promedio ponderado; ver [D-03](docs/decisiones.md#d-03--mismo-producto-lote-más-caro-costo-promedio-ponderado-y-un-solo-precio-de-venta)).
- Cantidades fraccionadas (2,5 m de cable) y recuperación de contraseña por correo.
