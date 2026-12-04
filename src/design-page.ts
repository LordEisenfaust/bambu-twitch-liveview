// Design Pages: a pasted URL attached to a Print Job. A pasted URL is a "link
// only" Design Page; a Design Page source (design-page-sources.ts) may turn it
// into a "fetched" one with the Design's data, keeping the same `url`. How the
// Scene shows one lives in scene-state.ts.
import { message, MessageError } from "./message.ts";

/** What a Design Page source fetches about a Design. */
export interface Design {
  title: string;
  designer: string;
  /** Image URLs on the site, cover first. */
  images: string[];
}

/** A Design Page attached to a Print Job, as kept and persisted. */
export type DesignPage = { status: "link-only"; url: string } | { status: "fetched"; url: string; design: Design };

/** The most images of a Design the Slideshow shows, so its QR code comes round often enough. */
const MAX_IMAGES = 5;

/** A fetched Design Page, keeping only the Design's first images (cover first). */
export function fetchedDesignPage(url: string, design: Design): DesignPage {
  return { status: "fetched", url, design: { ...design, images: design.images.slice(0, MAX_IMAGES) } };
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

/**
 * The readable form of a URL: host and path, without scheme, "www.", query or
 * fragment. The Control Page shows it, and the Scene for a site no source knows.
 */
export function shortUrl(url: string): string {
  const u = new URL(url);
  const path = u.pathname.replace(/\/+$/, "");
  return `${u.host.replace(/^www\./, "")}${path}`;
}

/**
 * A Design Page as read from the config file. Earlier versions of the app also
 * kept a Design's stats (likes, downloads, makes: as fields, later as a list)
 * and all its images; it reads as the Design alone, with its first images.
 */
export function storedDesignPage(page: DesignPage | null | undefined): DesignPage | null {
  if (!page || page.status !== "fetched") return page ?? null;
  const { title, designer, images } = page.design;
  return fetchedDesignPage(page.url, { title, designer, images });
}
