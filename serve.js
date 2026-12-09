#!/usr/bin/env node
/* Tiny zero-dependency static server for OpenTV.
   Usage:  node serve.js [port]        (default 8300)
   Listens on all interfaces so a TV on the same network can open it.

   Extra for local media:
     GET /media/index.m3u  -> generated playlist for files under ./media
     GET /playlists.json   -> catalog with "Local media (this server)" added
   Byte ranges are supported so MP4 seeking and HLS fMP4 work. */

'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const media = require('./media-index');

const ROOT = __dirname;
const MEDIA_ROOT = path.join(ROOT, 'media');
const PORT = Number(process.argv[2] || process.env.PORT || 8300);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.m3u': 'audio/x-mpegurl; charset=utf-8',
  '.m3u8': 'application/vnd.apple.mpegurl; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.ogv': 'video/ogg',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.ts': 'video/mp2t',
  '.m4s': 'video/iso.segment',
  '.aac': 'audio/aac',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
  '.wav': 'audio/wav',
  '.vtt': 'text/vtt; charset=utf-8',
  '.srt': 'text/plain; charset=utf-8'
};

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': 'Range, Content-Type',
  'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges'
};

let mediaCache = { at: 0, entries: [] };

function scanMedia(force) {
  if (!force && Date.now() - mediaCache.at < 2000) return Promise.resolve(mediaCache.entries);
  return media.scan(MEDIA_ROOT).then((entries) => {
    mediaCache = { at: Date.now(), entries: entries };
    return entries;
  });
}

function send(req, res, status, type, body, extra) {
  const headers = Object.assign({}, CORS, {
    'Content-Type': type,
    'Cache-Control': 'no-cache'
  }, extra || {});
  headers['Content-Length'] = Buffer.byteLength(body);
  res.writeHead(status, headers);
  res.end(req.method === 'HEAD' ? undefined : body);
}

function originOf(req) {
  const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
  const host = String(req.headers.host || 'localhost:' + PORT).replace(/[^a-z0-9.:[\]-]/gi, '');
  return proto + '://' + host;
}

const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS);
    res.end();
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch (e) {
    send(req, res, 400, 'text/plain; charset=utf-8', 'Bad request');
    return;
  }

  // Generated local-media playlist
  if (pathname === '/media/index.m3u') {
    scanMedia().then((entries) => {
      const text = media.toM3U(entries, originOf(req));
      send(req, res, 200, 'audio/x-mpegurl; charset=utf-8', text, { 'Cache-Control': 'no-store' });
    }).catch(() => send(req, res, 500, 'text/plain; charset=utf-8', 'Could not scan media'));
    return;
  }

  // Catalog + local media entry
  if (pathname === '/playlists.json') {
    scanMedia().then((entries) => {
      let data = { sources: [] };
      try { data = JSON.parse(fs.readFileSync(path.join(ROOT, 'playlists.json'), 'utf8')); } catch (e) { /* keep default */ }
      const sources = Array.isArray(data) ? data : (data && data.sources) || [];
      const list = entries.length
        ? [{ name: 'Local media (this server)', url: 'media/index.m3u', note: entries.length + ' items from the media folder' }].concat(sources)
        : sources;
      send(req, res, 200, 'application/json; charset=utf-8', JSON.stringify({ sources: list }, null, 2), { 'Cache-Control': 'no-store' });
    }).catch(() => send(req, res, 500, 'text/plain; charset=utf-8', 'Could not read catalog'));
    return;
  }

  if (pathname === '/') pathname = '/index.html';

  const target = path.resolve(ROOT, '.' + pathname);
  if (target !== ROOT && !target.startsWith(ROOT + path.sep)) {
    send(req, res, 403, 'text/plain; charset=utf-8', 'Forbidden');
    return;
  }

  fs.stat(target, (err, stat) => {
    if (err || !stat.isFile()) {
      send(req, res, 404, 'text/plain; charset=utf-8', 'Not found');
      return;
    }

    const headers = Object.assign({}, CORS, {
      'Content-Type': MIME[path.extname(target).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'Accept-Ranges': 'bytes'
    });

    if (req.method === 'HEAD') {
      headers['Content-Length'] = stat.size;
      res.writeHead(200, headers);
      res.end();
      return;
    }

    const range = req.headers.range;
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(String(range).trim());
      let start = m && m[1] !== '' ? parseInt(m[1], 10) : null;
      let end = m && m[2] !== '' ? parseInt(m[2], 10) : null;

      if (!m || (start === null && end === null)) {
        headers['Content-Range'] = 'bytes */' + stat.size;
        res.writeHead(416, headers);
        res.end();
        return;
      }
      if (start === null) { // suffix range: last N bytes
        start = Math.max(0, stat.size - end);
        end = stat.size - 1;
      }
      if (end === null || end >= stat.size) end = stat.size - 1;

      if (start > end || start >= stat.size) {
        headers['Content-Range'] = 'bytes */' + stat.size;
        res.writeHead(416, headers);
        res.end();
        return;
      }

      headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + stat.size;
      headers['Content-Length'] = end - start + 1;
      res.writeHead(206, headers);
      if (req.method === 'HEAD') { res.end(); return; }
      fs.createReadStream(target, { start: start, end: end }).pipe(res);
      return;
    }

    headers['Content-Length'] = stat.size;
    res.writeHead(200, headers);
    fs.createReadStream(target).pipe(res);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  const nets = os.networkInterfaces();
  const addrs = [];
  Object.keys(nets).forEach((name) => {
    (nets[name] || []).forEach((net) => {
      if (net.family === 'IPv4' && !net.internal) addrs.push(net.address);
    });
  });
  console.log('\n  OpenTV is running\n');
  console.log('  This computer   http://localhost:' + PORT);
  addrs.forEach((ip) => console.log('  Same network    http://' + ip + ':' + PORT));
  console.log('  TV mode         http://localhost:' + PORT + '/?tv=1');
  scanMedia(true).then((entries) => {
    if (entries.length) console.log('  Local media     ' + entries.length + ' items -> /media/index.m3u');
    else console.log('  Local media     none yet (put files in ./media)');
  }).catch(() => {});
  console.log('\n  Ctrl+C to stop.\n');
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') console.error('Port ' + PORT + ' is busy. Try: node serve.js 8301');
  else console.error(err.message);
  process.exit(1);
});
