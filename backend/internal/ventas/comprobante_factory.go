package ventas

import (
	"fmt"
	"strings"
	"sync"

	"ferreteria/backend/internal/plataforma"
)

// ---------------------------------------------------------------------
// Patrón Factory Method (Creacional): Emisión de Comprobantes Fiscales
// ---------------------------------------------------------------------

// ComprobanteFiscal define el contrato polimórfico que todo comprobante
// tributario de la ferretería debe cumplir (Boleta, Factura y futuras
// extensiones como Nota de Crédito o Guía de Remisión).
type ComprobanteFiscal interface {
	Tipo() string
	SerieDefecto() string
	ValidarDatosCliente(cliente *ClienteEnVenta, total plataforma.Dinero, moneda string, tc plataforma.TipoCambio) error
	CalcularImpuestos(total plataforma.Dinero) (base plataforma.Dinero, igv plataforma.Dinero)
	GenerarDocumento(comp Comprobante) (string, error)
}

// ComprobanteFactory es el creador abstracto del patrón Factory Method.
type ComprobanteFactory interface {
	CrearComprobante() ComprobanteFiscal
}

// ---------------------------------------------------------------------
// Producto Concreto 1: BoletaVenta
// ---------------------------------------------------------------------

// BoletaVenta representa una Boleta de Venta (serie B001).
// Permite ventas a Público General hasta S/ 700.00; por encima exige
// identificación del cliente (DNI o RUC) conforme a normativa SUNAT.
type BoletaVenta struct {
	Serie         string
	IgvIncluido   bool
	LimiteAnonimo plataforma.Dinero
}

// Tipo devuelve el identificador del comprobante.
func (b *BoletaVenta) Tipo() string { return Boleta }

// SerieDefecto devuelve la serie fiscal asignada a boletas.
func (b *BoletaVenta) SerieDefecto() string { return b.Serie }

// ValidarDatosCliente aplica la regla tributaria de identificación para boletas.
func (b *BoletaVenta) ValidarDatosCliente(cliente *ClienteEnVenta, total plataforma.Dinero, moneda string, tc plataforma.TipoCambio) error {
	if cliente != nil {
		return nil
	}
	if moneda != plataforma.PEN && tc <= 0 {
		return plataforma.Invalido("No hay tipo de cambio registrado")
	}
	if plataforma.Convertir(total, moneda, plataforma.PEN, tc) > b.LimiteAnonimo {
		return plataforma.Invalido("Las boletas mayores a S/ 700.00 deben identificar al cliente (DNI o RUC)")
	}
	return nil
}

// CalcularImpuestos desglosa operación gravada e IGV del total (IGV incluido).
func (b *BoletaVenta) CalcularImpuestos(total plataforma.Dinero) (base, igv plataforma.Dinero) {
	return DesglosarIGV(total)
}

// GenerarDocumento construye la representación textual del ticket de boleta.
func (b *BoletaVenta) GenerarDocumento(comp Comprobante) (string, error) {
	serie := comp.Serie
	if serie == "" {
		serie = b.Serie
	}
	clienteTxt := "Público General"
	if comp.Cliente != nil {
		clienteTxt = fmt.Sprintf("%s (%s: %s)", comp.Cliente.Nombre, comp.Cliente.TipoDoc, comp.Cliente.NumDoc)
	}
	var sb strings.Builder
	fmt.Fprintf(&sb, "BOLETA DE VENTA %s-%08d\n", serie, comp.Numero)
	fmt.Fprintf(&sb, "Cliente: %s\n", clienteTxt)
	fmt.Fprintf(&sb, "Total (%s): %s (IGV incluido: %v)\n", comp.Moneda, comp.Total.String(), b.IgvIncluido)
	return sb.String(), nil
}

// ---------------------------------------------------------------------
// Producto Concreto 2: FacturaVenta
// ---------------------------------------------------------------------

// FacturaVenta representa una Factura comercial (serie F001).
// Exige obligatoriamente cliente con RUC válido (11 dígitos) y desglosa
// explícitamente Base Imponible, IGV (18%) y Monto Total.
type FacturaVenta struct {
	Serie   string
	TasaIGV int
}

// Tipo devuelve el identificador del comprobante.
func (f *FacturaVenta) Tipo() string { return Factura }

// SerieDefecto devuelve la serie fiscal asignada a facturas.
func (f *FacturaVenta) SerieDefecto() string { return f.Serie }

