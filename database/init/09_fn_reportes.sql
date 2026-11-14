-- =====================================================================
-- Reportes y dashboard. Todos los importes se devuelven EN SOLES:
-- las ventas en dólares se convierten con el tipo de cambio de cada venta.
-- Las ventas anuladas no se cuentan.
-- =====================================================================

-- Registro de ventas pagadas de un rango de fechas (días de Lima).
CREATE FUNCTION fn_reporte_ventas(p_desde date, p_hasta date)
RETURNS TABLE (id bigint, comprobante text, tipo_comprobante text, fecha timestamptz, cliente text,
               vendedor text, pagos text, moneda text, tipo_cambio numeric, descuento numeric,
               total numeric, igv_soles numeric, total_soles numeric)
LANGUAGE sql STABLE AS $$
  SELECT v.id, v.serie || '-' || lpad(v.numero::text, 8, '0'), v.tipo_comprobante::text, v.fecha,
         COALESCE(c.nombre || ' (' || c.tipo_doc || ': ' || c.num_doc || ')', 'Público General'),
         u.nombre::text,
         COALESCE((SELECT string_agg(m.nombre || CASE WHEN p.moneda <> v.moneda THEN ' (' || p.moneda || ')' ELSE '' END,
                                     ' + ' ORDER BY p.id)
                     FROM venta_pago p JOIN metodos_pago m ON m.codigo = p.metodo_codigo
                    WHERE p.venta_id = v.id), ''),
         v.moneda::text, v.tipo_cambio, v.descuento, v.total,
         fn_a_soles(v.igv, v.moneda, v.tipo_cambio), fn_a_soles(v.total, v.moneda, v.tipo_cambio)
  FROM ventas v
  JOIN usuarios u      ON u.id = v.usuario_id
  LEFT JOIN clientes c ON c.id = v.cliente_id
  WHERE v.estado = 'Pagada'
    AND v.fecha >= fn_inicio_dia_lima(p_desde) AND v.fecha < fn_inicio_dia_lima(p_hasta + 1)
  ORDER BY v.fecha DESC;
$$;

-- Cobrado por método de pago (monto aplicado = sin el vuelto), en soles.
CREATE FUNCTION fn_reporte_por_metodo(p_desde date, p_hasta date)
RETURNS TABLE (codigo text, nombre text, total numeric)
LANGUAGE sql STABLE AS $$
  SELECT m.codigo::text, m.nombre::text, COALESCE(sum(fn_a_soles(p.monto_aplicado, v.moneda, v.tipo_cambio)), 0)
  FROM metodos_pago m
  LEFT JOIN (venta_pago p
             JOIN ventas v ON v.id = p.venta_id
                          AND v.estado = 'Pagada'
                          AND v.fecha >= fn_inicio_dia_lima(p_desde)
                          AND v.fecha <  fn_inicio_dia_lima(p_hasta + 1))
         ON p.metodo_codigo = m.codigo
  GROUP BY m.codigo, m.nombre, m.orden
  ORDER BY m.orden;
$$;

-- Valorización del inventario en soles (productos en dólares al T.C. vigente).
CREATE FUNCTION fn_reporte_inventario()
RETURNS TABLE (valor_venta numeric, valor_costo numeric, total_unidades bigint)
LANGUAGE sql STABLE AS $$
  WITH tc AS (SELECT COALESCE((SELECT venta FROM fn_tipo_cambio_vigente()), 0) AS venta)
  SELECT COALESCE(round(sum(p.precio * p.stock * CASE WHEN p.moneda = 'USD' THEN tc.venta ELSE 1 END), 2), 0),
         COALESCE(round(sum(p.costo  * p.stock * CASE WHEN p.moneda = 'USD' THEN tc.venta ELSE 1 END), 2), 0),
         COALESCE(sum(p.stock), 0)::bigint
  FROM productos p CROSS JOIN tc;
$$;

-- Productos en o por debajo de su stock mínimo, con una reposición sugerida
-- (llevar el stock a 4 veces el mínimo).
CREATE FUNCTION fn_reporte_stock_critico()
RETURNS TABLE (id bigint, nombre text, icono text, categoria text, unidad text, abreviatura text,
               stock integer, stock_minimo integer, sugerido integer)
