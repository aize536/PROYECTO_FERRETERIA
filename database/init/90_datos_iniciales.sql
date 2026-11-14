-- =====================================================================
-- Datos iniciales
-- Usuarios de prueba (contraseña de ambos: 123456 — cámbiela en producción)
--   admin@ferreteria.pe     -> Administrador (acceso total)
--   vendedor@ferreteria.pe  -> Vendedor (Dashboard, Punto de Venta, Clientes)
-- =====================================================================

-- ---------------------------------------------------------------------
-- Seguridad
-- ---------------------------------------------------------------------
INSERT INTO modulos (codigo, nombre, orden) VALUES
  ('dashboard',   'Dashboard',                          1),
  ('pos',         'Punto de Venta',                     2),
  ('ventas',      'Historial de Ventas (ver y anular)', 3),
  ('clientes',    'Clientes',                           4),
  ('inventario',  'Inventario y Kardex',                5),
  ('promociones', 'Promociones',                        6),
  ('reportes',    'Reportes',                           7),
  ('tipo_cambio', 'Tipo de Cambio',                     8),
  ('usuarios',    'Usuarios y Permisos',                9);

INSERT INTO roles (nombre, descripcion, acceso_total) VALUES
  ('Administrador', 'Acceso total al sistema y configuración de permisos', TRUE),
  ('Vendedor',      'Atiende ventas en caja y registra clientes',          FALSE);

INSERT INTO rol_modulo (rol_id, modulo_codigo)
SELECT r.id, m.codigo
FROM roles r CROSS JOIN modulos m
WHERE r.nombre = 'Vendedor' AND m.codigo IN ('dashboard', 'pos', 'clientes');

INSERT INTO usuarios (nombre, email, password_hash, rol_id)
SELECT u.nombre, u.email, crypt('123456', gen_salt('bf', 10)), r.id
FROM (VALUES
  ('Administrador General', 'admin@ferreteria.pe',    'Administrador'),
  ('Christopher Montes',    'vendedor@ferreteria.pe', 'Vendedor')
) AS u(nombre, email, rol)
JOIN roles r ON r.nombre = u.rol;

-- ---------------------------------------------------------------------
-- Monedas y tipo de cambio (valores de ejemplo de las últimas 2 semanas)
-- ---------------------------------------------------------------------
INSERT INTO monedas (codigo, nombre, simbolo) VALUES
  ('PEN', 'Soles',   'S/'),
  ('USD', 'Dólares', 'US$');

INSERT INTO tipos_cambio (fecha, compra, venta)
SELECT d::date,
       3.3650 + (EXTRACT(DAY FROM d)::int % 5) * 0.0020,
       3.3720 + (EXTRACT(DAY FROM d)::int % 5) * 0.0020
FROM generate_series(current_date - 14, current_date, interval '1 day') AS d;

-- Las ventas históricas de ejemplo (1–8 de noviembre de 2026) necesitan su T.C.
INSERT INTO tipos_cambio (fecha, compra, venta)
SELECT d::date, 3.3670, 3.3750
FROM generate_series(DATE '2026-11-01', DATE '2026-11-08', interval '1 day') AS d
ON CONFLICT (fecha) DO NOTHING;

-- ---------------------------------------------------------------------
-- Catálogos
-- ---------------------------------------------------------------------
INSERT INTO categorias (nombre) VALUES
  ('Herramientas'), ('Construcción'), ('Pinturas'), ('Plomería'), ('Electricidad');

INSERT INTO unidades_medida (nombre, abreviatura) VALUES
  ('Unidad (und)', 'und'), ('Metros (m)', 'm'), ('Rollos', 'rollo'), ('Kilos (kg)', 'kg'),
  ('Bolsas', 'bolsa'), ('Galones', 'gal'), ('Cajas', 'caja'), ('Pies', 'pie');

INSERT INTO metodos_pago (codigo, nombre, permite_vuelto, requiere_referencia, orden) VALUES
  ('EFECTIVO',        'Efectivo',              TRUE,  FALSE, 1),
  ('YAPE',            'Yape',                  FALSE, FALSE, 2),
  ('PLIN',            'Plin',                  FALSE, FALSE, 3),
  ('TARJETA_DEBITO',  'Tarjeta de débito',     FALSE, FALSE, 4),
  ('TARJETA_CREDITO', 'Tarjeta de crédito',    FALSE, FALSE, 5),
  ('TRANSFERENCIA',   'Transferencia bancaria', FALSE, TRUE, 6);

INSERT INTO series_comprobante (serie, tipo_comprobante, ultimo_numero) VALUES
  ('B001', 'Boleta', 0),
  ('F001', 'Factura', 0);

-- ---------------------------------------------------------------------
-- Productos (precio con IGV, en la moneda indicada)
-- ---------------------------------------------------------------------
CREATE TEMP TABLE _productos (orden int, nombre text, categoria text, unidad text, moneda char(3),
                              precio numeric, costo numeric, stock int, icono text, activo bool);
