// The MakerWorld Design Page source on its own: which URLs it handles, the
// short URL the Scene shows on stream, and what it fetches, against responses
// recorded from the real site and served by the fake Design Page site.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MakerWorldSource } from "../src/makerworld.ts";
import { FakeDesignPageSite, RECORDED, html, json } from "./support/fake-design-page-site.ts";

const SEED_STARTER = "https://makerworld.com/en/models/1400373-self-watering-seed-starter-with-modular-grow-kit#profileId-1452154";

describe("MakerWorld Design Page source", () => {
  let site: FakeDesignPageSite;
  let source: MakerWorldSource;

  beforeEach(async () => {
    site = await FakeDesignPageSite.start();
    source = new MakerWorldSource(site.url);
  });
  afterEach(() => site.stop());

  it("is named MakerWorld", () => {
    expect(source.site).toBe("MakerWorld");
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

  it("fetches the Design from the design endpoint, with MakerWorld's stats in order", async () => {
    site.serve(1400373, { endpoint: json(RECORDED.designEndpoint1400373) });

    const design = await source.fetch(new URL(SEED_STARTER));

    expect(design).toMatchObject({ title: "Self Watering Seed Starter with Modular Grow Kit", designer: "Meyui" });
    expect(design.images).toHaveLength(14);
    expect(design.stats).toEqual([
      { kind: "likes", count: 13979 },
      { kind: "downloads", count: 17569 },
      { kind: "makes", count: 11220 },
    ]);
  });

  it("falls back to the JSON in the Design Page when the design endpoint is blocked", async () => {
    site.serve(1400373, { page: html(RECORDED.designPage1400373) });

    const design = await source.fetch(new URL(SEED_STARTER));

    // The page was recorded in German: MakerWorld serves the title in the page's language.
    expect(design.title).toBe("Selbstbewässerndes Saatgutstarter-Set mit modularem Anzucht-Kit");
    expect(design.stats.map((s) => s.kind)).toEqual(["likes", "downloads", "makes"]);
    expect(site.requests).toEqual(["/api/v1/design-service/design/1400373", "/en/models/1400373"]);
  });

  it.each([
    ["the endpoint has no design and the page no __NEXT_DATA__", { endpoint: json("{}"), page: html("<html><body>Maintenance</body></html>") }, { code: "error.noDesignData" }, { code: "error.noNextData" }],
    ["the endpoint answers 500 and the page isn't there", { endpoint: { status: 500, type: "json" as const, body: "{}" }, page: { status: 404, type: "html" as const, body: "Not found" } }, "HTTP 500", "HTTP 404"],
    ["the endpoint answers broken JSON and the page's design has no title", { endpoint: json("{not json"), page: html('<script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{"design":{}}}}</script>') }, expect.stringMatching(/JSON/), { code: "error.noDesignData" }],
  ])("says what each attempt answered when %s", async (_case, answers, endpoint, page) => {
    site.serve(1400373, answers);

    await expect(source.fetch(new URL(SEED_STARTER))).rejects.toMatchObject({
      reason: { code: "error.makerWorldFetchFailed", params: { endpoint, page } },
    });
  });

  it("says what each attempt answered when both are blocked", async () => {
    site.serve(1400373, {});

    const blocked = { code: "error.blockedByCloudflare", params: { status: 403 } };
    await expect(source.fetch(new URL(SEED_STARTER))).rejects.toMatchObject({
      reason: { code: "error.makerWorldFetchFailed", params: { endpoint: blocked, page: blocked } },
    });
  });
});
