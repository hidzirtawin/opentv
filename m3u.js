/* m3u.js — minimal, defensive M3U / M3U8 playlist parser.
   Handles the EXTINF variant used by IPTV playlists:
     #EXTM3U
     #EXTINF:-1 tvg-id="x" tvg-chno="12" tvg-logo="y" group-title="News",Channel Name
     http://host/stream.m3u8
   Also supports #EXTGRP (before or after #EXTINF), #EXTVLCOPT and blank lines. */

(function (global) {
  'use strict';

  var ATTR_RE = /([A-Za-z0-9_-]+)="([^"]*)"/g;

  function parseExtinf(line) {
    var out = { name: '', group: '', logo: '', tvgId: '', tvgName: '', chno: 0, radio: false };

    var m;
    var attrEnd = 0;
    ATTR_RE.lastIndex = 0;
    while ((m = ATTR_RE.exec(line))) {
      attrEnd = ATTR_RE.lastIndex;
      var key = m[1].toLowerCase();
      var val = m[2].trim();
      if (key === 'tvg-id') out.tvgId = val;
      else if (key === 'tvg-name') out.tvgName = val;
      else if (key === 'tvg-logo') out.logo = val;
      else if (key === 'tvg-chno') out.chno = parseInt(val, 10) || 0;
      else if (key === 'radio') out.radio = /^(true|1|yes)$/i.test(val);
      else if (key === 'group-title') out.group = val;
      else if (key === 'group') out.group = out.group || val;
    }

    // The title starts after the comma that follows the attributes (or after
    // the duration when there are none). Titles may legitimately contain commas
    // and quotes, so never search from the last quote.
    var comma = line.indexOf(',', attrEnd > 0 ? attrEnd : line.indexOf(':') + 1);
    if (comma > -1) out.name = line.slice(comma + 1).trim();
    if (!out.name) out.name = out.tvgName || 'Unnamed channel';
    return out;
  }

  function parse(text) {
    if (!text || typeof text !== 'string') return [];
    var lines = text.split(/\r?\n/);
    var channels = [];
    var pending = null;
    var group = '';
    var seen = Object.create(null);

    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i].replace(/^\uFEFF/, '').trim();
      if (!raw) continue;

      if (/^#EXTM3U/i.test(raw)) continue;

      if (/^#EXTGRP:/i.test(raw)) {
        group = raw.slice(8).trim();
        if (pending && !pending.group) pending.group = group;
        continue;
      }

      if (/^#EXTINF/i.test(raw)) {
        pending = parseExtinf(raw);
        if (!pending.group) pending.group = group;
        continue;
      }

      // #EXTVLCOPT, #KODIPROP, #EXT-X-*, etc.
      if (raw.charAt(0) === '#') continue;

      if (!pending) continue;

      // Only keep entries that look like a playable URL.
      if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) { pending = null; continue; }

      var key = raw + '|' + pending.name;
      if (seen[key]) { pending = null; continue; } // exact duplicate
      seen[key] = 1;

      pending.url = raw;
      pending.group = (pending.group || '').trim() || 'Uncategorized';
      pending.name = (pending.name || '').trim() || 'Unnamed channel';
      channels.push(pending);
      pending = null;
    }

    return channels;
  }

  global.M3U = { parse: parse };
})(window);
