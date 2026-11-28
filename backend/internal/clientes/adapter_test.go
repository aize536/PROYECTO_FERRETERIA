package clientes

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"

	"ferreteria/backend/internal/plataforma"
)

func TestSunatPadronAdapterTraduceRespuestaExterna(t *testing.T) {
	var validador ValidadorClienteService = NuevoSunatPadronAdapter(NuevoExternalSunatAPIClient(""))

	cliente, err := validador.ConsultarPorDocumento(context.Background(), "20601234567")
	if err != nil {
		t.Fatalf("consulta SUNAT falló inesperadamente: %v", err)
	}
	if cliente.TipoDoc != "RUC" || cliente.NumDoc != "20601234567" || cliente.Fuente != "SUNAT" {
		t.Fatalf("datos traducidos inesperados: %+v", cliente)
	}
	if cliente.Nombre != "CONSTRUCTORA LAS TORRES S.A.C." || cliente.Direccion != "AV. LA MOLINA 450, ATE, LIMA" {
		t.Fatalf("mapeo de campos SUNAT incorrecto: %+v", cliente)
	}
}

func TestSunatPadronAdapterRechazaBajaDeOficioYRucInvalido(t *testing.T) {
	adapter := NuevoSunatPadronAdapter(NuevoExternalSunatAPIClient(""))

	// RUC mal formado -> 400
	_, err := adapter.ConsultarPorDocumento(context.Background(), "12345")
	var en *plataforma.ErrorNegocio
	if !errors.As(err, &en) || en.Estado != http.StatusBadRequest {
		t.Fatalf("se esperaba 400 por RUC inválido, se obtuvo %v", err)
	}

	// Contribuyente en BAJA DE OFICIO -> 409
	_, err = adapter.ConsultarPorDocumento(context.Background(), "20499999999")
	if !errors.As(err, &en) || en.Estado != http.StatusConflict {
		t.Fatalf("se esperaba 409 por RUC inactivo, se obtuvo %v", err)
	}
}

func TestReniecServiceAdapterComponeNombreCompleto(t *testing.T) {
	var validador ValidadorClienteService = NuevoReniecServiceAdapter(NuevoExternalReniecAPIClient(""))

	cliente, err := validador.ConsultarPorDocumento(context.Background(), "45892011")
	if err != nil {
		t.Fatalf("consulta RENIEC falló inesperadamente: %v", err)
	}
	if cliente.TipoDoc != "DNI" || cliente.Fuente != "RENIEC" || cliente.Nombre != "CARLOS PEREZ MORALES" {
		t.Fatalf("traducción RENIEC incorrecta: %+v", cliente)
	}

	// DNI inválido -> 400
	_, err = validador.ConsultarPorDocumento(context.Background(), "123")
	var en *plataforma.ErrorNegocio
	if !errors.As(err, &en) || en.Estado != http.StatusBadRequest {
		t.Fatalf("se esperaba 400 por DNI inválido, se obtuvo %v", err)
	}
}

func TestAdaptersIntegracionHTTPExterna(t *testing.T) {
	servidorExterno := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/ruc/20555555551":
			_ = json.NewEncoder(w).Encode(SunatResponse{
				RucNumber:               "20555555551",
				RazonSocialLegal:        "ACEROS INDUSTRIALES DEL PERU S.A.",
				DomicilioFiscalCompleto: "AV. ARGENTINA 2100, CALLAO",
				EstadoContribuyente:     "ACTIVO",
				CondicionDomicilio:      "HABIDO",
			})
		case "/dni/70001122":
			_ = json.NewEncoder(w).Encode(ReniecResponse{
				NumeroDNI:          "70001122",
				Nombres:            "ANA LUCIA",
				ApellidoPaterno:    "VARGAS",
				ApellidoMaterno:    "SALAZAR",
				DireccionDomicilio: "JR. BOLIVAR 400, TRUJILLO",
			})
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer servidorExterno.Close()

	sunat := NuevoSunatPadronAdapter(NuevoExternalSunatAPIClient(servidorExterno.URL))
	cliRuc, err := sunat.ConsultarPorDocumento(context.Background(), "20555555551")
	if err != nil || cliRuc.Nombre != "ACEROS INDUSTRIALES DEL PERU S.A." {
		t.Fatalf("error adaptando respuesta HTTP SUNAT: %+v (err=%v)", cliRuc, err)
	}

	reniec := NuevoReniecServiceAdapter(NuevoExternalReniecAPIClient(servidorExterno.URL))
	cliDni, err := reniec.ConsultarPorDocumento(context.Background(), "70001122")
	if err != nil || cliDni.Nombre != "ANA LUCIA VARGAS SALAZAR" {
		t.Fatalf("error adaptando respuesta HTTP RENIEC: %+v (err=%v)", cliDni, err)
	}
}

func TestHandlerConsultarDocumentoEndpoint(t *testing.T) {
	h := NuevoHandlerConValidadores(
		nil,
		NuevoSunatPadronAdapter(NuevoExternalSunatAPIClient("")),
		NuevoReniecServiceAdapter(NuevoExternalReniecAPIClient("")),
	)

	r := chi.NewRouter()
	r.Get("/clientes/consulta/{tipoDoc}/{numDoc}", h.ConsultarDocumento)

	req := httptest.NewRequest(http.MethodGet, "/clientes/consulta/RUC/20601234567", nil)
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("estado HTTP esperado 200, se obtuvo %d: %s", rec.Code, rec.Body.String())
	}
	var res ClienteDominio
	if err := json.NewDecoder(rec.Body).Decode(&res); err != nil {
		t.Fatalf("JSON inválido en respuesta: %v", err)
	}
	if res.NumDoc != "20601234567" || res.Fuente != "SUNAT" {
		t.Fatalf("respuesta inesperada del endpoint Adapter: %+v", res)
	}
}
