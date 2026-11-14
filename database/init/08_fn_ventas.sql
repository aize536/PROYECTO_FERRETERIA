-- =====================================================================
-- Ventas: registro, consulta, historial y anulación
-- =====================================================================
-- El cálculo (conversión de moneda, promociones, IGV y pagos) lo hace el
-- backend con reglas probadas; estas funciones leen los datos que ese
-- cálculo necesita y guardan el resultado de forma atómica.
-- =====================================================================

-- Plazo para anular (SUNAT: la comunicación de baja se envía como máximo
-- 7 días calendario después de la emisión).
CREATE FUNCTION fn_plazo_anulacion_dias()
RETURNS integer LANGUAGE sql IMMUTABLE AS $$ SELECT 7 $$;

-- Productos del carrito. Con p_bloquear las filas quedan bloqueadas
-- (FOR UPDATE) hasta el final de la transacción, en orden de id, para que
-- dos cajas no vendan la misma unidad.
CREATE FUNCTION fn_venta_productos(p_ids bigint[], p_bloquear boolean)
RETURNS TABLE (id bigint, nombre text, unidad text, categoria_id smallint, moneda text,
               precio numeric, stock integer, activo boolean)
LANGUAGE plpgsql AS $$
BEGIN
  IF p_bloquear THEN
    RETURN QUERY
      SELECT p.id, p.nombre::text, u.nombre::text, p.categoria_id, p.moneda::text, p.precio, p.stock, p.activo
      FROM productos p JOIN unidades_medida u ON u.id = p.unidad_id
      WHERE p.id = ANY (p_ids) ORDER BY p.id
      FOR UPDATE OF p;
  ELSE
    RETURN QUERY
      SELECT p.id, p.nombre::text, u.nombre::text, p.categoria_id, p.moneda::text, p.precio, p.stock, p.activo
      FROM productos p JOIN unidades_medida u ON u.id = p.unidad_id
      WHERE p.id = ANY (p_ids) ORDER BY p.id;
  END IF;
END $$;

-- Guarda una venta ya calculada: correlativo, cabecera, detalle, pagos,
-- descuento de stock y kardex. Todo en la transacción del llamador.
-- p_lineas: [{"productoId","nombre","unidad","cantidad","precioUnitario","descuento","importe","promocionId","promocion"}]
-- p_pagos:  [{"metodo","moneda","monto","tipoCambio","equivalente","aplicado","referencia"}]
CREATE FUNCTION fn_venta_registrar(p_tipo_comprobante text, p_cliente_id bigint, p_usuario_id bigint,
                                   p_moneda text, p_tipo_cambio numeric, p_descuento numeric,
                                   p_subtotal numeric, p_igv numeric, p_total numeric, p_vuelto numeric,
                                   p_lineas jsonb, p_pagos jsonb)
RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE
  v_id     bigint;
  v_serie  varchar(4);
  v_numero integer;
  v_linea  record;
  v_restriccion text;
BEGIN
  UPDATE series_comprobante SET ultimo_numero = ultimo_numero + 1
   WHERE tipo_comprobante = p_tipo_comprobante
  RETURNING serie, ultimo_numero INTO v_serie, v_numero;
  IF NOT FOUND THEN
    PERFORM fn_error('FE400', 'Tipo de comprobante sin serie configurada');
  END IF;

  INSERT INTO ventas (serie, numero, tipo_comprobante, cliente_id, usuario_id, moneda, tipo_cambio,
                      descuento, subtotal, igv, total, vuelto)
  VALUES (v_serie, v_numero, p_tipo_comprobante, p_cliente_id, p_usuario_id, p_moneda, p_tipo_cambio,
          p_descuento, p_subtotal, p_igv, p_total, p_vuelto)
  RETURNING id INTO v_id;

  FOR v_linea IN
    SELECT * FROM jsonb_to_recordset(p_lineas)
             AS x("productoId" bigint, nombre text, unidad text, cantidad integer, "precioUnitario" numeric,
                  descuento numeric, importe numeric, "promocionId" bigint, promocion text)
    ORDER BY "productoId"
  LOOP
    INSERT INTO venta_detalle (venta_id, producto_id, promocion_id, nombre_producto, unidad, promocion,
                               cantidad, precio_unitario, descuento, importe)
    VALUES (v_id, v_linea."productoId", v_linea."promocionId", v_linea.nombre, v_linea.unidad,
            NULLIF(v_linea.promocion, ''), v_linea.cantidad, v_linea."precioUnitario",
            v_linea.descuento, v_linea.importe);

    UPDATE productos SET stock = stock - v_linea.cantidad, actualizado_en = now()
     WHERE id = v_linea."productoId";
    PERFORM fn_kardex_registrar(v_linea."productoId", 'VENTA', -v_linea.cantidad, NULL, v_id, NULL,
                                p_usuario_id, NULL);
  END LOOP;

  INSERT INTO venta_pago (venta_id, metodo_codigo, moneda, monto, tipo_cambio, monto_equivalente,
                          monto_aplicado, referencia)
  SELECT v_id, x.metodo, x.moneda, x.monto, x."tipoCambio", x.equivalente, x.aplicado, NULLIF(x.referencia, '')
  FROM jsonb_to_recordset(p_pagos)
       AS x(metodo text, moneda text, monto numeric, "tipoCambio" numeric, equivalente numeric,
            aplicado numeric, referencia text);

  RETURN v_id;
