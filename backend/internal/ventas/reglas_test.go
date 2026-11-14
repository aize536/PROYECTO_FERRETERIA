package ventas

import (
	"errors"
	"testing"

	"ferreteria/backend/internal/plataforma"
)

const tcPrueba plataforma.TipoCambio = 3_3750 // S/ 3.3750 per US$

func ptr[T any](v T) *T { return &v }

func contexto() Contexto {
	return Contexto{
		TipoCambio: tcPrueba,
		Productos: map[int64]ProductoEnVenta{
			1:  {ID: 1, Nombre: "Taladro", Unidad: "Unidad (und)", CategoriaID: 1, Moneda: "PEN", Precio: 280_00, Stock: 15, Activo: true},
			2:  {ID: 2, Nombre: "Martillo", Unidad: "Unidad (und)", CategoriaID: 1, Moneda: "PEN", Precio: 35_00, Stock: 40, Activo: true},
			3:  {ID: 3, Nombre: "Clavos", Unidad: "Kilos (kg)", CategoriaID: 2, Moneda: "PEN", Precio: 18_00, Stock: 2, Activo: false},
			4:  {ID: 4, Nombre: "Pintura", Unidad: "Galones", CategoriaID: 3, Moneda: "PEN", Precio: 85_00, Stock: 8, Activo: true},
			9:  {ID: 9, Nombre: "Cinta aislante", Unidad: "Unidad (und)", CategoriaID: 5, Moneda: "PEN", Precio: 8_50, Stock: 45, Activo: true},
			11: {ID: 11, Nombre: "Amoladora", Unidad: "Unidad (und)", CategoriaID: 1, Moneda: "USD", Precio: 89_90, Stock: 6, Activo: true},
		},
		Metodos: map[string]MetodoPago{
			"EFECTIVO":      {Codigo: "EFECTIVO", Nombre: "Efectivo", PermiteVuelto: true},
			"YAPE":          {Codigo: "YAPE", Nombre: "Yape"},
			"TARJETA":       {Codigo: "TARJETA", Nombre: "Tarjeta"},
			"TRANSFERENCIA": {Codigo: "TRANSFERENCIA", Nombre: "Transferencia", RequiereReferencia: true},
		},
	}
}

func items(pares ...int64) []LineaSolicitada {
	var out []LineaSolicitada
	for i := 0; i < len(pares); i += 2 {
		out = append(out, LineaSolicitada{ProductoID: pares[i], Cantidad: int32(pares[i+1])})
	}
	return out
}

func esErrorNegocio(t *testing.T, err error) {
	t.Helper()
	var en *plataforma.ErrorNegocio
	if !errors.As(err, &en) {
		t.Fatalf("se esperaba un error de negocio, se obtuvo %v", err)
	}
}

// --- IGV --------------------------------------------------------------

func TestDesglosarIGV(t *testing.T) {
	casos := []struct{ total, base, igv plataforma.Dinero }{
		{665_00, 563_56, 101_44},
		{380_00, 322_03, 57_97},
		{960_00, 813_56, 146_44},
		{118_00, 100_00, 18_00},
		{1, 1, 0},
	}
	for _, c := range casos {
		base, igv := DesglosarIGV(c.total)
		if base != c.base || igv != c.igv {
			t.Errorf("DesglosarIGV(%s) = %s + %s; se esperaba %s + %s", c.total, base, igv, c.base, c.igv)
		}
	}
}

// --- Currency ---------------------------------------------------------

func TestConvertirMonedas(t *testing.T) {
	if got := plataforma.Convertir(89_90, "USD", "PEN", tcPrueba); got != 303_41 { // 89.90 * 3.375 = 303.4125
		t.Errorf("USD->PEN = %s; se esperaba 303.41", got)
	}
	if got := plataforma.Convertir(280_00, "PEN", "USD", tcPrueba); got != 82_96 { // 280 / 3.375 = 82.963
		t.Errorf("PEN->USD = %s; se esperaba 82.96", got)
	}
}

func TestProductoEnDolaresSeVendeEnSoles(t *testing.T) {
	liq, err := Liquidar(Solicitud{Moneda: "PEN", Items: items(11, 2)}, contexto())
	if err != nil {
		t.Fatal(err)
	}
	if liq.Lineas[0].PrecioUnitario != 303_41 || liq.Total != 606_82 {
		t.Fatalf("precio convertido inesperado: %+v", liq.Lineas[0])
	}
}

