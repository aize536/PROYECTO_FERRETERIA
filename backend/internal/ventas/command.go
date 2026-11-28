package ventas

import (
	"context"
	"log/slog"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5/pgxpool"

	"ferreteria/backend/internal/plataforma"
)

// ---------------------------------------------------------------------
// Patrón Command (Comportamiento): Registro, Anulación y Auditoría POS
// ---------------------------------------------------------------------

// RegistroAuditoria representa una entrada inmutable de bitácora generada por
// TransaccionInvoker cada vez que se ejecuta o revierte un comando. El orden
// de los campos sigue al de fn_auditoria_ventas_listar.
type RegistroAuditoria struct {
	ID          int64     `json:"id"`
	Operacion   string    `json:"operacion"`
	VentaID     int64     `json:"ventaId"`
	UsuarioID   int64     `json:"usuarioId"`
	Motivo      string    `json:"motivo,omitempty"`
	Estado      string    `json:"estado"`
	Detalle     string    `json:"detalle,omitempty"`
	Fecha       time.Time `json:"fecha"`
	Comprobante string    `json:"comprobante,omitempty"`
	Usuario     string    `json:"usuario,omitempty"`
}

// ---------------------------------------------------------------------
// Bitácora de auditoría: dónde guarda el invocador sus registros
// ---------------------------------------------------------------------

// BitacoraAuditoria guarda y lista los registros de auditoría. El invocador
// depende de esta abstracción (DIP): en producción se usa PostgreSQL y en
// las pruebas unitarias una bitácora en memoria.
type BitacoraAuditoria interface {
	Registrar(ctx context.Context, reg RegistroAuditoria) (RegistroAuditoria, error)
	Listar(ctx context.Context) ([]RegistroAuditoria, error)
}

// bitacoraMemoria conserva los registros en memoria (pruebas unitarias).
type bitacoraMemoria struct {
	mu        sync.Mutex
	registros []RegistroAuditoria
}

func (b *bitacoraMemoria) Registrar(_ context.Context, reg RegistroAuditoria) (RegistroAuditoria, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	reg.ID = int64(len(b.registros) + 1)
	reg.Fecha = time.Now()
	b.registros = append(b.registros, reg)
	return reg, nil
}

func (b *bitacoraMemoria) Listar(context.Context) ([]RegistroAuditoria, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	copia := make([]RegistroAuditoria, len(b.registros))
	copy(copia, b.registros)
	return copia, nil
}

// LimiteBitacora es la cantidad de registros recientes que devuelve Listar.
const LimiteBitacora = 200

// BitacoraPGX guarda la bitácora en la tabla auditoria_ventas, que es de solo
// inserción: un trigger impide modificar o borrar registros.
type BitacoraPGX struct{ db *pgxpool.Pool }

// NuevaBitacoraPGX crea la bitácora respaldada por PostgreSQL.
func NuevaBitacoraPGX(db *pgxpool.Pool) *BitacoraPGX { return &BitacoraPGX{db: db} }

// Registrar inserta el registro con fn_auditoria_venta_registrar.
func (b *BitacoraPGX) Registrar(ctx context.Context, reg RegistroAuditoria) (RegistroAuditoria, error) {
	type guardado struct {
		ID    int64
		Fecha time.Time
	}
	g, err := plataforma.Uno[guardado](ctx, b.db, "No se pudo registrar la auditoría", "fn_auditoria_venta_registrar",
		reg.Operacion, reg.VentaID, reg.UsuarioID, reg.Estado, reg.Motivo, reg.Detalle)
	if err != nil {
		return reg, err
	}
	reg.ID, reg.Fecha = g.ID, g.Fecha
	return reg, nil
}

// Listar devuelve los registros más recientes con fn_auditoria_ventas_listar.
func (b *BitacoraPGX) Listar(ctx context.Context) ([]RegistroAuditoria, error) {
	return plataforma.Lista[RegistroAuditoria](ctx, b.db, "fn_auditoria_ventas_listar", LimiteBitacora)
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
// histórica para reversiones (Undo) y deja constancia de cada operación en
// la bitácora de auditoría.
type TransaccionInvoker struct {
	mu        sync.Mutex
	historial []Command
	bitacora  BitacoraAuditoria
}

// NuevoTransaccionInvoker inicializa el invocador con una bitácora en memoria.
func NuevoTransaccionInvoker() *TransaccionInvoker {
	return NuevoTransaccionInvokerConBitacora(&bitacoraMemoria{})
}

// NuevoTransaccionInvokerConBitacora inicializa el invocador con la bitácora
// indicada (en producción, BitacoraPGX sobre PostgreSQL).
func NuevoTransaccionInvokerConBitacora(b BitacoraAuditoria) *TransaccionInvoker {
	return &TransaccionInvoker{bitacora: b}
}

// auditar guarda el registro en la bitácora. Si la bitácora falla, la
// operación ya ocurrió y no se deshace: el fallo queda en el log del servidor.
func (inv *TransaccionInvoker) auditar(ctx context.Context, reg RegistroAuditoria) {
	if _, err := inv.bitacora.Registrar(ctx, reg); err != nil {
		slog.Error("no se pudo guardar la auditoría", "operacion", reg.Operacion, "venta", reg.VentaID, "error", err)
	}
}

// EjecutarOperacion ejecuta el comando, registra el resultado en la bitácora
// de auditoría y apila la operación exitosa para posible reversión.
func (inv *TransaccionInvoker) EjecutarOperacion(ctx context.Context, cmd Command) error {
	err := cmd.Execute(ctx)

	reg := cmd.DatosAuditoria()
	if err != nil {
		reg.Estado = "ERROR"
		reg.Detalle = err.Error()
		inv.auditar(ctx, reg)
		return err
	}

	reg.Estado = "EJECUTADO"
	inv.auditar(ctx, reg)
	inv.mu.Lock()
	inv.historial = append(inv.historial, cmd)
	inv.mu.Unlock()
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

	reg := ultimo.DatosAuditoria()
	if err != nil {
		// Restaurar en pila si no pudo deshacerse.
		inv.mu.Lock()
		inv.historial = append(inv.historial, ultimo)
		inv.mu.Unlock()
		reg.Estado = "ERROR_REVERSION"
		reg.Detalle = err.Error()
		inv.auditar(ctx, reg)
		return err
	}

	reg.Estado = "REVERTIDO"
	inv.auditar(ctx, reg)
	return nil
}

// HistorialAuditoria devuelve los registros de la bitácora de auditoría.
func (inv *TransaccionInvoker) HistorialAuditoria(ctx context.Context) ([]RegistroAuditoria, error) {
	return inv.bitacora.Listar(ctx)
}

// CantidadEnHistorial indica cuántos comandos ejecutados permanecen en la pila.
func (inv *TransaccionInvoker) CantidadEnHistorial() int {
	inv.mu.Lock()
	defer inv.mu.Unlock()
	return len(inv.historial)
}
