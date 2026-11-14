package plataforma

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
)

// ErrorNegocio is an expected error caused by the request (validation,
// business rule, not found). Its message is safe to show to the user.
type ErrorNegocio struct {
	Estado  int
	Mensaje string
}

func (e *ErrorNegocio) Error() string { return e.Mensaje }

// Invalido builds a 400 business error.
func Invalido(msg string) error { return &ErrorNegocio{Estado: http.StatusBadRequest, Mensaje: msg} }

// NoEncontrado builds a 404 business error.
func NoEncontrado(msg string) error { return &ErrorNegocio{Estado: http.StatusNotFound, Mensaje: msg} }

// Conflicto builds a 409 business error.
func Conflicto(msg string) error { return &ErrorNegocio{Estado: http.StatusConflict, Mensaje: msg} }

// ResponderJSON writes v as JSON with the given status.
func ResponderJSON(w http.ResponseWriter, estado int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(estado)
	if v != nil {
		_ = json.NewEncoder(w).Encode(v)
	}
}

// ResponderError maps an error to an HTTP response. Unexpected errors are
// logged and hidden behind a generic message.
func ResponderError(w http.ResponseWriter, r *http.Request, err error) {
	err = errorDeBase(err)
	var en *ErrorNegocio
	if errors.As(err, &en) {
		ResponderJSON(w, en.Estado, map[string]string{"error": en.Mensaje})
		return
	}
	slog.Error("error interno", "metodo", r.Method, "ruta", r.URL.Path, "error", err)
	ResponderJSON(w, http.StatusInternalServerError, map[string]string{"error": "Error interno del servidor"})
}

// LeerJSON decodes the request body into dst, rejecting unknown fields.
func LeerJSON(r *http.Request, dst any) error {
	dec := json.NewDecoder(http.MaxBytesReader(nil, r.Body, 1<<20))
	dec.DisallowUnknownFields()
	if err := dec.Decode(dst); err != nil {
		return Invalido("El cuerpo de la solicitud no es un JSON válido")
	}
	return nil
}

// ParamID reads a positive integer URL parameter.
func ParamID(r *http.Request, nombre string) (int64, error) {
	id, err := strconv.ParseInt(chi.URLParam(r, nombre), 10, 64)
	if err != nil || id <= 0 {
		return 0, Invalido("Identificador inválido")
	}
	return id, nil
}
