// Design Page sources: each site the app knows is one source behind the same
// interface, and the only place that knows that site: which URLs are its
// Design Pages, its name, how its links read on stream, and, if the app can
// fetch from it, how to fetch a Design with the stats it counts. A site
// breaking, or a new one such as Printables or Thingiverse, affects only its
// own source.
import { shortUrl, type Design } from "./design-page.ts";

export interface DesignPageSource {
  /** The site's name as viewers know it, such as "MakerWorld"; never translated. */
  readonly site: string;
  /** True if `url` is one of the site's Design Pages. */
  handles(url: URL): boolean;
  /** The shortest readable form of a Design Page URL it handles, as the Scene shows it on stream under the QR code. */
  onAirUrl(url: URL): string;
  /**
   * Fetches the Design Page's data; rejects with a message for the Control Page
   * when it can't. Absent for a site the app doesn't fetch from: its Design
   * Pages stay link only, with no fetch, error or Retry.
   */
  fetch?(url: URL): Promise<Design>;
}

/** A Design Page source the app fetches from. */
export type FetchingSource = DesignPageSource & Required<Pick<DesignPageSource, "fetch">>;

/** How the Scene names and shows a Design Page's site. */
export interface DesignPageSite {
  /** The site's name; null for a site no source handles. */
  site: string | null;
  /** The URL as read off the stream (the Control Page shows the generic `shortUrl` of what was pasted). */
  onAirUrl: string;
}

export class DesignPageSources {
  private readonly sources: DesignPageSource[];

  constructor(sources: DesignPageSource[]) {
    this.sources = sources;
  }

  /** The source for a pasted URL, or null when no site's source handles it (the Design Page stays link only). */
  sourceFor(url: string): DesignPageSource | null {
    const parsed = new URL(url);
    return this.sources.find((source) => source.handles(parsed)) ?? null;
  }

  /** The source to fetch a pasted URL's Design Page from, or null when none fetches it (it stays link only). */
  fetcherFor(url: string): FetchingSource | null {
    const source = this.sourceFor(url);
    return source?.fetch ? (source as FetchingSource) : null;
  }

  /** The site and on-stream URL of any Design Page: its source's, else host and path as they are. */
  siteOf(url: string): DesignPageSite {
    const source = this.sourceFor(url);
    return source ? { site: source.site, onAirUrl: source.onAirUrl(new URL(url)) } : { site: null, onAirUrl: shortUrl(url) };
  }
}
