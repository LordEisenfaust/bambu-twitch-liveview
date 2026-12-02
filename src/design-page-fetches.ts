// Fetching Design Page data: once on paste, and again on Retry. Keeps what the
// Control Page shows about each fetch (in progress, or why it failed); the
// Scene only ever sees the Design Page itself.
import { shortUrl, type Design, type DesignPage } from "./design-page.ts";
import { DesignPageSources } from "./design-page-sources.ts";
import { message, MessageError, type Message } from "./message.ts";

/** A Design Page as the Control Page shows it: what was fetched, or why the fetch failed. */
export interface ControlDesignPage {
  url: string;
  shortUrl: string;
  /** "not-fetched": no Design Page source for the URL's site, so it stays link only. */
  fetch: "not-fetched" | "fetching" | "fetched" | "failed";
  /** Why the fetch failed; shown only on the Control Page, never on stream. */
  error: Message | null;
  title: string | null;
  imageCount: number | null;
}

type FetchState = { status: "fetching" } | { status: "failed"; error: Message };

export class DesignPageFetches {
  private readonly sources: DesignPageSources;
  /** Fetches of link-only Design Pages in progress or failed; a fetched one replaces its link-only page. */
  private readonly unfinished = new WeakMap<DesignPage, FetchState>();
  private readonly onFailed: () => void;

  /** `onFailed` is called when a fetch fails, for the Control Page to show why. */
  constructor(options: { makerWorldUrl: string }, onFailed: () => void) {
    this.sources = new DesignPageSources(options);
    this.onFailed = onFailed;
  }

  /**
   * Fetches a link-only Design Page's data once, if a Design Page source handles its site.
   * On success `onFetched` gets the fetched Design Page; on failure it stays link only.
   */
  fetch(page: DesignPage, onFetched: (fetched: DesignPage) => void): void {
    const source = page.status === "link-only" ? this.sources.sourceFor(page.url) : null;
    if (!source) return;
    this.unfinished.set(page, { status: "fetching" });
    source.fetch(new URL(page.url)).then(
      (design: Design) => {
        this.unfinished.delete(page);
        onFetched({ status: "fetched", url: page.url, design });
      },
      (error: unknown) => {
        const reason =
          error instanceof MessageError ? error.reason : message("error.designPageFetchFailed", { detail: (error as Error)?.message ?? String(error) });
        this.unfinished.set(page, { status: "failed", error: reason });
        this.onFailed();
      },
    );
  }

  /**
   * A Design Page restored from the config file: still link only although a
   * source handles its site means its fetch never succeeded, so it can be retried.
   */
  restored(page: DesignPage | null): void {
    if (page?.status !== "link-only" || !this.sources.sourceFor(page.url)) return;
    this.unfinished.set(page, { status: "failed", error: message("error.designPageNotFetchedBeforeRestart") });
  }

  failed(page: DesignPage | null): boolean {
    return !!page && this.unfinished.get(page)?.status === "failed";
  }

  view(page: DesignPage | null): ControlDesignPage | null {
    if (!page) return null;
    const state = this.unfinished.get(page);
    return {
      url: page.url,
      shortUrl: shortUrl(page.url),
      fetch: page.status === "fetched" ? "fetched" : (state?.status ?? "not-fetched"),
      error: state?.status === "failed" ? state.error : null,
      title: page.status === "fetched" ? page.design.title : null,
      imageCount: page.status === "fetched" ? page.design.images.length : null,
    };
  }
}
