/* library.js — portable import/export for the channel library.
   Pure functions with no DOM dependency, so they can be unit-tested. */

(function (global) {
  'use strict';

  function escAttr(v) {
    // Inside quoted attributes; M3U has no escape syntax, so drop double quotes.
    return String(v == null ? '' : v).replace(/\r?\n/g, ' ').replace(/"/g, "'");
  }

  function escName(v) {
    return String(v == null ? '' : v).replace(/\r?\n/g, ' ').trim();
  }

  function toM3U(channels) {
    var out = ['#EXTM3U'];
    (channels || []).forEach(function (c) {
      if (!c || !c.url || !c.name) return;
      var attrs = '';
      if (c.tvgId) attrs += ' tvg-id="' + escAttr(c.tvgId) + '"';
      if (c.tvgName) attrs += ' tvg-name="' + escAttr(c.tvgName) + '"';
      if (c.logo) attrs += ' tvg-logo="' + escAttr(c.logo) + '"';
      if (c.chno) attrs += ' tvg-chno="' + Number(c.chno) + '"';
      attrs += ' group-title="' + escAttr(c.group || 'Uncategorized') + '"';
      out.push('#EXTINF:-1' + attrs + ',' + escName(c.name));
      out.push(c.url);
    });
    return out.join('\n') + '\n';
  }

  function pick(c) {
    return {
      name: String(c.name || 'Unnamed channel'),
      tvgId: c.tvgId || '',
      tvgName: c.tvgName || '',
      group: c.group || 'Uncategorized',
      logo: c.logo || '',
      url: c.url,
      chno: Number(c.chno) || 0,
      radio: !!c.radio,
      sourceId: c.sourceId || '',
      sourceName: c.sourceName || ''
    };
  }

  function toBundle(sources, channels) {
    return {
      format: 'opentv.library',
      version: 2,
      exportedAt: new Date().toISOString(),
      sources: (sources || []).map(function (s) {
        return { id: String(s.id || ''), name: String(s.name || 'Playlist'), kind: s.kind || 'file' };
      }),
      channels: (channels || []).map(pick)
    };
  }

  function parseBundle(text) {
    var data;
    try {
      data = typeof text === 'string' ? JSON.parse(text) : text;
    } catch (e) {
      throw new Error('That file is not valid JSON.');
    }
    if (!data || typeof data !== 'object') throw new Error('That file is not an OpenTV library.');
    if (data.format && data.format !== 'opentv.library') throw new Error('That JSON is not an OpenTV library export.');

    var rawChannels = Array.isArray(data.channels) ? data.channels : [];
    var channels = rawChannels.filter(function (c) {
      return c && typeof c.url === 'string' && typeof c.name === 'string';
    });
    if (!channels.length) throw new Error('No usable channels in that library file.');

    var sources = (Array.isArray(data.sources) ? data.sources : []).filter(function (s) {
      return s && s.id && s.name;
    }).map(function (s) {
      return { id: String(s.id), name: String(s.name), kind: s.kind || 'file' };
    });
    if (!sources.length) {
      sources = [{ id: 'imported', name: 'Imported library', kind: 'file' }];
    }

    var known = Object.create(null);
    sources.forEach(function (s) { known[s.id] = s; });

    channels = channels.map(function (c) {
      var sid = known[c.sourceId] ? c.sourceId : sources[0].id;
      return {
        name: c.name,
        tvgId: c.tvgId || '',
        tvgName: c.tvgName || '',
        group: c.group || 'Uncategorized',
        logo: c.logo || '',
        url: c.url,
        chno: Number(c.chno) || 0,
        radio: !!c.radio,
        sourceId: sid,
        sourceName: known[sid] ? known[sid].name : sources[0].name
      };
    });

    return { sources: sources, channels: channels };
  }

  global.Library = { toM3U: toM3U, toBundle: toBundle, parseBundle: parseBundle };
})(typeof window !== 'undefined' ? window : globalThis);
