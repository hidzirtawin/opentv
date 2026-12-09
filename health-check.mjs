#!/usr/bin/env node
/* health-check.mjs — probe an OpenTV library and keep what actually plays.
 *
 *   node health-check.mjs opentv-export.json
 *   node health-check.mjs opentv-export.json --https-upgrade
 *   node health-check.mjs opentv-export.json --group "Sports" --concurrency 12
 *
 * Writes:
 *   opentv-clean.json   same library format, only channels that answered
 *                       with 2xx + CORS, with http:// upgraded to https://
 *                       where the host supports it
 *   health-report.csv   one row per channel (host only, no stream URLs)
 *
 * Options:
 *   --https-upgrade        try https:// for every http:// channel
 *   --concurrency N        parallel probes (default 8)
 *   --timeout MS           per request (default 8000)
 *   --limit N              stop after N channels (try a sample first)
 *   --group REGEX          only channels whose group or name matches
 *   --out PATH             clean library path (default opentv-clean.json)
 *   --report PATH          CSV path (default health-report.csv)
 *
 * CORS is checked on the playlist/manifest only. A channel whose manifest
 * allows CORS can still fail if its segments don't — the browser enforces
 * that per request.
 */

'use strict';

import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const input = args.find((a, i) => !a.startsWith('--') && !/^\d+$/.test(a));

function flag(name) { return args.includes('--' + name); }
function opt(name, fallback) {
  const i = args.indexOf('--' + name);
  return i > -1 && args[i + 1] ? args[i + 1] : fallback;
}

const OPTS = {
  httpsUpgrade: flag('https-upgrade'),
  concurrency: Math.max(1, Number(opt('concurrency', 8)) || 8),
  timeout: Math.max(1000, Number(opt('timeout', 8000)) || 8000),
  limit: Number(opt('limit', 0)) || 0,
  group: opt('group', ''),
  out: opt('out', 'opentv-clean.json'),
  report: opt('report', 'health-report.csv')
};

if (!input) {
  console.error('Usage: node health-check.mjs <library.json> [--https-upgrade] [--concurrency N] [--timeout MS] [--limit N] [--group REGEX]');
  process.exit(1);
}

function readLibrary(file) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!data || !Array.isArray(data.channels)) throw new Error('Not an OpenTV library export (no channels array).');
  return data;
}

async function readHead(res, bytes) {
  if (!res.body) return '';
  const reader = res.body.getReader();
  try {
    const { value } = await reader.read();
    return value ? new TextDecoder().decode(value.slice(0, bytes)) : '';
  } finally {
    try { await reader.cancel(); } catch (e) { /* ignore */ }
  }
}

async function probeOnce(url, timeout) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    let res = await fetch(url, {
      signal: ctrl.signal,
      redirect: 'follow',
      headers: { Range: 'bytes=0-4095', 'User-Agent': 'OpenTV-healthcheck/1.0' }
    });
    if (res.status === 400 || res.status === 416) {
      res = await fetch(url, {
        signal: ctrl.signal,
        redirect: 'follow',
        headers: { 'User-Agent': 'OpenTV-healthcheck/1.0' }
      });
    }

    const status = res.status;
    const cors = res.headers.get('access-control-allow-origin');
    const type = res.headers.get('content-type') || '';
    const body = res.ok ? (await readHead(res, 2048)).trim() : '';

    if (!res.ok) return { state: 'http-error', status, detail: 'HTTP ' + status, cors: !!cors, type };

    const looksHls = /^#EXTM3U/i.test(body) || /mpegurl/i.test(type) || /\.m3u8($|\?)/i.test(url);
    const looksMedia = /^(video|audio)\//i.test(type) || looksHls;

    if (!looksMedia) return { state: 'not-stream', status, detail: type || 'unknown content', cors: !!cors, type };
    if (!cors) return { state: 'no-cors', status, detail: 'no Access-Control-Allow-Origin', cors: false, type };

    return { state: 'ok', status, detail: looksHls ? 'HLS' : 'media', cors: true, type };
  } catch (err) {
    return {
      state: err && err.name === 'AbortError' ? 'timeout' : 'network-error',
      detail: err && err.message ? err.message.slice(0, 120) : 'network error',
      cors: false
    };
  } finally {
    clearTimeout(timer);
  }
}

