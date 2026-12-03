// A stand-in Design Page site the app fetches from, for tests: a made-up site
// (designs.test) whose Design Page source answers from memory. The app has no
// real site it fetches from yet (MakerWorld stays link only, see #3); this one
// keeps the fetch, Retry and Slideshow scenarios covered until Printables or
// Thingiverse arrives.
import type { Design } from "../../src/design-page.ts";
import type { DesignPageSource } from "../../src/design-page-sources.ts";
import { message, MessageError } from "../../src/message.ts";

export const STAND_IN_SITE = "Test Designs";

/** A Design Page URL of the stand-in site; its on-stream URL is `designs.test/<id>`. */
export const standInUrl = (id: number, slug = "") => `https://designs.test/designs/${id}${slug ? `-${slug}` : ""}?ref=home`;

export class StandInDesignSite {
  /** Design ids fetched so far, in order. */
  readonly requests: string[] = [];
  private readonly designs = new Map<string, { design: Design | "fails"; delayMs: number }>();

  /** Sets what fetching one Design gives, after `delayMs`: its data, or a failure. Unset ids fail at once. */
  serve(id: number, design: Design | "fails", delayMs = 0): void {
    this.designs.set(String(id), { design, delayMs });
  }

  readonly source: DesignPageSource = {
    site: STAND_IN_SITE,
    handles: (url) => url.hostname === "designs.test" && /^\/designs\/\d+/.test(url.pathname),
    onAirUrl: (url) => `designs.test/${designId(url)}`,
    fetch: async (url) => {
      const id = designId(url);
      this.requests.push(id);
      const { design, delayMs } = this.designs.get(id) ?? { design: "fails", delayMs: 0 };
      if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
      if (design === "fails") throw new MessageError(message("error.designPageFetchFailed", { detail: "HTTP 503" }));
      return design;
    },
  };
}

function designId(url: URL): string {
  return url.pathname.match(/^\/designs\/(\d+)/)![1]!;
}
