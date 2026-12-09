# OpenTV container — static files served by the bundled zero-dependency server.

FROM node:22-alpine

WORKDIR /app

COPY index.html styles.css app.js m3u.js library.js profiles.js media-index.js serve.js ./
COPY manifest.webmanifest icon.svg icon-maskable.svg sw.js sample-playlist.m3u test-streams.m3u playlists.json ./
COPY media/README.txt ./media/

VOLUME ["/app/media"]

ENV PORT=8300
EXPOSE 8300

HEALTHCHECK --interval=30s --timeout=3s \
  CMD wget -q -O /dev/null http://127.0.0.1:8300/ || exit 1

CMD ["node", "serve.js", "8300"]
