# Botón de Pago Yappy V2 en Alheir

Al elegir Yappy con el botón V2 habilitado, el comprador pulsa **Pagar con Yappy** dentro del checkout. El campo **Celular de Yappy** toma el teléfono de facturación como sugerencia y permite usar otro número registrado. La tienda reserva el pedido una sola vez y abre el componente oficial en esa pantalla. El seguimiento aparece cuando el servidor verifica el pago.

Si Yappy responde **E005**, corrige el celular en ese mismo pedido. El teléfono de facturación queda intacto. El número alternativo solo se usa para el intento y los límites de solicitudes. Al recargar, la tienda recupera el pedido mediante la sesión del comprador y el parámetro `pedido`. Con una solicitud pendiente solo se puede consultar su estado. Los enlaces anteriores de confirmación y **Mi cuenta → Pedidos** permiten retomar un pedido impago en el checkout.

## Dominio de Proyectos Alheir

En **Productos → Botón de Pago → Yappy Proyectos Alheir**, el sitio registrado es `https://alheirtechnology.com`. La tienda nueva utiliza `https://proyectosalheir.vercel.app`. Mientras estén en sitios distintos, conserva el botón actual. Cambiar la clave podría desconectar una instalación existente. Solicita un botón de prueba para el dominio de pruebas. El ID del comercio se guarda como YAPPY_MERCHANT_ID y la clave del botón como YAPPY_BUTTON_SECRET.

Si al publicar se conserva el dominio registrado, conecta primero `alheirtechnology.com` a la tienda nueva, configura PUBLIC_SITE_URL con ese origen HTTPS y comprueba el acceso bajo ese mismo dominio. El IPN resultante será `https://alheirtechnology.com/api/yappy-ipn`. Cambiar únicamente la variable cuando la web aún se abre en vercel.app provocaría errores de origen. Si se conserva el dominio de Vercel, se necesitará un botón autorizado para ese dominio.

## Producto de prueba en el checkout público

Con el catálogo inicializado y el botón configurado para el dominio de la tienda, conserva `YAPPY_BUTTON_ENV=centavo` y habilita Yappy en los métodos de pago. Ejecuta [activar-centavo.sql](activar-centavo.sql) en Supabase. El archivo reúne 003, 004 y 006. Repetirlo conserva las existencias. El modo privado anterior usa 005 y su historial se mantiene aparte.

Abre `/checkout/centavo` sin sesión administrativa. El SKU ALH-YAPPY-01 admite una unidad por pedido, sin entrega ni cupones. Cada pedido reserva una de las diez unidades iniciales. Consulta los pedidos en el panel. Solo una notificación firmada E confirma el cobro real. Si aún hay una solicitud pendiente o la app informa que expiró, revisa el historial de Yappy antes de iniciar otra.

Para dejar de aceptar pedidos nuevos de este producto, pon sus existencias a cero. Conserva el IPN y las credenciales mientras haya pagos pendientes.

### Supabase bloquea la reserva con el código 21000

Si el registro de Postgres muestra `UPDATE requires a WHERE clause` al guardar el pedido, ejecuta [007_actualizaciones_tienda.sql](../supabase/007_actualizaciones_tienda.sql) en el editor SQL del proyecto que ya tiene el botón instalado. La migración conserva la protección de Supabase y limita los cambios a la fila de la tienda bloqueada para esa operación. Incluye reservas, cancelaciones, catálogo y configuración. Se puede repetir sin recrear tablas ni modificar pedidos.

Comprueba que `actualizaciones_seguras` y `boton_disponible` sean `true`. El propietario también puede usar **Configuración → Yappy Comercial → Revisar configuración del checkout**. La revisión consulta la configuración del servidor, el producto y la función de Supabase. La autorización del comercio y el IPN requieren verificación aparte.

### Diagnosticar un aviso de expiración inmediata

En **Configuración → Yappy Comercial**, pulsa **Validar comercio y hora**. El servidor consulta solo la autorización del comercio y descarta el token. El panel muestra la unidad detectada en `epochTime` y las diferencias aproximadas de los relojes de Yappy y del dispositivo respecto al servidor. La latencia puede producir diferencias de unos segundos. Si falta una hora reconocible, el panel lo indica. La consulta sigue disponible con un pago privado pendiente y no cambia el estado de esa transacción.

El plugin de WooCommerce W1.1.678 utiliza una redirección firmada a Banco General y convierte `unixTimestamp` a milisegundos. La API V2 devuelve `epochTime` y utiliza el componente web. La conversión para comparar relojes solo se aplica al diagnóstico. El plugin no permite deducir por sí solo qué ocasionó una expiración en V2.

