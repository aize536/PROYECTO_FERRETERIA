// Package ventas registers sales (boletas and facturas) and queries them.
//
// The business rules live in this file as pure functions (no database), so
// they can be tested in isolation:
//
//	Liquidar        prices the cart: currency conversion and promotions.
//	ValidarEmision  fiscal rules (factura with RUC, boleta over S/ 700).
//	AplicarPagos    mixed payments, currencies and change (vuelto).
package ventas

import (
	"fmt"
	"strings"

	"ferreteria/backend/internal/plataforma"
)

// Business constants.
const (
	Boleta  = "Boleta"
	Factura = "Factura"

	// TasaIGV is 18% expressed as a percentage.
	TasaIGV = 18
	// MontoBoletaIdentificada: SUNAT requires identifying the buyer on a
	// boleta whose total exceeds S/ 700.00 (compared in soles).
	MontoBoletaIdentificada plataforma.Dinero = 700_00

	maxLineas = 100
	maxPagos  = 10
)

// Promotion types (same values as table promociones).
const (
	PromoPorcentaje = "PORCENTAJE"
	PromoMonto      = "MONTO"
	PromoLlevaPaga  = "LLEVA_PAGA"
)

// LineaSolicitada is one product requested in a sale.
type LineaSolicitada struct {
	ProductoID int64 `json:"productoId"`
	Cantidad   int32 `json:"cantidad"`
}

// PagoSolicitado is one payment handed by the customer.
type PagoSolicitado struct {
	Metodo     string            `json:"metodo"`
	Moneda     string            `json:"moneda"`
	Monto      plataforma.Dinero `json:"monto"`
	Referencia string            `json:"referencia"`
}

// Solicitud is the payload to quote or register a sale. Prices are never
// taken from the client: they are read from the database.
type Solicitud struct {
	TipoComprobante string            `json:"tipoComprobante"`
	ClienteID       *int64            `json:"clienteId"`
	Moneda          string            `json:"moneda"`
	Items           []LineaSolicitada `json:"items"`
	Pagos           []PagoSolicitado  `json:"pagos"`
}

// Validar checks the request shape and merges repeated products. When
// paraEmitir is false (a quote) receipt type and payments are not required.
func (s *Solicitud) Validar(paraEmitir bool) error {
	if !plataforma.MonedaValida(s.Moneda) {
		return plataforma.Invalido("Moneda inválida (PEN o USD)")
	}
	if len(s.Items) == 0 {
		return plataforma.Invalido("El carrito está vacío")
	}
	if len(s.Items) > maxLineas {
		return plataforma.Invalido("Demasiados productos en una sola venta")
	}
	unidos := make([]LineaSolicitada, 0, len(s.Items))
	posicion := make(map[int64]int, len(s.Items))
	for _, it := range s.Items {
		if it.ProductoID <= 0 || it.Cantidad <= 0 || it.Cantidad > 100_000 {
			return plataforma.Invalido("Producto o cantidad inválidos")
		}
		if i, ok := posicion[it.ProductoID]; ok {
			unidos[i].Cantidad += it.Cantidad
			continue
		}
		posicion[it.ProductoID] = len(unidos)
		unidos = append(unidos, it)
	}
	s.Items = unidos

	if !paraEmitir {
		return nil
	}
	if s.TipoComprobante != Boleta && s.TipoComprobante != Factura {
		return plataforma.Invalido("Tipo de comprobante inválido")
	}
	if s.TipoComprobante == Factura && s.ClienteID == nil {
		return plataforma.Invalido("La factura requiere un cliente con RUC")
	}
	if len(s.Pagos) == 0 {
		return plataforma.Invalido("Registre al menos un pago")
	}
	if len(s.Pagos) > maxPagos {
		return plataforma.Invalido("Demasiados pagos en una sola venta")
	}
	return nil
}

// ProductoEnVenta is the product data read (and locked) during the sale.
type ProductoEnVenta struct {
	ID          int64
	Nombre      string
	Unidad      string
	CategoriaID int16
	Moneda      string
	Precio      plataforma.Dinero // in Moneda, IGV included
	Stock       int32
	Activo      bool
}

// Promocion is a promotion in force.
type Promocion struct {
	ID          int64
	Nombre      string
	Tipo        string
	ProductoID  *int64
	CategoriaID *int16
	Porcentaje  plataforma.Dinero // hundredths of a percent: 10.00 % = 1000
	Monto       plataforma.Dinero // per unit, in the product's currency
	Lleva       int16
	Paga        int16
}

func (p Promocion) aplicaA(prod ProductoEnVenta) bool {
	return (p.ProductoID != nil && *p.ProductoID == prod.ID) ||
		(p.CategoriaID != nil && *p.CategoriaID == prod.CategoriaID)
}

