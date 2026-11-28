# Manual de usuario — Sistema POS Fierro & Herramientas S.A.C.

Este manual explica cómo usar el sistema día a día: vender, cobrar, anular, controlar el
inventario y ver los reportes. Está escrito para el personal de la tienda; no necesita
conocimientos técnicos.

**Contenido**

1. [Ingresar al sistema](#1-ingresar-al-sistema)
2. [Qué ve cada usuario (roles)](#2-qué-ve-cada-usuario-roles)
3. [Dashboard](#3-dashboard)
4. [Punto de Venta: vender y cobrar](#4-punto-de-venta-vender-y-cobrar)
5. [Historial de Ventas: reimprimir y anular](#5-historial-de-ventas-reimprimir-y-anular)
6. [Clientes](#6-clientes)
7. [Inventario y Kardex](#7-inventario-y-kardex)
8. [Promociones y ofertas](#8-promociones-y-ofertas)
9. [Reportes](#9-reportes)
10. [Tipo de cambio](#10-tipo-de-cambio)
11. [Usuarios y permisos](#11-usuarios-y-permisos)
12. [Preguntas frecuentes](#12-preguntas-frecuentes)

---

## 1. Ingresar al sistema

1. Abra el navegador (Chrome o Edge) en la dirección que le indicó el administrador.
2. Escriba su **correo** y su **contraseña** y pulse **INICIAR SESIÓN**.
3. Marque **Recordar sesión** solo si la computadora es de uso exclusivo suyo.

![Pantalla de inicio de sesión](manual/img/01-login.png)

- **¿Olvidó su contraseña?** Pídale al administrador que le asigne una nueva (sección 11).
- Para salir, use **Cerrar Sesión** (abajo a la izquierda). Hágalo siempre al terminar su turno.
- La sesión se cierra sola a las 12 horas.

## 2. Qué ve cada usuario (roles)

El menú de la izquierda muestra **solo los módulos que su rol permite**. Los roles iniciales son:

| Módulo | Administrador | Vendedor |
|---|:---:|:---:|
| Dashboard | ✔ | ✔ |
| Punto de Venta | ✔ | ✔ |
| Historial de Ventas (ver y anular) | ✔ | — |
| Clientes | ✔ | ✔ |
| Inventario y Kardex | ✔ | — |
| Promociones | ✔ | — |
| Reportes | ✔ | — |
| Tipo de Cambio | ✔ | — |
| Usuarios y Permisos | ✔ | — |

El administrador puede cambiar estos permisos o crear roles nuevos (por ejemplo «Almacenero»).

## 3. Dashboard

Es la pantalla de inicio. Muestra:

- **Ventas de hoy** de toda la tienda, **comprobantes emitidos** y **ticket promedio**.
- **Mis ventas de hoy**: lo que vendió usted.
- **Tipo de cambio** vigente.
- Un gráfico de las **ventas de los últimos 7 días**: pase el mouse sobre una barra para ver el detalle.
- Los **productos más vendidos** de la semana y avisos: productos con stock crítico,
  promociones vigentes y si falta registrar el tipo de cambio de hoy.

Los montos en dólares se muestran convertidos a soles.

![Dashboard](manual/img/02-dashboard.png)

## 4. Punto de Venta: vender y cobrar

![Punto de venta con productos en el carrito](manual/img/03-punto-de-venta.png)

### 4.1 Armar el pedido

1. Busque el producto por nombre o código, o filtre por categoría con los botones de colores.
2. Haga clic en el producto para agregarlo al ticket (derecha). Cada clic suma una unidad.
3. En el ticket use **−** y **+** para cambiar la cantidad, o el tacho para quitarlo.
   No se puede vender más de lo que hay en stock.
4. Las tarjetas muestran:
   - **Stock** en verde (disponible), ámbar (stock crítico) o rojo (agotado).
   - Una etiqueta roja si el producto tiene **promoción** (por ejemplo «2x1» o «−10%»).
   - El precio en su moneda; si el producto está en dólares, también el equivalente en soles.

Las promociones se aplican **solas**: en el ticket verá la línea del descuento y el total ya rebajado.

### 4.2 Moneda de la venta

Arriba del ticket elija **S/ Soles** o **US$ Dólares**. Todos los precios se convierten con el
tipo de cambio que aparece debajo («T.C. venta»). Si dice «del dd/mm» en lugar de «Hoy», es el
último registrado; avise al administrador.

### 4.3 Boleta o factura y cliente

- **BOLETA**: puede emitirse sin cliente («Público General») si el total no pasa de **S/ 700**.
  Si pasa, el sistema le pedirá identificar al cliente (regla de SUNAT).
- **FACTURA**: exige un cliente con **RUC**. Al elegir factura, el buscador solo muestra empresas.
- Para elegir el cliente escriba su nombre, DNI o RUC y selecciónelo de la lista.
  Si no existe, use **Nuevo** para registrarlo (sección 6).

### 4.4 Cobrar (pago mixto)

1. Pulse **COBRAR BOLETA** (o **COBRAR FACTURA**). Se abre la ventana de cobro.
2. Elija el **método de pago**, la **moneda** en que paga el cliente y el **monto recibido**.
   El monto ya viene con lo que falta cobrar.
3. Pulse **Agregar pago**. Si el cliente paga con dos medios (por ejemplo dólares en efectivo y
   el resto por Yape), agregue el segundo pago de la misma forma.
4. A la derecha verá **Pagado**, **Falta** y **Vuelto**. Cuando «Falta» llega a cero, pulse
   **CONFIRMAR Y EMITIR**.

![Ventana de cobro con pago mixto](manual/img/04-cobro-pago-mixto.png)

Reglas del cobro:

- **Solo el efectivo da vuelto.** Con tarjeta, Yape, Plin o transferencia se cobra el monto exacto.
- La **transferencia** exige el número de operación. En Yape y tarjeta es opcional, pero conviene anotarlo.
- Si el cliente paga en dólares una venta en soles (o al revés), el sistema hace la conversión.

### 4.5 El comprobante

Al confirmar se abre automáticamente la **vista previa del comprobante** en formato ticket de
80 mm (el ancho de las impresoras de tickets), con su número (por ejemplo `B001-00000003`), los
descuentos, el IGV, los pagos y el vuelto.

- **Imprimir**: envía el ticket a la impresora.
- **Descargar**: guarda el comprobante como archivo PDF.
- **X** (o la tecla **Esc**): cierra la vista previa y vuelve al punto de venta con el ticket vacío.

En un celular que no muestra PDF dentro de la página, la ventana ofrece **Abrir PDF** o **Descargar**.

![Comprobante emitido](manual/img/05-comprobante.png)

## 5. Historial de Ventas: reimprimir y anular

*(Solo usuarios con este permiso; por defecto, el administrador.)*

![Historial de ventas](manual/img/07-historial-ventas.png)

- Filtre por **fechas**, por **estado** (pagadas o anuladas) o busque por número de comprobante,
  nombre del cliente, DNI o RUC.
- **Ver** abre el comprobante para revisarlo, reimprimirlo o guardarlo en PDF.

### Anular una venta

Use **Anular** cuando la venta no debió hacerse: el cliente devolvió la mercadería, hubo un error
al registrarla, etc.

1. Pulse **Anular** en la fila de la venta.
2. Escriba el **motivo** (obligatorio) y pulse **Anular comprobante**.

![Anular una venta](manual/img/08-anular-venta.png)

Al anular:

- El comprobante **no se borra**: queda marcado como **ANULADO**, con quién lo anuló, cuándo y por qué.
- **Los productos vuelven al stock** automáticamente (queda registrado en el kardex).
- La venta **deja de contar** en el dashboard y en los reportes.
- Al verlo o imprimirlo, el comprobante lleva una **marca de agua «ANULADO»**, también en el PDF.

![Comprobante anulado con marca de agua](manual/img/09-comprobante-anulado.png)

> **Plazo:** solo se pueden anular comprobantes de los **últimos 7 días** (plazo que da SUNAT
> para la comunicación de baja). Para uno más antiguo corresponde emitir una **nota de crédito**;
> consulte con contabilidad. Una venta anulada no se puede «desanular»: si fue un error, registre
> la venta de nuevo.

## 6. Clientes

![Directorio de clientes](manual/img/06-clientes.png)

- **NUEVO CLIENTE**: elija **DNI** (8 dígitos, personas) o **RUC** (11 dígitos, empresas) y
  complete los datos. Para facturar, la dirección fiscal es importante.
- El lápiz edita y el tacho elimina. **Eliminar** solo retira al cliente del directorio: sus
  ventas anteriores se conservan.
- Si registra de nuevo a un cliente eliminado (mismo documento), vuelve a aparecer con los datos nuevos.

## 7. Inventario y Kardex

![Inventario](manual/img/10-inventario.png)

### 7.1 Productos

- **NUEVO PRODUCTO**: nombre, categoría, unidad de medida, **moneda** (soles o dólares), precio de
  venta **con IGV**, costo, stock inicial y **stock mínimo** (por debajo de él, el producto
  aparece como «Stock Crítico»).
- El lápiz edita el producto. Si cambia el precio o el costo, queda en el **historial de precios**.
  Si cambia el stock a mano, queda como **ajuste** en el kardex. Use esto solo para correcciones
  (por ejemplo, después de un conteo físico); la mercadería que llega se registra como ingreso (7.2).
- **Desactivar** quita el producto del punto de venta sin borrarlo.

### 7.2 Ingreso de mercadería (llegó un lote)

Cuando llega mercadería del proveedor, **no edite el stock a mano**: registre un ingreso.

1. Pulse **INGRESO DE MERCADERÍA**.
2. Escriba el **proveedor** y, si tiene, el número de su factura o guía.
3. Por cada producto que llegó indique **cantidad**, **costo unitario** del lote y, si quiere,
   el **código de lote**. Use **Agregar otro producto** para más líneas.
4. Debajo de cada línea verá cómo quedarán el **stock**, el **costo** y el **margen**.
5. Pulse **Registrar ingreso**.

![Ingreso de mercadería](manual/img/11-ingreso-mercaderia.png)

**¿El lote llegó más caro?** Ejemplo: tenía 15 taladros que costaron S/ 190 y llegan 10 a S/ 220.

- El sistema calcula el **costo promedio**: (15 × 190 + 10 × 220) ÷ 25 = **S/ 202**. Ese es el
  nuevo costo del producto y es el que usan los reportes de inventario.
- El **precio de venta no cambia solo**. Si quiere vender más caro, escriba el nuevo precio en
  **«Nuevo precio»** (en el ejemplo, S/ 320). Si lo deja vacío, se sigue vendiendo al precio actual.
- Revise el **margen**: se pone en rojo si el precio queda por debajo del costo.
- Todo cambio de costo o precio queda en el historial, con fecha y usuario.

### 7.3 Kardex e historial de precios

En cada producto, el botón del reloj abre su **kardex**: todas las entradas y salidas de stock
con fecha, cantidad, stock resultante, costo y quién lo hizo.

| Tipo | Significa |
|---|---|
| Inicial | Stock con el que se registró el producto |
| Ingreso | Llegó mercadería (con el número de ingreso y documento) |
| Venta | Salida por una venta (con el número de comprobante) |
| Anulación | Devolución al stock por anular una venta |
| Ajuste | Corrección manual al editar el producto |

![Kardex de un producto](manual/img/12-kardex.png)

La pestaña **Historial de precios y costos** muestra cada cambio de precio y costo con su motivo.

![Historial de precios](manual/img/13-historial-precios.png)

La pestaña **Ingresos de mercadería** (arriba de la tabla de productos) lista los ingresos
registrados por fecha.

## 8. Promociones y ofertas

![Promociones](manual/img/14-promociones.png)

Pulse **NUEVA PROMOCIÓN** y elija el tipo:

| Tipo | Ejemplo | Se aplica a |
|---|---|---|
| Porcentaje de descuento | 10 % menos en Pinturas | Un producto o una categoría completa |
| Monto fijo por unidad | S/ 5 menos por martillo | Un producto |
| Lleva N, paga M | 2x1, 3x2 | Un producto o una categoría |

- Indique **desde** y, si quiere, **hasta** cuándo vale. Sin fecha de fin, vale hasta que la desactive.
- En el punto de venta se aplica sola. Si a un producto le corresponden varias, se usa **la que
  más ahorra** (no se suman).
- En el comprobante aparece cada descuento con el nombre de la promoción.

## 9. Reportes

![Reportes](manual/img/15-reportes.png)

Elija el reporte en la lista de la izquierda (en el celular, en el desplegable de arriba) y, si
el reporte usa un periodo, el rango de fechas. Todos los importes están en soles y las ventas
anuladas no se cuentan (salvo en «Ventas anuladas»).

| Grupo | Reporte | Qué muestra |
|---|---|---|
| Ventas | Registro de ventas | Total vendido, IGV, descuentos, boletas y facturas, **cobrado por método de pago** y el detalle de cada comprobante. |
| Ventas | Ventas diarias | Comprobantes, operación gravada, IGV y total de cada día del periodo, con el mejor día y el promedio diario. |
| Ventas | Ventas por producto | Unidades, importe, costo, **utilidad bruta** y margen de cada producto. |
| Ventas | Ventas por categoría | Importe, utilidad y participación (%) de cada categoría. |
| Ventas | Ventas por vendedor | Comprobantes, total vendido, ticket promedio y anulaciones de cada usuario. |
| Ventas | Top productos y clientes | Los 5 productos más vendidos y los 5 mejores clientes. |
| Ventas | Descuentos por promoción | Cuánto se descontó con cada promoción y en cuántas ventas. |
| Ventas | Ventas anuladas | Comprobantes anulados en el periodo, con responsable y motivo. |
| Inventario | Inventario valorizado | Todos los productos con su stock valorizado a costo y a precio de venta. |
| Inventario | Stock crítico y reposición | Productos en o bajo su stock mínimo, con la cantidad sugerida para reponer. |

Cada reporte tiene dos botones:

- **PDF**: abre la vista previa dentro del sistema, desde donde puede **Imprimir** o **Descargar**.
- **Excel**: descarga el archivo `.xlsx`. Los importes son números, así que puede sumarlos,
  filtrarlos o hacer gráficos.

El PDF y el Excel tienen el mismo diseño: arriba el RUC y la razón social de la empresa, el nombre
del reporte, el periodo, el usuario que lo generó y la fecha y hora; en el PDF, además, la
numeración «Página X de Y» al pie.

> **Exportar cualquier tabla.** Los botones **PDF** y **Excel** también están en el historial de
> ventas, clientes, productos, ingresos de mercadería, kardex, historial de precios, promociones,
> tipo de cambio y usuarios. Exportan lo que se ve en pantalla, con los filtros y la búsqueda
> aplicados.

## 10. Tipo de cambio

![Tipo de cambio](manual/img/16-tipo-cambio.png)

Registre cada mañana el tipo de cambio publicado por SUNAT (compra y venta) y pulse **Guardar**.
El sistema usa el de **venta** para convertir precios y pagos. Si se equivocó, use **Corregir**
en la fila del día.

Si un día no se registra (feriado, fin de semana), se usa el último disponible. Si no hay
ninguno, solo se puede vender en soles productos en soles.

## 11. Usuarios y permisos

### Usuarios

![Usuarios](manual/img/17-usuarios.png)

- **NUEVO USUARIO**: nombre, correo (es su usuario), rol y contraseña inicial (mínimo 8 caracteres).
- El lápiz cambia los datos o el rol, o **desactiva** al usuario (por ejemplo, si deja de trabajar
  en la tienda). Un usuario desactivado pierde el acceso al instante.
- La llave asigna una **contraseña nueva** (para quien la olvidó).
- Nadie puede quitarse su propio rol ni desactivarse a sí mismo.

### Roles y permisos

![Roles y permisos](manual/img/18-roles-permisos.png)

- Cada tarjeta es un rol. Marque los módulos a los que puede entrar y pulse **Guardar permisos**.
  Los cambios valen de inmediato para todos los usuarios de ese rol.
- **NUEVO ROL** crea un rol (por ejemplo «Almacenero» con Dashboard e Inventario).
- El rol **Administrador** tiene acceso total y no se puede modificar.

## 12. Preguntas frecuentes

**No aparece el botón «Anular» en una venta.**
La venta tiene más de 7 días o ya está anulada. Para ventas antiguas corresponde una nota de crédito.

**No puedo elegir «US$ Dólares».**
No hay tipo de cambio registrado. Pida al administrador que lo registre (sección 10).

**Dice «Stock insuficiente» al cobrar.**
Otro vendedor vendió ese producto mientras usted armaba el pedido. Revise las cantidades del ticket.

**Dice «Las boletas mayores a S/ 700.00 deben identificar al cliente».**
Seleccione o registre al cliente con su DNI o RUC antes de cobrar.

**No puedo agregar más pagos con tarjeta o Yape.**
Esos medios no pueden superar el total. Si el cliente entrega más dinero, debe ser en efectivo
(el sistema calcula el vuelto).

**Quiero subir el precio de un producto.**
Si llegó un lote nuevo, regístrelo como ingreso y ponga el «Nuevo precio». Si no, edite el
producto. Ambos cambios quedan en el historial de precios.

**El stock no cuadra con lo que hay en el almacén.**
Revise el kardex del producto para ver cada movimiento. Si hace falta corregir, edite el stock del
producto: quedará como «Ajuste».

**Al imprimir sale la pantalla oscura.**
No use el menú de impresión del navegador (Ctrl + P). Abra el comprobante con **Ver** o el reporte
con **PDF** y pulse **Imprimir** en la vista previa: así se imprime solo el documento, en blanco.

**En el celular no se ve el PDF.**
Algunos navegadores de celular no muestran PDF dentro de la página. Use **Abrir PDF** o
**Descargar** en la ventana de vista previa.
