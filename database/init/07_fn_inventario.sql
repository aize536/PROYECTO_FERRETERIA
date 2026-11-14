-- =====================================================================
-- Inventario: ingresos de mercadería (lotes) y kardex
-- =====================================================================

-- Registra un ingreso de mercadería. Por cada línea (lote):
--   * suma la cantidad al stock,
--   * recalcula el COSTO PROMEDIO PONDERADO:
--       (stock_actual × costo_actual + cantidad × costo_lote) / (stock_actual + cantidad)
--   * si viene "precioVentaNuevo", actualiza el precio de venta,
--   * deja constancia en el historial de precios y en el kardex.
-- p_lineas: [{"productoId":1,"cantidad":10,"costoUnitario":200.00,"lote":"L-01","precioVentaNuevo":300.00}]
CREATE FUNCTION fn_ingreso_registrar(p_proveedor text, p_documento text, p_observacion text,
                                     p_usuario_id bigint, p_lineas jsonb)
RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE
  v_id    bigint;
  v_linea record;
  v_prod  productos%ROWTYPE;
  v_costo numeric(12,2);
BEGIN
  IF jsonb_typeof(p_lineas) IS DISTINCT FROM 'array' OR jsonb_array_length(p_lineas) = 0 THEN
    PERFORM fn_error('FE400', 'El ingreso debe tener al menos un producto');
  END IF;

  INSERT INTO ingresos (proveedor, documento, observacion, usuario_id)
  VALUES (trim(p_proveedor), NULLIF(trim(p_documento), ''), NULLIF(trim(p_observacion), ''), p_usuario_id)
  RETURNING id INTO v_id;

  -- Ordered by product so concurrent operations lock rows in the same order.
  FOR v_linea IN
    SELECT * FROM jsonb_to_recordset(p_lineas)
             AS x("productoId" bigint, cantidad integer, "costoUnitario" numeric, lote text, "precioVentaNuevo" numeric)
    ORDER BY "productoId"
  LOOP
    IF v_linea.cantidad IS NULL OR v_linea.cantidad <= 0 THEN
      PERFORM fn_error('FE400', 'Cada lote debe tener una cantidad mayor a cero');
    END IF;
    IF v_linea."costoUnitario" IS NULL OR v_linea."costoUnitario" < 0 THEN
      PERFORM fn_error('FE400', 'El costo unitario no puede ser negativo');
    END IF;
    IF v_linea."precioVentaNuevo" IS NOT NULL AND v_linea."precioVentaNuevo" <= 0 THEN
      PERFORM fn_error('FE400', 'El nuevo precio de venta debe ser mayor a cero');
    END IF;

    SELECT * INTO v_prod FROM productos WHERE id = v_linea."productoId" FOR UPDATE;
    IF NOT FOUND THEN
      PERFORM fn_error('FE400', format('El producto #%s no existe', v_linea."productoId"));
    END IF;

    v_costo := CASE WHEN v_prod.stock = 0 THEN v_linea."costoUnitario"
                    ELSE round((v_prod.stock * v_prod.costo + v_linea.cantidad * v_linea."costoUnitario")
                               / (v_prod.stock + v_linea.cantidad), 2)
               END;

    UPDATE productos
       SET stock = stock + v_linea.cantidad, costo = v_costo,
           precio = COALESCE(v_linea."precioVentaNuevo", precio), actualizado_en = now()
     WHERE id = v_prod.id;

    INSERT INTO ingreso_detalle (ingreso_id, producto_id, lote, cantidad, costo_unitario, costo_promedio, precio_venta_nuevo)
    VALUES (v_id, v_prod.id, NULLIF(trim(v_linea.lote), ''), v_linea.cantidad, v_linea."costoUnitario",
            v_costo, v_linea."precioVentaNuevo");

    IF v_costo <> v_prod.costo OR COALESCE(v_linea."precioVentaNuevo", v_prod.precio) <> v_prod.precio THEN
      INSERT INTO historial_precios (producto_id, precio_anterior, precio_nuevo, costo_anterior, costo_nuevo, motivo, usuario_id)
      VALUES (v_prod.id, v_prod.precio, COALESCE(v_linea."precioVentaNuevo", v_prod.precio), v_prod.costo, v_costo,
              format('Ingreso #%s', v_id), p_usuario_id);
    END IF;

    PERFORM fn_kardex_registrar(v_prod.id, 'INGRESO', v_linea.cantidad, v_linea."costoUnitario", NULL, v_id,
                                p_usuario_id, format('Ingreso #%s', v_id) || COALESCE(' · lote ' || NULLIF(trim(v_linea.lote), ''), ''));
  END LOOP;

  RETURN v_id;
END $$;

-- Ingresos de un rango de fechas con un resumen de sus productos.
CREATE FUNCTION fn_ingresos_listar(p_desde date, p_hasta date)
RETURNS TABLE (id bigint, fecha timestamptz, proveedor text, documento text, observacion text,
               usuario text, productos text, unidades bigint)
LANGUAGE sql STABLE AS $$
  SELECT i.id, i.fecha, i.proveedor::text, COALESCE(i.documento, '')::text, COALESCE(i.observacion, '')::text,
         u.nombre::text,
         (SELECT string_agg(p.nombre || ' ×' || d.cantidad, ', ' ORDER BY d.id)
            FROM ingreso_detalle d JOIN productos p ON p.id = d.producto_id WHERE d.ingreso_id = i.id),
         (SELECT COALESCE(sum(d.cantidad), 0) FROM ingreso_detalle d WHERE d.ingreso_id = i.id)
  FROM ingresos i JOIN usuarios u ON u.id = i.usuario_id
  WHERE i.fecha >= fn_inicio_dia_lima(p_desde) AND i.fecha < fn_inicio_dia_lima(p_hasta + 1)
  ORDER BY i.fecha DESC;
$$;

-- Kardex de un producto: todas sus entradas y salidas, de la más reciente a la más antigua.
CREATE FUNCTION fn_kardex_producto(p_producto_id bigint)
RETURNS TABLE (fecha timestamptz, tipo text, cantidad integer, stock_resultante integer,
               costo_unitario numeric, costo_promedio numeric, referencia text, usuario text, observacion text)
LANGUAGE sql STABLE AS $$
  SELECT m.fecha, m.tipo::text, m.cantidad, m.stock_resultante, m.costo_unitario, m.costo_promedio,
         CASE
           WHEN m.venta_id IS NOT NULL THEN v.serie || '-' || lpad(v.numero::text, 8, '0')
           WHEN m.ingreso_id IS NOT NULL THEN 'Ingreso #' || m.ingreso_id || COALESCE(' · ' || i.documento, '')
           ELSE ''
         END,
         COALESCE(u.nombre, '—')::text, COALESCE(m.observacion, '')::text
  FROM movimientos_inventario m
  LEFT JOIN ventas v   ON v.id = m.venta_id
  LEFT JOIN ingresos i ON i.id = m.ingreso_id
  LEFT JOIN usuarios u ON u.id = m.usuario_id
  WHERE m.producto_id = p_producto_id
  ORDER BY m.fecha DESC, m.id DESC;
$$;
