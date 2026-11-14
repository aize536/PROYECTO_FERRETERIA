package plataforma

import (
	"context"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Module codes (table modulos). Each screen of the system is one module.
const (
	ModDashboard   = "dashboard"
	ModPOS         = "pos"
	ModClientes    = "clientes"
	ModInventario  = "inventario"
	ModPromociones = "promociones"
	ModVentas      = "ventas"
	ModReportes    = "reportes"
	ModTipoCambio  = "tipo_cambio"
	ModUsuarios    = "usuarios"
)

// Sesion is the authenticated user attached to each request. Role and
// permissions are read from the database on every request, so changes made
// by the administrator apply immediately.
type Sesion struct {
	UsuarioID   int64
	Nombre      string
	Email       string
	RolID       int16
	Rol         string
	AccesoTotal bool
	Permisos    []string
}

// Puede reports whether the session has access to the module.
func (s Sesion) Puede(modulo string) bool {
	if s.AccesoTotal {
		return true
	}
	for _, p := range s.Permisos {
		if p == modulo {
			return true
		}
	}
	return false
}

type claveSesion struct{}

// Acceso signs session tokens (JWT HS256) and enforces permissions.
type Acceso struct {
	db       *pgxpool.Pool
	secreto  []byte
	duracion time.Duration
}

// NuevoAcceso builds the access service.
func NuevoAcceso(db *pgxpool.Pool, secreto []byte, duracion time.Duration) *Acceso {
	return &Acceso{db: db, secreto: secreto, duracion: duracion}
}

// EmitirToken signs a token for the user.
func (a *Acceso) EmitirToken(usuarioID int64) (string, error) {
	ahora := time.Now()
	c := jwt.RegisteredClaims{
		Subject:   strconv.FormatInt(usuarioID, 10),
		IssuedAt:  jwt.NewNumericDate(ahora),
		ExpiresAt: jwt.NewNumericDate(ahora.Add(a.duracion)),
	}
	return jwt.NewWithClaims(jwt.SigningMethodHS256, c).SignedString(a.secreto)
}

func (a *Acceso) verificarToken(token string) (int64, error) {
	var c jwt.RegisteredClaims
	_, err := jwt.ParseWithClaims(token, &c, func(*jwt.Token) (any, error) { return a.secreto, nil },
		jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}))
	if err != nil {
		return 0, err
	}
	return strconv.ParseInt(c.Subject, 10, 64)
}

// ErrUsuarioNoDisponible means the user does not exist or is deactivated.
var ErrUsuarioNoDisponible = errors.New("usuario no disponible")

// CargarSesion reads the user, role and permissions (fn_sesion_cargar).
func (a *Acceso) CargarSesion(ctx context.Context, usuarioID int64) (Sesion, error) {
	fila, err := Opcional[struct {
		Nombre      string
		Email       string
		RolID       int16
		Rol         string
		AccesoTotal bool
		Permisos    []string
	}](ctx, a.db, "fn_sesion_cargar", usuarioID)
	if err != nil {
		return Sesion{}, err
	}
	if fila == nil {
		return Sesion{}, ErrUsuarioNoDisponible
	}
	return Sesion{
		UsuarioID: usuarioID, Nombre: fila.Nombre, Email: fila.Email, RolID: fila.RolID,
		Rol: fila.Rol, AccesoTotal: fila.AccesoTotal, Permisos: fila.Permisos,
	}, nil
}

// RequiereSesion rejects requests without a valid Bearer token or whose
// user has been deactivated.
func (a *Acceso) RequiereSesion(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		token, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
		if !ok {
			ResponderJSON(w, http.StatusUnauthorized, map[string]string{"error": "Sesión requerida"})
			return
		}
		id, err := a.verificarToken(token)
		if err != nil {
			ResponderJSON(w, http.StatusUnauthorized, map[string]string{"error": "Sesión inválida o expirada"})
			return
		}
		s, err := a.CargarSesion(r.Context(), id)
		if errors.Is(err, ErrUsuarioNoDisponible) {
			ResponderJSON(w, http.StatusUnauthorized, map[string]string{"error": "Usuario desactivado"})
			return
		}
		if err != nil {
			ResponderError(w, r, err)
			return
		}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), claveSesion{}, s)))
	})
}

// RequierePermiso lets the request through if the session can access at
// least one of the modules.
func RequierePermiso(modulos ...string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			s := SesionDe(r.Context())
			for _, m := range modulos {
				if s.Puede(m) {
					next.ServeHTTP(w, r)
					return
				}
			}
			ResponderJSON(w, http.StatusForbidden, map[string]string{"error": "No tiene permisos para esta acción"})
		})
	}
}

// SesionDe returns the session stored in the context.
func SesionDe(ctx context.Context) Sesion {
	s, _ := ctx.Value(claveSesion{}).(Sesion)
	return s
}
