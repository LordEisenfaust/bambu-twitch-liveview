// Design Pages: a pasted URL attached to a Print Job, and how the Scene shows
// it (QR code + short URL, and the Slideshow). A pasted URL is a "link only"
// Design Page; a Design Page source (design-page-sources.ts) may turn it into
// a "fetched" one with the Design's data, keeping the same `url`.
import { message, MessageError } from "./message.ts";
import QRCode from "qrcode";

/**
 * The kinds of stats a site may count about a Design. One closed set for all
 * sites: a kind is added here, with its Language text and its icon in the
 * Scene page, when a Design Page source first needs it.
 */
export type StatKind = "likes" | "downloads" | "makes";

export interface Stat {
  kind: StatKind;
  count: number;
}

/** What a Design Page source fetches about a Design. */
export interface Design {
  title: string;
  designer: string;
  /** Image URLs on the site, cover first. */
  images: string[];
  /** The stats the site counts, in the order its source gives them; may be empty. */
  stats: Stat[];
}

/** A Design Page attached to a Print Job, as kept and persisted. */
export type DesignPage = { status: "link-only"; url: string } | { status: "fetched"; url: string; design: Design };

/** A Design Page as the Scene shows it: QR code target, short URL text and the QR code itself. */
export interface DesignPageView {
  status: DesignPage["status"];
  url: string;
  shortUrl: string;
  /** The QR code for `url` as a standalone SVG document. */
  qrSvg: string;
}

/** One slide of the Slideshow, in the order the Scene cycles through them. */
export type Slide =
  | { type: "image"; url: string }
  | { type: "title"; title: string; designer: string; /** The site's name; null if no source handles it any more. */ site: string | null }
  | { type: "stats"; stats: Stat[] }
  /** The Design Page's QR code and short URL (a Link-only Design Page's); the Scene takes them from its `designPage`. */
  | { type: "qr" }
  | { type: "plate-preview"; url: string };

export interface Slideshow {
  slides: Slide[];
}

/** Turns a pasted URL into a link-only Design Page; throws for anything that isn't an http(s) URL. */
export function parseDesignPage(input: unknown): DesignPage {
  const text = typeof input === "string" ? input.trim() : "";
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new InvalidDesignPageUrl(message("error.designPageNotAUrl"));
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new InvalidDesignPageUrl(message("error.designPageNotAWebUrl"));
  return { status: "link-only", url: text };
}

export class InvalidDesignPageUrl extends MessageError {}

/** The readable URL text under the QR code: host and path, without scheme, "www.", query or fragment. */
export function shortUrl(url: string): string {
  const u = new URL(url);
  const path = u.pathname.replace(/\/+$/, "");
  return `${u.host.replace(/^www\./, "")}${path}`;
}

/** The Design Page as the Scene shows it; its `shortUrl` is the on-stream URL its site's source gives (see DesignPageSources.siteOf). */
export function designPageView(page: DesignPage | null, onAirUrl: string): DesignPageView | null {
  if (!page) return null;
  return { status: page.status, url: page.url, shortUrl: onAirUrl, qrSvg: qrSvg(page.url) };
}

/**
 * The Slideshow of an attached Design Page. A fetched one: its images, then
 * title + designer + site, then its stats (left out when it has none). A
 * Link-only one: its QR code, then the Plate preview when there is one.
 */
export function slideshowOf(page: DesignPage | null, site: string | null, platePreview: string | null): Slideshow | null {
  if (!page) return null;
  if (page.status === "link-only") {
    return { slides: [{ type: "qr" }, ...(platePreview ? [{ type: "plate-preview", url: platePreview } as const] : [])] };
  }
  const { design } = page;
  return {
    slides: [
      ...design.images.map((url): Slide => ({ type: "image", url })),
      { type: "title", title: design.title, designer: design.designer, site },
      ...(design.stats.length > 0 ? [{ type: "stats", stats: design.stats } as const] : []),
    ],
  };
}

/**
 * A Design Page as read from the config file. Earlier versions of the app
 * kept a Design's likes, downloads and makes as fields rather than a list of
 * stats; they read as those stats, in that order.
 */
export function storedDesignPage(page: DesignPage | null | undefined): DesignPage | null {
  if (!page) return null;
  if (page.status !== "fetched" || Array.isArray(page.design.stats)) return page;
  const old = page.design as unknown as Record<string, unknown>;
  const { likes, downloads, makes, ...design } = old;
  const stats = Object.entries({ likes, downloads, makes })
    .filter(([, count]) => typeof count === "number")
    .map(([kind, count]) => ({ kind: kind as StatKind, count: count as number }));
  return { ...page, design: { ...(design as Omit<Design, "stats">), stats } };
}

const qrCache = new Map<string, string>();

/** A QR code as SVG: one path of dark modules, no quiet zone (the card provides it). */
function qrSvg(text: string): string {
  let svg = qrCache.get(text);
  if (svg) return svg;
  const { size, data } = QRCode.create(text, { errorCorrectionLevel: "M" }).modules;
  let path = "";
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) if (data[y * size + x]) path += `M${x} ${y}h1v1h-1z`;
  }
  if (qrCache.size >= 100) qrCache.clear();
  svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><path fill="#000" d="${path}"/></svg>`;
  qrCache.set(text, svg);
  return svg;
}
