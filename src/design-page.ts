// Design Pages: a pasted URL attached to a Print Job, and how the Scene shows
// it (QR code + short URL, and the Slideshow once fetched). A pasted URL is a
// "link only" Design Page; a Design Page source (design-page-sources.ts) may
// turn it into a "fetched" one with the Design's data, keeping the same `url`.
import { message, type Message } from "./message.ts";
import QRCode from "qrcode";

/** What a Design Page source fetches about a Design. */
export interface Design {
  title: string;
  designer: string;
  /** Image URLs on the site, cover first. */
  images: string[];
  likes: number;
  downloads: number;
  makes: number;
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
  | { type: "title"; title: string; designer: string }
  | { type: "stats"; likes: number; downloads: number; makes: number };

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

export class InvalidDesignPageUrl extends Error {
  readonly reason: Message;
  constructor(reason: Message) {
    super(reason.code);
    this.reason = reason;
  }
}

/** The readable URL text under the QR code: host and path, without scheme, "www.", query or fragment. */
export function shortUrl(url: string): string {
  const u = new URL(url);
  const path = u.pathname.replace(/\/+$/, "");
  return `${u.host.replace(/^www\./, "")}${path}`;
}

export function designPageView(page: DesignPage | null): DesignPageView | null {
  if (!page) return null;
  return { status: page.status, url: page.url, shortUrl: shortUrl(page.url), qrSvg: qrSvg(page.url) };
}

/** The Slideshow for a fetched Design Page: its images, then title + designer, then stats. Null otherwise. */
export function slideshowOf(page: DesignPage | null): Slideshow | null {
  if (page?.status !== "fetched") return null;
  const { design } = page;
  return {
    slides: [
      ...design.images.map((url): Slide => ({ type: "image", url })),
      { type: "title", title: design.title, designer: design.designer },
      { type: "stats", likes: design.likes, downloads: design.downloads, makes: design.makes },
    ],
  };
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
