# OpenTV

A self-hosted IPTV player built for a television: big cards, remote-friendly navigation, merged playlists, an XMLTV guide, and playback of any **M3U / M3U8 playlist you are allowed to use**.

It is a player, not a content service. No channels are bundled except a handful of public test clips and free broadcaster feeds used as a demo.

---

## Run it

```sh
cd TV
node serve.js            # http://localhost:8300
```

or, if you prefer Python:

```sh
python3 -m http.server 8300
```

`node serve.js` listens on all network interfaces and prints the address to open on your TV.

> Opening `index.html` directly as a `file://` page mostly works, but a local server gives you the same origin for playlists, drag-and-drop and localStorage. Prefer the server.

### On a TV

- **Android TV / Fire TV / smart TV browser:** open `http://<computer-ip>:8300/?tv=1` in the TV browser, then fullscreen (`F` or the fullscreen button).
- **Cast / AirPlay:** cast the browser tab from Chrome or Safari.
- **Raspberry Pi / mini PC:** open the URL in kiosk mode, e.g. `chromium --kiosk http://localhost:8300/?tv=1`.
- `?tv=1` enables TV mode (larger text, bigger cards, stronger focus ring). You can also toggle it in Settings.

---

## Playlists

Click **Playlist** and either paste a URL or choose/drop an `.m3u` / `.m3u8` file. Playlists are **merged**: add your provider, a free channel list, and your own media server list side by side. Duplicates (same name + URL) are skipped automatically.

Each loaded playlist appears at the top of that window with its channel count and a ✕ to remove it. **Reset to demo playlist** clears everything and restores the built-in demo.

The library is parsed in the browser and remembered in `localStorage`, so it survives a reload. Very large libraries (many tens of thousands of channels) can exceed browser storage — the app warns you and keeps them for the session only.

### Playlist format

```m3u
#EXTM3U
#EXTINF:-1 tvg-id="news.en" tvg-logo="https://…/logo.png" group-title="News",Example News HD
https://example.com/live/news.m3u8
```

- `group-title` becomes the category in the sidebar.
- `tvg-logo` is optional; without it the app shows the channel's initials.
- `tvg-id` / `tvg-name` are parsed, used for search and for guide matching.
- `rtmp://`, `rtsp://`, `udp://`, `mms://` entries are detected and hidden by default, because browsers cannot play them.

A working starting point is in [`sample-playlist.m3u`](sample-playlist.m3u) — free, publicly published broadcaster streams plus Creative-Commons test clips. Stream URLs change; if one dies, grab the current URL from the broadcaster's own site.

---

## TV guide (XMLTV)

Open **Playlist → TV guide**, then load an XMLTV file or URL. When a guide is loaded, a **TV guide** entry appears in the sidebar, with a Now/Next list and a progress bar per channel. Card and player views also show what is on now.

Matching is by `tvg-id` first, then by the channel's `display-name`/name:

```xml
<tv>
  <channel id="news.en"><display-name>Example News</display-name></channel>
  <programme start="20261209120000 +0000" stop="20261209130000 +0000" channel="news.en">
    <title>Midday Bulletin</title>
  </programme>
</tv>
```

The guide is cached in the browser (removed with **Remove guide**). It refreshes its now/next labels every 30 seconds. `xmltv.xml.gz` is not decompressed by the browser — use an uncompressed `.xml`, or a URL that serves it uncompressed.

---

## Continue watching

The last 30 tuned channels are kept as a **Continue watching** strip above the grid on the All channels view. Click a tile to jump back; **Clear** empties it. History is also available as a sidebar view.

---

## Controls

| Action | Remote / keyboard |
| --- | --- |
| Move between channels | Arrow keys |
| Play focused channel | Enter |
| Back / close player | Esc |
| Jump to channel number | type `123`, then Enter (or wait) |
| Search | `/` or `Ctrl/⌘ + K` |
| Play / pause | Space or `K` |
| Volume | ↑ / ↓ in the player |
| Previous / next channel | `Page Up` / `Page Down` |
| Mute | `M` |
| Fullscreen | `F` |
| Favourite | `S` on a focused card |
| Hide player chrome | `I` |

In the TV guide, ↑/↓ moves between channels and Enter tunes. Mouse and touch work everywhere too.

---

## Settings

- **Hide adult / 18+ categories** — on by default. Matches adult keywords in group and channel names. It only ever hides entries that came from *your* playlists; the app ships no such content.
- **Show unsupported streams** — reveal `rtmp://`, `rtsp://`, `udp://` entries you can't actually play.
- **Channel numbers** — show numbers on cards and enable number-jump.
- **Autoplay on tune** — start playback immediately.
- **TV mode** — larger UI for couch distance.
- **Clear favourites & history**, **Reset to demo playlist**.

Favourites, history, settings, playlists and the guide are stored per browser, on the device.

---

## Known limits (worth reading)

- **CORS.** The browser can only fetch a stream if the server allows it. Many IPTV providers block browser playback; those channels show a clear error instead of hanging. Downloading a provider playlist as a file does not bypass this — the *stream* still has to allow it.
- **DRM.** Widevine/FairPlay-protected services (Netflix, most pay-TV apps) cannot be played from a playlist URL. This player handles open HLS/MP4.
- **No transcoding.** The browser must support the codec. H.264/AAC works everywhere; some HEVC/AC-3 channels will not, depending on the device.
- **Guide scope.** XMLTV now/next only: no reminders, no recording, no catch-up, and no gzip.
- **Not a content source.** Nothing here circumvents paywalls, logins or geographic restrictions.

---

## Files

| File | Purpose |
| --- | --- |
| `index.html` | App shell, dialogs, player |
| `styles.css` | Dark TV-first UI, responsive down to phones |
| `app.js` | Library, filtering, EPG, player, keyboard/remote handling |
| `m3u.js` | Standalone M3U/M3U8 parser |
| `sample-playlist.m3u` | Legal example playlist |
| `serve.js` | Zero-dependency static server |

Player engine: [hls.js](https://github.com/video-dev/hls.js) from a CDN for HLS on browsers without native support; Safari/WebKit uses its native player. Everything else is plain HTML/CSS/JS — no build step, no framework, no tracking.
