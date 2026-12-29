# Instalación y operación del portal Alheir

## 1. Preparar una base aislada

**Si ya instalaste la versión 001**, abre SQL Editor en el proyecto correspondiente y ejecuta solo [002_administrador.sql](../supabase/002_administrador.sql) con la cuenta de administración de la base. Esta actualización añade el rol, mantiene las cuentas, los permisos y los PIN, y deja el puesto libre. No requiere volver a activar al propietario ni cargar el catálogo. Publica después el código actualizado.

**Instalación nueva**

Crea un proyecto de prueba en [Supabase](https://supabase.com/dashboard). En **SQL Editor**, ejecuta [001_alheir.sql](../supabase/001_alheir.sql) una sola vez como administrador de la base y después ejecuta [002_administrador.sql](../supabase/002_administrador.sql). El primer archivo instala el esquema privado `alheir`, sus tablas y funciones, los permisos y las políticas RLS dentro de una transacción. El esquema `public` debe estar disponible en la API de datos. Mantén `alheir` fuera de los esquemas expuestos.

El script se diseñó para una instalación nueva. Si ya existe el esquema, revisa el entorno y los respaldos antes de aplicar cualquier cambio. El proyecto anterior usaba SQLite o libSQL. No se leen, convierten ni borran esas bases automáticamente. Las cuentas administrativas anteriores no autentican en este sistema.

## 2. Configurar el servidor

Usa Node 24 LTS. En un entorno de desarrollo privado, copia `.env.example` a `.env.local`. Conserva este archivo fuera de Git, legible únicamente por la cuenta que ejecuta Node. Nunca uses el prefijo `VITE_` para las variables de la tabla.

| Variable | Cómo se configura |
| --- | --- |
| `SUPABASE_URL` | URL HTTPS del proyecto Supabase. |
| `SUPABASE_SERVICE_ROLE_KEY` | Clave privada del servidor obtenida en las claves de API del proyecto. Se admite el JWT de `service_role` o la clave secreta de servidor. No uses la clave pública. |
| `ADMIN_PASSWORD` | Contraseña privada, aleatoria, de al menos 12 caracteres. Se reserva para activar y recuperar al propietario. |
| `ADMIN_SESSION_SECRET` | Secreto independiente de al menos 32 caracteres aleatorios. Debe ser idéntico en todas las instancias de este entorno. |
| `PUBLIC_SITE_URL` | Origen exacto de la aplicación, con protocolo y puerto si corresponde. Usa `http://localhost:5173` para Vite o HTTPS para un dominio remoto. |
| `PORTAL_ENABLED` | Usa `true` para activar el portal. Cualquier otro valor bloquea los accesos administrativos. |

Genera el secreto en una terminal de confianza y guárdalo en un gestor de secretos.

```sh
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

Una vez verificado que el proyecto elegido es el de pruebas, instala y carga el catálogo.

```sh
npm ci
npm run db:init
npm run dev
```

El comando de inicialización crea la configuración con el ITBMS del 7 % y el catálogo de referencia de 217 artículos si la tienda está vacía. No crea empleados, PIN, clientes ni pedidos. No sustituye un catálogo existente. Abre `/admin` en el mismo origen. Si utilizas otra dirección actualiza `PUBLIC_SITE_URL` y reinicia Node.

## 3. Activar al propietario

1. Con acceso privado a SQL Editor, ejecuta esta sentencia en el proyecto correcto.

   ```sql
   select alheir.issue_key('activate');
   ```

2. Copia el valor en privado. Caduca en una hora y generar otro invalida el anterior. No compartas capturas del resultado.
3. Abre **/admin → Acceso del propietario → Activación**. Introduce el nombre completo, la contraseña privada, la clave recién emitida y el PIN dos veces.
4. Inicia sesión con el PIN personal. Revisa **Configuración → Base de datos** y comprueba que aparezca Supabase conectado. Hay un único propietario principal. Puede delegar el acceso completo a una segunda persona desde Equipo.

La clave se conserva como huella SHA-256. La base la consume en la misma transacción que crea la cuenta. Un fallo de validación no consume una clave válida. El inicio normal solicita únicamente el PIN.

## 4. Dar acceso al equipo

En **Equipo → Añadir empleado**, indica nombre y cargo. Escribe un PIN de seis dígitos o elige **Generar PIN**. Confírmalo manualmente. La opción para mostrarlo solo está disponible mientras se introduce. Comunícalo al empleado mediante un canal privado antes de cerrar el formulario. Evita fechas, repeticiones y secuencias. El índice de unicidad incluye cuentas inactivas.

| Permiso | Alcance |
| --- | --- |
| Productos | Editar catálogo y existencias, importar y exportar CSV. |
| Inventario | Consultar stock y movimientos. La edición requiere Productos. |
| Pedidos | Ver pedidos, cancelar pendientes y avanzar estados de preparación y entrega. |
| Pagos | Confirmar o revertir los pagos manuales. Requiere Pedidos. Los pagos integrados de Yappy tienen verificación protegida. |
| Cotizaciones | Ver propuestas y descargar sus resúmenes. |
| Clientes | Consultar el directorio de cuentas. Los datos asociados a pedidos o cotizaciones dependen de los permisos correspondientes. |
| Consultas | Gestionar mensajes, soporte, garantías, devoluciones y solicitudes del boletín. |
| Marketing | Editar campañas, beneficios y cupones. |
| Finanzas | Ver el importe y el número de pagos confirmados en Resumen. |
| Configuración | Identidad, contacto, entregas, métodos de pago e impuestos. |
| Equipo | El propietario y el administrador gestionan empleados, permisos, PIN e historial. Solo el propietario asigna o retira el rol de administrador. |

Los permisos reflejan los módulos que existen en la tienda. La pasarela [Yappy V2](yappy-boton.md) es opcional. La agenda y la mensajería en vivo siguen pendientes. Guardar cambios de empleado, renovar un PIN o desactivar la cuenta invalida sus sesiones. Una cuenta reactivada tiene que autenticarse otra vez. En **Equipo → Historial de actividad**, filtra por empleado y carga páginas anteriores. Cada evento conserva fecha, actor, acción, módulo y registro afectado. Las fechas se presentan en hora de Panamá.

### Asignar o retirar al administrador adicional

1. Inicia sesión como propietario y abre **Equipo**. Si aún no existe la cuenta, usa **Añadir empleado**. Elige permisos individuales que pueda conservar si le retiras la administración.
2. En la ficha de una persona activa, pulsa **Asignar administrador** y revisa su nombre antes de pulsar **Confirmar asignación**. Su sesión se cierra y puede volver a entrar con su propio PIN.
3. El administrador tiene el mismo resumen y acceso a todos los módulos, incluidos pagos, configuración, Equipo e historial. No puede cambiar su propia cuenta desde Equipo, modificar al propietario ni delegar el rol. La recuperación con contraseña privada y clave de Supabase sigue reservada al propietario.
4. Para cambiar de administrador, selecciona **Retirar rol de administrador → Confirmar retiro** en la ficha actual. La cuenta vuelve a sus permisos individuales. Desactivarla también libera el puesto y reactivarla no le devuelve el rol. Cada cambio cierra sus sesiones y queda en el historial.

## 5. Recuperar al propietario

1. Si se perdió la contraseña privada, cámbiala desde el gestor de secretos del servidor y reinicia el proceso de forma controlada. Verifica la identidad de quien solicita el cambio y registra la intervención.
2. En SQL Editor genera una clave de recuperación.

   ```sql
   select alheir.issue_key('recover');
   ```

3. En una sesión cerrada abre **/admin → Acceso del propietario → Recuperación**. Introduce la contraseña privada vigente, la clave temporal y un PIN nuevo, confirmado dos veces.
4. La recuperación cierra las sesiones del propietario y conserva su identidad, sus permisos y el historial. Inicia sesión con el nuevo PIN y revisa el evento. Para un empleado utiliza **Equipo → Renovar PIN**.

Guarda una copia protegida de `ADMIN_SESSION_SECRET`. Se usa en los índices HMAC de PIN, en su verificación y en las sesiones. Cambiarlo invalida sesiones y hace que los PIN anteriores dejen de coincidir. Ante pérdida del secreto, bloquea el portal, respalda la base, configura un nuevo secreto y habilita el acceso en un entorno restringido. Recupera al propietario y renueva los PIN de los empleados antes de reabrir. No alternes secretos entre instancias que comparten base.

## 6. Seguridad y despliegue

- Las tablas privadas tienen RLS y políticas de denegación para `anon` y `authenticated`. Se revoca el acceso directo a los objetos. La función `public.alheir_rpc` solo permite ejecución a `service_role`. La clave de servicio es privilegiada. El backend y la función SQL verifican sesiones, estado y permisos antes de leer o cambiar datos administrativos. La función SQL proyecta solo los módulos permitidos.
- Cada PIN tiene un índice HMAC-SHA256 y un verificador scrypt con sal aleatoria de 16 bytes y una entrada HMAC independiente. No se devuelve la credencial en las fichas. Los tokens de sesión tienen 32 bytes aleatorios. Solo se guarda su HMAC. Las cookies `__Host-` duran un máximo de ocho horas. Las respuestas privadas llevan `no-store`. El panel y la API bloquean la indexación.
- La autenticación limita los intentos en ventanas de 15 minutos. Se admiten cinco por IP antes de bloquear nuevos intentos y 80 globales. Un inicio correcto reinicia el contador de su IP. Fuera de Vercel se usa la dirección del socket. Si un proxy comparte una IP entre clientes aplica un límite adicional en el perímetro y controla las cabeceras reenviadas. Usa HTTPS. Considera un segundo factor para información sensible.
- Para una futura publicación autorizada en Vercel selecciona Vite, Node 24, `npm ci`, `npm run build` y `dist`. Incluye el directorio `api`. Configura las seis variables en el servidor para cada entorno y separa proyectos de prueba y producción. Usa un dominio estable, pues el servidor comprueba el origen exacto. Protege los despliegues anteriores. Para Node propio usa `npm run build` y `npm start` detrás de HTTPS conservando Host. No sirvas el directorio del repositorio.
- Restringe el acceso al panel de Supabase y al proveedor de alojamiento, activa MFA en esas cuentas, desactiva registros de cuerpos HTTP, programa respaldos y prueba la restauración. Revisa las sesiones y los eventos antes de abrir el portal al personal.

## 7. Verificación

Ejecuta `npm run lint`, `npm test` y `npm run e2e` con Chromium instalado. Las pruebas usan PostgreSQL embebido temporal y el mismo SQL con roles independientes, sin acceder a Supabase remoto. Antes de publicar comprueba en un proyecto de prueba la conexión PostgREST real, activación, acceso limitado, revocación, recuperación, registros y compra concurrente. El frontend de referencia no confirma que el servidor esté conectado.
