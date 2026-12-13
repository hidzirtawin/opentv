/* app.js — TV-oriented IPTV player.
   Plays playlists the user is allowed to use. No content is bundled except
   a handful of Creative-Commons / vendor test streams and free broadcaster
   feeds used as a demo. */

(function () {
  'use strict';

  /* ------------------------------------------------------------------ utils */

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function el(tag, props) {
    var node = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach(function (k) {
        var v = props[k];
        if (v === null || v === undefined) return;
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k === 'dataset') Object.keys(v).forEach(function (d) { node.dataset[d] = v[d]; });
        else node.setAttribute(k, v);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child == null) continue;
      node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    }
    return node;
  }

  function hash(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }

  function fmt(n) { return Number(n).toLocaleString(); }

  function debounce(fn, ms) {
    var t;
    return function () {
      var args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms);
    };
  }

  function readJSON(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw == null ? fallback : JSON.parse(raw);
    } catch (e) { return fallback; }
  }

  function writeJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch (e) { return false; }
  }

  function hostLabel(url) {
    try {
      var u = new URL(url, location.href);
      if (u.protocol === 'file:') return 'local file';
      return u.hostname.replace(/^www\./, '') || 'playlist';
    } catch (e) { return 'playlist'; }
  }

  function loadFailureReason(err) {
    var msg = err && err.message ? err.message : 'failed';
    // Browsers hide CORS/DNS details behind a bare "Failed to fetch".
    if (/failed to fetch|networkerror|load failed|fetch failed/i.test(msg)) {
      return 'CORS, offline, or unreachable';
    }
    return msg;
  }

  function clockTime(ms) {
    return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  /* ---------------------------------------------------------------- content */

  var ADULT_RE = /\b(xxx|porn|porno|adult|erotic|erotik|nsfw|hentai|brazzers|playboy|hustler|penthouse|fetish|bdsm|onlyfans|nude|nudity|naked|milf|sexcam)\b|18\+|adult[ -]?only/i;

  function isAdult(c) {
    return ADULT_RE.test(c.group || '') || ADULT_RE.test(c.name || '') || ADULT_RE.test(c.tvgName || '');
  }

  function isSupported(url) { return /^https?:\/\//i.test(url || ''); }

  // Route playback through the local server's relay when it is available.
  // It fetches the stream server-side, so http:// links are not mixed content
  // and sources without CORS headers still play.
  function playableUrl(url) {
    return relayBase ? relayBase + encodeURIComponent(url) : url;
  }

  // http:// always needs the relay. https:// is tried directly first so a
  // provider that dislikes the relay's request still plays; the relay is the
  // fallback for https sources that block browser CORS.
  function streamSources(url) {
    if (!relayBase) return [url];
    if (/^http:\/\//i.test(url)) return [playableUrl(url)];
    return [url, playableUrl(url)];
  }

  function preferredSource(url) {
    return relayBase && /^http:\/\//i.test(url) ? playableUrl(url) : url;
  }

  function sourceHost(src) {
    try { return new URL(src).hostname; } catch (e) { return ''; }
  }

  function hlsErrorDetail(data) {
    var code = data && data.response && data.response.code;
    var detail = data && data.details ? String(data.details) : '';
    var host = sourceHost((data && (data.url || (data.frag && (data.frag.url || data.frag.baseurl)))) || '');
    return [code ? 'HTTP ' + code : '', detail, host].filter(Boolean).join(' · ');
  }

  var COUNTRY_LANG = {
    'United States': 'English', 'United Kingdom': 'English', 'Canada': 'English', 'Australia': 'English',
    'Ireland': 'English', 'New Zealand': 'English', 'South Africa': 'English', 'Singapore': 'English',
    'Nigeria': 'English', 'Kenya': 'English', 'Ghana': 'English',
    'Germany': 'German', 'Austria': 'German', 'Switzerland': 'German',
    'France': 'French', 'Belgium': 'French', 'Luxembourg': 'French',
    'Spain': 'Spanish', 'Mexico': 'Spanish', 'Argentina': 'Spanish', 'Chile': 'Spanish',
    'Colombia': 'Spanish', 'Peru': 'Spanish', 'Venezuela': 'Spanish', 'Uruguay': 'Spanish',
    'Brazil': 'Portuguese', 'Portugal': 'Portuguese',
    'Italy': 'Italian', 'Netherlands': 'Dutch', 'Sweden': 'Swedish', 'Norway': 'Norwegian',
    'Denmark': 'Danish', 'Finland': 'Finnish', 'Iceland': 'Icelandic',
    'Poland': 'Polish', 'Czechia': 'Czech', 'Czech Republic': 'Czech', 'Slovakia': 'Slovak',
    'Hungary': 'Hungarian', 'Romania': 'Romanian', 'Bulgaria': 'Bulgarian', 'Greece': 'Greek',
    'Cyprus': 'Greek', 'Turkey': 'Turkish', 'Russia': 'Russian', 'Ukraine': 'Ukrainian',
    'India': 'Hindi', 'Pakistan': 'Urdu', 'Bangladesh': 'Bengali', 'Sri Lanka': 'Sinhala',
    'Indonesia': 'Indonesian', 'Malaysia': 'Malay', 'Philippines': 'Filipino', 'Thailand': 'Thai',
    'Vietnam': 'Vietnamese', 'Japan': 'Japanese', 'South Korea': 'Korean', 'China': 'Chinese',
    'Taiwan': 'Chinese', 'Hong Kong': 'Chinese',
    'Israel': 'Hebrew', 'Saudi Arabia': 'Arabic', 'United Arab Emirates': 'Arabic', 'Qatar': 'Arabic',
    'Egypt': 'Arabic', 'Morocco': 'Arabic', 'Algeria': 'Arabic', 'Tunisia': 'Arabic',
    'Lebanon': 'Arabic', 'Jordan': 'Arabic', 'Kuwait': 'Arabic', 'Iraq': 'Arabic',
    'Iran': 'Persian', 'Albania': 'Albanian', 'Serbia': 'Serbian', 'Croatia': 'Croatian',
    'Slovenia': 'Slovenian', 'Bosnia and Herzegovina': 'Bosnian', 'North Macedonia': 'Macedonian',
    'Estonia': 'Estonian', 'Latvia': 'Latvian', 'Lithuania': 'Lithuanian', 'Malta': 'Maltese',
    'Ethiopia': 'Amharic'
  };

  var CODE_COUNTRY = {
    us: 'United States', uk: 'United Kingdom', gb: 'United Kingdom', ca: 'Canada', au: 'Australia',
    ie: 'Ireland', nz: 'New Zealand', za: 'South Africa', sg: 'Singapore', ng: 'Nigeria', ke: 'Kenya',
    gh: 'Ghana', de: 'Germany', at: 'Austria', ch: 'Switzerland', fr: 'France', be: 'Belgium',
    lu: 'Luxembourg', es: 'Spain', mx: 'Mexico', ar: 'Argentina', cl: 'Chile', co: 'Colombia',
    pe: 'Peru', ve: 'Venezuela', uy: 'Uruguay', br: 'Brazil', pt: 'Portugal', it: 'Italy',
    nl: 'Netherlands', se: 'Sweden', no: 'Norway', dk: 'Denmark', fi: 'Finland', is: 'Iceland',
    pl: 'Poland', cz: 'Czechia', sk: 'Slovakia', hu: 'Hungary', ro: 'Romania', bg: 'Bulgaria',
    gr: 'Greece', cy: 'Cyprus', tr: 'Turkey', ru: 'Russia', ua: 'Ukraine', in: 'India',
    pk: 'Pakistan', bd: 'Bangladesh', lk: 'Sri Lanka', id: 'Indonesia', my: 'Malaysia',
    ph: 'Philippines', th: 'Thailand', vn: 'Vietnam', jp: 'Japan', kr: 'South Korea', cn: 'China',
    tw: 'Taiwan', hk: 'Hong Kong', il: 'Israel', sa: 'Saudi Arabia', ae: 'United Arab Emirates',
    qa: 'Qatar', eg: 'Egypt', ma: 'Morocco', dz: 'Algeria', tn: 'Tunisia', lb: 'Lebanon',
    jo: 'Jordan', kw: 'Kuwait', iq: 'Iraq', ir: 'Iran', al: 'Albania', rs: 'Serbia', hr: 'Croatia',
    si: 'Slovenia', ba: 'Bosnia and Herzegovina', mk: 'North Macedonia', ee: 'Estonia', lv: 'Latvia',
    lt: 'Lithuania', mt: 'Malta', et: 'Ethiopia'
  };

  function countryOf(c) {
    var first = String(c.group || '').split(';')[0].trim();
    if (COUNTRY_LANG[first]) return first;
    var m = /\.([a-z]{2})$/i.exec(c.tvgId || '');
    if (m) {
      var name = CODE_COUNTRY[m[1].toLowerCase()];
      if (name) return name;
    }
    return '';
  }

  function languageOf(c) {
    var co = countryOf(c);
    return (co && COUNTRY_LANG[co]) || '';
  }

  var DEMO = [
    { name: 'DW English', group: 'News', url: 'https://dwamdstream102.akamaized.net/hls/live/2015525/dwstream102/index.m3u8' },
    { name: 'DW Arabic', group: 'News', url: 'https://dwamdstream103.akamaized.net/hls/live/2015526/dwstream103/index.m3u8' },
    { name: 'DW Español', group: 'News', url: 'https://dwamdstream104.akamaized.net/hls/live/2015530/dwstream104/index.m3u8' },
    { name: 'DW Russian', group: 'News', url: 'https://dwamdstream110.akamaized.net/hls/live/2017971/dwstream110/master.m3u8' },
    { name: 'Tagesschau 24', group: 'News', url: 'https://tagesschau.akamaized.net/hls/live/2020115/tagesschau/tagesschau_1/master.m3u8' },
    { name: 'Bloomberg TV', group: 'News', url: 'https://www.bloomberg.com/media-manifest/streams/us.m3u8' },
    { name: 'NBC News NOW', group: 'News', url: 'https://xumo-drct-nbcnn-ir8ze.fast.nbcuni.com/live/master.m3u8' },
    { name: 'CBS News', group: 'News', url: 'https://cbsn-us.cbsnstream.cbsnews.com/out/v1/55a8648e8f134e82a470f83d562deeca/master.m3u8' },
    { name: 'ABC News Australia', group: 'News', url: 'https://abc-news-dmd-streams-1.akamaized.net/out/v1/701126012d044971b3fa89406a440133/index.m3u8' },
    { name: 'TRT World', group: 'News', url: 'https://tv-trtworld.medya.trt.com.tr/master.m3u8' },
    { name: 'TRT Haber', group: 'News', url: 'https://tv-trthaber.medya.trt.com.tr/master.m3u8' },
    { name: 'ZDFinfo', group: 'Documentary', url: 'https://r.eu.cdn-redge.media/livehls/oeu/mt/live/zdfinfo/live.livx/playlist.m3u8' },
    { name: 'Red Bull TV', group: 'Sports', url: 'https://rbmn-live.akamaized.net/hls/live/590964/BoRB-AT/master.m3u8' },
    { name: 'Sport1', group: 'Sports', url: 'https://r.eu.cdn-redge.media/livehls/oeu/mt/live/sport1/live.livx/playlist.m3u8' },
    { name: 'TRT Müzik', group: 'Music', url: 'https://tv-trtmuzik.medya.trt.com.tr/master.m3u8' },
    { name: 'TRT Çocuk', group: 'Kids', url: 'https://tv-trtcocuk.medya.trt.com.tr/master.m3u8' },
    { name: 'KiKA', group: 'Kids', url: 'https://kikahls.akamaized.net/hls/live/2022690/livetvkika_ww/master.m3u8' },
    { name: 'TRT Türk', group: 'General', url: 'https://tv-trtturk.medya.trt.com.tr/master.m3u8' },
    { name: 'TRT 1', group: 'General', url: 'https://tv-trt1.medya.trt.com.tr/master.m3u8' },
    { name: 'TRT Avaz', group: 'General', url: 'https://tv-trtavaz.medya.trt.com.tr/master.m3u8' },
    { name: 'TRT Kurdi', group: 'General', url: 'https://tv-trtkurdi.medya.trt.com.tr/master.m3u8' },
    { name: 'Das Erste International', group: 'General', url: 'https://daserste-live.ard-mcdn.de/daserste/live/hls/int/master.m3u8' },
    { name: 'WDR', group: 'General', url: 'https://wdrfsww247.akamaized.net/hls/live/2009628/wdr_msl4_fs247ww/master.m3u8' },
    { name: 'ARD-alpha', group: 'General', url: 'https://mcdn.br.de/br/fs/ard_alpha/hls/de/master.m3u8' }
  ];

  var DEMO_SOURCE_NAME = 'Demo & free channels';

  /* ----------------------------------------------------------------- state */

  var KEYS = {
    library: 'opentv.library.v2',
    legacyPlaylist: 'opentv.playlist.v1',
    guide: 'opentv.guide.v1',
    favs: 'opentv.favourites.v1',
    recents: 'opentv.recents.v1',
    settings: 'opentv.settings.v1',
    saved: 'opentv.savedSources.v1'
  };

  var DEFAULT_KEYS = {
    playPause: 'space',
    mute: 'm',
    fullscreen: 'f',
    favourite: 's',
    prev: 'pageup',
    next: 'pagedown',
    keypad: 'n'
  };

  var settings = Object.assign({
    hideAdult: true,
    adultMode: 'hide',
    showUnsupported: false,
    numbers: true,
    autoplay: true,
    previews: true,
    tv: false,
    guideMode: 'list',
    hiddenGroups: [],
    playbackRate: 1,
    keys: Object.assign({}, DEFAULT_KEYS)
  }, readJSON(KEYS.settings, {}));

  settings.keys = Object.assign({}, DEFAULT_KEYS, settings.keys || {});
  if (settings.guideMode !== 'timeline') settings.guideMode = 'list';
  if (!settings.adultMode) settings.adultMode = settings.hideAdult === false ? 'show' : 'hide';
  if (['hide', 'show', 'only'].indexOf(settings.adultMode) === -1) settings.adultMode = 'hide';
  if ([0.5, 0.75, 1, 1.25, 1.5, 2].indexOf(settings.playbackRate) === -1) settings.playbackRate = 1;
  if (!Array.isArray(settings.hiddenGroups)) settings.hiddenGroups = [];

  var store = {
    sources: [],
    channels: [],
    favourites: readJSON(KEYS.favs, []),
    recents: readJSON(KEYS.recents, []),
    view: 'all',
    query: '',
    country: '',
    language: ''
  };
  store.favourites = Array.isArray(store.favourites) ? store.favourites : [];
  store.recents = Array.isArray(store.recents) ? store.recents : [];

  var epg = null;              // { byId, nameToId, source, updated }
  var channelMap = {};
  var currentList = [];
  var shown = 0;
  var PAGE = 60;
  var current = null;
  var tunedList = [];
  var hls = null;
  var retries = 0;
  var retryTimer = 0;
  var streamAttempts = [];
  var streamAttempt = 0;
  var attachGen = 0;
  var lastErrorDetail = '';
  var stageIdleTimer = 0;
  var numBuf = '';
  var numTimer = 0;
  var liveTimer = 0;
  var guideFilter = null;
  var catalog = [];
  var activeProfile = localStorage.getItem('opentv.activeProfile') || '';
  var tiles = [];
  var multiActive = false;
  var multiFocusIdx = 0;
  var multiPicking = false;
  var recursiveRunning = false;
  var recursiveCancel = false;
  var relayBase = document.querySelector('meta[name="opentv-relay"]') ? '/__relay?url=' : '';
  var recorder = null;
  var recChunks = [];
  var recStart = 0;
  var recTimer = 0;
  var wakeLock = null;

  /* --------------------------------------------------------------- elements */

  var grid = $('#grid');
  var guide = $('#guide');
  var resume = $('#resume');
  var resumeRow = $('#resume-row');
  var sidebar = $('#sidebar');
  var empty = $('#empty');
  var sentinel = $('#sentinel');
  var viewTitle = $('#view-title');
  var viewCount = $('#view-count');
  var search = $('#search');
  var stage = $('#stage');
  var video = $('#video');
  var stageName = $('#stage-name');
  var stageGroup = $('#stage-group');
  var stageNow = $('#stage-now');
  var stageLogo = $('#stage-logo');
  var stageStatus = $('#stage-status');
  var stageError = $('#stage-error');
  var stageErrorText = $('#stage-error-text');
  var osd = $('#osd');
  var toastEl = $('#toast');
  var playerFav = $('#btn-fav');
  var clock = $('#clock');
  var btnRecord = $('#btn-record');
  var btnSpeed = $('#btn-speed');
  var btnCast = $('#btn-cast');
  var recBadge = $('#rec-badge');
  var recTime = $('#rec-time');
  var keypad = $('#keypad');
  var keypadDisplay = $('#keypad-display');
  var multiEl = $('#multi');
  var multiGrid = $('#multi-grid');
  var multiCountEl = $('#multi-count');
  var pickBanner = $('#pick-banner');

  /* --------------------------------------------------------------- helpers */

  function toast(msg, ms) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastEl._t);
    toastEl._t = setTimeout(function () { toastEl.classList.remove('show'); }, ms || 3200);
  }

  function normalise(list, src) {
    return list.map(function (c) {
      var insecure = /^http:\/\//i.test(c.url || '');
      return {
        id: hash((c.url || '') + '|' + (c.name || '')),
        insecure: insecure,
        blockedHttps: insecure && location.protocol === 'https:' && !relayBase,
        name: c.name || 'Unnamed channel',
        tvgName: c.tvgName || '',
        tvgId: c.tvgId || '',
        group: c.group || 'Uncategorized',
        logo: c.logo || '',
        url: c.url,
        chno: parseInt(c.chno, 10) || 0,
        radio: !!c.radio,
        sourceId: src.id,
        sourceName: src.name,
        num: 0,
        supported: isSupported(c.url),
        adult: isAdult(c)
      };
    });
  }

  function renumber() {
    channelMap = Object.create(null);
    var used = Object.create(null);
    var next = 0;
    store.channels.forEach(function (c) {
      var n = 0;
      if (c.chno > 0 && !used[c.chno]) n = c.chno;
      if (!n) {
        do { next++; } while (used[next]);
        n = next;
      }
      used[n] = true;
      c.num = n;
      channelMap[c.id] = c;
    });
  }

  function channelById(id) { return channelMap[id] || null; }

  function contentAllowed(c) {
    if (settings.adultMode === 'hide' && c.adult) return false;
    if (settings.adultMode === 'only' && !c.adult) return false;
    return true;
  }

  function adultCount() {
    return store.channels.filter(function (c) {
      return c.adult && (settings.showUnsupported || c.supported);
    }).length;
  }

  function contentChannels() {
    return store.channels.filter(function (c) {
      if (!settings.showUnsupported && !c.supported) return false;
      return contentAllowed(c);
    });
  }

  function baseChannels() {
    return contentChannels().filter(function (c) {
      return settings.hiddenGroups.indexOf(c.group) === -1;
    });
  }

  function groupCounts() {
    var counts = Object.create(null);
    baseChannels().forEach(function (c) { counts[c.group] = (counts[c.group] || 0) + 1; });
    return counts;
  }

  function matchesQuery(c) {
    var q = store.query;
    if (!q) return true;
    return (c.name + ' ' + c.group + ' ' + c.tvgName).toLowerCase().indexOf(q) > -1;
  }

  function computeList() {
    var base = baseChannels();
    var list;

    if (store.view === 'fav') {
      list = base.filter(function (c) { return store.favourites.indexOf(c.id) > -1; });
    } else if (store.view === 'recent') {
      list = store.recents.map(function (id) {
        return base.filter(function (c) { return c.id === id; })[0];
      }).filter(Boolean);
    } else if (store.view === 'adult') {
      list = base.filter(function (c) { return c.adult; });
    } else if (store.view.indexOf('group:') === 0) {
      var g = store.view.slice(6);
      list = base.filter(function (c) { return c.group === g; });
    } else {
      list = base.slice();
    }

    return list.filter(matchesQuery).filter(function (c) {
      if (store.country && countryOf(c) !== store.country) return false;
      if (store.language && languageOf(c) !== store.language) return false;
      return true;
    });
  }

  function geoOptions() {
    var countries = Object.create(null);
    var langs = Object.create(null);
    contentChannels().forEach(function (c) {
      var co = countryOf(c);
      if (co) countries[co] = (countries[co] || 0) + 1;
      var lg = languageOf(c);
      if (lg) langs[lg] = (langs[lg] || 0) + 1;
    });
    return { countries: countries, langs: langs };
  }

  function fillSelect(sel, allLabel, values, current) {
    if (!sel) return false;
    sel.textContent = '';
    sel.appendChild(el('option', { value: '', text: allLabel }));
    Object.keys(values).sort().forEach(function (v) {
      sel.appendChild(el('option', { value: v, text: v + ' (' + fmt(values[v]) + ')' }));
    });
    if (current && values[current]) { sel.value = current; return true; }
    sel.value = '';
    return false;
  }

  function refreshGeoFilters() {
    var host = $('#filters');
    if (!host) return;

    var opts = geoOptions();
    if (!fillSelect($('#filter-country'), 'All countries', opts.countries, store.country)) store.country = '';
    if (!fillSelect($('#filter-language'), 'All languages', opts.langs, store.language)) store.language = '';

    host.hidden = !Object.keys(opts.countries).length;
    $('#filter-clear').hidden = !store.country && !store.language && !settings.hiddenGroups.length;

    if ($('#dlg-filters').open) renderFilterDialog();
  }


  /* ------------------------------------------------------------------- EPG */

  function parseXmltvDate(s) {
    var m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?\s*([+-]\d{4})?/.exec(s || '');
    if (!m) return null;
    var ms = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], m[6] ? +m[6] : 0);
    if (m[7]) {
      var sign = m[7].charAt(0) === '-' ? -1 : 1;
      var offMin = sign * (+m[7].slice(1, 3) * 60 + +m[7].slice(3, 5));
      ms -= offMin * 60000;
    }
    return ms;
  }

  function parseXmltv(text) {
    var doc = new DOMParser().parseFromString(text, 'application/xml');
    var err = doc.querySelector('parsererror');
    if (err) throw new Error('That file is not valid XMLTV.');

    var byId = Object.create(null);
    var nameToId = Object.create(null);

    $$('channel', doc).forEach(function (ch) {
      var id = ch.getAttribute('id');
      if (!id) return;
      $$('display-name', ch).forEach(function (dn) {
        var name = (dn.textContent || '').trim().toLowerCase();
        if (name && !nameToId[name]) nameToId[name] = id;
      });
    });

    var count = 0;
    $$('programme', doc).forEach(function (p) {
      var chId = p.getAttribute('channel');
      var start = parseXmltvDate(p.getAttribute('start'));
      var stop = parseXmltvDate(p.getAttribute('stop'));
      if (!chId || start == null) return;
      if (stop == null || stop <= start) stop = start + 30 * 60000;

      var titleEl = p.querySelector('title');
      var descEl = p.querySelector('desc');
      var title = titleEl ? (titleEl.textContent || '').trim() : '';
      if (!title) return;

      (byId[chId] || (byId[chId] = [])).push({
        s: start,
        e: stop,
        t: title,
        d: descEl ? (descEl.textContent || '').trim().slice(0, 240) : ''
      });
      count++;
    });

    if (!count) throw new Error('No programmes found in that guide.');

    Object.keys(byId).forEach(function (id) {
      byId[id].sort(function (a, b) { return a.s - b.s; });
    });

    return { byId: byId, nameToId: nameToId, updated: Date.now() };
  }

  function epgProgrammes(ch) {
    if (!epg || !ch) return null;
    var id = ch.tvgId;
    if (id && epg.byId[id]) return epg.byId[id];
    var key = (ch.tvgName || ch.name || '').toLowerCase().trim();
    var mapped = key && epg.nameToId[key];
    if (mapped && epg.byId[mapped]) return epg.byId[mapped];
    return null;
  }

  function nowNext(ch) {
    var progs = epgProgrammes(ch);
    if (!progs) return { now: null, next: null };
    var t = Date.now();
    var now = null, next = null;
    for (var i = 0; i < progs.length; i++) {
      var p = progs[i];
      if (p.s <= t && p.e > t) { now = p; }
      else if (p.s > t) { next = p; break; }
    }
    return { now: now, next: next };
  }

  function epgChannelCount() {
    if (!epg) return 0;
    return baseChannels().filter(function (c) { return !!epgProgrammes(c); }).length;
  }

  function loadGuide(text, source) {
    var parsed = parseXmltv(text);
    parsed.source = source;
    epg = parsed;
    var ok = writeJSON(KEYS.guide, epg);
    var matched = epgChannelCount();
    if (!ok) toast('Guide loaded, but it is too large to remember — it will be gone after a reload.', 6000);
    else toast('Guide loaded for ' + fmt(matched) + ' channels.');
    refreshUI();
    return matched;
  }

  function removeGuide() {
    epg = null;
    try { localStorage.removeItem(KEYS.guide); } catch (e) { /* ignore */ }
    refreshUI();
    toast('TV guide removed.');
  }

  function updateNowLabels() {
    if (!epg) return;
    $$('.card', grid).forEach(function (card) {
      var ch = channelById(card.dataset.id);
      var line = card.querySelector('.card-now');
      if (!line) return;
      var nn = nowNext(ch);
      line.textContent = nn.now ? nn.now.t : '';
    });
    updateStageNow();

    if (!guide.hidden) {
      if (settings.guideMode === 'timeline') {
        var tl = guide.querySelector('.tl');
        var sc = tl ? tl.scrollLeft : 0;
        renderGuide();
        var tl2 = guide.querySelector('.tl');
        if (tl2) tl2.scrollLeft = sc;
      } else {
        renderGuide();
      }
    }
  }

  function updateStageNow() {
    if (!current) return;
    var nn = nowNext(current);
    if (!nn.now) { stageNow.hidden = true; stageNow.textContent = ''; return; }
    stageNow.hidden = false;
    stageNow.textContent = 'Now: ' + nn.now.t + (nn.next ? '  ·  Next: ' + nn.next.t : '');
  }

  /* -------------------------------------------------------------- rendering */

  function renderSidebar() {
    var counts = groupCounts();
    var all = baseChannels();
    var frag = document.createDocumentFragment();

    function item(id, label, count, icon) {
      var b = el('button', {
        class: 'nav-item' + (store.view === id ? ' active' : ''),
        type: 'button',
        dataset: { view: id },
        'aria-current': store.view === id ? 'page' : null
      });
      b.appendChild(el('span', { class: 'nav-icon', 'aria-hidden': 'true', text: icon }));
      b.appendChild(el('span', { class: 'nav-label', text: label }));
      b.appendChild(el('span', { class: 'nav-count', text: fmt(count) }));
      frag.appendChild(b);
    }

    item('all', 'All channels', all.length, '▦');
    item('fav', 'Favourites', store.favourites.filter(function (id) {
      return all.some(function (c) { return c.id === id; });
    }).length, '★');
    item('recent', 'Recently watched', store.recents.length, '◷');
    var adultN = adultCount();
    if (settings.adultMode !== 'hide' && adultN) item('adult', 'Adult · 18+', adultN, '18');
    if (epg) item('guide', 'TV guide', epgChannelCount(), '▤');

    var order = Object.keys(counts).sort(function (a, b) {
      return counts[b] - counts[a] || a.localeCompare(b);
    });

    if (order.length) {
      frag.appendChild(el('div', { class: 'nav-heading', text: 'Categories' }));
      order.forEach(function (g) { item('group:' + g, g, counts[g], '·'); });
    }

    sidebar.textContent = '';
    sidebar.appendChild(frag);

    var sourceLine = store.sources.length === 1 ? store.sources[0].name : store.sources.length + ' playlists';
    sidebar.appendChild(el('div', { class: 'sidebar-foot' },
      el('div', { class: 'foot-line', text: fmt(store.channels.length) + ' channels loaded' }),
      el('div', { class: 'foot-line dim', text: sourceLine })
    ));
  }

  function initials(name) {
    var parts = name.replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/).slice(0, 2);
    return parts.map(function (p) { return p.charAt(0).toUpperCase(); }).join('') || 'TV';
  }

  function thumbNode(c) {
    var thumb = el('div', { class: 'thumb' });
    function fallback() {
      thumb.textContent = '';
      thumb.classList.add('no-logo');
      thumb.appendChild(el('span', { class: 'initials', text: initials(c.name) }));
    }
    if (c.logo) {
      var img = el('img', { src: c.logo, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
      img.addEventListener('error', fallback);
      thumb.appendChild(img);
    } else {
      fallback();
    }
    if (c.adult) thumb.appendChild(el('span', { class: 'badge adult', text: '18+' }));
    if (c.blockedHttps && !relayBase) thumb.appendChild(el('span', { class: 'badge https', text: 'http', title: 'http:// stream — blocked on this HTTPS site' }));
    if (!c.supported) thumb.appendChild(el('span', { class: 'badge unsupported', text: 'unsupported' }));
    return thumb;
  }

  function makeCard(c) {
    var card = el('div', {
      class: 'card',
      role: 'button',
      tabindex: '-1',
      dataset: { id: c.id },
      'aria-label': c.name + ', ' + c.group
    });

    card.appendChild(thumbNode(c));

    var sub = el('div', { class: 'card-sub' });
    if (settings.numbers) sub.appendChild(el('span', { class: 'num', text: String(c.num).padStart(3, '0') }));
    sub.appendChild(el('span', { class: 'grp', text: c.group }));

    var nn = epg ? nowNext(c) : null;
    var body = el('div', { class: 'card-body' },
      el('div', { class: 'card-name', text: c.name }),
      el('div', { class: 'card-now', text: nn && nn.now ? nn.now.t : '' }),
      sub
    );

    card.appendChild(body);
    if (store.favourites.indexOf(c.id) > -1) card.classList.add('is-fav');
    card.appendChild(el('span', { class: 'star', text: '★', 'aria-hidden': 'true' }));

    card.addEventListener('pointerenter', function () { schedulePreview(card); });
    card.addEventListener('pointerleave', function () { if (preview.card === card) destroyPreview(); });

    return card;
  }

  function updateHead() {
    var label = 'All channels';
    if (store.view === 'fav') label = 'Favourites';
    else if (store.view === 'recent') label = 'Recently watched';
    else if (store.view === 'adult') label = 'Adult channels · 18+';
    else if (store.view === 'guide') label = 'TV guide';
    else if (store.view.indexOf('group:') === 0) label = store.view.slice(6);
    viewTitle.textContent = label;
    viewCount.textContent = fmt(currentList.length) + (currentList.length === 1 ? ' channel' : ' channels');
  }

  function renderMore() {
    if (shown >= currentList.length) return;
    var slice = currentList.slice(shown, shown + PAGE);
    shown += slice.length;
    var frag = document.createDocumentFragment();
    slice.forEach(function (c) { frag.appendChild(makeCard(c)); });
    grid.appendChild(frag);
    if (shown >= currentList.length) io.unobserve(sentinel);
  }

  function renderResume() {
    var show = store.view === 'all' && !store.query && store.recents.length > 0;
    if (!show) { resume.hidden = true; return; }

    var items = store.recents.map(function (id) { return channelById(id); })
      .filter(function (c) {
        if (!c) return false;
        if (!settings.showUnsupported && !c.supported) return false;
        return contentAllowed(c);
      }).slice(0, 10);

    if (!items.length) { resume.hidden = true; return; }

    resumeRow.textContent = '';
    var frag = document.createDocumentFragment();
    items.forEach(function (c) {
      var b = el('button', { class: 'mini', type: 'button', dataset: { id: c.id } });
      var th = el('div', { class: 'mini-thumb' });
      if (c.logo) {
        var img = el('img', { src: c.logo, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
        img.addEventListener('error', function () { img.remove(); th.textContent = initials(c.name); });
        th.appendChild(img);
      } else {
        th.textContent = initials(c.name);
      }
      b.appendChild(th);
      b.appendChild(el('div', { class: 'mini-name', text: c.name }));
      var nn = epg ? nowNext(c) : null;
      if (nn && nn.now) b.appendChild(el('div', { class: 'mini-now', text: nn.now.t }));
      frag.appendChild(b);
    });
    resumeRow.appendChild(frag);
    resume.hidden = false;
  }

  function guideRow(c) {
    var nn = nowNext(c);
    var row = el('button', { class: 'guide-row', type: 'button', tabindex: '-1', dataset: { id: c.id } });

    var name = el('span', { class: 'g-name' },
      el('span', { class: 'g-num', text: String(c.num).padStart(3, '0') }),
      el('span', { class: 'g-title', text: c.name }),
      c.adult ? el('span', { class: 'g-adult', text: '18+' }) : null
    );

    var nowCell = el('span', { class: 'g-now' });
    if (nn.now) {
      var pct = Math.max(0, Math.min(100, ((Date.now() - nn.now.s) / (nn.now.e - nn.now.s)) * 100));
      nowCell.appendChild(el('span', { class: 'g-now-title', text: nn.now.t }));
      if (nn.now.d) nowCell.appendChild(el('span', { class: 'g-desc', text: nn.now.d }));
      nowCell.appendChild(el('span', { class: 'g-bar' }, el('i', { style: 'width:' + pct.toFixed(1) + '%' })));
      nowCell.appendChild(el('span', { class: 'g-time', text: clockTime(nn.now.s) + '–' + clockTime(nn.now.e) }));
    } else {
      nowCell.appendChild(el('span', { class: 'g-now-title dim', text: 'No guide data' }));
    }

    var nextCell = el('span', { class: 'g-next' });
    if (nn.next) {
      nextCell.appendChild(el('span', { class: 'g-next-label', text: clockTime(nn.next.s) }));
      nextCell.appendChild(el('span', { class: 'g-next-title', text: nn.next.t }));
    }

    row.appendChild(name);
    row.appendChild(nowCell);
    row.appendChild(nextCell);
    return row;
  }

  function guideBar() {
    var groups = [];
    var seen = Object.create(null);
    currentList.forEach(function (c) {
      if (!seen[c.group]) { seen[c.group] = 1; groups.push(c.group); }
    });
    groups.sort(function (a, b) { return a.localeCompare(b); });

    if (guideFilter && groups.indexOf(guideFilter) === -1) guideFilter = null;

    var bar = el('div', { class: 'guide-bar' });
    var chips = el('div', { class: 'chips', role: 'group', 'aria-label': 'Guide categories' });

    function chip(value, label, count) {
      var b = el('button', {
        class: 'chip' + ((guideFilter || null) === value ? ' active' : ''),
        type: 'button',
        'aria-pressed': (guideFilter || null) === value ? 'true' : 'false'
      }, el('span', { text: label }), el('span', { class: 'chip-count', text: fmt(count) }));
      b.addEventListener('click', function () {
        guideFilter = value;
        renderGuide();
      });
      chips.appendChild(b);
    }

    chip(null, 'All', currentList.length);
    groups.forEach(function (g) {
      var n = currentList.filter(function (c) { return c.group === g; }).length;
      chip(g, g, n);
    });

    var seg = el('div', { class: 'seg', role: 'group', 'aria-label': 'Guide layout' });
    [['list', 'List'], ['timeline', 'Timeline']].forEach(function (pair) {
      var b = el('button', {
        class: 'seg-btn' + (settings.guideMode === pair[0] ? ' active' : ''),
        type: 'button',
        'aria-pressed': settings.guideMode === pair[0] ? 'true' : 'false',
        text: pair[1]
      });
      b.addEventListener('click', function () {
        settings.guideMode = pair[0];
        saveSettings();
        renderGuide();
      });
      seg.appendChild(b);
    });

    bar.appendChild(chips);
    bar.appendChild(seg);
    return bar;
  }

  function guideRows() {
    return currentList.filter(function (c) {
      return !guideFilter || c.group === guideFilter;
    });
  }

  function renderGuideList(rows) {
    guide.appendChild(el('div', { class: 'guide-head' },
      el('span', { text: 'Channel' }),
      el('span', { text: 'Now' }),
      el('span', { text: 'Next' })
    ));

    var slice = rows.slice(0, 300);
    var frag = document.createDocumentFragment();
    slice.forEach(function (c) { frag.appendChild(guideRow(c)); });
    guide.appendChild(frag);

    if (!slice.length) guide.appendChild(el('div', { class: 'empty', text: 'No channels match.' }));
    else if (rows.length > 300) {
      guide.appendChild(el('p', { class: 'hint tiny', text: 'Showing the first 300 channels — narrow the list with search or a category.' }));
    }
  }

  function renderTimeline(rows, resetScroll) {
    var HOUR = 3600000;
    var PXH = 220;
    var WINDOW_H = 6;
    var NAME_W = 160;
    var now = Date.now();
    var start = Math.floor((now - HOUR / 2) / (HOUR / 2)) * (HOUR / 2);
    var end = start + WINDOW_H * HOUR;
    var totalW = WINDOW_H * PXH;
    var nowX = (now - start) / HOUR * PXH;

    var wrap = el('div', { class: 'tl' });
    var inner = el('div', { class: 'tl-inner' });

    var ruler = el('div', { class: 'tl-ruler' });
    ruler.appendChild(el('div', { class: 'tl-name tl-corner', text: 'Channel' }));
    var scale = el('div', { class: 'tl-scale', style: 'width:' + totalW + 'px' });
    for (var h = 0; h <= WINDOW_H; h++) {
      scale.appendChild(el('span', {
        class: 'tl-hour',
        style: 'left:' + (h * PXH) + 'px',
        text: clockTime(start + h * HOUR)
      }));
    }
    ruler.appendChild(scale);
    inner.appendChild(ruler);

    var body = el('div', { class: 'tl-body' });
    rows.slice(0, 120).forEach(function (c) {
      var row = el('div', { class: 'tl-row', role: 'button', tabindex: '-1', dataset: { id: c.id }, 'aria-label': c.name });
      row.appendChild(el('div', { class: 'tl-name' },
        el('span', { class: 'g-num', text: String(c.num).padStart(3, '0') }),
        el('span', { class: 'g-title', text: c.name })
      ));

      var track = el('div', { class: 'tl-track', style: 'width:' + totalW + 'px' });
      var progs = epgProgrammes(c);
      if (progs) {
        progs.forEach(function (p) {
          if (p.e <= start || p.s >= end) return;
          var s = Math.max(p.s, start);
          var e = Math.min(p.e, end);
          var left = (s - start) / HOUR * PXH;
          var w = Math.max(3, (e - s) / HOUR * PXH - 2);
          var live = p.s <= now && p.e > now;
          var block = el('div', {
            class: 'tl-block' + (live ? ' live' : ''),
            style: 'left:' + left.toFixed(1) + 'px;width:' + w.toFixed(1) + 'px',
            title: p.t + '  ·  ' + clockTime(p.s) + '–' + clockTime(p.e) + (p.d ? '\n' + p.d : '')
          });
          block.appendChild(el('span', { class: 'tl-block-title', text: p.t }));
          if (w > 76) block.appendChild(el('span', { class: 'tl-block-time', text: clockTime(p.s) }));
          track.appendChild(block);
        });
      }
      if (!progs) track.appendChild(el('span', { class: 'tl-nodata', text: 'No guide data' }));
      row.appendChild(track);
      body.appendChild(row);
    });

    inner.appendChild(body);
    inner.appendChild(el('div', { class: 'tl-nowline', style: 'left:' + (NAME_W + nowX) + 'px' }));
    wrap.appendChild(inner);
    guide.appendChild(wrap);

    if (!rows.length) guide.appendChild(el('div', { class: 'empty', text: 'No channels match.' }));
    else if (rows.length > 120) {
      guide.appendChild(el('p', { class: 'hint tiny', text: 'Showing the first 120 channels — narrow the list with search or a category.' }));
    }

    if (resetScroll !== false) {
      requestAnimationFrame(function () { wrap.scrollLeft = Math.max(0, nowX - 240); });
    }
  }

  function renderGuide() {
    guide.textContent = '';
    if (!epg) {
      guide.appendChild(el('div', { class: 'empty' },
        el('p', { text: 'No TV guide loaded. Add an XMLTV file or URL in the Playlist window to see what is on now.' }),
        (function () {
          var b = el('button', { class: 'btn primary', type: 'button', text: 'Open Playlist window' });
          b.addEventListener('click', function () { openDialog('#dlg-playlist'); });
          return b;
        })()
      ));
      return;
    }

    guide.appendChild(guideBar());
    var rows = guideRows();
    viewCount.textContent = fmt(rows.length) + (rows.length === 1 ? ' channel' : ' channels');

    if (settings.guideMode === 'timeline') renderTimeline(rows);
    else renderGuideList(rows);
  }

  function applyView() {
    destroyPreview();
    currentList = computeList();
    var isGuide = store.view === 'guide';

    grid.hidden = isGuide;
    guide.hidden = !isGuide;
    resume.hidden = true;
    empty.hidden = true;

    if (isGuide) {
      renderGuide();
      updateHead();
      if (currentList.length) setRovingGuide(firstGuideRow());
      return;
    }

    shown = 0;
    grid.textContent = '';
    renderMore();
    updateHead();
    renderResume();

    empty.hidden = currentList.length !== 0;
    if (!currentList.length) {
      empty.textContent = store.query
        ? 'No channels match “' + store.query + '”.'
        : store.view === 'fav' ? 'No favourites yet. Press S while a channel is focused.'
        : store.view === 'recent' ? 'Nothing watched yet.'
        : store.view.indexOf('group:') === 0 ? 'This category has no playable channels with the current filters.'
        : 'No channels here yet. Open “Playlist” to load an M3U file or URL.';
    }

    if (currentList.length) io.observe(sentinel);
  }

  function setRoving(card) {
    $$('.card', grid).forEach(function (c) { c.tabIndex = -1; });
    if (card) card.tabIndex = 0;
  }

  function focusCard(index) {
    var cards = $$('.card', grid);
    if (!cards.length) return;
    if (index >= cards.length) {
      renderMore();
      cards = $$('.card', grid);
    }
    var target = cards[Math.max(0, Math.min(index, cards.length - 1))];
    if (!target) return;
    setRoving(target);
    target.focus({ preventScroll: false });
    target.scrollIntoView({ block: 'nearest' });
  }

  function guideRowEls() { return $$('.guide-row, .tl-row', guide); }

  function firstGuideRow() { return guideRowEls()[0]; }

  function setRovingGuide(row) {
    guideRowEls().forEach(function (r) { r.tabIndex = -1; });
    if (row) row.tabIndex = 0;
  }

  function columnCount() {
    var cs = getComputedStyle(grid);
    var cols = (cs.gridTemplateColumns || '').split(' ').filter(Boolean).length;
    return Math.max(1, cols);
  }

  /* ------------------------------------------------------------- playlists */

  function serializeLibrary() {
    return {
      version: 2,
      sources: store.sources.map(function (s) {
        return { id: s.id, name: s.name, kind: s.kind };
      }),
      channels: store.channels.map(function (c) {
        return {
          id: c.id, name: c.name, tvgId: c.tvgId, tvgName: c.tvgName,
          group: c.group, logo: c.logo, url: c.url, chno: c.chno, radio: c.radio,
          sourceId: c.sourceId, sourceName: c.sourceName
        };
      })
    };
  }

  function hydrateChannel(c, sources) {
    var insecure = /^http:\/\//i.test(c.url || '');
    return {
      id: c.id || hash((c.url || '') + '|' + (c.name || '')),
      name: c.name,
      tvgId: c.tvgId || '',
      tvgName: c.tvgName || '',
      group: c.group || 'Uncategorized',
      logo: c.logo || '',
      url: c.url,
      chno: parseInt(c.chno, 10) || 0,
      radio: !!c.radio,
      sourceId: c.sourceId || (sources[0] && sources[0].id) || 'legacy',
      sourceName: c.sourceName || (sources[0] && sources[0].name) || 'Playlist',
      num: 0,
      insecure: insecure,
      blockedHttps: insecure && location.protocol === 'https:' && !relayBase,
      supported: isSupported(c.url),
      adult: isAdult(c)
    };
  }

  function saveLibrary() {
    var ok = writeJSON(KEYS.library, serializeLibrary());
    if (!ok) toast('Your playlist library is too large to save in this browser — sources will be gone after a reload.', 6500);
    return ok;
  }

  function refreshUI() {
    renderSidebar();
    refreshGeoFilters();
    if (store.view === 'guide' && !epg) store.view = 'all';
    applyView();
    if ($('#dlg-playlist').open) renderSourceList();
  }

  function addSource(name, kind, raw) {
    var src = { id: hash(name + '|' + Date.now() + '|' + Math.random()), name: name, kind: kind };
    var fresh = normalise(raw, src);

    var seen = Object.create(null);
    var added = [];
    fresh.forEach(function (c) {
      if (channelMap[c.id] || seen[c.id]) return;
      seen[c.id] = 1;
      added.push(c);
    });
    var dupes = fresh.length - added.length;

    if (!added.length) {
      if (dupes) {
        return { added: 0, dupes: dupes, unsupported: 0, name: name, noNew: true };
      }
      var e = new Error('No channels found in that playlist.');
      e.friendly = true;
      throw e;
    }

    store.sources.push(src);
    store.channels = store.channels.concat(added);
    renumber();
    saveLibrary();
    refreshUI();
    return {
      added: added.length,
      dupes: dupes,
      unsupported: added.filter(function (c) { return !c.supported; }).length,
      name: name
    };
  }

  function removeSource(id) {
    var src = store.sources.filter(function (s) { return s.id === id; })[0];
    if (!src) return;
    store.sources = store.sources.filter(function (s) { return s.id !== id; });
    store.channels = store.channels.filter(function (c) { return c.sourceId !== id; });
    renumber();
    if (!store.channels.length) loadDemo();
    else { saveLibrary(); refreshUI(); }
    toast('Removed “' + src.name + '”.');
  }

  function resetLibrary() {
    store.sources = [];
    store.channels = [];
    renumber();
  }

  function loadDemo() {
    resetLibrary();
    addSource(DEMO_SOURCE_NAME, 'demo', DEMO.map(function (c) { return Object.assign({}, c); }));
  }

  function refreshDemoSources() {
    if (!store.sources.some(function (s) { return s.kind === 'demo'; })) return;
    var bySource = Object.create(null);
    store.channels.forEach(function (c) {
      (bySource[c.sourceId] || (bySource[c.sourceId] = [])).push(c);
    });
    var next = [];
    store.sources.forEach(function (s) {
      if (s.kind === 'demo') next = next.concat(normalise(DEMO.map(function (c) { return Object.assign({}, c); }), s));
      else next = next.concat(bySource[s.id] || []);
    });
    store.channels = next;
    renumber();
  }

  function readSavedSources() {
    var list = readJSON(KEYS.saved, []);
    return Array.isArray(list) ? list.filter(function (x) { return x && typeof x.url === 'string'; }) : [];
  }

  function rememberSavedSource(url, name, reason) {
    var list = readSavedSources();
    var hit = list.filter(function (x) { return x.url === url; })[0];
    if (hit) {
      hit.at = Date.now();
      hit.reason = reason || '';
      if (name) hit.name = name;
    } else {
      list.unshift({ url: url, name: name || hostLabel(url), reason: reason || '', at: Date.now() });
    }
    writeJSON(KEYS.saved, list.slice(0, 50));
    renderSavedList();
  }

  function forgetSavedSource(url) {
    var list = readSavedSources().filter(function (x) { return x.url !== url; });
    writeJSON(KEYS.saved, list);
    renderSavedList();
  }

  function renderSavedList() {
    var box = $('#saved-box');
    var host = $('#saved-list');
    if (!box || !host) return;
    var list = readSavedSources();
    host.textContent = '';
    box.hidden = !list.length;

    list.forEach(function (item) {
      var retry = el('button', {
        class: 'icon-btn small', type: 'button', text: '↻',
        'aria-label': 'Retry ' + item.name, title: 'Retry this URL'
      });
      retry.addEventListener('click', function () { loadFromUrl(item.url, item.name); });

      var drop = el('button', {
        class: 'icon-btn small', type: 'button', text: '✕',
        'aria-label': 'Forget ' + item.name, title: 'Forget this URL'
      });
      drop.addEventListener('click', function () { forgetSavedSource(item.url); });

      host.appendChild(el('div', { class: 'src-row' },
        el('span', { class: 'src-name', text: item.name }),
        el('span', { class: 'src-meta', text: 'not loaded' + (item.reason ? ' · ' + item.reason : '') }),
        retry,
        drop
      ));
    });
  }

  function renderSourceList() {
    var host = $('#src-list');
    host.textContent = '';

    if (!store.sources.length) {
      host.appendChild(el('p', { class: 'hint', text: 'No playlists loaded.' }));
      renderSavedList();
      return;
    }

    store.sources.forEach(function (s) {
      var count = store.channels.filter(function (c) { return c.sourceId === s.id; }).length;
      var rowEl = el('div', { class: 'src-row' },
        el('span', { class: 'src-name', text: s.name }),
        el('span', { class: 'src-meta', text: fmt(count) + ' channels · ' + (s.kind === 'demo' ? 'demo' : s.kind) }),
        (function () {
          var b = el('button', { class: 'icon-btn small', type: 'button', 'aria-label': 'Remove ' + s.name, text: '✕' });
          b.addEventListener('click', function () {
            if (count > 20 && !window.confirm('Remove “' + s.name + '” and its ' + fmt(count) + ' channels?')) return;
            removeSource(s.id);
          });
          return b;
        })()
      );
      host.appendChild(rowEl);
    });

    renderSavedList();
  }

  function parseAndAdd(text, name, kind) {
    var channels = window.M3U.parse(text);
    if (!channels.length) {
      var e = new Error('No channels found in that playlist. Is it a valid M3U file?');
      e.friendly = true;
      throw e;
    }
    return addSource(name, kind, channels);
  }

  function loadFromUrl(url, label) {
    var status = $('#pl-status');
    status.textContent = 'Fetching…';
    status.className = 'hint';
    return fetchTextTimeout(url, 20000)
      .then(function (text) {
        var r = parseAndAdd(text, label || hostLabel(url), 'url');
        forgetSavedSource(url);
        if (r.noNew) {
          status.className = 'hint';
          status.textContent = 'No new channels — all ' + fmt(r.dupes) + ' are already in your library.';
          return true;
        }
        status.textContent = 'Added ' + fmt(r.added) + ' channels' +
          (r.dupes ? ' (' + fmt(r.dupes) + ' duplicates skipped)' : '') +
          (r.unsupported ? ' · ' + fmt(r.unsupported) + ' hidden: browser cannot play that protocol' : '') + '.';
        status.className = 'hint ok';
        $('#pl-url').value = '';
        return true;
      })
      .catch(function (err) {
        status.className = 'hint err';
        if (err && err.friendly) {
          status.textContent = err.message;
          return false;
        }
        var reason = loadFailureReason(err);
        rememberSavedSource(url, label || hostLabel(url), reason);
        status.textContent = 'Could not load that playlist (' + reason + '). ' +
          'Saved the URL under Saved links — use ↻ there to retry.' +
          (relayBase ? '' : ' Running node serve.js, Docker, or the Cloudflare Pages deployment adds the relay.');
        return false;
      });
  }

  function addXtream() {
    var status = $('#pl-status');
    var host = $('#xt-host').value.trim().replace(/\/(player_api|get)\.php.*$/i, '').replace(/\/+$/, '');
    var user = $('#xt-user').value.trim();
    var pass = $('#xt-pass').value;

    if (!/^https?:\/\//i.test(host) || !user || !pass) {
      status.className = 'hint err';
      status.textContent = 'Enter the server URL (with http/https), username and password.';
      return;
    }

    status.className = 'hint';
    status.textContent = 'Contacting the Xtream server…';

    var base = host + '/player_api.php?username=' + encodeURIComponent(user) + '&password=' + encodeURIComponent(pass);

    function api(extra) {
      return fetch(base + extra, { credentials: 'omit', referrerPolicy: 'no-referrer' }).then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      });
    }

    Promise.all([api(''), api('&action=get_live_categories'), api('&action=get_live_streams')]).then(function (out) {
      var info = out[0], cats = out[1], streams = out[2];
      if (info && info.user_info && String(info.user_info.auth) === '0') {
        throw new Error('the provider rejected those credentials');
      }

      var catMap = Object.create(null);
      (Array.isArray(cats) ? cats : []).forEach(function (c) { catMap[c.category_id] = c.category_name; });

      var list = (Array.isArray(streams) ? streams : []).filter(function (s) { return s && s.stream_id; });
      if (!list.length) throw new Error('no live channels were returned');

      var raw = list.map(function (s) {
        return {
          name: s.name || ('Channel ' + s.stream_id),
          group: catMap[s.category_id] || 'Xtream live',
          logo: s.stream_icon || '',
          tvgId: s.epg_channel_id || '',
          chno: Number(s.num) || 0,
          url: host + '/live/' + encodeURIComponent(user) + '/' + encodeURIComponent(pass) + '/' + s.stream_id + '.m3u8'
        };
      });

      var r = addSource(hostLabel(host) + ' (Xtream)', 'xtream', raw);
      $('#xt-host').value = '';
      $('#xt-user').value = '';
      $('#xt-pass').value = '';
      status.className = 'hint ok';
      status.textContent = 'Added ' + fmt(r.added) + ' live channels from Xtream' +
        (r.dupes ? ' (' + fmt(r.dupes) + ' duplicates skipped)' : '') + '.';
    }).catch(function (err) {
      status.className = 'hint err';
      var msg = err && err.message ? err.message : 'unknown error';
      if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) {
        status.textContent = 'Could not reach that Xtream server from the browser. Many providers block web requests (CORS); add the provider’s M3U link instead.';
      } else {
        status.textContent = 'Xtream error: ' + msg;
      }
    });
  }

  function bulkSummary(added, dupes, okCount, total, fails) {
    var msg = added
      ? 'Added ' + fmt(added) + ' channels from ' + fmt(okCount) + ' of ' + fmt(total) + ' playlist' + (total === 1 ? '' : 's')
      : 'No new channels — ' + fmt(dupes) + ' duplicates skipped';
    if (added && dupes) msg += ' · ' + fmt(dupes) + ' duplicates skipped';
    if (fails.length) msg += ' · ' + fails.length + ' failed: ' + fails.slice(0, 2).join('; ');
    return msg + '.';
  }

  function importUrls(text) {
    var status = $('#pl-status');
    var urls = text.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean).slice(0, 20);
    if (!urls.length) {
      status.className = 'hint err';
      status.textContent = 'Paste at least one http(s) playlist URL, one per line.';
      return;
    }

    var added = 0, dupes = 0, ok = 0, fails = [];

    var chain = Promise.resolve();
    urls.forEach(function (url, i) {
      chain = chain.then(function () {
        status.className = 'hint';
        status.textContent = 'Importing ' + (i + 1) + ' of ' + urls.length + '…';
        return fetchTextTimeout(url, 20000)
          .then(function (body) {
            var r = parseAndAdd(body, hostLabel(url), 'url');
            forgetSavedSource(url);
            added += r.added;
            dupes += r.dupes;
            ok++;
          })
          .catch(function (err) {
            var reason = loadFailureReason(err);
            rememberSavedSource(url, hostLabel(url), reason);
            fails.push(hostLabel(url) + ' (' + reason + ')');
          });
      });
    });

    chain.then(function () {
      status.className = fails.length ? 'hint err' : 'hint ok';
      status.textContent = bulkSummary(added, dupes, ok, urls.length, fails) +
        (fails.length ? ' Failed URLs are kept under Saved links.' : '');
      if (added) $('#pl-urls').value = '';
    });
  }

  function recursiveLabel(u) {
    var path = u.pathname || '';
    try { path = decodeURIComponent(path); } catch (e) { /* keep raw path */ }
    return (u.hostname + path).slice(0, 90);
  }

  function cleanRecursiveUrl(u) {
    var c = new URL(u.href);
    c.hash = '';
    return c;
  }

  function isPlaylistUrl(u) {
    return /\.(m3u8?|json)$/i.test(u.pathname || '');
  }

  function isScannableUrl(u) {
    var parts = String(u.pathname || '').split('/');
    var last = parts[parts.length - 1] || '';
    return u.pathname.charAt(u.pathname.length - 1) === '/' || !last ||
      last.indexOf('.') === -1 || /\.(html?|php)$/i.test(last);
  }

  function recursiveSourceName(u) {
    var parts = [];
    try { parts = decodeURIComponent(u.pathname || '').split('/').filter(Boolean); } catch (e) { parts = []; }
    if (parts.length) parts.pop();
    var host = String(u.hostname || 'playlist').replace(/^www\./, '');
    return (parts.length ? host + ' / ' + parts.join(' / ') : host).slice(0, 80);
  }

  function relayPlaylistUrl(url) {
    return playableUrl(url) + '&raw=1';
  }

  function playlistSources(url) {
    if (!relayBase) return [url];
    if (/^http:\/\//i.test(url)) return [relayPlaylistUrl(url)];
    // Relay first: the relay is same-origin, so a CORS-blocked playlist loads
    // without a failed cross-origin attempt. Direct stays as a fallback.
    return [relayPlaylistUrl(url), url];
  }

  function fetchOnce(url, timeout) {
    var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, timeout) : 0;
    return fetch(url, {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (res) {
      var len = parseInt(res.headers.get('content-length') || '', 10);
      if (len > 12 * 1024 * 1024) throw new Error('file too large');
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.text();
    }).finally(function () {
      if (timer) clearTimeout(timer);
    });
  }

  function fetchTextTimeout(url, timeout) {
    var list = playlistSources(url);
    var i = 0;
    var reasons = [];
    function next(lastErr) {
      if (i >= list.length) {
        var text = reasons.join(' / ');
        return Promise.reject(text ? new Error(text) : lastErr);
      }
      var target = list[i++];
      return fetchOnce(target, timeout).catch(function (err) {
        var msg = err && err.message ? err.message : 'failed';
        if (reasons.indexOf(msg) === -1) reasons.push(msg);
        return next(err);
      });
    }
    return next();
  }

  function importPlaylistText(body, urlObj) {
    if (/\.json$/i.test(urlObj.pathname || '') || /^\s*\{/.test(body)) {
      var imported = importBundle(body);
      return { added: imported.added, dupes: imported.dupes };
    }
    var r = parseAndAdd(body, recursiveSourceName(urlObj), 'url');
    return { added: r.added, dupes: r.dupes };
  }

  async function recursiveImport(rootText) {
    if (recursiveRunning) return;

    var status = $('#pl-status');
    var importBtn = $('#rec-import');
    var cancelBtn = $('#rec-cancel');
    var root;
    try {
      root = new URL(String(rootText || '').trim());
    } catch (e) {
      status.className = 'hint err';
      status.textContent = 'Enter a full http(s) directory URL.';
      return;
    }
    if (!/^https?:$/.test(root.protocol)) {
      status.className = 'hint err';
      status.textContent = 'Enter a full http(s) directory URL.';
      return;
    }
    if (root.username || root.password) {
      status.className = 'hint err';
      status.textContent = 'Remove any embedded username/password from the directory URL.';
      return;
    }
    root = cleanRecursiveUrl(root);

    recursiveRunning = true;
    recursiveCancel = false;
    if (importBtn) importBtn.disabled = true;
    if (cancelBtn) cancelBtn.hidden = false;

    var fails = [];
    var added = 0, dupes = 0, ok = 0;
    var playlists = [];
    var seenPlaylists = Object.create(null);
    var seenPages = Object.create(null);
    var queuedPages = Object.create(null);
    var queue = [];

    function enqueuePlaylist(u) {
      if (seenPlaylists[u.href] || playlists.length >= 50) return;
      seenPlaylists[u.href] = 1;
      playlists.push(u);
    }

    function enqueuePage(u, depth) {
      if (seenPages[u.href] || queuedPages[u.href]) return;
      queuedPages[u.href] = 1;
      queue.push({ url: u, depth: depth });
    }

    if (isPlaylistUrl(root)) enqueuePlaylist(root);
    else enqueuePage(root, 0);

    var pages = 0;
    try {
      while (queue.length && pages < 100 && !recursiveCancel) {
        var item = queue.shift();
        pages++;
        seenPages[item.url.href] = 1;

        status.className = 'hint';
        status.textContent = 'Scanning folders… ' + pages + ' checked · ' + playlists.length + ' playlists found';

        var body;
        try {
          body = await fetchTextTimeout(item.url.href, 15000);
        } catch (err) {
          fails.push(recursiveLabel(item.url) + ' (folder: ' + (err && err.message ? err.message : 'failed') + ')');
          continue;
        }
        if (recursiveCancel) break;

        var doc;
        try {
          doc = new DOMParser().parseFromString(body, 'text/html');
        } catch (e) {
          continue;
        }

        var anchors = doc.querySelectorAll('a[href]');
        for (var i = 0; i < anchors.length; i++) {
          if (recursiveCancel) break;
          var href = anchors[i].getAttribute('href');
          if (!href) continue;

          var link;
          try { link = new URL(href, item.url.href); } catch (e) { continue; }
          if (link.origin !== root.origin || link.username || link.password) continue;
          link = cleanRecursiveUrl(link);

          if (isPlaylistUrl(link)) enqueuePlaylist(link);
          else if (item.depth < 3 && isScannableUrl(link)) enqueuePage(link, item.depth + 1);
        }
      }

      if (!playlists.length) {
        status.className = 'hint err';
        status.textContent = (recursiveCancel ? 'Stopped. ' : '') +
          'No nested playlist files found under that directory. Only same-host .m3u/.m3u8/.json links are followed — the server must also allow browser access (CORS).';
        return;
      }

      for (var j = 0; j < playlists.length; j++) {
        if (recursiveCancel) break;
        var purl = playlists[j];
        status.className = 'hint';
        status.textContent = 'Importing nested playlist ' + (j + 1) + ' of ' + playlists.length + '…';
        try {
          var text = await fetchTextTimeout(purl.href, 20000);
          var r = importPlaylistText(text, purl);
          added += r.added;
          dupes += r.dupes;
          ok++;
        } catch (err) {
          fails.push(recursiveLabel(purl) + ' (' + (err && err.message ? err.message : 'failed') + ')');
        }
      }

      status.className = fails.length ? 'hint err' : 'hint ok';
      status.textContent = (recursiveCancel ? 'Stopped. ' : '') +
        bulkSummary(added, dupes, ok, playlists.length, fails);
      if (added) $('#rec-url').value = '';
    } finally {
      recursiveRunning = false;
      if (importBtn) importBtn.disabled = false;
      if (cancelBtn) cancelBtn.hidden = true;
    }
  }

  function directName(u) {
    var parts = [];
    try { parts = decodeURIComponent(u.pathname || '').split('/').filter(Boolean); } catch (e) { parts = []; }
    var last = parts.length ? parts[parts.length - 1] : '';
    var name = last
      .replace(/\.(m3u8?|mp4|m4v|webm|ogv|ogg|mp3|aac|mov|mkv)$/i, '')
      .replace(/[-_]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!name || /^(index|master|playlist|stream|live)$/i.test(name)) {
      name = String(u.hostname || 'Direct stream').replace(/^www\./, '');
    }
    return name.slice(0, 80);
  }

  function playDirectUrl(raw) {
    var status = $('#direct-status');
    var text = String(raw || '').trim();
    var u;
    try {
      u = new URL(text);
    } catch (e) {
      status.className = 'hint err';
      status.textContent = 'Enter a full media URL, e.g. https://example.com/stream.m3u8 or srt://host:9000.';
      return;
    }
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
      status.className = 'hint err';
      status.textContent = 'Enter a full media URL, e.g. https://example.com/stream.m3u8 or srt://host:9000.';
      return;
    }

    var name = directName(u);
    var ch = null;
    try {
      addSource('Direct URL', 'url', [{
        name: name,
        tvgId: '',
        tvgName: '',
        group: 'Direct URL',
        logo: '',
        url: u.href,
        chno: 0,
        radio: false
      }]);
      ch = store.channels.filter(function (c) { return c.url === u.href; })[0] || null;
    } catch (e) {
      if (status) {
        status.className = 'hint err';
        status.textContent = e && e.message ? e.message : 'Could not save that URL.';
      }
    }

    if (!ch) {
      var insecure = /^http:\/\//i.test(u.href);
      ch = {
        id: hash(u.href + '|' + name),
        name: name,
        tvgName: '',
        tvgId: '',
        group: 'Direct URL',
        logo: '',
        url: u.href,
        chno: 0,
        radio: false,
        sourceId: 'direct',
        sourceName: 'Direct URL',
        num: 0,
        insecure: insecure,
        blockedHttps: insecure && location.protocol === 'https:' && !relayBase,
        supported: isSupported(u.href),
        adult: isAdult({ name: name, group: 'Direct URL' })
      };
    }

    closeDialog('#dlg-playlist');

    if (!ch.supported) {
      toast('Saved under “Direct URL”. This browser can’t play ' + u.protocol + ' links, but the entry is kept in your library.', 6500);
      return;
    }
    tune(ch, { force: true });
  }

  function readFiles(files) {
    var status = $('#pl-status');
    var list = Array.prototype.slice.call(files || []);
    if (!list.length) return;

    var added = 0, dupes = 0, ok = 0, fails = [];
    var chain = Promise.resolve();

    list.forEach(function (file, i) {
      chain = chain.then(function () {
        status.className = 'hint';
        status.textContent = 'Reading ' + (i + 1) + ' of ' + list.length + ' · ' + file.name + '…';
        return file.text()
          .then(function (text) {
            if (/\.json$/i.test(file.name) || /^\s*\{/.test(text)) {
              var imported = importBundle(text);
              added += imported.added;
              dupes += imported.dupes;
              if (imported.fails) fails.push(file.name + ' (' + imported.fails + ' source' + (imported.fails === 1 ? '' : 's') + ' skipped)');
            } else {
              var r = parseAndAdd(text, file.name, 'file');
              added += r.added;
              dupes += r.dupes;
            }
            ok++;
          })
          .catch(function (err) {
            fails.push(file.name + ' (' + (err && err.message ? err.message : 'unreadable') + ')');
          });
      });
    });

    chain.then(function () {
      status.className = fails.length ? 'hint err' : 'hint ok';
      status.textContent = bulkSummary(added, dupes, ok, list.length, fails).replace(/playlist(s?)/, 'file$1');
    });
  }

  /* ------------------------------------------------------- source catalog */

  function catalogUrl(url) {
    try {
      var u = new URL(url, location.href);
      return /^https?:$/.test(u.protocol) ? u.href : '';
    } catch (e) { return ''; }
  }

  function renderCatalog() {
    var host = $('#catalog');
    if (!host) return;
    host.textContent = '';

    if (!catalog.length) {
      host.appendChild(el('p', { class: 'hint', text: 'No suggested sources loaded. Add entries to playlists.json next to index.html.' }));
      return;
    }

    catalog.forEach(function (src) {
      var url = catalogUrl(src.url);
      if (!url) return;
      var row = el('div', { class: 'src-row' },
        el('div', { class: 'src-main' },
          el('span', { class: 'src-name', text: src.name }),
          src.note ? el('span', { class: 'src-note', text: src.note }) : null
        )
      );
      var add = el('button', { class: 'btn ghost small', type: 'button', text: 'Add' });
      add.addEventListener('click', function () { loadFromUrl(url, src.name); });
      row.appendChild(add);
      host.appendChild(row);
    });
  }

  function loadCatalog() {
    return fetch('playlists.json', { cache: 'no-cache' })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) {
        var list = Array.isArray(data) ? data : (data && Array.isArray(data.sources) ? data.sources : []);
        catalog = list.filter(function (s) {
          return s && typeof s.name === 'string' && typeof s.url === 'string';
        }).slice(0, 50);
        if ($('#dlg-playlist').open) renderCatalog();
      })
      .catch(function () { catalog = []; });
  }

  function readGuideFile(file) {
    var status = $('#epg-status');
    status.textContent = 'Reading ' + file.name + '…';
    status.className = 'hint';
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var n = loadGuide(String(reader.result), file.name);
        status.className = 'hint ok';
        status.textContent = 'Guide loaded for ' + fmt(n) + ' channels.';
      } catch (err) {
        status.className = 'hint err';
        status.textContent = err.message;
      }
    };
    reader.onerror = function () {
      status.className = 'hint err';
      status.textContent = 'Could not read that file.';
    };
    reader.readAsText(file);
  }

  function loadGuideFromUrl(url) {
    var status = $('#epg-status');
    status.textContent = 'Fetching guide…';
    status.className = 'hint';
    fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.text();
      })
      .then(function (text) {
        var n = loadGuide(text, hostLabel(url));
        status.className = 'hint ok';
        status.textContent = 'Guide loaded for ' + fmt(n) + ' channels.';
      })
      .catch(function (err) {
        status.className = 'hint err';
        status.textContent = 'Could not load the guide (' + err.message + ').';
      });
  }

  function clearAllFilters() {
    store.country = '';
    store.language = '';
    settings.hiddenGroups = [];
    saveSettings();
    refreshGeoFilters();
    renderSidebar();
    applyView();
    if ($('#dlg-filters').open) renderFilterDialog();
  }

  /* ------------------------------------------------------- filters dialog */

  function groupCountsAll() {
    var groups = Object.create(null);
    contentChannels().forEach(function (c) { groups[c.group] = (groups[c.group] || 0) + 1; });
    return groups;
  }

  function renderFilterDialog() {
    var cats = $('#f-cats');
    if (!cats) return;

    var opts = geoOptions();
    fillSelect($('#f-country'), 'All countries', opts.countries, store.country);
    fillSelect($('#f-language'), 'All languages', opts.langs, store.language);

    var groups = groupCountsAll();
    var names = Object.keys(groups).sort();
    cats.textContent = '';

    names.forEach(function (g) {
      var row = el('label', { class: 'cat-row' });
      var cb = el('input', { type: 'checkbox', 'data-group': g });
      cb.checked = settings.hiddenGroups.indexOf(g) === -1;
      cb.addEventListener('change', function () { toggleGroup(g, cb.checked); });
      row.appendChild(cb);
      row.appendChild(el('span', { class: 'cat-name', text: g }));
      row.appendChild(el('span', { class: 'cat-count', text: fmt(groups[g]) }));
      cats.appendChild(row);
    });

    updateFilterCounts();
    var flagged = adultCount();
    var label = $('#f-adult-count');
    if (label) label.textContent = fmt(flagged) + ' channel' + (flagged === 1 ? '' : 's') + ' flagged by name or category.';

    $$('#f-adult-mode .seg-btn').forEach(function (b) {
      var on = b.dataset.mode === settings.adultMode;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function updateFilterCounts() {
    var host = $('#f-cats');
    if (!host) return;
    var boxes = $$('input[data-group]', host);
    var shown = boxes.filter(function (b) { return b.checked; }).length;
    var elCount = $('#f-cat-count');
    if (elCount) elCount.textContent = shown + ' of ' + boxes.length + ' shown';
  }

  function toggleGroup(group, visible) {
    var idx = settings.hiddenGroups.indexOf(group);
    if (!visible && idx === -1) settings.hiddenGroups.push(group);
    if (visible && idx > -1) settings.hiddenGroups.splice(idx, 1);
    saveSettings();

    if (!visible && store.view === 'group:' + group) store.view = 'all';

    renderSidebar();
    refreshGeoFilters();
    applyView();
    updateFilterCounts();
  }

  function setAdultMode(mode) {
    settings.adultMode = mode;
    saveSettings();

    if (mode === 'hide' && store.view === 'adult') store.view = 'all';
    if (store.view.indexOf('group:') === 0 && !groupCounts()[store.view.slice(6)]) store.view = 'all';

    renderSidebar();
    refreshGeoFilters();
    applyView();
    syncSettingsUI();
    if ($('#dlg-filters').open) renderFilterDialog();
  }

  /* --------------------------------------------------------------- profiles */

  function renderProfiles() {
    var host = $('#profile-list');
    if (!host) return;

    if (!window.Profiles) {
      host.textContent = '';
      host.appendChild(el('p', { class: 'hint', text: 'Profiles are not available in this browser.' }));
      return;
    }

    host.textContent = '';
    host.appendChild(el('p', { class: 'hint tiny', text: 'Loading…' }));

    window.Profiles.all().then(function (list) {
      host.textContent = '';
      list.sort(function (a, b) { return (b.updated || 0) - (a.updated || 0); });

      if (!list.length) {
        host.appendChild(el('p', { class: 'hint', text: 'No profiles saved yet. Load your channels, then save the current library under a name.' }));
        return;
      }

      list.forEach(function (p) {
        var count = p.snapshot && p.snapshot.channels ? p.snapshot.channels.length : 0;
        var row = el('div', { class: 'src-row' },
          el('div', { class: 'src-main' },
            el('span', { class: 'src-name', text: p.name }),
            el('span', {
              class: 'src-note',
              text: fmt(count) + ' channels · ' + new Date(p.updated || Date.now()).toLocaleString()
            })
          )
        );

        if (p.id === activeProfile) {
          row.appendChild(el('span', { class: 'profile-current', text: 'current' }));
        } else {
          var open = el('button', { class: 'btn ghost small', type: 'button', text: 'Open' });
          open.addEventListener('click', function () { openProfile(p); });
          row.appendChild(open);
        }

        var del = el('button', {
          class: 'icon-btn small', type: 'button',
          'aria-label': 'Delete profile ' + p.name, text: '✕'
        });
        del.addEventListener('click', function () { deleteProfile(p); });
        row.appendChild(del);

        host.appendChild(row);
      });
    }).catch(function () {
      host.textContent = '';
      host.appendChild(el('p', { class: 'hint err', text: 'Could not read saved profiles.' }));
    });
  }

  function saveCurrentProfile() {
    if (!window.Profiles) return;
    var input = $('#profile-name');
    var status = $('#profile-status');
    var typed = (input && input.value ? input.value : '').trim();

    window.Profiles.all().then(function (list) {
      var existing = activeProfile ? list.filter(function (p) { return p.id === activeProfile; })[0] : null;
      var name = typed || (existing && existing.name) || 'My profile';
      // A new name creates a new profile; the current name (or an empty box)
      // updates the active one.
      var id = existing && name === existing.name ? existing.id : ('p' + Date.now().toString(36));

      return window.Profiles.put({
        id: id,
        name: name,
        updated: Date.now(),
        snapshot: serializeLibrary()
      }).then(function () {
        activeProfile = id;
        localStorage.setItem('opentv.activeProfile', id);
        if (input) input.value = '';
        if (status) { status.className = 'hint tiny'; status.textContent = 'Saved “' + name + '”.'; }
        renderProfiles();
        toast('Profile “' + name + '” saved.');
      });
    }).catch(function () {
      if (status) { status.className = 'hint err'; status.textContent = 'Could not save the profile.'; }
    });
  }

  function applyLibrarySnapshot(snap) {
    store.sources = (snap.sources || []).map(function (src) {
      return { id: src.id, name: src.name || 'Playlist', kind: src.kind || 'file' };
    });
    if (!store.sources.length) store.sources = [{ id: 'legacy', name: 'Playlist', kind: 'file' }];

    store.channels = (snap.channels || []).map(function (c) {
      return hydrateChannel(c, store.sources);
    });

    renumber();
    store.view = 'all';
    store.query = '';
    search.value = '';
    saveLibrary();
    renderSidebar();
    applyView();
    refreshGeoFilters();
    updateRateUI();
  }

  function openProfile(profile) {
    window.Profiles.get(profile.id).then(function (target) {
      if (!target) { toast('That profile no longer exists.'); return; }

      var saveCurrent = Promise.resolve();
      if (activeProfile && activeProfile !== profile.id) {
        saveCurrent = window.Profiles.get(activeProfile).then(function (cur) {
          if (!cur) return;
          return window.Profiles.put({
            id: cur.id, name: cur.name, updated: Date.now(), snapshot: serializeLibrary()
          });
        });
      }

      return saveCurrent.then(function () {
        applyLibrarySnapshot(target.snapshot || {});
        activeProfile = profile.id;
        localStorage.setItem('opentv.activeProfile', profile.id);
        renderProfiles();
        closeDialog('#dlg-playlist');
        toast('Opened profile “' + target.name + '”.');
      });
    }).catch(function () {
      toast('Could not open that profile.');
    });
  }

  function deleteProfile(profile) {
    if (profile.id === activeProfile) {
      toast('Open another profile before deleting the current one.');
      return;
    }
    if (!window.confirm('Delete profile “' + profile.name + '”?')) return;
    window.Profiles.del(profile.id).then(function () {
      renderProfiles();
      toast('Profile deleted.');
    }).catch(function () {
      toast('Could not delete that profile.');
    });
  }

  /* ----------------------------------------------------------------- player */

  function destroyHls() {
    if (hls) {
      try { hls.destroy(); } catch (e) { /* ignore */ }
      hls = null;
    }
  }

  function setStatus(text) {
    stageStatus.textContent = text || '';
    stageStatus.hidden = !text;
  }

  function showError(text) {
    stageErrorText.textContent = text;
    stageError.hidden = false;
    setStatus('');
  }

  function clearError() {
    stageError.hidden = true;
    stageErrorText.textContent = '';
  }

  function scheduleRetry(ch) {
    if (retries >= 3) {
      var detail = lastErrorDetail ? ' (' + lastErrorDetail + ')' : '';
      showError('This stream did not load' + detail + '. Many playlists block playback from a browser (CORS), ' +
        'the link may be offline, or it needs a login/referer. ' +
        (relayBase
          ? 'The relay could not fetch it either — try another channel or source.'
          : 'Open OpenTV from its own server (node serve.js, Docker, or the Cloudflare Pages deployment) so blocked streams retry through the same-origin relay.'));
      return;
    }
    retries++;
    setStatus('Reconnecting… (' + retries + '/3)' + (lastErrorDetail ? ' · ' + lastErrorDetail : ''));
    clearTimeout(retryTimer);
    retryTimer = setTimeout(function () { attach(ch, true); }, 1000 * retries);
  }

  function attach(ch, isRetry) {
    if (recorder) stopRecording();
    destroyHls();
    clearTimeout(retryTimer);
    clearError();
    if (!isRetry) {
      retries = 0;
      lastErrorDetail = '';
      streamAttempt = 0;
    }

    video.pause();
    video.removeAttribute('src');
    try { video.load(); } catch (e) { /* ignore */ }
    setStatus('Connecting…');

    // On retry keep the attempt that got furthest (e.g. the relay after a
    // CORS-blocked direct fetch) instead of starting over at direct.
    streamAttempts = streamSources(ch.url);
    if (streamAttempt >= streamAttempts.length) streamAttempt = streamAttempts.length - 1;
    if (streamAttempt < 0) streamAttempt = 0;
    attachSource(ch);
  }

  function attachSource(ch) {
    destroyHls();
    attachGen++;
    var myGen = attachGen;
    var url = streamAttempts[streamAttempt] || ch.url;
    var hasFallback = streamAttempt < streamAttempts.length - 1;
    var nativeHls = !!video.canPlayType('application/vnd.apple.mpegurl');
    // Check the original URL: a relay URL has no file extension.
    var isFile = /\.(mp4|m4v|webm|ogv|ogg|mp3|aac|mov)(\?|#|$)/i.test(ch.url);

    function failed(detail) {
      if (current !== ch || myGen !== attachGen) return;
      if (detail) lastErrorDetail = detail;
      if (hasFallback) {
        streamAttempt++;
        setStatus('Trying the local relay…');
        attachSource(ch);
        return;
      }
      scheduleRetry(ch);
    }

    function loaded() {
      if (current !== ch || myGen !== attachGen) return;
      lastErrorDetail = '';
      setStatus('');
      clearError();
      if (settings.autoplay) video.play().catch(function () { /* user gesture needed */ });
    }

    if (!isFile && !nativeHls && window.Hls && window.Hls.isSupported()) {
      // HLS.js path — also used for URLs without a recognisable extension,
      // since most IPTV endpoints serve HLS.
      var myHls = new window.Hls({
        enableWorker: true,
        lowLatencyMode: false,
        backBufferLength: 30,
        maxBufferLength: 30,
        manifestLoadingTimeOut: 15000,
        fragLoadingTimeOut: 25000
      });
      hls = myHls;
      myHls.loadSource(url);
      myHls.attachMedia(video);

      myHls.on(window.Hls.Events.MANIFEST_PARSED, loaded);

      myHls.on(window.Hls.Events.ERROR, function (evt, data) {
        if (myGen !== attachGen || !data || !data.fatal) return;
        if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR) {
          try { myHls.recoverMediaError(); return; } catch (e) { /* fall through */ }
        }
        if (window.console && console.warn) {
          console.warn('[OpenTV] stream error', {
            host: sourceHost(url),
            code: data.response && data.response.code,
            details: data.details
          });
        }
        failed(hlsErrorDetail(data));
      });
    } else {
      video.src = url;
      video.addEventListener('loadeddata', function onLoaded() {
        video.removeEventListener('loadeddata', onLoaded);
        loaded();
      });
      video.addEventListener('error', function onErr() {
        video.removeEventListener('error', onErr);
        if (myGen !== attachGen) return;
        var code = video.error ? video.error.code : 0;
        if (window.console && console.warn) {
          console.warn('[OpenTV] media element error', { host: sourceHost(url), code: code });
        }
        failed(code ? 'media error ' + code : '');
      });
      video.load();
    }
  }

  function stageUI() {
    if (!current) return;
    btnRecord.hidden = !canRecord();
    if (btnCast) btnCast.hidden = !('remote' in video);
    updateRateUI();
    stageName.textContent = current.name;
    stageGroup.textContent = current.group + (current.adult ? ' · 18+' : '');
    if (current.logo) {
      stageLogo.src = current.logo;
      stageLogo.hidden = false;
    } else {
      stageLogo.removeAttribute('src');
      stageLogo.hidden = true;
    }
    var fav = store.favourites.indexOf(current.id) > -1;
    playerFav.textContent = fav ? '★' : '☆';
    playerFav.classList.toggle('on', fav);
    playerFav.setAttribute('aria-label', fav ? 'Remove from favourites' : 'Add to favourites');
    updateStageNow();
  }

  function addRecent(id) {
    store.recents = [id].concat(store.recents.filter(function (x) { return x !== id; })).slice(0, 30);
    writeJSON(KEYS.recents, store.recents);
  }

  function tune(ch, opts) {
    if (!ch) return;
    if (ch.blockedHttps && !relayBase) {
      toast('This stream is http:// and the app is on https://, so the browser blocks it. Open the app from the local server (http://localhost:8300) to play it.', 6500);
      return;
    }
    destroyPreview();
    var wasSame = current && current.id === ch.id;
    current = ch;
    video.playbackRate = settings.playbackRate;
    tunedList = currentList.slice();
    if (!tunedList.some(function (c) { return c.id === ch.id; })) tunedList.unshift(ch);
    addRecent(ch.id);
    stageUI();
    openStage();
    if (!wasSame || (opts && opts.force)) {
      video.muted = false;
      attach(ch);
    }
  }

  function openStage() {
    stage.hidden = false;
    stage.setAttribute('aria-hidden', 'false');
    document.body.classList.add('playing');
    pokeStage();
    requestWakeLock();
  }

  function closeStage() {
    stage.hidden = true;
    stage.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('playing');
    stage.classList.remove('idle');
    clearInterval(stageIdleTimer);
    if (recorder) stopRecording();
    video.pause();
    destroyHls();
    video.removeAttribute('src');
    try { video.load(); } catch (e) { /* ignore */ }
    current = null;
    releaseWakeLock();
    if (document.fullscreenElement) document.exitFullscreen().catch(function () {});
    if (store.view === 'all') renderResume();
  }

  function pokeStage() {
    stage.classList.remove('idle');
    clearInterval(stageIdleTimer);
    stageIdleTimer = setInterval(function () {
      if (!video.paused) stage.classList.add('idle');
    }, 4000);
  }

  function step(delta) {
    if (!tunedList.length) return;
    var i = tunedList.findIndex(function (c) { return current && c.id === current.id; });
    if (i < 0) i = 0;
    var next = tunedList[(i + delta + tunedList.length) % tunedList.length];
    tune(next);
  }

  function toggleFav(id) {
    var i = store.favourites.indexOf(id);
    if (i > -1) store.favourites.splice(i, 1);
    else store.favourites.push(id);
    writeJSON(KEYS.favs, store.favourites);

    var card = $('.card[data-id="' + id + '"]', grid);
    if (card) card.classList.toggle('is-fav', i === -1);
    if (current && current.id === id) stageUI();

    var ch = channelById(id);
    toast(i > -1 ? 'Removed ' + (ch ? ch.name : 'channel') + ' from favourites' : 'Added ' + (ch ? ch.name : 'channel') + ' to favourites');
    if (store.view === 'fav') applyView();
    else renderSidebar();
  }

  var PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];

  function rateLabel(rate) {
    return (Number.isInteger(rate) ? String(rate) : String(rate)) + '×';
  }

  function updateRateUI() {
    if (!btnSpeed) return;
    btnSpeed.textContent = rateLabel(settings.playbackRate);
    btnSpeed.setAttribute('aria-label', 'Playback speed ' + rateLabel(settings.playbackRate));
  }

  function cycleRate() {
    var i = PLAYBACK_RATES.indexOf(settings.playbackRate);
    settings.playbackRate = PLAYBACK_RATES[(i < 0 ? 2 : i + 1) % PLAYBACK_RATES.length];
    video.playbackRate = settings.playbackRate;
    updateRateUI();
    saveSettings();
  }

  /* -------------------------------------------------------------- recording */

  function canRecord() {
    return !!window.MediaRecorder &&
      (typeof video.captureStream === 'function' ||
        !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia));
  }

  function recMime() {
    var types = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
    for (var i = 0; i < types.length; i++) {
      if (window.MediaRecorder && MediaRecorder.isTypeSupported(types[i])) return types[i];
    }
    return '';
  }

  function recSeconds() { return Math.max(0, Math.floor((Date.now() - recStart) / 1000)); }

  function updateRecUI() {
    var on = !!(recorder && recorder.state === 'recording');
    btnRecord.classList.toggle('on', on);
    btnRecord.setAttribute('aria-label', on ? 'Stop recording' : 'Record this channel');
    recBadge.hidden = !on;
    if (on) {
      var s = recSeconds();
      recTime.textContent = 'REC ' + String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
    }
  }

  function downloadBlob(blob, filename) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 15000);
  }

  function fileStamp() {
    var d = new Date();
    var p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes());
  }

  function downloadText(text, filename, type) {
    downloadBlob(new Blob([text], { type: type || 'text/plain;charset=utf-8' }), filename);
  }

  function exportM3U() {
    if (!store.channels.length) { toast('There is nothing to export yet.'); return; }
    downloadText(window.Library.toM3U(store.channels), 'opentv-' + fileStamp() + '.m3u', 'audio/x-mpegurl;charset=utf-8');
    toast('Exported ' + fmt(store.channels.length) + ' channels as M3U.');
  }

  function exportBundle() {
    if (!store.channels.length) { toast('There is nothing to export yet.'); return; }
    var bundle = window.Library.toBundle(store.sources, store.channels);
    downloadText(JSON.stringify(bundle, null, 2), 'opentv-' + fileStamp() + '.json', 'application/json;charset=utf-8');
    toast('Exported ' + fmt(store.sources.length) + ' playlist' + (store.sources.length === 1 ? '' : 's') + ' and ' + fmt(store.channels.length) + ' channels.');
  }

  function copyM3U() {
    if (!store.channels.length) { toast('There is nothing to copy yet.'); return; }
    if (!navigator.clipboard || !navigator.clipboard.writeText) {
      toast('Clipboard is not available here — use Export instead.');
      return;
    }
    navigator.clipboard.writeText(window.Library.toM3U(store.channels)).then(function () {
      toast('M3U copied to the clipboard.');
    }, function () {
      toast('Clipboard was blocked — use Export instead.');
    });
  }

  function importBundle(text) {
    var data = window.Library.parseBundle(text);
    var groups = Object.create(null);
    data.channels.forEach(function (c) {
      (groups[c.sourceId] || (groups[c.sourceId] = [])).push(c);
    });

    var added = 0, dupes = 0, fails = 0;
    data.sources.forEach(function (src) {
      var list = groups[src.id];
      if (!list || !list.length) return;
      try {
        var r = addSource(src.name, src.kind, list);
        added += r.added;
        dupes += r.dupes;
      } catch (e) {
        if (e && e.friendly) fails++;
        else throw e;
      }
    });
    return { added: added, dupes: dupes, fails: fails };
  }

  function startRecording() {
    if (!canRecord()) {
      toast('This browser cannot record video. Try Chrome, Edge or Safari.');
      return;
    }
    if (recorder) return;

    if (typeof video.captureStream === 'function') {
      try {
        beginRecorder(video.captureStream(), 'channel');
        return;
      } catch (e) {
        // Cross-origin media is tainted: fall back to screen capture below.
      }
    }

    if (navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) {
      toast('This stream is cross-origin. In the picker, choose this tab or window to record what is on screen.', 6000);
      navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: true })
        .then(function (stream) { beginRecorder(stream, 'screen'); })
        .catch(function () { toast('Recording cancelled.'); });
      return;
    }

    toast('Recording is not supported for this stream.');
  }

  function beginRecorder(stream, source) {
    try {
      var mime = recMime();
      recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      recChunks = [];
      recorder.ondataavailable = function (e) { if (e.data && e.data.size) recChunks.push(e.data); };
      recorder.onstop = finishRecording;
      recorder.onerror = function (e) {
        toast('Recording error: ' + ((e && e.error && e.error.message) || 'unknown'));
        stopRecording(true);
      };

      if (source === 'screen' && stream.getVideoTracks) {
        var track = stream.getVideoTracks()[0];
        if (track) track.addEventListener('ended', function () { stopRecording(true); });
      }

      recorder.start(1000);
      recStart = Date.now();
      clearInterval(recTimer);
      recTimer = setInterval(updateRecUI, 1000);
      updateRecUI();
      toast(source === 'screen'
        ? 'Recording the selected screen — stop from here or the browser’s sharing bar.'
        : 'Recording this channel — saved to your downloads. Personal use only.');
    } catch (err) {
      recorder = null;
      updateRecUI();
      toast('Recording failed: ' + (err.message || 'the stream may be protected.'), 5000);
    }
  }

  function finishRecording() {
    var mime = (recorder && recorder.mimeType) || 'video/webm';
    var blob = new Blob(recChunks, { type: mime });
    recChunks = [];
    recorder = null;
    clearInterval(recTimer);
    updateRecUI();
    if (!blob.size) { toast('Recording was empty — nothing saved.'); return; }
    var ext = mime.indexOf('mp4') > -1 ? 'mp4' : 'webm';
    var base = (current ? current.name : 'channel').replace(/[^\w.-]+/g, '_').slice(0, 48) || 'channel';
    var stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
    downloadBlob(blob, base + '-' + stamp + '.' + ext);
    toast('Recording saved (' + (blob.size < 1048576 ? (blob.size / 1024).toFixed(0) + ' KB' : (blob.size / 1048576).toFixed(1) + ' MB') + ').');
  }

  function stopRecording() {
    if (!recorder) return;
    clearInterval(recTimer);
    try {
      if (recorder.state !== 'inactive') recorder.stop();
      else finishRecording();
    } catch (e) {
      recorder = null;
      updateRecUI();
    }
  }

  function toggleRecording() {
    if (recorder) stopRecording();
    else startRecording();
  }

  /* ----------------------------------------------------------------- keypad */

  function openKeypad() {
    keypad.hidden = false;
    keypadDisplay.textContent = numBuf || '—';
    clearTimeout(numTimer);
    var first = $('[data-digit="1"]', keypad);
    if (first) first.focus();
  }

  function closeKeypad() {
    keypad.hidden = true;
  }

  function keypadInput(value) {
    if (value === 'clear') {
      numBuf = '';
    } else if (value === 'ok') {
      if (!numBuf) { closeKeypad(); return; }
      commitNumber();
      closeKeypad();
      return;
    } else {
      if (numBuf.length < 4) numBuf += value;
    }
    keypadDisplay.textContent = numBuf || '—';
    showOsd(numBuf);
    clearTimeout(numTimer);
  }

  /* -------------------------------------------------------------- wake lock */

  function requestWakeLock() {
    if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    try {
      navigator.wakeLock.request('screen').then(function (lock) {
        wakeLock = lock;
        lock.addEventListener('release', function () { wakeLock = null; });
      }).catch(function () { /* denied or unsupported */ });
    } catch (e) { /* ignore */ }
  }

  function releaseWakeLock() {
    if (wakeLock) {
      try { wakeLock.release(); } catch (e) { /* ignore */ }
      wakeLock = null;
    }
  }

  function reloadApp() {
    if (recorder && !window.confirm('A recording is still running. Reload and discard it?')) return;

    var done = false;
    function go() {
      if (done) return;
      done = true;
      location.reload();
    }

    // Ask the service worker to check for a new shell, then reload regardless.
    if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) {
      navigator.serviceWorker.getRegistration().then(function (reg) {
        if (!reg) { go(); return; }
        return reg.update().then(go, go);
      }).catch(go);
      setTimeout(go, 1500);
    } else {
      go();
    }
  }

  /* ----------------------------------------------------------- card previews */

  var preview = { card: null, video: null, hls: null, timer: 0, hideTimer: 0, loadTimer: 0 };
  var previewFailed = Object.create(null);

  function previewAllowed() {
    return !!settings.previews && !stageOpen() && !multiActive && !multiPicking &&
      !document.querySelector('dialog[open]') && !document.fullscreenElement;
  }

  function clearPreviewTimers() {
    clearTimeout(preview.timer);
    clearTimeout(preview.hideTimer);
    clearTimeout(preview.loadTimer);
    preview.timer = preview.hideTimer = preview.loadTimer = 0;
  }

  function destroyPreview() {
    clearPreviewTimers();
    if (preview.hls) {
      try { preview.hls.destroy(); } catch (e) { /* ignore */ }
    }
    if (preview.video) {
      try {
        preview.video.pause();
        preview.video.removeAttribute('src');
        preview.video.load();
      } catch (e) { /* ignore */ }
      if (preview.video.parentNode) preview.video.parentNode.removeChild(preview.video);
    }
    if (preview.card) {
      var th = preview.card.querySelector('.thumb');
      if (th) th.classList.remove('previewing');
    }
    preview.card = null;
    preview.video = null;
    preview.hls = null;
  }

  function schedulePreview(card) {
    if (!previewAllowed()) return;
    if (preview.card === card) { clearTimeout(preview.hideTimer); return; }
    var id = card && card.dataset.id;
    if (!id || previewFailed[id]) return;
    clearTimeout(preview.timer);
    preview.timer = setTimeout(function () { startPreview(card); }, 450);
  }

  function startPreview(card) {
    if (!previewAllowed() || !card.isConnected) return;
    var ch = channelById(card.dataset.id);
    if (!ch || !ch.supported || (ch.blockedHttps && !relayBase)) return;

    destroyPreview();

    var thumb = card.querySelector('.thumb');
    if (!thumb) return;

    var v = document.createElement('video');
    v.className = 'card-preview';
    v.muted = true;
    v.defaultMuted = true;
    v.playsInline = true;
    v.setAttribute('playsinline', '');
    v.setAttribute('muted', '');
    v.setAttribute('aria-hidden', 'true');
    v.preload = 'auto';

    thumb.appendChild(v);
    preview.card = card;
    preview.video = v;

    var finished = false;

    function ok() {
      if (preview.video !== v || finished) return;
      finished = true;
      clearTimeout(preview.loadTimer);
      thumb.classList.add('previewing');
      v.play().catch(function () {});
    }

    function fail(gen) {
      if (preview.video !== v || finished) return;
      if (gen !== undefined && gen !== attemptGen) return;
      // HTTPS direct was CORS-blocked: retry once through the relay.
      if (attempt < attempts.length - 1) {
        attempt++;
        if (preview.hls) {
          try { preview.hls.destroy(); } catch (e) { /* ignore */ }
          preview.hls = null;
        }
        begin();
        return;
      }
      previewFailed[ch.id] = 1;
      destroyPreview();
    }

    var attempts = streamSources(ch.url);
    var attempt = 0;
    var attemptGen = 0;
    var nativeHls = !!v.canPlayType('application/vnd.apple.mpegurl');
    var isFile = /\.(mp4|m4v|webm|ogv|ogg|mp3|aac|mov)(\?|#|$)/i.test(ch.url);

    function begin() {
      attemptGen++;
      var myGen = attemptGen;
      clearTimeout(preview.loadTimer);
      preview.loadTimer = setTimeout(function () { fail(myGen); }, 15000);
      var url = attempts[attempt] || ch.url;

      if (!isFile && !nativeHls && window.Hls && window.Hls.isSupported()) {
        var h = new window.Hls({
          enableWorker: true,
          lowLatencyMode: false,
          maxBufferLength: 8,
          backBufferLength: 4,
          manifestLoadingTimeOut: 12000,
          capLevelToPlayerSize: true,
          startLevel: 0
        });
        h.loadSource(url);
        h.attachMedia(v);
        h.on(window.Hls.Events.MANIFEST_PARSED, ok);
        h.on(window.Hls.Events.ERROR, function (evt, data) {
          if (preview.video !== v || myGen !== attemptGen) return;
          if (data && data.type === window.Hls.ErrorTypes.MEDIA_ERROR) {
            try { h.recoverMediaError(); return; } catch (e) { /* fall through */ }
          }
          if (data && data.fatal) fail(myGen);
        });
        preview.hls = h;
      } else {
        v.src = url;
        v.addEventListener('loadeddata', ok, { once: true });
        v.addEventListener('error', function () { fail(myGen); }, { once: true });
        v.load();
      }
    }

    begin();
  }

  /* --------------------------------------------------------------- multi-view */

  function initMulti() {
    if (tiles.length) return;
    $$('.tile', multiEl).forEach(function (tileEl, i) {
      var v = $('video', tileEl);
      var t = {
        i: i,
        el: tileEl,
        video: v,
        nameEl: $('.tile-name', tileEl),
        stateEl: $('.tile-state', tileEl),
        closeEl: $('.tile-close', tileEl),
        channel: null,
        hls: null,
        retries: 0,
        attempt: 0,
        state: 'empty',
        gen: 0,
        timer: 0
      };

      tileEl.addEventListener('click', function (e) {
        if (e.target.closest('.tile-close')) return;
        if (t.channel) multiSetFocus(i);
      });
      tileEl.addEventListener('dblclick', function () {
        if (t.channel) multiMaximize(i);
      });
      t.closeEl.addEventListener('click', function (e) {
        e.stopPropagation();
        multiRemove(i);
      });
      t.stateEl.addEventListener('click', function (e) {
        e.stopPropagation();
        if (t.state === 'error' && t.channel) {
          t.retries = 0;
          t.attempt = 0;
          tileAttach(t);
        }
      });

      tiles.push(t);
    });
  }

  function multiCountValue() {
    return tiles.filter(function (t) { return !!t.channel; }).length;
  }

  function updateMultiUI() {
    var n = multiCountValue();
    multiCountEl.textContent = n + ' / 4';
    $('#multi-add').disabled = n >= 4;
    multiGrid.dataset.count = String(Math.max(1, n));

    var visible = tiles.filter(function (t) { return !!t.channel; });
    tiles.forEach(function (t) { t.el.hidden = !t.channel; });
    visible.forEach(function (t, idx) {
      t.el.classList.toggle('span-bottom', n === 3 && idx === 2);
    });
  }

  function tileDestroy(t) {
    clearTimeout(t.timer);
    if (t.hls) {
      try { t.hls.destroy(); } catch (e) { /* ignore */ }
      t.hls = null;
    }
    try { t.video.pause(); } catch (e) { /* ignore */ }
    t.video.removeAttribute('src');
    try { t.video.load(); } catch (e) { /* ignore */ }
    t.stateEl.hidden = true;
    t.stateEl.classList.remove('err');
  }

  function tileFail(t, gen) {
    if (t.gen !== gen) return;
    t.retries++;
    if (t.retries <= 2) {
      t.state = 'retry';
      t.stateEl.hidden = false;
      t.stateEl.classList.remove('err');
      t.stateEl.textContent = 'Reconnecting… (' + t.retries + '/2)';
      t.timer = setTimeout(function () {
        if (t.gen === gen) tileAttach(t);
      }, 1200 * t.retries);
    } else {
      t.state = 'error';
      t.el.classList.add('has-error');
      t.stateEl.hidden = false;
      t.stateEl.classList.add('err');
      t.stateEl.textContent = 'Unavailable — tap to retry';
    }
  }

  function tileAttach(t) {
    var ch = t.channel;
    if (!ch) return;

    t.gen++;
    var gen = t.gen;
    tileDestroy(t);
    var v = t.video;

    t.state = 'loading';
    t.el.classList.remove('has-error');
    t.stateEl.hidden = false;
    t.stateEl.classList.remove('err');
    t.stateEl.textContent = 'Connecting…';

    function ok() {
      if (t.gen !== gen) return;
      t.state = 'loaded';
      t.stateEl.hidden = true;
      t.stateEl.textContent = '';
      v.muted = !(multiActive && !multiPicking && multiFocusIdx === t.i);
      v.play().catch(function () { /* muted autoplay is normally allowed */ });
    }

    var attempts = streamSources(ch.url);
    if (t.attempt >= attempts.length) t.attempt = attempts.length - 1;
    if (t.attempt < 0) t.attempt = 0;
    var url = attempts[t.attempt] || ch.url;
    var hasFallback = t.attempt < attempts.length - 1;

    function failTile() {
      if (t.gen !== gen) return;
      if (hasFallback) {
        // HTTPS direct was CORS-blocked: retry this tile through the relay.
        t.attempt++;
        t.stateEl.textContent = 'Trying the relay…';
        tileAttach(t);
        return;
      }
      tileFail(t, gen);
    }

    var nativeHls = !!v.canPlayType('application/vnd.apple.mpegurl');
    var isFile = /\.(mp4|m4v|webm|ogv|ogg|mp3|aac|mov)(\?|#|$)/i.test(ch.url);

    if (!isFile && !nativeHls && window.Hls && window.Hls.isSupported()) {
      var h = new window.Hls({
        enableWorker: true,
        lowLatencyMode: false,
        backBufferLength: 15,
        maxBufferLength: 15,
        manifestLoadingTimeOut: 15000,
        fragLoadingTimeOut: 25000
      });
      h.loadSource(url);
      h.attachMedia(v);
      h.on(window.Hls.Events.MANIFEST_PARSED, ok);
      h.on(window.Hls.Events.ERROR, function (evt, data) {
        if (!data || !data.fatal) return;
        if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR) {
          try { h.recoverMediaError(); return; } catch (e) { /* fall through */ }
        }
        failTile();
      });
      t.hls = h;
    } else {
      v.src = url;
      var onLoaded = function () {
        v.removeEventListener('loadeddata', onLoaded);
        ok();
      };
      var onErr = function () {
        v.removeEventListener('error', onErr);
        failTile();
      };
      v.addEventListener('loadeddata', onLoaded);
      v.addEventListener('error', onErr);
      v.load();
    }
  }

  function multiSetFocus(i, opts) {
    var t = tiles[i];
    if (!t || !t.channel) return;

    multiFocusIdx = i;
    tiles.forEach(function (x, idx) {
      var speaking = idx === i && !!x.channel;
      x.el.classList.toggle('speaking', speaking);
      if (x.channel) {
        x.video.muted = !speaking || multiPicking;
        if (speaking && !multiPicking) x.video.play().catch(function () {});
      }
      x.el.tabIndex = speaking ? 0 : -1;
    });

    if (!opts || opts.focus !== false) {
      try { t.el.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
  }

  function multiAdd(ch) {
    if (!ch) return -1;
    if (ch.blockedHttps && !relayBase) {
      toast('This stream is http:// and the app is on https://, so the browser blocks it.', 6000);
      return -1;
    }
    if (tiles.some(function (t) { return t.channel && t.channel.id === ch.id; })) {
      toast('Already in multi-view.');
      return -1;
    }
    var free = tiles.filter(function (t) { return !t.channel; })[0];
    if (!free) {
      toast('Multi-view holds four channels — close one first.');
      return -1;
    }

    free.channel = ch;
    free.retries = 0;
    free.attempt = 0;
    free.nameEl.textContent = ch.name;
    free.el.hidden = false;
    tileAttach(free);
    updateMultiUI();
    return free.i;
  }

  function multiRemove(i) {
    var t = tiles[i];
    if (!t || !t.channel) return;

    t.gen++;
    tileDestroy(t);
    t.channel = null;
    t.el.hidden = true;
    t.el.classList.remove('speaking', 'span-bottom');
    t.nameEl.textContent = '';
    updateMultiUI();

    if (!multiCountValue()) { closeMulti(); return; }
    if (multiFocusIdx === i) {
      var first = tiles.filter(function (x) { return x.channel; })[0];
      if (first) multiSetFocus(first.i);
    }
  }

  function multiMaximize(i) {
    var t = tiles[i];
    if (!t || !t.channel) return;
    var ch = t.channel;
    closeMulti();
    tune(ch);
  }

  function stopSingleStream() {
    if (recorder) stopRecording();
    if (!stage.hidden) {
      stage.hidden = true;
      stage.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('playing');
      clearInterval(stageIdleTimer);
      stage.classList.remove('idle');
    }
    video.pause();
    destroyHls();
    video.removeAttribute('src');
    try { video.load(); } catch (e) { /* ignore */ }
    current = null;
    releaseWakeLock();
  }

  function openMulti(ch) {
    destroyPreview();
    initMulti();

    if (multiActive) {
      if (ch) {
        var added = multiAdd(ch);
        if (added >= 0) multiSetFocus(added);
      }
      return;
    }

    if (stageOpen()) stopSingleStream();

    multiActive = true;
    multiPicking = false;
    multiEl.hidden = false;
    multiEl.setAttribute('aria-hidden', 'false');
    requestWakeLock();

    var idx = ch ? multiAdd(ch) : -1;
    if (idx < 0 && !multiCountValue()) {
      var first = baseChannels()[0];
      if (first) idx = multiAdd(first);
    }
    if (idx >= 0) multiSetFocus(idx);
    updateMultiUI();
  }

  function closeMulti() {
    if (!multiActive) return;

    tiles.forEach(function (t) {
      t.gen++;
      tileDestroy(t);
      t.channel = null;
      t.el.hidden = true;
      t.el.classList.remove('speaking', 'span-bottom');
    });

    multiActive = false;
    multiPicking = false;
    multiEl.hidden = true;
    multiEl.setAttribute('aria-hidden', 'true');
    pickBanner.hidden = true;
    updateMultiUI();
    releaseWakeLock();
    if (document.fullscreenElement === multiEl) document.exitFullscreen().catch(function () {});
  }

  function startPick() {
    if (!multiActive) return;
    if (multiCountValue() >= 4) { toast('Multi-view is full — close a tile first.'); return; }
    destroyPreview();
    multiPicking = true;
    tiles.forEach(function (t) { if (t.channel) t.video.muted = true; });
    multiEl.hidden = true;
    pickBanner.hidden = false;
    var cancel = $('#pick-cancel');
    if (cancel) cancel.focus();
  }

  function endPick(focusIndex) {
    if (!multiActive) return;
    multiPicking = false;
    pickBanner.hidden = true;

    if (!multiCountValue()) { closeMulti(); return; }

    multiEl.hidden = false;
    var idx = typeof focusIndex === 'number' && focusIndex >= 0 ? focusIndex : multiFocusIdx;
    if (!tiles[idx] || !tiles[idx].channel) {
      var first = tiles.filter(function (t) { return t.channel; })[0];
      idx = first ? first.i : 0;
    }
    multiSetFocus(idx);
    updateMultiUI();
  }

  function interceptPick(ch) {
    if (!multiPicking) return false;
    var slot = multiAdd(ch);
    if (slot >= 0) endPick(slot);
    return true;
  }

  function onMultiKey(e) {
    var k = e.key;
    var vis = tiles.filter(function (t) { return t.channel; }).map(function (t) { return t.i; });
    var pos = vis.indexOf(multiFocusIdx);
    var next = pos;

    if (k === 'MediaPlayPause' || k === 'MediaStop') {
      var mt = tiles[multiFocusIdx];
      if (mt && mt.channel) {
        e.preventDefault();
        if (mt.video.paused) mt.video.play().catch(function () {}); else mt.video.pause();
      }
      return;
    }

    switch (k) {
      case 'ArrowRight': next = Math.min(vis.length - 1, pos + 1); break;
      case 'ArrowLeft': next = Math.max(0, pos - 1); break;
      case 'ArrowDown': next = Math.min(vis.length - 1, pos + 2); break;
      case 'ArrowUp': next = Math.max(0, pos - 2); break;
      default:
        if (k === 'Enter' || k === 'NumpadEnter') {
          e.preventDefault();
          multiMaximize(multiFocusIdx);
          return;
        }
        if (k === 'x' || k === 'X' || k === 'Delete' || k === 'Backspace') {
          e.preventDefault();
          multiRemove(multiFocusIdx);
          return;
        }
        if (k === 'a' || k === 'A' || k === '+') {
          e.preventDefault();
          startPick();
          return;
        }
        if (k === 'f' || k === 'F') { toggleFullscreen(); return; }
        if (k === 'm' || k === 'M') {
          var t = tiles[multiFocusIdx];
          if (t && t.channel) {
            t.video.muted = !t.video.muted;
            toast(t.video.muted ? 'Muted' : 'Sound on');
          }
          return;
        }
        return;
    }

    e.preventDefault();
    if (vis[next] !== undefined) multiSetFocus(vis[next]);
  }

  /* -------------------------------------------------------------- keyboard */

  function normKey(e) {
    var k = e.key;
    if (k === ' ' || k === 'Spacebar') return 'space';
    if (k === 'Esc') return 'escape';
    return String(k).toLowerCase();
  }

  function actionFor(e) {
    var k = normKey(e);
    var keys = settings.keys;
    for (var a in keys) {
      if (Object.prototype.hasOwnProperty.call(keys, a) && keys[a] === k) return a;
    }
    return null;
  }

  function stageOpen() { return !stage.hidden; }

  function togglePlay() {
    if (video.paused) video.play().catch(function () {});
    else video.pause();
    pokeStage();
  }

  function onKeyDown(e) {
    var tag = (e.target.tagName || '').toLowerCase();
    var typing = tag === 'input' || tag === 'textarea' || tag === 'select';
    var dialogOpen = !!document.querySelector('dialog[open]');
    var padOpen = !keypad.hidden;

    if (e.key === 'Escape') {
      if (padOpen) { e.preventDefault(); closeKeypad(); return; }
      if (multiPicking) { e.preventDefault(); endPick(-1); return; }
      if (multiActive) { e.preventDefault(); closeMulti(); return; }
      if (stageOpen() && !dialogOpen) { e.preventDefault(); closeStage(); }
      return;
    }

    if (dialogOpen) return;

    if (multiActive) {
      if (multiPicking) return; // the grid handles navigation while picking
      if (!typing) { onMultiKey(e); return; }
    }

    // Remote / media buttons
    if (e.key === 'MediaPlayPause' || e.key === 'MediaStop') {
      if (stageOpen() && !typing) { e.preventDefault(); togglePlay(); }
      return;
    }
    if (e.key === 'MediaTrackNext' || e.key === 'MediaTrackPrevious') {
      if (stageOpen() && !typing) { e.preventDefault(); step(e.key === 'MediaTrackNext' ? 1 : -1); }
      return;
    }

    if (padOpen && !typing) {
      if (/^[0-9]$/.test(e.key)) { e.preventDefault(); keypadInput(e.key); return; }
      if (e.key === 'Backspace') {
        e.preventDefault();
        numBuf = numBuf.slice(0, -1);
        keypadDisplay.textContent = numBuf || '—';
        showOsd(numBuf);
        return;
      }
      if (e.key === 'Delete') { e.preventDefault(); keypadInput('clear'); return; }
      if (e.key === 'Enter' || e.key === 'NumpadEnter') { e.preventDefault(); keypadInput('ok'); return; }
      // let other keys fall through (arrows still work)
    }

    var action = actionFor(e);

    if (stageOpen()) {
      if (typing) return;
      var onControl = !!e.target.closest && !!e.target.closest('.stage button');
      if (onControl && (e.key === 'Enter' || e.key === ' ')) return;

      if (action === 'playPause' || e.key === 'Enter' || e.key === 'NumpadEnter') {
        e.preventDefault();
        togglePlay();
        return;
      }
      if (action === 'mute') { video.muted = !video.muted; pokeStage(); return; }
      if (action === 'fullscreen') { toggleFullscreen(); return; }
      if (action === 'favourite') { if (current) toggleFav(current.id); return; }
      if (action === 'next') { e.preventDefault(); step(1); return; }
      if (action === 'prev') { e.preventDefault(); step(-1); return; }
      if (action === 'keypad') { e.preventDefault(); openKeypad(); return; }
      if (e.key === 'g' || e.key === 'G') { e.preventDefault(); openMulti(current); return; }

      if (e.key === 'ArrowUp') { e.preventDefault(); video.volume = Math.min(1, video.volume + 0.1); pokeStage(); return; }
      if (e.key === 'ArrowDown') { e.preventDefault(); video.volume = Math.max(0, video.volume - 0.1); pokeStage(); return; }
      if (e.key === 'i') { stage.classList.toggle('idle'); return; }
      return;
    }

    if (typing) {
      if (e.key === 'Enter' && e.target === search) {
        e.preventDefault();
        search.blur();
        var first = $('.card', grid) || $('.guide-row, .tl-row', guide);
        if (first) first.focus();
      }
      return;
    }

    if (e.key === '/' || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) {
      e.preventDefault();
      search.focus();
      search.select();
      return;
    }

    if (action === 'keypad') {
      e.preventDefault();
      if (padOpen) closeKeypad(); else openKeypad();
      return;
    }

    if (/^[0-9]$/.test(e.key)) {
      e.preventDefault();
      numBuf += e.key;
      showOsd(numBuf);
      clearTimeout(numTimer);
      numTimer = setTimeout(commitNumber, 1500);
      return;
    }

    if ((e.key === 'Enter' || e.key === 'NumpadEnter') && numBuf) {
      e.preventDefault();
      commitNumber();
      return;
    }

    if (e.key === 'Backspace') {
      e.preventDefault();
      numBuf = numBuf.slice(0, -1);
      showOsd(numBuf);
      return;
    }
  }

  function showOsd(text) {
    osd.textContent = text;
    osd.hidden = false;
  }

  function commitNumber() {
    clearTimeout(numTimer);
    var n = parseInt(numBuf, 10);
    numBuf = '';
    osd.hidden = true;
    if (!n) return;
    var ch = store.channels.filter(function (c) { return c.num === n; })[0];
    if (!ch) { toast('No channel ' + n + '.'); return; }
    if (!ch.supported) { toast('Channel ' + n + ' uses a protocol this browser cannot play.'); return; }
    if (ch.adult && settings.adultMode === 'hide') {
      toast('Channel ' + n + ' is flagged 18+ and hidden. Set Settings → Adult channels to Show or Only to view it.');
      return;
    }
    tune(ch);
  }

  function onGridKeyDown(e) {
    if (stageOpen()) return;
    if (multiActive && !multiPicking) return;
    var cards = $$('.card', grid);
    if (!cards.length) return;
    var idx = cards.indexOf(document.activeElement);
    var cols = columnCount();
    var target = -1;

    if (actionFor(e) === 'favourite' && idx > -1) {
      e.preventDefault();
      toggleFav(cards[idx].dataset.id);
      return;
    }

    switch (e.key) {
      case 'ArrowRight': target = idx < 0 ? 0 : idx + 1; break;
      case 'ArrowLeft': target = idx <= 0 ? 0 : idx - 1; break;
      case 'ArrowDown': target = idx < 0 ? 0 : idx + cols; break;
      case 'ArrowUp': target = idx - cols; break;
      case 'Home': target = 0; break;
      case 'End': target = cards.length - 1; break;
      case 'Enter':
      case ' ':
        if (numBuf && e.key === 'Enter') return;
        if (idx > -1) {
          e.preventDefault();
          cards[idx].click();
        }
        return;
      default:
        return;
    }

    e.preventDefault();
    if (target < 0) target = 0;
    focusCard(target);
  }

  function onGuideKeyDown(e) {
    if (stageOpen()) return;
    var rows = guideRowEls();
    if (!rows.length) return;
    var idx = rows.indexOf(document.activeElement);
    var target = -1;

    switch (e.key) {
      case 'ArrowDown': target = idx < 0 ? 0 : idx + 1; break;
      case 'ArrowUp': target = idx <= 0 ? 0 : idx - 1; break;
      case 'Home': target = 0; break;
      case 'End': target = rows.length - 1; break;
      case 'Enter':
      case 'NumpadEnter':
        if (idx > -1) { e.preventDefault(); rows[idx].click(); }
        return;
      default: return;
    }
    e.preventDefault();
    var row = rows[Math.max(0, Math.min(target, rows.length - 1))];
    setRovingGuide(row);
    row.focus();
    row.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  /* ---------------------------------------------------------------- dialogs */

  function openDialog(sel) {
    var d = $(sel);
    if (!d) return;
    if (typeof d.showModal === 'function') d.showModal();
    else d.setAttribute('open', '');
    var focusable = d.querySelector('.dlg-body input:not([type="hidden"]), .dlg-body textarea, .dlg-body select') ||
      d.querySelector('.dlg-body button');
    if (focusable) setTimeout(function () { focusable.focus(); }, 30);
  }

  function closeDialog(sel) {
    var d = $(sel);
    if (!d) return;
    if (typeof d.close === 'function') d.close();
    else d.removeAttribute('open');
  }

  function syncSettingsUI() {
    var flagged = adultCount();
    var adultLabel = $('#adult-count');
    if (adultLabel) adultLabel.textContent = fmt(flagged) + ' channel' + (flagged === 1 ? '' : 's') + ' flagged by name or category.';
    var adultLabel2 = $('#f-adult-count');
    if (adultLabel2) adultLabel2.textContent = fmt(flagged) + ' channel' + (flagged === 1 ? '' : 's') + ' flagged by name or category.';
    $$('#adult-mode .seg-btn, #f-adult-mode .seg-btn').forEach(function (b) {
      var on = b.dataset.mode === settings.adultMode;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    $('#set-unsupported').checked = settings.showUnsupported;
    $('#set-numbers').checked = settings.numbers;
    $('#set-autoplay').checked = settings.autoplay;
    $('#set-previews').checked = settings.previews;
    $('#set-tv').checked = settings.tv;
    var info = $('#set-info');
    if (info) {
      var blockedCount = store.channels.filter(function (c) { return c.blockedHttps && !relayBase; }).length;
      info.textContent = fmt(store.channels.length) + ' channels from ' + store.sources.length +
        (store.sources.length === 1 ? ' playlist' : ' playlists') + ' · ' + fmt(flagged) + ' flagged 18+' +
        (blockedCount ? ' · ' + fmt(blockedCount) + ' http-only (blocked on HTTPS)' : '') +
        (epg ? ' · guide loaded' : ' · no guide');
    }
  }

  function saveSettings() {
    writeJSON(KEYS.settings, settings);
    document.body.classList.toggle('tv', !!settings.tv);
  }

  var KEY_ACTIONS = [
    ['playPause', 'Play / pause'],
    ['mute', 'Mute'],
    ['fullscreen', 'Fullscreen'],
    ['favourite', 'Favourite channel'],
    ['prev', 'Previous channel'],
    ['next', 'Next channel'],
    ['keypad', 'Number pad']
  ];

  var KEY_LABELS = {
    space: 'Space', pageup: 'PgUp', pagedown: 'PgDn', home: 'Home', end: 'End',
    backspace: 'Backspace', delete: 'Delete', arrowup: '↑', arrowdown: '↓',
    arrowleft: '←', arrowright: '→', mediaplaypause: 'Media ▶', medianexttrack: 'Media ⏭'
  };

  function keyLabel(k) {
    if (!k) return '—';
    if (KEY_LABELS[k]) return KEY_LABELS[k];
    return k.length === 1 ? k.toUpperCase() : k;
  }

  function renderKeymap() {
    var host = $('#keymap');
    if (!host) return;
    host.textContent = '';
    KEY_ACTIONS.forEach(function (pair) {
      var action = pair[0], label = pair[1];
      var input = el('input', {
        class: 'key-capture',
        type: 'text',
        readonly: 'readonly',
        value: keyLabel(settings.keys[action]),
        'aria-label': label + ' key'
      });

      input.addEventListener('keydown', function (e) {
        if (e.key === 'Tab') return;
        e.preventDefault();
        e.stopPropagation();

        if (e.key === 'Escape') { input.blur(); return; }
        var k = normKey(e);
        if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'enter', 'tab', 'escape'].indexOf(k) > -1) {
          toast('That key is reserved for navigation.');
          return;
        }

        Object.keys(settings.keys).forEach(function (other) {
          if (other !== action && settings.keys[other] === k) settings.keys[other] = '';
        });
        settings.keys[action] = k;
        input.value = keyLabel(k);
        saveSettings();
        renderKeymap();
        input.blur();
      });

      host.appendChild(el('label', { class: 'key-row' },
        el('span', { class: 'key-action', text: label }),
        input
      ));
    });
  }

  /* ------------------------------------------------------------- fullscreen */

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      var target = multiActive ? multiEl : (stageOpen() ? stage : document.documentElement);
      (target.requestFullscreen || target.webkitRequestFullscreen || function () {}).call(target);
    } else {
      (document.exitFullscreen || document.webkitExitFullscreen || function () {}).call(document);
    }
  }

  /* ----------------------------------------------------------------- events */

  function bind() {
    sidebar.addEventListener('click', function (e) {
      var item = e.target.closest('.nav-item');
      if (!item) return;
      store.view = item.dataset.view;
      store.query = '';
      guideFilter = null;
      search.value = '';
      renderSidebar();
      applyView();
      if (settings.tv) {
        if (store.view === 'guide') { var r = firstGuideRow(); if (r) r.focus(); }
        else focusCard(0);
      }
    });

    grid.addEventListener('click', function (e) {
      var star = e.target.closest('.star');
      var card = e.target.closest('.card');
      if (!card) return;
      if (star) { toggleFav(card.dataset.id); return; }
      var ch = channelById(card.dataset.id);
      if (!ch) return;
      if (!ch.supported) { toast('This channel uses a protocol browsers can’t play (rtmp/rtsp/udp).'); return; }
      if (interceptPick(ch)) return;
      tune(ch);
    });

    grid.addEventListener('focusin', function (e) {
      var card = e.target.closest('.card');
      if (card) {
        setRoving(card);
        schedulePreview(card);
      }
    });
    grid.addEventListener('focusout', function (e) {
      if (!preview.card || preview.card !== e.target.closest('.card')) return;
      var to = e.relatedTarget;
      if (!to || !preview.card.contains(to)) destroyPreview();
    });
    grid.addEventListener('keydown', onGridKeyDown);

    guide.addEventListener('click', function (e) {
      var row = e.target.closest('.guide-row, .tl-row');
      if (!row) return;
      var ch = channelById(row.dataset.id);
      if (!ch) return;
      if (interceptPick(ch)) return;
      tune(ch);
    });
    guide.addEventListener('focusin', function (e) {
      var row = e.target.closest('.guide-row, .tl-row');
      if (row) setRovingGuide(row);
    });
    guide.addEventListener('keydown', onGuideKeyDown);

    resumeRow.addEventListener('click', function (e) {
      var mini = e.target.closest('.mini');
      if (!mini) return;
      var ch = channelById(mini.dataset.id);
      if (!ch) return;
      if (interceptPick(ch)) return;
      tune(ch);
    });
    $('#resume-clear').addEventListener('click', function () {
      store.recents = [];
      writeJSON(KEYS.recents, store.recents);
      renderSidebar();
      applyView();
    });

    search.addEventListener('input', debounce(function () {
      store.query = search.value.trim().toLowerCase();
      applyView();
    }, 120));

    $('#filter-country').addEventListener('change', function (e) {
      store.country = e.target.value;
      $('#filter-clear').hidden = !store.country && !store.language && !settings.hiddenGroups.length;
      if ($('#dlg-filters').open) $('#f-country').value = store.country;
      applyView();
    });
    $('#filter-language').addEventListener('change', function (e) {
      store.language = e.target.value;
      $('#filter-clear').hidden = !store.country && !store.language && !settings.hiddenGroups.length;
      if ($('#dlg-filters').open) $('#f-language').value = store.language;
      applyView();
    });
    $('#filter-clear').addEventListener('click', clearAllFilters);

    document.addEventListener('keydown', onKeyDown);

    // filters dialog
    $('#btn-filters').addEventListener('click', function () {
      renderFilterDialog();
      openDialog('#dlg-filters');
    });
    $$('#f-adult-mode .seg-btn').forEach(function (b) {
      b.addEventListener('click', function () { setAdultMode(b.dataset.mode); });
    });
    $('#f-country').addEventListener('change', function (e) {
      store.country = e.target.value;
      $('#filter-country').value = store.country;
      $('#filter-clear').hidden = !store.country && !store.language && !settings.hiddenGroups.length;
      applyView();
    });
    $('#f-language').addEventListener('change', function (e) {
      store.language = e.target.value;
      $('#filter-language').value = store.language;
      $('#filter-clear').hidden = !store.country && !store.language && !settings.hiddenGroups.length;
      applyView();
    });
    $('#f-cats-all').addEventListener('click', function () {
      settings.hiddenGroups = [];
      saveSettings();
      refreshGeoFilters();
      renderSidebar();
      applyView();
      renderFilterDialog();
    });
    $('#f-cats-none').addEventListener('click', function () {
      settings.hiddenGroups = Object.keys(groupCountsAll());
      saveSettings();
      store.view = 'all';
      refreshGeoFilters();
      renderSidebar();
      applyView();
      renderFilterDialog();
    });
    $('#f-clear').addEventListener('click', clearAllFilters);

    // playlist dialog
    $('#btn-playlist').addEventListener('click', function () {
      $('#pl-status').textContent = '';
      $('#pl-status').className = 'hint';
      $('#direct-status').textContent = '';
      $('#direct-status').className = 'hint';
      $('#epg-status').textContent = epg ? 'Guide loaded · ' + fmt(epgChannelCount()) + ' channels matched' : 'No guide loaded.';
      $('#epg-status').className = 'hint';
      renderSourceList();
      renderCatalog();
      if (!catalog.length) loadCatalog();
      renderProfiles();
      var share = $('#lib-share-info');
      if (share) {
        share.textContent = fmt(store.channels.length) + ' channels · ' + fmt(store.sources.length) +
          ' playlist' + (store.sources.length === 1 ? '' : 's') +
          ' · M3U works in VLC, Kodi, TiviMate and Jellyfin; .json keeps source names for OpenTV.';
      }
      openDialog('#dlg-playlist');
    });
    $('#xt-add').addEventListener('click', addXtream);
    ['xt-host', 'xt-user', 'xt-pass'].forEach(function (id) {
      $('#' + id).addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); addXtream(); }
      });
    });
    $('#pl-load-url').addEventListener('click', function () {
      var url = $('#pl-url').value.trim();
      if (!/^https?:\/\//i.test(url)) {
        var s = $('#pl-status');
        s.className = 'hint err';
        s.textContent = 'Enter a full http(s) URL.';
        return;
      }
      loadFromUrl(url);
    });
    var fileInput = $('#pl-file');
    $('#drop').addEventListener('click', function () { fileInput.click(); });
    $('#drop').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); }
    });
    fileInput.addEventListener('change', function () {
      if (fileInput.files && fileInput.files.length) readFiles(fileInput.files);
      fileInput.value = '';
    });
    $('#profile-save').addEventListener('click', saveCurrentProfile);
    $('#profile-name').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); saveCurrentProfile(); }
    });
    $('#lib-import').addEventListener('click', function () { fileInput.click(); });
    $('#lib-export-m3u').addEventListener('click', exportM3U);
    $('#lib-export-json').addEventListener('click', exportBundle);
    $('#lib-copy').addEventListener('click', copyM3U);
    $('#pl-load-many').addEventListener('click', function () {
      importUrls($('#pl-urls').value);
    });
    $('#rec-import').addEventListener('click', function () {
      recursiveImport($('#rec-url').value);
    });
    $('#rec-cancel').addEventListener('click', function () {
      recursiveCancel = true;
    });
    $('#rec-url').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        recursiveImport(e.target.value);
      }
    });
    $('#direct-play').addEventListener('click', function () {
      playDirectUrl($('#direct-url').value);
    });
    $('#direct-url').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        playDirectUrl(e.target.value);
      }
    });
    ['dragenter', 'dragover'].forEach(function (t) {
      $('#drop').addEventListener(t, function (e) { e.preventDefault(); $('#drop').classList.add('over'); });
    });
    ['dragleave', 'drop'].forEach(function (t) {
      $('#drop').addEventListener(t, function (e) { e.preventDefault(); $('#drop').classList.remove('over'); });
    });
    $('#drop').addEventListener('drop', function (e) {
      var files = e.dataTransfer && e.dataTransfer.files;
      if (files && files.length) readFiles(files);
    });

    // EPG
    $('#epg-load-url').addEventListener('click', function () {
      var url = $('#epg-url').value.trim();
      if (!/^https?:\/\//i.test(url)) {
        var s = $('#epg-status');
        s.className = 'hint err';
        s.textContent = 'Enter a full http(s) URL to an XMLTV file.';
        return;
      }
      loadGuideFromUrl(url);
    });
    var epgFile = $('#epg-file');
    $('#epg-file-btn').addEventListener('click', function () { epgFile.click(); });
    epgFile.addEventListener('change', function () {
      if (epgFile.files && epgFile.files[0]) readGuideFile(epgFile.files[0]);
      epgFile.value = '';
    });
    $('#epg-clear').addEventListener('click', function () {
      removeGuide();
      $('#epg-status').textContent = 'Guide removed.';
      $('#epg-status').className = 'hint';
    });

    // settings
    $('#btn-settings').addEventListener('click', function () {
      syncSettingsUI();
      renderKeymap();
      openDialog('#dlg-settings');
    });
    $$('#adult-mode .seg-btn').forEach(function (b) {
      b.addEventListener('click', function () { setAdultMode(b.dataset.mode); });
    });
    $('#set-unsupported').addEventListener('change', function (e) {
      settings.showUnsupported = e.target.checked;
      saveSettings();
      renderSidebar();
      refreshGeoFilters();
      applyView();
      syncSettingsUI();
    });
    $('#set-numbers').addEventListener('change', function (e) {
      settings.numbers = e.target.checked;
      saveSettings();
      applyView();
    });
    $('#set-autoplay').addEventListener('change', function (e) {
      settings.autoplay = e.target.checked;
      saveSettings();
    });
    $('#set-previews').addEventListener('change', function (e) {
      settings.previews = e.target.checked;
      if (!settings.previews) destroyPreview();
      saveSettings();
    });

    var mainScroll = $('.main');
    if (mainScroll) {
      mainScroll.addEventListener('scroll', function () {
        if (!preview.card) return;
        var r = preview.card.getBoundingClientRect();
        if (r.bottom < 0 || r.top > window.innerHeight) destroyPreview();
      }, { passive: true });
    }
    window.addEventListener('blur', destroyPreview);
    $('#set-tv').addEventListener('change', function (e) {
      settings.tv = e.target.checked;
      saveSettings();
      toast(settings.tv ? 'TV mode on — larger text and focus rings.' : 'TV mode off.');
    });
    $('#set-clear').addEventListener('click', function () {
      store.favourites = [];
      store.recents = [];
      writeJSON(KEYS.favs, store.favourites);
      writeJSON(KEYS.recents, store.recents);
      renderSidebar();
      applyView();
      syncSettingsUI();
      toast('Favourites and history cleared.');
    });

    // player
    $('#btn-close-player').addEventListener('click', closeStage);
    $('#btn-close-player-2').addEventListener('click', closeStage);
    $('#btn-prev').addEventListener('click', function () { step(-1); });
    $('#btn-next').addEventListener('click', function () { step(1); });
    $('#btn-fav').addEventListener('click', function () { if (current) toggleFav(current.id); });
    $('#btn-multi').addEventListener('click', function () { if (current) openMulti(current); });
    $('#multi-back').addEventListener('click', closeMulti);
    $('#multi-add').addEventListener('click', startPick);
    $('#multi-fs').addEventListener('click', toggleFullscreen);
    $('#pick-cancel').addEventListener('click', function () { endPick(-1); });
    $('#btn-fullscreen').addEventListener('click', toggleFullscreen);
    btnRecord.addEventListener('click', toggleRecording);
    btnSpeed.addEventListener('click', cycleRate);
    btnCast.addEventListener('click', function () {
      if (!video.remote) { toast('Casting is not available in this browser.'); return; }
      video.remote.prompt().catch(function () { toast('No cast device was selected.'); });
    });
    $('#btn-retry').addEventListener('click', function () { if (current) { retries = 0; attach(current, true); } });
    $('#btn-reload-player').addEventListener('click', reloadApp);
    video.addEventListener('error', function () { if (current) scheduleRetry(current); });
    stageLogo.addEventListener('error', function () { stageLogo.hidden = true; });
    stage.addEventListener('mousemove', pokeStage);
    stage.addEventListener('touchstart', pokeStage, { passive: true });
    ['keydown', 'click'].forEach(function (t) { stage.addEventListener(t, pokeStage); });
    document.addEventListener('fullscreenchange', function () {
      $('#btn-fullscreen').classList.toggle('on', !!document.fullscreenElement);
    });

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && (stageOpen() || multiActive)) requestWakeLock();
    });
    window.addEventListener('beforeunload', function (e) {
      if (recorder) {
        e.preventDefault();
        e.returnValue = '';
      }
    });

    // number pad
    var keypadBtn = $('#btn-keypad');
    if (keypadBtn) {
      keypadBtn.addEventListener('click', function () {
        if (keypad.hidden) openKeypad(); else closeKeypad();
      });
    }
    $('#btn-reload').addEventListener('click', reloadApp);
    $('#keypad-close').addEventListener('click', closeKeypad);
    keypad.addEventListener('click', function (e) {
      var b = e.target.closest('[data-digit]');
      if (b) keypadInput(b.dataset.digit);
    });

    $('#keys-reset').addEventListener('click', function () {
      settings.keys = Object.assign({}, DEFAULT_KEYS);
      saveSettings();
      renderKeymap();
      toast('Remote keys reset.');
    });

    // dialog dismissal
    document.addEventListener('click', function (e) {
      var closer = e.target.closest('[data-close]');
      if (closer) {
        var d = closer.closest('dialog');
        if (d) d.close();
      }
    });
    $$('dialog.dlg').forEach(function (d) {
      d.addEventListener('click', function (e) { if (e.target === d) d.close(); });
    });

    // global drop
    window.addEventListener('dragover', function (e) { e.preventDefault(); });
    window.addEventListener('drop', function (e) {
      e.preventDefault();
      var files = e.dataTransfer && e.dataTransfer.files;
      if (!files || !files.length) return;
      openDialog('#dlg-playlist');
      var list = Array.prototype.slice.call(files);
      var guideFiles = list.filter(function (f) { return /\.(xml|xmltv)$/i.test(f.name); });
      var playlistFiles = list.filter(function (f) { return !/\.(xml|xmltv)$/i.test(f.name); });
      if (playlistFiles.length) readFiles(playlistFiles);
      if (guideFiles.length) readGuideFile(guideFiles[0]);
    });

    // clock + live labels
    function tick() {
      clock.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    tick();
    setInterval(tick, 15000);
    liveTimer = setInterval(updateNowLabels, 30000);
  }

  /* ------------------------------------------------------------------- boot */

  function restoreLibrary() {
    var lib = readJSON(KEYS.library, null);
    if (!lib || !Array.isArray(lib.channels) || !lib.channels.length) return false;

    store.sources = Array.isArray(lib.sources) ? lib.sources.map(function (s) {
      return { id: s.id, name: s.name || 'Playlist', kind: s.kind || 'file' };
    }) : [];
    store.channels = lib.channels.map(function (c) { return hydrateChannel(c, store.sources); });

    if (!store.sources.length) {
      store.sources = [{ id: 'legacy', name: 'Playlist', kind: 'file' }];
    }
    renumber();
    return true;
  }

  function migrateLegacy() {
    var legacy = readJSON(KEYS.legacyPlaylist, null);
    if (!legacy || !Array.isArray(legacy.channels) || !legacy.channels.length) return false;
    if (legacy.source === 'demo') return false;

    var src = { id: 'legacy', name: 'Playlist', kind: 'file' };
    store.sources = [src];
    store.channels = normalise(legacy.channels, src);
    renumber();
    return true;
  }

  function boot() {
    if (settings.tv) document.body.classList.add('tv');
    if (/[?&]tv=1\b/.test(location.search)) {
      settings.tv = true;
      document.body.classList.add('tv');
    }

    var restored = restoreLibrary() || migrateLegacy();
    if (!restored) loadDemo();
    else refreshDemoSources();
    if (!store.channels.length) loadDemo();

    var storedGuide = readJSON(KEYS.guide, null);
    if (storedGuide && storedGuide.byId) epg = storedGuide;

    renderSidebar();
    applyView();
    refreshGeoFilters();
    updateRateUI();
    initMulti();
    bind();
    var relayNote = $('#relay-note');
    if (relayNote) relayNote.hidden = !relayBase;
    var staticNote = $('#static-note');
    if (staticNote) staticNote.hidden = !!relayBase;
    if (!canRecord()) btnRecord.hidden = true;

    if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
      navigator.serviceWorker.register('sw.js').catch(function () { /* offline shell optional */ });
    }

    loadCatalog();

    // Arrow keys land on the content from the page background.
    document.addEventListener('keydown', function (e) {
      if (stageOpen() || (multiActive && !multiPicking) || document.querySelector('dialog[open]')) return;
      var tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea') return;
      if (['ArrowDown', 'ArrowRight'].indexOf(e.key) > -1 && !e.target.closest('.card, .guide-row')) {
        var first = store.view === 'guide' ? $('.guide-row', guide) : $('.card', grid);
        if (first) { e.preventDefault(); first.focus(); }
      }
    });

    window.addEventListener('online', function () { toast('Back online.'); });
    window.addEventListener('offline', function () { toast('Connection lost — live streams may stop.'); });
  }

  var io = new IntersectionObserver(function (entries) {
    if (entries.some(function (x) { return x.isIntersecting; })) renderMore();
  }, { rootMargin: '800px 0px' });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
