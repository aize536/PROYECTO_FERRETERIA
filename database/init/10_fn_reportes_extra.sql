-- =====================================================================
-- Reportes analíticos (ventas por producto, categoría, vendedor y día;
-- anuladas; inventario valorizado; descuentos por promoción).
-- Igual que 09_fn_reportes.sql: importes EN SOLES (las ventas en dólares
-- con el tipo de cambio de cada venta) y rangos en días de Lima.
-- Se pueden volver a ejecutar sobre una base existente (CREATE OR REPLACE).
-- =====================================================================

-- Tipo de cambio (venta) vigente, o 0 si no hay ninguno registrado.
CREATE OR REPLACE FUNCTION fn_tc_venta_vigente()
RETURNS numeric LANGUAGE sql STABLE AS $$
  SELECT COALESCE((SELECT venta FROM fn_tipo_cambio_vigente()), 0);
$$;

-- Líneas vendidas (ventas pagadas) del rango, con importes y costo en soles.
-- Costo de la línea: el costo promedio que registró el kardex al vender; si la
-- venta no tiene movimiento (p. ej. datos cargados a mano), el costo actual del
-- producto. El costo está en la moneda del producto: los productos en dólares
-- se pasan a soles con el T.C. de la venta (o el vigente si no lo tiene).
CREATE OR REPLACE FUNCTION fn_lineas_vendidas(p_desde date, p_hasta date)
RETURNS TABLE (venta_id bigint, producto_id bigint, nombre text, unidad text, categoria text,
               promocion_id bigint, promocion text, cantidad integer, bruto numeric,
               descuento numeric, importe numeric, costo numeric)
LANGUAGE sql STABLE AS $$
  SELECT v.id, d.producto_id, d.nombre_producto::text, d.unidad::text, c.nombre::text,
         d.promocion_id, d.promocion::text, d.cantidad,
         fn_a_soles(d.cantidad * d.precio_unitario, v.moneda, v.tipo_cambio),
         fn_a_soles(d.descuento, v.moneda, v.tipo_cambio),
         fn_a_soles(d.importe, v.moneda, v.tipo_cambio),
         round(d.cantidad
               * COALESCE((SELECT m.costo_promedio FROM movimientos_inventario m
                            WHERE m.venta_id = v.id AND m.producto_id = d.producto_id AND m.tipo = 'VENTA'
                            ORDER BY m.id LIMIT 1), p.costo)
               * CASE WHEN p.moneda = 'USD' THEN COALESCE(v.tipo_cambio, fn_tc_venta_vigente()) ELSE 1 END, 2)
  FROM venta_detalle d
  JOIN ventas v     ON v.id = d.venta_id
  JOIN productos p  ON p.id = d.producto_id
  JOIN categorias c ON c.id = p.categoria_id
  WHERE v.estado = 'Pagada'
    AND v.fecha >= fn_inicio_dia_lima(p_desde) AND v.fecha < fn_inicio_dia_lima(p_hasta + 1);
$$;

-- Ventas por producto con utilidad bruta. La venta neta es el importe sin
-- IGV (18 %); el costo se toma sin IGV.
CREATE OR REPLACE FUNCTION fn_reporte_ventas_producto(p_desde date, p_hasta date)
RETURNS TABLE (producto_id bigint, nombre text, categoria text, unidad text, comprobantes bigint,
               cantidad bigint, bruto numeric, descuento numeric, importe numeric, venta_neta numeric,
               costo numeric, utilidad numeric, margen numeric)
LANGUAGE sql STABLE AS $$
  WITH g AS (
    SELECT l.producto_id, max(l.nombre) AS nombre, max(l.categoria) AS categoria, max(l.unidad) AS unidad,
           count(DISTINCT l.venta_id) AS comprobantes, sum(l.cantidad)::bigint AS cantidad,
           sum(l.bruto) AS bruto, sum(l.descuento) AS descuento, sum(l.importe) AS importe,
           round(sum(l.importe) / 1.18, 2) AS venta_neta, sum(l.costo) AS costo
    FROM fn_lineas_vendidas(p_desde, p_hasta) l
    GROUP BY l.producto_id
  )
  SELECT g.producto_id, g.nombre, g.categoria, g.unidad, g.comprobantes, g.cantidad, g.bruto, g.descuento,
         g.importe, g.venta_neta, g.costo, g.venta_neta - g.costo,
         CASE WHEN g.venta_neta > 0 THEN round((g.venta_neta - g.costo) * 100 / g.venta_neta, 2) ELSE 0 END
  FROM g
  ORDER BY g.importe DESC, g.nombre;
