Local media
===========

Put your own channels in this folder, then run:

    node serve.js

The server scans this folder and adds "Local media (this server)" to the
Playlist window automatically, backed by a generated /media/index.m3u.
Nothing here is uploaded; files are served same-origin with byte ranges, so
there is no CORS setup to do.

Layout
------

    media/Sport/f1/index.m3u8       one HLS channel "f1", group "Sport"
    media/Sport/highlights.mp4      one file channel "highlights", group "Sport"
    media/radio.mp3                 group "Local media"

- A folder containing an .m3u8 is treated as a single HLS channel and is not
  scanned deeper; keep its segments next to the playlist.
- Channel name = file or folder name; dots and underscores become spaces.
- Group = the top-level folder, or "Local media" for files at the root.
- Supported files: mp4, m4v, webm, ogv, mov, mkv, mp3, m4a, aac, ogg, flac,
  wav, and .m3u8 playlists.
- Browser codec support still applies: H.264/AAC MP4 and VP8/VP9 WebM are the
  safest choices; MKV and some HEVC files may not play.

This folder is ignored by git (except this README), so your files stay local.
