package ventas

import (
	"context"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"ferreteria/backend/internal/plataforma"
)

// ---------------------------------------------------------------------
// Patrón Command (Comportamiento): Registro, Anulación y Auditoría POS
// ---------------------------------------------------------------------

// RegistroAuditoria representa una entrada inmutable de bitácora generada por
// TransaccionInvoker cada vez que se ejecuta o revierte un comando.
type RegistroAuditoria struct {
	ID        int64     `json:"id"`
	Operacion string    `json:"operacion"`
	VentaID   int64     `json:"ventaId"`
	UsuarioID int64     `json:"usuarioId"`
	Motivo    string    `json:"motivo,omitempty"`
	Estado    string    `json:"estado"`
	Detalle   string    `json:"detalle,omitempty"`
	Fecha     time.Time `json:"fecha"`
}

// Command (OperacionVentaCommand) encapsula una operación transaccional del POS
// junto con su lógica de ejecución y reversión (Undo).
type Command interface {
	Nombre() string
	Execute(ctx context.Context) error
	Undo(ctx context.Context) error
	DatosAuditoria() RegistroAuditoria
}

// KardexReversionService abstrae las operaciones de compensación de inventario
// y consulta de comprobantes usadas por los comandos concretos.
type KardexReversionService interface {
	ReincorporarStockPorAnulacion(ctx context.Context, ventaID, usuarioID int64, motivo string) error
	RevertirAnulacion(ctx context.Context, ventaID, usuarioID int64) error
	ObtenerComprobante(ctx context.Context, ventaID int64) (Comprobante, error)
}

// ---------------------------------------------------------------------
// Comando Concreto 1: RegistrarVentaCommand
// ---------------------------------------------------------------------

// RegistrarVentaCommand encapsula el registro completo de una venta a través
// de VentaFacade y soporta reversión mediante anulación compensatoria.
type RegistrarVentaCommand struct {
	Solicitud Solicitud
	UsuarioID int64
	facade    *VentaFacade
	resultado *Comprobante
	ejecutado bool
}

// NuevoRegistrarVentaCommand crea el comando para emitir una venta en el POS.
func NuevoRegistrarVentaCommand(sol Solicitud, usuarioID int64, facade *VentaFacade) *RegistrarVentaCommand {
	return &RegistrarVentaCommand{
		Solicitud: sol,
		UsuarioID: usuarioID,
		facade:    facade,
	}
}

func (c *RegistrarVentaCommand) Nombre() string { return "REGISTRAR_VENTA" }

// Execute ejecuta la venta completa delegando a la fachada transaccional.
func (c *RegistrarVentaCommand) Execute(ctx context.Context) error {
	comp, err := c.facade.RealizarVentaPOS(ctx, c.Solicitud, c.UsuarioID)
	if err != nil {
		return err
	}
	c.resultado = comp
	c.ejecutado = true
	return nil
}

// Undo compensa el registro anulando la venta recién creada y devolviendo stock.
func (c *RegistrarVentaCommand) Undo(ctx context.Context) error {
	if !c.ejecutado || c.resultado == nil {
		return plataforma.Invalido("La venta no ha sido ejecutada y no puede revertirse")
	}
	if err := c.facade.KardexReversion().ReincorporarStockPorAnulacion(
		ctx, c.resultado.ID, c.UsuarioID, "Reversión automática de comando de venta",
	); err != nil {
		return err
	}
	c.ejecutado = false
	return nil
}

// Resultado retorna el comprobante emitido tras Execute.
func (c *RegistrarVentaCommand) Resultado() *Comprobante { return c.resultado }

func (c *RegistrarVentaCommand) DatosAuditoria() RegistroAuditoria {
	var ventaID int64
	if c.resultado != nil {
		ventaID = c.resultado.ID
	}
	return RegistroAuditoria{
		Operacion: c.Nombre(),
		VentaID:   ventaID,
		UsuarioID: c.UsuarioID,
	}
}

// ---------------------------------------------------------------------
// Comando Concreto 2: AnulacionVentaCommand
// ---------------------------------------------------------------------

// AnulacionVentaCommand encapsula la anulación de un comprobante, el reingreso
// atómico del stock al Kardex y la capacidad de reversión en caso de fallo.
type AnulacionVentaCommand struct {
	VentaID       int64
	Motivo        string
	UsuarioID     int64
	kardexService KardexReversionService
	resultado     *Comprobante
	ejecutado     bool
}

// NuevoAnulacionVentaCommand instancia un comando de anulación auditada.
func NuevoAnulacionVentaCommand(ventaID, usuarioID int64, motivo string, kardexSvc KardexReversionService) *AnulacionVentaCommand {
	return &AnulacionVentaCommand{
		VentaID:       ventaID,
		UsuarioID:     usuarioID,
		Motivo:        strings.TrimSpace(motivo),
		kardexService: kardexSvc,
	}
}

func (c *AnulacionVentaCommand) Nombre() string { return "ANULAR_VENTA" }

