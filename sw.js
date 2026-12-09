/* OpenTV service worker — offline app shell.
   Network-first for same-origin files so updates show up immediately;
   cached copy is the fallback when offline. Streams and the hls.js CDN
   are never cached here. */

'use strict';

var CACHE = 'opentv-shell-v5';
var ASSETS = [
  './',
  'index.html',
  'styles.css',
  'm3u.js',
  'library.js',
  'profiles.js',
  'app.js',
  'manifest.webmanifest',
  'icon.svg',
  'icon-maskable.svg',
  'sample-playlist.m3u',
  'test-streams.m3u',
  'playlists.json'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE)
      .then(function (cache) { return cache.addAll(ASSETS); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; })
        .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;

  var url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== location.origin) return;          // CDN / streams: passthrough
  if (url.pathname === '/__relay') return;              // local relay: never cached
  if (url.pathname.indexOf('/media/') === 0 || url.pathname.indexOf('/api/') === 0) return;
  if (req.headers.has('range')) return;                 // media range requests

  event.respondWith(
    fetch(req).then(function (res) {
      if (res && res.ok) {
        var copy = res.clone();
        caches.open(CACHE).then(function (cache) { cache.put(req, copy); });
      }
      return res;
    }).catch(function () {
      return caches.match(req).then(function (hit) {
        return hit || caches.match('index.html');
      });
    })
  );
});
