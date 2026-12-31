FROM ghcr.io/home-assistant/base:latest
RUN apk add --no-cache nodejs
WORKDIR /app
COPY server.mjs logik.mjs strategien.mjs index.html ./
LABEL io.hass.type="app" io.hass.arch="aarch64|amd64"
CMD ["node", "/app/server.mjs"]
