// Package usuarios manages system users, roles and role permissions.
package usuarios

import (
	"net/http"
	"net/mail"
	"strings"
	"unicode/utf8"

	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/crypto/bcrypt"

	"ferreteria/backend/internal/plataforma"
)

// Handler exposes the user and role endpoints (module "usuarios").
type Handler struct{ db *pgxpool.Pool }

// NuevoHandler builds the handler.
func NuevoHandler(db *pgxpool.Pool) *Handler { return &Handler{db: db} }

const longitudMinimaPassword = 8

// ---------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------

// Usuario is a system user as listed to the administrator (fn_usuarios_listar).
type Usuario struct {
	ID     int64  `json:"id"`
	Nombre string `json:"nombre"`
	Email  string `json:"email"`
	RolID  int16  `json:"rolId"`
	Rol    string `json:"rol"`
	Activo bool   `json:"activo"`
}

// DatosUsuario is the payload to create or edit a user. Password is only
// used when creating.
type DatosUsuario struct {
	Nombre   string `json:"nombre"`
	Email    string `json:"email"`
	RolID    int16  `json:"rolId"`
	Activo   bool   `json:"activo"`
	Password string `json:"password"`
}

func (d *DatosUsuario) validar(conPassword bool) error {
	d.Nombre = strings.TrimSpace(d.Nombre)
	d.Email = strings.ToLower(strings.TrimSpace(d.Email))
	if d.Nombre == "" || utf8.RuneCountInString(d.Nombre) > 120 {
		return plataforma.Invalido("El nombre es obligatorio (máximo 120 caracteres)")
	}
	if _, err := mail.ParseAddress(d.Email); err != nil || len(d.Email) > 160 {
		return plataforma.Invalido("El correo electrónico no es válido")
	}
	if d.RolID <= 0 {
		return plataforma.Invalido("Seleccione un rol")
	}
	if conPassword {
		return validarPassword(d.Password)
	}
	return nil
}

func validarPassword(p string) error {
	if utf8.RuneCountInString(p) < longitudMinimaPassword || len(p) > 72 {
		return plataforma.Invalido("La contraseña debe tener entre 8 y 72 caracteres")
	}
	return nil
}

func hashear(p string) (string, error) {
	h, err := bcrypt.GenerateFromPassword([]byte(p), bcrypt.DefaultCost)
	return string(h), err
}

// ListarUsuarios returns every user.
func (h *Handler) ListarUsuarios(w http.ResponseWriter, r *http.Request) {
	lista, err := plataforma.Lista[Usuario](r.Context(), h.db, "fn_usuarios_listar", nil)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	plataforma.ResponderJSON(w, http.StatusOK, lista)
}

// CrearUsuario registers a new user.
func (h *Handler) CrearUsuario(w http.ResponseWriter, r *http.Request) {
	var d DatosUsuario
	if err := plataforma.LeerJSON(r, &d); err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	if err := d.validar(true); err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	hash, err := hashear(d.Password)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	id, err := plataforma.Valor[int64](r.Context(), h.db, "fn_usuario_crear", d.Nombre, d.Email, hash, d.RolID)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	h.responderUsuario(w, r, id, http.StatusCreated)
}

// ActualizarUsuario edits name, email, role and status. The database
// function prevents users from locking themselves out.
func (h *Handler) ActualizarUsuario(w http.ResponseWriter, r *http.Request) {
	id, err := plataforma.ParamID(r, "id")
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	var d DatosUsuario
	if err := plataforma.LeerJSON(r, &d); err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	if err := d.validar(false); err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	actor := plataforma.SesionDe(r.Context()).UsuarioID
	if err := plataforma.Ejecutar(r.Context(), h.db, "fn_usuario_actualizar",
		id, d.Nombre, d.Email, d.RolID, d.Activo, actor); err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	h.responderUsuario(w, r, id, http.StatusOK)
}

// CambiarPassword sets a new password for a user.
func (h *Handler) CambiarPassword(w http.ResponseWriter, r *http.Request) {
	id, err := plataforma.ParamID(r, "id")
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	var d struct {
		Password string `json:"password"`
	}
	if err := plataforma.LeerJSON(r, &d); err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	if err := validarPassword(d.Password); err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	hash, err := hashear(d.Password)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	if err := plataforma.Ejecutar(r.Context(), h.db, "fn_usuario_cambiar_password", id, hash); err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) responderUsuario(w http.ResponseWriter, r *http.Request, id int64, estado int) {
	u, err := plataforma.Uno[Usuario](r.Context(), h.db, "Usuario no encontrado", "fn_usuarios_listar", id)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	plataforma.ResponderJSON(w, estado, u)
}

// ---------------------------------------------------------------------
// Roles and permissions
// ---------------------------------------------------------------------

// Modulo is a screen of the system that can be granted to a role.
type Modulo struct {
	Codigo string `json:"codigo"`
	Nombre string `json:"nombre"`
}

// Rol is a role with the modules it can open (fn_roles_listar).
type Rol struct {
	ID          int16    `json:"id"`
	Nombre      string   `json:"nombre"`
	Descripcion string   `json:"descripcion"`
	AccesoTotal bool     `json:"accesoTotal"`
	Modulos     []string `json:"modulos"`
	Usuarios    int64    `json:"usuarios"`
}

// DatosRol is the payload to create or edit a role.
type DatosRol struct {
	Nombre      string   `json:"nombre"`
	Descripcion string   `json:"descripcion"`
	Modulos     []string `json:"modulos"`
}

func (d *DatosRol) validar() error {
	d.Nombre = strings.TrimSpace(d.Nombre)
	d.Descripcion = strings.TrimSpace(d.Descripcion)
	if d.Nombre == "" || utf8.RuneCountInString(d.Nombre) > 40 {
		return plataforma.Invalido("El nombre del rol es obligatorio (máximo 40 caracteres)")
	}
	if utf8.RuneCountInString(d.Descripcion) > 200 {
		return plataforma.Invalido("La descripción es demasiado larga")
	}
	return nil
}

// ListarRoles returns the roles and the catalog of modules.
func (h *Handler) ListarRoles(w http.ResponseWriter, r *http.Request) {
	modulos, err := plataforma.Lista[Modulo](r.Context(), h.db, "fn_modulos_listar")
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	roles, err := plataforma.Lista[Rol](r.Context(), h.db, "fn_roles_listar")
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	plataforma.ResponderJSON(w, http.StatusOK, map[string]any{"roles": roles, "modulos": modulos})
}

// CrearRol creates a role with its modules.
func (h *Handler) CrearRol(w http.ResponseWriter, r *http.Request) { h.guardarRol(w, r, nil) }

// ActualizarRol renames a role and replaces its modules.
func (h *Handler) ActualizarRol(w http.ResponseWriter, r *http.Request) {
	id, err := plataforma.ParamID(r, "id")
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	rolID := int16(id)
	h.guardarRol(w, r, &rolID)
}

func (h *Handler) guardarRol(w http.ResponseWriter, r *http.Request, id *int16) {
	var d DatosRol
	if err := plataforma.LeerJSON(r, &d); err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	if err := d.validar(); err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	if err := plataforma.Ejecutar(r.Context(), h.db, "fn_rol_guardar", id, d.Nombre, d.Descripcion, d.Modulos); err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	h.ListarRoles(w, r)
}
