// The Slideshow of a Design Page the app fetches: fetched once on paste, the
// failure and Retry only on the Control Page. The site is a stand-in (see
// support/stand-in-design-site.ts): the app has no real site it fetches from yet.
import { afterEach, describe, expect, it } from "vitest";
import type { Design } from "../src/design-page.ts";
import { FakePrinter } from "./support/fake-printer.ts";
import { STAND_IN_SITE, StandInDesignSite, standInUrl } from "./support/stand-in-design-site.ts";
import { startTestApp, type TestApp } from "./support/test-app.ts";
import { isFetched, platePreview, qrSlide, slides } from "./support/scene.ts";

const X1C = { name: "X1C", ip: "127.0.0.1", serial: "00M09A350100123", accessCode: "31415926" };
const SEED_STARTER = standInUrl(1400373, "seed-starter");
const IMAGES = ["https://img.test/cover.png", "https://img.test/2.png", "https://img.test/3.gif"];
const DESIGN: Design = {
  title: "Self Watering Seed Starter",
  designer: "Meyui",
  images: IMAGES,
};
// The QR code slide ends a fetched Design Page's Slideshow when there is no Plate preview.
const QR = expect.objectContaining({ type: "qr" });
// A Link-only Design Page's Slideshow when there is no Plate preview (these tests' Printer has no print file).
const QR_ONLY = { type: "slideshow", slides: [expect.objectContaining({ type: "qr" })] };