// ClienteEnVenta is the customer data read during the sale.
type ClienteEnVenta struct {
	TipoDoc string
}

// MetodoPago is a payment method (table metodos_pago).
type MetodoPago struct {
	Codigo             string
	Nombre             string
	PermiteVuelto      bool
	RequiereReferencia bool
}

// Contexto is everything the rules need, read from the database.
type Contexto struct {
	TipoCambio  plataforma.TipoCambio // "venta" rate in force; 0 = none registered
	Productos   map[int64]ProductoEnVenta
	Promociones []Promocion
	Cliente     *ClienteEnVenta
	Metodos     map[string]MetodoPago
}

// Linea is a priced line of the sale, in the sale currency.
type Linea struct {
	ProductoID     int64             `json:"productoId"`
	Nombre         string            `json:"nombre"`
	Unidad         string            `json:"unidad"`
	Cantidad       int32             `json:"cantidad"`
	PrecioUnitario plataforma.Dinero `json:"precioUnitario"`
	Descuento      plataforma.Dinero `json:"descuento"`
	Importe        plataforma.Dinero `json:"importe"`
	PromocionID    *int64            `json:"promocionId"`
	Promocion      string            `json:"promocion"`
}

// Liquidacion is the priced sale.
type Liquidacion struct {
	Lineas    []Linea
	Descuento plataforma.Dinero
	Subtotal  plataforma.Dinero
	IGV       plataforma.Dinero
	Total     plataforma.Dinero
}

// Liquidar prices the cart in the sale currency and applies, on each line,
// the promotion that saves the most (promotions do not stack).
func Liquidar(s Solicitud, c Contexto) (Liquidacion, error) {
	var liq Liquidacion
	for _, it := range s.Items {
		p, ok := c.Productos[it.ProductoID]
		if !ok {
			return liq, plataforma.Invalido(fmt.Sprintf("El producto #%d no existe", it.ProductoID))
		}
		if !p.Activo {
			return liq, plataforma.Invalido(fmt.Sprintf("El producto «%s» no está disponible para la venta", p.Nombre))
		}
		if p.Stock < it.Cantidad {
			return liq, plataforma.Conflicto(fmt.Sprintf("Stock insuficiente de «%s»: disponible %d", p.Nombre, p.Stock))
		}
		if p.Moneda != s.Moneda && c.TipoCambio <= 0 {
			return liq, plataforma.Invalido("No hay tipo de cambio registrado: regístrelo para vender en otra moneda")
		}

		precio := plataforma.Convertir(p.Precio, p.Moneda, s.Moneda, c.TipoCambio)
		linea := Linea{
			ProductoID: p.ID, Nombre: p.Nombre, Unidad: p.Unidad,
			Cantidad: it.Cantidad, PrecioUnitario: precio,
		}
		for _, promo := range c.Promociones {
			if !promo.aplicaA(p) {
				continue
			}
			if d := descuento(promo, p, precio, it.Cantidad, s.Moneda, c.TipoCambio); d > linea.Descuento {
				id := promo.ID
				linea.Descuento, linea.PromocionID, linea.Promocion = d, &id, promo.Nombre
			}
		}
		linea.Importe = precio*plataforma.Dinero(it.Cantidad) - linea.Descuento
		liq.Lineas = append(liq.Lineas, linea)
		liq.Descuento += linea.Descuento
		liq.Total += linea.Importe
	}
	if liq.Total <= 0 {
		return liq, plataforma.Invalido("El total de la venta debe ser mayor a cero")
	}
	liq.Subtotal, liq.IGV = DesglosarIGV(liq.Total)
	return liq, nil
}

// descuento returns the discount of one promotion on a line.
func descuento(promo Promocion, p ProductoEnVenta, precio plataforma.Dinero, cantidad int32,
	moneda string, tc plataforma.TipoCambio) plataforma.Dinero {
	bruto := precio * plataforma.Dinero(cantidad)
	switch promo.Tipo {
	case PromoPorcentaje:
		return (bruto*promo.Porcentaje + 5_000) / 10_000
	case PromoMonto:
		porUnidad := plataforma.Convertir(promo.Monto, p.Moneda, moneda, tc)
		return min(porUnidad, precio) * plataforma.Dinero(cantidad)
	case PromoLlevaPaga:
		if promo.Lleva <= promo.Paga || promo.Paga < 1 {
			return 0
		}
		gratis := (cantidad / int32(promo.Lleva)) * int32(promo.Lleva-promo.Paga)
		return precio * plataforma.Dinero(gratis)
	}
	return 0
}

