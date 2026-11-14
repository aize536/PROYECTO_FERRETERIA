-- =====================================================================
-- Clientes
-- =====================================================================

-- Clientes activos (o uno si se indica p_id).
CREATE FUNCTION fn_clientes_listar(p_id bigint DEFAULT NULL)
RETURNS TABLE (id bigint, tipo_doc text, num_doc text, nombre text, telefono text, direccion text, email text)
LANGUAGE sql STABLE AS $$
  SELECT c.id, c.tipo_doc::text, c.num_doc::text, c.nombre::text,
         COALESCE(c.telefono, '')::text, COALESCE(c.direccion, '')::text, COALESCE(c.email, '')::text
  FROM clientes c
  WHERE c.activo AND (p_id IS NULL OR c.id = p_id)
  ORDER BY c.nombre;
$$;

-- Registra un cliente. Si el documento existía pero estaba desactivado, lo
-- reactiva con los datos nuevos.
CREATE FUNCTION fn_cliente_crear(p_tipo_doc text, p_num_doc text, p_nombre text,
                                 p_telefono text, p_direccion text, p_email text)
RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE v_id bigint;
BEGIN
  INSERT INTO clientes (tipo_doc, num_doc, nombre, telefono, direccion, email)
  VALUES (p_tipo_doc, p_num_doc, p_nombre, NULLIF(p_telefono, ''), NULLIF(p_direccion, ''), NULLIF(p_email, ''))
  ON CONFLICT (num_doc) DO UPDATE
     SET tipo_doc = EXCLUDED.tipo_doc, nombre = EXCLUDED.nombre, telefono = EXCLUDED.telefono,
         direccion = EXCLUDED.direccion, email = EXCLUDED.email, activo = TRUE
   WHERE NOT clientes.activo
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN
    PERFORM fn_error('FE409', 'Ya existe un cliente con ese número de documento');
  END IF;
  RETURN v_id;
EXCEPTION
  WHEN check_violation THEN PERFORM fn_error('FE400', 'El número de documento no es válido');
END $$;

CREATE FUNCTION fn_cliente_actualizar(p_id bigint, p_tipo_doc text, p_num_doc text, p_nombre text,
                                      p_telefono text, p_direccion text, p_email text)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  UPDATE clientes
     SET tipo_doc = p_tipo_doc, num_doc = p_num_doc, nombre = p_nombre,
         telefono = NULLIF(p_telefono, ''), direccion = NULLIF(p_direccion, ''), email = NULLIF(p_email, '')
   WHERE id = p_id AND activo;
  IF NOT FOUND THEN
    PERFORM fn_error('FE404', 'Cliente no encontrado');
  END IF;
EXCEPTION
  WHEN unique_violation THEN PERFORM fn_error('FE409', 'Ya existe otro cliente con ese número de documento');
  WHEN check_violation  THEN PERFORM fn_error('FE400', 'El número de documento no es válido');
END $$;

-- "Eliminar" un cliente lo desactiva: sus ventas siguen apuntando a él.
CREATE FUNCTION fn_cliente_desactivar(p_id bigint)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  UPDATE clientes SET activo = FALSE WHERE id = p_id AND activo;
  IF NOT FOUND THEN
    PERFORM fn_error('FE404', 'Cliente no encontrado');
  END IF;
END $$;
