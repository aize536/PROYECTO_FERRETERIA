package reportes

import (
	"net/http"
	"time"

	"ferreteria/backend/internal/plataforma"
)

// Analytical reports (fn_reporte_* in database/init/10_fn_reportes_extra.sql).
// Every amount is in soles; struct fields follow the RETURNS TABLE order.

// VentaProducto is the sales and gross profit of one product.
type VentaProducto struct {
	ProductoID   int64             `json:"productoId"`
	Nombre       string            `json:"nombre"`
	Categoria    string            `json:"categoria"`
	Unidad       string            `json:"unidad"`
	Comprobantes int64             `json:"comprobantes"`
	Cantidad     int64             `json:"cantidad"`
	Bruto        plataforma.Dinero `json:"bruto"`
	Descuento    plataforma.Dinero `json:"descuento"`
	Importe      plataforma.Dinero `json:"importe"`
	VentaNeta    plataforma.Dinero `json:"ventaNeta"`
	Costo        plataforma.Dinero `json:"costo"`
	Utilidad     plataforma.Dinero `json:"utilidad"`
	Margen       float64           `json:"margen"`
}

// VentaCategoria is the sales of one category and its share of the total.
type VentaCategoria struct {
	Categoria     string            `json:"categoria"`
	Productos     int64             `json:"productos"`
	Cantidad      int64             `json:"cantidad"`
	Descuento     plataforma.Dinero `json:"descuento"`
	Importe       plataforma.Dinero `json:"importe"`
	Utilidad      plataforma.Dinero `json:"utilidad"`
	Participacion float64           `json:"participacion"`
}

// VentaVendedor is the sales of one user.
type VentaVendedor struct {
	Vendedor       string            `json:"vendedor"`
	Comprobantes   int64             `json:"comprobantes"`
	Boletas        int64             `json:"boletas"`
	Facturas       int64             `json:"facturas"`
	Total          plataforma.Dinero `json:"total"`
	TicketPromedio plataforma.Dinero `json:"ticketPromedio"`
	Anuladas       int64             `json:"anuladas"`
	TotalAnulado   plataforma.Dinero `json:"totalAnulado"`
}

// VentaDiaria is the sales summary of one day.
type VentaDiaria struct {
	Fecha        string            `json:"fecha"`
	Comprobantes int64             `json:"comprobantes"`
	Boletas      int64             `json:"boletas"`
	Facturas     int64             `json:"facturas"`
	Descuento    plataforma.Dinero `json:"descuento"`
	Subtotal     plataforma.Dinero `json:"subtotal"`
	IGV          plataforma.Dinero `json:"igv"`
	Total        plataforma.Dinero `json:"total"`
}

// VentaAnulada is a receipt annulled in the period.
type VentaAnulada struct {
	ID              int64             `json:"id"`
	Comprobante     string            `json:"comprobante"`
	TipoComprobante string            `json:"tipoComprobante"`
	Fecha           time.Time         `json:"fecha"`
	Cliente         string            `json:"cliente"`
	Vendedor        string            `json:"vendedor"`
	Moneda          string            `json:"moneda"`
	Total           plataforma.Dinero `json:"total"`
	TotalSoles      plataforma.Dinero `json:"totalSoles"`
	AnuladaEn       time.Time         `json:"anuladaEn"`
	AnuladaPor      string            `json:"anuladaPor"`
	Motivo          string            `json:"motivo"`
}

// ProductoValorizado is one product of the valued inventory.
type ProductoValorizado struct {
	ID          int64             `json:"id"`
	Nombre      string            `json:"nombre"`
	Categoria   string            `json:"categoria"`
	Unidad      string            `json:"unidad"`
	Moneda      string            `json:"moneda"`
	Activo      bool              `json:"activo"`
	Stock       int32             `json:"stock"`
	StockMinimo int32             `json:"stockMinimo"`
	Costo       plataforma.Dinero `json:"costo"`  // in the product currency
	Precio      plataforma.Dinero `json:"precio"` // in the product currency
	ValorCosto  plataforma.Dinero `json:"valorCosto"`
	ValorVenta  plataforma.Dinero `json:"valorVenta"`
}

// DescuentoPromocion is the discount granted by one promotion.
type DescuentoPromocion struct {
	Promocion    string            `json:"promocion"`
	Tipo         string            `json:"tipo"`
	Comprobantes int64             `json:"comprobantes"`
	Cantidad     int64             `json:"cantidad"`
	Bruto        plataforma.Dinero `json:"bruto"`
	Descuento    plataforma.Dinero `json:"descuento"`
	Importe      plataforma.Dinero `json:"importe"`
}

// porRango builds a handler that calls a report function with ?desde&hasta
// and answers {"filas": [...]}.
func porRango[T any](h *Handler, fn string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		desde, hasta, err := Rango(r)
		if err != nil {
			plataforma.ResponderError(w, r, err)
			return
		}
		filas, err := plataforma.Lista[T](r.Context(), h.db, fn, desde, hasta)
		if err != nil {
			plataforma.ResponderError(w, r, err)
			return
		}
		plataforma.ResponderJSON(w, http.StatusOK, map[string]any{"filas": filas})
	}
}

// VentasProducto, VentasCategoria, ... are the analytical report endpoints.
func (h *Handler) VentasProducto() http.HandlerFunc {
	return porRango[VentaProducto](h, "fn_reporte_ventas_producto")
}
func (h *Handler) VentasCategoria() http.HandlerFunc {
	return porRango[VentaCategoria](h, "fn_reporte_ventas_categoria")
}
func (h *Handler) VentasVendedor() http.HandlerFunc {
	return porRango[VentaVendedor](h, "fn_reporte_ventas_vendedor")
}
func (h *Handler) VentasDiarias() http.HandlerFunc {
	return porRango[VentaDiaria](h, "fn_reporte_ventas_diarias")
}
func (h *Handler) VentasAnuladas() http.HandlerFunc {
	return porRango[VentaAnulada](h, "fn_reporte_ventas_anuladas")
}
func (h *Handler) DescuentosPromocion() http.HandlerFunc {
	return porRango[DescuentoPromocion](h, "fn_reporte_descuentos_promocion")
}

// InventarioValorizado lists every product with its stock value in soles.
func (h *Handler) InventarioValorizado(w http.ResponseWriter, r *http.Request) {
	filas, err := plataforma.Lista[ProductoValorizado](r.Context(), h.db, "fn_reporte_inventario_valorizado")
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	plataforma.ResponderJSON(w, http.StatusOK, map[string]any{"filas": filas})
}