async function probe(channel) {
  let protocol = '';
  try { protocol = new URL(channel.url).protocol; } catch (e) { protocol = ''; }
  if (protocol !== 'http:' && protocol !== 'https:') {
    return { state: 'unsupported', detail: protocol || 'invalid URL', url: channel.url };
  }

  if (OPTS.httpsUpgrade && protocol === 'http:') {
    const secure = channel.url.replace(/^http:/i, 'https:');
    const up = await probeOnce(secure, OPTS.timeout);
    if (up.state !== 'network-error' && up.state !== 'timeout') {
      return Object.assign(up, { url: secure, upgraded: true });
    }
    const plain = await probeOnce(channel.url, OPTS.timeout);
    return Object.assign(plain, { url: channel.url, upgraded: false });
  }

  const result = await probeOnce(channel.url, OPTS.timeout);
  return Object.assign(result, { url: channel.url, upgraded: false });
}

function hostOf(url) {
  try { return new URL(url).hostname; } catch (e) { return '(invalid)'; }
}

function csvCell(v) {
  const s = String(v == null ? '' : v);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function writeOutputs(library, rows) {
  const kept = rows.filter((r) => r.result.state === 'ok');

  const keptIds = new Set(kept.map((r) => r.channel.id));
  const channels = kept.map((r) => {
    const c = Object.assign({}, r.channel);
    c.url = r.result.url;
    return c;
  });
  const usedSources = new Set(channels.map((c) => c.sourceId));
  const sources = (library.sources || []).filter((s) => usedSources.has(s.id));

  const clean = {
    format: 'opentv.library',
    version: 2,
    exportedAt: new Date().toISOString(),
    sources: sources,
    channels: channels
  };

  fs.writeFileSync(OPTS.out, JSON.stringify(clean, null, 2));

  const header = 'name,group,host,state,httpStatus,cors,upgraded,detail\n';
  const lines = rows.map((r) => [
    csvCell(r.channel.name),
    csvCell(r.channel.group),
    csvCell(hostOf(r.channel.url)),
    r.result.state,
    r.result.status || '',
    r.result.cors ? 'yes' : 'no',
    r.result.upgraded ? 'yes' : 'no',
    csvCell(r.result.detail)
  ].join(','));
  fs.writeFileSync(OPTS.report, header + lines.join('\n') + '\n');

  const counts = {};
  rows.forEach((r) => { counts[r.result.state] = (counts[r.result.state] || 0) + 1; });
  const upgraded = rows.filter((r) => r.result.upgraded).length;

  console.log('\nProbed ' + rows.length + ' channels:');
  Object.keys(counts).sort().forEach((k) => console.log('  ' + k.padEnd(14) + counts[k]));
  if (upgraded) console.log('  https upgraded ' + upgraded);
  console.log('\nKept ' + channels.length + ' playable channels in ' + OPTS.out);
  console.log('Report: ' + OPTS.report + '  (hosts only — no stream URLs)');
  console.log('Note: manifest CORS only; segment CORS can still block a channel.\n');

  // keep variable referenced in case of future stats
  void keptIds;
}

async function main() {
  let library;
  try {
    library = readLibrary(input);
  } catch (err) {
    console.error('Could not read ' + input + ': ' + err.message);
    process.exit(1);
  }

  let channels = library.channels.filter((c) => c && typeof c.url === 'string');
  if (OPTS.group) {
    let re;
    try { re = new RegExp(OPTS.group, 'i'); } catch (e) {
      console.error('Invalid --group regex: ' + e.message);
      process.exit(1);
    }
    channels = channels.filter((c) => re.test(c.group || '') || re.test(c.name || ''));
  }
  if (OPTS.limit) channels = channels.slice(0, OPTS.limit);

  console.log('Probing ' + channels.length + ' channels with ' + OPTS.concurrency + ' workers' +
    (OPTS.httpsUpgrade ? ' (https upgrade on)' : '') + '…');

  const rows = new Array(channels.length);
  let next = 0;
  let done = 0;

  async function worker() {
    for (;;) {
      const i = next++;
      if (i >= channels.length) return;
      const result = await probe(channels[i]);
      rows[i] = { channel: channels[i], result: result };
      done++;
      if (done % 25 === 0 || done === channels.length) {
        process.stdout.write('\r  ' + done + ' / ' + channels.length + '  ');
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(OPTS.concurrency, channels.length) }, worker));
  process.stdout.write('\n');

  writeOutputs(library, rows);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
