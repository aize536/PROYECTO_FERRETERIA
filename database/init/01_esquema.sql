-- =====================================================================
-- FIERRO & HERRAMIENTAS S.A.C. — Esquema de base de datos (PostgreSQL)
-- Sistema POS y control de inventario
-- =====================================================================
-- Reglas del diseño:
--   * Toda relación es una clave foránea real con su regla de borrado.
--   * Los montos se guardan en NUMERIC(12,2) (nunca en float).
--   * Los precios de venta INCLUYEN IGV (como se exhiben al público en Perú).
--   * Cada monto lleva su moneda (PEN o USD). Las conversiones usan el
--     tipo de cambio VENTA del día (tabla tipos_cambio).
--   * Clientes, productos y usuarios no se borran si tienen historia:
--     se desactivan (columna "activo"). Las ventas se ANULAN, no se borran.
--   * Toda lectura y escritura de la aplicación pasa por funciones fn_*
--     (archivos 02 a 09); el backend no escribe SQL sobre las tablas.
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- =====================================================================
-- 1. SEGURIDAD: roles, módulos y usuarios
-- =====================================================================

-- Módulos (pantallas) del sistema. El código es fijo y lo usa la aplicación.
CREATE TABLE modulos (
    codigo   VARCHAR(30) PRIMARY KEY,
    nombre   VARCHAR(60) NOT NULL,
    orden    SMALLINT    NOT NULL
);

