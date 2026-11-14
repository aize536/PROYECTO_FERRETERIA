# 2. Levantar el backend (API en Go)

> Requiere la base de datos encendida ([paso 1](01-base-de-datos.md)).
> Siguiente: [3. Frontend](03-frontend.md) · Índice: [docs/README.md](../README.md)

## Requisitos

- **Go 1.25 o superior**: <https://go.dev/dl/> (verifique con `go version`).
- La base de datos `ferreteria` funcionando.

## Configuración (`.env`)

El backend lee su configuración del archivo `backend/.env` (no se sube al repositorio porque
contiene secretos). Créelo a partir del ejemplo:

```powershell
cd backend
Copy-Item .env.example .env
notepad .env
```

| Variable | Ejemplo | Para qué |
|---|---|---|
| `HTTP_ADDR` | `127.0.0.1:8080` | Dirección y puerto donde escucha la API |
| `DATABASE_URL` | `postgres://ferreteria:ferreteria_dev@127.0.0.1:5432/ferreteria?sslmode=disable` | Conexión a PostgreSQL |
| `JWT_SECRET` | (texto aleatorio de 64 caracteres) | Firma de las sesiones. **Mínimo 32 caracteres** |

Para generar un `JWT_SECRET` seguro en PowerShell:

```powershell
-join ((1..64) | ForEach-Object { '{0:x}' -f (Get-Random -Maximum 16) })
```

## Ejecutar

```powershell
cd backend
go run ./cmd/api
```

La primera vez descarga las dependencias. Cuando muestre `API escuchando direccion=http://127.0.0.1:8080`,
compruebe en el navegador: <http://127.0.0.1:8080/api/salud> → `{"estado":"ok"}`.

Para detenerlo: `Ctrl + C`.

### Compilar un ejecutable

```powershell
go build -o bin\api.exe .\cmd\api
.\bin\api.exe
```

El `.exe` incluye la zona horaria de Lima, así que funciona en cualquier PC con Windows. Necesita
el archivo `.env` en la carpeta desde donde se ejecuta.

### Pruebas

```powershell
go test ./...
```

Ejecutan las reglas de negocio de la venta: IGV, conversión de moneda, promociones (2x1,
porcentaje, monto), reglas fiscales (factura con RUC, boleta mayor a S/ 700) y pagos mixtos con
vuelto.

## Cómo está organizado

```
backend/
├── cmd/api/main.go          arranque y rutas (qué módulo da acceso a cada ruta)
└── internal/
    ├── plataforma/          infraestructura común
    │   ├── bd.go            llamadas a las funciones fn_* (Lista, Uno, Valor, Ejecutar)
    │   ├── dinero.go        montos en céntimos y tipo de cambio (sin errores de redondeo)
    │   ├── sesion.go        JWT, carga de permisos y control de acceso por módulo
    │   ├── http.go          respuestas JSON y traducción de errores
    │   └── config.go        lectura del .env
    ├── auth/                inicio de sesión
    ├── usuarios/            usuarios, roles y permisos
    ├── catalogos/           categorías, unidades, monedas, métodos de pago
    ├── tipocambio/          tipo de cambio diario
    ├── productos/           productos
    ├── promociones/         promociones
    ├── clientes/            clientes
    ├── inventario/          ingresos de mercadería, kardex, historial de precios
    ├── ventas/
    │   ├── reglas.go        reglas de negocio puras (con pruebas en reglas_test.go)
    │   └── ventas.go        cotizar, registrar, historial, anular
    ├── reportes/            reportes y exportación CSV
    └── dashboard/           cifras del panel principal
```

### El backend no escribe SQL

Cada capa tiene una responsabilidad:

1. **Handler** (Go): lee la solicitud, valida el formato y verifica el permiso.
2. **Reglas** (Go, solo en ventas): calculan precios, promociones, IGV y pagos. Son funciones
   puras con pruebas automáticas.
3. **Función de base de datos** (`fn_*`): lee o guarda los datos y aplica las reglas de integridad
   (plazos, duplicados, stock).

