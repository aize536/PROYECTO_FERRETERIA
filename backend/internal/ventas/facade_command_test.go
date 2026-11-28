package ventas

import (
	"context"
	"testing"
	"time"

	"ferreteria/backend/internal/plataforma"
	"ferreteria/backend/internal/tipocambio"
)

// repositorioMemoria simula la base de datos y el kardex en memoria para
// probar integralmente los patrones Facade y Command sin depender de PostgreSQL.
type repositorioMemoria struct {
	ctx        Contexto
	clientes   map[int64]ClienteComprobante
	ventas     map[int64]*Comprobante
	kardex     []string
	siguiente  int64
	correlB    int32
	correlF    int32
}

func nuevoRepositorioMemoria() *repositorioMemoria {
	c := contexto()
	c.Promociones = []Promocion{
		{ID: 1, Nombre: "2x1 Cinta Aislante", Tipo: PromoLlevaPaga, ProductoID: ptr(int64(9)), Lleva: 2, Paga: 1},
		{ID: 2, Nombre: "10% Pinturas", Tipo: PromoPorcentaje, CategoriaID: ptr(int16(3)), Porcentaje: 10_00},
	}
	return &repositorioMemoria{
		ctx: c,
		clientes: map[int64]ClienteComprobante{
			1: {TipoDoc: "DNI", NumDoc: "45892011", Nombre: "Carlos Pérez Morales", Direccion: "Av. Próceres 123"},
			2: {TipoDoc: "RUC", NumDoc: "20601234567", Nombre: "Constructora Las Torres S.A.C.", Direccion: "Av. La Molina 450"},
		},
		ventas: map[int64]*Comprobante{},
	}
}

func (r *repositorioMemoria) CargarContexto(_ context.Context, sol Solicitud, _ bool) (Contexto, *tipocambio.Vigente, error) {
	copia := Contexto{
		TipoCambio:  r.ctx.TipoCambio,
		Productos:   make(map[int64]ProductoEnVenta, len(r.ctx.Productos)),
		Promociones: r.ctx.Promociones,
		Metodos:     r.ctx.Metodos,
	}
	for k, v := range r.ctx.Productos {
		copia.Productos[k] = v
	}
	if sol.ClienteID != nil {
		cli, ok := r.clientes[*sol.ClienteID]
		if !ok {
			return copia, nil, plataforma.NoEncontrado("El cliente seleccionado no existe")
		}
		copia.Cliente = &ClienteEnVenta{TipoDoc: cli.TipoDoc}
	}
	vigente := &tipocambio.Vigente{Fecha: "2026-11-25", Compra: 3_3670, Venta: r.ctx.TipoCambio, EsDeHoy: true}
	return copia, vigente, nil
}

func (r *repositorioMemoria) EjecutarEnTransaccion(ctx context.Context, fn func(txCtx context.Context, tx RepositorioTransaccional) error) error {
	return fn(ctx, r)
}

func (r *repositorioMemoria) RegistrarVenta(_ context.Context, sol Solicitud, _ int64, tc *plataforma.TipoCambio,
	liq Liquidacion, vuelto plataforma.Dinero, pagos []PagoAplicado) (int64, error) {
	r.siguiente++
	serie := "B001"
	var num int32
	if sol.TipoComprobante == Factura {
		serie = "F001"
		r.correlF++
		num = r.correlF
	} else {
		r.correlB++
		num = r.correlB
	}

	for _, l := range liq.Lineas {
		p := r.ctx.Productos[l.ProductoID]
		p.Stock -= l.Cantidad
		r.ctx.Productos[l.ProductoID] = p
		r.kardex = append(r.kardex, "VENTA")
	}

	var cliPtr *ClienteComprobante
	if sol.ClienteID != nil {
		cli := r.clientes[*sol.ClienteID]
		cliPtr = &cli
	}
	pagosComp := make([]PagoComprobante, len(pagos))
	for i, p := range pagos {
		pagosComp[i] = PagoComprobante{
			Metodo: p.Metodo, Moneda: p.Moneda, Monto: p.Monto,
			Equivalente: p.Equivalente, Referencia: p.Referencia,
		}
	}

	r.ventas[r.siguiente] = &Comprobante{
		ID: r.siguiente, Serie: serie, Numero: num, TipoComprobante: sol.TipoComprobante,
		Fecha: time.Now(), Cliente: cliPtr, Vendedor: "Cajero POS", Moneda: sol.Moneda,
		TipoCambio: tc, Descuento: liq.Descuento, Subtotal: liq.Subtotal, IGV: liq.IGV,
		Total: liq.Total, Vuelto: vuelto, Estado: "Pagada", Items: liq.Lineas, Pagos: pagosComp,
	}
	return r.siguiente, nil
}

