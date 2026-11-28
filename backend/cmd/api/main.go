// Command api starts the HTTP API of the Fierro & Herramientas POS.
package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"
	_ "time/tzdata" // embeds the time zone database (America/Lima) in the binary

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/jackc/pgx/v5/pgxpool"

	"ferreteria/backend/internal/auth"
	"ferreteria/backend/internal/catalogos"
	"ferreteria/backend/internal/clientes"
	"ferreteria/backend/internal/dashboard"
	"ferreteria/backend/internal/inventario"
	"ferreteria/backend/internal/plataforma"
	"ferreteria/backend/internal/productos"
	"ferreteria/backend/internal/promociones"
	"ferreteria/backend/internal/reportes"
	"ferreteria/backend/internal/tipocambio"
	"ferreteria/backend/internal/usuarios"
	"ferreteria/backend/internal/ventas"
)

func main() {
	if err := ejecutar(); err != nil {
		slog.Error("el servidor se detuvo", "error", err)
		os.Exit(1)
	}
}

func ejecutar() error {
	// Patrón Singleton: configuración global única y thread-safe.
	cfg, err := plataforma.ObtenerConfiguracion()
	if err != nil {
		return err
	}

	ctx, cancelar := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancelar()

	// Patrón Singleton: instancia única del pool de conexiones a PostgreSQL.
	dbPool, err := plataforma.GetInstance(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer dbPool.Close()
	if err := dbPool.Ping(ctx); err != nil {
		return errors.New("no se pudo conectar a PostgreSQL: " + err.Error())
	}
	db := dbPool.Pool()
	slog.Info("pool de PostgreSQL inicializado (Singleton)",
		"maxConns", dbPool.MaxConns(), "minConns", dbPool.MinConns(), "igv", cfg.TasaIGV, "moneda", cfg.MonedaPorDefecto)

	srv := &http.Server{
		Addr:              cfg.DireccionHTTP,
		Handler:           rutas(db, plataforma.NuevoAcceso(db, cfg.JWTSecreto, cfg.JWTDuracion)),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
	}

	errServidor := make(chan error, 1)
	go func() {
		slog.Info("API escuchando", "direccion", "http://"+cfg.DireccionHTTP)
		errServidor <- srv.ListenAndServe()
	}()

	select {
	case err := <-errServidor:
		return err
	case <-ctx.Done():
		slog.Info("apagando el servidor...")
		apagado, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		return srv.Shutdown(apagado)
	}
}

func rutas(db *pgxpool.Pool, acceso *plataforma.Acceso) http.Handler {
	r := chi.NewRouter()
	r.Use(middleware.RequestID, middleware.Logger, middleware.Recoverer)

	authH := auth.NuevoHandler(db, acceso)
	catalogosH := catalogos.NuevoHandler(db)
	dashboardH := dashboard.NuevoHandler(db)
	inventarioH := inventario.NuevoHandler(db)
	productosH := productos.NuevoHandler(db)
	promocionesH := promociones.NuevoHandler(db)
	clientesH := clientes.NuevoHandler(db)
	ventasH := ventas.NuevoHandler(db)
	reportesH := reportes.NuevoHandler(db)
	tipoCambioH := tipocambio.NuevoHandler(db)
	usuariosH := usuarios.NuevoHandler(db)

	// permiso is shorthand for "the session can open at least one of these modules".
	permiso := plataforma.RequierePermiso
	const (
		dash  = plataforma.ModDashboard
		pos   = plataforma.ModPOS
		ven   = plataforma.ModVentas
		cli   = plataforma.ModClientes
		inv   = plataforma.ModInventario
		promo = plataforma.ModPromociones
		rep   = plataforma.ModReportes
		tc    = plataforma.ModTipoCambio
		usu   = plataforma.ModUsuarios
	)

	r.Route("/api", func(r chi.Router) {
		r.Get("/salud", func(w http.ResponseWriter, _ *http.Request) {
			plataforma.ResponderJSON(w, http.StatusOK, map[string]string{"estado": "ok"})
		})
		r.Post("/auth/login", authH.Login)

		r.Group(func(r chi.Router) {
			r.Use(acceso.RequiereSesion)

			// Any authenticated user.
			r.Get("/auth/yo", authH.Yo)
			r.Get("/catalogos", catalogosH.Listar)
			r.Get("/tipo-cambio/vigente", tipoCambioH.ObtenerVigente)

			r.With(permiso(dash)).Get("/dashboard", dashboardH.Obtener)

			r.With(permiso(pos, inv, promo)).Get("/productos", productosH.Listar)
			r.With(permiso(inv)).Post("/productos", productosH.Crear)
			r.With(permiso(inv)).Put("/productos/{id}", productosH.Actualizar)
			r.With(permiso(inv)).Patch("/productos/{id}/estado", productosH.CambiarEstado)
			r.With(permiso(inv)).Get("/productos/{id}/kardex", inventarioH.Kardex)
			r.With(permiso(inv)).Get("/inventario/ingresos", inventarioH.ListarIngresos)
			r.With(permiso(inv)).Post("/inventario/ingresos", inventarioH.RegistrarIngreso)

			r.With(permiso(pos, promo)).Get("/promociones", promocionesH.Listar)
			r.With(permiso(promo)).Post("/promociones", promocionesH.Crear)
			r.With(permiso(promo)).Put("/promociones/{id}", promocionesH.Actualizar)

			r.With(permiso(pos, cli)).Get("/clientes", clientesH.Listar)
			r.With(permiso(pos, cli)).Get("/clientes/consulta/{tipoDoc}/{numDoc}", clientesH.ConsultarDocumento)
			r.With(permiso(cli)).Post("/clientes", clientesH.Crear)
			r.With(permiso(cli)).Put("/clientes/{id}", clientesH.Actualizar)
			r.With(permiso(cli)).Delete("/clientes/{id}", clientesH.Eliminar)

			r.With(permiso(pos)).Post("/ventas/cotizacion", ventasH.Cotizar)
			r.With(permiso(pos)).Post("/ventas", ventasH.Registrar)
			r.With(permiso(ven)).Get("/ventas/auditoria", ventasH.Auditoria)
			r.With(permiso(pos, ven, rep)).Get("/ventas/{id}", ventasH.Obtener)
			r.With(permiso(ven)).Get("/ventas", ventasH.Listar)
			r.With(permiso(ven)).Post("/ventas/{id}/anulacion", ventasH.Anular)

			r.Group(func(r chi.Router) {
				r.Use(permiso(rep))
				r.Get("/reportes/ventas", reportesH.Ventas)
				r.Get("/reportes/ventas.csv", reportesH.VentasCSV)
				r.Get("/reportes/inventario", reportesH.Inventario)
				r.Get("/reportes/top", reportesH.Top)
				r.Get("/reportes/ventas-producto", reportesH.VentasProducto())
				r.Get("/reportes/ventas-categoria", reportesH.VentasCategoria())
				r.Get("/reportes/ventas-vendedor", reportesH.VentasVendedor())
				r.Get("/reportes/ventas-diarias", reportesH.VentasDiarias())
				r.Get("/reportes/ventas-anuladas", reportesH.VentasAnuladas())
				r.Get("/reportes/inventario-valorizado", reportesH.InventarioValorizado)
				r.Get("/reportes/descuentos-promocion", reportesH.DescuentosPromocion())
			})

			r.With(permiso(tc)).Get("/tipo-cambio", tipoCambioH.Listar)
			r.With(permiso(tc)).Put("/tipo-cambio/{fecha}", tipoCambioH.Guardar)

			r.Group(func(r chi.Router) {
				r.Use(permiso(usu))
				r.Get("/usuarios", usuariosH.ListarUsuarios)
				r.Post("/usuarios", usuariosH.CrearUsuario)
				r.Put("/usuarios/{id}", usuariosH.ActualizarUsuario)
				r.Put("/usuarios/{id}/password", usuariosH.CambiarPassword)
				r.Get("/roles", usuariosH.ListarRoles)
				r.Post("/roles", usuariosH.CrearRol)
				r.Put("/roles/{id}", usuariosH.ActualizarRol)
			})
		})
	})
	return r
}
