-- =====================================================================
-- Bitácora de auditoría de ventas (patrón Command)
-- Cada operación que ejecuta TransaccionInvoker (registrar o anular una
-- venta, y sus reversiones) deja un registro. La tabla es de SOLO
-- INSERCIÓN: un trigger rechaza cualquier UPDATE o DELETE.
-- Se puede volver a ejecutar sobre una base existente.
-- =====================================================================

CREATE TABLE IF NOT EXISTS auditoria_ventas (
    id          BIGSERIAL PRIMARY KEY,
    fecha       TIMESTAMPTZ  NOT NULL DEFAULT now(),
    operacion   VARCHAR(20)  NOT NULL CHECK (operacion IN ('REGISTRAR_VENTA', 'ANULAR_VENTA')),
    venta_id    BIGINT       REFERENCES ventas(id) ON DELETE RESTRICT,   -- NULL si falló antes de crearse
    usuario_id  BIGINT       NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
    estado      VARCHAR(20)  NOT NULL CHECK (estado IN ('EJECUTADO', 'ERROR', 'REVERTIDO', 'ERROR_REVERSION')),
    motivo      VARCHAR(200),
    detalle     VARCHAR(500)                                          -- mensaje de error, si lo hubo
);
CREATE INDEX IF NOT EXISTS idx_auditoria_ventas_fecha ON auditoria_ventas(fecha);
CREATE INDEX IF NOT EXISTS idx_auditoria_ventas_venta ON auditoria_ventas(venta_id);

-- La bitácora no se corrige ni se borra.
CREATE OR REPLACE FUNCTION fn_auditoria_inmutable()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'La bitácora de auditoría es de solo inserción: no se puede % un registro',
    CASE TG_OP WHEN 'DELETE' THEN 'borrar' ELSE 'modificar' END
    USING ERRCODE = 'P0001';
END $$;

DROP TRIGGER IF EXISTS trg_auditoria_inmutable ON auditoria_ventas;
CREATE TRIGGER trg_auditoria_inmutable
  BEFORE UPDATE OR DELETE ON auditoria_ventas
  FOR EACH ROW EXECUTE FUNCTION fn_auditoria_inmutable();

-- Registra una operación y devuelve su id y fecha.
CREATE OR REPLACE FUNCTION fn_auditoria_venta_registrar(p_operacion text, p_venta_id bigint, p_usuario_id bigint,
                                                        p_estado text, p_motivo text, p_detalle text)
RETURNS TABLE (id bigint, fecha timestamptz)
LANGUAGE sql AS $$
  INSERT INTO auditoria_ventas (operacion, venta_id, usuario_id, estado, motivo, detalle)
  VALUES (p_operacion, NULLIF(p_venta_id, 0), p_usuario_id, p_estado,
          NULLIF(left(trim(p_motivo), 200), ''), NULLIF(left(trim(p_detalle), 500), ''))
  RETURNING auditoria_ventas.id, auditoria_ventas.fecha;
$$;

-- Últimos registros de la bitácora, del más reciente al más antiguo.
CREATE OR REPLACE FUNCTION fn_auditoria_ventas_listar(p_limite integer)
RETURNS TABLE (id bigint, operacion text, venta_id bigint, usuario_id bigint, motivo text, estado text,
               detalle text, fecha timestamptz, comprobante text, usuario text)
LANGUAGE sql STABLE AS $$
  SELECT a.id, a.operacion::text, COALESCE(a.venta_id, 0), a.usuario_id, COALESCE(a.motivo, '')::text,
         a.estado::text, COALESCE(a.detalle, '')::text, a.fecha,
         COALESCE(v.serie || '-' || lpad(v.numero::text, 8, '0'), '')::text, u.nombre::text
  FROM auditoria_ventas a
  JOIN usuarios u    ON u.id = a.usuario_id
  LEFT JOIN ventas v ON v.id = a.venta_id
  ORDER BY a.id DESC
  LIMIT p_limite;
$$;
