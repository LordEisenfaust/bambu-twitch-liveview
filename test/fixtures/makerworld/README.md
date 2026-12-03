# MakerWorld fixtures

Recorded 2026-12-02 from the real MakerWorld for the public Design 1400373 ("Self Watering Seed Starter with Modular Grow Kit" by Meyui). No login, cookies or credentials were sent. The fake Design Page site (`test/support/fake-design-page-site.ts`) serves them.

- `design-1400373.json`: `GET https://makerworld.com/api/v1/design-service/design/1400373`, recorded with `curl` and a browser User-Agent (HTTP 200). Unmodified.
- `design-page-1400373.html`: the Design Page `https://makerworld.com/en/models/1400373`. A plain `curl` gets Cloudflare's 403 challenge, so it was loaded in a real browser (which MakerWorld redirected to `/de/…`, hence the German title). **Trimmed**: the real page is about 2.4 MB and its `__NEXT_DATA__` also holds the browser's session; the fixture keeps the real `<script id="__NEXT_DATA__" type="application/json">` tag, the real top-level `__NEXT_DATA__` fields, and `props.pageProps.design` reduced to the fields the app reads plus a few neighbours, with their recorded values. Everything else on the page is dropped.
- `cloudflare-challenge.html`: what Cloudflare answers the plain `curl` request for the Design Page (HTTP 403, "Just a moment..."). Unmodified.

Parse paths (both verified against these recordings; the endpoint body and `props.pageProps.design` are the same design object):

| Slideshow field | Path in the design object |
| --- | --- |
| title | `title` |
| designer | `designCreator.name` |
| images | `coverUrl`, then `designExtension.design_pictures[].url` (de-duplicated: the page lists the cover in `design_pictures`, the endpoint doesn't) |
| stat `likes` | `likeCount` |
| stat `downloads` | `downloadCount` |
| stat `makes` | `printCount` |

When MakerWorld changes and a test fails, re-record the affected file the same way.
