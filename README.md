# Proyectos Alheir × Jey Cee

Tienda demostrativa para Panamá en español y USD. **Usa datos ficticios**. Funciona en un solo navegador. Los formularios, pagos, pedidos, mensajes y sincronizaciones son locales. La cuenta y el administrador carecen de autenticación real. El código no se conecta a la web existente.

## Ejecutar en Mac

Instala Node.js 24 LTS con npm. Abre Terminal en la carpeta del repositorio y ejecuta

```sh
npm install
npm run dev
```

Abre la dirección que imprime Vite, normalmente http://localhost:5173. Con el archivo de bloqueo ya disponible también puedes usar `npm ci`. Para revisar el paquete optimizado ejecuta `npm run build` y después `npm run preview`. El contenido compilado queda en `dist`. No hacen falta claves.

## Recorrido de presentación

1. En la portada prueba las cinco campañas y el menú. Busca **lapto hp** o un SKU como **ALH-1001**. Filtra y comparte la URL. Desde las tarjetas puedes marcar favoritos, abrir la vista rápida o añadir hasta cuatro referencias al comparador.
2. Abre una ficha, selecciona la configuración y añade unidades. En el carrito prueba **ALHEIR10** (10 %) o **BIENVENIDO5** (5 %). Solo se aplica uno a la vez. El ITBMS inicial del 7 % se calcula después del descuento y antes de sumar el envío. El envío a domicilio de ejemplo cuesta USD 5 y el retiro USD 0.
3. En el checkout usa la cuenta demo o datos inventados. Como ejemplo de facturación usa Calle Demo y alex@example.com. Para el envío prueba Panamá, Panamá, Bella Vista. Elige un pago ficticio, confirma y descarga el PDF. En Seguimiento puedes consultar el número generado o PA-1000.
4. En `/empresas` busca varios artículos y ajusta cantidades. Escribe datos ficticios, un RUC de al menos cinco caracteres y DV de dos dígitos. Guarda y descarga la cotización desde el historial.
5. En `/cuenta` entra a un perfil de ejemplo sin contraseña o crea uno. Las compras se agrupan por correo. Favoritos, cotizaciones, solicitudes y preferencias son comunes al navegador.
6. En `/admin` cambia el estado del pedido y vuelve a Seguimiento. Para comenzar de nuevo usa **Restaurar datos** y confirma. También puedes eliminar la clave `alheir-demo-v1` de LocalStorage y recargar. Los cambios solo persisten en este origen y navegador. Recarga otras pestañas abiertas para verlos.

## Edición

- **Productos e inventario**. En Productos usa Crear, Editar, Duplicar o Eliminar. Edita nombre, marca, MPN, categoría, precio en USD, cantidad, bodega e imagen. Para una promoción, establece un precio anterior mayor al actual. Una referencia reservada en el carrito no se puede reducir por debajo de esas unidades. Exporta CSV para usar como plantilla. La importación local agrega o actualiza por SKU con prefijo ALH-. Conserva las columnas, las rutas de imagen del selector y la combinación de categoría y subcategoría. Usa punto decimal. No es una copia de seguridad de todos los campos.
- **Catálogo inicial**. En `src/data/catalog.ts` cada grupo indica categoría, subcategoría, foto, tipo y atributo. En cada fila usa `Marca modelo:precio:atributo/CPU/RAM/GB/resolución:foto`. Los últimos campos son opcionales. Separa productos con `|`. Al cambiar datos iniciales, restaura la demo para descartar la copia anterior. El orden determina el SKU inicial.
- **Fotos**. Sustituye los WebP numerados en `public/img` por imágenes cuadradas autorizadas de fondo blanco. Los recursos comerciales actuales son composiciones generadas por familia, no fotos oficiales de cada modelo. El recurso 64 es un SVG para licencias. Las características, el MPN, las promociones y la compatibilidad se simulan.
- **Campañas**. En Marketing edita título, etiqueta, botón, imagen y estado de cada banner, crea cupones y edita los beneficios. Las rutas iniciales y los destinos se definen en `src/config/shop.ts`. El banner principal usa hero.webp y mobile.webp. Las otras cuatro campañas usan b1.webp a b4.webp. Deja espacio para el título a la izquierda.
- **Identidad**. La marca horizontal combina una interpretación vectorial del ave de referencia en `public/bird.svg` con texto en `src/components/common.tsx`. Para sustituir el símbolo puedes cargar PNG o WebP de hasta 200 KB en Configuración. Para un logo completo sustituye el contenido de Logo. La paleta y estilos se editan en `src/styles/shop.css`. Los teléfonos, correos, horarios y perfiles sociales están pendientes de confirmación. Edita esos datos, el color de acción, los métodos habilitados, impuestos y envío desde Configuración.
- **Intcomex**. El simulador parte de las referencias externas del catálogo inicial y recalcula su precio usando el costo simulado y el multiplicador de la categoría, inicialmente 1.24. El margen mostrado se calcula sobre la venta. Rechaza listas vacías y valores inválidos.

