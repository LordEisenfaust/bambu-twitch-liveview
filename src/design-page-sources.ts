// Design Page sources: each site the app can fetch Design Page data from is
// one source behind the same interface, so a site breaking (or a new one,
// such as Printables or Thingiverse) affects only that site.
import type { Design } from "./design-page.ts";
import { MakerWorldSource } from "./makerworld.ts";

export interface DesignPageSource {
  /** True if this source can fetch the Design Page at `url`. */
  handles(url: URL): boolean;
  /** Fetches the Design Page's data; rejects with a readable message when it can't. */
  fetch(url: URL): Promise<Design>;
}

export interface DesignPageSourcesOptions {
  /** MakerWorld's base URL; tests point it at a fake Design Page site. */
  makerWorldUrl: string;
}

export class DesignPageSources {
  private readonly sources: DesignPageSource[];

  constructor(options: DesignPageSourcesOptions) {
    this.sources = [new MakerWorldSource(options.makerWorldUrl)];
  }

  /** The source for a pasted URL, or null when no site's source handles it (the Design Page stays link only). */
  sourceFor(url: string): DesignPageSource | null {
    const parsed = new URL(url);
    return this.sources.find((source) => source.handles(parsed)) ?? null;
  }
}
