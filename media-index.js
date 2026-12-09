/* media-index.js — scan a local media folder into channel entries.
   Used by serve.js to generate media/index.m3u.

   Layout rules:
     media/Sport/f1/index.m3u8    -> one HLS channel "f1", group "Sport"
     media/Sport/clip.mp4         -> one file channel "clip", group "Sport"
     media/root.webm              -> group "Local media"
   A directory containing an .m3u8 is treated as a single HLS channel and is
   not walked further (segments live there). */

'use strict';

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');

const MEDIA_EXT = new Set([
  '.mp4', '.m4v', '.webm', '.ogv', '.mov', '.mkv',
  '.mp3', '.m4a', '.aac', '.ogg', '.flac', '.wav'
]);

const LIMIT = 5000;

function pretty(name) {
  return String(name)
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[._]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() || 'Untitled';
}

function ext(name) {
  return path.extname(name).toLowerCase();
}

function groupFor(rel) {
  if (!rel) return 'Local media';
  return rel.split('/')[0];
}

function encPath(rel) {
  return rel.split('/').map(encodeURIComponent).join('/');
}

async function scan(root) {
  const out = [];

  async function walk(dir, rel, depth) {
    if (out.length >= LIMIT || depth > 6) return;

    let entries;
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch (e) {
      return;
    }

    const files = entries.filter((e) => e.isFile());

    const playlists = files.filter((e) => /\.m3u8$/i.test(e.name));
    if (playlists.length) {
      const preferred = playlists.find((e) => /^(index|playlist|master|stream)/i.test(e.name)) || playlists[0];
      const segs = rel ? rel.split('/') : [];
      out.push({
        name: pretty(segs.length ? segs[segs.length - 1] : preferred.name),
        group: groupFor(rel),
        url: '/media/' + encPath((rel ? rel + '/' : '') + preferred.name),
        kind: 'hls'
      });
      return;
    }

    for (const f of files) {
      if (out.length >= LIMIT) return;
      if (!MEDIA_EXT.has(ext(f.name))) continue;
      out.push({
        name: pretty(f.name),
        group: groupFor(rel),
        url: '/media/' + encPath((rel ? rel + '/' : '') + f.name),
        kind: 'file'
      });
    }

    const dirs = entries.filter((e) => e.isDirectory());
    for (const d of dirs) {
      if (d.name.startsWith('.') || d.name === 'node_modules') continue;
      await walk(path.join(dir, d.name), rel ? rel + '/' + d.name : d.name, depth + 1);
    }
  }

  await walk(root, '', 0);
  out.sort((a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name));
  return out;
}

function attr(v) {
  return String(v == null ? '' : v).replace(/\r?\n/g, ' ').replace(/"/g, "'");
}

function toM3U(entries, base) {
  const origin = String(base || '').replace(/\/+$/, '');
  const lines = ['#EXTM3U'];
  entries.forEach((e) => {
    const url = origin + e.url;
    lines.push('#EXTINF:-1 group-title="' + attr(e.group) + '",' + String(e.name).replace(/\r?\n/g, ' '));
    lines.push(url);
  });
  return lines.join('\n') + '\n';
}

module.exports = { scan, toM3U, pretty };
