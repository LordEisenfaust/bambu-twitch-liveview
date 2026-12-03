// The MakerWorld Design Page source. MakerWorld has no public API: try its
// unofficial design endpoint first, then fall back to the JSON the public
// Design Page embeds for Next.js (`__NEXT_DATA__`). Both are behind Cloudflare, which
// may block either with a 403 challenge page.
//
// Both carry the same design object (verified against recordings, see
// test/fixtures/makerworld): the endpoint's response body is the design, the
// page has it at `props.pageProps.design`.
import { message, MessageError, reasonOf, type Message } from "./message.ts";
import type { Design } from "./design-page.ts";
import type { DesignPageSource } from "./design-page-sources.ts";

/** A Design Page URL: `/models/<id>`, optionally behind a locale and followed by a slug. */
const DESIGN_PATH = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?models\/(\d+)(?:[-/]|$)/i;
const TIMEOUT_MS = 15_000;
/** MakerWorld's Cloudflare blocks requests that don't look like a browser's. */
const HEADERS = {
  "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  "accept-language": "en-US,en;q=0.9",
};

export class MakerWorldSource implements DesignPageSource {
  readonly site = "MakerWorld";
  private readonly baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  }

  handles(url: URL): boolean {
    return /^(www\.)?makerworld\.com$/i.test(url.hostname) && DESIGN_PATH.test(url.pathname);
  }

  /** Without the language segment or the slug: "makerworld.com/en/models/1400373-dragon" reads "makerworld.com/models/1400373". */
  shortUrl(url: URL): string {
    return `${url.hostname.replace(/^www\./i, "")}/models/${designId(url)}`;
  }

  async fetch(url: URL): Promise<Design> {
    const id = designId(url);
    let endpoint: string | Message;
    try {
      return parseDesign(await this.get(`/api/v1/design-service/design/${id}`, "application/json", (body) => JSON.parse(body)));
    } catch (error) {
      endpoint = reasonOf(error);
    }
    try {
      return parseDesign(await this.get(`/en/models/${id}`, "text/html", nextDataDesign));
    } catch (error) {
      throw new MessageError(message("error.makerWorldFetchFailed", { endpoint, page: reasonOf(error) }));
    }
  }

  private async get(path: string, accept: string, parse: (body: string) => unknown): Promise<unknown> {
    const res = await fetch(this.baseUrl + path, {
      headers: { ...HEADERS, accept },
      redirect: "follow",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = await res.text();
    if (!res.ok) {
      if (res.status === 403 && /cloudflare|challenge|Just a moment/i.test(body)) {
        throw new MessageError(message("error.blockedByCloudflare", { status: res.status }));
      }
      throw new Error(`HTTP ${res.status}`);
    }
    return parse(body);
  }
}

function designId(url: URL): string {
  return url.pathname.match(DESIGN_PATH)![1]!;
}

function nextDataDesign(html: string): unknown {
  const m = html.match(/<script[^>]*\bid="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) throw new MessageError(message("error.noNextData"));
  return (JSON.parse(m[1]!) as { props?: { pageProps?: { design?: unknown } } })?.props?.pageProps?.design;
}

/** Reads the fields the Slideshow needs from a MakerWorld design object. */
function parseDesign(raw: unknown): Design {
  const d = raw as Record<string, any> | null | undefined;
  if (!d || typeof d.title !== "string" || !d.title) throw new MessageError(message("error.noDesignData"));
  const pictures: unknown[] = Array.isArray(d.designExtension?.design_pictures) ? d.designExtension.design_pictures : [];
  const images = [d.coverUrl, ...pictures.map((p) => (p as { url?: unknown })?.url)].filter(
    (u): u is string => typeof u === "string" && /^https?:\/\//.test(u),
  );
  return {
    title: d.title,
    designer: typeof d.designCreator?.name === "string" ? d.designCreator.name : "",
    images: [...new Set(images)],
    stats: [
      { kind: "likes", count: count(d.likeCount) },
      { kind: "downloads", count: count(d.downloadCount) },
      { kind: "makes", count: count(d.printCount) },
    ],
  };
}

function count(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