CREATE TABLE roles (
    id            SMALLSERIAL PRIMARY KEY,
    nombre        VARCHAR(40)  NOT NULL UNIQUE,
    descripcion   VARCHAR(200),
    -- acceso_total = Administrador: entra a todo y sus permisos no se editan,
    -- así nadie puede quedarse fuera del sistema por error.
    acceso_total  BOOLEAN      NOT NULL DEFAULT FALSE,
    creado_en     TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- Permisos: qué módulos ve cada rol.
CREATE TABLE rol_modulo (
    rol_id         SMALLINT    NOT NULL REFERENCES roles(id)       ON DELETE CASCADE,
    modulo_codigo  VARCHAR(30) NOT NULL REFERENCES modulos(codigo) ON DELETE CASCADE,
    PRIMARY KEY (rol_id, modulo_codigo)
);

CREATE TABLE usuarios (
    id             BIGSERIAL PRIMARY KEY,
    nombre         VARCHAR(120) NOT NULL,
    email          VARCHAR(160) NOT NULL UNIQUE,
    password_hash  TEXT         NOT NULL,            -- bcrypt
    rol_id         SMALLINT     NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
    activo         BOOLEAN      NOT NULL DEFAULT TRUE,
    creado_en      TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX idx_usuarios_rol ON usuarios(rol_id);

-- =====================================================================
-- 2. MONEDAS Y TIPO DE CAMBIO
-- =====================================================================

CREATE TABLE monedas (
    codigo   CHAR(3)     PRIMARY KEY,      -- ISO 4217: PEN, USD
    nombre   VARCHAR(40) NOT NULL,
    simbolo  VARCHAR(5)  NOT NULL
);

-- Un registro por día (dólares -> soles). Referencia: tipo de cambio SUNAT.
CREATE TABLE tipos_cambio (
    fecha           DATE         PRIMARY KEY,
    compra          NUMERIC(8,4) NOT NULL CHECK (compra > 0),
    venta           NUMERIC(8,4) NOT NULL CHECK (venta > 0),
    registrado_por  BIGINT       REFERENCES usuarios(id) ON DELETE SET NULL,
    registrado_en   TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CHECK (venta >= compra)
);

-- =====================================================================
-- 3. CATÁLOGO E INVENTARIO
-- =====================================================================

CREATE TABLE categorias (
    id      SMALLSERIAL PRIMARY KEY,
    nombre  VARCHAR(60) NOT NULL UNIQUE
);

CREATE TABLE unidades_medida (
    id           SMALLSERIAL PRIMARY KEY,
    nombre       VARCHAR(40) NOT NULL UNIQUE,   -- "Metros (m)"
    abreviatura  VARCHAR(10) NOT NULL           -- "m"
);

CREATE TABLE productos (
    id             BIGSERIAL PRIMARY KEY,
    nombre         VARCHAR(150)  NOT NULL,
    categoria_id   SMALLINT      NOT NULL REFERENCES categorias(id)      ON DELETE RESTRICT,
    unidad_id      SMALLINT      NOT NULL REFERENCES unidades_medida(id) ON DELETE RESTRICT,
    moneda         CHAR(3)       NOT NULL DEFAULT 'PEN' REFERENCES monedas(codigo) ON DELETE RESTRICT,
    precio         NUMERIC(12,2) NOT NULL CHECK (precio > 0),   -- en "moneda", con IGV
    costo          NUMERIC(12,2) NOT NULL CHECK (costo >= 0),   -- en "moneda"
    stock          INTEGER       NOT NULL DEFAULT 0 CHECK (stock >= 0),
    stock_minimo   INTEGER       NOT NULL DEFAULT 5 CHECK (stock_minimo >= 0),
    icono          VARCHAR(16)   NOT NULL DEFAULT '📦',
    activo         BOOLEAN       NOT NULL DEFAULT TRUE,
    creado_en      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    actualizado_en TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE INDEX idx_productos_categoria ON productos(categoria_id);
CREATE INDEX idx_productos_nombre    ON productos(lower(nombre));

-- =====================================================================
-- 4. PROMOCIONES (ofertas, rebajas y 2x1)
-- =====================================================================
-- tipo PORCENTAJE : descuenta "porcentaje" % del importe de la línea.
-- tipo MONTO      : descuenta "monto" por unidad (en la moneda del producto;
--                   solo para promociones de un producto concreto).
-- tipo LLEVA_PAGA : lleva "lleva" unidades y paga "paga" (2x1, 3x2...).
-- Alcance: un producto O una categoría completa (exactamente uno).
-- En cada línea se aplica la promoción que más ahorra; no se acumulan.
CREATE TABLE promociones (
    id            BIGSERIAL PRIMARY KEY,
    nombre        VARCHAR(100)  NOT NULL,
    tipo          VARCHAR(12)   NOT NULL CHECK (tipo IN ('PORCENTAJE', 'MONTO', 'LLEVA_PAGA')),
    producto_id   BIGINT        REFERENCES productos(id)  ON DELETE CASCADE,
    categoria_id  SMALLINT      REFERENCES categorias(id) ON DELETE CASCADE,
    porcentaje    NUMERIC(5,2)  CHECK (porcentaje > 0 AND porcentaje < 100),
    monto         NUMERIC(12,2) CHECK (monto > 0),
    lleva         SMALLINT      CHECK (lleva >= 2),
    paga          SMALLINT      CHECK (paga >= 1),
    fecha_inicio  DATE          NOT NULL,
    fecha_fin     DATE,                                   -- NULL = sin fecha de fin
    activo        BOOLEAN       NOT NULL DEFAULT TRUE,
    creado_en     TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT chk_promo_alcance CHECK ((producto_id IS NULL) <> (categoria_id IS NULL)),
    CONSTRAINT chk_promo_fechas  CHECK (fecha_fin IS NULL OR fecha_fin >= fecha_inicio),
    CONSTRAINT chk_promo_valores CHECK (
        (tipo = 'PORCENTAJE' AND porcentaje IS NOT NULL) OR
        (tipo = 'MONTO'      AND monto IS NOT NULL AND producto_id IS NOT NULL) OR
        (tipo = 'LLEVA_PAGA' AND lleva IS NOT NULL AND paga IS NOT NULL AND paga < lleva)
    )
);
CREATE INDEX idx_promociones_producto  ON promociones(producto_id);
CREATE INDEX idx_promociones_categoria ON promociones(categoria_id);

-- =====================================================================
-- 5. CLIENTES
-- =====================================================================

CREATE TABLE clientes (
    id         BIGSERIAL PRIMARY KEY,
    tipo_doc   VARCHAR(3)   NOT NULL CHECK (tipo_doc IN ('DNI', 'RUC')),
    num_doc    VARCHAR(11)  NOT NULL UNIQUE,
    nombre     VARCHAR(200) NOT NULL,
    telefono   VARCHAR(20),
    direccion  VARCHAR(250),
    email      VARCHAR(160),
    activo     BOOLEAN      NOT NULL DEFAULT TRUE,
    creado_en  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT chk_num_doc CHECK (
        (tipo_doc = 'DNI' AND num_doc ~ '^[0-9]{8}$') OR
        (tipo_doc = 'RUC' AND num_doc ~ '^(10|15|17|20)[0-9]{9}$')
    )
);

-- =====================================================================
-- 6. VENTAS, DETALLE Y PAGOS
-- =====================================================================

CREATE TABLE metodos_pago (
    codigo               VARCHAR(20) PRIMARY KEY,
    nombre               VARCHAR(40) NOT NULL,
    permite_vuelto       BOOLEAN     NOT NULL DEFAULT FALSE,  -- solo efectivo
    requiere_referencia  BOOLEAN     NOT NULL DEFAULT FALSE,  -- N° de operación
    activo               BOOLEAN     NOT NULL DEFAULT TRUE,
    orden                SMALLINT    NOT NULL DEFAULT 0
);

-- Correlativo por serie: B001 (boletas), F001 (facturas)
CREATE TABLE series_comprobante (
    serie             VARCHAR(4)  PRIMARY KEY,
    tipo_comprobante  VARCHAR(10) NOT NULL UNIQUE CHECK (tipo_comprobante IN ('Boleta', 'Factura')),
    ultimo_numero     INTEGER     NOT NULL DEFAULT 0
);

CREATE TABLE ventas (
    id                BIGSERIAL PRIMARY KEY,
    serie             VARCHAR(4)    NOT NULL REFERENCES series_comprobante(serie) ON DELETE RESTRICT,
    numero            INTEGER       NOT NULL,
    tipo_comprobante  VARCHAR(10)   NOT NULL CHECK (tipo_comprobante IN ('Boleta', 'Factura')),
    cliente_id        BIGINT        REFERENCES clientes(id) ON DELETE RESTRICT,  -- NULL = Público General
    usuario_id        BIGINT        NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
    moneda            CHAR(3)       NOT NULL REFERENCES monedas(codigo) ON DELETE RESTRICT,
    tipo_cambio       NUMERIC(8,4),             -- T.C. venta usado (obligatorio si la venta es en USD)
    descuento         NUMERIC(12,2) NOT NULL DEFAULT 0,  -- total de descuentos por promociones
    subtotal          NUMERIC(12,2) NOT NULL,   -- operación gravada (sin IGV)
    igv               NUMERIC(12,2) NOT NULL,
    total             NUMERIC(12,2) NOT NULL CHECK (total > 0),
    vuelto            NUMERIC(12,2) NOT NULL DEFAULT 0,  -- en la moneda de la venta
    estado            VARCHAR(10)   NOT NULL DEFAULT 'Pagada' CHECK (estado IN ('Pagada', 'Anulada')),
    fecha             TIMESTAMPTZ   NOT NULL DEFAULT now(),
    -- Anulación (el comprobante no se borra: SUNAT exige correlativos sin huecos)
    anulada_en        TIMESTAMPTZ,
    anulada_por       BIGINT        REFERENCES usuarios(id) ON DELETE RESTRICT,
    motivo_anulacion  VARCHAR(200),
    UNIQUE (serie, numero),
    CONSTRAINT chk_anulacion CHECK ((estado = 'Anulada') = (anulada_en IS NOT NULL AND anulada_por IS NOT NULL AND motivo_anulacion IS NOT NULL)),
    CONSTRAINT chk_factura_con_cliente CHECK (tipo_comprobante <> 'Factura' OR cliente_id IS NOT NULL),
    CONSTRAINT chk_usd_con_tc          CHECK (moneda = 'PEN' OR tipo_cambio IS NOT NULL)
);
CREATE INDEX idx_ventas_fecha   ON ventas(fecha);
CREATE INDEX idx_ventas_cliente ON ventas(cliente_id);
CREATE INDEX idx_ventas_usuario ON ventas(usuario_id);

-- Detalle: copia nombre, unidad y precio del momento (en la moneda de la venta)
-- para que el comprobante no cambie si luego cambia el producto.
CREATE TABLE venta_detalle (
    id               BIGSERIAL PRIMARY KEY,
    venta_id         BIGINT        NOT NULL REFERENCES ventas(id)      ON DELETE CASCADE,
    producto_id      BIGINT        NOT NULL REFERENCES productos(id)   ON DELETE RESTRICT,
    promocion_id     BIGINT        REFERENCES promociones(id)          ON DELETE SET NULL,
    nombre_producto  VARCHAR(150)  NOT NULL,
    unidad           VARCHAR(40)   NOT NULL,
    promocion        VARCHAR(100),                -- nombre de la promoción aplicada
    cantidad         INTEGER       NOT NULL CHECK (cantidad > 0),
    precio_unitario  NUMERIC(12,2) NOT NULL,      -- precio de lista, con IGV
    descuento        NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (descuento >= 0),
    importe          NUMERIC(12,2) NOT NULL,      -- cantidad * precio - descuento
    CHECK (importe = cantidad * precio_unitario - descuento)
);
CREATE INDEX idx_venta_detalle_venta    ON venta_detalle(venta_id);
CREATE INDEX idx_venta_detalle_producto ON venta_detalle(producto_id);

-- Pagos de la venta (permite pago mixto y en distintas monedas).
CREATE TABLE venta_pago (
    id                 BIGSERIAL PRIMARY KEY,
    venta_id           BIGINT        NOT NULL REFERENCES ventas(id)            ON DELETE CASCADE,
    metodo_codigo      VARCHAR(20)   NOT NULL REFERENCES metodos_pago(codigo)  ON DELETE RESTRICT,
    moneda             CHAR(3)       NOT NULL REFERENCES monedas(codigo)       ON DELETE RESTRICT,
    monto              NUMERIC(12,2) NOT NULL CHECK (monto > 0),   -- lo que entregó el cliente, en "moneda"
    tipo_cambio        NUMERIC(8,4),                                 -- si "moneda" difiere de la venta
    monto_equivalente  NUMERIC(12,2) NOT NULL,                      -- en la moneda de la venta
    monto_aplicado     NUMERIC(12,2) NOT NULL,                      -- equivalente menos el vuelto
    referencia         VARCHAR(60),                                  -- N° de operación / voucher
    CHECK (monto_aplicado >= 0 AND monto_aplicado <= monto_equivalente)
);
CREATE INDEX idx_venta_pago_venta ON venta_pago(venta_id);

-- =====================================================================
-- 7. INVENTARIO: ingresos de mercadería, kardex e historial de precios
-- =====================================================================
-- Valorización por COSTO PROMEDIO PONDERADO: al ingresar un lote, el costo
-- del producto pasa a ser el promedio entre lo que había y lo que entra.
-- El precio de venta es uno por producto; si el lote llega más caro, el
-- ingreso puede actualizarlo (queda en el historial de precios).

-- Ingreso de mercadería (compra a proveedor) — cabecera
CREATE TABLE ingresos (
    id           BIGSERIAL PRIMARY KEY,
    fecha        TIMESTAMPTZ  NOT NULL DEFAULT now(),
    proveedor    VARCHAR(150) NOT NULL,
    documento    VARCHAR(40),                 -- factura/guía del proveedor
    observacion  VARCHAR(250),
    usuario_id   BIGINT       NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT
);
CREATE INDEX idx_ingresos_fecha ON ingresos(fecha);

-- Ingreso de mercadería — detalle (un lote por línea)
CREATE TABLE ingreso_detalle (
    id                  BIGSERIAL PRIMARY KEY,
    ingreso_id          BIGINT        NOT NULL REFERENCES ingresos(id)  ON DELETE CASCADE,
    producto_id         BIGINT        NOT NULL REFERENCES productos(id) ON DELETE RESTRICT,
    lote                VARCHAR(40),
    cantidad            INTEGER       NOT NULL CHECK (cantidad > 0),
    costo_unitario      NUMERIC(12,2) NOT NULL CHECK (costo_unitario >= 0),  -- en la moneda del producto
    costo_promedio      NUMERIC(12,2) NOT NULL,   -- costo del producto después del ingreso
    precio_venta_nuevo  NUMERIC(12,2) CHECK (precio_venta_nuevo > 0)   -- NULL = no cambió el precio
);
CREATE INDEX idx_ingreso_detalle_ingreso  ON ingreso_detalle(ingreso_id);
CREATE INDEX idx_ingreso_detalle_producto ON ingreso_detalle(producto_id);

-- Kardex: cada entrada o salida de stock deja un movimiento.
CREATE TABLE movimientos_inventario (
    id                BIGSERIAL PRIMARY KEY,
    producto_id       BIGINT        NOT NULL REFERENCES productos(id) ON DELETE RESTRICT,
    fecha             TIMESTAMPTZ   NOT NULL DEFAULT now(),
    tipo              VARCHAR(10)   NOT NULL CHECK (tipo IN ('INICIAL', 'INGRESO', 'VENTA', 'ANULACION', 'AJUSTE')),
    cantidad          INTEGER       NOT NULL CHECK (cantidad <> 0),  -- + entra, - sale
    stock_resultante  INTEGER       NOT NULL CHECK (stock_resultante >= 0),
    costo_unitario    NUMERIC(12,2),                -- costo del lote (solo ingresos)
    costo_promedio    NUMERIC(12,2) NOT NULL,       -- costo del producto tras el movimiento
    venta_id          BIGINT        REFERENCES ventas(id)   ON DELETE RESTRICT,
    ingreso_id        BIGINT        REFERENCES ingresos(id) ON DELETE RESTRICT,
    usuario_id        BIGINT        REFERENCES usuarios(id) ON DELETE RESTRICT,
    observacion       VARCHAR(250)
);
CREATE INDEX idx_movimientos_producto ON movimientos_inventario(producto_id, fecha);

-- Historial de cambios de precio de venta y de costo.
CREATE TABLE historial_precios (
    id               BIGSERIAL PRIMARY KEY,
    producto_id      BIGINT        NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
    fecha            TIMESTAMPTZ   NOT NULL DEFAULT now(),
    precio_anterior  NUMERIC(12,2) NOT NULL,
    precio_nuevo     NUMERIC(12,2) NOT NULL,
    costo_anterior   NUMERIC(12,2) NOT NULL,
    costo_nuevo      NUMERIC(12,2) NOT NULL,
    motivo           VARCHAR(100)  NOT NULL,     -- "Edición de producto", "Ingreso #5"
    usuario_id       BIGINT        REFERENCES usuarios(id) ON DELETE SET NULL
);
CREATE INDEX idx_historial_precios_producto ON historial_precios(producto_id, fecha);
