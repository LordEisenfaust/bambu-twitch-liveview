// The MakerWorld Design Page source on its own: which URLs it handles and the
// short URL the Scene shows on stream. It never fetches (see #3).
import { describe, expect, it } from "vitest";
import type { DesignPageSource } from "../src/design-page-sources.ts";
import { MakerWorldSource } from "../src/makerworld.ts";

const SEED_STARTER = "https://makerworld.com/en/models/1400373-self-watering-seed-starter-with-modular-grow-kit#profileId-1452154";

describe("MakerWorld Design Page source", () => {
  const source = new MakerWorldSource();

  it("is named MakerWorld", () => {
    expect(source.site).toBe("MakerWorld");
  });

  it("doesn't fetch: MakerWorld Design Pages stay link only", () => {
    expect((source as DesignPageSource).fetch).toBeUndefined();
  });

  it.each([
    ["https://makerworld.com/en/models/1400373-seed-starter", true],
    ["https://www.makerworld.com/models/1400373", true],
    ["https://makerworld.com/de-de/models/1400373/", true],
    ["https://makerworld.com/en/makerlab", false],
    ["https://example.org/models/1400373", false],
    ["https://www.printables.com/model/3161-cube", false],
  ])("handles %s: %s", (url, handled) => {
    expect(source.handles(new URL(url))).toBe(handled);
  });

  it.each([
    [SEED_STARTER, "makerworld.com/models/1400373"],
    ["https://www.makerworld.com/models/1400373?from=search", "makerworld.com/models/1400373"],
    ["https://makerworld.com/de-de/models/1400373-dragon", "makerworld.com/models/1400373"],
  ])("shows %s on stream as %s", (url, short) => {
    expect(source.onAirUrl(new URL(url))).toBe(short);
  });
});