EXCEPTION
  -- productos.stock >= 0 is a safety net in case the stock changed meanwhile.
  WHEN check_violation THEN
    GET STACKED DIAGNOSTICS v_restriccion = CONSTRAINT_NAME;
    IF v_restriccion = 'productos_stock_check' THEN
      PERFORM fn_error('FE409', 'Stock insuficiente: otro usuario vendió el producto. Revise el carrito.');
    END IF;
    RAISE;
END $$;

-- Cabecera de un comprobante (con datos del cliente y de la anulación).
CREATE FUNCTION fn_venta_obtener(p_id bigint)
RETURNS TABLE (id bigint, serie text, numero integer, tipo_comprobante text, fecha timestamptz,
               vendedor text, moneda text, tipo_cambio numeric, descuento numeric, subtotal numeric,
               igv numeric, total numeric, vuelto numeric, estado text,
               cliente_tipo_doc text, cliente_num_doc text, cliente_nombre text, cliente_direccion text,
               anulada_en timestamptz, anulada_por text, motivo_anulacion text)
LANGUAGE sql STABLE AS $$
  SELECT v.id, v.serie::text, v.numero, v.tipo_comprobante::text, v.fecha, u.nombre::text, v.moneda::text,
         v.tipo_cambio, v.descuento, v.subtotal, v.igv, v.total, v.vuelto, v.estado::text,
         c.tipo_doc::text, c.num_doc::text, c.nombre::text, c.direccion::text,
         v.anulada_en, ua.nombre::text, v.motivo_anulacion::text
  FROM ventas v
  JOIN usuarios u       ON u.id = v.usuario_id
  LEFT JOIN usuarios ua ON ua.id = v.anulada_por
  LEFT JOIN clientes c  ON c.id = v.cliente_id
  WHERE v.id = p_id;
$$;

CREATE FUNCTION fn_venta_detalle(p_id bigint)
RETURNS TABLE (producto_id bigint, nombre text, unidad text, cantidad integer, precio_unitario numeric,
               descuento numeric, importe numeric, promocion_id bigint, promocion text)
LANGUAGE sql STABLE AS $$
  SELECT d.producto_id, d.nombre_producto::text, d.unidad::text, d.cantidad, d.precio_unitario,
         d.descuento, d.importe, d.promocion_id, COALESCE(d.promocion, '')::text
  FROM venta_detalle d WHERE d.venta_id = p_id ORDER BY d.id;
$$;

CREATE FUNCTION fn_venta_pagos(p_id bigint)
RETURNS TABLE (metodo text, moneda text, monto numeric, equivalente numeric, referencia text)
LANGUAGE sql STABLE AS $$
  SELECT m.nombre::text, p.moneda::text, p.monto, p.monto_equivalente, COALESCE(p.referencia, '')::text
  FROM venta_pago p JOIN metodos_pago m ON m.codigo = p.metodo_codigo
  WHERE p.venta_id = p_id ORDER BY p.id;
