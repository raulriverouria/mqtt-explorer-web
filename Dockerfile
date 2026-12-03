# ── Build stage ──────────────────────────────────────────────────────────────
FROM node:26-alpine AS build

WORKDIR /app

# Sin avisos de nuevas versiones de npm: la versión la fija la imagen base
ENV NPM_CONFIG_UPDATE_NOTIFIER=false

# Install dependencies
COPY package.json package-lock.json ./
RUN npm ci

# Copy source and build
COPY . .

# La versión que muestra la app (v.AAAAMMDD) es la fecha de esta construcción.
# Se calcula con Node porque alpine no incluye las zonas horarias; si falla,
# la construcción se detiene.
ARG BUILD_TZ=Europe/Madrid
RUN VITE_BUILD_DATE="$(node -p "new Intl.DateTimeFormat('sv-SE', { timeZone: '$BUILD_TZ' }).format(new Date()).replaceAll('-', '')")" \
    && export VITE_BUILD_DATE \
    && echo "Version: v.$VITE_BUILD_DATE" \
    && npm run build

# ── Runtime stage ────────────────────────────────────────────────────────────
FROM nginx:1.31-alpine

# Copy custom nginx config
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY security-headers.inc /etc/nginx/security-headers.inc

# Copy built assets under /mqtt-explorer/
COPY --from=build /app/dist /usr/share/nginx/html/mqtt-explorer

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]