INSERT INTO _productos VALUES
  ( 1, 'Taladro eléctrico 650W',            'Herramientas', 'Unidad (und)', 'PEN', 280.00, 190.00,  15, '🔧', TRUE),
  ( 2, 'Martillo de acero 16oz',            'Herramientas', 'Unidad (und)', 'PEN',  35.00,  20.00,  40, '🔨', TRUE),
  ( 3, 'Cemento Portland Tipo I',           'Construcción', 'Bolsas',       'PEN',  32.00,  24.00, 100, '🧱', TRUE),
  ( 4, 'Pintura blanca 1 galón',            'Pinturas',     'Galones',      'PEN',  85.00,  55.00,   8, '🎨', TRUE),
  ( 5, 'Tubo PVC 1/2 pulgada (3m)',         'Plomería',     'Metros (m)',   'PEN',  12.00,   7.50,  60, '🚰', TRUE),
  ( 6, 'Llave inglesa ajustable 10"',       'Herramientas', 'Unidad (und)', 'PEN',  48.00,  30.00,   4, '🛠️', TRUE),
  ( 7, 'Cable eléctrico 10m THW',           'Electricidad', 'Rollos',       'PEN',  55.00,  38.00,  25, '⚡', TRUE),
  ( 8, 'Clavos para madera 1 kg',           'Construcción', 'Kilos (kg)',   'PEN',  18.00,  11.00,   2, '📍', FALSE),
  ( 9, 'Cinta Aislante 20m',                'Electricidad', 'Unidad (und)', 'PEN',   8.50,   4.00,  45, '🔌', TRUE),
  (10, 'Brocha 3 pulgadas',                 'Pinturas',     'Unidad (und)', 'PEN',  15.00,   9.00,  18, '🖌️', TRUE),
  (11, 'Amoladora angular 4-1/2" 850W',     'Herramientas', 'Unidad (und)', 'USD',  89.90,  62.00,   6, '🪚', TRUE),
  (12, 'Juego de dados 1/2" 24 piezas',     'Herramientas', 'Cajas',        'USD',  45.00,  30.00,  10, '🧰', TRUE);

INSERT INTO productos (nombre, categoria_id, unidad_id, moneda, precio, costo, stock, icono, activo)
SELECT p.nombre, c.id, u.id, p.moneda, p.precio, p.costo, p.stock, p.icono, p.activo
FROM _productos p
JOIN categorias      c ON c.nombre = p.categoria
JOIN unidades_medida u ON u.nombre = p.unidad
ORDER BY p.orden;

-- Kardex: el stock inicial de cada producto queda como primer movimiento.
INSERT INTO movimientos_inventario (producto_id, fecha, tipo, cantidad, stock_resultante, costo_unitario, costo_promedio, observacion)
SELECT id, TIMESTAMPTZ '2026-10-31 08:00:00-05', 'INICIAL', stock, stock, costo, costo, 'Inventario inicial'
FROM productos WHERE stock > 0;

-- ---------------------------------------------------------------------
-- Promociones de ejemplo (vigentes desde hace 5 días durante un mes)
-- ---------------------------------------------------------------------
INSERT INTO promociones (nombre, tipo, producto_id, categoria_id, porcentaje, monto, lleva, paga, fecha_inicio, fecha_fin)
VALUES
  ('2x1 en Cinta Aislante', 'LLEVA_PAGA', (SELECT id FROM productos WHERE nombre = 'Cinta Aislante 20m'), NULL,
   NULL, NULL, 2, 1, current_date - 5, current_date + 25),
  ('10% en Pinturas', 'PORCENTAJE', NULL, (SELECT id FROM categorias WHERE nombre = 'Pinturas'),
   10, NULL, NULL, NULL, current_date - 5, current_date + 25),
  ('S/ 5 menos en Martillo', 'MONTO', (SELECT id FROM productos WHERE nombre = 'Martillo de acero 16oz'), NULL,
   NULL, 5.00, NULL, NULL, current_date - 5, current_date + 25);

-- ---------------------------------------------------------------------
-- Clientes
-- ---------------------------------------------------------------------
INSERT INTO clientes (tipo_doc, num_doc, nombre, telefono, direccion, email) VALUES
  ('DNI', '45892011',    'Carlos Pérez Morales',                     '987654321', 'Av. Próceres 123, Santa Anita',   'cperez@gmail.com'),
  ('RUC', '20601234567', 'Constructora Las Torres S.A.C.',           '014567890', 'Av. La Molina 450, Ate',          'contacto@lastorres.pe'),
  ('DNI', '71234567',    'María Torres Gómez',                       '912345678', 'Calle Los Pinos 789, La Molina',  'mtorres@hotmail.com'),
  ('RUC', '20109876543', 'Ferretería & Servicios El Roble E.I.R.L.', '944556677', 'Jr. Huánuco 542, Lima Cercado',   'ventas@elroble.pe');

-- ---------------------------------------------------------------------
-- Ventas históricas de ejemplo. No descuentan stock ni generan kardex: son
-- historial previo al inventario inicial. Si se anula una, el stock sí vuelve.
-- ---------------------------------------------------------------------
DO $$
DECLARE
  v_vendedor BIGINT := (SELECT id FROM usuarios WHERE email = 'vendedor@ferreteria.pe');
  v_venta    BIGINT;

