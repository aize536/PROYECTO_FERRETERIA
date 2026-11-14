# 3. Levantar el frontend (React + Vite)

> Requiere el backend encendido ([paso 2](02-backend.md)).
> Índice: [docs/README.md](../README.md) · Manual: [manual de usuario](../manual-usuario.md)

## Requisitos

- **Bun 1.3 o superior** (recomendado): en PowerShell, `powershell -c "irm bun.sh/install.ps1 | iex"`.
  Verifique con `bun --version`.
- Alternativa: **Node.js 20 o superior** con `npm` (los comandos equivalentes están abajo).

## Ejecutar en desarrollo

```powershell
cd frontend
bun install      # solo la primera vez (o cuando cambie package.json)
bun dev
```

Abra la dirección que muestra la terminal, normalmente <http://127.0.0.1:5173>, e ingrese con un
usuario de prueba (`admin@ferreteria.pe` / `123456`).

> Si el puerto 5173 está ocupado, Vite usa el siguiente libre (5174, 5175…) y lo indica en la
> terminal. Para fijar uno: `bun run dev -- --port 5180 --strictPort`.

**No hace falta configurar CORS ni la URL de la API.** Vite reenvía todo lo que empieza por `/api`
al backend en `http://127.0.0.1:8080` (ver `vite.config.js`). Si cambió el puerto del backend,
cámbielo también ahí.

| Con Bun | Con npm | Para qué |
|---|---|---|
| `bun install` | `npm install` | Instalar dependencias |
| `bun dev` | `npm run dev` | Servidor de desarrollo con recarga automática |
| `bun run build` | `npm run build` | Compilar para producción en `dist/` |
| `bun run preview` | `npm run preview` | Probar la versión compilada |
| `bun run lint` | `npm run lint` | Revisar el código (oxlint) |

## Cómo está organizado

```
frontend/src/
├── main.jsx                 punto de entrada
├── App.jsx                  sesión, carga de datos y navegación según permisos
├── index.css                Tailwind CSS y estilos de impresión (comprobante y reportes)
├── api/cliente.js           todas las llamadas a la API (con el token de sesión)
├── context/Sesion.jsx       usuario conectado y sus permisos: puede('inventario')
├── utils/
│   ├── formato.js           dinero, fechas de Lima, conversión de moneda
│   └── modulos.js           módulos del menú (deben coincidir con la tabla "modulos")
├── components/
│   ├── BarraLateral.jsx     menú (solo muestra lo que el rol puede abrir)
│   ├── Comprobante.jsx      boleta/factura imprimible (con marca de agua si está anulada)
│   ├── ModalCobro.jsx       cobro con pago mixto
│   ├── ModalIngreso.jsx     ingreso de mercadería (lotes)
│   ├── ModalKardex.jsx      kardex e historial de precios
│   ├── Modal.jsx, Aviso.jsx piezas comunes
└── pages/                   una pantalla por módulo
    ├── Login, Dashboard, PuntoVenta, HistorialVentas, Clientes,
    ├── Inventario, Promociones, Reportes, TipoCambio, Usuarios
```

El frontend **no calcula precios por su cuenta**: el carrito se cotiza en el backend
(`POST /api/ventas/cotizacion`) para que lo que se ve sea exactamente lo que se cobra. Ocultar un
menú es solo comodidad: quien hace cumplir los permisos es el backend.

## Publicar en un servidor (producción)

1. `bun run build` genera la carpeta `frontend/dist/` (archivos estáticos).
2. Sirva `dist/` con un servidor web y reenvíe `/api` al backend. Ejemplo con Nginx:

   ```nginx
   server {
       listen 80;
       root /var/www/ferreteria/dist;
       location /api/ { proxy_pass http://127.0.0.1:8080; }
       location /     { try_files $uri /index.html; }
   }
   ```

3. Use HTTPS en producción y cambie las contraseñas de los usuarios de prueba.

## Problemas frecuentes

| Síntoma | Causa y solución |
|---|---|
| «No se pudo conectar con el servidor. ¿Está encendido el backend?» | El backend no está corriendo o escucha en otro puerto distinto al de `vite.config.js`. |
| Me saca al inicio de sesión de repente | La sesión dura 12 horas, o el administrador desactivó su usuario. Vuelva a ingresar. |
| `bun: command not found` | Cierre y abra PowerShell tras instalar Bun, o use los comandos de npm. |
| Cambié código y no se ve | Vite recarga solo; si no, `Ctrl + F5`. Tras cambiar dependencias: `bun install`. |
| Al imprimir sale la pantalla oscura | Use el botón **Imprimir** del comprobante o del reporte (imprime solo esa zona, en blanco). |
