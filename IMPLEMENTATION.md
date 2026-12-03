# IMPLEMENTATION.md — MQTT Explorer Web

Documentación técnica: arquitectura, módulos, flujo de datos y despliegue.

---

## 1. Visión general

**MQTT Explorer Web** es un cliente MQTT que funciona íntegramente en el navegador. No hay backend: son archivos estáticos servidos por NGINX (o cualquier servidor web). La conexión con el broker es directa, por **WebSocket** (`ws://` o `wss://`), con `mqtt.js`.

```
┌──────────────────────── Navegador ────────────────────────┐
│  ┌────────────┐    ┌──────────────┐    ┌───────────────┐  │
│  │  React UI  │◀──▶│   Stores     │◀───│  mqttClient   │  │
│  │ Componentes│    │  (Zustand)   │    │  (mqtt.js)    │  │
│  └────────────┘    └──────────────┘    └───────┬───────┘  │
└────────────────────────────────────────────────┼──────────┘
                                                 │ ws / wss
                                                 ▼
                                          Broker MQTT

NGINX solo sirve dist/ bajo /mqtt-explorer/; no participa en la conexión MQTT.
```

| Capa | Tecnología |
|---|---|
| UI | React 18 |
| Build | Vite 8 |
| Lenguaje | TypeScript 5 |
| MQTT | mqtt.js 5 |
| Estado global | Zustand 4 |
| Estilos | CSS con variables |
| Fuentes | Inter y JetBrains Mono, incluidas en el build (`@fontsource`) |
| Persistencia | localStorage (perfiles y tema) |
| Tests y calidad | Vitest, ESLint |
| Servidor | NGINX en Docker |

---

## 2. Estructura

```
src/
├── main.tsx                 # Arranque de React, fuentes y tema
├── version.ts               # Versión visible (v.AAAAMMDD)
├── vite-env.d.ts            # Tipos de las variables de entorno de Vite
├── App.tsx                  # Layout y conexión entre cliente MQTT y store
├── index.css
├── lib/                     # Lógica sin interfaz
│   ├── mqttClient.ts
│   ├── validation.ts
│   ├── payload.ts
│   ├── format.ts
│   ├── diff.ts
│   ├── clipboard.ts
│   └── lib.test.ts
├── store/
│   ├── mqttStore.ts
│   ├── profileStore.ts
│   ├── themeStore.ts
│   └── stores.test.ts
├── components/
└── types/index.ts
```

---

## 3. Tipos principales (`src/types/index.ts`)

### `ConnectionProfile`

| Campo | Tipo | Descripción |
|---|---|---|
| `id`, `name` | `string` | Identificador y nombre |
| `host`, `port` | `string`, `number` | Broker |
| `protocol` | `'ws' \| 'wss'` | Transporte |
| `path` | `string` | Ruta del endpoint WebSocket |
| `clientId` | `string` | Vacío = autogenerado |
| `username`, `password` | `string` | Credenciales opcionales |
| `rememberPassword` | `boolean` | Si es `false`, la contraseña solo vive en memoria |
| `readOnly` | `boolean` | Impide publicar |
| `mqttVersion` | `4 \| 5` | 3.1.1 o 5.0 |
| `keepalive` | `number` | Segundos (0 = desactivado) |
| `subscriptions` | `string[]` | Filtros a suscribir |

### `MqttMessage`

`seq` (identificador local, usado como clave de React), `topic`, `payload` (texto, o volcado hexadecimal), `isBinary`, `truncated`, `size`, `qos`, `retain`, `timestamp`.

### `TopicNode`

`name`, `fullPath`, `children`, `latestMessage?`, `messageCount` (mensajes del subárbol), `topicCount` (descendientes que han recibido algún mensaje), `isExpanded`, `lastOwnMessage?` y `lastSubtreeMessage?` (hora del último mensaje propio y del subárbol, para el resaltado).

Un topic puede tener niveles vacíos (`/a` tiene un primer nivel `""`), así que `""` es una ruta válida y la ausencia de selección se representa con `null`.

