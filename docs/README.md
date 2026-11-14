# Documentación — POS Fierro & Herramientas S.A.C.

## Para levantar el proyecto (en este orden)

1. [Base de datos (PostgreSQL)](instalacion/01-base-de-datos.md): Docker o PostgreSQL nativo,
   scripts, catálogo de funciones `fn_*`, respaldo.
2. [Backend (Go)](instalacion/02-backend.md): configuración `.env`, ejecución, pruebas,
   estructura y API.
3. [Frontend (React + Vite)](instalacion/03-frontend.md): ejecución con Bun o npm, estructura y
   publicación.

Resumen rápido (Windows, PowerShell, con Docker encendido):

```powershell
cd database;  docker compose up -d;  cd ..
cd backend;   Copy-Item .env.example .env;  go run ./cmd/api      # deje esta ventana abierta
# en otra ventana de PowerShell:
cd frontend;  bun install;  bun dev
```

Luego abra <http://127.0.0.1:5173> e ingrese con `admin@ferreteria.pe` / `123456`.

## Para usar el sistema

- [Manual de usuario](manual-usuario.md): vender, cobrar, anular, inventario, reportes,
  usuarios y permisos. Incluye capturas de pantalla (`manual/img/`).

## Para entender el diseño

- [Decisiones de diseño](decisiones.md): funciones en la base de datos, anulación en lugar de
  eliminación, lotes y costo promedio, monedas, promociones, pagos y permisos.