LANGUAGE sql STABLE AS $$
  SELECT p.id, p.nombre::text, p.icono::text, c.nombre::text, u.nombre::text, u.abreviatura::text,
         p.stock, p.stock_minimo, GREATEST(p.stock_minimo * 4 - p.stock, 1)
  FROM productos p
  JOIN categorias c      ON c.id = p.categoria_id
  JOIN unidades_medida u ON u.id = p.unidad_id
  WHERE p.stock <= p.stock_minimo
  ORDER BY p.stock, p.nombre;
$$;

CREATE FUNCTION fn_reporte_top_productos(p_desde date, p_hasta date, p_limite integer)
RETURNS TABLE (nombre text, unidad text, cantidad bigint, total numeric)
LANGUAGE sql STABLE AS $$
  SELECT d.nombre_producto::text, d.unidad::text, sum(d.cantidad)::bigint,
         sum(fn_a_soles(d.importe, v.moneda, v.tipo_cambio))
  FROM venta_detalle d JOIN ventas v ON v.id = d.venta_id
  WHERE v.estado = 'Pagada'
    AND v.fecha >= fn_inicio_dia_lima(p_desde) AND v.fecha < fn_inicio_dia_lima(p_hasta + 1)
  GROUP BY d.producto_id, d.nombre_producto, d.unidad
  ORDER BY 3 DESC, 4 DESC
  LIMIT p_limite;
$$;

CREATE FUNCTION fn_reporte_top_clientes(p_desde date, p_hasta date, p_limite integer)
RETURNS TABLE (nombre text, tipo_doc text, num_doc text, compras bigint, total numeric)
LANGUAGE sql STABLE AS $$
  SELECT c.nombre::text, c.tipo_doc::text, c.num_doc::text, count(*)::bigint,
         sum(fn_a_soles(v.total, v.moneda, v.tipo_cambio))
  FROM ventas v JOIN clientes c ON c.id = v.cliente_id
  WHERE v.estado = 'Pagada'
    AND v.fecha >= fn_inicio_dia_lima(p_desde) AND v.fecha < fn_inicio_dia_lima(p_hasta + 1)
  GROUP BY c.id
  ORDER BY 5 DESC
  LIMIT p_limite;
$$;

-- ---------------------------------------------------------------------
-- Dashboard
-- ---------------------------------------------------------------------

-- Ventas de hoy de toda la tienda y del usuario indicado.
CREATE FUNCTION fn_dashboard_hoy(p_usuario_id bigint)
RETURNS TABLE (ventas bigint, total numeric, mis_ventas bigint, mis_total numeric)
LANGUAGE sql STABLE AS $$
  SELECT count(*), COALESCE(sum(fn_a_soles(v.total, v.moneda, v.tipo_cambio)), 0),
         count(*) FILTER (WHERE v.usuario_id = p_usuario_id),
         COALESCE(sum(fn_a_soles(v.total, v.moneda, v.tipo_cambio)) FILTER (WHERE v.usuario_id = p_usuario_id), 0)
  FROM ventas v
  WHERE v.estado = 'Pagada'
    AND v.fecha >= fn_inicio_dia_lima(fn_hoy_lima()) AND v.fecha < fn_inicio_dia_lima(fn_hoy_lima() + 1);
$$;

-- Total vendido por día en los últimos p_dias días (incluye hoy y días sin ventas).
CREATE FUNCTION fn_dashboard_por_dia(p_dias integer)
RETURNS TABLE (fecha text, ventas bigint, total numeric)
LANGUAGE sql STABLE AS $$
  SELECT d::date::text, count(v.id), COALESCE(sum(fn_a_soles(v.total, v.moneda, v.tipo_cambio)), 0)
  FROM generate_series(fn_hoy_lima() - (p_dias - 1), fn_hoy_lima(), interval '1 day') AS d
  LEFT JOIN ventas v ON v.estado = 'Pagada'
                    AND (v.fecha AT TIME ZONE 'America/Lima')::date = d::date
  GROUP BY d ORDER BY d;
$$;

CREATE FUNCTION fn_dashboard_alertas()
RETURNS TABLE (stock_critico bigint, promociones_vigentes bigint)
LANGUAGE sql STABLE AS $$
  SELECT (SELECT count(*) FROM productos WHERE stock <= stock_minimo),
         (SELECT count(*) FROM promociones pr WHERE fn_promocion_vigente(pr));
$$;
