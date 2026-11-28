package ventas

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"ferreteria/backend/internal/plataforma"
	"ferreteria/backend/internal/tipocambio"
)

// ---------------------------------------------------------------------
// Patrón Facade (Estructural): Orquestador Transaccional del POS
// ---------------------------------------------------------------------
// Descompone el flujo complejo de venta en subsistemas cohesivos (SRP) y
// expone una fachada única VentaFacade para desacoplar al controlador HTTP.

// InventarioService verifica disponibilidad y estado activo del stock.
type InventarioService struct{}

// ValidarStock comprueba que cada ítem solicitado exista, esté activo y cuente
// con existencias suficientes en almacén.
func (s *InventarioService) ValidarStock(items []LineaSolicitada, productos map[int64]ProductoEnVenta) error {
	for _, it := range items {
		p, ok := productos[it.ProductoID]
		if !ok {
			return plataforma.Invalido(fmt.Sprintf("El producto #%d no existe", it.ProductoID))
		}
		if !p.Activo {
			return plataforma.Invalido(fmt.Sprintf("El producto «%s» no está disponible para la venta", p.Nombre))
		}
		if p.Stock < it.Cantidad {
			return plataforma.Conflicto(fmt.Sprintf("Stock insuficiente de «%s»: disponible %d", p.Nombre, p.Stock))
		}
	}
	return nil
}

// PromocionesService encapsula el cálculo de promociones (2x1, porcentaje,
// monto fijo) y conversión multimoneda del carrito.
type PromocionesService struct{}

// EvaluarReglas liquida el carrito aplicando la promoción que más ahorra por línea.
func (s *PromocionesService) EvaluarReglas(sol Solicitud, c Contexto) (Liquidacion, error) {
	return Liquidar(sol, c)
}

// ComprobanteService delega al patrón Factory Method la validación fiscal y
// generación de representación del comprobante.
type ComprobanteService struct{}

// ValidarEmisionFiscal instancia el comprobante apropiado mediante su fábrica
// concreta y ejecuta sus reglas fiscales específicas.
func (s *ComprobanteService) ValidarEmisionFiscal(sol Solicitud, liq Liquidacion, c Contexto) (ComprobanteFiscal, error) {
	factory, err := ObtenerComprobanteFactory(sol.TipoComprobante)
	if err != nil {
		return nil, err
	}
	comp := factory.CrearComprobante()
	if err := comp.ValidarDatosCliente(c.Cliente, liq.Total, sol.Moneda, c.TipoCambio); err != nil {
		return nil, err
	}
	return comp, nil
}

// GenerarRepresentacion produce el resumen formateado del comprobante emitido.
func (s *ComprobanteService) GenerarRepresentacion(comp Comprobante) (string, error) {
	factory, err := ObtenerComprobanteFactory(comp.TipoComprobante)
	if err != nil {
		return "", err
	}
	return factory.CrearComprobante().GenerarDocumento(comp)
}

// PagosService encapsula la validación de pagos mixtos, conversión de moneda
// y cálculo de vuelto.
type PagosService struct{}

// ProcesarPagos valida los pagos entregados frente al total y calcula el vuelto.
func (s *PagosService) ProcesarPagos(total plataforma.Dinero, moneda string, pagos []PagoSolicitado, c Contexto) ([]PagoAplicado, plataforma.Dinero, error) {
	return AplicarPagos(total, moneda, pagos, c)
}

// ---------------------------------------------------------------------
// Abstracciones de Persistencia y Kardex (DIP)
// ---------------------------------------------------------------------

// RepositorioTransaccional representa las operaciones ejecutadas dentro de una
// transacción ACID de base de datos (con bloqueo de filas de inventario).
type RepositorioTransaccional interface {
	CargarContexto(ctx context.Context, sol Solicitud, bloquear bool) (Contexto, *tipocambio.Vigente, error)
	RegistrarVenta(ctx context.Context, sol Solicitud, usuarioID int64, tc *plataforma.TipoCambio,
		liq Liquidacion, vuelto plataforma.Dinero, pagos []PagoAplicado) (int64, error)
}

