package ventas

import (
	"context"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5/pgxpool"

	"ferreteria/backend/internal/clientes"
	"ferreteria/backend/internal/plataforma"
	"ferreteria/backend/internal/tipocambio"
)

// Handler exposes the sale endpoints, delegating orchestration to VentaFacade
// (Patrón Facade) and transactional execution/auditing to TransaccionInvoker
// (Patrón Command).
type Handler struct {
	db      *pgxpool.Pool
	facade  *VentaFacade
	invoker *TransaccionInvoker
}

// NuevoHandler builds the sale handler wired with Facade and Command invoker.
func NuevoHandler(db *pgxpool.Pool) *Handler {
	return &Handler{
		db:      db,
		facade:  NuevaVentaFacade(db),
		invoker: NuevoTransaccionInvokerConBitacora(NuevaBitacoraPGX(db)),
	}
}

// cargarContexto reads, through database functions, everything the rules
// need. With bloquear the product rows stay locked until the transaction
// ends, so two simultaneous sales cannot sell the same unit.
func cargarContexto(ctx context.Context, db plataforma.Consultor, sol Solicitud, bloquear bool) (Contexto, *tipocambio.Vigente, error) {
	c := Contexto{Productos: map[int64]ProductoEnVenta{}, Metodos: map[string]MetodoPago{}}

	vigente, err := tipocambio.BuscarVigente(ctx, db)
	if err != nil {
		return c, nil, err
	}
	if vigente != nil {
		c.TipoCambio = vigente.Venta
	}

	if sol.ClienteID != nil {
		cli, err := plataforma.Uno[clientes.Cliente](ctx, db, "El cliente seleccionado no existe", "fn_clientes_listar", *sol.ClienteID)
		if err != nil {
			return c, nil, err
		}
		c.Cliente = &ClienteEnVenta{TipoDoc: cli.TipoDoc}
	}

	ids := make([]int64, len(sol.Items))
	for i, it := range sol.Items {
		ids[i] = it.ProductoID
	}
	productos, err := plataforma.Lista[ProductoEnVenta](ctx, db, "fn_venta_productos", ids, bloquear)
	if err != nil {
		return c, nil, err
	}
	for _, p := range productos {
		c.Productos[p.ID] = p
	}

	if c.Promociones, err = plataforma.Lista[Promocion](ctx, db, "fn_promociones_aplicables", ids); err != nil {
		return c, nil, err
	}

	metodos, err := plataforma.Lista[MetodoPago](ctx, db, "fn_metodos_pago_listar")
	if err != nil {
		return c, nil, err
	}
	for _, m := range metodos {
		c.Metodos[m.Codigo] = m
	}
	return c, vigente, nil
}

// Cotizacion is the priced cart shown in the POS before charging.
type Cotizacion struct {
	Moneda     string              `json:"moneda"`
	TipoCambio *tipocambio.Vigente `json:"tipoCambio"`
	Lineas     []Linea             `json:"lineas"`
	Descuento  plataforma.Dinero   `json:"descuento"`
	Subtotal   plataforma.Dinero   `json:"subtotal"`
	IGV        plataforma.Dinero   `json:"igv"`
	Total      plataforma.Dinero   `json:"total"`
}

// Cotizar prices the cart (conversion and promotions) without saving it,
// delegating to VentaFacade.
func (h *Handler) Cotizar(w http.ResponseWriter, r *http.Request) {
	var sol Solicitud
	if err := plataforma.LeerJSON(r, &sol); err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	cot, err := h.facade.CotizarVentaPOS(r.Context(), sol)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	plataforma.ResponderJSON(w, http.StatusOK, cot)
}

// Registrar delegates sale registration to RegistrarVentaCommand via
// TransaccionInvoker (Patrón Command) and VentaFacade (Patrón Facade).
func (h *Handler) Registrar(w http.ResponseWriter, r *http.Request) {
	var sol Solicitud
	if err := plataforma.LeerJSON(r, &sol); err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	usuario := plataforma.SesionDe(r.Context()).UsuarioID
	cmd := NuevoRegistrarVentaCommand(sol, usuario, h.facade)
	if err := h.invoker.EjecutarOperacion(r.Context(), cmd); err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	plataforma.ResponderJSON(w, http.StatusCreated, cmd.Resultado())
}

