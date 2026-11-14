// Package auth handles login and the current-user endpoint.
package auth

import (
	"net/http"

	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/crypto/bcrypt"

	"ferreteria/backend/internal/plataforma"
)

// Handler exposes the authentication endpoints.
type Handler struct {
	db     *pgxpool.Pool
	acceso *plataforma.Acceso
}

// NuevoHandler builds the auth handler.
func NuevoHandler(db *pgxpool.Pool, acceso *plataforma.Acceso) *Handler {
	return &Handler{db: db, acceso: acceso}
}

// Usuario is the logged-in user with the modules they can open.
type Usuario struct {
	ID          int64    `json:"id"`
	Nombre      string   `json:"nombre"`
	Email       string   `json:"email"`
	Rol         string   `json:"rol"`
	AccesoTotal bool     `json:"accesoTotal"`
	Permisos    []string `json:"permisos"`
}

type credenciales struct {
	ID           int64
	PasswordHash string
	Activo       bool
}

// hashFalso is compared when the user does not exist, so the response time
// does not reveal which emails are registered.
var hashFalso, _ = bcrypt.GenerateFromPassword([]byte("contraseña-que-no-existe"), bcrypt.DefaultCost)

// Login validates credentials and returns a session token.
func (h *Handler) Login(w http.ResponseWriter, r *http.Request) {
	var sol struct {
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	if err := plataforma.LeerJSON(r, &sol); err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	c, err := plataforma.Opcional[credenciales](r.Context(), h.db, "fn_usuario_credenciales", sol.Email)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	if c == nil {
		_ = bcrypt.CompareHashAndPassword(hashFalso, []byte(sol.Password))
		credencialesInvalidas(w)
		return
	}
	if bcrypt.CompareHashAndPassword([]byte(c.PasswordHash), []byte(sol.Password)) != nil || !c.Activo {
		credencialesInvalidas(w)
		return
	}

	s, err := h.acceso.CargarSesion(r.Context(), c.ID)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	token, err := h.acceso.EmitirToken(c.ID)
	if err != nil {
		plataforma.ResponderError(w, r, err)
		return
	}
	plataforma.ResponderJSON(w, http.StatusOK, map[string]any{"token": token, "usuario": desdeSesion(s)})
}

func credencialesInvalidas(w http.ResponseWriter) {
	plataforma.ResponderJSON(w, http.StatusUnauthorized, map[string]string{"error": "Correo o contraseña incorrectos"})
}

// Yo returns the authenticated user with their current permissions.
func (h *Handler) Yo(w http.ResponseWriter, r *http.Request) {
	plataforma.ResponderJSON(w, http.StatusOK, desdeSesion(plataforma.SesionDe(r.Context())))
}

func desdeSesion(s plataforma.Sesion) Usuario {
	return Usuario{ID: s.UsuarioID, Nombre: s.Nombre, Email: s.Email, Rol: s.Rol, AccesoTotal: s.AccesoTotal, Permisos: s.Permisos}
}