// Execute valida el motivo, anula el comprobante y reincorpora el stock al Kardex.
func (c *AnulacionVentaCommand) Execute(ctx context.Context) error {
	c.Motivo = strings.TrimSpace(c.Motivo)
	largo := utf8.RuneCountInString(c.Motivo)
	if largo < 5 {
		return plataforma.Invalido("Indique el motivo de la anulación (mínimo 5 caracteres)")
	}
	if largo > 200 {
		return plataforma.Invalido("El motivo es demasiado largo (máximo 200 caracteres)")
	}
	if err := c.kardexService.ReincorporarStockPorAnulacion(ctx, c.VentaID, c.UsuarioID, c.Motivo); err != nil {
		return err
	}
	comp, err := c.kardexService.ObtenerComprobante(ctx, c.VentaID)
	if err != nil {
		return err
	}
	c.resultado = &comp
	c.ejecutado = true
	return nil
}

// Undo revierte la anulación volviendo a deducir el stock si el receptor lo soporta.
func (c *AnulacionVentaCommand) Undo(ctx context.Context) error {
	if !c.ejecutado {
		return plataforma.Invalido("La anulación no ha sido ejecutada y no puede deshacerse")
	}
	if err := c.kardexService.RevertirAnulacion(ctx, c.VentaID, c.UsuarioID); err != nil {
		return err
	}
	c.ejecutado = false
	return nil
}

// Resultado retorna el comprobante ya marcado como Anulada.
func (c *AnulacionVentaCommand) Resultado() *Comprobante { return c.resultado }

func (c *AnulacionVentaCommand) DatosAuditoria() RegistroAuditoria {
	return RegistroAuditoria{
		Operacion: c.Nombre(),
		VentaID:   c.VentaID,
		UsuarioID: c.UsuarioID,
		Motivo:    c.Motivo,
	}
}

// ---------------------------------------------------------------------
// Invocador Transaccional y Bitácora: TransaccionInvoker
// ---------------------------------------------------------------------

// TransaccionInvoker despacha comandos de venta/anulación, conserva la pila
// histórica para reversiones (Undo) y mantiene una bitácora de auditoría
// protegida contra concurrencia.
type TransaccionInvoker struct {
	mu        sync.Mutex
	historial []Command
	bitacora  []RegistroAuditoria
	secuencia int64
}

// NuevoTransaccionInvoker inicializa el invocador de comandos.
func NuevoTransaccionInvoker() *TransaccionInvoker {
	return &TransaccionInvoker{}
}

// EjecutarOperacion ejecuta el comando, registra el resultado en la bitácora
// de auditoría y apila la operación exitosa para posible reversión.
func (inv *TransaccionInvoker) EjecutarOperacion(ctx context.Context, cmd Command) error {
	err := cmd.Execute(ctx)

	inv.mu.Lock()
	defer inv.mu.Unlock()
	inv.secuencia++
	reg := cmd.DatosAuditoria()
	reg.ID = inv.secuencia
	reg.Fecha = time.Now()

	if err != nil {
		reg.Estado = "ERROR"
		reg.Detalle = err.Error()
		inv.bitacora = append(inv.bitacora, reg)
		return err
	}

	reg.Estado = "EJECUTADO"
	inv.bitacora = append(inv.bitacora, reg)
	inv.historial = append(inv.historial, cmd)
	return nil
}

// DeshacerUltimaOperacion revierte el último comando exitoso de la pila
// histórica y deja constancia en la bitácora de auditoría.
func (inv *TransaccionInvoker) DeshacerUltimaOperacion(ctx context.Context) error {
	inv.mu.Lock()
	if len(inv.historial) == 0 {
		inv.mu.Unlock()
		return plataforma.Invalido("No hay operaciones registradas para deshacer")
	}
	ultimo := inv.historial[len(inv.historial)-1]
	inv.historial = inv.historial[:len(inv.historial)-1]
	inv.mu.Unlock()

	err := ultimo.Undo(ctx)

	inv.mu.Lock()
	defer inv.mu.Unlock()
	inv.secuencia++
	reg := ultimo.DatosAuditoria()
	reg.ID = inv.secuencia
	reg.Fecha = time.Now()

	if err != nil {
		// Restaurar en pila si no pudo deshacerse.
		inv.historial = append(inv.historial, ultimo)
		reg.Estado = "ERROR_REVERSION"
		reg.Detalle = err.Error()
		inv.bitacora = append(inv.bitacora, reg)
		return err
	}

	reg.Estado = "REVERTIDO"
	inv.bitacora = append(inv.bitacora, reg)
	return nil
}

// HistorialAuditoria devuelve una copia inmutable de los registros de auditoría.
func (inv *TransaccionInvoker) HistorialAuditoria() []RegistroAuditoria {
	inv.mu.Lock()
	defer inv.mu.Unlock()
	copia := make([]RegistroAuditoria, len(inv.bitacora))
	copy(copia, inv.bitacora)
	return copia
}

// CantidadEnHistorial indica cuántos comandos ejecutados permanecen en la pila.
func (inv *TransaccionInvoker) CantidadEnHistorial() int {
	inv.mu.Lock()
	defer inv.mu.Unlock()
	return len(inv.historial)
}