func TestVentaEnDolaresConvierteProductosEnSoles(t *testing.T) {
	liq, err := Liquidar(Solicitud{Moneda: "USD", Items: items(1, 1, 11, 1)}, contexto())
	if err != nil {
		t.Fatal(err)
	}
	if liq.Total != 82_96+89_90 {
		t.Fatalf("total en dólares inesperado: %s", liq.Total)
	}
}

func TestSinTipoDeCambioNoSeMezclanMonedas(t *testing.T) {
	c := contexto()
	c.TipoCambio = 0
	_, err := Liquidar(Solicitud{Moneda: "PEN", Items: items(11, 1)}, c)
	esErrorNegocio(t, err)
	// A sale only in soles with products in soles does not need the rate.
	if _, err := Liquidar(Solicitud{Moneda: "PEN", Items: items(2, 1)}, c); err != nil {
		t.Fatalf("una venta solo en soles no requiere tipo de cambio: %v", err)
	}
}

// --- Promotions -------------------------------------------------------

func TestDosPorUno(t *testing.T) {
	c := contexto()
	c.Promociones = []Promocion{{ID: 1, Nombre: "2x1", Tipo: PromoLlevaPaga, ProductoID: ptr(int64(9)), Lleva: 2, Paga: 1}}
	liq, err := Liquidar(Solicitud{Moneda: "PEN", Items: items(9, 5)}, c) // 5 units: pays 3
	if err != nil {
		t.Fatal(err)
	}
	l := liq.Lineas[0]
	if l.Descuento != 17_00 || l.Importe != 25_50 || l.PromocionID == nil {
		t.Fatalf("2x1 mal aplicado: %+v", l)
	}
}

func TestPorcentajePorCategoria(t *testing.T) {
	c := contexto()
	c.Promociones = []Promocion{{ID: 2, Nombre: "10% pinturas", Tipo: PromoPorcentaje, CategoriaID: ptr(int16(3)), Porcentaje: 10_00}}
	liq, err := Liquidar(Solicitud{Moneda: "PEN", Items: items(4, 3, 2, 1)}, c)
	if err != nil {
		t.Fatal(err)
	}
	if liq.Lineas[0].Descuento != 25_50 || liq.Lineas[1].Descuento != 0 || liq.Descuento != 25_50 {
		t.Fatalf("descuento por categoría inesperado: %+v", liq.Lineas)
	}
}

func TestMontoFijoPorUnidad(t *testing.T) {
	c := contexto()
	c.Promociones = []Promocion{{ID: 3, Nombre: "S/ 5 menos", Tipo: PromoMonto, ProductoID: ptr(int64(2)), Monto: 5_00}}
	liq, err := Liquidar(Solicitud{Moneda: "PEN", Items: items(2, 3)}, c)
	if err != nil {
		t.Fatal(err)
	}
	if liq.Lineas[0].Descuento != 15_00 || liq.Total != 90_00 {
		t.Fatalf("descuento por monto inesperado: %+v", liq.Lineas[0])
	}
}

func TestSeAplicaLaPromocionQueMasAhorraSinAcumular(t *testing.T) {
	c := contexto()
	c.Promociones = []Promocion{
		{ID: 1, Nombre: "5% herramientas", Tipo: PromoPorcentaje, CategoriaID: ptr(int16(1)), Porcentaje: 5_00},
		{ID: 2, Nombre: "S/ 5 menos", Tipo: PromoMonto, ProductoID: ptr(int64(2)), Monto: 5_00},
	}
	liq, err := Liquidar(Solicitud{Moneda: "PEN", Items: items(2, 2)}, c) // 5% = 3.50 ; monto = 10.00
	if err != nil {
		t.Fatal(err)
	}
	if l := liq.Lineas[0]; l.Descuento != 10_00 || *l.PromocionID != 2 {
		t.Fatalf("debió elegir la promoción de S/ 5: %+v", l)
	}
}

// --- Fiscal rules -----------------------------------------------------

func TestFacturaExigeClienteConRUC(t *testing.T) {
	s := Solicitud{TipoComprobante: Factura, Moneda: "PEN", Items: items(2, 1)}
	c := contexto()
	liq, _ := Liquidar(s, c)
	c.Cliente = &ClienteEnVenta{TipoDoc: "DNI"}
	esErrorNegocio(t, ValidarEmision(s, liq, c))
	c.Cliente = &ClienteEnVenta{TipoDoc: "RUC"}
	if err := ValidarEmision(s, liq, c); err != nil {
		t.Fatalf("una factura con RUC debe aceptarse: %v", err)
	}
}