func (r *repositorioMemoria) ObtenerComprobante(_ context.Context, id int64) (Comprobante, error) {
	v, ok := r.ventas[id]
	if !ok {
		return Comprobante{}, plataforma.NoEncontrado("Comprobante no encontrado")
	}
	return *v, nil
}

func (r *repositorioMemoria) ReincorporarStockPorAnulacion(_ context.Context, ventaID, _ int64, motivo string) error {
	v, ok := r.ventas[ventaID]
	if !ok {
		return plataforma.NoEncontrado("Comprobante no encontrado")
	}
	if v.Estado == "Anulada" {
		return plataforma.Conflicto("El comprobante ya está anulado")
	}
	v.Estado = "Anulada"
	v.Anulacion = &Anulacion{Fecha: time.Now(), Por: "Administrador", Motivo: motivo}
	for _, it := range v.Items {
		p := r.ctx.Productos[it.ProductoID]
		p.Stock += it.Cantidad
		r.ctx.Productos[it.ProductoID] = p
		r.kardex = append(r.kardex, "ANULACION")
	}
	return nil
}

func (r *repositorioMemoria) RevertirAnulacion(_ context.Context, ventaID, _ int64) error {
	v, ok := r.ventas[ventaID]
	if !ok {
		return plataforma.NoEncontrado("Comprobante no encontrado")
	}
	if v.Estado != "Anulada" {
		return plataforma.Conflicto("La venta no está anulada")
	}
	v.Estado = "Pagada"
	v.Anulacion = nil
	for _, it := range v.Items {
		p := r.ctx.Productos[it.ProductoID]
		p.Stock -= it.Cantidad
		r.ctx.Productos[it.ProductoID] = p
		r.kardex = append(r.kardex, "REVERSION_ANULACION")
	}
	return nil
}

// --- Pruebas del Patrón Facade ---

func TestVentaFacadeCotizarVentaPOS(t *testing.T) {
	repo := nuevoRepositorioMemoria()
	facade := NuevaVentaFacadeConRepo(repo)

	cot, err := facade.CotizarVentaPOS(context.Background(), Solicitud{
		Moneda: plataforma.PEN,
		Items:  items(9, 4), // 4 cintas aislantes a S/ 8.50 con 2x1 -> paga 2 = S/ 17.00
	})
	if err != nil {
		t.Fatalf("CotizarVentaPOS falló: %v", err)
	}
	if cot.Descuento != 17_00 || cot.Total != 17_00 {
		t.Fatalf("cotización 2x1 inesperada: descuento=%s total=%s", cot.Descuento, cot.Total)
	}
	// Cotizar no debe descontar stock.
	if repo.ctx.Productos[9].Stock != 45 {
		t.Fatalf("cotizar modificó stock indebidamente: %d", repo.ctx.Productos[9].Stock)
	}
}

