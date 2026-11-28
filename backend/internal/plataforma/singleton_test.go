package plataforma

import (
	"context"
	"sync"
	"sync/atomic"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestDatabasePoolSingletonUnicaInstanciaConcurrente(t *testing.T) {
	resetDatabasePoolParaPrueba()
	t.Cleanup(resetDatabasePoolParaPrueba)

	var invocaciones atomic.Int32
	poolCreator = func(_ context.Context, _ string, maxConns, minConns int32) (*pgxpool.Pool, error) {
		invocaciones.Add(1)
		if maxConns != DefaultMaxConns || minConns != DefaultMinConns {
			t.Errorf("límites del pool inesperados: max=%d min=%d", maxConns, minConns)
		}
		return nil, nil
	}

	const goroutines = 50
	instancias := make([]*DatabasePool, goroutines)
	errs := make([]error, goroutines)

	var wg sync.WaitGroup
	wg.Add(goroutines)
	for i := range goroutines {
		go func(idx int) {
			defer wg.Done()
			instancias[idx], errs[idx] = GetInstance(context.Background(), "postgres://ferreteria:dev@127.0.0.1:5432/ferreteria")
		}(i)
	}
	wg.Wait()

	if got := invocaciones.Load(); got != 1 {
		t.Fatalf("sync.Once debió inicializar el pool exactamente 1 vez, se ejecutó %d veces", got)
	}
	primera := instancias[0]
	if primera == nil {
		t.Fatal("se esperaba una instancia válida de DatabasePool")
	}
	if primera.MaxConns() != 25 || primera.MinConns() != 5 {
		t.Fatalf("configuración del pool inesperada: max=%d min=%d", primera.MaxConns(), primera.MinConns())
	}
	for i := range goroutines {
		if errs[i] != nil {
			t.Fatalf("goroutine %d devolvió error inesperado: %v", i, errs[i])
		}
		if instancias[i] != primera {
			t.Fatalf("goroutine %d recibió una instancia distinta (%p != %p)", i, instancias[i], primera)
		}
	}
}

func TestDatabasePoolRechazaCadenaVacia(t *testing.T) {
	resetDatabasePoolParaPrueba()
	t.Cleanup(resetDatabasePoolParaPrueba)

	inst, err := GetInstance(context.Background(), "")
	if err == nil || inst != nil {
		t.Fatalf("se esperaba error al inicializar con DSN vacío; inst=%v err=%v", inst, err)
	}
}

func TestConfiguracionGlobalSingletonConcurrente(t *testing.T) {
	resetConfiguracionParaPrueba()
	t.Cleanup(resetConfiguracionParaPrueba)

	t.Setenv("HTTP_ADDR", "127.0.0.1:8080")
	t.Setenv("DATABASE_URL", "postgres://ferreteria:ferreteria_dev@127.0.0.1:5432/ferreteria?sslmode=disable")
	t.Setenv("JWT_SECRET", "secreto-de-prueba-muy-largo-con-mas-de-32-caracteres-123456")

	const goroutines = 20
	resultados := make([]*ConfiguracionGlobal, goroutines)
	var wg sync.WaitGroup
	wg.Add(goroutines)
	for i := range goroutines {
		go func(idx int) {
			defer wg.Done()
			cfg, err := ObtenerConfiguracion()
			if err != nil {
				t.Errorf("error inesperado al cargar configuración: %v", err)
				return
			}
			resultados[idx] = cfg
		}(i)
	}
	wg.Wait()

	primera := resultados[0]
	if primera == nil {
		t.Fatal("ConfiguracionGlobal no debería ser nil")
	}
	if primera.MonedaPorDefecto != PEN || primera.TasaIGV != 18 ||
		primera.LimiteBoletaAnonima != 700_00 || primera.PlazoAnulacionDias != 7 {
		t.Fatalf("parámetros globales inesperados: %+v", primera)
	}
	for i := 1; i < goroutines; i++ {
		if resultados[i] != primera {
			t.Fatalf("se esperaba la misma instancia singleton (%p != %p)", resultados[i], primera)
		}
	}
}
