# Bambu Twitch Liveview

Shows what a 3D Printer is printing, live, as a Scene for OBS: camera, Print Job progress and the Design Page. Runs locally on the streaming PC and talks only to the Printer on the local network (see `GLOSSARY.md` and `docs/adr/`).

## Getting started

Needs Node.js 24 or newer.

```sh
npm install   # once
npm start     # starts the app; open the printed Control Page URL
```

On the Control Page, add a Printer (name, IP address, serial number, LAN access code). Copy its Scene URL into OBS as a 1920×1080 Browser Source.

Settings (environment variables):

- `PORT`: port of the Control Page and Scenes (default `4242`)
- `HOST`: address to listen on (default `127.0.0.1`)
- `CONFIG`: path of the config file holding the Printers (default `data/config.json`)

## Tests

```sh
npm test            # scenario tests against a fake Printer
npm run typecheck
```

Tests start the real app in-process against a fake Printer (an in-process TLS MQTT broker speaking the Bambu LAN protocol, `test/support/fake-printer.ts`) and a fake clock. They drive only the Control Page API and the fake Printer, and assert on the Scene state stream (`test/support/test-app.ts`). Each test gets its own ports and a temp config dir, so tests run in parallel.
