-- =====================================================================
-- Catálogos y tipo de cambio
-- =====================================================================

CREATE FUNCTION fn_categorias_listar()
RETURNS TABLE (id smallint, nombre text)
LANGUAGE sql STABLE AS $$
  SELECT c.id, c.nombre::text FROM categorias c ORDER BY c.nombre;
$$;

CREATE FUNCTION fn_unidades_listar()
RETURNS TABLE (id smallint, nombre text, abreviatura text)
LANGUAGE sql STABLE AS $$
  SELECT u.id, u.nombre::text, u.abreviatura::text FROM unidades_medida u ORDER BY u.id;
$$;

CREATE FUNCTION fn_monedas_listar()
RETURNS TABLE (codigo text, nombre text, simbolo text)
LANGUAGE sql STABLE AS $$
  SELECT m.codigo::text, m.nombre::text, m.simbolo::text FROM monedas m ORDER BY m.codigo DESC;
$$;

CREATE FUNCTION fn_metodos_pago_listar()
RETURNS TABLE (codigo text, nombre text, permite_vuelto boolean, requiere_referencia boolean)
LANGUAGE sql STABLE AS $$
  SELECT m.codigo::text, m.nombre::text, m.permite_vuelto, m.requiere_referencia
  FROM metodos_pago m WHERE m.activo ORDER BY m.orden;
$$;

-- Tipo de cambio vigente: el último registrado hasta hoy (en feriados y
-- fines de semana se usa el último publicado). Sin filas = no hay ninguno.
CREATE FUNCTION fn_tipo_cambio_vigente()
RETURNS TABLE (fecha text, compra numeric, venta numeric, es_de_hoy boolean)
LANGUAGE sql STABLE AS $$
  SELECT t.fecha::text, t.compra, t.venta, t.fecha = fn_hoy_lima()
  FROM tipos_cambio t
  WHERE t.fecha <= fn_hoy_lima()
  ORDER BY t.fecha DESC
  LIMIT 1;
$$;

CREATE FUNCTION fn_tipos_cambio_listar(p_limite integer)
RETURNS TABLE (fecha text, compra numeric, venta numeric)
LANGUAGE sql STABLE AS $$
  SELECT t.fecha::text, t.compra, t.venta FROM tipos_cambio t ORDER BY t.fecha DESC LIMIT p_limite;
$$;

-- Registra o corrige el tipo de cambio de un día.
CREATE FUNCTION fn_tipo_cambio_guardar(p_fecha date, p_compra numeric, p_venta numeric, p_usuario_id bigint)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_fecha > fn_hoy_lima() THEN
    PERFORM fn_error('FE400', 'No se puede registrar el tipo de cambio de una fecha futura');
  END IF;
  IF p_compra NOT BETWEEN 1 AND 20 OR p_venta NOT BETWEEN 1 AND 20 THEN
    PERFORM fn_error('FE400', 'El tipo de cambio debe estar entre 1.0000 y 20.0000');
  END IF;
  IF p_venta < p_compra THEN
    PERFORM fn_error('FE400', 'El tipo de cambio de venta no puede ser menor que el de compra');
  END IF;
  INSERT INTO tipos_cambio (fecha, compra, venta, registrado_por)
  VALUES (p_fecha, p_compra, p_venta, p_usuario_id)
  ON CONFLICT (fecha) DO UPDATE
     SET compra = EXCLUDED.compra, venta = EXCLUDED.venta,
         registrado_por = EXCLUDED.registrado_por, registrado_en = now();
END $$;
