// Package catalogos exposes the reference lists (categories, units,
// currencies and payment methods).
package catalogos

import (
	"net/http"

	"github.com/jackc/pgx/v5/pgxpool"

	"ferreteria/backend/internal/plataforma"
)

// Handler exposes the catalog endpoint.
type Handler struct{ db *pgxpool.Pool }

// NuevoHandler builds the catalog handler.
func NuevoHandler(db *pgxpool.Pool) *Handler { return &Handler{db: db} }

// Categoria is a product category.
type Categoria struct {
	ID     int16  `json:"id"`
	Nombre string `json:"nombre"`
}

// Unidad is a unit of measure.
type Unidad struct {
	ID          int16  `json:"id"`
	Nombre      string `json:"nombre"`
	Abreviatura string `json:"abreviatura"`
}

// Moneda is a supported currency.
type Moneda struct {
	Codigo  string `json:"codigo"`
	Nombre  string `json:"nombre"`
	Simbolo string `json:"simbolo"`
}

// MetodoPago is a payment method.
type MetodoPago struct {
	Codigo             string `json:"codigo"`
	Nombre             string `json:"nombre"`
	PermiteVuelto      bool   `json:"permiteVuelto"`
	RequiereReferencia bool   `json:"requiereReferencia"`
}

// Listar returns every catalog in one call.
func (h *Handler) Listar(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	categorias, err := plataforma.Lista[Categoria](ctx, h.db, "fn_categorias_listar")
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	unidades, err := plataforma.Lista[Unidad](ctx, h.db, "fn_unidades_listar")
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	monedas, err := plataforma.Lista[Moneda](ctx, h.db, "fn_monedas_listar")
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	metodos, err := plataforma.Lista[MetodoPago](ctx, h.db, "fn_metodos_pago_listar")
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	plataforma.ResponderJSON(w, http.StatusOK, map[string]any{
		"categorias": categorias, "unidades": unidades, "monedas": monedas, "metodosPago": metodos,
	})
}