BEGIN
  -- B001-1: efectivo con vuelto
  INSERT INTO ventas (serie, numero, tipo_comprobante, cliente_id, usuario_id, moneda, tipo_cambio,
                      subtotal, igv, total, vuelto, fecha)
  VALUES ('B001', 1, 'Boleta', (SELECT id FROM clientes WHERE num_doc = '45892011'), v_vendedor, 'PEN', 3.3750,
          563.56, 101.44, 665.00, 35.00, '2026-11-01 10:30:00-05')
  RETURNING id INTO v_venta;
  INSERT INTO venta_detalle (venta_id, producto_id, nombre_producto, unidad, cantidad, precio_unitario, importe)
  SELECT v_venta, p.id, p.nombre, u.nombre, d.q, d.pu, d.q * d.pu
  FROM (VALUES ('Taladro eléctrico 650W', 2, 280.00), ('Martillo de acero 16oz', 3, 35.00)) d(n, q, pu)
  JOIN productos p ON p.nombre = d.n JOIN unidades_medida u ON u.id = p.unidad_id;
  INSERT INTO venta_pago (venta_id, metodo_codigo, moneda, monto, monto_equivalente, monto_aplicado)
  VALUES (v_venta, 'EFECTIVO', 'PEN', 700.00, 700.00, 665.00);

  -- F001-1: Yape
  INSERT INTO ventas (serie, numero, tipo_comprobante, cliente_id, usuario_id, moneda, tipo_cambio,
                      subtotal, igv, total, fecha)
  VALUES ('F001', 1, 'Factura', (SELECT id FROM clientes WHERE num_doc = '20601234567'), v_vendedor, 'PEN', 3.3750,
          322.03, 57.97, 380.00, '2026-11-03 14:15:00-05')
  RETURNING id INTO v_venta;
  INSERT INTO venta_detalle (venta_id, producto_id, nombre_producto, unidad, cantidad, precio_unitario, importe)
  SELECT v_venta, p.id, p.nombre, u.nombre, d.q, d.pu, d.q * d.pu
  FROM (VALUES ('Pintura blanca 1 galón', 4, 85.00), ('Llave inglesa ajustable 10"', 1, 40.00)) d(n, q, pu)
  JOIN productos p ON p.nombre = d.n JOIN unidades_medida u ON u.id = p.unidad_id;
  INSERT INTO venta_pago (venta_id, metodo_codigo, moneda, monto, monto_equivalente, monto_aplicado, referencia)
  VALUES (v_venta, 'YAPE', 'PEN', 380.00, 380.00, 380.00, '00123456');

  -- F001-2: tarjeta de crédito
  INSERT INTO ventas (serie, numero, tipo_comprobante, cliente_id, usuario_id, moneda, tipo_cambio,
                      subtotal, igv, total, fecha)
  VALUES ('F001', 2, 'Factura', (SELECT id FROM clientes WHERE num_doc = '20109876543'), v_vendedor, 'PEN', 3.3750,
          813.56, 146.44, 960.00, '2026-11-05 11:00:00-05')
  RETURNING id INTO v_venta;
  INSERT INTO venta_detalle (venta_id, producto_id, nombre_producto, unidad, cantidad, precio_unitario, importe)
  SELECT v_venta, id, nombre, 'Bolsas', 30, 32.00, 960.00 FROM productos WHERE nombre = 'Cemento Portland Tipo I';
  INSERT INTO venta_pago (venta_id, metodo_codigo, moneda, monto, monto_equivalente, monto_aplicado)
  VALUES (v_venta, 'TARJETA_CREDITO', 'PEN', 960.00, 960.00, 960.00);

  -- B001-2: pago mixto (US$ 20 en efectivo + Yape)
  INSERT INTO ventas (serie, numero, tipo_comprobante, cliente_id, usuario_id, moneda, tipo_cambio,
                      subtotal, igv, total, fecha)
  VALUES ('B001', 2, 'Boleta', NULL, v_vendedor, 'PEN', 3.3750,
          118.64, 21.36, 140.00, '2026-11-08 17:45:00-05')
  RETURNING id INTO v_venta;
  INSERT INTO venta_detalle (venta_id, producto_id, nombre_producto, unidad, cantidad, precio_unitario, importe)
  SELECT v_venta, p.id, p.nombre, u.nombre, d.q, d.pu, d.q * d.pu
  FROM (VALUES ('Cable eléctrico 10m THW', 2, 55.00), ('Brocha 3 pulgadas', 2, 15.00)) d(n, q, pu)
  JOIN productos p ON p.nombre = d.n JOIN unidades_medida u ON u.id = p.unidad_id;
  INSERT INTO venta_pago (venta_id, metodo_codigo, moneda, monto, tipo_cambio, monto_equivalente, monto_aplicado)
  VALUES (v_venta, 'EFECTIVO', 'USD', 20.00, 3.3750, 67.50, 67.50),
         (v_venta, 'YAPE',     'PEN', 72.50, NULL,   72.50, 72.50);

  UPDATE series_comprobante SET ultimo_numero = 2 WHERE serie IN ('B001', 'F001');
END $$;
