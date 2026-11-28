package plataforma

import (
	"context"
	"errors"
	"os"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Constantes de configuración del pool de conexiones (Patrón Singleton).
const (
	DefaultMaxConns int32 = 25
	DefaultMinConns int32 = 5

	DefaultTasaIGV             = 18
	DefaultLimiteBoletaAnonima = Dinero(700_00)
	DefaultPlazoAnulacionDias  = 7
)

// ---------------------------------------------------------------------
// Patrón Singleton (Creacional): DatabasePool
// ---------------------------------------------------------------------

// DatabasePool encapsula la única instancia compartida del pool de conexiones
// a PostgreSQL para todo el backend, evitando fugas de memoria y saturación
// de sockets ante peticiones concurrentes de múltiples cajas POS.
type DatabasePool struct {
	DB       *pgxpool.Pool
	dsn      string
	maxConns int32
	minConns int32
	creadoEn time.Time
}

var (
	dbInstance  *DatabasePool
	dbOnce      sync.Once
	dbInitErr   error
	dbResetMu   sync.Mutex
	poolCreator = crearPoolPGX
)

func crearPoolPGX(ctx context.Context, connStr string, maxConns, minConns int32) (*pgxpool.Pool, error) {
	poolCfg, err := pgxpool.ParseConfig(connStr)
	if err != nil {
		return nil, err
	}
	poolCfg.MaxConns = maxConns
	poolCfg.MinConns = minConns
	return pgxpool.NewWithConfig(ctx, poolCfg)
}

// GetInstance proporciona el punto de acceso global y thread-safe (sync.Once)
// a la única instancia de DatabasePool.
func GetInstance(ctx context.Context, connStr string) (*DatabasePool, error) {
	dbOnce.Do(func() {
		if connStr == "" {
			dbInitErr = errors.New("la cadena de conexión a PostgreSQL no puede estar vacía")
			return
		}
		pool, err := poolCreator(ctx, connStr, DefaultMaxConns, DefaultMinConns)
		if err != nil {
			dbInitErr = err
			return
		}
		dbInstance = &DatabasePool{
			DB:       pool,
			dsn:      connStr,
			maxConns: DefaultMaxConns,
			minConns: DefaultMinConns,
			creadoEn: time.Now(),
		}
	})
	if dbInitErr != nil {
		return nil, dbInitErr
	}
	return dbInstance, nil
}

// Pool devuelve el *pgxpool.Pool subyacente.
func (p *DatabasePool) Pool() *pgxpool.Pool { return p.DB }

// MaxConns devuelve el límite máximo de conexiones configuradas en el pool.
func (p *DatabasePool) MaxConns() int32 { return p.maxConns }

// MinConns devuelve el mínimo de conexiones inactivas del pool.
func (p *DatabasePool) MinConns() int32 { return p.minConns }

// CreadoEn devuelve el instante en que se inicializó la instancia única.
func (p *DatabasePool) CreadoEn() time.Time { return p.creadoEn }

// Ping verifica conectividad con PostgreSQL.
func (p *DatabasePool) Ping(ctx context.Context) error {
	if p.DB == nil {
		return errors.New("pool de base de datos no inicializado")
	}
	return p.DB.Ping(ctx)
}

// Close libera las conexiones del pool al apagar el servidor.
func (p *DatabasePool) Close() {
	if p != nil && p.DB != nil {
		p.DB.Close()
	}
}

// Query satisface la interfaz Consultor delegando al pool único.
func (p *DatabasePool) Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error) {
	return p.DB.Query(ctx, sql, args...)
}

// QueryRow satisface la interfaz Consultor delegando al pool único.
func (p *DatabasePool) QueryRow(ctx context.Context, sql string, args ...any) pgx.Row {
	return p.DB.QueryRow(ctx, sql, args...)
}

// Exec satisface la interfaz Consultor delegando al pool único.
func (p *DatabasePool) Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error) {
	return p.DB.Exec(ctx, sql, args...)
}

// resetDatabasePoolParaPrueba reinicia el singleton exclusivamente en pruebas unitarias.
func resetDatabasePoolParaPrueba() {
	dbResetMu.Lock()
	defer dbResetMu.Unlock()
	dbInstance = nil
	dbInitErr = nil
	dbOnce = sync.Once{}
	poolCreator = crearPoolPGX
}

// ---------------------------------------------------------------------
// Patrón Singleton (Creacional): ConfiguracionGlobal
// ---------------------------------------------------------------------

// ConfiguracionGlobal centraliza la configuración de entorno y los parámetros
// financieros/operativos del sistema POS en una única instancia inmutable.
type ConfiguracionGlobal struct {
	Config
	MonedaPorDefecto    string
	TasaIGV             int
	LimiteBoletaAnonima Dinero
	PlazoAnulacionDias  int
	SunatAPIURL         string
	ReniecAPIURL        string
}

var (
	cfgInstance *ConfiguracionGlobal
	cfgOnce     sync.Once
	cfgInitErr  error
	cfgResetMu  sync.Mutex
)

// ObtenerConfiguracion devuelve la instancia única de ConfiguracionGlobal
// inicializada de forma segura bajo concurrencia con sync.Once.
func ObtenerConfiguracion() (*ConfiguracionGlobal, error) {
	cfgOnce.Do(func() {
		base, err := CargarConfig()
		if err != nil {
			cfgInitErr = err
			return
		}
		cfgInstance = &ConfiguracionGlobal{
			Config:              base,
			MonedaPorDefecto:    PEN,
			TasaIGV:             DefaultTasaIGV,
			LimiteBoletaAnonima: DefaultLimiteBoletaAnonima,
			PlazoAnulacionDias:  DefaultPlazoAnulacionDias,
			SunatAPIURL:         os.Getenv("SUNAT_API_URL"),
			ReniecAPIURL:        os.Getenv("RENIEC_API_URL"),
		}
	})
	if cfgInitErr != nil {
		return nil, cfgInitErr
	}
	return cfgInstance, nil
}

// resetConfiguracionParaPrueba reinicia el singleton de configuración en pruebas.
func resetConfiguracionParaPrueba() {
	cfgResetMu.Lock()
	defer cfgResetMu.Unlock()
	cfgInstance = nil
	cfgInitErr = nil
	cfgOnce = sync.Once{}
}
