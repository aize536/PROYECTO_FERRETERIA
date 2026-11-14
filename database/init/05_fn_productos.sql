-- =====================================================================
-- Productos, historial de precios y promociones
-- =====================================================================

-- Registra un movimiento de kardex. Se llama DESPUÉS de actualizar el
-- stock del producto: guarda el stock y el costo promedio resultantes.
CREATE FUNCTION fn_kardex_registrar(p_producto_id bigint, p_tipo text, p_cantidad integer,
                                    p_costo_unitario numeric, p_venta_id bigint, p_ingreso_id bigint,
                                    p_usuario_id bigint, p_observacion text)
RETURNS void LANGUAGE sql AS $$
  INSERT INTO movimientos_inventario (producto_id, tipo, cantidad, stock_resultante, costo_unitario,
                                      costo_promedio, venta_id, ingreso_id, usuario_id, observacion)
  SELECT p.id, p_tipo, p_cantidad, p.stock, p_costo_unitario, p.costo,
         p_venta_id, p_ingreso_id, p_usuario_id, p_observacion
  FROM productos p WHERE p.id = p_producto_id;
$$;

-- Productos (todos, o uno si se indica p_id).
CREATE FUNCTION fn_productos_listar(p_id bigint DEFAULT NULL)
RETURNS TABLE (id bigint, nombre text, categoria_id smallint, categoria text, unidad_id smallint,
               unidad text, abreviatura text, moneda text, precio numeric, costo numeric,
               stock integer, stock_minimo integer, icono text, activo boolean)
LANGUAGE sql STABLE AS $$
  SELECT p.id, p.nombre::text, p.categoria_id, c.nombre::text, p.unidad_id, u.nombre::text,
         u.abreviatura::text, p.moneda::text, p.precio, p.costo, p.stock, p.stock_minimo,
         p.icono::text, p.activo
  FROM productos p
  JOIN categorias c      ON c.id = p.categoria_id
  JOIN unidades_medida u ON u.id = p.unidad_id
  WHERE p_id IS NULL OR p.id = p_id
  ORDER BY p.id;
$$;

CREATE FUNCTION fn_producto_crear(p_nombre text, p_categoria_id smallint, p_unidad_id smallint,
                                  p_moneda text, p_precio numeric, p_costo numeric, p_stock integer,
                                  p_stock_minimo integer, p_icono text, p_activo boolean, p_usuario_id bigint)
RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE v_id bigint;
BEGIN
  INSERT INTO productos (nombre, categoria_id, unidad_id, moneda, precio, costo, stock, stock_minimo, icono, activo)
  VALUES (p_nombre, p_categoria_id, p_unidad_id, p_moneda, p_precio, p_costo, p_stock, p_stock_minimo, p_icono, p_activo)
  RETURNING id INTO v_id;
  IF p_stock > 0 THEN
    PERFORM fn_kardex_registrar(v_id, 'INICIAL', p_stock, p_costo, NULL, NULL, p_usuario_id, 'Stock inicial');
  END IF;
  RETURN v_id;
EXCEPTION
  WHEN foreign_key_violation THEN PERFORM fn_error('FE400', 'La categoría, unidad de medida o moneda no existe');
END $$;

-- Edita un producto. Si cambia el precio o el costo, deja constancia en el
-- historial; si cambia el stock, registra un AJUSTE en el kardex.
CREATE FUNCTION fn_producto_actualizar(p_id bigint, p_nombre text, p_categoria_id smallint, p_unidad_id smallint,
                                       p_moneda text, p_precio numeric, p_costo numeric, p_stock integer,
                                       p_stock_minimo integer, p_icono text, p_activo boolean, p_usuario_id bigint)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_antes productos%ROWTYPE;
BEGIN
  SELECT * INTO v_antes FROM productos WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM fn_error('FE404', 'Producto no encontrado');
  END IF;

  UPDATE productos
     SET nombre = p_nombre, categoria_id = p_categoria_id, unidad_id = p_unidad_id, moneda = p_moneda,
         precio = p_precio, costo = p_costo, stock = p_stock, stock_minimo = p_stock_minimo,
         icono = p_icono, activo = p_activo, actualizado_en = now()
   WHERE id = p_id;

  IF v_antes.precio <> p_precio OR v_antes.costo <> p_costo THEN
    INSERT INTO historial_precios (producto_id, precio_anterior, precio_nuevo, costo_anterior, costo_nuevo, motivo, usuario_id)
    VALUES (p_id, v_antes.precio, p_precio, v_antes.costo, p_costo, 'Edición de producto', p_usuario_id);
  END IF;
  IF v_antes.stock <> p_stock THEN
    PERFORM fn_kardex_registrar(p_id, 'AJUSTE', p_stock - v_antes.stock, NULL, NULL, NULL, p_usuario_id,
                                'Ajuste manual desde la edición del producto');
  END IF;
EXCEPTION
  WHEN foreign_key_violation THEN PERFORM fn_error('FE400', 'La categoría, unidad de medida o moneda no existe');
END $$;

-- Activa o desactiva un producto para la venta.
CREATE FUNCTION fn_producto_cambiar_estado(p_id bigint)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  UPDATE productos SET activo = NOT activo, actualizado_en = now() WHERE id = p_id;
  IF NOT FOUND THEN
    PERFORM fn_error('FE404', 'Producto no encontrado');
  END IF;