---

## 4. Cliente MQTT (`src/lib/mqttClient.ts`)

Instancia única `mqttBrowserClient`.

| Método | Descripción |
|---|---|
| `connect(opts)` | Conecta. Resuelve `{success, error?, cancelled?}` una sola vez |
| `disconnect()` | Cierra la conexión o anula el intento en curso |
| `publish(args)` | Publica; rechaza si la conexión es de solo lectura o el topic lleva comodines |
| `onMessage`, `onStatus`, `onWarning` | Registran callbacks y devuelven la función para darse de baja |

### Ciclo de vida

```
connect() ──▶ connecting ──▶ connected ◀──▶ reconnecting
                  │               │               │
                  ▼               └──────┬────────┘
                error ◀── CONNACK fatal ─┤
                                         ▼
                           disconnect() ──▶ disconnected
```

- **Primer intento fallido** (error, cierre o 12 s sin respuesta): se llama a `end()` y no se reintenta.
- **Conexión perdida** tras haber conectado: `mqtt.js` reintenta cada 3 s y se emite `reconnecting`.
- **CONNACK fatal** durante la reconexión (credenciales, autorización, versión): se abandona con `error`.
- Los eventos de un cliente ya sustituido se ignoran (`isCurrent`).
- La suscripción se hace solo en la primera conexión; al reconectar la repite `mqtt.js`.
- Un SUBACK denegado genera un aviso (`onWarning`).

El TLS de `wss://` lo gestiona el navegador; la aplicación no puede configurar CA ni certificados de cliente.

---

## 5. Otros módulos de `lib/`

- **`validation.ts`**: host, puerto, keepalive, filtros de suscripción, topic de publicación y construcción de la URL (con ruta e IPv6).
- **`payload.ts`**: decodifica UTF-8 estricto; si falla o hay bytes nulos, volcado hexadecimal. Recorta a 1 MiB (16 KiB en binario).
- **`format.ts`**: convierte JSON y XML en una lista de tokens que React pinta como elementos. No se genera HTML con datos del broker. El JSON se reindenta sin `JSON.stringify`, de modo que números como `9007199254740993` o `1.0` no cambian. No se resalta por encima de 100 000 caracteres.
- **`diff.ts`**: diff por tokens (LCS) tras descartar el principio y el final comunes. Devuelve `null` si el coste es excesivo.
- **`clipboard.ts`**: `navigator.clipboard` solo existe con HTTPS o en `localhost`; por HTTP se usa `execCommand('copy')`.

---

## 6. Stores

### 6.1 `mqttStore.ts`

- **Agrupación**: `enqueueMessage` acumula mensajes y `flush` los aplica juntos cada 150 ms.
- **Árbol inmutable**: `applyToTree` copia solo los nodos del camino afectado. Los demás conservan su identidad y, al estar memorizados, no se repintan. No se deben mutar los nodos.
- **Límites** (`LIMITS`): 200 mensajes por topic, 20 000 entradas y 32 Mi caracteres de historial en total (se descarta lo más antiguo) y 20 000 topics (los nuevos se ignoran, con aviso).
- **Estadísticas**: `totalTopics` cuenta topics que han recibido mensajes, no niveles intermedios. `tickRate` se llama cada segundo.
- `clearAll` vacía también los mensajes pendientes.

Los componentes deben suscribirse con selectores (`useMqttStore((s) => s.campo)`) y no al store completo.

### 6.2 `profileStore.ts`

- `persist` es el único punto de escritura en `localStorage` y elimina las contraseñas que no deban recordarse.
- `normalizeProfile` migra perfiles antiguos y copia solo los campos conocidos, con lo que desaparecen certificados o claves guardados por versiones anteriores. Los perfiles se reescriben al cargar.
- Perfiles por defecto: Mosquitto Test (8081, `/`), HiveMQ (8884, `/mqtt`) y EMQX (8084, `/mqtt`).

### 6.3 `themeStore.ts`

