# Decisiones de diseño

Por qué el sistema funciona como funciona. Cada decisión indica la alternativa descartada y en qué
caso convendría cambiarla.

## D-01 · El acceso a datos vive en funciones de PostgreSQL

**Decisión.** Toda lectura y escritura pasa por funciones `fn_*` (`database/init/02…09`). El backend
solo las llama por nombre con parámetros.

**Por qué.** El backend queda limpio y sin SQL; las reglas de integridad (plazos de anulación, stock,
duplicados, roles protegidos) se cumplen aunque alguien escriba en la base desde otra herramienta;
y cada operación compleja (registrar una venta: correlativo, detalle, pagos, stock y kardex) es una
sola llamada atómica.

**Qué queda en Go.** Las reglas de cálculo de la venta (conversión de moneda, promociones, IGV,
pagos mixtos y vuelto) están en `backend/internal/ventas/reglas.go` porque así se prueban con
pruebas automáticas rápidas (`go test`). La base las guarda ya calculadas.

**Se usan funciones y no procedimientos** (`CREATE PROCEDURE`) porque las funciones devuelven
filas o valores (el id creado, una lista) y se pueden llamar dentro de la transacción del backend.

## D-02 · Las ventas se anulan, no se eliminan

**Decisión.** «Eliminar» una venta es **anularla**: se marca `estado = 'Anulada'` con quién, cuándo y
por qué; el stock vuelve (movimiento `ANULACION` en el kardex); deja de contar en reportes; y el
comprobante muestra la marca de agua **ANULADO**.

**Por qué no se borra.** Un comprobante emitido no puede desaparecer: SUNAT exige correlativos sin
huecos, y la baja se informa con una *comunicación de baja* (facturas) o en el *resumen diario*
(boletas). Borrar la fila dejaría un hueco en la serie, perdería el rastro de auditoría y
descuadraría el kardex.

**Plazo.** 7 días calendario desde la emisión (`fn_plazo_anulacion_dias()`), el plazo de SUNAT para
la comunicación de baja. Después corresponde una **nota de crédito** (no implementada todavía).

## D-03 · Mismo producto, lote más caro: costo promedio ponderado y un solo precio de venta

**La situación.** Hay 15 taladros que costaron S/ 190 y llegan 10 más a S/ 220.

**Decisión.**

1. Se registra un **ingreso de mercadería** (tablas `ingresos` e `ingreso_detalle`), no se edita el stock.
2. El **costo** del producto pasa a ser el **promedio ponderado**:
   `(15 × 190 + 10 × 220) / (15 + 10) = S/ 202.00`.
3. El **precio de venta es uno solo por producto**. El ingreso puede cambiarlo («Nuevo precio») si
   el negocio decide subirlo; si no, se mantiene.
4. Todo queda trazado: el **kardex** (`movimientos_inventario`) registra la entrada con el costo del
   lote, y el **historial de precios** (`historial_precios`) registra el cambio de costo y de precio.

**Por qué así.** Es como trabaja una ferretería: en el anaquel los taladros son idénticos y el cliente
paga un solo precio, sin importar de qué lote salió la unidad. El promedio ponderado es un método
de valuación aceptado por SUNAT para el kardex, y además es el más simple de operar.

**Alternativa descartada: precio por lote (PEPS/FIFO).** Cada lote mantiene su costo y la venta
consume primero el lote más antiguo. Da un margen exacto por venta, pero obliga a registrar
existencias por lote y a repartir cada venta entre lotes. **Conviene si** los lotes no son
intercambiables: fechas de vencimiento (pinturas, adhesivos), números de serie o garantías por lote.
Implementarlo implicaría una tabla `lotes` con su saldo y que `fn_venta_registrar` descuente por lote.

**Si se quiere vender el lote viejo a un precio y el nuevo a otro**, la práctica habitual es
registrarlos como **productos distintos** (por ejemplo «Taladro 650W — modelo 2026»).

## D-04 · Precios con IGV incluido

Los precios se guardan y se muestran **con IGV**, como exige la norma de protección al consumidor
para la venta al público. El comprobante desglosa la operación gravada (`total / 1.18`) y el IGV.

## D-05 · Dos monedas, un tipo de cambio por día

Cada producto tiene su moneda; la venta se emite en soles o en dólares; se convierte con el tipo de
cambio **venta** del día (tabla `tipos_cambio`), y cada venta guarda el que usó. Así los reportes
convierten cada venta con el tipo de cambio de su día y no con el de hoy.

## D-06 · Promociones: la mejor, sin acumular

Tres tipos (porcentaje, monto por unidad, lleva N paga M), por producto o por categoría, con
vigencia. En cada línea se aplica la que más ahorra. El descuento se guarda por línea, así que el
precio de lista nunca se altera y se sabe cuánto se rebajó con cada promoción.

## D-07 · Pagos en una tabla aparte

`venta_pago` guarda cada pago (método, moneda, monto, tipo de cambio, equivalente y monto aplicado).
Esto permite el pago mixto y que «cobrado por método» cuadre exactamente con el total vendido:
el vuelto se descuenta del efectivo.

## D-08 · Permisos por módulo, verificados en cada solicitud

Un rol es una lista de módulos (`rol_modulo`). El backend lee el rol y los permisos de la base en
cada solicitud, así que un cambio se aplica al instante y un usuario desactivado pierde el acceso
aunque tenga la sesión abierta. El rol Administrador tiene acceso total y no se puede editar.
