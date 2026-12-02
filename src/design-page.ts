// Design Pages: a pasted URL attached to a Print Job, and how the Scene shows
// it (QR code + short URL). Every Design Page is "link only" for now; a Design
// Page source (MakerWorld, #3) later turns one into a "fetched" Design Page
// with Slideshow data, keeping the same `url`.
import QRCode from "qrcode";

/** A Design Page attached to a Print Job, as kept and persisted. */
export interface DesignPage {
  status: "link-only";
  url: string;
}

/** A Design Page as the Scene shows it: QR code target, short URL text and the QR code itself. */
export interface DesignPageView extends DesignPage {
  shortUrl: string;
  /** The QR code for `url` as a standalone SVG document. */
  qrSvg: string;
}

/** Turns a pasted URL into a link-only Design Page; throws for anything that isn't an http(s) URL. */
export function parseDesignPage(input: unknown): DesignPage {
  const text = typeof input === "string" ? input.trim() : "";
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new InvalidDesignPageUrl("Not a URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new InvalidDesignPageUrl("Not a web URL");
  return { status: "link-only", url: text };
}

export class InvalidDesignPageUrl extends Error {}

/** The readable URL text under the QR code: host and path, without scheme, "www.", query or fragment. */
export function shortUrl(url: string): string {
  const u = new URL(url);
  const path = u.pathname.replace(/\/+$/, "");
  return `${u.host.replace(/^www\./, "")}${path}`;
}

export function designPageView(page: DesignPage | null): DesignPageView | null {
  if (!page) return null;
  return { ...page, shortUrl: shortUrl(page.url), qrSvg: qrSvg(page.url) };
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