// RepositorioVentas desacopla la fachada y los comandos del motor PostgreSQL.
type RepositorioVentas interface {
	CargarContexto(ctx context.Context, sol Solicitud, bloquear bool) (Contexto, *tipocambio.Vigente, error)
	EjecutarEnTransaccion(ctx context.Context, fn func(txCtx context.Context, tx RepositorioTransaccional) error) error
	ObtenerComprobante(ctx context.Context, id int64) (Comprobante, error)
	ReincorporarStockPorAnulacion(ctx context.Context, ventaID, usuarioID int64, motivo string) error
	RevertirAnulacion(ctx context.Context, ventaID, usuarioID int64) error
}

// RepositorioPGX implementa RepositorioVentas invocando las funciones fn_* de PostgreSQL.
type RepositorioPGX struct {
	db *pgxpool.Pool
}

// NuevoRepositorioPGX crea el repositorio respaldado por PostgreSQL.
func NuevoRepositorioPGX(db *pgxpool.Pool) *RepositorioPGX {
	return &RepositorioPGX{db: db}
}

func (r *RepositorioPGX) CargarContexto(ctx context.Context, sol Solicitud, bloquear bool) (Contexto, *tipocambio.Vigente, error) {
	return cargarContexto(ctx, r.db, sol, bloquear)
}

func (r *RepositorioPGX) EjecutarEnTransaccion(ctx context.Context, fn func(txCtx context.Context, tx RepositorioTransaccional) error) error {
	return pgx.BeginFunc(ctx, r.db, func(tx pgx.Tx) error {
		return fn(ctx, &txPGX{tx: tx})
	})
}

func (r *RepositorioPGX) ObtenerComprobante(ctx context.Context, id int64) (Comprobante, error) {
	return buscarComprobante(ctx, r.db, id)
}

func (r *RepositorioPGX) ReincorporarStockPorAnulacion(ctx context.Context, ventaID, usuarioID int64, motivo string) error {
	return plataforma.Ejecutar(ctx, r.db, "fn_venta_anular", ventaID, usuarioID, motivo)
}

func (r *RepositorioPGX) RevertirAnulacion(_ context.Context, _, _ int64) error {
	// Conforme a la decisión D-02 (normativa SUNAT), una anulación persistida
	// no elimina ni reactiva el correlativo anulado; requiere nueva emisión.
	return plataforma.Conflicto("Por normativa SUNAT (D-02), una anulación confirmada en base de datos no puede revertirse; emita un nuevo comprobante")
}

type txPGX struct {
	tx pgx.Tx
}

func (t *txPGX) CargarContexto(ctx context.Context, sol Solicitud, bloquear bool) (Contexto, *tipocambio.Vigente, error) {
	return cargarContexto(ctx, t.tx, sol, bloquear)
}

func (t *txPGX) RegistrarVenta(ctx context.Context, sol Solicitud, usuarioID int64, tc *plataforma.TipoCambio,
	liq Liquidacion, vuelto plataforma.Dinero, pagos []PagoAplicado) (int64, error) {
	return plataforma.Valor[int64](ctx, t.tx, "fn_venta_registrar",
		sol.TipoComprobante, sol.ClienteID, usuarioID, sol.Moneda, tc,
		liq.Descuento, liq.Subtotal, liq.IGV, liq.Total, vuelto, liq.Lineas, pagos)
}

// ---------------------------------------------------------------------
// Fachada Unificada: VentaFacade
// ---------------------------------------------------------------------

// VentaFacade proporciona una interfaz de alto nivel para cotizar y procesar
// ventas completas en el Terminal POS, ocultando la coordinación entre
// InventarioService, PromocionesService, ComprobanteService, PagosService y Kardex.
type VentaFacade struct {
	repo           RepositorioVentas
	inventarioSvc  *InventarioService
	promocionesSvc *PromocionesService
	comprobanteSvc *ComprobanteService
	pagosSvc       *PagosService
}