END $$;

CREATE FUNCTION fn_historial_precios(p_producto_id bigint)
RETURNS TABLE (fecha timestamptz, precio_anterior numeric, precio_nuevo numeric,
               costo_anterior numeric, costo_nuevo numeric, motivo text, usuario text)
LANGUAGE sql STABLE AS $$
  SELECT h.fecha, h.precio_anterior, h.precio_nuevo, h.costo_anterior, h.costo_nuevo,
         h.motivo::text, COALESCE(u.nombre, '—')::text
  FROM historial_precios h LEFT JOIN usuarios u ON u.id = h.usuario_id
  WHERE h.producto_id = p_producto_id
  ORDER BY h.fecha DESC, h.id DESC;
$$;

-- ---------------------------------------------------------------------
-- Promociones
-- ---------------------------------------------------------------------

CREATE FUNCTION fn_promocion_vigente(p promociones)
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT p.activo AND p.fecha_inicio <= fn_hoy_lima() AND (p.fecha_fin IS NULL OR p.fecha_fin >= fn_hoy_lima());
$$;

CREATE FUNCTION fn_promociones_listar(p_solo_vigentes boolean)
RETURNS TABLE (id bigint, nombre text, tipo text, producto_id bigint, producto text,
               categoria_id smallint, categoria text, porcentaje numeric, monto numeric, moneda text,
               lleva smallint, paga smallint, fecha_inicio text, fecha_fin text, activo boolean, vigente boolean)
LANGUAGE sql STABLE AS $$
  SELECT pr.id, pr.nombre::text, pr.tipo::text, pr.producto_id, p.nombre::text,
         pr.categoria_id, c.nombre::text, pr.porcentaje, pr.monto, p.moneda::text,
         pr.lleva, pr.paga, pr.fecha_inicio::text, pr.fecha_fin::text, pr.activo, fn_promocion_vigente(pr)
  FROM promociones pr
  LEFT JOIN productos p  ON p.id = pr.producto_id
  LEFT JOIN categorias c ON c.id = COALESCE(pr.categoria_id, p.categoria_id)
  WHERE NOT p_solo_vigentes OR fn_promocion_vigente(pr)
  ORDER BY pr.activo DESC, pr.fecha_inicio DESC, pr.id DESC;
$$;

-- Crea (p_id NULL) o actualiza una promoción.
CREATE FUNCTION fn_promocion_guardar(p_id bigint, p_nombre text, p_tipo text, p_producto_id bigint,
                                     p_categoria_id smallint, p_porcentaje numeric, p_monto numeric,
                                     p_lleva smallint, p_paga smallint, p_fecha_inicio date,
                                     p_fecha_fin date, p_activo boolean)
RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE v_id bigint := p_id;
BEGIN
  IF v_id IS NULL THEN
    INSERT INTO promociones (nombre, tipo, producto_id, categoria_id, porcentaje, monto, lleva, paga,
                             fecha_inicio, fecha_fin, activo)
    VALUES (p_nombre, p_tipo, p_producto_id, p_categoria_id, p_porcentaje, p_monto, p_lleva, p_paga,
            p_fecha_inicio, p_fecha_fin, p_activo)
    RETURNING id INTO v_id;
  ELSE
    UPDATE promociones
       SET nombre = p_nombre, tipo = p_tipo, producto_id = p_producto_id, categoria_id = p_categoria_id,
           porcentaje = p_porcentaje, monto = p_monto, lleva = p_lleva, paga = p_paga,
           fecha_inicio = p_fecha_inicio, fecha_fin = p_fecha_fin, activo = p_activo
     WHERE id = v_id;
    IF NOT FOUND THEN
      PERFORM fn_error('FE404', 'Promoción no encontrada');
    END IF;
  END IF;
  RETURN v_id;
EXCEPTION
  WHEN foreign_key_violation THEN PERFORM fn_error('FE400', 'El producto o la categoría no existe');
  WHEN check_violation       THEN PERFORM fn_error('FE400', 'Los datos de la promoción no son coherentes con su tipo');
END $$;

-- Promociones vigentes que pueden aplicar a los productos indicados
-- (por el producto o por su categoría). Las usa el cálculo de la venta.
CREATE FUNCTION fn_promociones_aplicables(p_productos bigint[])
RETURNS TABLE (id bigint, nombre text, tipo text, producto_id bigint, categoria_id smallint,
               porcentaje numeric, monto numeric, lleva smallint, paga smallint)
LANGUAGE sql STABLE AS $$
  SELECT pr.id, pr.nombre::text, pr.tipo::text, pr.producto_id, pr.categoria_id,
         COALESCE(pr.porcentaje, 0), COALESCE(pr.monto, 0),
         COALESCE(pr.lleva, 0)::smallint, COALESCE(pr.paga, 0)::smallint
  FROM promociones pr
  WHERE fn_promocion_vigente(pr)
    AND (pr.producto_id = ANY (p_productos)
         OR pr.categoria_id IN (SELECT p.categoria_id FROM productos p WHERE p.id = ANY (p_productos)));
$$;
