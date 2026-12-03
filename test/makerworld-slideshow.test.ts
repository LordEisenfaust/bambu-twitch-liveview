import { afterEach, describe, expect, it } from "vitest";
import { FakePrinter } from "./support/fake-printer.ts";
import { FakeDesignPageSite, RECORDED, html, json } from "./support/fake-design-page-site.ts";
import { startTestApp, type TestApp } from "./support/test-app.ts";

const X1C = { name: "X1C", ip: "127.0.0.1", serial: "00M09A350100123", accessCode: "31415926" };
/** A popular public Design; the fixtures were recorded from it. */
const SEED_STARTER = "https://makerworld.com/en/models/1400373-self-watering-seed-starter-with-modular-grow-kit#profileId-1452154";
const IMG = "https://makerworld.bblmw.com/makerworld/model/US300293b2858c3b/design/";
/** The Design's images as MakerWorld lists them: the cover first, then the design pictures. */
const IMAGES = [
  "2025-05-11_9f4182f5c66a7.png",
  "2025-05-09_c745a934ae3898.png",
  "2025-05-09_ef8f155c53987.png",
  "2025-05-09_2696cc1c0a30a8.png",
  "2025-05-09_108c82708c5498.png",
  "2025-05-09_a1b5e0355256f.gif",
  "2025-05-09_b29d8e9717d94.png",
  "2025-05-09_12f1a83de5939.png",
  "2025-05-09_9ba069eab444c.png",
  "2025-05-09_2721a5e9da2a7.png",
  "2025-05-09_cf9bc9088702a8.png",
  "2025-05-09_486cb0f8179dc.png",
  "2025-05-09_f33b770d889038.png",
  "2025-05-09_36610fc3509ec8.png",
].map((file) => IMG + file);
const STATS = {
  type: "stats",
  stats: [
    { kind: "likes", count: 13979 },
    { kind: "downloads", count: 17569 },
    { kind: "makes", count: 11220 },
  ],
};

