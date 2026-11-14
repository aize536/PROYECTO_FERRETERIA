// Package productos manages the product catalog.
package productos

import (
	"net/http"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"

	"ferreteria/backend/internal/plataforma"
)

// Handler exposes the product endpoints.
type Handler struct{ db *pgxpool.Pool }

// NuevoHandler builds the product handler.
func NuevoHandler(db *pgxpool.Pool) *Handler { return &Handler{db: db} }

// Producto is the product view returned by the API (fn_productos_listar).
type Producto struct {
	ID          int64             `json:"id"`
	Nombre      string            `json:"nombre"`
	CategoriaID int16             `json:"categoriaId"`
	Categoria   string            `json:"categoria"`
	UnidadID    int16             `json:"unidadId"`
	Unidad      string            `json:"unidad"`
	Abreviatura string            `json:"abreviatura"`
	Moneda      string            `json:"moneda"`
	Precio      plataforma.Dinero `json:"precio"`
	Costo       plataforma.Dinero `json:"costo"`
	Stock       int32             `json:"stock"`
	StockMinimo int32             `json:"stockMinimo"`
	Icono       string            `json:"icono"`
	Activo      bool              `json:"activo"`
}

// Datos is the payload to create or update a product.
type Datos struct {
	Nombre      string            `json:"nombre"`
	CategoriaID int16             `json:"categoriaId"`
	UnidadID    int16             `json:"unidadId"`
	Moneda      string            `json:"moneda"`
	Precio      plataforma.Dinero `json:"precio"`
	Costo       plataforma.Dinero `json:"costo"`
	Stock       int32             `json:"stock"`
	StockMinimo int32             `json:"stockMinimo"`
	Icono       string            `json:"icono"`
	Activo      bool              `json:"activo"`
}

func (d *Datos) validar() error {
	d.Nombre = strings.TrimSpace(d.Nombre)
	d.Icono = strings.TrimSpace(d.Icono)
	switch {
	case d.Nombre == "" || len([]rune(d.Nombre)) > 150:
		return plataforma.Invalido("El nombre es obligatorio (máximo 150 caracteres)")
	case d.CategoriaID <= 0:
		return plataforma.Invalido("Seleccione una categoría")
	case d.UnidadID <= 0:
		return plataforma.Invalido("Seleccione una unidad de medida")
	case !plataforma.MonedaValida(d.Moneda):
		return plataforma.Invalido("La moneda debe ser PEN o USD")
	case d.Precio <= 0:
		return plataforma.Invalido("El precio de venta debe ser mayor a cero")
	case d.Costo < 0:
		return plataforma.Invalido("El costo no puede ser negativo")
	case d.Stock < 0:
		return plataforma.Invalido("El stock no puede ser negativo")
	case d.StockMinimo < 0:
		return plataforma.Invalido("El stock mínimo no puede ser negativo")
	}
	if d.Icono == "" {
		d.Icono = "📦"
	}
	return nil
}

// Listar returns every product (active and inactive).
func (h *Handler) Listar(w http.ResponseWriter, r *http.Request) {
	lista, err := plataforma.Lista[Producto](r.Context(), h.db, "fn_productos_listar", nil)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	plataforma.ResponderJSON(w, http.StatusOK, lista)
}

// Crear registers a new product (its stock becomes the INICIAL kardex movement).
func (h *Handler) Crear(w http.ResponseWriter, r *http.Request) {
	var d Datos
	if err := plataforma.LeerJSON(r, &d); err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	if err := d.validar(); err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	usuario := plataforma.SesionDe(r.Context()).UsuarioID
	id, err := plataforma.Valor[int64](r.Context(), h.db, "fn_producto_crear",
		d.Nombre, d.CategoriaID, d.UnidadID, d.Moneda, d.Precio, d.Costo, d.Stock, d.StockMinimo, d.Icono, d.Activo, usuario)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	h.responderProducto(w, r, id, http.StatusCreated)
}

// Actualizar edits a product. Price/cost changes go to the price history and
// stock changes to the kardex as an adjustment (done by the database function).
func (h *Handler) Actualizar(w http.ResponseWriter, r *http.Request) {
	id, err := plataforma.ParamID(r, "id")
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	var d Datos
	if err := plataforma.LeerJSON(r, &d); err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	if err := d.validar(); err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	usuario := plataforma.SesionDe(r.Context()).UsuarioID
	if err := plataforma.Ejecutar(r.Context(), h.db, "fn_producto_actualizar",
		id, d.Nombre, d.CategoriaID, d.UnidadID, d.Moneda, d.Precio, d.Costo, d.Stock, d.StockMinimo, d.Icono, d.Activo, usuario); err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	h.responderProducto(w, r, id, http.StatusOK)
}

// CambiarEstado toggles whether the product is offered for sale.
func (h *Handler) CambiarEstado(w http.ResponseWriter, r *http.Request) {
	id, err := plataforma.ParamID(r, "id")
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	if err := plataforma.Ejecutar(r.Context(), h.db, "fn_producto_cambiar_estado", id); err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	h.responderProducto(w, r, id, http.StatusOK)
}

func (h *Handler) responderProducto(w http.ResponseWriter, r *http.Request, id int64, estado int) {
	p, err := plataforma.Uno[Producto](r.Context(), h.db, "Producto no encontrado", "fn_productos_listar", id)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	plataforma.ResponderJSON(w, estado, p)
}
