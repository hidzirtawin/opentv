#!/usr/bin/env node
/* Build a single portable HTML file:  node build.mjs  ->  dist/opentv.html
   Inlines CSS, the app scripts, and (if present) vendor/hls.min.js.
   The result works from a `file://` path or any static host. */

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const read = (p) => readFile(join(root, p), 'utf8');

const [html, css, m3u, app] = await Promise.all([
  read('index.html'),
  read('styles.css'),
  read('m3u.js'),
  read('app.js')
]);

const hlsPath = join(root, 'vendor/hls.min.js');
const hls = existsSync(hlsPath) ? await readFile(hlsPath, 'utf8') : null;

const hlsTag = hls
  ? `<script>${hls}</script>`
  : '<script src="https://cdn.jsdelivr.net/npm/hls.js@1/dist/hls.min.js"></script>';

let out = html
  .replace('<link rel="manifest" href="manifest.webmanifest">', '')
  .replace('<link rel="apple-touch-icon" href="icon.svg">', '')
  .replace('<link rel="stylesheet" href="styles.css">', () => `<style>\n${css}\n</style>`)
  .replace('<script src="https://cdn.jsdelivr.net/npm/hls.js@1/dist/hls.min.js"></script>', () => hlsTag)
  .replace('<script src="m3u.js"></script>', () => `<script>\n${m3u}\n</script>`)
  .replace('<script src="app.js"></script>', () => `<script>\n${app}\n</script>`)
  .replace('<title>', '<title>');

// Single-file build has no service worker file next to it.
out = out.replace("navigator.serviceWorker.register('sw.js')", "Promise.reject()");

await mkdir(join(root, 'dist'), { recursive: true });
const target = join(root, 'dist/opentv.html');
await writeFile(target, out);

const kb = (Buffer.byteLength(out) / 1024).toFixed(0);
console.log(`Built dist/opentv.html (${kb} KB${hls ? ', hls.js embedded' : ', hls.js from CDN'}).`);