Tema `system`, `light` o `dark`, aplicado en el atributo `data-theme` de `<html>`.

---

## 7. Componentes

| Componente | Responsabilidad |
|---|---|
| `App` | Registra los callbacks del cliente, redimensionado de la barra lateral y layout |
| `ConnectionDialog` | Perfiles y formulario. El formulario se inicializa solo al montar |
| `Toolbar` | Tema y botón Connect/Disconnect (Disconnect también al conectar y reconectar) |
| `TopicTree` | Árbol memorizado, filtro, teclado (flechas, Enter, espacio) y resaltado de actividad (Web Animations API, según la antigüedad del mensaje) |
| `TopicFilter` | Filtro de topics (`⌘K` / `Ctrl+K`) |
| `MessageDetail` | Último mensaje, formato, copiar y borrar retenido (con confirmación) |
| `MessageHistory` | Historial; cada fila está memorizada |
| `PublishPanel` | Publicación; no disponible en solo lectura; confirma antes de usar retain |
| `StatusBar` | Estado, URL, avisos y estadísticas |

Al desconectar el usuario se borra todo y se abre el diálogo. Ante un corte o un error se **conservan** los datos recibidos.

---

## 8. Build y despliegue

```bash
npm run dev        # Vite en http://localhost:5173/mqtt-explorer/
npm run lint
npm test
npm run build      # tsc --noEmit && vite build
```

### Docker

Dockerfile multietapa: `node:26-alpine` compila y `nginx:1.31-alpine` sirve `dist/` en `/usr/share/nginx/html/mqtt-explorer`.

```bash
docker build -t mqtt-explorer-web .
docker run -p 8080:80 mqtt-explorer-web
# → http://localhost:8080/mqtt-explorer/
```

### Versión visible

El `Dockerfile` pasa la fecha del día en `VITE_BUILD_DATE` (zona `Europe/Madrid`; se cambia con `--build-arg BUILD_TZ=...`). Sin esa variable se usa `MANUAL_DATE` de `src/version.ts`.

Docker reutiliza su caché: si no ha cambiado ningún fichero, la imagen no se vuelve a compilar y conserva la fecha anterior. Para forzar la fecha del día:

```bash
docker build --no-cache-filter build -t mqtt-explorer-web .
```

### NGINX

- `/` y `/mqtt-explorer` redirigen a `/mqtt-explorer/` con rutas relativas (`absolute_redirect off`), conservando el puerto.
- Assets con hash: caché de un año; el resto: `no-cache` con fallback a `index.html`.
- Cualquier otra ruta devuelve 404.
- `security-headers.inc` se incluye en el `server` y en cada `location` que declara `add_header`, porque NGINX no los hereda en ese caso.

### Content-Security-Policy

- `connect-src` permite cualquier `ws:`/`wss:` porque el broker lo elige el usuario.
- `worker-src blob:` lo necesita el temporizador de keepalive de `mqtt.js`.
- `font-src 'self'`: por eso `vite.config.ts` fija `assetsInlineLimit: 0` (sin recursos en `data:`).

---

## 9. Brokers con WebSocket

Configuración de Mosquitto:

```
listener 1883

listener 9001
protocol websockets

# Autenticación y permisos
allow_anonymous false
password_file /mosquitto/config/passwd
acl_file /mosquitto/config/acl
```

WebSocket con TLS:

```
listener 9443
protocol websockets
certfile /path/to/cert.pem
keyfile /path/to/key.pem
```

Para exigir certificado de cliente, añadir `cafile` y `require_certificate true`, e instalar el certificado en el navegador.

---

## 10. Seguridad

- Contraseñas: guardadas solo si se marca *Remember password*, sin cifrar.
- `localStorage` es compartido por todo el origen.
- Con la app en `https://` el navegador bloquea `ws://`.
- Con la app en `http://` o el broker en `ws://`, las credenciales viajan sin cifrar.
- El modo solo lectura evita errores del usuario; **no** sustituye a las ACL del broker.
