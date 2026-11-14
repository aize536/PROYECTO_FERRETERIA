// Package plataforma groups the shared infrastructure: configuration,
// database pool, JSON responses, money type and authentication middleware.
package plataforma

import (
	"errors"
	"os"
	"time"

	"github.com/joho/godotenv"
)

// Config holds the runtime settings read from the environment (.env).
type Config struct {
	DireccionHTTP string
	DatabaseURL   string
	JWTSecreto    []byte
	JWTDuracion   time.Duration
}

// CargarConfig loads .env (if present) and validates the required variables.
func CargarConfig() (Config, error) {
	_ = godotenv.Load()

	cfg := Config{
		DireccionHTTP: valorOPorDefecto("HTTP_ADDR", "127.0.0.1:8080"),
		DatabaseURL:   os.Getenv("DATABASE_URL"),
		JWTSecreto:    []byte(os.Getenv("JWT_SECRET")),
		JWTDuracion:   12 * time.Hour,
	}
	if cfg.DatabaseURL == "" {
		return cfg, errors.New("falta la variable DATABASE_URL (vea .env.example)")
	}
	if len(cfg.JWTSecreto) < 32 {
		return cfg, errors.New("JWT_SECRET debe tener al menos 32 caracteres (vea .env.example)")
	}
	return cfg, nil
}

func valorOPorDefecto(clave, defecto string) string {
	if v := os.Getenv(clave); v != "" {
		return v
	}
	return defecto
}
