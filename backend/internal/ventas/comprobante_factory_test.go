package ventas

import (
	"fmt"
	"strings"
	"testing"

	"ferreteria/backend/internal/plataforma"
)

func TestFactoryMethodBoletaYFactura(t *testing.T) {
	boletaFactory, err := ObtenerComprobanteFactory(Boleta)
	if err != nil {
		t.Fatalf("no se obtuvo BoletaFactory: %v", err)
	}
	boleta := boletaFactory.CrearComprobante()
	if boleta.Tipo() != Boleta || boleta.SerieDefecto() != "B001" {
		t.Fatalf("BoletaVenta mal inicializada: tipo=%s serie=%s", boleta.Tipo(), boleta.SerieDefecto())
	}

	// Boleta menor o igual a S/ 700 permite Público General.
	if err := boleta.ValidarDatosCliente(nil, 500_00, plataforma.PEN, tcPrueba); err != nil {
		t.Fatalf("boleta <= 700 sin cliente debe permitirse: %v", err)
	}
	// Boleta mayor a S/ 700 sin cliente debe rechazarse.
	esErrorNegocio(t, boleta.ValidarDatosCliente(nil, 750_00, plataforma.PEN, tcPrueba))

	docBoleta, err := boleta.GenerarDocumento(Comprobante{
		Serie: "B001", Numero: 15, TipoComprobante: Boleta, Moneda: plataforma.PEN, Total: 118_00,
	})
	if err != nil || !strings.Contains(docBoleta, "BOLETA DE VENTA B001-00000015") {
		t.Fatalf("documento de boleta inesperado: %q (err=%v)", docBoleta, err)
	}

	facturaFactory, err := ObtenerComprobanteFactory(Factura)
	if err != nil {
		t.Fatalf("no se obtuvo FacturaFactory: %v", err)
	}
	factura := facturaFactory.CrearComprobante()
	if factura.Tipo() != Factura || factura.SerieDefecto() != "F001" {
		t.Fatalf("FacturaVenta mal inicializada: tipo=%s serie=%s", factura.Tipo(), factura.SerieDefecto())
	}

	// Factura exige RUC.
	esErrorNegocio(t, factura.ValidarDatosCliente(nil, 118_00, plataforma.PEN, tcPrueba))
	esErrorNegocio(t, factura.ValidarDatosCliente(&ClienteEnVenta{TipoDoc: "DNI"}, 118_00, plataforma.PEN, tcPrueba))
	if err := factura.ValidarDatosCliente(&ClienteEnVenta{TipoDoc: "RUC"}, 118_00, plataforma.PEN, tcPrueba); err != nil {
		t.Fatalf("factura con RUC debe ser válida: %v", err)
	}

	base, igv := factura.CalcularImpuestos(118_00)
	if base != 100_00 || igv != 18_00 {
		t.Fatalf("desglose IGV inesperado: base=%s igv=%s", base, igv)
	}

	docFactura, err := factura.GenerarDocumento(Comprobante{
		Serie: "F001", Numero: 7, TipoComprobante: Factura, Moneda: plataforma.PEN, Total: 118_00,
		Cliente: &ClienteComprobante{
			TipoDoc:   "RUC",
			NumDoc:    "20601234567",
			Nombre:    "Constructora Las Torres S.A.C.",
			Direccion: "Av. La Molina 450, Ate",
		},
	})
	if err != nil || !strings.Contains(docFactura, "FACTURA F001-00000007") || !strings.Contains(docFactura, "IGV (18%): 18.00") {
		t.Fatalf("documento de factura inesperado: %q (err=%v)", docFactura, err)
	}
}

func TestFactoryMethodRechazaTipoInvalido(t *testing.T) {
	_, err := ObtenerComprobanteFactory("Ticket")
	esErrorNegocio(t, err)
}

// --- Demostración del Principio Abierto/Cerrado (OCP) ---

type notaCreditoDemo struct{ serie string }

func (n *notaCreditoDemo) Tipo() string         { return "NotaCredito" }
func (n *notaCreditoDemo) SerieDefecto() string { return n.serie }
func (n *notaCreditoDemo) ValidarDatosCliente(cliente *ClienteEnVenta, _ plataforma.Dinero, _ string, _ plataforma.TipoCambio) error {
	if cliente == nil {
		return plataforma.Invalido("La nota de crédito requiere un cliente identificado")
	}
	return nil
}
func (n *notaCreditoDemo) CalcularImpuestos(total plataforma.Dinero) (plataforma.Dinero, plataforma.Dinero) {
	return DesglosarIGV(total)
}
func (n *notaCreditoDemo) GenerarDocumento(comp Comprobante) (string, error) {
	return fmt.Sprintf("NOTA DE CREDITO %s-%08d Total=%s", n.serie, comp.Numero, comp.Total.String()), nil
}

type notaCreditoFactoryDemo struct{}

func (f *notaCreditoFactoryDemo) CrearComprobante() ComprobanteFiscal {
	return &notaCreditoDemo{serie: "NC01"}
}

func TestFactoryMethodExtensibleSinModificarExistenteOCP(t *testing.T) {
	RegistrarComprobanteFactory("NotaCredito", &notaCreditoFactoryDemo{})
	t.Cleanup(func() {
		fabricasMu.Lock()
		delete(fabricasComprobante, "NotaCredito")
		fabricasMu.Unlock()
	})

	factory, err := ObtenerComprobanteFactory("NotaCredito")
	if err != nil {
		t.Fatalf("debió resolver la nueva fábrica registrada por OCP: %v", err)
	}
	nc := factory.CrearComprobante()
	if nc.SerieDefecto() != "NC01" {
		t.Fatalf("serie esperada NC01, se obtuvo %s", nc.SerieDefecto())
	}
	doc, err := nc.GenerarDocumento(Comprobante{Numero: 1, Total: 236_00})
	if err != nil || !strings.Contains(doc, "NOTA DE CREDITO NC01-00000001") {
		t.Fatalf("documento NotaCredito inesperado: %q (err=%v)", doc, err)
	}
}
