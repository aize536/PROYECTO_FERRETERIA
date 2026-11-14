// Package reportes provides sales, inventory and ranking reports. Every
// amount is in soles (computed by the fn_reporte_* database functions).
package reportes

import (
	"encoding/csv"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"ferreteria/backend/internal/plataforma"
	"ferreteria/backend/internal/tipocambio"
)

// Handler exposes the report endpoints.
type Handler struct{ db *pgxpool.Pool }

// NuevoHandler builds the handler.
func NuevoHandler(db *pgxpool.Pool) *Handler { return &Handler{db: db} }

// Rango reads ?desde=YYYY-MM-DD&hasta=YYYY-MM-DD.
func Rango(r *http.Request) (string, string, error) {
	desde, hasta := r.URL.Query().Get("desde"), r.URL.Query().Get("hasta")
	d, err1 := time.Parse(time.DateOnly, desde)
	h, err2 := time.Parse(time.DateOnly, hasta)
	if err1 != nil || err2 != nil {
		return "", "", plataforma.Invalido("Indique las fechas desde y hasta con formato AAAA-MM-DD")
	}
	if h.Before(d) {
		return "", "", plataforma.Invalido("La fecha final no puede ser anterior a la inicial")
	}
	return desde, hasta, nil
}

// FilaVenta is one row of the sales ledger (fn_reporte_ventas).
type FilaVenta struct {
	ID              int64                  `json:"id"`
	Comprobante     string                 `json:"comprobante"`
	TipoComprobante string                 `json:"tipoComprobante"`
	Fecha           time.Time              `json:"fecha"`
	Cliente         string                 `json:"cliente"`
	Vendedor        string                 `json:"vendedor"`
	Pagos           string                 `json:"pagos"`
	Moneda          string                 `json:"moneda"`
	TipoCambio      *plataforma.TipoCambio `json:"tipoCambio"`
	Descuento       plataforma.Dinero      `json:"descuento"`
	Total           plataforma.Dinero      `json:"total"` // in the sale currency
	IGVSoles        plataforma.Dinero      `json:"igvSoles"`
	TotalSoles      plataforma.Dinero      `json:"totalSoles"`
}

// TotalMetodo is the amount collected with one payment method, in soles.
type TotalMetodo struct {
	Codigo string            `json:"codigo"`
	Nombre string            `json:"nombre"`
	Total  plataforma.Dinero `json:"total"`
}

// Resumen aggregates the sales of the period, in soles.
type Resumen struct {
	Cantidad      int64             `json:"cantidad"`
	Total         plataforma.Dinero `json:"total"`
	IGV           plataforma.Dinero `json:"igv"`
	Descuentos    plataforma.Dinero `json:"descuentos"`
	BoletasCant   int64             `json:"boletasCantidad"`
	BoletasTotal  plataforma.Dinero `json:"boletasTotal"`
	FacturasCant  int64             `json:"facturasCantidad"`
	FacturasTotal plataforma.Dinero `json:"facturasTotal"`
	VentasUSD     int64             `json:"ventasEnDolares"`
	PorMetodo     []TotalMetodo     `json:"porMetodo"`
}

// Ventas returns the summary and ledger of the period.
func (h *Handler) Ventas(w http.ResponseWriter, r *http.Request) {
	desde, hasta, err := Rango(r)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	ventas, err := plataforma.Lista[FilaVenta](r.Context(), h.db, "fn_reporte_ventas", desde, hasta)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	porMetodo, err := plataforma.Lista[TotalMetodo](r.Context(), h.db, "fn_reporte_por_metodo", desde, hasta)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	plataforma.ResponderJSON(w, http.StatusOK, map[string]any{"resumen": resumir(ventas, porMetodo), "ventas": ventas})
}

func resumir(ventas []FilaVenta, porMetodo []TotalMetodo) Resumen {
	res := Resumen{PorMetodo: porMetodo}
	for _, v := range ventas {
		tc := plataforma.TipoCambio(0)
		if v.TipoCambio != nil {
			tc = *v.TipoCambio
		}
		res.Cantidad++
		res.Total += v.TotalSoles
		res.IGV += v.IGVSoles
		res.Descuentos += plataforma.Convertir(v.Descuento, v.Moneda, plataforma.PEN, tc)
		if v.Moneda == plataforma.USD {
			res.VentasUSD++
		}
		if v.TipoComprobante == "Factura" {
			res.FacturasCant++
			res.FacturasTotal += v.TotalSoles
		} else {
			res.BoletasCant++
			res.BoletasTotal += v.TotalSoles
		}
	}
	return res
}

