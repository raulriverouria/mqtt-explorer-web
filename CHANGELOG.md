# Changelog

Todos los cambios relevantes de **MQTT Explorer Web** se documentan en este fichero.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y el proyecto sigue [Versionado Semántico](https://semver.org/lang/es/).

## Cómo mantener este fichero

- Cada cambio se anota en **[Sin publicar]** a la vez que se hace.
- Si cambia el código de la aplicación, se actualiza también `MANUAL_DATE` en `src/version.ts` (la versión que se muestra fuera de Docker).
- Se explica qué cambia para quien usa o despliega la aplicación y, cuando no sea evidente, por qué.
- Las entradas se agrupan en estas categorías (solo las que tengan contenido):
  - **Al actualizar**: lo que hay que saber o hacer antes de desplegar.
  - **Seguridad**: vulnerabilidades corregidas y medidas de protección.
  - **Añadido**: funcionalidades nuevas.
  - **Cambiado**: cambios en funcionalidades existentes.
  - **Obsoleto**: lo que se retirará más adelante.
  - **Eliminado**: lo que ya no existe.
  - **Corregido**: errores resueltos.
- Al publicar una versión, **[Sin publicar]** pasa a llamarse `[X.Y.Z] - AAAA-MM-DD`, se actualiza `version` en `package.json` y se abre un nuevo **[Sin publicar]** vacío.
  - `X` (mayor): cambios incompatibles. `Y` (menor): funcionalidad nueva compatible. `Z` (parche): correcciones.

---

## [Sin publicar]

Revisión de seguridad, estabilidad y rendimiento de la aplicación.

### Al actualizar

- **El modo solo lectura queda activado en todos los perfiles**, también en los ya guardados. Para publicar hay que desmarcar *Read-only* y volver a conectar.
- Al abrir la aplicación se reescriben los perfiles guardados en `localStorage`: se eliminan los certificados y claves que pudiera haber y se añaden los campos nuevos. Las contraseñas ya guardadas se conservan. El campo `useTls` se mantiene para poder volver a la versión anterior.
- Los perfiles existentes usan la ruta WebSocket `/`, salvo los de HiveMQ y EMQX, que pasan a `/mqtt`.
- El `Dockerfile` necesita el fichero nuevo `security-headers.inc`. En una instalación manual de NGINX hay que copiarlo a `/etc/nginx/`.
- El servidor de desarrollo ya no se expone a la red. Para hacerlo: `npm run dev -- --host`.
- Hay dependencias nuevas: ejecutar `npm install`.

### Seguridad

- Corregido: **borrar un perfil guardaba en `localStorage` las claves privadas** de los certificados cargados en memoria.
- La contraseña solo se guarda si se marca *Remember password*. Antes se guardaba siempre, sin cifrar.
- Modo solo lectura por perfil, que impide publicar y borrar mensajes retenidos.
- Confirmación antes de borrar o reemplazar un mensaje retenido y antes de borrar un perfil.
- Los datos recibidos del broker ya no se insertan como HTML (`dangerouslySetInnerHTML`).
- NGINX envía `Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options` y `Referrer-Policy`, y no muestra su versión.
- Ya no son accesibles las páginas por defecto de NGINX (`/index.html`, `/50x.html`).
- Las fuentes se sirven desde la propia aplicación: no hay peticiones a Google Fonts.
- Avisos en el formulario al enviar una contraseña por `ws://` o al usar `ws://` desde una página HTTPS.
- Dependencias actualizadas: `npm audit` no informa de vulnerabilidades.

### Añadido

- La fila de un topic que recibe un mensaje se ilumina suavemente y se desvanece en unos dos segundos. Si el topic está en una rama cerrada, se ilumina la carpeta visible más cercana a él (la más profunda). Una carpeta abierta solo se ilumina por sus propios mensajes. El tono es el verde azulado de la app de macOS, también en el tema claro.
- Sin conexión, el árbol vacío indica *Not connected* en lugar de *No topics received yet.*
- Versión de la aplicación (`v.AAAAMMDD`) junto al título. En la imagen Docker es la fecha en que se construye (zona `Europe/Madrid`, configurable con `--build-arg BUILD_TZ=...`); fuera de Docker, la escrita en `src/version.ts`.
- Campo **WebSocket Path** en los perfiles de conexión.
- Opciones **Remember password** y **Read-only** en el diálogo de conexión.
- Validación de host, puerto, *keep alive*, filtros de suscripción y topic de publicación.
- Aviso en la barra de estado cuando el broker rechaza una suscripción o se alcanza el límite de topics.
- Vista hexadecimal para payloads binarios, y tamaño del mensaje en el detalle.
- Límites de memoria: 200 mensajes por topic, 20 000 entradas y 32 Mi caracteres de historial en total, y 20 000 topics. Los payloads de más de 1 MiB (16 KiB si son binarios) se recortan.
- Panel de publicación disponible sin tener un topic seleccionado.
- Diseño adaptado a pantallas estrechas.
- Manejo con teclado del árbol de topics y de la lista de perfiles, foco visible, y cierre del diálogo con `Escape`.
- Tests con Vitest (`npm test`), ESLint (`npm run lint`) y comprobación de tipos (`npm run typecheck`).

### Cambiado

- Ante un corte de conexión o un error se conservan el árbol y el historial. Solo se borran al desconectar o al iniciar una conexión nueva.
- Si falla el primer intento de conexión no se reintenta, y se muestra el motivo. Tras una conexión establecida sí se reintenta, salvo que el broker rechace las credenciales, la autorización o la versión.
- El botón **Disconnect** está disponible también mientras se conecta o reconecta, y **Cancel** anula un intento en curso.
- El contador **Topics** y la insignia de topics descendientes cuentan solo los que han recibido mensajes, no los niveles intermedios.
- **Copy** copia el payload original, no la versión formateada.
- El formato elegido (JSON, XML o RAW) se mantiene mientras no se cambie de topic.
- Cambiar entre `ws` y `wss` solo modifica el puerto si era el habitual del otro protocolo.
- Un *keep alive* de 0 lo desactiva; antes se sustituía por 60.
- Los mensajes entrantes se procesan agrupados cada 150 ms.
- Mejora de rendimiento: procesar 200 mensajes de unos 460 bytes con su topic seleccionado pasa de unos 24 s a menos de 1 s (medido en Chrome).
- `npm run build` comprueba los tipos antes de compilar.
- El JavaScript se divide en varios ficheros (aplicación, `mqtt` y React). Ninguno supera los 500 kB, y al actualizar la aplicación el navegador reutiliza las librerías en caché.
- La construcción de la imagen Docker ya no muestra el aviso de nueva versión de `npm` ni el de tamaño de los ficheros de Vite.
- Imagen base de ejecución fijada a `nginx:1.31-alpine`.
- Imagen base de construcción actualizada de `node:22-alpine` a `node:26-alpine` (LTS con soporte hasta abril de 2029). No cambia los ficheros que se publican.
- Documentación actualizada (`README.md` e `IMPLEMENTATION.md`).

### Eliminado

- Sección **TLS / Client Certificates** y la opción *Reject Unauthorized*: no tenían efecto, porque el navegador no permite configurar TLS en un WebSocket. Para mTLS hay que instalar el certificado de cliente en el sistema o en el navegador.
- Dependencias sin uso `chart.js` y `react-chartjs-2`, junto con estilos sobrantes.

### Corregido

- **+ New Profile** volvía al primer perfil, que podía sobrescribirse al guardar.
- **Copy** no funcionaba al servir la aplicación por HTTP.
- El formateo JSON alteraba los datos (por ejemplo, `9007199254740993` se mostraba como `9007199254740992` y `1.0` como `1`).
- Los perfiles por defecto de HiveMQ y EMQX no podían conectar.
- Con credenciales erróneas se reintentaba indefinidamente y no se mostraba el error.
- Al reconectar se enviaba dos veces la suscripción.
- Una reconexión podía cerrar el diálogo mientras se estaba usando.
- Los topics que empiezan por `/` aparecían sin nombre y su nivel raíz no se podía abrir.
- La tasa de mensajes por segundo no volvía a 0 al cesar el tráfico.
- El botón **Connect** no aplicaba los campos obligatorios y la tecla `Enter` no conectaba.
- La redirección de `/` perdía el puerto.
- Los assets enviaban la cabecera `Cache-Control` duplicada.

---

## [1.0.0] - 2026-06-21

Primera versión: cliente MQTT en el navegador sobre WebSocket, con gestor de perfiles, árbol de topics, detalle e historial de mensajes, publicación y despliegue con Docker y NGINX.

Cambios posteriores incluidos en esta versión, anteriores a este registro:

- 2026-07-30: la aplicación pasa a servirse bajo la ruta base `/mqtt-explorer/`.
- 2026-08-07: el script local de construcción (`construye`) deja de estar en el repositorio y se excluye de la imagen Docker.
