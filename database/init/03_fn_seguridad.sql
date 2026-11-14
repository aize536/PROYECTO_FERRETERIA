-- =====================================================================
-- Seguridad: sesión, usuarios, roles y permisos
-- =====================================================================

-- Datos de la sesión: usuario activo, su rol y los módulos que puede abrir.
CREATE FUNCTION fn_sesion_cargar(p_usuario_id bigint)
RETURNS TABLE (nombre text, email text, rol_id smallint, rol text, acceso_total boolean, permisos text[])
LANGUAGE sql STABLE AS $$
  SELECT u.nombre::text, u.email::text, r.id, r.nombre::text, r.acceso_total,
         CASE WHEN r.acceso_total
              THEN (SELECT array_agg(m.codigo::text ORDER BY m.orden) FROM modulos m)
              ELSE COALESCE((SELECT array_agg(m.codigo::text ORDER BY m.orden)
                               FROM rol_modulo rm JOIN modulos m ON m.codigo = rm.modulo_codigo
                              WHERE rm.rol_id = r.id), '{}')
         END
  FROM usuarios u JOIN roles r ON r.id = u.rol_id
  WHERE u.id = p_usuario_id AND u.activo;
$$;

-- Credenciales para el inicio de sesión (el hash lo compara el backend con bcrypt).
CREATE FUNCTION fn_usuario_credenciales(p_email text)
RETURNS TABLE (id bigint, password_hash text, activo boolean)
LANGUAGE sql STABLE AS $$
  SELECT u.id, u.password_hash, u.activo FROM usuarios u WHERE u.email = lower(trim(p_email));
$$;

-- Lista de usuarios (o uno solo si se indica p_id).
CREATE FUNCTION fn_usuarios_listar(p_id bigint DEFAULT NULL)
RETURNS TABLE (id bigint, nombre text, email text, rol_id smallint, rol text, activo boolean)
LANGUAGE sql STABLE AS $$
  SELECT u.id, u.nombre::text, u.email::text, r.id, r.nombre::text, u.activo
  FROM usuarios u JOIN roles r ON r.id = u.rol_id
  WHERE p_id IS NULL OR u.id = p_id
  ORDER BY u.activo DESC, u.nombre;
$$;

CREATE FUNCTION fn_usuario_crear(p_nombre text, p_email text, p_password_hash text, p_rol_id smallint)
RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE v_id bigint;
BEGIN
  INSERT INTO usuarios (nombre, email, password_hash, rol_id)
  VALUES (p_nombre, lower(trim(p_email)), p_password_hash, p_rol_id)
  RETURNING id INTO v_id;
  RETURN v_id;
EXCEPTION
  WHEN unique_violation      THEN PERFORM fn_error('FE409', 'Ya existe un usuario con ese correo');
  WHEN foreign_key_violation THEN PERFORM fn_error('FE400', 'El rol seleccionado no existe');
END $$;

-- p_actor_id es quien hace el cambio: nadie puede quitarse su propio rol ni desactivarse.
CREATE FUNCTION fn_usuario_actualizar(p_id bigint, p_nombre text, p_email text, p_rol_id smallint,
                                      p_activo boolean, p_actor_id bigint)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_rol_actual smallint;
BEGIN
  SELECT rol_id INTO v_rol_actual FROM usuarios WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM fn_error('FE404', 'Usuario no encontrado');
  END IF;
  IF p_id = p_actor_id AND (NOT p_activo OR p_rol_id <> v_rol_actual) THEN
    PERFORM fn_error('FE400', 'No puede desactivarse ni cambiarse el rol a sí mismo');
  END IF;
  UPDATE usuarios SET nombre = p_nombre, email = lower(trim(p_email)), rol_id = p_rol_id, activo = p_activo
  WHERE id = p_id;
EXCEPTION
  WHEN unique_violation      THEN PERFORM fn_error('FE409', 'Ya existe un usuario con ese correo');
  WHEN foreign_key_violation THEN PERFORM fn_error('FE400', 'El rol seleccionado no existe');
END $$;

CREATE FUNCTION fn_usuario_cambiar_password(p_id bigint, p_password_hash text)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  UPDATE usuarios SET password_hash = p_password_hash WHERE id = p_id;
  IF NOT FOUND THEN
    PERFORM fn_error('FE404', 'Usuario no encontrado');
  END IF;
END $$;

CREATE FUNCTION fn_modulos_listar()
RETURNS TABLE (codigo text, nombre text)
LANGUAGE sql STABLE AS $$
  SELECT m.codigo::text, m.nombre::text FROM modulos m ORDER BY m.orden;
$$;

-- Roles con sus módulos y cuántos usuarios activos tienen.
CREATE FUNCTION fn_roles_listar()
RETURNS TABLE (id smallint, nombre text, descripcion text, acceso_total boolean, modulos text[], usuarios bigint)
LANGUAGE sql STABLE AS $$
  SELECT r.id, r.nombre::text, COALESCE(r.descripcion, '')::text, r.acceso_total,
         CASE WHEN r.acceso_total
              THEN (SELECT array_agg(m.codigo::text ORDER BY m.orden) FROM modulos m)
              ELSE COALESCE((SELECT array_agg(rm.modulo_codigo::text) FROM rol_modulo rm WHERE rm.rol_id = r.id), '{}')
         END,
         (SELECT count(*) FROM usuarios u WHERE u.rol_id = r.id AND u.activo)
  FROM roles r
  ORDER BY r.acceso_total DESC, r.nombre;
$$;

-- Crea (p_id NULL) o actualiza un rol y reemplaza sus módulos.
-- El rol con acceso total (Administrador) no se puede modificar.
CREATE FUNCTION fn_rol_guardar(p_id smallint, p_nombre text, p_descripcion text, p_modulos text[])
RETURNS smallint LANGUAGE plpgsql AS $$
DECLARE
  v_id smallint := p_id;
  v_acceso_total boolean;
BEGIN
  IF coalesce(cardinality(p_modulos), 0) = 0 THEN
    PERFORM fn_error('FE400', 'Marque al menos un módulo para el rol');
  END IF;
  IF (SELECT count(*) FROM modulos WHERE codigo = ANY (p_modulos))
     <> (SELECT count(DISTINCT x) FROM unnest(p_modulos) x) THEN
    PERFORM fn_error('FE400', 'Hay módulos que no existen');
  END IF;

  IF v_id IS NULL THEN
    INSERT INTO roles (nombre, descripcion) VALUES (trim(p_nombre), NULLIF(trim(p_descripcion), ''))
    RETURNING id INTO v_id;
  ELSE
    SELECT acceso_total INTO v_acceso_total FROM roles WHERE id = v_id FOR UPDATE;
    IF NOT FOUND THEN
      PERFORM fn_error('FE404', 'Rol no encontrado');
    END IF;
    IF v_acceso_total THEN
      PERFORM fn_error('FE400', 'El rol Administrador tiene acceso total y no se puede modificar');
    END IF;
    UPDATE roles SET nombre = trim(p_nombre), descripcion = NULLIF(trim(p_descripcion), '') WHERE id = v_id;
    DELETE FROM rol_modulo WHERE rol_id = v_id;
  END IF;

  INSERT INTO rol_modulo (rol_id, modulo_codigo)
  SELECT v_id, codigo FROM modulos WHERE codigo = ANY (p_modulos);
  RETURN v_id;
EXCEPTION
  WHEN unique_violation THEN PERFORM fn_error('FE409', 'Ya existe un rol con ese nombre');
END $$;