// ProductoCritico is a product at or below its minimum stock (fn_reporte_stock_critico).
type ProductoCritico struct {
	ID          int64  `json:"id"`
	Nombre      string `json:"nombre"`
	Icono       string `json:"icono"`
	Categoria   string `json:"categoria"`
	Unidad      string `json:"unidad"`
	Abreviatura string `json:"abreviatura"`
	Stock       int32  `json:"stock"`
	StockMinimo int32  `json:"stockMinimo"`
	Sugerido    int32  `json:"sugerido"`
}

// Valorizacion is the stock value in soles (fn_reporte_inventario).
type Valorizacion struct {
	ValorVenta    plataforma.Dinero `json:"valorVenta"`
	ValorCosto    plataforma.Dinero `json:"valorCosto"`
	TotalUnidades int64             `json:"totalUnidades"`
}

// Inventario returns the stock valuation and the products to replenish.
func (h *Handler) Inventario(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	valor, err := plataforma.Uno[Valorizacion](ctx, h.db, "Sin datos de inventario", "fn_reporte_inventario")
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	criticos, err := plataforma.Lista[ProductoCritico](ctx, h.db, "fn_reporte_stock_critico")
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
		"valorVenta": valor.ValorVenta, "valorCosto": valor.ValorCosto, "totalUnidades": valor.TotalUnidades,
		"criticos": criticos, "tipoCambio": vigente,
	})
}

// TopProducto is a best-selling product of the period (fn_reporte_top_productos).
type TopProducto struct {
	Nombre   string            `json:"nombre"`
	Unidad   string            `json:"unidad"`
	Cantidad int64             `json:"cantidad"`
	Total    plataforma.Dinero `json:"total"`
}

// TopCliente is a customer ranked by purchases (fn_reporte_top_clientes).
type TopCliente struct {
	Nombre  string            `json:"nombre"`
	TipoDoc string            `json:"tipoDoc"`
	NumDoc  string            `json:"numDoc"`
	Compras int64             `json:"compras"`
	Total   plataforma.Dinero `json:"total"`
}

// Top returns the five best-selling products and best customers.
func (h *Handler) Top(w http.ResponseWriter, r *http.Request) {
	desde, hasta, err := Rango(r)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	productos, err := plataforma.Lista[TopProducto](r.Context(), h.db, "fn_reporte_top_productos", desde, hasta, 5)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	clientes, err := plataforma.Lista[TopCliente](r.Context(), h.db, "fn_reporte_top_clientes", desde, hasta, 5)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	plataforma.ResponderJSON(w, http.StatusOK, map[string]any{"productos": productos, "clientes": clientes})
}

// VentasCSV downloads the sales ledger as CSV (opens in Excel).
func (h *Handler) VentasCSV(w http.ResponseWriter, r *http.Request) {
	desde, hasta, err := Rango(r)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	ventas, err := plataforma.Lista[FilaVenta](r.Context(), h.db, "fn_reporte_ventas", desde, hasta)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}

	lima, _ := time.LoadLocation("America/Lima")
	if lima == nil {
		lima = time.FixedZone("PET", -5*3600)
	}
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition",
		fmt.Sprintf(`attachment; filename="Reporte_Ventas_Fierro_%s_a_%s.csv"`, desde, hasta))
	_, _ = w.Write([]byte{0xEF, 0xBB, 0xBF}) // BOM: Excel detects UTF-8 (tildes and ñ)

	cw := csv.NewWriter(w)
	_ = cw.Write([]string{"Comprobante", "Fecha", "Cliente", "Vendedor", "Tipo", "Pagos", "Moneda",
		"Descuento", "Total", "T.C.", "IGV (S/)", "Total (S/)"})
	for _, v := range ventas {
		tc := ""
		if v.TipoCambio != nil && v.Moneda != plataforma.PEN {
			tc = v.TipoCambio.String()
		}
		_ = cw.Write([]string{
			v.Comprobante, v.Fecha.In(lima).Format("02/01/2006 15:04"), celdaSegura(v.Cliente),
			celdaSegura(v.Vendedor), v.TipoComprobante, v.Pagos, v.Moneda, v.Descuento.String(),
			v.Total.String(), tc, v.IGVSoles.String(), v.TotalSoles.String(),
		})
	}
	cw.Flush()
}

// celdaSegura prevents CSV formula injection when the file is opened in Excel.
func celdaSegura(s string) string {
	if s != "" && strings.ContainsAny(s[:1], "=+-@\t\r") {
		return "'" + s
	}
	return s
}