// NuevaVentaFacade construye la fachada POS conectada a PostgreSQL.
func NuevaVentaFacade(db *pgxpool.Pool) *VentaFacade {
	return NuevaVentaFacadeConRepo(NuevoRepositorioPGX(db))
}

// NuevaVentaFacadeConRepo construye la fachada inyectando un repositorio
// (permite pruebas unitarias completas sin base de datos).
func NuevaVentaFacadeConRepo(repo RepositorioVentas) *VentaFacade {
	return &VentaFacade{
		repo:           repo,
		inventarioSvc:  &InventarioService{},
		promocionesSvc: &PromocionesService{},
		comprobanteSvc: &ComprobanteService{},
		pagosSvc:       &PagosService{},
	}
}

// KardexReversion expone el servicio de reversión para el patrón Command.
func (f *VentaFacade) KardexReversion() KardexReversionService {
	return f.repo
}

// CotizarVentaPOS calcula precios, conversión de moneda y promociones sin persistir.
func (f *VentaFacade) CotizarVentaPOS(ctx context.Context, sol Solicitud) (*Cotizacion, error) {
	if err := sol.Validar(false); err != nil {
		return nil, err
	}
	c, vigente, err := f.repo.CargarContexto(ctx, sol, false)
	if err != nil {
		return nil, err
	}
	if err := f.inventarioSvc.ValidarStock(sol.Items, c.Productos); err != nil {
		return nil, err
	}
	liq, err := f.promocionesSvc.EvaluarReglas(sol, c)
	if err != nil {
		return nil, err
	}
	return &Cotizacion{
		Moneda:     sol.Moneda,
		TipoCambio: vigente,
		Lineas:     liq.Lineas,
		Descuento:  liq.Descuento,
		Subtotal:   liq.Subtotal,
		IGV:        liq.IGV,
		Total:      liq.Total,
	}, nil
}

// RealizarVentaPOS orquesta en una única operación atómica todo el flujo de venta:
// validación de forma, bloqueo de stock, evaluación de promociones, validación
// fiscal vía Factory Method, procesamiento de pagos mixtos y registro en Kardex.
func (f *VentaFacade) RealizarVentaPOS(ctx context.Context, sol Solicitud, usuarioID int64) (*Comprobante, error) {
	if err := sol.Validar(true); err != nil {
		return nil, err
	}

	var ventaID int64
	err := f.repo.EjecutarEnTransaccion(ctx, func(txCtx context.Context, tx RepositorioTransaccional) error {
		// 1. Cargar contexto bloqueando stock de los productos involucrados.
		c, _, err := tx.CargarContexto(txCtx, sol, true)
		if err != nil {
			return err
		}
		// 2. Verificar disponibilidad en almacén.
		if err := f.inventarioSvc.ValidarStock(sol.Items, c.Productos); err != nil {
			return err
		}
		// 3. Evaluar promociones (2x1, porcentaje, monto) y conversión multimoneda.
		liq, err := f.promocionesSvc.EvaluarReglas(sol, c)
		if err != nil {
			return err
		}
		// 4. Validar reglas fiscales mediante el patrón Factory Method.
		if _, err := f.comprobanteSvc.ValidarEmisionFiscal(sol, liq, c); err != nil {
			return err
		}
		// 5. Procesar pagos mixtos/multimoneda y calcular vuelto.
		pagos, vuelto, err := f.pagosSvc.ProcesarPagos(liq.Total, sol.Moneda, sol.Pagos, c)
		if err != nil {
			return err
		}
		var tc *plataforma.TipoCambio
		if c.TipoCambio > 0 {
			tc = &c.TipoCambio
		}
		// 6. Deducir inventario, registrar kardex y generar correlativo atómicamente.
		ventaID, err = tx.RegistrarVenta(txCtx, sol, usuarioID, tc, liq, vuelto, pagos)
		return err
	})
	if err != nil {
		return nil, err
	}

	comp, err := f.repo.ObtenerComprobante(ctx, ventaID)
	if err != nil {
		return nil, err
	}
	return &comp, nil
}
