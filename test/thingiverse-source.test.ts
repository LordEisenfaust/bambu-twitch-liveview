// The Thingiverse Design Page source on its own: which URLs it handles and the
// short URL the Scene shows on stream. It never fetches (see #5).
import { describe, expect, it } from "vitest";
import type { DesignPageSource } from "../src/design-page-sources.ts";
import { ThingiverseSource } from "../src/thingiverse.ts";

describe("Thingiverse Design Page source", () => {
  const source = new ThingiverseSource();

  it("is named Thingiverse", () => {
    expect(source.site).toBe("Thingiverse");
  });

  it("doesn't fetch: Thingiverse Design Pages stay link only", () => {
    expect((source as DesignPageSource).fetch).toBeUndefined();
  });

  it.each([
    ["https://www.thingiverse.com/thing:763622", true],
    ["https://thingiverse.com/thing:763622", true],
    ["https://www.thingiverse.com/thing:763622/files", true],
    ["https://www.thingiverse.com/thing:763622/comments?sort=newest", true],
    ["https://www.thingiverse.com/thing:", false],
    ["https://www.thingiverse.com/PrusaResearch/designs", false],
    ["https://www.thingiverse.com/", false],
    ["https://example.org/thing:763622", false],
    ["https://www.printables.com/model/3161", false],
  ])("handles %s: %s", (url, handled) => {
    expect(source.handles(new URL(url))).toBe(handled);
  });

  it.each([
    ["https://www.thingiverse.com/thing:763622", "thingiverse.com/thing:763622"],
    ["https://thingiverse.com/thing:763622/files#top", "thingiverse.com/thing:763622"],
  ])("shows %s on stream as %s", (url, short) => {
    expect(source.onAirUrl(new URL(url))).toBe(short);
  });
});