// ValidarEmision applies the fiscal rules before issuing the receipt.
func ValidarEmision(s Solicitud, liq Liquidacion, c Contexto) error {
	if s.TipoComprobante == Factura && (c.Cliente == nil || c.Cliente.TipoDoc != "RUC") {
		return plataforma.Invalido("Las facturas requieren obligatoriamente un cliente con RUC (11 dígitos)")
	}
	if s.TipoComprobante == Boleta && c.Cliente == nil {
		if s.Moneda != plataforma.PEN && c.TipoCambio <= 0 {
			return plataforma.Invalido("No hay tipo de cambio registrado")
		}
		if plataforma.Convertir(liq.Total, s.Moneda, plataforma.PEN, c.TipoCambio) > MontoBoletaIdentificada {
			return plataforma.Invalido("Las boletas mayores a S/ 700.00 deben identificar al cliente (DNI o RUC)")
		}
	}
	return nil
}

// PagoAplicado is a payment as stored in venta_pago.
// It is sent to fn_venta_registrar as JSON.
type PagoAplicado struct {
	Metodo      string                 `json:"metodo"`
	Moneda      string                 `json:"moneda"`
	Monto       plataforma.Dinero      `json:"monto"`       // as handed, in Moneda
	TipoCambio  *plataforma.TipoCambio `json:"tipoCambio"`  // only when Moneda differs from the sale
	Equivalente plataforma.Dinero      `json:"equivalente"` // in the sale currency
	Aplicado    plataforma.Dinero      `json:"aplicado"`    // Equivalente minus the change given back
	Referencia  string                 `json:"referencia"`
}

// AplicarPagos validates the payments against the total and computes the
// change. Only cash can exceed the total (and gives change); card, Yape,
// transfer, etc. are charged for the exact amount. Change is given in the
// sale currency.
func AplicarPagos(total plataforma.Dinero, moneda string, pagos []PagoSolicitado, c Contexto) ([]PagoAplicado, plataforma.Dinero, error) {
	aplicados := make([]PagoAplicado, 0, len(pagos))
	var suma, efectivo plataforma.Dinero
	for _, p := range pagos {
		m, ok := c.Metodos[p.Metodo]
		if !ok {
			return nil, 0, plataforma.Invalido("Método de pago inválido")
		}
		if !plataforma.MonedaValida(p.Moneda) {
			return nil, 0, plataforma.Invalido("Moneda de pago inválida")
		}
		if p.Monto <= 0 {
			return nil, 0, plataforma.Invalido("Cada pago debe ser mayor a cero")
		}
		ref := strings.TrimSpace(p.Referencia)
		if len([]rune(ref)) > 60 {
			return nil, 0, plataforma.Invalido("La referencia del pago es demasiado larga")
		}
		if m.RequiereReferencia && ref == "" {
			return nil, 0, plataforma.Invalido(fmt.Sprintf("El pago con %s requiere el número de operación", m.Nombre))
		}
		a := PagoAplicado{Metodo: m.Codigo, Moneda: p.Moneda, Monto: p.Monto, Referencia: ref}
		if p.Moneda != moneda {
			if c.TipoCambio <= 0 {
				return nil, 0, plataforma.Invalido("No hay tipo de cambio registrado para recibir pagos en otra moneda")
			}
			tc := c.TipoCambio
			a.TipoCambio = &tc
		}
		a.Equivalente = plataforma.Convertir(p.Monto, p.Moneda, moneda, c.TipoCambio)
		a.Aplicado = a.Equivalente
		suma += a.Equivalente
		if m.PermiteVuelto {
			efectivo += a.Equivalente
		}
		aplicados = append(aplicados, a)
	}

	if suma < total {
		return nil, 0, plataforma.Invalido(fmt.Sprintf("Falta cobrar %s %s", moneda, (total - suma).String()))
	}
	if suma-efectivo > total {
		return nil, 0, plataforma.Invalido("Los pagos que no son en efectivo no pueden superar el total (solo el efectivo da vuelto)")
	}

	// The change comes out of the cash payments, starting with the last one.
	vuelto := suma - total
	pendiente := vuelto
	for i := len(aplicados) - 1; i >= 0 && pendiente > 0; i-- {
		if !c.Metodos[aplicados[i].Metodo].PermiteVuelto {
			continue
		}
		quita := min(pendiente, aplicados[i].Equivalente)
		aplicados[i].Aplicado -= quita
		pendiente -= quita
	}
	return aplicados, vuelto, nil
}

// DesglosarIGV splits a total that already includes IGV into the taxable
// base and the tax, rounding the base to the nearest cent.
func DesglosarIGV(total plataforma.Dinero) (base, igv plataforma.Dinero) {
	base = (total*100 + (100+TasaIGV)/2) / (100 + TasaIGV)
	return base, total - base
}
