// The MakerWorld Design Page source. The app doesn't fetch from MakerWorld: it
// has no public API, and its Cloudflare blocks the app's requests (see #3), so
// MakerWorld Design Pages stay link only. The source still knows its links:
// which are Design Pages, the site's name, and how they read on stream.
import type { DesignPageSource } from "./design-page-sources.ts";

/** A Design Page URL: `/models/<id>`, optionally behind a locale and followed by a slug. */
const DESIGN_PATH = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?models\/(\d+)(?:[-/]|$)/i;

export class MakerWorldSource implements DesignPageSource {
  readonly site = "MakerWorld";

  handles(url: URL): boolean {
    return /^(www\.)?makerworld\.com$/i.test(url.hostname) && DESIGN_PATH.test(url.pathname);
  }

  /** Without the language segment or the slug: "makerworld.com/en/models/1400373-dragon" reads "makerworld.com/models/1400373". */
  onAirUrl(url: URL): string {
    return `${url.hostname.replace(/^www\./i, "")}/models/${url.pathname.match(DESIGN_PATH)![1]!}`;
  }
}