$$;

-- Ventas por categoría con su participación en el total del rango.
CREATE OR REPLACE FUNCTION fn_reporte_ventas_categoria(p_desde date, p_hasta date)
RETURNS TABLE (categoria text, productos bigint, cantidad bigint, descuento numeric, importe numeric,
               utilidad numeric, participacion numeric)
LANGUAGE sql STABLE AS $$
  WITH g AS (
    SELECT l.categoria, count(DISTINCT l.producto_id) AS productos, sum(l.cantidad)::bigint AS cantidad,
           sum(l.descuento) AS descuento, sum(l.importe) AS importe,
           round(sum(l.importe) / 1.18, 2) - sum(l.costo) AS utilidad
    FROM fn_lineas_vendidas(p_desde, p_hasta) l
    GROUP BY l.categoria
  )
  SELECT g.categoria, g.productos, g.cantidad, g.descuento, g.importe, g.utilidad,
         CASE WHEN sum(g.importe) OVER () > 0 THEN round(g.importe * 100 / sum(g.importe) OVER (), 2) ELSE 0 END
  FROM g
  ORDER BY g.importe DESC, g.categoria;
$$;

-- Ventas por vendedor: comprobantes pagados del rango y los que se anularon.
CREATE OR REPLACE FUNCTION fn_reporte_ventas_vendedor(p_desde date, p_hasta date)
RETURNS TABLE (vendedor text, comprobantes bigint, boletas bigint, facturas bigint, total numeric,
               ticket_promedio numeric, anuladas bigint, total_anulado numeric)
LANGUAGE sql STABLE AS $$
  SELECT u.nombre::text,
         count(*) FILTER (WHERE v.estado = 'Pagada'),
         count(*) FILTER (WHERE v.estado = 'Pagada' AND v.tipo_comprobante = 'Boleta'),
         count(*) FILTER (WHERE v.estado = 'Pagada' AND v.tipo_comprobante = 'Factura'),
         COALESCE(sum(fn_a_soles(v.total, v.moneda, v.tipo_cambio)) FILTER (WHERE v.estado = 'Pagada'), 0),
         COALESCE(round(avg(fn_a_soles(v.total, v.moneda, v.tipo_cambio)) FILTER (WHERE v.estado = 'Pagada'), 2), 0),
         count(*) FILTER (WHERE v.estado = 'Anulada'),
         COALESCE(sum(fn_a_soles(v.total, v.moneda, v.tipo_cambio)) FILTER (WHERE v.estado = 'Anulada'), 0)
  FROM ventas v JOIN usuarios u ON u.id = v.usuario_id
  WHERE v.fecha >= fn_inicio_dia_lima(p_desde) AND v.fecha < fn_inicio_dia_lima(p_hasta + 1)
  GROUP BY u.id, u.nombre
  ORDER BY 5 DESC, 1;
$$;

-- Resumen día por día del rango (incluye los días sin ventas).
CREATE OR REPLACE FUNCTION fn_reporte_ventas_diarias(p_desde date, p_hasta date)
RETURNS TABLE (fecha text, comprobantes bigint, boletas bigint, facturas bigint, descuento numeric,
               subtotal numeric, igv numeric, total numeric)
