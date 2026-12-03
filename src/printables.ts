// The Printables Design Page source: which Printables URLs are Design Pages,
// how they read on stream, and how to fetch a Design from Printables' public
// GraphQL API (no login needed). The Printables website itself sits behind
// Cloudflare, so the app only ever talks to the API and the image host.
import type { Design } from "./design-page.ts";
import type { DesignPageSource } from "./design-page-sources.ts";
import { message, MessageError } from "./message.ts";

/** A Design Page URL: `/model/<id>`, optionally behind a language and followed by a slug or a tab. */
const DESIGN_PATH = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?model\/(\d+)(?:[-/]|$)/i;

/** The fields the app asks Printables for; the names are Printables' own. */
const DESIGN_QUERY = `query PrintablesDesign($id: ID!) {
  print(id: $id) {
    name
    user { publicUsername }
    likesCount
    downloadCount
    makesCount
    image { filePath }
    images { filePath }
  }
}`;

/** A Design as the Printables API answers the query (Printables calls it a "print"). */
export interface PrintablesDesign {
  name: string;
  user: { publicUsername: string };
  likesCount: number;
  downloadCount: number;
  makesCount: number;
  image: { filePath: string } | null;
  images: Array<{ filePath: string }>;
}

export interface PrintablesOptions {
  /** Printables' GraphQL endpoint; tests point it at a stand-in. */
  apiUrl?: string;
  /** Where image `filePath`s resolve, ending in "/". */
  mediaUrl?: string;
}

export class PrintablesSource implements DesignPageSource {
  readonly site = "Printables";
  private readonly apiUrl: string;
  private readonly mediaUrl: string;

  constructor(options: PrintablesOptions = {}) {
    this.apiUrl = options.apiUrl ?? "https://api.printables.com/graphql/";
    this.mediaUrl = options.mediaUrl ?? "https://media.printables.com/";
  }

  handles(url: URL): boolean {
    return /^(www\.)?printables\.com$/i.test(url.hostname) && DESIGN_PATH.test(url.pathname);
  }

  /** Without the language segment, the slug or a tab: "printables.com/model/3161-3d-benchy" reads "printables.com/model/3161". */
  onAirUrl(url: URL): string {
    return `printables.com/model/${designId(url)}`;
  }

  async fetch(url: URL): Promise<Design> {
    let res: Response;
    try {
      res = await fetch(this.apiUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ query: DESIGN_QUERY, variables: { id: designId(url) } }),
      });
    } catch (error) {
      // fetch says only "fetch failed"; its cause says why (e.g. "connect ECONNREFUSED …").
      const cause = (error as Error).cause as Error | undefined;
      throw new MessageError(message("error.designPageSiteUnreachable", { site: this.site, detail: cause?.message ?? (error as Error).message }));
    }
    if (!res.ok) throw new MessageError(message("error.designPageFetchFailed", { detail: `HTTP ${res.status}` }));
    const unreadable = new MessageError(message("error.designPageUnreadableAnswer", { site: this.site }));
    const answer = (await res.json().catch(() => {
      throw unreadable;
    })) as { data?: { print: PrintablesDesign | null }; errors?: Array<{ message: string }> } | null;
    // Printables' own reasons are technical details: they pass through untranslated.
    if (answer?.errors?.length) throw new MessageError(message("error.designPageFetchFailed", { detail: answer.errors.map((error) => error.message).join("; ") }));
    if (!answer?.data) throw unreadable;
    // A Design that doesn't exist, or isn't public, still answers 200: with no print.
    const found = answer.data.print;
    if (!found) throw new MessageError(message("error.designPageDesignNotFound", { site: this.site }));
    try {
      return this.design(found);
    } catch {
      throw unreadable;
    }
  }

  /** The Design as the Slideshow shows it; throws if the answer lacks a field it needs. */
  private design(found: PrintablesDesign): Design {
    const imagePaths = [found.image, ...found.images].filter((image) => image !== null).map((image) => image.filePath);
    const stats = { likes: found.likesCount, downloads: found.downloadCount, makes: found.makesCount };
    if (typeof found.name !== "string" || typeof found.user.publicUsername !== "string" || imagePaths.some((path) => typeof path !== "string")) {
      throw new Error("missing field");
    }
    if (Object.values(stats).some((count) => typeof count !== "number")) throw new Error("missing count");
    return {
      title: found.name,
      designer: found.user.publicUsername,
      images: [...new Set(imagePaths)].map((path) => this.mediaUrl + path),
      stats: [
        { kind: "likes", count: stats.likes },
        { kind: "downloads", count: stats.downloads },
        { kind: "makes", count: stats.makes },
      ],
    };
  }
}

function designId(url: URL): string {
  return url.pathname.match(DESIGN_PATH)![1]!;
}
