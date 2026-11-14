// Package dashboard returns the at-a-glance figures of the home screen.
package dashboard

import (
	"net/http"

	"github.com/jackc/pgx/v5/pgxpool"

	"ferreteria/backend/internal/plataforma"
	"ferreteria/backend/internal/reportes"
	"ferreteria/backend/internal/tipocambio"
)

// Handler exposes the dashboard endpoint.
type Handler struct{ db *pgxpool.Pool }

// NuevoHandler builds the handler.
func NuevoHandler(db *pgxpool.Pool) *Handler { return &Handler{db: db} }

// Cifras is a count and an amount in soles.
type Cifras struct {
	Ventas int64             `json:"ventas"`
	Total  plataforma.Dinero `json:"total"`
}

// Dia is the total sold on one day, in soles (fn_dashboard_por_dia).
type Dia struct {
	Fecha  string            `json:"fecha"`
	Ventas int64             `json:"ventas"`
	Total  plataforma.Dinero `json:"total"`
}

type hoy struct {
	Ventas    int64
	Total     plataforma.Dinero
	MisVentas int64
	MisTotal  plataforma.Dinero
}

type alertas struct {
	StockCritico        int64
	PromocionesVigentes int64
}

// Obtener returns today's figures, the last 7 days and alerts.
func (h *Handler) Obtener(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	usuario := plataforma.SesionDe(ctx).UsuarioID

	cifras, err := plataforma.Uno[hoy](ctx, h.db, "Sin datos", "fn_dashboard_hoy", usuario)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	semana, err := plataforma.Lista[Dia](ctx, h.db, "fn_dashboard_por_dia", 7)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	avisos, err := plataforma.Uno[alertas](ctx, h.db, "Sin datos", "fn_dashboard_alertas")
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	desde, hasta := "", ""
	if len(semana) > 0 {
		desde, hasta = semana[0].Fecha, semana[len(semana)-1].Fecha
	}
	top, err := plataforma.Lista[reportes.TopProducto](ctx, h.db, "fn_reporte_top_productos", desde, hasta, 5)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	vigente, err := tipocambio.BuscarVigente(ctx, h.db)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}

	plataforma.ResponderJSON(w, http.StatusOK, map[string]any{
		"hoy":                 Cifras{Ventas: cifras.Ventas, Total: cifras.Total},
		"misVentasHoy":        Cifras{Ventas: cifras.MisVentas, Total: cifras.MisTotal},
		"ultimos7Dias":        semana,
		"topProductos":        top,
		"stockCritico":        avisos.StockCritico,
		"promocionesVigentes": avisos.PromocionesVigentes,
		"tipoCambio":          vigente,
	})
}