describe("MakerWorld Slideshow", () => {
  let printer: FakePrinter;
  let site: FakeDesignPageSite;
  let app: TestApp;

  afterEach(async () => {
    await app?.dispose();
    await site?.stop();
    await printer?.stop();
  });

  async function printing(name = "seed starter") {
    printer = await FakePrinter.start({ serial: X1C.serial, accessCode: X1C.accessCode });
    site = await FakeDesignPageSite.start();
    app = await startTestApp({ printerMqttPort: printer.port, designPageSite: site });
    const { id } = await app.addPrinter(X1C);
    const scene = app.sceneStates(id);
    await scene.waitFor((s) => s.connection === "online");
    await printer.report({ gcode_state: "RUNNING", subtask_name: name, mc_percent: 10 });
    await scene.waitFor((s) => s.printJobName === name);
    return { id, scene };
  }

  const controlDesignPage = async (): Promise<any> => (await app.listPrinters())[0]!.designPage;
  const fetchedOnControlPage = async () => {
    const control = app.controlStates();
    return control.waitFor((c) => (c.printers[0]!.designPage as any)?.fetch === "fetched");
  };

  it("a pasted MakerWorld URL is fetched from the design endpoint once; the Scene shows the Slideshow", async () => {
    const { id, scene } = await printing();
    site.serve(1400373, { endpoint: json(RECORDED.designEndpoint1400373) });

    await app.attachDesignPage(id, SEED_STARTER);

    const state = await scene.waitFor((s) => s.slideshow !== null);
    expect(state.designPage).toMatchObject({ status: "fetched", url: SEED_STARTER, shortUrl: "makerworld.com/models/1400373" });
    expect(state.slideshow.slides).toEqual([
      ...IMAGES.map((url) => ({ type: "image", url })),
      { type: "title", title: "Self Watering Seed Starter with Modular Grow Kit", designer: "Meyui", site: "MakerWorld" },
      STATS,
    ]);
    expect(site.requests).toEqual(["/api/v1/design-service/design/1400373"]);
  });

  it("when the design endpoint is blocked, the JSON in the Design Page is the fallback", async () => {
    const { id, scene } = await printing();
    site.serve(1400373, { page: html(RECORDED.designPage1400373) });

    await app.attachDesignPage(id, SEED_STARTER);

    const state = await scene.waitFor((s) => s.slideshow !== null);
    // The page was recorded in German: MakerWorld serves the title in the page's language.
    expect(state.slideshow.slides).toEqual([
      ...IMAGES.map((url) => ({ type: "image", url })),
      { type: "title", title: "Selbstbewässerndes Saatgutstarter-Set mit modularem Anzucht-Kit", designer: "Meyui", site: "MakerWorld" },
      STATS,
    ]);
    expect(site.requests).toEqual(["/api/v1/design-service/design/1400373", "/en/models/1400373"]);
  });

  it("the Control Page shows the fetched title and image count", async () => {
    const { id } = await printing();
    site.serve(1400373, { endpoint: json(RECORDED.designEndpoint1400373) });

    await app.attachDesignPage(id, SEED_STARTER);

    await fetchedOnControlPage();
    expect(await controlDesignPage()).toMatchObject({
      url: SEED_STARTER,
      fetch: "fetched",
      error: null,
      title: "Self Watering Seed Starter with Modular Grow Kit",
      imageCount: 14,
    });
  });

  it("a failed fetch leaves a link-only Design Page; the error shows only on the Control Page", async () => {
    const { id, scene } = await printing();
    // Unset: Cloudflare blocks both the design endpoint and the Design Page.
    site.serve(1400373, {});

    await app.attachDesignPage(id, SEED_STARTER);

    const control = app.controlStates();
    const failed = await control.waitFor((c) => (c.printers[0]!.designPage as any)?.fetch === "failed");
    const page = failed.printers[0]!.designPage as any;
    const blocked = { code: "error.blockedByCloudflare", params: { status: 403 } };
    expect(page.error).toEqual({ code: "error.makerWorldFetchFailed", params: { endpoint: blocked, page: blocked } });
    expect(page.title).toBeNull();
    expect(site.requests).toEqual(["/api/v1/design-service/design/1400373", "/en/models/1400373"]);
    const state = scene.latest;
    // Its short URL on stream is still MakerWorld's, as if it had been fetched.
    expect(state.designPage).toMatchObject({ status: "link-only", url: SEED_STARTER, shortUrl: "makerworld.com/models/1400373" });
    expect(state.slideshow).toBeNull();
    expect(state.printJobName).toBe("seed starter");
    // Nothing about the failure reaches the Scene.
    expect(JSON.stringify(scene.events)).not.toMatch(/403|fail|error/i);
  });

  it("Retry re-fetches; on success the Slideshow appears live", async () => {
    const { id, scene } = await printing();
    site.serve(1400373, {});
    await app.attachDesignPage(id, SEED_STARTER);
    await app.controlStates().waitFor((c) => (c.printers[0]!.designPage as any)?.fetch === "failed");

    site.serve(1400373, { endpoint: json(RECORDED.designEndpoint1400373) });
    const res = await app.retryDesignPage(id);

    expect(res.status).toBe(200);
    const state = await scene.waitFor((s) => s.slideshow !== null);
    expect(state.designPage).toMatchObject({ status: "fetched", url: SEED_STARTER });
    expect(state.slideshow.slides.at(-1)).toEqual(STATS);
    await fetchedOnControlPage();
    expect(site.requests.filter((p) => p.startsWith("/api/"))).toHaveLength(2);
  });

  it("Retry re-fetches the last finished Print Job's Design Page shown on Printer idle after a cancelled Print Job", async () => {
    const { id, scene } = await printing();
    site.serve(1400373, {});
    await app.attachDesignPage(id, SEED_STARTER);
    await app.controlStates().waitFor((c) => (c.printers[0]!.designPage as any)?.fetch === "failed");
    await printer.report({ gcode_state: "FINISH", mc_percent: 100 });
    await scene.waitFor((s) => s.card === "done");
    await printer.report({ gcode_state: "RUNNING", subtask_name: "cube", mc_percent: 1 });
    await scene.waitFor((s) => s.printJobName === "cube");
    await printer.report({ gcode_state: "IDLE" });
    await scene.waitFor((s) => s.card === "idle" && s.designPage?.url === SEED_STARTER);
    expect(await controlDesignPage()).toMatchObject({ url: SEED_STARTER, fetch: "failed" });

    site.serve(1400373, { endpoint: json(RECORDED.designEndpoint1400373) });
    expect((await app.retryDesignPage(id)).status).toBe(200);

    const idle = await scene.waitFor((s) => s.slideshow !== null);
    expect(idle).toMatchObject({ card: "idle", printJobName: "seed starter", designPage: { status: "fetched", url: SEED_STARTER } });
  });

  it("after a restart, Retry fetches a Design Page whose fetch never succeeded", async () => {
    const { id, scene } = await printing();
    site.serve(1400373, {});
    await app.attachDesignPage(id, SEED_STARTER);
    await app.controlStates().waitFor((c) => (c.printers[0]!.designPage as any)?.fetch === "failed");
    await printer.report({ gcode_state: "FINISH", mc_percent: 100 });
    await scene.waitFor((s) => s.card === "done");
    await app.stop();
    app = await startTestApp({ printerMqttPort: printer.port, configDir: app.configDir, designPageSite: site });
    const restarted = app.sceneStates(id);
    await restarted.waitFor((s) => s.card === "idle");
    expect(await controlDesignPage()).toMatchObject({ url: SEED_STARTER, fetch: "failed" });

    site.serve(1400373, { endpoint: json(RECORDED.designEndpoint1400373) });
    expect((await app.retryDesignPage(id)).status).toBe(200);

    expect((await restarted.waitFor((s) => s.slideshow !== null)).designPage).toMatchObject({ status: "fetched" });
  });

  it("Retry with nothing failed to retry is refused", async () => {
    const { id } = await printing();
    site.serve(1400373, { endpoint: json(RECORDED.designEndpoint1400373) });

    expect((await app.retryDesignPage(id)).status).toBe(409);
    await app.attachDesignPage(id, SEED_STARTER);
    await fetchedOnControlPage();
    expect((await app.retryDesignPage(id)).status).toBe(409);
    expect((await app.retryDesignPage("nope")).status).toBe(404);
  });

  it.each(["https://www.printables.com/model/3161-cube", "https://makerworld.com/en/makerlab", "https://example.org/models/1400373"])(
    "a non-MakerWorld or non-Design URL (%s) is not fetched and stays link only",
    async (url) => {
      const { id, scene } = await printing();

      await app.attachDesignPage(id, url);

      const state = await scene.waitFor((s) => !!s.designPage);
      expect(state.designPage).toMatchObject({ status: "link-only", url });
      expect(state.slideshow).toBeNull();
      expect(await controlDesignPage()).toMatchObject({ url, fetch: "not-fetched", error: null });
      expect((await app.retryDesignPage(id)).status).toBe(409);
      expect(site.requests).toEqual([]);
    },
  );

  it("Design Page pasted for the next Print Job is fetched on paste; its Slideshow shows when the Print Job starts", async () => {
    printer = await FakePrinter.start({ serial: X1C.serial, accessCode: X1C.accessCode });
    site = await FakeDesignPageSite.start();
    site.serve(1400373, { endpoint: json(RECORDED.designEndpoint1400373) });
    app = await startTestApp({ printerMqttPort: printer.port, designPageSite: site });
    const { id } = await app.addPrinter(X1C);
    const scene = app.sceneStates(id);
    await printer.report({ gcode_state: "IDLE" });
    await scene.waitFor((s) => s.card === "idle");

    await app.attachDesignPage(id, SEED_STARTER);
    const control = app.controlStates();
    const held = await control.waitFor((c) => (c.printers[0]!.nextDesignPage as any)?.fetch === "fetched");
    expect(held.printers[0]!.nextDesignPage).toMatchObject({ title: "Self Watering Seed Starter with Modular Grow Kit", imageCount: 14 });
    expect(scene.latest.slideshow).toBeNull();

    await printer.report({ gcode_state: "RUNNING", subtask_name: "seed starter", mc_percent: 1 });
    const started = await scene.waitFor((s) => s.printJobName === "seed starter");
    expect(started.slideshow.slides.at(-1)).toEqual(STATS);
    expect(site.requests).toHaveLength(1);
  });

  it("the finished Print Job's Slideshow stays on Done! and Printer idle, also after a restart, without fetching again", async () => {
    const { id, scene } = await printing();
    site.serve(1400373, { endpoint: json(RECORDED.designEndpoint1400373) });
    await app.attachDesignPage(id, SEED_STARTER);
    await scene.waitFor((s) => s.slideshow !== null);

    await printer.report({ gcode_state: "FINISH", mc_percent: 100 });
    const done = await scene.waitFor((s) => s.card === "done");
    expect(done.slideshow.slides.at(-1)).toEqual(STATS);
    await app.stop();

    app = await startTestApp({ printerMqttPort: printer.port, configDir: app.configDir, designPageSite: site });
    const idle = await app.sceneStates(id).waitFor((s) => s.card === "idle");
    expect(idle.designPage).toMatchObject({ status: "fetched", url: SEED_STARTER });
    expect(idle.slideshow.slides.at(-2)).toMatchObject({ type: "title", designer: "Meyui" });
    expect(site.requests).toHaveLength(1);
  });

  it("a fetch finishing after the Design Page was replaced doesn't bring the old one back", async () => {
    const { id, scene } = await printing();
    site.serve(1400373, { endpoint: json(RECORDED.designEndpoint1400373) });

    await app.attachDesignPage(id, SEED_STARTER);
    await app.attachDesignPage(id, "https://example.org/other");
    await new Promise((resolve) => setTimeout(resolve, 200));

    expect(scene.latest.designPage).toMatchObject({ status: "link-only", url: "https://example.org/other" });
    expect(scene.latest.slideshow).toBeNull();
    expect(await controlDesignPage()).toMatchObject({ url: "https://example.org/other", fetch: "not-fetched" });
  });
});
