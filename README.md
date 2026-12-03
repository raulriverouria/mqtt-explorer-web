# MQTT Explorer Web

Un cliente MQTT estructurado que funciona **íntegramente en el navegador**. Sin Electron, sin backend: solo HTML, CSS y JavaScript servido por NGINX (o cualquier servidor estático).

Conecta directamente al broker MQTT mediante **WebSocket** (ws:// o wss://) usando mqtt.js, que funciona nativamente en el navegador.

---

## Características principales

| Característica | Descripción |
|---|---|
| **Gestor de conexiones** | Guarda múltiples perfiles de broker (host, puerto, protocolo, ruta WebSocket, autenticación, MQTT 3.1.1/5) |
| **Conexión por WebSocket** | Conexión directa desde el navegador mediante `ws://` o `wss://` |
| **Modo solo lectura** | Activado por defecto en cada perfil: impide publicar y borrar mensajes retenidos |
| **Reconexión** | Si se pierde la conexión se conservan los datos y se reintenta; el botón *Disconnect* detiene los reintentos |
| **Árbol de topics** | Vista jerárquica, colapsable y manejable con teclado |
| **Resaltado de actividad** | La fila que recibe un mensaje se ilumina un par de segundos; en una rama cerrada, la carpeta visible más cercana al topic |
| **Métricas en árbol** | Nodos con hijos: topics descendientes y mensajes del subárbol. Hojas: mensajes recibidos |
| **Detalle y formato** | JSON y XML indentados y coloreados sin alterar los datos; los payloads binarios se muestran en hexadecimal |
| **Historial** | Hasta 200 mensajes por topic, con diferencias respecto al anterior |
| **Publicación** | QoS, retain y confirmación antes de modificar mensajes retenidos |
| **Avisos** | Suscripciones rechazadas por el broker y límites de memoria alcanzados |
| **Adaptable** | Diseño para pantallas estrechas y tema claro/oscuro |

---

## Stack tecnológico

| Capa | Tecnología |
|---|---|
| Frontend | React + Vite |
| Lenguaje | TypeScript |
| Estilos | Vanilla CSS (variables CSS) |
| MQTT | mqtt.js (WebSocket) |
| Estado global | Zustand |
| Persistencia | localStorage |
| Tests y calidad | Vitest, ESLint |
| Servidor | NGINX (producción) |

---

## Estructura del proyecto

```
mqtt-explorer-web/
├── index.html                 # Entry point HTML (Vite)
├── vite.config.ts             # Configuración de Vite
├── nginx.conf                 # Configuración de NGINX para producción
├── security-headers.inc       # Cabeceras de seguridad (CSP, etc.)
├── eslint.config.js
├── Dockerfile                # Imagen Docker (build + NGINX)
├── package.json
├── tsconfig.json
└── src/
    ├── main.tsx               # Bootstrap de React
    ├── version.ts             # Versión visible (v.AAAAMMDD)
    ├── App.tsx                # Componente raíz
    ├── index.css              # Estilos globales
    ├── lib/                    # Lógica sin interfaz
    │   ├── mqttClient.ts       # Ciclo de vida de la conexión (mqtt.js)
    │   ├── validation.ts       # Validación de formulario y URL del broker
    │   ├── payload.ts          # Decodificación texto/binario
    │   ├── format.ts           # Formateo y resaltado JSON/XML
    │   ├── diff.ts             # Diferencias entre mensajes
    │   └── clipboard.ts        # Copiar, también por HTTP
    ├── store/
    │   ├── mqttStore.ts        # Árbol, historial y estadísticas (Zustand)
    │   ├── profileStore.ts     # Perfiles de conexión (localStorage)
    │   └── themeStore.ts       # Tema light/dark
    ├── components/
    │   ├── ConnectionDialog.tsx
    │   ├── Toolbar.tsx
    │   ├── TopicTree.tsx
    │   ├── TopicFilter.tsx
    │   ├── MessageDetail.tsx
    │   ├── MessageHistory.tsx
    │   ├── PublishPanel.tsx
    │   └── StatusBar.tsx
    └── types/
        └── index.ts            # Tipos compartidos
```

---

## Requisitos del broker

El navegador **no puede** abrir conexiones TCP directas (mqtt://), solo WebSocket. El broker debe tener un endpoint WebSocket habilitado. Algunos exigen una ruta concreta (campo *WebSocket Path*):

- **Mosquitto**: añadir `listener 9001` y `protocol websockets`
- **HiveMQ**: el broker público `broker.hivemq.com:8884` (wss, ruta `/mqtt`)
- **EMQX**: el broker público `broker.emqx.io:8084` (wss, ruta `/mqtt`)
- **Mosquitto test**: `test.mosquitto.org:8081` (wss)

---

## Desarrollo

```bash
# Instalar dependencias
npm install

# Servidor de desarrollo (http://localhost:5173/mqtt-explorer/)
npm run dev

# Comprobaciones
npm run lint
npm test

# Build de producción (comprueba tipos y genera dist/)
npm run build

# Preview del build
npm run preview
```

El servidor de desarrollo solo escucha en `localhost`. Para abrirlo a la red: `npm run dev -- --host`.

---

## Despliegue con NGINX

La aplicación se sirve bajo la ruta base `/mqtt-explorer/`. Tanto Vite (`base: '/mqtt-explorer/'`) como la configuración de NGINX están preparadas para ello: la raíz `/` redirige a `/mqtt-explorer/`.

### Opción 1: Docker (recomendado)

```bash
# Construir la imagen
docker build -t mqtt-explorer-web .

# Ejecutar el contenedor en el puerto 8080
docker run -p 8080:80 mqtt-explorer-web
```

Abrir `http://localhost:8080/mqtt-explorer/` en el navegador (la raíz `/` redirige automáticamente).

### Opción 2: NGINX manual

```bash
# Build
npm run build

# Copiar dist/ al directorio de NGINX bajo /mqtt-explorer/
sudo mkdir -p /usr/share/nginx/html/mqtt-explorer
sudo cp -r dist/* /usr/share/nginx/html/mqtt-explorer/

# Copiar configuración
sudo cp nginx.conf /etc/nginx/conf.d/default.conf
sudo cp security-headers.inc /etc/nginx/security-headers.inc

# Recargar NGINX
sudo nginx -s reload
```

### Opción 3: Cualquier servidor estático

El directorio `dist/` después de `npm run build` contiene archivos estáticos con rutas prefijadas con `/mqtt-explorer/`. Se puede servir con cualquier servidor web (NGINX, Apache, Caddy, `python -m http.server`, etc.) montando `dist/` en la ruta `/mqtt-explorer/`. Conviene replicar las cabeceras de `security-headers.inc`.

---

## Seguridad

### TLS y certificados de cliente (mTLS)

El TLS de `wss://` lo gestiona **el navegador**, no la aplicación: JavaScript no puede indicar CA, certificado de cliente ni desactivar la validación en una conexión WebSocket.

- El certificado del broker debe ser de confianza para el navegador. Con una CA propia, instálala en el sistema o en el navegador.
- Para mTLS, instala el certificado de cliente (PKCS#12) en el sistema o en el navegador; lo presentará cuando el broker lo pida.

### Credenciales

- La contraseña solo se guarda si marcas *Remember password*, y queda **sin cifrar** en `localStorage`.
- `localStorage` es común a todo el origen (esquema, host y puerto), aunque cambie la ruta. No sirvas desde el mismo origen aplicaciones en las que no confíes.
- Los perfiles de versiones anteriores se migran al abrir la aplicación: se eliminan los certificados o claves que hubieran quedado guardados, y las contraseñas ya guardadas se conservan.

### Cabeceras HTTP

`security-headers.inc` define una Content-Security-Policy estricta, `nosniff`, `X-Frame-Options` y `Referrer-Policy`. La app no carga nada de terceros (las fuentes van incluidas).

### Recomendaciones para el broker y el despliegue

La aplicación no puede proteger el broker. Conviene:

1. Exigir autenticación (`allow_anonymous false`) y definir ACL.
2. Cifrar el WebSocket (`wss://`) y servir la app por HTTPS, **en este orden**:
   1. Habilitar `wss` en el broker (listener TLS, o un proxy inverso `/mqtt` hacia el listener WebSocket).
   2. Comprobar que los perfiles conectan con `wss://`.
   3. Servir la app por HTTPS. A partir de ahí el navegador bloquea `ws://`.