func TestBoletaMayorA700SolesExigeCliente(t *testing.T) {
	c := contexto()
	s := Solicitud{TipoComprobante: Boleta, Moneda: "PEN", Items: items(1, 3)} // S/ 840
	liq, _ := Liquidar(s, c)
	esErrorNegocio(t, ValidarEmision(s, liq, c))

	// In dollars the limit is compared in soles: US$ 250 = S/ 843.75.
	s = Solicitud{TipoComprobante: Boleta, Moneda: "USD", Items: items(11, 3)} // US$ 269.70
	liq, _ = Liquidar(s, c)
	esErrorNegocio(t, ValidarEmision(s, liq, c))

	c.Cliente = &ClienteEnVenta{TipoDoc: "DNI"}
	if err := ValidarEmision(s, liq, c); err != nil {
		t.Fatalf("con cliente identificado debe aceptarse: %v", err)
	}
}

func TestRechazaStockInsuficienteYProductoInactivo(t *testing.T) {
	_, err := Liquidar(Solicitud{Moneda: "PEN", Items: items(2, 41)}, contexto())
	esErrorNegocio(t, err)
	_, err = Liquidar(Solicitud{Moneda: "PEN", Items: items(3, 1)}, contexto())
	esErrorNegocio(t, err)
}

// --- Payments ---------------------------------------------------------

func TestEfectivoConVuelto(t *testing.T) {
	pagos, vuelto, err := AplicarPagos(350_00, "PEN",
		[]PagoSolicitado{{Metodo: "EFECTIVO", Moneda: "PEN", Monto: 400_00}}, contexto())
	if err != nil {
		t.Fatal(err)
	}
	if vuelto != 50_00 || pagos[0].Aplicado != 350_00 {
		t.Fatalf("vuelto inesperado: %s, %+v", vuelto, pagos)
	}
}

func TestPagoMixtoDolaresEfectivoYYape(t *testing.T) {
	// S/ 140: US$ 20 in cash (= S/ 67.50) + S/ 80 by Yape -> change S/ 7.50 out of the cash.
	pagos, vuelto, err := AplicarPagos(140_00, "PEN", []PagoSolicitado{
		{Metodo: "EFECTIVO", Moneda: "USD", Monto: 20_00},
		{Metodo: "YAPE", Moneda: "PEN", Monto: 80_00},
	}, contexto())
	if err != nil {
		t.Fatal(err)
	}
	if pagos[0].Equivalente != 67_50 || pagos[0].TipoCambio == nil || pagos[1].TipoCambio != nil {
		t.Fatalf("conversión del pago inesperada: %+v", pagos)
	}
	if vuelto != 7_50 || pagos[0].Aplicado != 60_00 || pagos[1].Aplicado != 80_00 {
		t.Fatalf("reparto del vuelto inesperado: vuelto %s, %+v", vuelto, pagos)
	}
}

func TestPagoIncompleto(t *testing.T) {
	_, _, err := AplicarPagos(100_00, "PEN", []PagoSolicitado{{Metodo: "YAPE", Moneda: "PEN", Monto: 60_00}}, contexto())
	esErrorNegocio(t, err)
}

func TestTarjetaNoPuedeExcederElTotal(t *testing.T) {
	_, _, err := AplicarPagos(100_00, "PEN", []PagoSolicitado{
		{Metodo: "EFECTIVO", Moneda: "PEN", Monto: 50_00},
		{Metodo: "TARJETA", Moneda: "PEN", Monto: 120_00},
	}, contexto())
	esErrorNegocio(t, err)
}

func TestTransferenciaRequiereReferencia(t *testing.T) {
	_, _, err := AplicarPagos(100_00, "PEN", []PagoSolicitado{{Metodo: "TRANSFERENCIA", Moneda: "PEN", Monto: 100_00}}, contexto())
	esErrorNegocio(t, err)
	_, _, err = AplicarPagos(100_00, "PEN", []PagoSolicitado{{Metodo: "TRANSFERENCIA", Moneda: "PEN", Monto: 100_00, Referencia: "OP-123"}}, contexto())
	if err != nil {
		t.Fatal(err)
	}
}

// --- Request shape ----------------------------------------------------

func TestValidarUneProductosRepetidos(t *testing.T) {
	s := Solicitud{Moneda: "PEN", Items: items(2, 1, 2, 3)}
	if err := s.Validar(false); err != nil {
		t.Fatal(err)
	}
	if len(s.Items) != 1 || s.Items[0].Cantidad != 4 {
		t.Fatalf("se esperaba una sola línea con 4 unidades: %+v", s.Items)
	}
}

func TestValidarEmisionExigePagos(t *testing.T) {
	s := Solicitud{TipoComprobante: Boleta, Moneda: "PEN", Items: items(2, 1)}
	esErrorNegocio(t, s.Validar(true))
}
