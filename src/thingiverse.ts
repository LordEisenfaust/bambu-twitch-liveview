// The Thingiverse Design Page source. The app doesn't fetch from Thingiverse:
// its Cloudflare answers the app's requests with a challenge, the API's too,
// even with an App Token (see #5), so Thingiverse Design Pages stay link only.
// The source still knows its links: which are Design Pages, the site's name,
// and how they read on stream.
import type { DesignPageSource } from "./design-page-sources.ts";

/** A Design Page URL: `/thing:<id>`, optionally followed by a tab such as `/files`. */
const DESIGN_PATH = /^\/thing:(\d+)(?:\/|$)/i;

export class ThingiverseSource implements DesignPageSource {
  readonly site = "Thingiverse";

  handles(url: URL): boolean {
    return /^(www\.)?thingiverse\.com$/i.test(url.hostname) && DESIGN_PATH.test(url.pathname);
  }

  /** Without a tab, query or fragment: "thingiverse.com/thing:763622/files" reads "thingiverse.com/thing:763622". */
  onAirUrl(url: URL): string {
    return `thingiverse.com/thing:${designId(url)}`;
  }
}

function designId(url: URL): string {
  return url.pathname.match(DESIGN_PATH)![1]!;
}
