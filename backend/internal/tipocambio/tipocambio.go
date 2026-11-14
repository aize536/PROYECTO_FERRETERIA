// Package tipocambio manages the daily USD/PEN exchange rate.
package tipocambio

import (
	"context"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"ferreteria/backend/internal/plataforma"
)

// Handler exposes the exchange-rate endpoints.
type Handler struct{ db *pgxpool.Pool }

// NuevoHandler builds the handler.
func NuevoHandler(db *pgxpool.Pool) *Handler { return &Handler{db: db} }

// Registro is the rate of one day (fn_tipos_cambio_listar).
type Registro struct {
	Fecha  string                `json:"fecha"`
	Compra plataforma.TipoCambio `json:"compra"`
	Venta  plataforma.TipoCambio `json:"venta"`
}

// Vigente is the rate that applies today (fn_tipo_cambio_vigente): the most
// recent one up to today.
type Vigente struct {
	Fecha   string                `json:"fecha"`
	Compra  plataforma.TipoCambio `json:"compra"`
	Venta   plataforma.TipoCambio `json:"venta"`
	EsDeHoy bool                  `json:"esDeHoy"`
}

// BuscarVigente returns the rate in force today, or nil if none exists.
func BuscarVigente(ctx context.Context, db plataforma.Consultor) (*Vigente, error) {
	return plataforma.Opcional[Vigente](ctx, db, "fn_tipo_cambio_vigente")
}

// ObtenerVigente answers with the rate in force (null if none).
func (h *Handler) ObtenerVigente(w http.ResponseWriter, r *http.Request) {
	v, err := BuscarVigente(r.Context(), h.db)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	plataforma.ResponderJSON(w, http.StatusOK, v)
}

// Listar returns the last 60 registered days.
func (h *Handler) Listar(w http.ResponseWriter, r *http.Request) {
	lista, err := plataforma.Lista[Registro](r.Context(), h.db, "fn_tipos_cambio_listar", 60)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	plataforma.ResponderJSON(w, http.StatusOK, lista)
}

// Guardar registers or corrects the rate of a day (PUT /tipo-cambio/{fecha}).
// The range and date rules are enforced by fn_tipo_cambio_guardar.
func (h *Handler) Guardar(w http.ResponseWriter, r *http.Request) {
	fecha := chi.URLParam(r, "fecha")
	if _, err := time.Parse(time.DateOnly, fecha); err != nil {
		plataforma.ResponderError(w, r, plataforma.Invalido("Fecha inválida (AAAA-MM-DD)"))
		return
	}
	var d struct {
		Compra plataforma.TipoCambio `json:"compra"`
		Venta  plataforma.TipoCambio `json:"venta"`
	}
	if err := plataforma.LeerJSON(r, &d); err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	usuario := plataforma.SesionDe(r.Context()).UsuarioID
	if err := plataforma.Ejecutar(r.Context(), h.db, "fn_tipo_cambio_guardar", fecha, d.Compra, d.Venta, usuario); err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	plataforma.ResponderJSON(w, http.StatusOK, Registro{Fecha: fecha, Compra: d.Compra, Venta: d.Venta})
}