## Navegación y pruebas

Las rutas principales son `/`, `/catalogo`, `/producto/ALH-1001`, `/ofertas`, `/marcas`, `/comparar`, `/favoritos`, `/carrito`, `/checkout`, `/confirmacion/:id`, `/seguimiento`, `/cuenta`, `/empresas`, `/blog`, `/blog/:id` y `/admin`. El pie enlaza las páginas de información y políticas provisionales de `src/data/content.ts`.

```sh
npm run lint
npm test
npx playwright install chromium
npm run e2e
npm run build
```

Playwright aprovecha Chromium del sistema en Linux si existe. Arranca Vite automáticamente y guarda capturas en `test-results`. Para medir en local inicia la vista previa y ejecuta `npx lighthouse http://localhost:4173 --view` con Chrome instalado. Las métricas dependen de la máquina. La demostración lleva `noindex, nofollow`, por lo que el control SEO de indexabilidad falla deliberadamente.

## Vercel y paso a producción

Para publicar **solo si se autoriza** importa el repositorio como proyecto Vite en Vercel, selecciona Node 24, instalación `npm ci`, compilación `npm run build` y directorio `dist`. El archivo `vercel.json` reescribe las rutas internas hacia index.html. Comprueba la recarga directa de una ficha y de `/catalogo`. Usa un entorno de prueba privado. Define `VITE_ADMIN=false` para desactivar la ruta de administración en esa compilación. No uses ninguna variable VITE_ para secretos.

Los contratos de `src/providers` son puntos de partida para un backend. Implementa WooCommerce en el servidor con credenciales en un almacén privado, convierte sus productos/variaciones al tipo Product y reemplaza la lectura del catálogo inicial por ese proveedor. Valida existencias, precios, cupones, impuestos, permisos y pedidos en servidor. Usa identificadores estables, webhooks verificados e idempotencia. Importa Intcomex a un área temporal, valida moneda, disponibilidad y márgenes antes de aplicar cambios. Yappy y BAC requieren un flujo autorizado con confirmación de servidor. La simulación local no sirve como confirmación de pago.

Antes de una venta real hacen falta autenticación y autorización, aislamiento de datos por usuario, persistencia de servidor, revisión legal, catálogo y marca aprobados, verificación de entregas, soporte y correos. Mantén el bloqueo de indexación en la demo. En una compilación independiente con datos reales revisados, configura metadatos canónicos y JSON-LD Product a partir de la ficha verificada y revisa robots.

## Referencias territoriales

La lista local de ejemplo en `src/data/panama.json` agrupa nombres de provincias, distritos y corregimientos. Usa nombres de [haza507/panama](https://github.com/haza507/panama) normalizados sin notas de referencia y conserva para comarcas datos jerárquicos de [Open Admin Data](https://github.com/open-admin-data/panama-administrative-divisions) bajo [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), reducidos a nombres. La selección es dependiente. No garantiza cobertura de reparto ni exhaustividad de las divisiones recientes. Contrastar con el listado oficial vigente antes de producción.

## Capturas de la demostración

En [docs/capturas](docs/capturas) se incluyen la [portada de escritorio](docs/capturas/inicio1440.webp), la [portada móvil](docs/capturas/inicio390.webp) y el [recorrido vertical completo](docs/capturas/portada-completa.webp). También se incluyen catálogo, producto, carrito, checkout y administrador a 390 y 1440 px. Estas imágenes documentan los datos de prueba y quedan fuera del paquete de producción.