// ValidarDatosCliente exige un cliente registrado con RUC.
func (f *FacturaVenta) ValidarDatosCliente(cliente *ClienteEnVenta, _ plataforma.Dinero, _ string, _ plataforma.TipoCambio) error {
	if cliente == nil || cliente.TipoDoc != "RUC" {
		return plataforma.Invalido("Las facturas requieren obligatoriamente un cliente con RUC (11 dígitos)")
	}
	return nil
}

// CalcularImpuestos desglosa base imponible e IGV usando la tasa configurada.
func (f *FacturaVenta) CalcularImpuestos(total plataforma.Dinero) (base, igv plataforma.Dinero) {
	tasa := plataforma.Dinero(f.TasaIGV)
	if tasa <= 0 {
		tasa = TasaIGV
	}
	base = (total*100 + (100+tasa)/2) / (100 + tasa)
	return base, total - base
}

// GenerarDocumento construye la representación fiscal con desglose de IGV.
func (f *FacturaVenta) GenerarDocumento(comp Comprobante) (string, error) {
	if comp.Cliente == nil || comp.Cliente.TipoDoc != "RUC" {
		return "", plataforma.Invalido("No se puede emitir una factura sin cliente con RUC")
	}
	serie := comp.Serie
	if serie == "" {
		serie = f.Serie
	}
	base, igv := f.CalcularImpuestos(comp.Total)
	var sb strings.Builder
	fmt.Fprintf(&sb, "FACTURA %s-%08d\n", serie, comp.Numero)
	fmt.Fprintf(&sb, "RUC: %s | Razón Social: %s\n", comp.Cliente.NumDoc, comp.Cliente.Nombre)
	if comp.Cliente.Direccion != "" {
		fmt.Fprintf(&sb, "Domicilio Fiscal: %s\n", comp.Cliente.Direccion)
	}
	fmt.Fprintf(&sb, "Op. Gravada: %s | IGV (%d%%): %s | Total (%s): %s\n",
		base.String(), f.TasaIGV, igv.String(), comp.Moneda, comp.Total.String())
	return sb.String(), nil
}

// ---------------------------------------------------------------------
// Creadores Concretos: BoletaFactory y FacturaFactory
// ---------------------------------------------------------------------

// BoletaFactory instancia comprobantes concretos de tipo BoletaVenta.
type BoletaFactory struct{}

// CrearComprobante retorna una nueva instancia configurada de BoletaVenta.
func (f *BoletaFactory) CrearComprobante() ComprobanteFiscal {
	return &BoletaVenta{
		Serie:         "B001",
		IgvIncluido:   true,
		LimiteAnonimo: MontoBoletaIdentificada,
	}
}

// FacturaFactory instancia comprobantes concretos de tipo FacturaVenta.
type FacturaFactory struct{}

// CrearComprobante retorna una nueva instancia configurada de FacturaVenta.
func (f *FacturaFactory) CrearComprobante() ComprobanteFiscal {
	return &FacturaVenta{
		Serie:   "F001",
		TasaIGV: TasaIGV,
	}
}

// ---------------------------------------------------------------------
// Registro Extensible de Fábricas (Principio Abierto/Cerrado - OCP)
// ---------------------------------------------------------------------

var (
	fabricasMu          sync.RWMutex
	fabricasComprobante = map[string]ComprobanteFactory{
		Boleta:  &BoletaFactory{},
		Factura: &FacturaFactory{},
	}
)

// ObtenerComprobanteFactory selecciona la fábrica concreta correspondiente al
// tipo de comprobante sin acoplar a los clientes a bloques switch rígidos.
func ObtenerComprobanteFactory(tipo string) (ComprobanteFactory, error) {
	fabricasMu.RLock()
	factory, ok := fabricasComprobante[tipo]
	fabricasMu.RUnlock()
	if !ok {
		return nil, plataforma.Invalido("Tipo de comprobante inválido")
	}
	return factory, nil
}

// RegistrarComprobanteFactory permite extender el catálogo con nuevos tipos de
// comprobante (ej. Nota de Crédito, Guía de Remisión) sin modificar código existente.
func RegistrarComprobanteFactory(tipo string, factory ComprobanteFactory) {
	fabricasMu.Lock()
	defer fabricasMu.Unlock()
	fabricasComprobante[tipo] = factory
}