$$;

-- Historial de ventas con filtros (estado: 'Pagada', 'Anulada' o NULL = todas;
-- búsqueda por número de comprobante, cliente o documento).
CREATE FUNCTION fn_ventas_listar(p_desde date, p_hasta date, p_estado text, p_busqueda text)
RETURNS TABLE (id bigint, comprobante text, tipo_comprobante text, fecha timestamptz, cliente text,
               vendedor text, moneda text, total numeric, total_soles numeric, estado text, anulable boolean)
LANGUAGE sql STABLE AS $$
  SELECT v.id, v.serie || '-' || lpad(v.numero::text, 8, '0'), v.tipo_comprobante::text, v.fecha,
         COALESCE(c.nombre || ' (' || c.tipo_doc || ': ' || c.num_doc || ')', 'Público General'),
         u.nombre::text, v.moneda::text, v.total, fn_a_soles(v.total, v.moneda, v.tipo_cambio), v.estado::text,
         v.estado = 'Pagada'
           AND (v.fecha AT TIME ZONE 'America/Lima')::date >= fn_hoy_lima() - fn_plazo_anulacion_dias()
  FROM ventas v
  JOIN usuarios u      ON u.id = v.usuario_id
  LEFT JOIN clientes c ON c.id = v.cliente_id
  WHERE v.fecha >= fn_inicio_dia_lima(p_desde) AND v.fecha < fn_inicio_dia_lima(p_hasta + 1)
    AND (p_estado IS NULL OR v.estado = p_estado)
    AND (COALESCE(trim(p_busqueda), '') = ''
         OR (v.serie || '-' || lpad(v.numero::text, 8, '0')) ILIKE '%' || trim(p_busqueda) || '%'
         OR c.nombre ILIKE '%' || trim(p_busqueda) || '%'
         OR c.num_doc LIKE '%' || trim(p_busqueda) || '%')
  ORDER BY v.fecha DESC;
$$;

-- Anula una venta: la marca como Anulada (no la borra), guarda quién,
-- cuándo y por qué, y DEVUELVE AL STOCK las cantidades vendidas (kardex
-- ANULACION). Las ventas anuladas no cuentan en reportes ni dashboard.
CREATE FUNCTION fn_venta_anular(p_id bigint, p_usuario_id bigint, p_motivo text)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  v_venta ventas%ROWTYPE;
  v_linea record;
BEGIN
  IF length(trim(COALESCE(p_motivo, ''))) < 5 THEN
    PERFORM fn_error('FE400', 'Indique el motivo de la anulación (mínimo 5 caracteres)');
  END IF;

  SELECT * INTO v_venta FROM ventas WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM fn_error('FE404', 'Comprobante no encontrado');
  END IF;
  IF v_venta.estado = 'Anulada' THEN
    PERFORM fn_error('FE409', 'El comprobante ya está anulado');
  END IF;
  IF (v_venta.fecha AT TIME ZONE 'America/Lima')::date < fn_hoy_lima() - fn_plazo_anulacion_dias() THEN
    PERFORM fn_error('FE400', format('Solo se pueden anular comprobantes de los últimos %s días (plazo de SUNAT para la comunicación de baja). Para uno anterior corresponde una nota de crédito.',
                                     fn_plazo_anulacion_dias()));
  END IF;

  UPDATE ventas
     SET estado = 'Anulada', anulada_en = now(), anulada_por = p_usuario_id, motivo_anulacion = trim(p_motivo)
   WHERE id = p_id;

  -- Return the stock, one movement per product, locking in id order.
  FOR v_linea IN
    SELECT d.producto_id, sum(d.cantidad)::integer AS cantidad
    FROM venta_detalle d WHERE d.venta_id = p_id
    GROUP BY d.producto_id ORDER BY d.producto_id
  LOOP
    UPDATE productos SET stock = stock + v_linea.cantidad, actualizado_en = now() WHERE id = v_linea.producto_id;
    PERFORM fn_kardex_registrar(v_linea.producto_id, 'ANULACION', v_linea.cantidad, NULL, p_id, NULL,
                                p_usuario_id, 'Anulación: ' || trim(p_motivo));
  END LOOP;
END $$;
