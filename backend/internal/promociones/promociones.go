// Package promociones manages product offers: percentage discounts,
// fixed amount per unit and "buy N pay M" (2x1, 3x2).
package promociones

import (
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5/pgxpool"

	"ferreteria/backend/internal/plataforma"
)

// Promotion types.
const (
	Porcentaje = "PORCENTAJE"
	Monto      = "MONTO"
	LlevaPaga  = "LLEVA_PAGA"
)

// Handler exposes the promotion endpoints.
type Handler struct{ db *pgxpool.Pool }

// NuevoHandler builds the handler.
func NuevoHandler(db *pgxpool.Pool) *Handler { return &Handler{db: db} }

// Promocion is a promotion as shown in the admin screen (fn_promociones_listar).
type Promocion struct {
	ID          int64              `json:"id"`
	Nombre      string             `json:"nombre"`
	Tipo        string             `json:"tipo"`
	ProductoID  *int64             `json:"productoId"`
	Producto    *string            `json:"producto"`
	CategoriaID *int16             `json:"categoriaId"`
	Categoria   *string            `json:"categoria"`
	Porcentaje  *plataforma.Dinero `json:"porcentaje"` // 10.00 = 10 %
	Monto       *plataforma.Dinero `json:"monto"`
	Moneda      *string            `json:"moneda"` // currency of "monto" (the product's)
	Lleva       *int16             `json:"lleva"`
	Paga        *int16             `json:"paga"`
	FechaInicio string             `json:"fechaInicio"`
	FechaFin    *string            `json:"fechaFin"`
	Activo      bool               `json:"activo"`
	Vigente     bool               `json:"vigente"`
}

// Datos is the payload to create or edit a promotion.
type Datos struct {
	Nombre      string             `json:"nombre"`
	Tipo        string             `json:"tipo"`
	ProductoID  *int64             `json:"productoId"`
	CategoriaID *int16             `json:"categoriaId"`
	Porcentaje  *plataforma.Dinero `json:"porcentaje"`
	Monto       *plataforma.Dinero `json:"monto"`
	Lleva       *int16             `json:"lleva"`
	Paga        *int16             `json:"paga"`
	FechaInicio string             `json:"fechaInicio"`
	FechaFin    *string            `json:"fechaFin"`
	Activo      bool               `json:"activo"`
}

func (d *Datos) validar() error {
	d.Nombre = strings.TrimSpace(d.Nombre)
	if d.Nombre == "" || utf8.RuneCountInString(d.Nombre) > 100 {
		return plataforma.Invalido("El nombre es obligatorio (máximo 100 caracteres)")
	}
	if (d.ProductoID == nil) == (d.CategoriaID == nil) {
		return plataforma.Invalido("Elija un producto o una categoría (solo uno)")
	}
	// Keep only the fields of the chosen type.
	switch d.Tipo {
	case Porcentaje:
		if d.Porcentaje == nil || *d.Porcentaje <= 0 || *d.Porcentaje >= 100_00 {
			return plataforma.Invalido("El porcentaje debe estar entre 0.01 y 99.99")
		}
		d.Monto, d.Lleva, d.Paga = nil, nil, nil
	case Monto:
		if d.ProductoID == nil {
			return plataforma.Invalido("El descuento por monto solo se aplica a un producto concreto")
		}
		if d.Monto == nil || *d.Monto <= 0 {
			return plataforma.Invalido("El monto de descuento debe ser mayor a cero")
		}
		d.Porcentaje, d.Lleva, d.Paga = nil, nil, nil
	case LlevaPaga:
		if d.Lleva == nil || d.Paga == nil || *d.Lleva < 2 || *d.Paga < 1 || *d.Paga >= *d.Lleva || *d.Lleva > 100 {
			return plataforma.Invalido("Indique cuántas unidades lleva y cuántas paga (por ejemplo 2 y 1)")
		}
		d.Porcentaje, d.Monto = nil, nil
	default:
		return plataforma.Invalido("Tipo de promoción inválido")
	}
	if _, err := time.Parse(time.DateOnly, d.FechaInicio); err != nil {
		return plataforma.Invalido("Fecha de inicio inválida")
	}
	if d.FechaFin != nil && *d.FechaFin == "" {
		d.FechaFin = nil
	}
	if d.FechaFin != nil {
		if _, err := time.Parse(time.DateOnly, *d.FechaFin); err != nil || *d.FechaFin < d.FechaInicio {
			return plataforma.Invalido("La fecha de fin debe ser igual o posterior a la de inicio")
		}
	}
	return nil
}

// Listar returns every promotion; ?vigentes=1 returns only those in force.
func (h *Handler) Listar(w http.ResponseWriter, r *http.Request) {
	soloVigentes := r.URL.Query().Get("vigentes") == "1"
	lista, err := plataforma.Lista[Promocion](r.Context(), h.db, "fn_promociones_listar", soloVigentes)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	plataforma.ResponderJSON(w, http.StatusOK, lista)
}

// Crear registers a promotion.
func (h *Handler) Crear(w http.ResponseWriter, r *http.Request) {
	h.guardar(w, r, nil, http.StatusCreated)
}

// Actualizar edits a promotion.
func (h *Handler) Actualizar(w http.ResponseWriter, r *http.Request) {
	id, err := plataforma.ParamID(r, "id")
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	h.guardar(w, r, &id, http.StatusOK)
}

func (h *Handler) guardar(w http.ResponseWriter, r *http.Request, id *int64, estado int) {
	var d Datos
	if err := plataforma.LeerJSON(r, &d); err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	if err := d.validar(); err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	nuevoID, err := plataforma.Valor[int64](r.Context(), h.db, "fn_promocion_guardar",
		id, d.Nombre, d.Tipo, d.ProductoID, d.CategoriaID, d.Porcentaje, d.Monto, d.Lleva, d.Paga,
		d.FechaInicio, d.FechaFin, d.Activo)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	plataforma.ResponderJSON(w, estado, map[string]int64{"id": nuevoID})
}