describe("Slideshow", () => {
  let printer: FakePrinter;
  let site: StandInDesignSite;
  let app: TestApp;

  afterEach(async () => {
    await app?.dispose();
    await printer?.stop();
  });

  const start = (configDir?: string) =>
    startTestApp({ printerMqttPort: printer.port, extraDesignPageSources: [site.source], ...(configDir ? { configDir } : {}) });

  async function printing(name = "seed starter") {
    printer = await FakePrinter.start({ serial: X1C.serial, accessCode: X1C.accessCode });
    site = new StandInDesignSite();
    app = await start();
    const { id } = await app.addPrinter(X1C);
    const scene = app.sceneStates(id);
    await scene.waitFor((s) => s.connection === "online");
    await printer.report({ gcode_state: "RUNNING", subtask_name: name, mc_percent: 10 });
    await scene.waitFor((s) => s.printJobName === name);
    return { id, scene };
  }

  const controlDesignPage = async (): Promise<any> => (await app.listPrinters())[0]!.designPage;
  const fetchedOnControlPage = () => app.controlStates().waitFor((c) => (c.printers[0]!.designPage as any)?.fetch === "fetched");
  const failedOnControlPage = () => app.controlStates().waitFor((c) => (c.printers[0]!.designPage as any)?.fetch === "failed");

  it("a pasted Design Page is fetched once; the Scene shows the Slideshow", async () => {
    const { id, scene } = await printing();
    site.serve(1400373, DESIGN);

    await app.attachDesignPage(id, SEED_STARTER);

    const state = await scene.waitFor((s) => isFetched(s));
    expect(qrSlide(state)).toMatchObject({ url: SEED_STARTER, onAirUrl: "designs.test/1400373" });
    expect(isFetched(state)).toBe(true);
    expect(slides(state)!).toEqual([
      ...IMAGES.map((url) => ({ type: "image", url })),
      { type: "title", title: "Self Watering Seed Starter", designer: "Meyui", site: STAND_IN_SITE },
      QR,
    ]);
    expect(site.requests).toEqual(["1400373"]);
  });

  it("the Control Page shows the fetched title and image count", async () => {
    const { id } = await printing();
    site.serve(1400373, DESIGN);

    await app.attachDesignPage(id, SEED_STARTER);

    await fetchedOnControlPage();
    expect(await controlDesignPage()).toMatchObject({ url: SEED_STARTER, fetch: "fetched", error: null, title: "Self Watering Seed Starter", imageCount: 3 });
  });

  it("a Design with more than 5 images keeps only the first 5, on the Scene and on the Control Page", async () => {
    const { id, scene } = await printing();
    const seven = Array.from({ length: 7 }, (_, i) => `https://img.test/${i + 1}.png`);
    site.serve(1400373, { ...DESIGN, images: seven });

    await app.attachDesignPage(id, SEED_STARTER);

    const state = await scene.waitFor((s) => isFetched(s));
    expect(slides(state)!.filter((s: { type: string }) => s.type === "image")).toEqual(seven.slice(0, 5).map((url) => ({ type: "image", url })));
    await fetchedOnControlPage();
    expect(await controlDesignPage()).toMatchObject({ imageCount: 5 });
  });

  it("a failed fetch leaves a link-only Design Page; the error shows only on the Control Page", async () => {
    const { id, scene } = await printing();
    site.serve(1400373, "fails");

    await app.attachDesignPage(id, SEED_STARTER);

    const failed = await failedOnControlPage();
    const page = failed.printers[0]!.designPage as any;
    expect(page.error).toEqual({ code: "error.designPageFetchFailed", params: { detail: "HTTP 503" } });
    expect(page.title).toBeNull();
    const state = scene.latest;
    // Its short URL on stream is still the site's, as if it had been fetched.
    expect(qrSlide(state)).toMatchObject({ url: SEED_STARTER, onAirUrl: "designs.test/1400373" });
    expect(isFetched(state)).toBe(false);
    expect(state.middlePanel).toEqual(QR_ONLY);
    expect(state.printJobName).toBe("seed starter");
    // Nothing about the failure reaches the Scene.
    expect(JSON.stringify(scene.events)).not.toMatch(/503|fail|error/i);
  });

  it("Retry re-fetches; on success the Slideshow appears live", async () => {
    const { id, scene } = await printing();
    site.serve(1400373, "fails");
    await app.attachDesignPage(id, SEED_STARTER);
    await failedOnControlPage();

    site.serve(1400373, DESIGN);
    const res = await app.retryDesignPage(id);

    expect(res.status).toBe(200);
    const state = await scene.waitFor((s) => isFetched(s));
    expect(qrSlide(state)).toMatchObject({ url: SEED_STARTER });
    expect(isFetched(state)).toBe(true);
    expect(slides(state)!.at(-1)).toEqual(QR);
    await fetchedOnControlPage();
    expect(site.requests).toHaveLength(2);
  });

  it("Retry re-fetches the last finished Print Job's Design Page shown on Printer idle after a cancelled Print Job", async () => {
    const { id, scene } = await printing();
    site.serve(1400373, "fails");
    await app.attachDesignPage(id, SEED_STARTER);
    await failedOnControlPage();
    await printer.report({ gcode_state: "FINISH", mc_percent: 100 });
    await scene.waitFor((s) => s.card === "done");
    await printer.report({ gcode_state: "RUNNING", subtask_name: "cube", mc_percent: 1 });
    await scene.waitFor((s) => s.printJobName === "cube");
    await printer.report({ gcode_state: "IDLE" });
    await scene.waitFor((s) => s.card === "idle" && qrSlide(s)?.url === SEED_STARTER);
    expect(await controlDesignPage()).toMatchObject({ url: SEED_STARTER, fetch: "failed" });

    site.serve(1400373, DESIGN);
    expect((await app.retryDesignPage(id)).status).toBe(200);

    const idle = await scene.waitFor((s) => isFetched(s));
    expect(idle).toMatchObject({ card: "idle", printJobName: "seed starter" });
    expect(qrSlide(idle)?.url).toBe(SEED_STARTER);
  });

  it("after a restart, Retry fetches a Design Page whose fetch never succeeded", async () => {
    const { id, scene } = await printing();
    site.serve(1400373, "fails");
    await app.attachDesignPage(id, SEED_STARTER);
    await failedOnControlPage();
    await printer.report({ gcode_state: "FINISH", mc_percent: 100 });
    await scene.waitFor((s) => s.card === "done");
    await app.stop();
    app = await start(app.configDir);
    const restarted = app.sceneStates(id);
    await restarted.waitFor((s) => s.card === "idle");
    expect(await controlDesignPage()).toMatchObject({ url: SEED_STARTER, fetch: "failed" });

    site.serve(1400373, DESIGN);
    expect((await app.retryDesignPage(id)).status).toBe(200);

    expect(isFetched(await restarted.waitFor((s) => isFetched(s)))).toBe(true);
  });

  it("Retry with nothing failed to retry is refused", async () => {
    const { id } = await printing();
    site.serve(1400373, DESIGN);

    expect((await app.retryDesignPage(id)).status).toBe(409);
    await app.attachDesignPage(id, SEED_STARTER);
    await fetchedOnControlPage();
    expect((await app.retryDesignPage(id)).status).toBe(409);
    expect((await app.retryDesignPage("nope")).status).toBe(404);
  });

  it.each([
    ["a MakerWorld Design Page", "https://makerworld.com/en/models/1400373-seed-starter", "makerworld.com/models/1400373"],
    ["a Thingiverse Design Page", "https://www.thingiverse.com/thing:763622/files", "thingiverse.com/thing:763622"],
    ["a site no source knows", "https://cults3d.com/en/3d-model/art/cube", "cults3d.com/en/3d-model/art/cube"],
    ["a stand-in site URL that isn't a Design Page", "https://designs.test/about", "designs.test/about"],
  ])("%s is not fetched and stays link only, with no error or Retry", async (_, url, shortUrl) => {
    const { id, scene } = await printing();

    await app.attachDesignPage(id, url);

    const state = await scene.waitFor((s) => !!qrSlide(s));
    expect(qrSlide(state)).toMatchObject({ url, onAirUrl: shortUrl });
    expect(isFetched(state)).toBe(false);
    expect(state.middlePanel).toEqual(QR_ONLY);
    expect(await controlDesignPage()).toMatchObject({ url, fetch: "not-fetched", error: null });
    expect((await app.retryDesignPage(id)).status).toBe(409);
    expect(site.requests).toEqual([]);
  });

  it("Design Page pasted for the next Print Job is fetched on paste; its Slideshow shows when the Print Job starts", async () => {
    printer = await FakePrinter.start({ serial: X1C.serial, accessCode: X1C.accessCode });
    site = new StandInDesignSite();
    site.serve(1400373, DESIGN);
    app = await start();
    const { id } = await app.addPrinter(X1C);
    const scene = app.sceneStates(id);
    await printer.report({ gcode_state: "IDLE" });
    await scene.waitFor((s) => s.card === "idle");

    await app.attachDesignPage(id, SEED_STARTER);
    const held = await app.controlStates().waitFor((c) => (c.printers[0]!.nextDesignPage as any)?.fetch === "fetched");
    expect(held.printers[0]!.nextDesignPage).toMatchObject({ title: "Self Watering Seed Starter", imageCount: 3 });
    expect(scene.latest.middlePanel.type).toBe("print-job-name");

    await printer.report({ gcode_state: "RUNNING", subtask_name: "seed starter", mc_percent: 1 });
    const started = await scene.waitFor((s) => s.printJobName === "seed starter");
    expect(slides(started)!.at(-1)).toEqual(QR);
    expect(site.requests).toHaveLength(1);
  });

  it("the finished Print Job's Slideshow stays on Done! and Printer idle, also after a restart, without fetching again", async () => {
    const { id, scene } = await printing();
    site.serve(1400373, DESIGN);
    await app.attachDesignPage(id, SEED_STARTER);
    await scene.waitFor((s) => isFetched(s));

    await printer.report({ gcode_state: "FINISH", mc_percent: 100 });
    const done = await scene.waitFor((s) => s.card === "done");
    expect(slides(done)!.at(-1)).toEqual(QR);
    await app.stop();

    app = await start(app.configDir);
    const idle = await app.sceneStates(id).waitFor((s) => s.card === "idle");
    expect(qrSlide(idle)).toMatchObject({ url: SEED_STARTER });
    expect(isFetched(idle)).toBe(true);
    expect(slides(idle)!.at(-2)).toMatchObject({ type: "title", designer: "Meyui" });
    expect(site.requests).toHaveLength(1);
  });

  it("a fetch finishing after the Design Page was replaced doesn't bring the old one back", async () => {
    const { id, scene } = await printing();
    site.serve(1400373, DESIGN, 100);

    await app.attachDesignPage(id, SEED_STARTER);
    await app.attachDesignPage(id, "https://example.org/other");
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(site.requests).toEqual(["1400373"]);

    expect(qrSlide(scene.latest)).toMatchObject({ url: "https://example.org/other" });
    expect(isFetched(scene.latest)).toBe(false);
    expect(scene.latest.middlePanel).toEqual(QR_ONLY);
    expect(await controlDesignPage()).toMatchObject({ url: "https://example.org/other", fetch: "not-fetched" });
  });
});
