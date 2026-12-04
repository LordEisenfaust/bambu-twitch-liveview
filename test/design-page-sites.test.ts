// Design Pages from sites other than MakerWorld, and from earlier versions of
// the config file: the Scene shows whatever site and short URL the Design
// Page's source gives, and knows no site itself.
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Design } from "../src/design-page.ts";
import type { DesignPageSource } from "../src/design-page-sources.ts";
import { FakePrinter } from "./support/fake-printer.ts";
import { startTestApp, type TestApp } from "./support/test-app.ts";
import { isFetched, platePreview, qrSlide, slides } from "./support/scene.ts";

const X1C = { name: "X1C", ip: "127.0.0.1", serial: "00M09A350100123", accessCode: "31415926" };
const VASE = "https://models.example/designs/42-spiral-vase?ref=home";

/** A Design Page source for a made-up site, standing in for any real one (Printables, Thingiverse). */
function exampleSite(design: Design): DesignPageSource {
  return {
    site: "Example Models",
    handles: (url) => url.hostname === "models.example" && url.pathname.startsWith("/designs/"),
    onAirUrl: (url) => `models.example/d/${url.pathname.match(/\/designs\/(\d+)/)![1]}`,
    fetch: async () => design,
  };
}

describe("Design Pages from any site", () => {
  let printer: FakePrinter;
  let app: TestApp;

  afterEach(async () => {
    await app?.dispose();
    await printer?.stop();
  });

  async function printing(sources: DesignPageSource[]) {
    printer = await FakePrinter.start({ serial: X1C.serial, accessCode: X1C.accessCode });
    app = await startTestApp({ printerMqttPort: printer.port, extraDesignPageSources: sources });
    const { id } = await app.addPrinter(X1C);
    const scene = app.sceneStates(id);
    await printer.report({ gcode_state: "RUNNING", subtask_name: "vase", mc_percent: 10 });
    await scene.waitFor((s) => s.printJobName === "vase");
    return { id, scene };
  }

  it("the Slideshow names the site the Design Page is from; the short URL is the site's", async () => {
    const design = { title: "Spiral Vase", designer: "Ada", images: ["https://img.example/1.png"] };
    const { id, scene } = await printing([exampleSite(design)]);

    await app.attachDesignPage(id, VASE);

    const state = await scene.waitFor((s) => isFetched(s));
    expect(qrSlide(state)).toMatchObject({ url: VASE, onAirUrl: "models.example/d/42" });
    expect(isFetched(state)).toBe(true);
    expect(slides(state)!).toEqual([
      { type: "image", url: "https://img.example/1.png" },
      { type: "title", title: "Spiral Vase", designer: "Ada", site: "Example Models" },
      expect.objectContaining({ type: "qr" }),
    ]);
  });

  // Earlier versions kept a Design's stats: as likes / downloads / makes fields, later as a list.
  it.each([
    ["likes / downloads / makes", { likes: 3, downloads: 2, makes: 1 }],
    ["a list of stats", { stats: [{ kind: "likes", count: 3 }] }],
  ])("a fetched Design Page saved by an earlier version with %s still shows its Slideshow, and is saved without them", async (_, stats) => {
    const configDir = await mkdtemp(join(tmpdir(), "btl-test-"));
    const url = "https://makerworld.com/en/models/1400373-seed-starter";
    const images = Array.from({ length: 7 }, (_, i) => `https://img.example/${i + 1}.png`);
    await writeFile(
      join(configDir, "config.json"),
      JSON.stringify({
        printers: [{ id: "x1c", ...X1C }],
        lastFinishedPrintJobs: {
          x1c: {
            name: "seed starter",
            finishedAt: "2026-12-01T10:00:00.000Z",
            designPage: { status: "fetched", url, design: { title: "Seed Starter", designer: "Meyui", images, ...stats } },
          },
        },
      }),
    );
    printer = await FakePrinter.start({ serial: X1C.serial, accessCode: X1C.accessCode, status: { gcode_state: "IDLE" } });

    app = await startTestApp({ printerMqttPort: printer.port, configDir });

    const idle = await app.sceneStates("x1c").waitFor((s) => s.card === "idle");
    expect(qrSlide(idle)).toMatchObject({ url, onAirUrl: "makerworld.com/models/1400373" });
    expect(isFetched(idle)).toBe(true);
    // Saved before images were capped: it shows only the first 5.
    expect(slides(idle)!).toEqual([
      ...images.slice(0, 5).map((image) => ({ type: "image", url: image })),
      { type: "title", title: "Seed Starter", designer: "Meyui", site: "MakerWorld" },
      expect.objectContaining({ type: "qr" }),
    ]);

    // The next time the config file is written, the Design Page is saved in the new shape.
    await app.addPrinter({ ...X1C, name: "P1S", serial: "01P00A000000001" });
    const saved = JSON.parse(await readFile(join(configDir, "config.json"), "utf8"));
    expect(saved.lastFinishedPrintJobs.x1c.designPage.design).toEqual({ title: "Seed Starter", designer: "Meyui", images: images.slice(0, 5) });
  });
});
