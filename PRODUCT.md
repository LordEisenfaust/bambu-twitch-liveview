# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

Two browser surfaces served by a local Node app: the **Scene** (a fixed 1920×1080 page rendered inside an OBS Browser Source and broadcast to Twitch) and the **Control Page** (a streamer-only page in a normal browser or a narrow OBS Custom Browser Dock).

## Users

- **The streamer** (primary, today: the repo owner). Streams a Bambu Lab X1C on Twitch, with a second Printer arriving in March 2027. Sets up Printers and pastes Design Page URLs on the Control Page, usually from an OBS dock while live, and wants to touch nothing else once the stream runs.
- **Viewers** of the stream. They watch the Scene through Twitch: they cannot click anything, often watch on a phone or a small player, and drop in mid-print. Their job is to understand at a glance what is being printed, how far along it is, when it ends, and how to get the Design themselves.
- **Other Bambu streamers** (later). The app is built for the owner's channel first but is meant to be published so other Bambu Lab streamers can run it; setup, wording and docs should not depend on the owner's private context.

## Product Purpose

One thing added to OBS that shows everything about the current Print Job: the live camera, Print Job progress, and the Design Page (Slideshow of the Design's images, title and designer, a QR code and short URL so viewers can open it on their phone, and the Plate preview). Without it, viewers see at most a raw camera feed and the streamer juggles camera sources, manual text and links typed into chat.

Success: the streamer adds one Browser Source per Printer and never has to fix the Scene during a stream; viewers always know what is printing and how to get it; the Scene is never blank.

## Positioning

Local only and all in one. The app talks only to the Printer on the local network (LAN MQTT, local RTSPS camera, local FTPS for the plate preview), never to Bambu Cloud, so it stores no Bambu password or token and keeps working while Bambu blocks third-party cloud traffic (ADR 0001). The camera is relayed inside the app through a bundled go2rtc, so one Browser Source carries the whole Scene instead of several OBS sources kept in sync by hand (ADR 0002).

## Operating Context

- Runs on the streaming PC next to OBS, started with one command (`npm start`), listening on `127.0.0.1` by default.
- The Scene is consumed by OBS at exactly 1920×1080 and re-encoded for Twitch; it reconnects on its own after app restarts or network blips.
- The Control Page lives in a narrow OBS dock during a stream and in a normal browser during setup. It is never shown on stream; access codes and failure reasons appear only there.
- The streamer pastes the Design Page URL by hand (the app cannot detect it without the cloud). Printables pages are fetched once on paste, from Printables' public API; a fetch can fail, and the Control Page then shows why with a Retry. MakerWorld sits behind Cloudflare and stays link only.
- Read-only towards the Printer: the app never sends control commands.

## Capabilities and Constraints

- Per Printer: its own Scene URL; live progress (percent, bar, layer x/y, remaining time, finish clock time, nozzle and bed temperature).
- State cards over the camera, camera still visible behind: Paused, Print failed, Done! (with the Design that was printed), Printer idle (with the last finished Design, surviving a restart), Printer offline.
- Spool Panel over the camera's lower-left corner: the Spools in the AMS as colour circles, the Loaded Spool ringed and named by material ("PLA Matte"); several AMS take turns, the external spool shows only when loaded. Hidden behind the Paused, Print failed and Done! cards and while offline (issue #34).
- Design Page: any link gets a Slideshow ending in its QR code with short URL and the Plate preview; a fetched Design Page adds its first 5 images and its title + designer in front. No stats (likes, downloads, makes) are shown. A Link-only Design Page (MakerWorld, Thingiverse, an unknown site, a failed fetch) has only the QR code and the Plate preview. No Design Page shows the Plate preview, else the Print Job name. Printables Design Pages are fetched (issue #4); Thingiverse Design Pages stay link only, like MakerWorld, because Cloudflare challenges its website and its API alike, even with an App Token (issue #5); a link from any other site is a Link-only Design Page too, with no fetch of its page (issue #6).
- Planned: a side-by-side Scene for two Printers (#2), a `!model` chat command (#1).
- Fixed Scene layout "A, Sidebar": camera ~70% on the left; right column with Print Job progress on top, Slideshow (with the QR code and short URL as a slide) filling the rest. The current colours and fonts are placeholders (issue #7).
- Terminology is fixed in `GLOSSARY.md` (Scene, Slideshow, Spool Panel, Control Page, Printer, Print Job, AMS, Spool, Loaded Spool, Design, Design Page); use those words in code, docs and UI copy.
- The Control Page uses the Scene's visual family at UI scale (decided 2026-12-02). Both pages show their text in the **Language** chosen on the Control Page (issue #20): English by default, German for the owner's channel. Every text lives in one JSON file per Language in `src/pages/languages/`; the server sends message codes the pages translate (ADR 0003). Only technical details inside messages (network errors, HTTP codes) and console logs stay English.

## Brand Commitments

- No existing channel branding to match: the Scene gets its own look.
- The Scene follows the category standard on purpose (chosen 2026-12-02 over novel visual worlds): a calm, dark stream overlay at the craft level of Apple Live Activities. The style is fixed, not themeable. It must not read as a gamer RGB overlay, an admin dashboard, or Bambu Studio / Bambu Handy, and nothing in it competes with the camera.
- On-stream text follows the chosen **Language**: the owner's viewers are German-speaking, so the owner's Scene runs in German; other streamers pick theirs. Domain terms in code and docs stay English per `GLOSSARY.md`.

## Evidence on Hand

- Real MakerWorld responses recorded for tests: `test/fixtures/makerworld/` (Design 1400373, its page, a Cloudflare challenge).
- Layout prototype on the `prototype/scene-layout` branch (`prototypes/scene-layout/index.html?variant=A`).
- No logo, channel assets, screenshots of the stream, viewer feedback or usage numbers exist yet; do not invent them.

## Product Principles

1. **Never blank, never broken on stream.** Every state has something meaningful to show, and every failure is reported on the Control Page, never to viewers.
2. **Readable through a stream encoder.** Viewers see the Scene compressed, scaled down and often on a phone; what matters (progress, finish time, what is printing, how to get it) must survive that.
3. **Set up once, then hands off.** One command, one Browser Source per Printer, config on the Control Page, recovery on its own.
4. **Local and read-only.** Nothing leaves the network, no cloud login, no commands to the Printer.
5. **Built for one channel, ready for strangers.** Nothing should depend on the owner's private setup, so other Bambu streamers can run it later.
