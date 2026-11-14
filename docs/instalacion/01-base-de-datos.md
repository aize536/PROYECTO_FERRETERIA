# 1. Levantar la base de datos (PostgreSQL)

> Primer paso. El backend no arranca sin la base de datos.
> Siguiente: [2. Backend](02-backend.md) · Índice: [docs/README.md](../README.md)

## Requisitos

Use **una** de estas dos opciones:

| Opción | Qué instalar | Recomendada para |
|---|---|---|
| A. Docker | [Docker Desktop](https://www.docker.com/products/docker-desktop/) | Desarrollo: un comando y listo |
| B. PostgreSQL nativo | [PostgreSQL 16 o superior](https://www.postgresql.org/download/windows/) (incluye `psql` y pgAdmin) | PCs sin Docker o donde ya existe PostgreSQL |

## Qué contiene `database/`

```
database/
├── docker-compose.yml        contenedor PostgreSQL 18 para desarrollo
└── init/                     scripts; se ejecutan EN ORDEN (por nombre)
    ├── 01_esquema.sql        tablas, claves foráneas, índices y restricciones
    ├── 02_fn_comunes.sql     utilidades: fecha de Lima, conversión a soles, errores
    ├── 03_fn_seguridad.sql   sesión, usuarios, roles y permisos
    ├── 04_fn_catalogos.sql   categorías, unidades, monedas, métodos de pago, tipo de cambio
    ├── 05_fn_productos.sql   productos, historial de precios, promociones
    ├── 06_fn_clientes.sql    clientes
    ├── 07_fn_inventario.sql  ingresos de mercadería (lotes) y kardex
    ├── 08_fn_ventas.sql      registro, consulta, historial y anulación de ventas
    ├── 09_fn_reportes.sql    reportes y dashboard
    └── 90_datos_iniciales.sql usuarios de prueba, catálogos, productos, ventas de ejemplo
```

**Toda la lógica de acceso a datos está en funciones `fn_*`.** El backend no escribe consultas
sobre las tablas: solo llama a estas funciones (ver el [catálogo](#catálogo-de-funciones)).

---

## Opción A — Docker (recomendada)

1. Abra **Docker Desktop** y espere a que diga *Engine running*.
2. En PowerShell, desde la carpeta del proyecto:

   ```powershell
   cd database
   docker compose up -d
   ```

3. Compruebe que cargó sin errores (la primera vez tarda unos segundos):

   ```powershell
   docker logs ferreteria-postgres 2>&1 | Select-String "ERROR"
   ```

   Si no imprime nada, todo está bien. Para verificar los datos:

   ```powershell
   docker exec ferreteria-postgres psql -U ferreteria -d ferreteria -c "SELECT count(*) FROM productos;"
   ```

   Debe responder `12`.

**Datos de conexión** (para pgAdmin, DBeaver o el backend):

| Dato | Valor |
|---|---|
| Servidor | `127.0.0.1` |
| Puerto | `5432` |
| Base de datos | `ferreteria` |
| Usuario | `ferreteria` |
| Contraseña | `ferreteria_dev` |

### Comandos útiles con Docker

| Para… | Comando (en `database/`) |
|---|---|
| Detener (conserva los datos) | `docker compose stop` |
| Volver a encender | `docker compose start` |
| **Reiniciar desde cero** (borra todo y vuelve a ejecutar los scripts) | `docker compose down -v` y luego `docker compose up -d` |
| Abrir una consola SQL | `docker exec -it ferreteria-postgres psql -U ferreteria -d ferreteria` |

> Los scripts de `init/` solo se ejecutan cuando el volumen está vacío. **Si modifica un script,
> tiene que reiniciar desde cero** para que se aplique.

---

## Opción B — PostgreSQL instalado en Windows

1. Abra PowerShell y asegúrese de que `psql` esté en el PATH (`psql --version`). Si no lo está,
   agregue `C:\Program Files\PostgreSQL\18\bin` (o la versión que tenga) a la variable PATH.
2. **Muy importante en Windows:** indique que los archivos están en UTF-8; si no, las tildes y la
   «ñ» se guardan mal:

   ```powershell
   $env:PGCLIENTENCODING = "UTF8"
   ```

3. Cree el usuario, la base y la extensión `pgcrypto` (esto pide la contraseña del superusuario
   `postgres` que eligió al instalar):

   ```powershell
   psql -U postgres -c "CREATE USER ferreteria WITH PASSWORD 'ferreteria_dev';"
   psql -U postgres -c "CREATE DATABASE ferreteria OWNER ferreteria ENCODING 'UTF8' TEMPLATE template0;"
   psql -U postgres -d ferreteria -c "CREATE EXTENSION IF NOT EXISTS pgcrypto;"
   ```

4. Ejecute todos los scripts **en orden** (desde la carpeta del proyecto):

   ```powershell
   Get-ChildItem database\init\*.sql | Sort-Object Name | ForEach-Object {
       Write-Host "Ejecutando $($_.Name)"
       psql -U ferreteria -d ferreteria -v ON_ERROR_STOP=1 -f $_.FullName
   }
   ```

   Si un script falla, el proceso se detiene y muestra el error.

5. Para **reiniciar desde cero**:

   ```powershell
   psql -U postgres -c "DROP DATABASE ferreteria;"
   ```

   y repita los pasos 3 y 4.

---

## Usuarios de prueba

| Correo | Contraseña | Rol |
|---|---|---|
| `admin@ferreteria.pe` | `123456` | Administrador (acceso total) |
| `vendedor@ferreteria.pe` | `123456` | Vendedor (Dashboard, Punto de Venta, Clientes) |

Las contraseñas se guardan cifradas con bcrypt. **En un entorno real cámbielas** desde el módulo
*Usuarios y Permisos*.

## Respaldo y restauración

```powershell
# Respaldo (Docker)
docker exec ferreteria-postgres pg_dump -U ferreteria -d ferreteria -Fc -f /tmp/respaldo.dump
docker cp ferreteria-postgres:/tmp/respaldo.dump .\respaldo_ferreteria.dump

# Restauración sobre una base vacía (Docker)
docker cp .\respaldo_ferreteria.dump ferreteria-postgres:/tmp/respaldo.dump
docker exec ferreteria-postgres pg_restore -U ferreteria -d ferreteria --clean /tmp/respaldo.dump
```

Con PostgreSQL nativo: `pg_dump -U ferreteria -d ferreteria -Fc -f respaldo_ferreteria.dump`.

---

## Modelo de datos (resumen)

| Grupo | Tablas |
|---|---|
| Seguridad | `usuarios`, `roles`, `modulos`, `rol_modulo` |
| Monedas | `monedas`, `tipos_cambio` |
| Catálogo | `categorias`, `unidades_medida`, `productos`, `historial_precios` |
| Promociones | `promociones` |
| Clientes | `clientes` |
| Inventario | `ingresos`, `ingreso_detalle`, `movimientos_inventario` (kardex) |
| Ventas | `series_comprobante`, `ventas`, `venta_detalle`, `metodos_pago`, `venta_pago` |

Reglas de diseño: toda relación es una clave foránea con su regla de borrado; los montos son
`NUMERIC(12,2)`; los precios incluyen IGV; nada con historia se borra (clientes, productos y
usuarios se desactivan; las ventas se **anulan**).

## Catálogo de funciones

Convención: las funciones que fallan por una regla de negocio lanzan un error con código propio, y
el backend lo convierte en respuesta HTTP con el mensaje tal cual:

| Código | Significado | HTTP |
|---|---|---|
| `FE400` | Dato inválido o regla incumplida | 400 |
| `FE404` | No encontrado | 404 |
| `FE409` | Conflicto (duplicado, ya anulado, sin stock) | 409 |

| Archivo | Funciones |
|---|---|
| 02 comunes | `fn_error`, `fn_hoy_lima`, `fn_inicio_dia_lima`, `fn_a_soles` |
| 03 seguridad | `fn_sesion_cargar`, `fn_usuario_credenciales`, `fn_usuarios_listar`, `fn_usuario_crear`, `fn_usuario_actualizar`, `fn_usuario_cambiar_password`, `fn_modulos_listar`, `fn_roles_listar`, `fn_rol_guardar` |
| 04 catálogos | `fn_categorias_listar`, `fn_unidades_listar`, `fn_monedas_listar`, `fn_metodos_pago_listar`, `fn_tipo_cambio_vigente`, `fn_tipos_cambio_listar`, `fn_tipo_cambio_guardar` |
| 05 productos | `fn_kardex_registrar`, `fn_productos_listar`, `fn_producto_crear`, `fn_producto_actualizar`, `fn_producto_cambiar_estado`, `fn_historial_precios`, `fn_promocion_vigente`, `fn_promociones_listar`, `fn_promocion_guardar`, `fn_promociones_aplicables` |
| 06 clientes | `fn_clientes_listar`, `fn_cliente_crear`, `fn_cliente_actualizar`, `fn_cliente_desactivar` |
| 07 inventario | `fn_ingreso_registrar`, `fn_ingresos_listar`, `fn_kardex_producto` |
| 08 ventas | `fn_plazo_anulacion_dias`, `fn_venta_productos`, `fn_venta_registrar`, `fn_venta_obtener`, `fn_venta_detalle`, `fn_venta_pagos`, `fn_ventas_listar`, `fn_venta_anular` |
| 09 reportes | `fn_reporte_ventas`, `fn_reporte_por_metodo`, `fn_reporte_inventario`, `fn_reporte_stock_critico`, `fn_reporte_top_productos`, `fn_reporte_top_clientes`, `fn_dashboard_hoy`, `fn_dashboard_por_dia`, `fn_dashboard_alertas` |

Ejemplos para probar en la consola SQL:

```sql
SELECT * FROM fn_tipo_cambio_vigente();
SELECT * FROM fn_kardex_producto(1);
SELECT * FROM fn_ventas_listar('2026-11-01', '2026-11-30', NULL, '');
SELECT * FROM fn_reporte_ventas('2026-11-01', '2026-11-30');
```

## Problemas frecuentes

| Síntoma | Causa y solución |
|---|---|
| `docker: error during connect` | Docker Desktop no está encendido. Ábralo y espere a *Engine running*. |
| `port is already allocated` (5432) | Ya hay otro PostgreSQL en ese puerto. Deténgalo, o cambie en `docker-compose.yml` `"127.0.0.1:5433:5432"` y use el puerto 5433 en el `.env` del backend. |
| Tildes y «ñ» se ven como `Ã©` o `�` | Se ejecutaron los scripts sin `$env:PGCLIENTENCODING = "UTF8"`. Reinicie la base desde cero y repita. |
| `permission denied to create extension "pgcrypto"` | La extensión debe crearla el superusuario `postgres` (paso 3 de la opción B). |
| Cambié un script y no se aplica | Con Docker, los scripts solo corren con el volumen vacío: `docker compose down -v` y `docker compose up -d`. |
