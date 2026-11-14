package plataforma

import (
	"context"
	"errors"
	"regexp"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// Every read and write goes through PostgreSQL functions (fn_*) defined in
// database/init/02..09. The backend only names the function and passes
// the arguments; these helpers build the parameterized call.

// Consultor is satisfied by *pgxpool.Pool and by pgx.Tx.
type Consultor interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
}

var reFuncion = regexp.MustCompile(`^fn_[a-z0-9_]+$`)

// llamada builds "<prefijo> fn($1, $2, ...)". Function names are constants
// in the code, never user input; the check guards against mistakes.
func llamada(prefijo, fn string, n int) string {
	if !reFuncion.MatchString(fn) {
		panic("nombre de función inválido: " + fn)
	}
	marcas := make([]string, n)
	for i := range marcas {
		marcas[i] = "$" + strconv.Itoa(i+1)
	}
	return prefijo + fn + "(" + strings.Join(marcas, ", ") + ")"
}

// Lista calls a set-returning function and maps each row, by column
// position, to a T (its fields must follow the RETURNS TABLE order).
func Lista[T any](ctx context.Context, db Consultor, fn string, args ...any) ([]T, error) {
	filas, err := db.Query(ctx, llamada("SELECT * FROM ", fn, len(args)), args...)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(filas, pgx.RowToStructByPos[T])
}

// Opcional calls a function that returns zero or one row.
func Opcional[T any](ctx context.Context, db Consultor, fn string, args ...any) (*T, error) {
	lista, err := Lista[T](ctx, db, fn, args...)
	if err != nil || len(lista) == 0 {
		return nil, err
	}
	return &lista[0], nil
}

// Uno calls a function that must return exactly one row; if there is none
// it returns a 404 business error with the given message.
func Uno[T any](ctx context.Context, db Consultor, noEncontrado, fn string, args ...any) (T, error) {
	var cero T
	v, err := Opcional[T](ctx, db, fn, args...)
	if err != nil {
		return cero, err
	}
	if v == nil {
		return cero, NoEncontrado(noEncontrado)
	}
	return *v, nil
}

// Valor calls a function that returns a single value (e.g. the new id).
func Valor[T any](ctx context.Context, db Consultor, fn string, args ...any) (T, error) {
	var v T
	err := db.QueryRow(ctx, llamada("SELECT ", fn, len(args)), args...).Scan(&v)
	return v, err
}

// Ejecutar calls a function that returns nothing.
func Ejecutar(ctx context.Context, db Consultor, fn string, args ...any) error {
	_, err := db.Exec(ctx, llamada("SELECT ", fn, len(args)), args...)
	return err
}

// estadosNegocio maps the SQLSTATE codes raised by fn_error to HTTP.
var estadosNegocio = map[string]int{"FE400": 400, "FE404": 404, "FE409": 409}

// errorDeBase converts a business error raised by a database function
// (RAISE ... ERRCODE 'FE4xx') into an ErrorNegocio. Other errors pass through.
func errorDeBase(err error) error {
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		if estado, ok := estadosNegocio[pgErr.Code]; ok {
			return &ErrorNegocio{Estado: estado, Mensaje: pgErr.Message}
		}
	}
	return err
}
