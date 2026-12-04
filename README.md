# Bambu Twitch Liveview

Shows what a 3D Printer is printing, live, as a Scene for OBS: camera, Print Job progress and the Design Page. Runs locally on the streaming PC and talks only to the Printer on the local network (see `GLOSSARY.md` and `docs/adr/`).

## Getting started

Needs Node.js 24 or newer.

```sh
npm install   # once
npm start     # starts the app; open the printed Control Page URL
```

On the Control Page, add a Printer (name, IP address, serial number, LAN access code). Copy its Scene URL into OBS as a 1920×1080 Browser Source. Each Printer gets its own Scene URL; edit or remove a Printer on the Control Page and the app follows without a restart (leave the access code empty when editing to keep the current one). The Control Page also works as an OBS Custom Browser Dock.

### Language

Pick the Language in the Control Page's header. It applies to the Control Page and every Scene at once (open Scenes switch live, no OBS reload) and is saved in the config file. A fresh install starts in English; **if you used the app before, it was German: choose Deutsch once after updating, before going live.**

Each Language is one file in `src/pages/languages/`, named by its code (`en.json`, `de.json`):

```json
{ "name": "Français", "format": "fr-FR", "texts": { "control.addPrinter": "Ajouter une imprimante" } }
```

`name` is the Language in itself, `format` how times and numbers are written (a BCP 47 code), and `texts` the translations, keyed like `en.json`, the complete reference. To add a Language, copy `en.json`, translate what you can and open a pull request: the app lists every file in the folder, shows a missing text in English, and shows an incomplete Language in the menu with how much is translated (`Français · 65 %`). `{name}` in a text is filled in by the app; keep it as is.

### Camera (go2rtc)

The camera is relayed inside the app by [go2rtc](https://github.com/AlexxIT/go2rtc) (`docs/adr/0002-camera-relayed-inside-the-app.md`). The app starts and stops go2rtc itself and writes its config (`go2rtc.yaml` next to the Printers' config file; it holds the access codes) from the configured Printers. Install go2rtc once:

1. Download the binary for your system from the official releases: https://github.com/AlexxIT/go2rtc/releases (e.g. `go2rtc_win64.zip`, `go2rtc_linux_amd64`, `go2rtc_mac_arm64.zip`).
2. Put it at `bin/go2rtc` (`bin/go2rtc.exe` on Windows) in this folder and make it executable (`chmod +x bin/go2rtc`), or put `go2rtc` on your `PATH`, or point `GO2RTC` at it.

Without go2rtc the app still runs; the Control Page says the camera relay is unavailable and the Scene shows no camera. On the Printer, enable "LAN Only Liveview" (Settings › Network); the camera is read from `rtsps://<ip>:322/streaming/live/1`.

With no Design Page attached, the Scene's middle panel shows the Plate preview: the slicer's image of what's on the plate being printed, cropped to what's visible so it fills the panel. With a Design Page attached it is the last slide of its Slideshow (see below). The app reads it once per Print Job from the print file (`.3mf`) on the Printer over its local FTPS server (port 990, user `bblp`, LAN access code). The print file is only there when the Print Job was stored on the Printer's SD card (sent from Bambu Studio, it lands in `/cache`). If the app can't read it, the panel shows the Print Job name instead; the reason goes to the app's console.

The Spool Panel in the camera's lower-left corner shows the Spools in the Printer's AMS and marks the Loaded Spool, with its material. It reads them from the Printer's MQTT report, like the progress: colour and material come from what the Spool's RFID tag or Bambu Studio set for the slot, so a Spool without either shows as "?". With several AMS it takes turns between them; the external spool shows only while it is loaded.

Settings (environment variables):

- `PORT`: port of the Control Page and Scenes (default `4242`)
- `HOST`: address to listen on (default `127.0.0.1`); go2rtc's API listens on the same address
- `CONFIG`: path of the config file holding the Printers and the Language (default `data/config.json`)
- `GO2RTC`: path of the go2rtc binary (default `bin/go2rtc`, else `go2rtc` on the `PATH`)
- `GO2RTC_PORT`: port of go2rtc's API, which the Scene uses for WebRTC signalling (default `1984`)
- `GO2RTC_WEBRTC_PORT`: go2rtc's WebRTC media port (default `8555`)

### Design Page

Paste the Design Page URL for a Printer's current (or next) Print Job on the Control Page. Any link gets a QR code and short URL in the Scene, as a slide of its Slideshow, which fills the middle of the right column down to the bottom. Each site's knowledge (which links are its Design Pages, its name, how its links read on stream, and how to fetch a Design from it, if the app can) lives in its own Design Page source, so another site is one more source. A Design Page from a site the app fetches from is fetched once when pasted, and its Slideshow shows the Design's first 5 images (cover first, 6 s each), its title + designer + the site's name (6 s), the QR code with its short URL, as large as the panel allows (10 s), then the Plate preview (6 s). The app keeps only those 5 images, so the QR code comes round about once a minute. If the fetch fails, the Design Page stays link only and the Control Page shows why with a Retry button; nothing about it is shown on stream.

A Link-only Design Page (one not fetched, or whose fetch failed) has only the last two slides: the QR code for 10 s, then the Plate preview for 6 s. Without a Plate preview the QR code stays on its own; a Plate preview read later joins at the end. While a fetch is still running the Design Page is link only, so the Scene switches to the fetched Slideshow once it succeeds.

MakerWorld Design Pages (`makerworld.com/…/models/<id>`) stay link only: the Scene's Slideshow takes turns between the QR code with `makerworld.com/models/<id>` and the Plate preview. MakerWorld has no public API and its Cloudflare blocks the app's requests, so the app doesn't fetch from it (see #3).

Thingiverse Design Pages (`thingiverse.com/thing:<id>`) stay link only too, read on stream as `thingiverse.com/thing:<id>`. Thingiverse's Cloudflare challenges the app's requests to its website and to its API alike, even with an App Token, so the app doesn't fetch from it (see #5).

Printables Design Pages (`printables.com/model/<id>`) are fetched from Printables' public GraphQL API (`api.printables.com/graphql/`, no login), never from the website itself, which sits behind Cloudflare. The Slideshow shows the Design's images (cover first, from `media.printables.com`), its title and designer; on stream the link reads `printables.com/model/<id>`. If Printables has no public Design with that number, or can't be reached, the Control Page says so with a Retry.

## Tests

```sh
npm test            # scenario tests against a fake Printer and a fake Design Page site, and page tests in headless Chromium
npm run typecheck
```

Tests start the real app in-process against a fake Printer (an in-process TLS MQTT broker speaking the Bambu LAN protocol, `test/support/fake-printer.ts`), a stand-in Design Page site the app fetches from (`test/support/stand-in-design-site.ts`), a stand-in for the Printables API (`test/support/stand-in-printables.ts`) and a fake clock. They drive only the Control Page API and the fake Printer, and assert on the Scene state stream (`test/support/test-app.ts`). Each test gets its own ports and a temp config dir, so tests run in parallel. The Language tests also open the real pages in headless Chromium through Playwright (`test/language-pages.test.ts`); install its browser once with `npx playwright install chromium`.
