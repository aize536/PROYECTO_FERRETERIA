package clientes

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"

	"ferreteria/backend/internal/plataforma"
)

// ---------------------------------------------------------------------
// Patrón Adapter (Estructural): Integración con Padrones SUNAT y RENIEC
// ---------------------------------------------------------------------

// ClienteDominio es el modelo interno limpio esperado por el dominio de la
// ferretería, independiente del formato heterogéneo de los proveedores externos.
type ClienteDominio struct {
	TipoDoc   string `json:"tipoDoc"`
	NumDoc    string `json:"numDoc"`
	Nombre    string `json:"nombre"`
	Direccion string `json:"direccion"`
	Estado    string `json:"estado"`
	Fuente    string `json:"fuente"`
}

// ValidadorClienteService es la interfaz objetivo (Target) del patrón Adapter.
// El resto del sistema depende exclusivamente de esta abstracción (DIP/LSP).
type ValidadorClienteService interface {
	ConsultarPorDocumento(ctx context.Context, numDoc string) (*ClienteDominio, error)
}

// ---------------------------------------------------------------------
// Adaptee 1: Cliente Externo SUNAT (formato heterogéneo para RUC)
// ---------------------------------------------------------------------

// SunatResponse modela el payload JSON externo con nombres de campo propios
// del proveedor tributario, incompatibles con la entidad interna Cliente.
type SunatResponse struct {
	RucNumber               string `json:"ruc_number"`
	RazonSocialLegal        string `json:"razon_social_legal"`
	DomicilioFiscalCompleto string `json:"domicilio_fiscal_completo"`
	EstadoContribuyente     string `json:"estado_contribuyente"`
	CondicionDomicilio      string `json:"condicion_domicilio"`
}

// SunatAPI abstrae el cliente externo de SUNAT para facilitar pruebas y DIP.
type SunatAPI interface {
	GetRucPayload(ctx context.Context, ruc string) (*SunatResponse, error)
}

// ExternalSunatAPIClient consulta un endpoint externo de SUNAT (si se configura
// SUNAT_API_URL) o utiliza el padrón local simulado para operación offline/demo.
type ExternalSunatAPIClient struct {
	baseURL    string
	httpClient *http.Client
	padron     map[string]SunatResponse
}

// NuevoExternalSunatAPIClient inicializa el cliente externo de SUNAT.
func NuevoExternalSunatAPIClient(baseURL string) *ExternalSunatAPIClient {
	return &ExternalSunatAPIClient{
		baseURL:    strings.TrimRight(strings.TrimSpace(baseURL), "/"),
		httpClient: &http.Client{Timeout: 5 * time.Second},
		padron: map[string]SunatResponse{
			"20601234567": {
				RucNumber:               "20601234567",
				RazonSocialLegal:        "CONSTRUCTORA LAS TORRES S.A.C.",
				DomicilioFiscalCompleto: "AV. LA MOLINA 450, ATE, LIMA",
				EstadoContribuyente:     "ACTIVO",
				CondicionDomicilio:      "HABIDO",
			},
			"20109876543": {
				RucNumber:               "20109876543",
				RazonSocialLegal:        "FERRETERIA & SERVICIOS EL ROBLE E.I.R.L.",
				DomicilioFiscalCompleto: "JR. HUANUCO 542, LIMA CERCADO",
				EstadoContribuyente:     "ACTIVO",
				CondicionDomicilio:      "HABIDO",
			},
			"20512345678": {
				RucNumber:               "20512345678",
				RazonSocialLegal:        "INGENIERIA Y OBRAS DEL SUR S.A.C.",
				DomicilioFiscalCompleto: "AV. UNIVERSITARIA 1820, LOS OLIVOS, LIMA",
				EstadoContribuyente:     "ACTIVO",
				CondicionDomicilio:      "HABIDO",
			},
			"20499999999": {
				RucNumber:               "20499999999",
				RazonSocialLegal:        "COMERCIALIZADORA BAJA DE OFICIO S.R.L.",
				DomicilioFiscalCompleto: "CALLE LAS BEGONIAS 100, SAN ISIDRO, LIMA",
				EstadoContribuyente:     "BAJA DE OFICIO",
				CondicionDomicilio:      "NO HABIDO",
			},
		},
	}
}

