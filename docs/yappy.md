# Yappy Comercial por directorio

Para pagar desde la tienda, consulta [Botón de Pago Yappy V2](yappy-boton.md).

La integración comprueba transferencias por **Directorio**. El comprador envía el dinero desde la aplicación Yappy y escribe la referencia de Alheir en el mensaje. El cliente o un empleado autorizado solicita la verificación. Una coincidencia confirmada por la API cambia el estado del pedido a Pago confirmado. No se programan débitos, devoluciones ni consultas periódicas.

El ZIP del comercio contiene el manual de integración v1.0.0 y la especificación OpenAPI v1.1.0. Los endpoints disponibles cubren sesiones, consulta de métodos, movimientos y devolución. La creación de un pago web y la recepción de avisos del Botón de Pago requieren el contrato específico de ese producto.

## Antes de habilitar

1. En Yappy Comercial, abre **Integraciones → Autenticación → Iniciar sesión → Header**. Confirma con Yappy la URL HTTPS base de su API y los nombres exactos de las cabeceras de inicio de sesión y consulta. El Swagger usa localhost como ejemplo y muestra nombres con espacios que HTTP no admite. Confirma que el comercio tiene un alias de tipo DIRECTORIO y que el mensaje llega en description o bill_description. No regeneres credenciales que utilice otra conexión.
2. En un proyecto de pruebas de Supabase con 001 y 002 aplicadas, ejecuta [003_yappy.sql](../supabase/003_yappy.sql) una vez. No vuelvas a instalar 001. El archivo crea un registro privado de comprobantes, su política de acceso por denegación predeterminada, la función del servidor y la protección del estado de los pedidos asociados.
3. Configura las variables en el servidor de prueba. Conserva el prefijo YAPPY_ y nunca uses VITE_ para estos datos.
4. Despliega el código en pruebas. En **Administración → Configuración → Yappy Comercial**, pulsa **Comprobar conexión** y coteja el alias. Esta operación requiere permiso de Configuración y consulta la sesión, la base de datos y el directorio. No confirma que el historial devuelva la referencia.
5. Habilita Yappy entre los métodos de pago del panel y cambia YAPPY_ENABLED a true únicamente en el entorno de prueba. Vuelve a desplegar. Valida una transferencia de prueba autorizada con el proveedor antes de publicar. Solo vincula una base de producción a un entorno de producción.

| Variable | Tipo | Valor |
| --- | --- | --- |
| YAPPY_ENABLED | Config | false inicialmente. Activa la verificación en pedidos nuevos al cambiar a true. |
| YAPPY_API_URL | Config | URL base HTTPS otorgada por Yappy, sin el tramo /v1. Solo se admiten dominios de Yappy. |
| YAPPY_ALIAS | Config | Alias exacto del comercio en el directorio, sin arroba. |
| YAPPY_API_KEY | Secret | API Key del comercio. |
| YAPPY_SECRET_KEY | Secret | Secret Key usada para firmar el inicio de sesión. |
| YAPPY_API_KEY_HEADER | Config | Nombre técnico de la cabecera que transporta la API Key. |
| YAPPY_SECRET_KEY_HEADER | Config | Dejar vacío salvo que Yappy confirme que sus servicios también exigen enviar la clave secreta en una cabecera específica. |

La implementación calcula el código de login con HMAC-SHA256 hexadecimal sobre la API Key seguida de la fecha en Panamá (YYYY-MM-DD). Las consultas posteriores usan Bearer. La zona horaria, las cabeceras, la devolución del mensaje y la firma deben validarse con el entorno oficial. No envíes valores secretos al soporte ni los pegues en el chat.

## Operación

- La tienda reserva las unidades y obtiene el alias autorizado. Muestra el importe final del pedido, que ya incluye ITBMS, descuentos y envío. El cliente debe pagar una sola vez y pulsar **Ya pagué, verificar pago**.
- La búsqueda cubre hasta tres páginas de diez créditos recientes en los últimos siete días, desde la creación del pedido. El servidor vuelve a consultar el detalle y exige estado COMPLETED, rol CREDIT, moneda USD, fecha válida, alias, importe y referencia exactos. El identificador del movimiento solo se guarda en la tabla privada. La verificación repetida no vuelve a aplicar el pago.
- En **Pedidos**, quien tenga los permisos de pedidos y pagos puede buscar por referencia o introducir el ID de transacción del comercio. El ID no es el número de referencia bancaria. Si falta el mensaje o hay una diferencia, el pago queda pendiente. Comprueba el portal antes de cancelar y no pidas al comprador un segundo envío.
- Los pedidos anteriores siguen su flujo original. Volver a false desactiva la vinculación en nuevas órdenes. Mantén las credenciales disponibles para verificar las pendientes. Las anulaciones posteriores al abono requieren revisión manual en Yappy.

## Validación local

Los archivos tests/yappy.test.ts y tests/yappy.spec.ts usan PostgreSQL local y respuestas de prueba. No requieren claves, cobros ni acceso al servicio del comercio.
