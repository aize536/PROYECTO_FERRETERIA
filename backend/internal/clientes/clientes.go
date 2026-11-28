// Package clientes manages the customer directory (DNI and RUC).
package clientes

import (
	"net/http"
	"net/mail"
	"os"
	"regexp"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"ferreteria/backend/internal/plataforma"
)

// Handler exposes the customer endpoints and external registry lookup (Adapter).
type Handler struct {
	db     *pgxpool.Pool
	sunat  ValidadorClienteService
	reniec ValidadorClienteService
}

// NuevoHandler builds the customer handler wired with the SUNAT and RENIEC adapters.
func NuevoHandler(db *pgxpool.Pool) *Handler {
	return NuevoHandlerConValidadores(
		db,
		NuevoSunatPadronAdapter(NuevoExternalSunatAPIClient(os.Getenv("SUNAT_API_URL"))),
		NuevoReniecServiceAdapter(NuevoExternalReniecAPIClient(os.Getenv("RENIEC_API_URL"))),
	)
}

// NuevoHandlerConValidadores permite inyectar implementaciones de ValidadorClienteService (DIP).
func NuevoHandlerConValidadores(db *pgxpool.Pool, sunat, reniec ValidadorClienteService) *Handler {
	return &Handler{db: db, sunat: sunat, reniec: reniec}
}

// Cliente is a customer: a person (DNI) or a company (RUC) (fn_clientes_listar).
type Cliente struct {
	ID        int64  `json:"id"`
	TipoDoc   string `json:"tipoDoc"`
	NumDoc    string `json:"numDoc"`
	Nombre    string `json:"nombre"`
	Telefono  string `json:"telefono"`
	Direccion string `json:"direccion"`
	Email     string `json:"email"`
}

// Datos is the payload to create or update a customer.
type Datos struct {
	TipoDoc   string `json:"tipoDoc"`
	NumDoc    string `json:"numDoc"`
	Nombre    string `json:"nombre"`
	Telefono  string `json:"telefono"`
	Direccion string `json:"direccion"`
	Email     string `json:"email"`
}

var (
	reDNI      = regexp.MustCompile(`^[0-9]{8}$`)
	reRUC      = regexp.MustCompile(`^(10|15|17|20)[0-9]{9}$`)
	reTelefono = regexp.MustCompile(`^[0-9+ -]{6,20}$`)
)

// Validar normalizes and checks the customer data.
func (d *Datos) Validar() error {
	d.TipoDoc = strings.ToUpper(strings.TrimSpace(d.TipoDoc))
	d.NumDoc = strings.TrimSpace(d.NumDoc)
	d.Nombre = strings.TrimSpace(d.Nombre)
	d.Telefono = strings.TrimSpace(d.Telefono)
	d.Direccion = strings.TrimSpace(d.Direccion)
	d.Email = strings.ToLower(strings.TrimSpace(d.Email))

	switch d.TipoDoc {
	case "DNI":
		if !reDNI.MatchString(d.NumDoc) {
			return plataforma.Invalido("El DNI debe contener exactamente 8 dígitos")
		}
	case "RUC":
		if !reRUC.MatchString(d.NumDoc) {
			return plataforma.Invalido("El RUC debe tener 11 dígitos y empezar con 10, 15, 17 o 20")
		}
	default:
		return plataforma.Invalido("El tipo de documento debe ser DNI o RUC")
	}
	if d.Nombre == "" || len([]rune(d.Nombre)) > 200 {
		return plataforma.Invalido("El nombre o razón social es obligatorio (máximo 200 caracteres)")
	}
	if d.Telefono != "" && !reTelefono.MatchString(d.Telefono) {
		return plataforma.Invalido("El teléfono no es válido")
	}
	if len([]rune(d.Direccion)) > 250 {
		return plataforma.Invalido("La dirección es demasiado larga")
	}
	if d.Email != "" {
		if _, err := mail.ParseAddress(d.Email); err != nil {
			return plataforma.Invalido("El correo electrónico no es válido")
		}
	}
	return nil
}

// ConsultarDocumento consulta los padrones externos (SUNAT para RUC o RENIEC
// para DNI) usando el Patrón Adapter (GET /clientes/consulta/{tipoDoc}/{numDoc}).
func (h *Handler) ConsultarDocumento(w http.ResponseWriter, r *http.Request) {
	tipoDoc := chi.URLParam(r, "tipoDoc")
	numDoc := chi.URLParam(r, "numDoc")
	validador, err := SeleccionarValidador(tipoDoc, h.sunat, h.reniec)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	cliente, err := validador.ConsultarPorDocumento(r.Context(), numDoc)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	plataforma.ResponderJSON(w, http.StatusOK, cliente)
}

// Listar returns the active customers.
func (h *Handler) Listar(w http.ResponseWriter, r *http.Request) {
	lista, err := plataforma.Lista[Cliente](r.Context(), h.db, "fn_clientes_listar", nil)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	plataforma.ResponderJSON(w, http.StatusOK, lista)
}

// Crear registers a customer (or reactivates a deactivated one).
func (h *Handler) Crear(w http.ResponseWriter, r *http.Request) {
	var d Datos
	if err := plataforma.LeerJSON(r, &d); err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	if err := d.Validar(); err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	id, err := plataforma.Valor[int64](r.Context(), h.db, "fn_cliente_crear",
		d.TipoDoc, d.NumDoc, d.Nombre, d.Telefono, d.Direccion, d.Email)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	h.responderCliente(w, r, id, http.StatusCreated)
}

// Actualizar edits a customer.
func (h *Handler) Actualizar(w http.ResponseWriter, r *http.Request) {
	id, err := plataforma.ParamID(r, "id")
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	var d Datos
	if err := plataforma.LeerJSON(r, &d); err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	if err := d.Validar(); err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	if err := plataforma.Ejecutar(r.Context(), h.db, "fn_cliente_actualizar",
		id, d.TipoDoc, d.NumDoc, d.Nombre, d.Telefono, d.Direccion, d.Email); err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	h.responderCliente(w, r, id, http.StatusOK)
}

// Eliminar deactivates a customer: sales keep pointing to it.
func (h *Handler) Eliminar(w http.ResponseWriter, r *http.Request) {
	id, err := plataforma.ParamID(r, "id")
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	if err := plataforma.Ejecutar(r.Context(), h.db, "fn_cliente_desactivar", id); err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) responderCliente(w http.ResponseWriter, r *http.Request, id int64, estado int) {
	c, err := plataforma.Uno[Cliente](r.Context(), h.db, "Cliente no encontrado", "fn_clientes_listar", id)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	plataforma.ResponderJSON(w, estado, c)
}
