# Proyectos Alheir

Tienda de tecnología para Panamá en español y USD. La interfaz usa React y Vite. El servidor Node.js valida las operaciones y llama a PostgreSQL de Supabase. El portal privado se encuentra en `/admin`.

[Instalación y recuperación del portal](docs/administracion.md) · [SQL inicial](supabase/001_alheir.sql) · [Actualización de roles](supabase/002_administrador.sql) · [Variables del servidor](.env.example)

[Portada](docs/capturas/inicio1440.webp) · [Catálogo](docs/capturas/catalogo1440.webp) · [Acceso por PIN](docs/capturas/pin1440.webp) · [Acceso móvil](docs/capturas/pin390.webp) · [Equipo](docs/capturas/equipo.webp)

## Preparación

Usa Node.js 24 LTS y npm. Empieza en un proyecto de pruebas vacío. Aplica los archivos SQL 001 y 002 en orden e introduce las seis variables privadas de la [guía](docs/administracion.md) antes de inicializar. El cambio desde SQLite o Turso no copia datos existentes. Conserva y respalda la instalación anterior hasta validar la migración por separado.

```sh
npm ci
npm run db:init
npm run dev
```

El servidor de desarrollo usa por defecto http://localhost:5173. Debe coincidir con `PUBLIC_SITE_URL`. Para una compilación local utiliza `npm run build` y `npm start`, ajustando primero el origen al servidor Node. La tienda muestra un catálogo de referencia y bloquea la compra cuando la API no está disponible.

## Operación

- **Resumen** muestra ingresos con pago confirmado, pedidos pendientes, referencias con pocas unidades, consultas y artículos más vendidos. Usa el botón de actualización para traer cambios de otros dispositivos.
- **Productos e inventario** permite crear, editar, duplicar, eliminar y revisar movimientos. Para importar, usa el CSV exportado como plantilla. Se actualiza por SKU, con prefijo `ALH-`, precio decimal con punto, stock entero, categoría y subcategoría compatibles. Elige una imagen de la biblioteca o una URL HTTPS pública de confianza con permiso de uso. El CSV contiene una parte de la ficha y no sustituye una copia de la base.
- **Pedidos** permite buscar por cliente, correo y número, filtrar por estado y descargar el resumen. Al registrar el pedido se reservan existencias. Verifica los pagos manuales por un canal externo antes de confirmarlos. Los pedidos del botón Yappy se confirman automáticamente al recibir el aviso firmado. Al cancelar un pedido pendiente se reponen sus unidades una sola vez. No se pueden borrar artículos con reservas pendientes.
- **Cotizaciones** conserva solicitudes de `/empresas` con sus productos e importes. No descuenta unidades. Los PDF son resúmenes sin validez fiscal.
- **Clientes y consultas** reúne perfiles, contactos de pedidos, solicitudes de soporte, garantías, devoluciones y altas al boletín. Puedes marcar los casos como resueltos o reabrirlos. El cliente ve el estado en Mi cuenta → Notificaciones.
- **Marketing y configuración** controla campañas, beneficios, cupones, datos de contacto, logo, color, entrega, impuestos y métodos de pago. El ITBMS inicial es del 7 % sobre el subtotal tras el descuento. El envío se añade al final. La tarifa inicial es USD 5 a domicilio y USD 0 para retiro. Una instalación nueva empieza sin cupones activos.
- **Equipo** permite al propietario y al administrador gestionar empleados, renovar PIN y consultar la actividad. Solo el propietario puede asignar o retirar el rol de administrador adicional. Para una base con 001 ya instalada, ejecuta únicamente [002_administrador.sql](supabase/002_administrador.sql).

## Datos y acceso

El servidor recalcula los importes, valida existencias y guarda el pedido y la salida de inventario en una sola transacción. Las solicitudes de compra llevan un identificador para evitar duplicados. La revisión del catálogo impide sobrescribir cambios concurrentes.

El acceso al equipo requiere un PIN personal de seis cifras. El servidor verifica las credenciales con scrypt y HMAC. Las sesiones usan cookies HttpOnly, Secure y SameSite=Strict durante ocho horas como máximo. Las contraseñas de clientes siguen protegidas con scrypt. El número y el correo de compra permiten consultar el estado en `/seguimiento`. El carrito y las preferencias se conservan por navegador.

## Yappy Comercial

[Botón de Pago Yappy V2](docs/yappy-boton.md). El botón queda desactivado por defecto. Para ventas requiere las migraciones 003 y 004, las credenciales del botón y una URL pública para el IPN. El [cobro privado de un centavo](docs/yappy-boton.md#cobro-privado-de-b001-con-dinero-real) solo requiere la migración 005 sobre el portal 001 y 002.

[Configuración del directorio y verificación de abonos](docs/yappy.md). La opción es voluntaria y está desactivada por defecto. Para utilizarla aplica [003_yappy.sql](supabase/003_yappy.sql) después de 002.

## Antes de vender

Confirma precios, inventario, especificaciones, imágenes y garantías. Las imágenes iniciales son ilustrativas. Valida cobertura de reparto, datos comerciales y textos legales. La web conserva `noindex,nofollow` durante la revisión. La selección del método de pago no realiza un cobro. Los correos automáticos, la recuperación de contraseña de clientes y la sincronización con Intcomex quedan pendientes.

## Pruebas

```sh
npm run lint
npm test
npx playwright install chromium
npm run e2e
```

Playwright puede utilizar Chromium del sistema en Linux. Compila el sitio, arranca un servidor de prueba en el puerto 5194 y guarda capturas en `test-results`. Las pruebas ejecutan el SQL de Supabase en PostgreSQL temporal con PGlite. Las credenciales se generan durante cada ejecución. No consumen datos de producción. Cubren los permisos, el cálculo de importes, la compra simultánea de la última unidad, la cancelación, la gestión del catálogo, el seguimiento y la navegación adaptable.

## Referencias territoriales

La lista local de ejemplo en `src/data/panama.json` agrupa nombres de provincias, distritos y corregimientos. Usa nombres de [haza507/panama](https://github.com/haza507/panama) normalizados sin notas de referencia y conserva para comarcas datos jerárquicos de [Open Admin Data](https://github.com/open-admin-data/panama-administrative-divisions) bajo [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), reducidos a nombres. La selección es dependiente. No garantiza cobertura de reparto ni exhaustividad de las divisiones recientes. Contrastar con el listado oficial vigente antes de producción.