Si el componente indica que expiró pero la solicitud aparece en el móvil, no la apruebes ni inicies otro pago. Comprueba los movimientos y el estado del pedido. Si sigue pendiente, revisa en Vercel la llegada de la notificación GET a `/api/yappy-ipn`. Un estado HTTP 403 requiere revisar el dominio y la firma. Si no llega el aviso, consulta al proveedor con la referencia y la hora. No compartas la URL firmada, los tokens ni las claves.

## Cobro privado de B/.0.01 con dinero real

Esta modalidad se activa solo para el propietario original. Usa el botón de producción, sin inscripción en el programa de pruebas ni teléfono de prueba. Es una operación real y pueden aplicar condiciones o cargos del proveedor. La ficha técnica permite 0.01 como mínimo. La aceptación final corresponde a Yappy.

1. Si la tienda se va a abrir en `https://proyectosalheir.vercel.app`, usa **Productos → Botón de Pago → Agregar botón de pago** para registrar ese origen si Yappy lo admite. Conserva el botón de alheirtechnology.com y su clave. Si Yappy no admite vercel.app, solicita autorización para otro dominio que ya apunte a la tienda nueva.
2. Con el portal 001 y 002 instalado, ejecuta [005_yappy_centavo.sql](../supabase/005_yappy_centavo.sql) en Supabase. Esta modalidad funciona sin 003 ni 004. Quedan reservadas para habilitar las ventas integradas del catálogo.
3. En Vercel → proyectosalheir → Settings → Environment Variables → Production configura los siguientes valores en el servidor.

| Variable | Tipo | Valor |
| --- | --- | --- |
| PUBLIC_SITE_URL | Config | https://proyectosalheir.vercel.app si ese es el dominio del nuevo botón |
| YAPPY_BUTTON_ENV | Config | centavo |
| YAPPY_MERCHANT_ID | Secret | ID del nuevo botón de producción |
| YAPPY_BUTTON_SECRET | Secret | Clave secreta del nuevo botón en Base64 |
| YAPPY_ENABLED | Config | false o ausente para mantener desactivado el directorio |

4. Mantén PORTAL_ENABLED=true. Publica el código en el proyecto tras autorizarlo. El IPN requiere acceso público a `/api/yappy-ipn` en ese dominio. No envíes la clave por chat.
5. Entra a **/admin → Configuración → Yappy Comercial** como propietario. Pulsa **Validar comercio y hora**. El servidor comprueba el ID y el dominio con Yappy, sin hacer un cobro ni cerrar el panel. Esta consulta no valida la firma de las notificaciones. Si la validación falla, conserva el código y corrige el problema antes de continuar. Si se aprueba y no hay un pago previo, pulsa **Continuar al pago de B/.0.01**. El servidor cierra esa sesión de administración y emite una sesión de pago limitada a 15 minutos. En la página privada escribe tu celular registrado en Yappy (ocho dígitos sin +507) y pulsa el botón oficial. El servidor envía el número a Yappy sin guardarlo en la base de datos. Revisa comercio e importe antes de aprobar en la app.
6. Espera la notificación firmada. Si recargas o caduca la sesión, vuelve al panel con tu PIN y consulta el estado. Si sigue pendiente, verifica el movimiento en Yappy y contacta al proveedor si falta la notificación. No pagues otra vez. Solo un rechazo, cancelación, expiración o fallo antes de emitir el token permite un intento nuevo. Una vez cobrado, el índice único de la base impide otro pago privado. Queda registrado en el historial y en la tabla privada sin crear pedidos ni modificar existencias.
7. Después de la confirmación puedes desactivar este modo con `YAPPY_BUTTON_ENV=off` y volver a desplegar. El valor `production` activa la integración para los compradores y requiere las migraciones 003 y 004. El cobro privado comprueba el circuito de Yappy, no el flujo completo de compra.

## Preparar una prueba