func TestVentaFacadeRealizarVentaPOSCompleta(t *testing.T) {
	repo := nuevoRepositorioMemoria()
	facade := NuevaVentaFacadeConRepo(repo)

	// Factura con cliente RUC, 2 pinturas con 10% (2*85=170 - 17 = 153.00)
	// Pago mixto: US$ 20 efectivo (= S/ 67.50) + S/ 100 Yape -> total entregado 167.50, vuelto S/ 14.50
	comp, err := facade.RealizarVentaPOS(context.Background(), Solicitud{
		TipoComprobante: Factura,
		ClienteID:       ptr(int64(2)),
		Moneda:          plataforma.PEN,
		Items:           items(4, 2),
		Pagos: []PagoSolicitado{
			{Metodo: "EFECTIVO", Moneda: plataforma.USD, Monto: 20_00},
			{Metodo: "YAPE", Moneda: plataforma.PEN, Monto: 100_00},
		},
	}, 1)
	if err != nil {
		t.Fatalf("RealizarVentaPOS falló: %v", err)
	}
	if comp.Serie != "F001" || comp.Numero != 1 || comp.Total != 153_00 || comp.Vuelto != 14_50 {
		t.Fatalf("comprobante emitido inesperado: %+v", comp)
	}
	if repo.ctx.Productos[4].Stock != 6 { // 8 - 2
		t.Fatalf("stock esperado 6 tras la venta, se obtuvo %d", repo.ctx.Productos[4].Stock)
	}
	if len(repo.kardex) != 1 || repo.kardex[0] != "VENTA" {
		t.Fatalf("movimiento kardex esperado [VENTA], se obtuvo %v", repo.kardex)
	}
}

func TestVentaFacadeRechazaFacturaSinRUCYStockInsuficiente(t *testing.T) {
	repo := nuevoRepositorioMemoria()
	facade := NuevaVentaFacadeConRepo(repo)

	// Factura con cliente DNI debe fallar vía Factory Method dentro de la Facade.
	_, err := facade.RealizarVentaPOS(context.Background(), Solicitud{
		TipoComprobante: Factura,
		ClienteID:       ptr(int64(1)),
		Moneda:          plataforma.PEN,
		Items:           items(2, 1),
		Pagos:           []PagoSolicitado{{Metodo: "EFECTIVO", Moneda: plataforma.PEN, Monto: 35_00}},
	}, 1)
	esErrorNegocio(t, err)
	if repo.ctx.Productos[2].Stock != 40 {
		t.Fatalf("el stock no debe alterarse si falla la validación fiscal: %d", repo.ctx.Productos[2].Stock)
	}

	// Stock insuficiente debe fallar en InventarioService dentro de la Facade.
	_, err = facade.RealizarVentaPOS(context.Background(), Solicitud{
		TipoComprobante: Boleta,
		Moneda:          plataforma.PEN,
		Items:           items(2, 99),
		Pagos:           []PagoSolicitado{{Metodo: "EFECTIVO", Moneda: plataforma.PEN, Monto: 5000_00}},
	}, 1)
	esErrorNegocio(t, err)
}

// --- Pruebas del Patrón Command ---

func TestCommandRegistrarYDeshacerVentaConAuditoria(t *testing.T) {
	repo := nuevoRepositorioMemoria()
	facade := NuevaVentaFacadeConRepo(repo)
	invoker := NuevoTransaccionInvoker()

	cmd := NuevoRegistrarVentaCommand(Solicitud{
		TipoComprobante: Boleta,
		Moneda:          plataforma.PEN,
		Items:           items(1, 2), // 2 taladros (stock inicial: 15) = S/ 560.00
		Pagos:           []PagoSolicitado{{Metodo: "EFECTIVO", Moneda: plataforma.PEN, Monto: 600_00}},
	}, 1, facade)

	if err := invoker.EjecutarOperacion(context.Background(), cmd); err != nil {
		t.Fatalf("falló RegistrarVentaCommand: %v", err)
	}
	if repo.ctx.Productos[1].Stock != 13 {
		t.Fatalf("stock esperado 13 tras Execute, se obtuvo %d", repo.ctx.Productos[1].Stock)
	}
	if invoker.CantidadEnHistorial() != 1 {
		t.Fatalf("se esperaba 1 comando en historial, se obtuvo %d", invoker.CantidadEnHistorial())
	}

	// Undo debe revertir la venta y reincorporar las 2 unidades al inventario.
	if err := invoker.DeshacerUltimaOperacion(context.Background()); err != nil {
		t.Fatalf("falló DeshacerUltimaOperacion: %v", err)
	}
	if repo.ctx.Productos[1].Stock != 15 {
		t.Fatalf("stock esperado 15 tras Undo, se obtuvo %d", repo.ctx.Productos[1].Stock)
	}
	bitacora, _ := invoker.HistorialAuditoria(context.Background())
	if len(bitacora) != 2 || bitacora[0].Estado != "EJECUTADO" || bitacora[1].Estado != "REVERTIDO" {
		t.Fatalf("bitácora de auditoría inesperada: %+v", bitacora)
	}
}

