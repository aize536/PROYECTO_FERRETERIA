-- =====================================================================
-- Funciones comunes
-- =====================================================================
-- Convención de errores de negocio (los traduce el backend a HTTP):
--   FE400 = dato inválido o regla incumplida   -> 400
--   FE404 = no encontrado                      -> 404
--   FE409 = conflicto (duplicado, ya anulado)  -> 409
-- El mensaje se muestra tal cual al usuario, por eso va en español.
-- =====================================================================

-- Lanza un error de negocio.
CREATE FUNCTION fn_error(p_codigo text, p_mensaje text)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION USING ERRCODE = p_codigo, MESSAGE = p_mensaje;
END $$;

-- Fecha de hoy en Lima (el servidor puede estar en otra zona horaria).
CREATE FUNCTION fn_hoy_lima()
RETURNS date LANGUAGE sql STABLE AS $$
  SELECT (now() AT TIME ZONE 'America/Lima')::date;
$$;

-- Inicio (inclusive) de un día de Lima como instante.
CREATE FUNCTION fn_inicio_dia_lima(p_fecha date)
RETURNS timestamptz LANGUAGE sql IMMUTABLE AS $$
  SELECT p_fecha::timestamp AT TIME ZONE 'America/Lima';
$$;

-- Convierte un monto de una venta a soles con su tipo de cambio.
CREATE FUNCTION fn_a_soles(p_monto numeric, p_moneda text, p_tipo_cambio numeric)
RETURNS numeric LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p_moneda = 'PEN' THEN p_monto ELSE round(p_monto * p_tipo_cambio, 2) END;
$$;
