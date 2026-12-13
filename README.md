# OpenTV

[![License: MIT](https://img.shields.io/badge/License-MIT-35e0a1.svg)](LICENSE)

**Live:** https://hidzirtawin.github.io/opentv/ · TV mode: https://hidzirtawin.github.io/opentv/?tv=1

A self-hosted, TV-first IPTV player: big cards, remote-friendly navigation, merged playlists, an XMLTV guide with a timeline, recording, and playback of any **M3U / M3U8 playlist you are allowed to use**.

It is a player, not a content service. No channels are bundled except a handful of public test clips and free broadcaster feeds used as a demo.

---

## Features

- **Merged playlists** — M3U/M3U8 by URL, file, multiple files, bulk URLs, or a recursive directory import, plus **Xtream Codes** logins (server + username + password) for live channels. Duplicates are skipped, sources can be removed, `tvg-chno` is respected.
- **Suggested sources** — a server-side `playlists.json` catalog shown as one-click additions in the Playlist window.
- **Player** — HLS via hls.js or native HLS, automatic retry, clear CORS/offline errors, previous/next channel.
- **XMLTV guide** — Now/Next list or a scrollable timeline with a live "now" line; category chips, programme descriptions, 30-second refresh.
- **Favourites & history** — star channels, continue-watching strip, recently watched view.
- **Filters & categories panel** — funnel button in the top bar: country, language, adult mode, and per-category show/hide. Hidden categories stay hidden across reloads and are removed from the sidebar.
- **Adult filter** — Hide / Show / Only, with 18+ badges, a dedicated sidebar view and a count in Settings.
- **Channel previews** — hover or focus a card for a silent live peek before tuning.
- **Profiles** — save the whole library under a name and switch between local snapshots.
- **Multi-view** — up to four live channels in one grid; arrows choose which tile has sound, Enter opens it full screen.
- **Channel previews** — hover or focus a card and the channel plays silently in the thumbnail with a LIVE badge; it stops when you leave the card. Uses one extra stream connection at a time and can be turned off in Settings.
- **Recording** — capture the playing channel to a `.webm` file (see limits below).
- **TV ergonomics** — rebindable keys, on-screen number pad, media-key support, screen wake lock, fullscreen, `?tv=1` mode. Playback speed (0.5×–2×) and a cast/AirPlay button where the browser supports Remote Playback.
- **Reload app** — a refresh button in the top bar (and on the player's error panel) reloads the shell and asks the service worker for a new version. Playlists and settings survive.
- **Installable PWA** — offline app shell and fullscreen launch; single-file build for USB sticks.

---

## Run it

```sh
cd TV
node serve.js            # http://localhost:8300
```

`node serve.js` listens on all interfaces and prints the address to open on your TV. Python works too: `python3 -m http.server 8300`.

### Deploy

- **GitHub Pages (this deployment):** push to `main`; Pages serves the repo root. The live URL is above.
- **Docker:**
  ```sh
  docker build -t opentv .
  docker run -p 8300:8300 opentv
  # with your own media folder:
  docker run -p 8300:8300 -v "$PWD/media:/app/media" opentv
  ```
- **Single file:** `node build.mjs` → `dist/opentv.html` (CSS, app and hls.js inlined; works from `file://` or any static host).
- **Netlify / Vercel:** publish the repository root as a static site; no build command needed. Streams still need HTTPS + CORS there.
- **Cloudflare Pages (recommended HTTPS deployment):** connect this repository as a Pages project (framework preset: None, build command: empty, build output directory: `.`). The included [`functions/_middleware.js`](functions/_middleware.js) then adds the same-origin `/__relay` on your own `*.pages.dev` / custom domain, so `http://` and CORS-blocked HTTPS streams play on an HTTPS page. GitHub Pages cannot run Functions, so the GitHub Pages deployment remains static-only.
- **TV browser:** open the URL, press `F` or the fullscreen button, or install the PWA for a fullscreen launch. `?tv=1` enlarges the UI.

---

## Playlists

Open **Playlist** and add sources however you like:

- **Direct media URL** — paste an `.m3u8` or media-file link in *Play a direct media URL* to play it immediately. It's saved under the **Direct URL** source so it behaves like any other channel. Any URL scheme is accepted; if the browser cannot play it (e.g. `srt://`), the entry is still saved.
- **One URL** — paste it and press *Add playlist*. If it cannot be read (CORS, offline, login), the URL is kept under **Saved links** with a retry button.
- **Files** — choose or drop one or many `.m3u` / `.m3u8` files at once.
- **Bulk URLs** — expand *Bulk import*, paste up to 20 playlist URLs (one per line), and import them in one go. Failures are listed per source and kept under **Saved links**.
- **Nested directory** — expand *Import nested playlists*, paste a directory URL from a server you control, and the app follows same-host folder links (up to 3 levels deep, 100 folders, 50 playlists) and imports every `.m3u` / `.m3u8` / OpenTV `.json` it finds. Use **Stop** to cancel a scan. The server must allow browser requests (CORS).
- **Suggested sources** — entries from [`playlists.json`](playlists.json) appear at the top with an *Add* button.

```json
{
  "sources": [
    { "name": "My provider", "url": "https://example.com/list.m3u", "note": "Living room subscription" },
    { "name": "Test patterns", "url": "test-streams.m3u", "note": "Local file next to index.html" }
  ]
}
```

Playlists are merged and duplicates (same name + URL) are skipped. Each loaded source lists its channel count with a ✕ to remove it.

### Xtream Codes

In **Playlist → Xtream login**, enter the server URL, username and password. The app calls `player_api.php` for live categories and streams and builds `…/live/<user>/<pass>/<id>.m3u8` entries. Credentials stay in this browser and appear inside those stream URLs — treat exports as passwords. Providers that block browser requests (CORS) will fail; use their M3U link instead.

### M3U format

```m3u
#EXTM3U
#EXTINF:-1 tvg-id="news.en" tvg-chno="12" tvg-logo="https://…/logo.png" group-title="News",Example News HD
https://example.com/live/news.m3u8
```

- `group-title` becomes the sidebar category and guide filter chip.
- `tvg-chno` sets the channel number (otherwise channels are numbered in order).
- `tvg-id` / `tvg-name` are used for search and guide matching.
- `rtmp://`, `rtsp://`, `udp://`, `mms://` entries are detected, counted and hidden by default — browsers cannot play them.

The built-in demo is 24 free, publicly published broadcaster streams across News, Sports, Music, Kids, Documentary and General — including DW in four languages, ABC/CBS news, TRT's international channels, ARD/WDR/ZDF feeds, KiKA, Red Bull TV and Sport1. [`sample-playlist.m3u`](sample-playlist.m3u) is the same set plus Creative-Commons test clips, and [`test-streams.m3u`](test-streams.m3u) is clips only. Stream URLs change; if one dies, take the current URL from the broadcaster's own site.

---

## Local media (no proxy, no CORS)

If the streams are files you own, keep them next to the app and let the included server index them — same origin, no proxy and no CORS headers involved:

```
media/Sport/f1/index.m3u8      -> channel "f1", group "Sport" (HLS folder)
media/Sport/highlights.mp4     -> channel "highlights", group "Sport"
media/radio.mp3                -> group "Local media"
```

Run `node serve.js`. It scans the folder and adds **Local media (this server)** to the Playlist window, backed by a generated `/media/index.m3u`. Names come from file/folder names, groups from the top-level folder. A folder containing an `.m3u8` is treated as one HLS channel and not scanned deeper.

- Supported: mp4, m4v, webm, ogv, mov, mkv, mp3, m4a, aac, ogg, flac, wav, `.m3u8`.
- The server sends byte ranges (HTTP 206) so MP4 and HLS seeking work, and correct MIME types for `.m3u8`, `.ts` and `.m4s`.
- `media/` is gitignored except its README, so your files are never committed.
- Docker: mount a folder at `/app/media` (declared as a volume).

This is deliberately **not** a public URL proxy — it only serves files inside `media/` and the explicit `/__relay` endpoint described below, on the machine you run it on.

## Relay (http:// and CORS-blocked streams on HTTPS)

Three ways to get the same-origin relay at `/__relay?url=…`; the app tries HTTPS streams directly first and retries through the relay when the browser blocks them, and the player, hover previews, multi-view and playlist imports all share that fallback:

- **`node serve.js`** — local/LAN server, relay included.
- **Docker** — same relay, containerised.
- **Cloudflare Pages** — deploy this repository to Cloudflare Pages (see *Deploy* above); [`functions/_middleware.js`](functions/_middleware.js) provides the identical relay on your own domain, including HLS manifest rewriting and `raw=1` playlist imports. It refuses cross-origin requests and private/loopback targets — it is a relay for this app on your domain, not a public proxy for other sites.

When a relay is present:

- `http://` streams are fetched by the relay, so an HTTPS page has no mixed-content block;
- HTTPS sources that omit `Access-Control-Allow-Origin` still play, because the browser only talks to your own origin — failed direct attempts are retried through the relay (previews and multi-view tiles included, and the main player stays on the relay across reconnects instead of retrying the blocked direct URL);
- playlist URLs are fetched through the relay too (in raw mode), so a CORS-blocked M3U/M3U8 can still be imported;
- HLS manifests are rewritten so variants, segments, init maps and keys all come back through the relay;
- byte ranges are passed through, so MP4 seeking works.

The app detects the relay from a marker the server/middleware adds to `index.html` and shows a note in the Playlist window (*Relay active…*). Pure static hosting has no server code, so no browser-side trick can read a CORS-blocked HTTPS manifest — the GitHub Pages demo therefore only plays streams that are already HTTPS + CORS-enabled. The relay does not bypass logins, DRM or geo-blocks.

## Import & export

Open **Playlist** and use the *Import & export* row:

- **Import file…** — pick one or more `.m3u` / `.m3u8` files, or an OpenTV `.json` export. Dragging files anywhere on the page does the same.
- **Export .m3u** — one merged playlist for any other player (VLC, Kodi, TiviMate, Jellyfin, another TV).
- **Export .json** — a full OpenTV bundle: keeps each source as its own playlist and all channel metadata (`tvg-id`, `tvg-logo`, `tvg-chno`), for moving to another device or backing up.
- **Copy M3U** — the merged playlist on the clipboard, for pasting into another app.

Everything is generated locally; nothing is uploaded. Playlist URLs often embed your provider login, so treat exported files as credentials.

---

## Profiles

**Playlist → Profiles** saves the current library as a named snapshot in IndexedDB and lets you switch between them (e.g. *Everything* vs *Working only*). Switching auto-saves the library you're leaving, so edits aren't lost. **Open** loads a profile into the app and localStorage; **✕** deletes one (the current profile can't be deleted). Profiles never leave the device.

---

## TV guide (XMLTV)

**Playlist → TV guide**, then load an uncompressed `.xml` by URL or file. Matching is by `tvg-id`, then channel name.

```xml
<tv>
  <channel id="news.en"><display-name>Example News</display-name></channel>
  <programme start="20261209120000 +0000" stop="20261209130000 +0000" channel="news.en">
    <title>Midday Bulletin</title>
    <desc>Headlines and analysis.</desc>
  </programme>
</tv>
```

Two layouts: **List** (Now/Next with progress) and **Timeline** (6-hour window, live programme highlighted, now marker, horizontal scroll). Chips filter by category; search filters too. Guide data is cached in the browser and removed with **Remove guide**.

---

## Recording

The record button appears in the player bar when a channel is tuned.

- Same-origin streams are captured directly from the video element.
- **Cross-origin streams cannot be captured** by browsers (media is "tainted"), so OpenTV asks the browser for **screen/tab capture** instead: pick this tab in the picker. Audio is included when the browser allows it.
- Recordings download as `.webm` (or `.mp4` where the browser only offers that). Stopping or changing channel finishes the file.
- Recording is for personal use of content you are entitled to watch; it does not bypass DRM or paywalls.

---

## Controls

| Action | Default |
| --- | --- |
| Move between channels | Arrow keys |
| Play focused channel | Enter |
| Back / close player | Esc |
| Channel number | `0–9` then Enter, or `N` for the number pad |
| Search | `/` or `Ctrl/⌘ + K` |
| Play / pause | Space |
| Volume | ↑ / ↓ in the player |
| Previous / next channel | `PgUp` / `PgDn` |
| Mute | `M` |
| Fullscreen | `F` |
| Favourite | `S` |
| Hide player chrome | `I` |
| Multi-view | `G` in the player, or the grid button |
| Playback speed | the `1×` button in the player bar (0.5×–2×) |
| Filters & categories | funnel button in the top bar |

### Multi-view

Press `G` (or the grid button in the player bar) to put the current channel into a 2×2 grid, then **Add channel** to fill the remaining tiles. Arrow keys move between tiles and the focused tile is the one you hear; `Enter` opens the focused tile as a normal single view, `X` closes it, `A` adds another, `F` is fullscreen, `Esc` goes back to the channel list. Every tile has its own connection, so four tiles need four streams from your provider.

Media remote buttons (play/pause, next, previous) work where the browser exposes them. Every action above except the arrow/Enter/Esc navigation can be **rebound in Settings → Remote keys**: click a field, press the key, done. Arrow keys, Enter and Esc stay reserved for navigation.

---

## Settings

- **Adult / NSFW channels** — **Hide** (default), **Show** with 18+ badges, or **Only**. Classifies adult keywords in names/groups from *your* playlists and shows a flagged count.
- **Show unsupported streams** — reveal `rtmp://`/`rtsp://`/`udp://` entries.
- **Channel numbers**, **autoplay**, **live previews**, **TV mode**, **playback rate**.
- **Remote keys** — rebind or reset.
- **Remove guide**, **clear favourites & history**.

Category visibility is managed in the **Filters & categories** dialog (top bar). Favourites, history, settings, playlists and guide are stored per browser, on the device. Nothing is sent to this server.

---

## Health-check & HTTPS upgrade

A local tool for large libraries:

```sh
node health-check.mjs opentv-export.json --https-upgrade
# or a sample first
node health-check.mjs opentv-export.json --group "Sports" --limit 100 --concurrency 12
```

- Probes every channel (bounded concurrency, timeout) and reports `ok`, `no-cors`, `http-error`, `not-stream`, `timeout`, `network-error`, `unsupported`.
- `--https-upgrade` tries `https://` for each `http://` channel and rewrites it when the host actually answers.
- Writes **`opentv-clean.json`** (same format, only playable channels, upgraded URLs) and **`health-report.csv`** (host + verdict; no stream URLs, since they can contain logins).
- Manifest CORS is checked; segment CORS can still block playback. Import the clean file via **Import file…**.

---

## Limits (worth reading)

- **CORS.** A stream can only be played if its server allows browser access. Many IPTV providers block it; the app reports that instead of hanging. This is not bypassed by downloading the playlist.
- **DRM.** Widevine/FairPlay services cannot be played from a playlist URL.
- **Codecs.** H.264/AAC works everywhere; some HEVC/AC-3 channels won't play depending on the device.
- **Recording** is limited by the browser's capture rules described above; it is not a DVR and cannot record DRM or tainted media directly.
- **Guide** is XMLTV now/next only: no reminders, catch-up or gzip.
- **Mixed content / CORS.** On the GitHub Pages demo the browser requires every playlist and segment to be HTTPS with CORS. Running the included server (`node serve.js` or Docker) or deploying to Cloudflare Pages enables the **same-origin relay**, which fetches those streams for you, so `http://` and CORS-blocked HTTPS sources play there. `health-check.mjs --https-upgrade` can also rewrite hosts that support TLS.
- **Xtream needs CORS.** The login API and streams must allow browser requests; many providers don't. The form reports that instead of pretending.
- **Casting is best-effort.** The cast button uses the browser's Remote Playback API; availability and reliability depend on the browser, TV and stream format. A native wrapper is the dependable path.
- **Relay is same-origin only.** The relay exists only in the included server and the Cloudflare Pages Function; it is not a hosted bypass and does not defeat DRM, logins or geo-restrictions. Static hosting has no relay — use streams that already send HTTPS + CORS, self-host with `node serve.js`/Docker, or deploy to Cloudflare Pages.
- **Not a content source.** Nothing here circumvents paywalls, logins or geographic restrictions.

---

## Licence

OpenTV is released under the [MIT licence](LICENSE) — use, modify, fork and redistribute it, including commercially, keeping the copyright notice.

Bundled/optional third-party code: [hls.js](https://github.com/video-dev/hls.js) is Apache-2.0; the demo playlist only points at streams published by their broadcasters.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | App shell, dialogs, player |
| `styles.css` | Dark TV-first UI |
| `app.js` | Library, guide, player, recording, remote handling |
| `m3u.js` | M3U/M3U8 parser |
| `library.js` | M3U/JSON export and bundle import |
| `media-index.js` | Scans `media/` into a generated playlist |
| `profiles.js` | Named library snapshots in IndexedDB |
| `health-check.mjs` | Probe/clean a library, optional HTTPS upgrade |
| `serve.js` | Static server with range requests, media index, catalog injection and local stream relay |
| `functions/_middleware.js` | Cloudflare Pages same-origin relay + relay marker (HTTPS deployments) |
| `sw.js` | Offline app-shell service worker |
| `manifest.webmanifest`, `icon*.svg` | PWA install metadata |
| `build.mjs` | Single-file build (`dist/opentv.html`) |
| `Dockerfile` | Container image |
| `sample-playlist.m3u` | Legal example playlist |
| `test-streams.m3u` | Creative-Commons test clips |
| `playlists.json` | Suggested-sources catalog |
| `media/` | Your local video/music channels (gitignored) |
| `LICENSE` | MIT licence |

Player engine: [hls.js](https://github.com/video-dev/hls.js) (Apache-2.0), loaded from a CDN or inlined by the build. Everything else is plain HTML/CSS/JS — no framework, no build step required, no tracking.