// GetRucPayload consulta el padrón externo de SUNAT por número de RUC.
func (c *ExternalSunatAPIClient) GetRucPayload(ctx context.Context, ruc string) (*SunatResponse, error) {
	if c.baseURL != "" {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.baseURL+"/ruc/"+url.PathEscape(ruc), nil)
		if err != nil {
			return nil, err
		}
		resp, err := c.httpClient.Do(req)
		if err != nil {
			return nil, fmt.Errorf("error consultando servicio externo SUNAT: %w", err)
		}
		defer resp.Body.Close()
		if resp.StatusCode == http.StatusNotFound {
			return nil, plataforma.NoEncontrado("RUC no encontrado en el padrón SUNAT")
		}
		if resp.StatusCode != http.StatusOK {
			return nil, fmt.Errorf("servicio SUNAT respondió estado HTTP %d", resp.StatusCode)
		}
		var out SunatResponse
		if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
			return nil, err
		}
		return &out, nil
	}

	reg, ok := c.padron[ruc]
	if !ok {
		return nil, plataforma.NoEncontrado("RUC no encontrado en el padrón SUNAT")
	}
	return &reg, nil
}

// SunatPadronAdapter adapta ExternalSunatAPIClient a la interfaz ValidadorClienteService.
type SunatPadronAdapter struct {
	clienteAPIClient SunatAPI
}

// NuevoSunatPadronAdapter construye el adaptador para consultas RUC en SUNAT.
func NuevoSunatPadronAdapter(apiClient SunatAPI) *SunatPadronAdapter {
	return &SunatPadronAdapter{clienteAPIClient: apiClient}
}

// ConsultarPorDocumento valida el RUC, invoca al cliente externo SUNAT y
// traduce la respuesta heterogénea al modelo de dominio ClienteDominio.
func (a *SunatPadronAdapter) ConsultarPorDocumento(ctx context.Context, numDoc string) (*ClienteDominio, error) {
	ruc := strings.TrimSpace(numDoc)
	if !reRUC.MatchString(ruc) {
		return nil, plataforma.Invalido("El RUC debe tener 11 dígitos y empezar con 10, 15, 17 o 20")
	}
	respExterna, err := a.clienteAPIClient.GetRucPayload(ctx, ruc)
	if err != nil {
		return nil, err
	}
	if !strings.EqualFold(strings.TrimSpace(respExterna.EstadoContribuyente), "ACTIVO") {
		return nil, plataforma.Conflicto(fmt.Sprintf("El RUC %s no se encuentra ACTIVO en SUNAT (estado: %s)", ruc, respExterna.EstadoContribuyente))
	}
	return &ClienteDominio{
		TipoDoc:   "RUC",
		NumDoc:    strings.TrimSpace(respExterna.RucNumber),
		Nombre:    strings.TrimSpace(respExterna.RazonSocialLegal),
		Direccion: strings.TrimSpace(respExterna.DomicilioFiscalCompleto),
		Estado:    strings.TrimSpace(respExterna.EstadoContribuyente),
		Fuente:    "SUNAT",
	}, nil
}

// ---------------------------------------------------------------------
// Adaptee 2: Cliente Externo RENIEC (formato heterogéneo para DNI)
// ---------------------------------------------------------------------

// ReniecResponse modela el payload externo con nombres y apellidos separados.
type ReniecResponse struct {
	NumeroDNI          string `json:"numero_dni"`
	Nombres            string `json:"nombres"`
	ApellidoPaterno    string `json:"apellido_paterno"`
	ApellidoMaterno    string `json:"apellido_materno"`
	DireccionDomicilio string `json:"direccion_domicilio"`
}

// ReniecAPI abstrae el cliente externo de RENIEC para pruebas y DIP.
type ReniecAPI interface {
	ConsultarDni(ctx context.Context, dni string) (*ReniecResponse, error)
}

// ExternalReniecAPIClient consulta el padrón externo de RENIEC o un padrón
// local simulado cuando RENIEC_API_URL no está configurado.
type ExternalReniecAPIClient struct {
	baseURL    string
	httpClient *http.Client
	padron     map[string]ReniecResponse
}