Ejemplo real, `internal/productos/productos.go`:

```go
lista, err := plataforma.Lista[Producto](r.Context(), h.db, "fn_productos_listar", nil)
```

`plataforma.Lista` arma `SELECT * FROM fn_productos_listar($1)` con parámetros (sin concatenar
texto, así que no hay riesgo de inyección SQL) y llena la lista de `Producto` **por posición de
columna**. Por eso los campos del `struct` deben ir en el mismo orden que el `RETURNS TABLE` de la
función.

### Agregar un endpoint nuevo (receta)

1. Cree la función en el script SQL que corresponda (`database/init/0X_fn_*.sql`).
2. Reinicie la base desde cero para que se cree (ver paso 1).
3. En Go, defina un `struct` con los campos en el mismo orden que el `RETURNS TABLE`.
4. Llame con `plataforma.Lista`, `Uno`, `Valor` o `Ejecutar`.
5. Registre la ruta en `cmd/api/main.go` con el permiso del módulo: `r.With(permiso(inv)).Get(...)`.

## API

Todas las rutas (salvo login y salud) requieren `Authorization: Bearer <token>`. Entre corchetes,
el módulo que da acceso (basta uno).

| Método | Ruta | Acceso |
|---|---|---|
| POST | `/api/auth/login` | público |
| GET | `/api/auth/yo` · `/api/catalogos` · `/api/tipo-cambio/vigente` | cualquier sesión |
| GET | `/api/dashboard` | [dashboard] |
| GET | `/api/productos` | [pos, inventario, promociones] |
| POST, PUT, PATCH | `/api/productos`, `/api/productos/{id}`, `/api/productos/{id}/estado` | [inventario] |
| GET | `/api/productos/{id}/kardex` | [inventario] |
| GET, POST | `/api/inventario/ingresos` | [inventario] |
| GET | `/api/promociones` (`?vigentes=1`) | [pos, promociones] |
| POST, PUT | `/api/promociones`, `/api/promociones/{id}` | [promociones] |
| GET | `/api/clientes` | [pos, clientes] |
| POST, PUT, DELETE | `/api/clientes`, `/api/clientes/{id}` | [clientes] |
| POST | `/api/ventas/cotizacion` · `/api/ventas` | [pos] |
| GET | `/api/ventas/{id}` | [pos, ventas, reportes] |
| GET | `/api/ventas?desde=&hasta=&estado=&q=` | [ventas] |
| POST | `/api/ventas/{id}/anulacion` | [ventas] |
| GET | `/api/reportes/ventas` · `/ventas.csv` · `/inventario` · `/top` | [reportes] |
| GET, PUT | `/api/tipo-cambio`, `/api/tipo-cambio/{fecha}` | [tipo_cambio] |
| GET, POST, PUT | `/api/usuarios`, `/api/usuarios/{id}`, `/api/usuarios/{id}/password` | [usuarios] |
| GET, POST, PUT | `/api/roles`, `/api/roles/{id}` | [usuarios] |

Errores: siempre `{"error": "mensaje para el usuario"}` con el código HTTP correspondiente.

## Problemas frecuentes

| Síntoma | Causa y solución |
|---|---|
| `falta la variable DATABASE_URL` | No existe `backend/.env` o se ejecutó desde otra carpeta. Ejecute desde `backend/`. |
| `JWT_SECRET debe tener al menos 32 caracteres` | Genere uno con el comando de arriba. |
| `no se pudo conectar a PostgreSQL` | La base no está encendida o el `DATABASE_URL` no coincide (puerto, usuario, contraseña). |
| `bind: Solo se permite un uso de cada dirección de socket` | El puerto 8080 está ocupado. Cierre el otro proceso o cambie `HTTP_ADDR` (y el proxy del frontend en `vite.config.js`). |
| Error 500 «Error interno del servidor» | El detalle real aparece en la consola del backend. Casi siempre es una función SQL que cambió de columnas sin actualizar el `struct` de Go, o una base sin reiniciar tras cambiar un script. |
