# Proyectos Alheir

Tienda en español para Panamá, con precios en USD y un panel en `/admin`. React y Vite sirven la interfaz. Una API de Node.js valida las operaciones y guarda los datos en SQLite o libSQL. La primera ejecución crea las tablas y carga las 217 referencias de ejemplo.

[Portada](docs/capturas/inicio1440.webp) · [Catálogo](docs/capturas/catalogo1440.webp) · [Panel de escritorio](docs/capturas/admin1440.webp) · [Panel móvil](docs/capturas/admin390.webp) · [Todas las capturas](docs/capturas)

## Arranque local

Usa Node.js 24 LTS y npm desde la raíz del repositorio.

```sh
npm ci
npm run admin:create
npm run dev
```

Abre la dirección que muestra Vite, normalmente http://localhost:5173. Añade `/admin` para entrar con el correo y la contraseña que creaste en la terminal. El comando oculta la contraseña y pide de 14 a 128 caracteres. Para cambiarla y cerrar las sesiones de ese administrador ejecuta `npm run admin:create -- --rotate`. Los formularios públicos solo crean clientes. Usa un correo diferente para el administrador.

Los procesos automatizados pueden pasar `ADMIN_EMAIL` y `ADMIN_PASSWORD` al comando de creación mediante variables temporales privadas. La aplicación funciona sin guardar esas variables. Evita compartir contraseñas, claves o archivos de entorno.

### Servidor Node con disco persistente

Sin configuración remota se utiliza `.private/shop.sqlite`. El directorio está excluido de Git. Consérvalo entre versiones, limita el acceso al usuario del servicio y programa copias de seguridad de SQLite con pruebas de restauración.

```sh
npm run build
npm start
```

El servidor atiende la aplicación compilada y `/api/shop` en http://127.0.0.1:3000. Puedes ajustar `HOST` y `PORT`. Para acceso público utiliza HTTPS y conserva la cabecera Host al configurar el proxy. Publica únicamente el contenido estático de `dist` y el controlador de la API. Los archivos de la raíz y la base deben permanecer privados.

### Vercel y base de datos remota

1. Crea una base Turso/libSQL y un token de acceso con permisos de escritura. Separa las bases de pruebas y producción.
2. Configura `TURSO_DATABASE_URL` (dirección `libsql://` o `https://`) y `TURSO_AUTH_TOKEN` como variables privadas del proyecto Vercel. Nunca uses el prefijo `VITE_` para las credenciales.
3. En una terminal de confianza, pon ambas variables en el entorno o en `.env.local` usando `.env.example` como guía. Ejecuta `npm run admin:create` contra esa misma base antes de abrir el registro a clientes. Retira las credenciales locales cuando termines. El comando y el servidor Node leen `.env.local`.
4. Elige Vite, Node 24, `npm ci`, `npm run build` y `dist`. Despliega el repositorio completo con `api/shop.ts` y `vercel.json`. Vuelve a desplegar al cambiar las variables. `VITE_ADMIN=false` oculta la ruta del panel. La API comprueba el rol en el servidor en cada operación administrativa.
5. Comprueba la recarga de una ficha, el acceso a `/admin` y la persistencia de un cambio desde otro dispositivo en un entorno de pruebas.

Vercel requiere la conexión remota. Si la API no responde al arrancar, aparece un aviso y se puede explorar el catálogo de referencia sin finalizar compras. Una base nueva se inicializa una vez. Las ediciones de otra instalación o de la versión antigua en el navegador no se migran automáticamente.

## Operación

- **Resumen** muestra ingresos con pago confirmado, pedidos pendientes, referencias con pocas unidades, consultas y artículos más vendidos. Usa el botón de actualización para traer cambios de otros dispositivos.
- **Productos e inventario** permite crear, editar, duplicar, eliminar y revisar movimientos. Para importar, usa el CSV exportado como plantilla. Se actualiza por SKU, con prefijo `ALH-`, precio decimal con punto, stock entero, categoría y subcategoría compatibles. Elige una imagen de la biblioteca o una URL HTTPS pública de confianza con permiso de uso. El CSV contiene una parte de la ficha y no sustituye una copia de la base.
- **Pedidos** permite buscar por cliente, correo y número, filtrar por estado y descargar el resumen. Al registrar el pedido se reservan existencias. Verifica el pago por un canal externo antes de confirmarlo. Al cancelar un pedido pendiente se reponen sus unidades una sola vez. No se pueden borrar artículos con reservas pendientes.
- **Cotizaciones** conserva solicitudes de `/empresas` con sus productos e importes. No descuenta unidades. Los PDF son resúmenes sin validez fiscal.
- **Clientes y consultas** reúne perfiles, contactos de pedidos, solicitudes de soporte, garantías, devoluciones y altas al boletín. Puedes marcar los casos como resueltos o reabrirlos. El cliente ve el estado en Mi cuenta → Notificaciones.
- **Marketing y configuración** controla campañas, beneficios, cupones, datos de contacto, logo, color, entrega, impuestos y métodos de pago. El ITBMS inicial es del 7 % sobre el subtotal tras el descuento. El envío se añade al final. La tarifa inicial es USD 5 a domicilio y USD 0 para retiro. Una instalación nueva empieza sin cupones activos.

## Datos y acceso

El servidor recalcula los importes, valida existencias y guarda el pedido y la salida de inventario en una sola transacción. Las solicitudes de compra llevan un identificador para evitar duplicados. La revisión del catálogo impide sobrescribir cambios concurrentes.

Las contraseñas se protegen con scrypt y una sal por cuenta. Las sesiones duran ocho horas, con cookie HttpOnly y SameSite=Lax. El servidor comprueba el origen y limita los intentos. Los pedidos y las cotizaciones se asocian a la sesión del invitado o a la cuenta que hizo la operación. En `/seguimiento`, el número y el correo de compra permiten consultar el estado. El carrito, favoritos y preferencias se conservan por navegador.

## Antes de vender

Confirma precios, inventario, especificaciones, imágenes y garantías. Las imágenes iniciales son ilustrativas. Valida cobertura de reparto, datos comerciales y textos legales. La web conserva `noindex,nofollow` durante la revisión. La selección del método de pago no realiza un cobro. Los correos automáticos, la recuperación de contraseña de clientes y la sincronización con Intcomex quedan pendientes.

## Pruebas

```sh
npm run lint
npm test
npx playwright install chromium
npm run e2e
```

Playwright puede utilizar Chromium del sistema en Linux. Compila el sitio, arranca un servidor de prueba en el puerto 5194 y guarda capturas en `test-results`. Las pruebas utilizan bases temporales, usuarios ficticios y descuentos aislados. Cubren los permisos, el cálculo de importes, la compra simultánea de la última unidad, la cancelación, la gestión del catálogo, el seguimiento y la navegación adaptable.

## Referencias territoriales

La lista local de ejemplo en `src/data/panama.json` agrupa nombres de provincias, distritos y corregimientos. Usa nombres de [haza507/panama](https://github.com/haza507/panama) normalizados sin notas de referencia y conserva para comarcas datos jerárquicos de [Open Admin Data](https://github.com/open-admin-data/panama-administrative-divisions) bajo [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), reducidos a nombres. La selección es dependiente. No garantiza cobertura de reparto ni exhaustividad de las divisiones recientes. Contrastar con el listado oficial vigente antes de producción.