func TestCommandAnulacionYReversionDeInventario(t *testing.T) {
	repo := nuevoRepositorioMemoria()
	facade := NuevaVentaFacadeConRepo(repo)
	invoker := NuevoTransaccionInvoker()

	// 1. Registrar venta de 3 martillos (stock 40 -> 37).
	regCmd := NuevoRegistrarVentaCommand(Solicitud{
		TipoComprobante: Boleta,
		Moneda:          plataforma.PEN,
		Items:           items(2, 3),
		Pagos:           []PagoSolicitado{{Metodo: "YAPE", Moneda: plataforma.PEN, Monto: 105_00}},
	}, 2, facade)
	if err := invoker.EjecutarOperacion(context.Background(), regCmd); err != nil {
		t.Fatal(err)
	}
	ventaID := regCmd.Resultado().ID

	// 2. Ejecutar comando de anulación (stock 37 -> 40).
	anulCmd := NuevoAnulacionVentaCommand(ventaID, 1, "Devolución total de mercadería por el cliente", facade.KardexReversion())
	if err := invoker.EjecutarOperacion(context.Background(), anulCmd); err != nil {
		t.Fatalf("AnulacionVentaCommand falló: %v", err)
	}
	if anulCmd.Resultado().Estado != "Anulada" || repo.ctx.Productos[2].Stock != 40 {
		t.Fatalf("anulación no reincorporó stock correctamente: estado=%s stock=%d",
			anulCmd.Resultado().Estado, repo.ctx.Productos[2].Stock)
	}

	// 3. Deshacer anulación en compensación (stock 40 -> 37).
	if err := invoker.DeshacerUltimaOperacion(context.Background()); err != nil {
		t.Fatalf("Undo de AnulacionVentaCommand falló: %v", err)
	}
	if repo.ctx.Productos[2].Stock != 37 || repo.ventas[ventaID].Estado != "Pagada" {
		t.Fatalf("Undo no restauró estado previo: stock=%d estado=%s",
			repo.ctx.Productos[2].Stock, repo.ventas[ventaID].Estado)
	}

	bitacora, _ := invoker.HistorialAuditoria(context.Background())
	if len(bitacora) != 3 || bitacora[1].Operacion != "ANULAR_VENTA" || bitacora[2].Estado != "REVERTIDO" {
		t.Fatalf("auditoría inesperada: %+v", bitacora)
	}
}

func TestCommandAnulacionMotivoCortoRegistraErrorAuditoria(t *testing.T) {
	repo := nuevoRepositorioMemoria()
	facade := NuevaVentaFacadeConRepo(repo)
	invoker := NuevoTransaccionInvoker()

	cmd := NuevoAnulacionVentaCommand(99, 1, "abc", facade.KardexReversion())
	err := invoker.EjecutarOperacion(context.Background(), cmd)
	esErrorNegocio(t, err)

	if invoker.CantidadEnHistorial() != 0 {
		t.Fatalf("un comando fallido no debe apilarse en el historial Undo")
	}
	bitacora, _ := invoker.HistorialAuditoria(context.Background())
	if len(bitacora) != 1 || bitacora[0].Estado != "ERROR" {
		t.Fatalf("se esperaba registro ERROR en bitácora, se obtuvo %+v", bitacora)
	}
}
