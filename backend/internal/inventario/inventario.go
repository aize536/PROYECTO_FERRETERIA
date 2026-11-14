// Package inventario handles merchandise intake (lots), the kardex and the
// price history. Cost is valued with the weighted average method, computed
// by fn_ingreso_registrar.
package inventario

import (
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5/pgxpool"

	"ferreteria/backend/internal/plataforma"
	"ferreteria/backend/internal/reportes"
)

// Handler exposes the inventory endpoints (module "inventario").
type Handler struct{ db *pgxpool.Pool }

// NuevoHandler builds the handler.
func NuevoHandler(db *pgxpool.Pool) *Handler { return &Handler{db: db} }

// LineaIngreso is one lot of a merchandise intake. Cost and the optional
// new sale price are in the product's currency.
type LineaIngreso struct {
	ProductoID       int64              `json:"productoId"`
	Cantidad         int32              `json:"cantidad"`
	CostoUnitario    plataforma.Dinero  `json:"costoUnitario"`
	Lote             string             `json:"lote"`
	PrecioVentaNuevo *plataforma.Dinero `json:"precioVentaNuevo"`
}

// SolicitudIngreso is the payload of POST /inventario/ingresos.
type SolicitudIngreso struct {
	Proveedor   string         `json:"proveedor"`
	Documento   string         `json:"documento"`
	Observacion string         `json:"observacion"`
	Lineas      []LineaIngreso `json:"lineas"`
}

func (s *SolicitudIngreso) validar() error {
	s.Proveedor = strings.TrimSpace(s.Proveedor)
	s.Documento = strings.TrimSpace(s.Documento)
	s.Observacion = strings.TrimSpace(s.Observacion)
	switch {
	case s.Proveedor == "" || utf8.RuneCountInString(s.Proveedor) > 150:
		return plataforma.Invalido("Indique el proveedor (máximo 150 caracteres)")
	case utf8.RuneCountInString(s.Documento) > 40:
		return plataforma.Invalido("El documento del proveedor es demasiado largo")
	case utf8.RuneCountInString(s.Observacion) > 250:
		return plataforma.Invalido("La observación es demasiado larga")
	case len(s.Lineas) == 0 || len(s.Lineas) > 200:
		return plataforma.Invalido("El ingreso debe tener entre 1 y 200 productos")
	}
	for i := range s.Lineas {
		l := &s.Lineas[i]
		l.Lote = strings.TrimSpace(l.Lote)
		if l.ProductoID <= 0 || l.Cantidad <= 0 {
			return plataforma.Invalido("Cada lote necesita un producto y una cantidad mayor a cero")
		}
		if l.CostoUnitario < 0 {
			return plataforma.Invalido("El costo unitario no puede ser negativo")
		}
		if l.PrecioVentaNuevo != nil && *l.PrecioVentaNuevo <= 0 {
			return plataforma.Invalido("El nuevo precio de venta debe ser mayor a cero")
		}
		if utf8.RuneCountInString(l.Lote) > 40 {
			return plataforma.Invalido("El código de lote es demasiado largo")
		}
	}
	return nil
}

// RegistrarIngreso stores an intake: stock up, weighted average cost,
// optional new sale price, price history and kardex.
func (h *Handler) RegistrarIngreso(w http.ResponseWriter, r *http.Request) {
	var s SolicitudIngreso
	if err := plataforma.LeerJSON(r, &s); err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	if err := s.validar(); err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	usuario := plataforma.SesionDe(r.Context()).UsuarioID
	id, err := plataforma.Valor[int64](r.Context(), h.db, "fn_ingreso_registrar",
		s.Proveedor, s.Documento, s.Observacion, usuario, s.Lineas)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	plataforma.ResponderJSON(w, http.StatusCreated, map[string]int64{"id": id})
}

// Ingreso is one intake in the list (fn_ingresos_listar).
type Ingreso struct {
	ID          int64     `json:"id"`
	Fecha       time.Time `json:"fecha"`
	Proveedor   string    `json:"proveedor"`
	Documento   string    `json:"documento"`
	Observacion string    `json:"observacion"`
	Usuario     string    `json:"usuario"`
	Productos   string    `json:"productos"`
	Unidades    int64     `json:"unidades"`
}

// ListarIngresos returns the intakes of a date range (?desde=&hasta=).
func (h *Handler) ListarIngresos(w http.ResponseWriter, r *http.Request) {
	desde, hasta, err := reportes.Rango(r)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	lista, err := plataforma.Lista[Ingreso](r.Context(), h.db, "fn_ingresos_listar", desde, hasta)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	plataforma.ResponderJSON(w, http.StatusOK, lista)
}

// Movimiento is a kardex entry (fn_kardex_producto).
type Movimiento struct {
	Fecha           time.Time          `json:"fecha"`
	Tipo            string             `json:"tipo"`
	Cantidad        int32              `json:"cantidad"`
	StockResultante int32              `json:"stockResultante"`
	CostoUnitario   *plataforma.Dinero `json:"costoUnitario"`
	CostoPromedio   plataforma.Dinero  `json:"costoPromedio"`
	Referencia      string             `json:"referencia"`
	Usuario         string             `json:"usuario"`
	Observacion     string             `json:"observacion"`
}

// CambioPrecio is a price history entry (fn_historial_precios).
type CambioPrecio struct {
	Fecha          time.Time         `json:"fecha"`
	PrecioAnterior plataforma.Dinero `json:"precioAnterior"`
	PrecioNuevo    plataforma.Dinero `json:"precioNuevo"`
	CostoAnterior  plataforma.Dinero `json:"costoAnterior"`
	CostoNuevo     plataforma.Dinero `json:"costoNuevo"`
	Motivo         string            `json:"motivo"`
	Usuario        string            `json:"usuario"`
}

// Kardex returns the movements and price history of one product.
func (h *Handler) Kardex(w http.ResponseWriter, r *http.Request) {
	id, err := plataforma.ParamID(r, "id")
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	movimientos, err := plataforma.Lista[Movimiento](r.Context(), h.db, "fn_kardex_producto", id)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	precios, err := plataforma.Lista[CambioPrecio](r.Context(), h.db, "fn_historial_precios", id)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	plataforma.ResponderJSON(w, http.StatusOK, map[string]any{"movimientos": movimientos, "precios": precios})
}