// ---------------------------------------------------------------------
// Receipt
// ---------------------------------------------------------------------

// ClienteComprobante is the customer as printed on the receipt.
type ClienteComprobante struct {
	TipoDoc   string `json:"tipoDoc"`
	NumDoc    string `json:"numDoc"`
	Nombre    string `json:"nombre"`
	Direccion string `json:"direccion"`
}

// PagoComprobante is a payment as printed on the receipt (fn_venta_pagos).
type PagoComprobante struct {
	Metodo      string            `json:"metodo"`
	Moneda      string            `json:"moneda"`
	Monto       plataforma.Dinero `json:"monto"`
	Equivalente plataforma.Dinero `json:"equivalente"`
	Referencia  string            `json:"referencia"`
}

// Anulacion tells who annulled the sale, when and why.
type Anulacion struct {
	Fecha  time.Time `json:"fecha"`
	Por    string    `json:"por"`
	Motivo string    `json:"motivo"`
}

// Comprobante is a registered sale with its lines and payments.
type Comprobante struct {
	ID              int64                  `json:"id"`
	Serie           string                 `json:"serie"`
	Numero          int32                  `json:"numero"`
	TipoComprobante string                 `json:"tipoComprobante"`
	Fecha           time.Time              `json:"fecha"`
	Cliente         *ClienteComprobante    `json:"cliente"`
	Vendedor        string                 `json:"vendedor"`
	Moneda          string                 `json:"moneda"`
	TipoCambio      *plataforma.TipoCambio `json:"tipoCambio"`
	Descuento       plataforma.Dinero      `json:"descuento"`
	Subtotal        plataforma.Dinero      `json:"subtotal"`
	IGV             plataforma.Dinero      `json:"igv"`
	Total           plataforma.Dinero      `json:"total"`
	Vuelto          plataforma.Dinero      `json:"vuelto"`
	Estado          string                 `json:"estado"`
	Anulacion       *Anulacion             `json:"anulacion"`
	Items           []Linea                `json:"items"`
	Pagos           []PagoComprobante      `json:"pagos"`
}

// cabecera is the flat row returned by fn_venta_obtener.
type cabecera struct {
	ID               int64
	Serie            string
	Numero           int32
	TipoComprobante  string
	Fecha            time.Time
	Vendedor         string
	Moneda           string
	TipoCambio       *plataforma.TipoCambio
	Descuento        plataforma.Dinero
	Subtotal         plataforma.Dinero
	IGV              plataforma.Dinero
	Total            plataforma.Dinero
	Vuelto           plataforma.Dinero
	Estado           string
	ClienteTipoDoc   *string
	ClienteNumDoc    *string
	ClienteNombre    *string
	ClienteDireccion *string
	AnuladaEn        *time.Time
	AnuladaPor       *string
	MotivoAnulacion  *string
}

func buscarComprobante(ctx context.Context, db plataforma.Consultor, id int64) (Comprobante, error) {
	cab, err := plataforma.Uno[cabecera](ctx, db, "Comprobante no encontrado", "fn_venta_obtener", id)
	if err != nil {
		return Comprobante{}, err
	}
	c := Comprobante{
		ID: cab.ID, Serie: cab.Serie, Numero: cab.Numero, TipoComprobante: cab.TipoComprobante,
		Fecha: cab.Fecha, Vendedor: cab.Vendedor, Moneda: cab.Moneda, TipoCambio: cab.TipoCambio,
		Descuento: cab.Descuento, Subtotal: cab.Subtotal, IGV: cab.IGV, Total: cab.Total,
		Vuelto: cab.Vuelto, Estado: cab.Estado,
	}
	if cab.ClienteTipoDoc != nil {
		c.Cliente = &ClienteComprobante{TipoDoc: *cab.ClienteTipoDoc, NumDoc: *cab.ClienteNumDoc, Nombre: *cab.ClienteNombre}
		if cab.ClienteDireccion != nil {
			c.Cliente.Direccion = *cab.ClienteDireccion
		}
	}
	if cab.AnuladaEn != nil {
		c.Anulacion = &Anulacion{Fecha: *cab.AnuladaEn, Por: deref(cab.AnuladaPor), Motivo: deref(cab.MotivoAnulacion)}
	}
	if c.Items, err = plataforma.Lista[Linea](ctx, db, "fn_venta_detalle", id); err != nil {
		return c, err
	}
	c.Pagos, err = plataforma.Lista[PagoComprobante](ctx, db, "fn_venta_pagos", id)
	return c, err
}

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

