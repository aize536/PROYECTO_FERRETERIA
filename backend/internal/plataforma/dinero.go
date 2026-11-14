package plataforma

import (
	"errors"
	"fmt"
	"math"
	"math/big"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5/pgtype"
)

// Currency codes (ISO 4217).
const (
	PEN = "PEN"
	USD = "USD"
)

// MonedaValida reports whether the code is a supported currency.
func MonedaValida(m string) bool { return m == PEN || m == USD }

// Dinero is an amount in cents (céntimos of PEN or cents of USD). Using
// integers avoids float rounding errors; JSON shows it as 12.50.
type Dinero int64

// MarshalJSON writes the amount as a JSON number with two decimals.
func (d Dinero) MarshalJSON() ([]byte, error) { return []byte(d.String()), nil }

// UnmarshalJSON accepts a JSON number or string such as 12.5 or "12.50".
func (d *Dinero) UnmarshalJSON(b []byte) error {
	v, err := decimalJSON(b, 100)
	if err != nil {
		return errors.New("monto inválido")
	}
	*d = Dinero(v)
	return nil
}

// String formats the amount as "123.45".
func (d Dinero) String() string { return formatear(int64(d), 2) }

// TipoCambio is an exchange rate (soles per dollar) in ten-thousandths:
// 3.3750 is stored as 33750.
type TipoCambio int64

// MarshalJSON writes the rate with four decimals.
func (t TipoCambio) MarshalJSON() ([]byte, error) { return []byte(t.String()), nil }

// UnmarshalJSON accepts 3.375 or "3.3750".
func (t *TipoCambio) UnmarshalJSON(b []byte) error {
	v, err := decimalJSON(b, 10_000)
	if err != nil {
		return errors.New("tipo de cambio inválido")
	}
	*t = TipoCambio(v)
	return nil
}

// String formats the rate as "3.3750".
func (t TipoCambio) String() string { return formatear(int64(t), 4) }

// Convertir changes an amount from one currency to another using the rate
// (soles per dollar), rounding half up to the cent. tc must be > 0 when
// the currencies differ.
func Convertir(monto Dinero, de, a string, tc TipoCambio) Dinero {
	if de == a || monto == 0 {
		return monto
	}
	m, r := int64(monto), int64(tc)
	if de == USD { // USD -> PEN
		return Dinero((m*r + 5_000) / 10_000)
	}
	return Dinero((m*10_000 + r/2) / r) // PEN -> USD
}

func decimalJSON(b []byte, escala float64) (int64, error) {
	txt := strings.Trim(string(b), `"`)
	if txt == "" || txt == "null" {
		return 0, nil
	}
	f, err := strconv.ParseFloat(txt, 64)
	if err != nil || math.IsNaN(f) || math.IsInf(f, 0) || math.Abs(f) > 1e12 {
		return 0, errors.New("número inválido")
	}
	return int64(math.Round(f * escala)), nil
}

func formatear(v int64, decimales int) string {
	signo := ""
	if v < 0 {
		signo, v = "-", -v
	}
	div := int64(math.Pow10(decimales))
	return fmt.Sprintf("%s%d.%0*d", signo, v/div, decimales, v%div)
}

// --- PostgreSQL numeric <-> Dinero / TipoCambio -------------------------
// They implement pgtype.NumericScanner and pgtype.NumericValuer, so they
// are read from and sent to "numeric" columns and parameters directly.

// ScanNumeric reads a numeric(12,2) value.
func (d *Dinero) ScanNumeric(v pgtype.Numeric) error {
	n, err := aEscala(v, 2)
	*d = Dinero(n)
	return err
}

// NumericValue sends the amount as numeric with two decimals.
func (d Dinero) NumericValue() (pgtype.Numeric, error) {
	return pgtype.Numeric{Int: big.NewInt(int64(d)), Exp: -2, Valid: true}, nil
}

// ScanNumeric reads a numeric(8,4) rate.
func (t *TipoCambio) ScanNumeric(v pgtype.Numeric) error {
	n, err := aEscala(v, 4)
	*t = TipoCambio(n)
	return err
}

// NumericValue sends the rate as numeric with four decimals.
func (t TipoCambio) NumericValue() (pgtype.Numeric, error) {
	return pgtype.Numeric{Int: big.NewInt(int64(t)), Exp: -4, Valid: true}, nil
}

// aEscala converts a numeric to an integer with the given decimals,
// rounding half away from zero.
func aEscala(v pgtype.Numeric, decimales int32) (int64, error) {
	if !v.Valid {
		return 0, errors.New("valor numérico NULL")
	}
	if v.NaN || v.InfinityModifier != pgtype.Finite {
		return 0, errors.New("valor numérico no finito")
	}
	n := new(big.Int).Set(v.Int)
	if exp := v.Exp + decimales; exp >= 0 {
		n.Mul(n, new(big.Int).Exp(big.NewInt(10), big.NewInt(int64(exp)), nil))
	} else {
		div := new(big.Int).Exp(big.NewInt(10), big.NewInt(int64(-exp)), nil)
		resto := new(big.Int)
		n.QuoRem(n, div, resto)
		if resto.Abs(resto).Lsh(resto, 1).Cmp(div) >= 0 {
			n.Add(n, big.NewInt(int64(v.Int.Sign())))
		}
	}
	if !n.IsInt64() {
		return 0, errors.New("valor numérico fuera de rango")
	}
	return n.Int64(), nil
}