// NuevoExternalReniecAPIClient inicializa el cliente externo de RENIEC.
func NuevoExternalReniecAPIClient(baseURL string) *ExternalReniecAPIClient {
	return &ExternalReniecAPIClient{
		baseURL:    strings.TrimRight(strings.TrimSpace(baseURL), "/"),
		httpClient: &http.Client{Timeout: 5 * time.Second},
		padron: map[string]ReniecResponse{
			"45892011": {
				NumeroDNI:          "45892011",
				Nombres:            "CARLOS",
				ApellidoPaterno:    "PEREZ",
				ApellidoMaterno:    "MORALES",
				DireccionDomicilio: "AV. PROCERES 123, SANTA ANITA",
			},
			"71234567": {
				NumeroDNI:          "71234567",
				Nombres:            "MARIA",
				ApellidoPaterno:    "TORRES",
				ApellidoMaterno:    "GOMEZ",
				DireccionDomicilio: "CALLE LOS PINOS 789, LA MOLINA",
			},
			"44556677": {
				NumeroDNI:          "44556677",
				Nombres:            "LUIS ALBERTO",
				ApellidoPaterno:    "MENDOZA",
				ApellidoMaterno:    "QUISPE",
				DireccionDomicilio: "JR. LAS PALMERAS 310, SAN MARTIN DE PORRES",
			},
		},
	}
}

// ConsultarDni consulta el padrón externo de RENIEC por número de DNI.
func (c *ExternalReniecAPIClient) ConsultarDni(ctx context.Context, dni string) (*ReniecResponse, error) {
	if c.baseURL != "" {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.baseURL+"/dni/"+url.PathEscape(dni), nil)
		if err != nil {
			return nil, err
		}
		resp, err := c.httpClient.Do(req)
		if err != nil {
			return nil, fmt.Errorf("error consultando servicio externo RENIEC: %w", err)
		}
		defer resp.Body.Close()
		if resp.StatusCode == http.StatusNotFound {
			return nil, plataforma.NoEncontrado("DNI no encontrado en el padrón RENIEC")
		}
		if resp.StatusCode != http.StatusOK {
			return nil, fmt.Errorf("servicio RENIEC respondió estado HTTP %d", resp.StatusCode)
		}
		var out ReniecResponse
		if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
			return nil, err
		}
		return &out, nil
	}

	reg, ok := c.padron[dni]
	if !ok {
		return nil, plataforma.NoEncontrado("DNI no encontrado en el padrón RENIEC")
	}
	return &reg, nil
}

// ReniecServiceAdapter adapta ExternalReniecAPIClient a ValidadorClienteService.
type ReniecServiceAdapter struct {
	reniecAPIClient ReniecAPI
}

// NuevoReniecServiceAdapter construye el adaptador para consultas DNI en RENIEC.
func NuevoReniecServiceAdapter(apiClient ReniecAPI) *ReniecServiceAdapter {
	return &ReniecServiceAdapter{reniecAPIClient: apiClient}
}

// ConsultarPorDocumento valida el DNI, consulta RENIEC y compone el nombre
// completo en el formato estándar ClienteDominio.
func (a *ReniecServiceAdapter) ConsultarPorDocumento(ctx context.Context, numDoc string) (*ClienteDominio, error) {
	dni := strings.TrimSpace(numDoc)
	if !reDNI.MatchString(dni) {
		return nil, plataforma.Invalido("El DNI debe contener exactamente 8 dígitos")
	}
	respExterna, err := a.reniecAPIClient.ConsultarDni(ctx, dni)
	if err != nil {
		return nil, err
	}
	partes := make([]string, 0, 3)
	for _, p := range []string{respExterna.Nombres, respExterna.ApellidoPaterno, respExterna.ApellidoMaterno} {
		if limpio := strings.TrimSpace(p); limpio != "" {
			partes = append(partes, limpio)
		}
	}
	return &ClienteDominio{
		TipoDoc:   "DNI",
		NumDoc:    strings.TrimSpace(respExterna.NumeroDNI),
		Nombre:    strings.Join(partes, " "),
		Direccion: strings.TrimSpace(respExterna.DireccionDomicilio),
		Estado:    "VALIDADO",
		Fuente:    "RENIEC",
	}, nil
}

// SeleccionarValidador devuelve el adaptador correspondiente según el tipo de documento.
func SeleccionarValidador(tipoDoc string, sunat, reniec ValidadorClienteService) (ValidadorClienteService, error) {
	switch strings.ToUpper(strings.TrimSpace(tipoDoc)) {
	case "RUC":
		return sunat, nil
	case "DNI":
		return reniec, nil
	default:
		return nil, plataforma.Invalido("El tipo de documento debe ser DNI o RUC")
	}
}