func (h *Handler) responderComprobante(w http.ResponseWriter, r *http.Request, id int64, estado int) {
	c, err := buscarComprobante(r.Context(), h.db, id)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	plataforma.ResponderJSON(w, estado, c)
}

// Obtener returns one receipt (with its annulment, if any).
func (h *Handler) Obtener(w http.ResponseWriter, r *http.Request) {
	id, err := plataforma.ParamID(r, "id")
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	h.responderComprobante(w, r, id, http.StatusOK)
}

// ---------------------------------------------------------------------
// History and annulment
// ---------------------------------------------------------------------

// FilaHistorial is one row of the sales history (fn_ventas_listar).
type FilaHistorial struct {
	ID              int64             `json:"id"`
	Comprobante     string            `json:"comprobante"`
	TipoComprobante string            `json:"tipoComprobante"`
	Fecha           time.Time         `json:"fecha"`
	Cliente         string            `json:"cliente"`
	Vendedor        string            `json:"vendedor"`
	Moneda          string            `json:"moneda"`
	Total           plataforma.Dinero `json:"total"`
	TotalSoles      plataforma.Dinero `json:"totalSoles"`
	Estado          string            `json:"estado"`
	Anulable        bool              `json:"anulable"`
}

// Listar returns the sales history: ?desde=&hasta=&estado=Pagada|Anulada&q=texto
func (h *Handler) Listar(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	desde, hasta := q.Get("desde"), q.Get("hasta")
	if _, err := time.Parse(time.DateOnly, desde); err != nil {
		plataforma.ResponderError(w, r, plataforma.Invalido("Fecha desde inválida (AAAA-MM-DD)"))
		return
	}
	if _, err := time.Parse(time.DateOnly, hasta); err != nil {
		plataforma.ResponderError(w, r, plataforma.Invalido("Fecha hasta inválida (AAAA-MM-DD)"))
		return
	}
	var estado *string
	if e := q.Get("estado"); e == "Pagada" || e == "Anulada" {
		estado = &e
	}
	busqueda := strings.TrimSpace(q.Get("q"))
	if utf8.RuneCountInString(busqueda) > 60 {
		busqueda = string([]rune(busqueda)[:60])
	}
	lista, err := plataforma.Lista[FilaHistorial](r.Context(), h.db, "fn_ventas_listar", desde, hasta, estado, busqueda)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	plataforma.ResponderJSON(w, http.StatusOK, lista)
}

// Anular annuls a sale and returns its products to stock via
// AnulacionVentaCommand and TransaccionInvoker (Patrón Command).
func (h *Handler) Anular(w http.ResponseWriter, r *http.Request) {
	id, err := plataforma.ParamID(r, "id")
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	var d struct {
		Motivo string `json:"motivo"`
	}
	if err := plataforma.LeerJSON(r, &d); err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	usuario := plataforma.SesionDe(r.Context()).UsuarioID
	cmd := NuevoAnulacionVentaCommand(id, usuario, d.Motivo, h.facade.KardexReversion())
	if err := h.invoker.EjecutarOperacion(r.Context(), cmd); err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	plataforma.ResponderJSON(w, http.StatusOK, cmd.Resultado())
}

// Auditoria returns the most recent entries of the audit log that
// TransaccionInvoker keeps in the auditoria_ventas table (GET /ventas/auditoria).
func (h *Handler) Auditoria(w http.ResponseWriter, r *http.Request) {
	bitacora, err := h.invoker.HistorialAuditoria(r.Context())
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	plataforma.ResponderJSON(w, http.StatusOK, bitacora)
}