LANGUAGE sql STABLE AS $$
  SELECT d::date::text, count(v.id),
         count(v.id) FILTER (WHERE v.tipo_comprobante = 'Boleta'),
         count(v.id) FILTER (WHERE v.tipo_comprobante = 'Factura'),
         COALESCE(sum(fn_a_soles(v.descuento, v.moneda, v.tipo_cambio)), 0),
         COALESCE(sum(fn_a_soles(v.subtotal, v.moneda, v.tipo_cambio)), 0),
         COALESCE(sum(fn_a_soles(v.igv, v.moneda, v.tipo_cambio)), 0),
         COALESCE(sum(fn_a_soles(v.total, v.moneda, v.tipo_cambio)), 0)
  FROM generate_series(p_desde, p_hasta, interval '1 day') AS d
  LEFT JOIN ventas v ON v.estado = 'Pagada'
                    AND v.fecha >= fn_inicio_dia_lima(d::date) AND v.fecha < fn_inicio_dia_lima(d::date + 1)
  GROUP BY d ORDER BY d;
$$;

-- Comprobantes anulados en el rango (por fecha de anulación).
CREATE OR REPLACE FUNCTION fn_reporte_ventas_anuladas(p_desde date, p_hasta date)
RETURNS TABLE (id bigint, comprobante text, tipo_comprobante text, fecha timestamptz, cliente text,
               vendedor text, moneda text, total numeric, total_soles numeric, anulada_en timestamptz,
               anulada_por text, motivo text)
LANGUAGE sql STABLE AS $$
  SELECT v.id, v.serie || '-' || lpad(v.numero::text, 8, '0'), v.tipo_comprobante::text, v.fecha,
         COALESCE(c.nombre::text, 'Público General'), u.nombre::text, v.moneda::text, v.total,
         fn_a_soles(v.total, v.moneda, v.tipo_cambio), v.anulada_en, a.nombre::text, v.motivo_anulacion::text
  FROM ventas v
  JOIN usuarios u      ON u.id = v.usuario_id
  JOIN usuarios a      ON a.id = v.anulada_por
  LEFT JOIN clientes c ON c.id = v.cliente_id
  WHERE v.estado = 'Anulada'
    AND v.anulada_en >= fn_inicio_dia_lima(p_desde) AND v.anulada_en < fn_inicio_dia_lima(p_hasta + 1)
  ORDER BY v.anulada_en DESC;
$$;

-- Inventario valorizado: todos los productos, en soles (dólares al T.C. vigente).
CREATE OR REPLACE FUNCTION fn_reporte_inventario_valorizado()
RETURNS TABLE (id bigint, nombre text, categoria text, unidad text, moneda text, activo boolean,
               stock integer, stock_minimo integer, costo numeric, precio numeric,
               valor_costo numeric, valor_venta numeric)
LANGUAGE sql STABLE AS $$
  SELECT p.id, p.nombre::text, c.nombre::text, u.nombre::text, p.moneda::text, p.activo,
         p.stock, p.stock_minimo, p.costo, p.precio,
         round(p.costo  * p.stock * CASE WHEN p.moneda = 'USD' THEN fn_tc_venta_vigente() ELSE 1 END, 2),
         round(p.precio * p.stock * CASE WHEN p.moneda = 'USD' THEN fn_tc_venta_vigente() ELSE 1 END, 2)
  FROM productos p
  JOIN categorias c      ON c.id = p.categoria_id
  JOIN unidades_medida u ON u.id = p.unidad_id
  ORDER BY c.nombre, p.nombre;
$$;

-- Descuentos otorgados por cada promoción en el rango.
CREATE OR REPLACE FUNCTION fn_reporte_descuentos_promocion(p_desde date, p_hasta date)
RETURNS TABLE (promocion text, tipo text, comprobantes bigint, cantidad bigint, bruto numeric,
               descuento numeric, importe numeric)
LANGUAGE sql STABLE AS $$
  SELECT COALESCE(pr.nombre::text, max(l.promocion)), COALESCE(pr.tipo::text, ''),
         count(DISTINCT l.venta_id), sum(l.cantidad)::bigint,
         sum(l.bruto), sum(l.descuento), sum(l.importe)
  FROM fn_lineas_vendidas(p_desde, p_hasta) l
  LEFT JOIN promociones pr ON pr.id = l.promocion_id
  WHERE l.descuento > 0
  GROUP BY l.promocion_id, pr.nombre, pr.tipo,
           CASE WHEN l.promocion_id IS NULL THEN l.promocion END
  ORDER BY 6 DESC;
$$;
