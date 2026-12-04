// A Design Page attached to a Print Job, and how its fetch is going: fetched
// once on attach if a Design Page source fetches its site, retried after a
// failure, restored after a restart, and shown on the Scene and the Control
// Page. A fetch fills it in place and reports through `onChange`; whoever
// holds it decides whether that still matters.
import { fetchedDesignPage, shortUrl, type DesignPage } from "./design-page.ts";
import type { DesignPageSite, DesignPageSources } from "./design-page-sources.ts";
import { message, MessageError, type Message } from "./message.ts";

/** A Design Page as the Control Page shows it: what was fetched, or why the fetch failed. */
export interface ControlDesignPage {
  url: string;
  shortUrl: string;
  /** "not-fetched": no Design Page source fetches the URL's site, so it stays link only. */
  fetch: "not-fetched" | "fetching" | "fetched" | "failed";
  /** Why the fetch failed; shown only on the Control Page, never on stream. */
  error: Message | null;
  title: string | null;
  imageCount: number | null;
}

export interface AttachedDesignPageDeps {
  sources: DesignPageSources;
  /** Called when a fetch of the Design Page ends, fetched or failed. */
  onChange(page: AttachedDesignPage): void;
}

/** null: nothing to fetch (fetched, or no Design Page source fetches its site). */
type Fetch = { status: "fetching" } | { status: "failed"; error: Message } | null;

export class AttachedDesignPage {
  private page: DesignPage;
  private fetch: Fetch;
  private readonly deps: AttachedDesignPageDeps;

  private constructor(page: DesignPage, fetch: Fetch, deps: AttachedDesignPageDeps) {
    this.page = page;
    this.fetch = fetch;
    this.deps = deps;
  }

  /** A Design Page pasted on the Control Page; fetches its data once if a Design Page source fetches its site. */
  static attach(page: DesignPage, deps: AttachedDesignPageDeps): AttachedDesignPage {
    const attached = new AttachedDesignPage(page, null, deps);
    attached.startFetch();
    return attached;
  }

  /**
   * A Design Page restored from the config file: still link only although a
   * source fetches its site means its fetch never succeeded, so it can be retried.
   */
  static restore(stored: DesignPage, deps: AttachedDesignPageDeps): AttachedDesignPage {
    const unfetched = stored.status === "link-only" && deps.sources.fetcherFor(stored.url);
    return new AttachedDesignPage(stored, unfetched ? { status: "failed", error: message("error.designPageNotFetchedBeforeRestart") } : null, deps);
  }

  /** Fetches again if the last fetch failed; false if there was nothing to retry. */
  retry(): boolean {
    if (this.fetch?.status !== "failed") return false;
    this.startFetch();
    return true;
  }

  /** The Design Page with its site's name and on-stream short URL, from the site's source. */
  forScene(): DesignPageSite & { page: DesignPage } {
    return { page: this.page, ...this.deps.sources.siteOf(this.page.url) };
  }

  forControlPage(): ControlDesignPage {
    const { page, fetch } = this;
    return {
      url: page.url,
      shortUrl: shortUrl(page.url),
      fetch: page.status === "fetched" ? "fetched" : (fetch?.status ?? "not-fetched"),
      error: fetch?.status === "failed" ? fetch.error : null,
      title: page.status === "fetched" ? page.design.title : null,
      imageCount: page.status === "fetched" ? page.design.images.length : null,
    };
  }

  /** The Design Page as the config file stores it, without the fetch status. */
  stored(): DesignPage {
    return this.page;
  }

  private startFetch(): void {
    const { page } = this;
    const source = page.status === "link-only" ? this.deps.sources.fetcherFor(page.url) : null;
    if (!source) return;
    this.fetch = { status: "fetching" };
    void source
      .fetch(new URL(page.url))
      .then(
        (design) => {
          this.page = fetchedDesignPage(page.url, design);
          this.fetch = null;
        },
        (error: unknown) => {
          const reason = error instanceof MessageError ? error.reason : message("error.designPageFetchFailed", { detail: (error as Error)?.message ?? String(error) });
          this.fetch = { status: "failed", error: reason };
        },
      )
      .then(() => this.deps.onChange(this));
  }
}
