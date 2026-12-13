/* Cloudflare Pages Functions: local relay + relay marker.
 *
 * Pages serves the static OpenTV files. This middleware:
 *   GET /__relay?url=…   fetches a stream server-side (Cloudflare's network),
 *                        rewrites HLS playlists and streams media back.
 *   HTML responses       get <meta name="opentv-relay"> so the app enables
 *                        the same relay logic it uses with serve.js.
 *
 * The relay is same-origin only and refuses private/loopback targets.
 * It is not a public CORS proxy; do not advertise it as one.
 */

const RELAY_PATH = '/__relay';
const RELAY_TIMEOUT = 25000;
const MANIFEST_MAX = 8 * 1024 * 1024;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': 'Range, Content-Type',
  'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges'
};

export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);

  if (url.pathname === RELAY_PATH) return relay(request, url);

  const response = await context.next();
  const type = response.headers.get('content-type') || '';
  if (!type.includes('text/html')) return response;

  return new HTMLRewriter()
    .on('head', {
      element(el) {
        el.append('<meta name="opentv-relay" content="1">', { html: true });
      }
    })
    .transform(response);
}

async function relay(request, url) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'GET' && request.method !== 'HEAD') return fail(405, 'Method not allowed');
  if (!sameOrigin(request, url)) return fail(403, 'Relay is limited to this app');

  let target;
  try {
    target = new URL(url.searchParams.get('url') || '');
  } catch (e) {
    return fail(400, 'Bad relay URL');
  }

  if (target.protocol !== 'http:' && target.protocol !== 'https:') {
    return fail(400, 'Relay only supports http and https URLs');
  }
  if (target.pathname === RELAY_PATH) return fail(400, 'Relay cannot call itself');
  if (privateHost(target.hostname)) return fail(403, 'Private network targets are not relayed');

  const headers = new Headers({ 'Accept': '*/*' });
  const ua = request.headers.get('user-agent');
  if (ua) headers.set('User-Agent', ua.slice(0, 300));
  const lang = request.headers.get('accept-language');
  if (lang) headers.set('Accept-Language', lang.slice(0, 200));
  const range = request.headers.get('range');
  if (range) headers.set('Range', range);

  const ctrl = new AbortController();
  const timer = setTimeout(function () { ctrl.abort(); }, RELAY_TIMEOUT);

  let upstream;
  try {
    upstream = await fetch(target.href, { headers: headers, redirect: 'follow', signal: ctrl.signal });
  } catch (err) {
    clearTimeout(timer);
    const reason = err && err.name === 'AbortError' ? 'upstream timeout' : (err && err.message) || 'fetch failed';
    return fail(502, 'Relay failed: ' + reason);
  }
  clearTimeout(timer);

  const out = new Headers(CORS);
  out.set('Cache-Control', 'no-cache');
  out.set('Content-Type', upstream.headers.get('content-type') || 'application/octet-stream');
  const contentRange = upstream.headers.get('content-range');
  if (contentRange) out.set('Content-Range', contentRange);
  const acceptRanges = upstream.headers.get('accept-ranges');
  if (acceptRanges) out.set('Accept-Ranges', acceptRanges);

  if (request.method === 'HEAD' || !upstream.body) {
    return new Response(null, { status: upstream.status, headers: out });
  }

  const isManifest = /mpegurl/i.test(out.get('Content-Type')) || /\.m3u8?$/i.test(target.pathname);
  if (!isManifest) {
    return new Response(upstream.body, { status: upstream.status, headers: out });
  }

  let text;
  try {
    text = await upstream.text();
  } catch (err) {
    return fail(502, 'Relay failed: ' + ((err && err.message) || 'read failed'));
  }
  if (text.length > MANIFEST_MAX) return fail(502, 'Relay failed: playlist too large');

  // raw=1: playlist import — return the original file untouched.
  const body = url.searchParams.get('raw') ? text : rewriteManifest(text, upstream.url || target.href);
  out.set('Content-Length', String(new TextEncoder().encode(body).length));
  return new Response(body, { status: upstream.status === 206 ? 200 : upstream.status, headers: out });
}

function sameOrigin(request, url) {
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'same-site') return false;

  const origin = request.headers.get('origin');
  if (origin) {
    try {
      if (new URL(origin).host !== url.host) return false;
    } catch (e) {
      return false;
    }
  }
  return true;
}

function privateHost(hostname) {
  const host = String(hostname || '').toLowerCase();
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return true;
  if (host === '0.0.0.0' || host === '[::]' || host === '[::1]' || host === '::1') return true;
  if (/^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host)) return true;

  const m = /^172\.(\d+)\./.exec(host);
  if (m && Number(m[1]) >= 16 && Number(m[1]) <= 31) return true;
  if (/^\[?(fc|fd)[0-9a-f]{2}:/i.test(host) || /^\[?fe[89ab][0-9a-f]:/i.test(host)) return true;
  return false;
}

function relayWrapped(absUrl) {
  return RELAY_PATH + '?url=' + encodeURIComponent(absUrl);
}

function rewriteManifest(text, baseHref) {
  return text.split(/\r?\n/).map(function (line) {
    const trimmed = line.trim();
    if (!trimmed) return line;

    if (trimmed.charAt(0) === '#') {
      return line.replace(/URI="([^"]*)"/g, function (match, href) {
        if (!href) return match;
        try { return 'URI="' + relayWrapped(new URL(href, baseHref).href) + '"'; }
        catch (e) { return match; }
      });
    }

    try { return relayWrapped(new URL(trimmed, baseHref).href); }
    catch (e) { return line; }
  }).join('\n');
}

function fail(status, message) {
  return new Response(message, {
    status: status,
    headers: Object.assign({ 'Content-Type': 'text/plain; charset=utf-8' }, CORS)
  });
}