1. En la [guía de Yappy](https://www.yappy.com.pa/comercial/desarrolladores/boton-de-pago-yappy-nueva-integracion/) revisa **Generación de credenciales** y **Pre-Requisitos para usuario de prueba**. Solicita a Yappy el acceso de pruebas del **Botón de Pago V2** y registra el celular. El ID y la clave secreta deben pertenecer al botón y al ambiente elegido. Las claves de Integraciones para consultar movimientos tienen otro uso.
2. Utiliza una base Supabase aislada. En una base nueva sigue la [instalación del portal](administracion.md) y carga un catálogo de prueba. Si ya instalaste 001 y 002, ejecuta únicamente [003_yappy.sql](../supabase/003_yappy.sql) y [004_yappy_boton.sql](../supabase/004_yappy_boton.sql) en ese orden en SQL Editor. Si ya aplicaste 003 puedes ejecutar solo 004. Los scripts de Yappy se pueden repetir. No vuelvas a crear las tablas del portal.
3. Elige una URL HTTPS estable para el despliegue de pruebas. Regístrala en el botón de Yappy y usa exactamente el mismo origen en PUBLIC_SITE_URL, sin ruta ni barra final. El servidor comunica a Yappy la ruta GET `/api/yappy-ipn` bajo ese origen. El proveedor debe poder acceder sin sesión, redirección ni pantalla de acceso de Vercel. Conserva la protección del panel. Si la vista previa está protegida, usa un dominio de pruebas con el IPN accesible.
4. En Vercel configura estas variables en **Preview** para la rama de pruebas y verifica que SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY sean las de la base aislada. Las compras de prueba reservan inventario y los pagos de prueba confirmados aparecen en las ventas de esa base. Nunca compartas secretos en capturas o chats, ni uses el prefijo VITE_.

| Variable | Tipo en Vercel | Valor de prueba |
| --- | --- | --- |
| PUBLIC_SITE_URL | Config | Origen HTTPS registrado en el botón de pruebas |
| YAPPY_BUTTON_ENV | Config | sandbox |
| YAPPY_MERCHANT_ID | Secret | ID del comercio para ese botón |
| YAPPY_BUTTON_SECRET | Secret | Clave secreta del botón en Base64 tal como se entregó |
| YAPPY_TEST_PHONE | Secret | Celular panameño de prueba con ocho cifras, sin +507, espacios ni guiones |
| YAPPY_ENABLED | Config | false o ausente. Controla únicamente la verificación por directorio |

5. Vuelve a desplegar la rama de pruebas. En **Administración → Configuración → Yappy Comercial** pulsa **Comprobar conexión**. Verifica la disponibilidad de la función en Supabase y la autorización del comercio, sin crear una orden. Habilita Yappy en los métodos de pago de la tienda de pruebas.
6. Desde una sesión de comprador haz un pedido de prueba. Comprueba el total en la app, confirma y espera **Pago verificado por Yappy**. Actualiza **Administración → Pedidos** y comprueba el número de orden de Yappy, el estado y el historial. Repite el ensayo con cancelación, rechazo y expiración. Si algo falla, consulta a botondepagoyappy@bgeneral.com con el identificador de orden, el ambiente y la hora. Omite claves, tokens y URL firmadas.

## Operación

- El servidor reserva un intento por pedido y valida el comercio mediante POST a `/payments/validate/merchant`. Envía el token de autorización en la segunda llamada a `/payments/payment-wc`. El campo paymentDate usa epochTime cuando viene en la respuesta. El campo aliasYappy usa el celular de pago validado en producción y YAPPY_TEST_PHONE en el entorno de pruebas. El subtotal incluye el envío. El descuento y el ITBMS del pedido se envían por separado. Todos los importes se expresan con dos decimales.
- Cada intento tiene un orderId alfanumérico de 15 caracteres vinculado al pedido PA de Alheir. El cliente recibe únicamente transactionId, documentName y el token temporal del componente. El servidor no guarda los tokens de Yappy. El disparo de eventSuccess o eventError solo informa a la interfaz.
- El endpoint GET valida orderId, status, domain y hash. Comprueba HMAC-SHA256 como indica Yappy y exige coincidencia del dominio y del intento. Evita registrar los parámetros de la URL en sistemas de analítica o logs. Solo **E** registra el pago y permite avanzar el pedido. **R**, **C** y **X** permiten otro intento sin volver a reservar inventario. Dos notificaciones idénticas producen un solo registro. El número de confirmación opcional no se usa para autorizar pagos.
- Si se recarga la página se cierra el modal de Yappy. El pedido conserva el estado y consulta a Alheir cada cinco segundos durante seis minutos. Si falta el IPN, el panel bloquea la cancelación y el comprador puede volver a consultar. No solicites un segundo pago. Comprueba la operación en Yappy y pide al proveedor que reenvíe la notificación firmada. El tiempo transcurrido por sí solo no prueba que el cobro haya fallado.
- Para pausar pedidos nuevos, oculta Yappy en los métodos del panel. Mantén el endpoint, ambiente, dominio y credenciales hasta resolver los intentos abiertos. Después puedes volver a `YAPPY_BUTTON_ENV=off`. El botón tiene prioridad sobre el directorio cuando se habilitan ambos.

## Antes de habilitar cobros reales

Valida todo el recorrido con el entorno oficial de pruebas. Las pruebas automáticas usan PostgreSQL temporal y respuestas locales para los servicios de Yappy. No acreditan el alta del comercio. Para producción se requieren aprobación, migraciones en la base correspondiente, dominio definitivo registrado con Yappy, credenciales del botón de producción y `YAPPY_BUTTON_ENV=production`. Elimina YAPPY_TEST_PHONE de ese entorno. En Vercel se rechaza el modo sandbox en Production y el modo de cobros reales en Preview cuando VERCEL_ENV está disponible.
