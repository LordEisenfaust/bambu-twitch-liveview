// The Scene's middle panel as viewers see it: the real Scene page in a
// headless browser, its timers on a fake clock where slides change.
import { chromium, type Browser, type Page } from "playwright";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { png, zip } from "./support/fake-ftps.ts";
import { FakePrinter } from "./support/fake-printer.ts";
import { StandInDesignSite, standInUrl } from "./support/stand-in-design-site.ts";
import { startTestApp, type TestApp } from "./support/test-app.ts";

const X1C = { name: "X1C", ip: "127.0.0.1", serial: "00M09A350100123", accessCode: "31415926" };
const MAKERWORLD = "https://makerworld.com/en/models/1400373-seed-starter";
const T0 = new Date("2026-12-03T20:00:00Z").getTime();

describe("The Scene's middle panel", () => {
  let browser: Browser;
  let printer: FakePrinter | undefined;
  let app: TestApp | undefined;

  beforeAll(async () => {
    browser = await chromium.launch();
  });
  afterAll(() => browser?.close());
  afterEach(async () => {
    await app?.dispose();
    await printer?.stop();
    app = printer = undefined;
  });

  it("shows only the Plate preview while there is one, and the Print Job name when there is none", async () => {
    printer = await FakePrinter.start({ serial: X1C.serial, accessCode: X1C.accessCode });
    app = await startTestApp({ printerMqttPort: printer.port, printerFtpsPort: printer.ftpsPort });
    const { id, sceneUrl } = await app.addPrinter(X1C);
    const scene = app.sceneStates(id);
    await scene.waitFor((s) => s.connection === "online");
    printer.files.set("/cache/benchy.gcode.3mf", zip({ "Metadata/plate_1.png": png(40, 20, () => [20, 110, 60, 255]) }));
    const page = await (await browser.newContext({ viewport: { width: 1920, height: 1080 } })).newPage();
    await page.goto(sceneUrl);

    await printer.report({ gcode_state: "RUNNING", subtask_name: "benchy", mc_percent: 1 });

    await expect.poll(() => page.locator("#plate-preview").isVisible()).toBe(true);
    expect(await page.locator("#print-job").isVisible()).toBe(false);

    await printer.report({ gcode_state: "IDLE" });
    await printer.report({ gcode_state: "RUNNING", subtask_name: "no file", mc_percent: 1 });

    await expect.poll(() => page.locator("#print-job").textContent()).toBe("no file");
    expect(await page.locator("#print-job").isVisible()).toBe(true);
    expect(await page.locator("#plate-preview").isVisible()).toBe(false);
  });

  async function printing(options: { extraDesignPageSources?: StandInDesignSite["source"][] } = {}) {
    printer = await FakePrinter.start({ serial: X1C.serial, accessCode: X1C.accessCode });
    app = await startTestApp({ printerMqttPort: printer.port, printerFtpsPort: printer.ftpsPort, ...options });
    const { id, sceneUrl } = await app.addPrinter(X1C);
    const scene = app.sceneStates(id);
    await scene.waitFor((s) => s.connection === "online");
    const page = await (await browser.newContext({ viewport: { width: 1920, height: 1080 } })).newPage();
    await page.clock.install({ time: T0 });
    await page.goto(sceneUrl);
    await page.clock.pauseAt(T0 + 1000);
    return { id, scene, page };
  }

  const shownSlide = (page: Page) => page.locator(".slide.on").getAttribute("data-slide");

  it("a Link-only Design Page: the QR code 10 s, then the Plate preview 6 s, in the whole middle; a Plate preview read later joins without restarting", async () => {
    const { id, scene, page } = await printing();
    const release = printer!.holdDownloads();
    printer!.files.set("/cache/benchy.gcode.3mf", zip({ "Metadata/plate_1.png": png(40, 20, () => [20, 110, 60, 255]) }));
    await printer!.report({ gcode_state: "RUNNING", subtask_name: "benchy", mc_percent: 1 });
    await scene.waitFor((s) => s.printJobName === "benchy");

    await app!.attachDesignPage(id, MAKERWORLD);

    await expect.poll(() => shownSlide(page)).toBe("qr");
    expect(await page.locator(".slide.on .qr-code svg").isVisible()).toBe(true);
    expect(await page.locator(".slide.on .short-url").textContent()).toBe("makerworld.com/models/1400373");
    expect(await page.locator("#qr").isVisible()).toBe(false);
    expect(await page.locator("#print-job-panel").isVisible()).toBe(false);
    await page.clock.runFor(8000);
    expect(await shownSlide(page)).toBe("qr");

    release();
    await scene.waitFor((s) => !!s.platePreview);
    await expect.poll(() => page.locator(".slide").count()).toBe(2);
    expect(await shownSlide(page)).toBe("qr");

    await page.clock.runFor(2100);
    expect(await shownSlide(page)).toBe("plate-preview");
    expect(await page.locator(".slide.on img").getAttribute("src")).toBe((scene.latest as any).platePreview);
    await page.clock.runFor(5800);
    expect(await shownSlide(page)).toBe("plate-preview");
    await page.clock.runFor(300);
    expect(await shownSlide(page)).toBe("qr");
  });

  it("a Link-only Design Page without a Plate preview shows its QR code alone, with no Print Job name", async () => {
    const { id, scene, page } = await printing();
    await printer!.report({ gcode_state: "RUNNING", subtask_name: "no file", mc_percent: 1 });
    await scene.waitFor((s) => s.printJobName === "no file");

    await app!.attachDesignPage(id, MAKERWORLD);

    await expect.poll(() => shownSlide(page)).toBe("qr");
    await page.clock.runFor(30_000);
    expect(await shownSlide(page)).toBe("qr");
    expect(await page.locator(".slide").count()).toBe(1);
    expect(await page.locator("#print-job").isVisible()).toBe(false);
    expect(await page.locator("#qr").isVisible()).toBe(false);
  });

  it("a fetched Design Page: its images and title, then its QR code as a slide; no QR card at the bottom", async () => {
    const site = new StandInDesignSite();
    site.serve(1400373, { title: "Seed Starter", designer: "Meyui", images: ["https://img.test/cover.png"] });
    const { id, scene, page } = await printing({ extraDesignPageSources: [site.source] });
    await printer!.report({ gcode_state: "RUNNING", subtask_name: "seed starter", mc_percent: 1 });
    await scene.waitFor((s) => s.printJobName === "seed starter");

    await app!.attachDesignPage(id, standInUrl(1400373));

    await expect.poll(() => shownSlide(page)).toBe("image");
    expect(await page.locator("#qr").count()).toBe(0);
    await page.clock.runFor(6100);
    expect(await shownSlide(page)).toBe("title");
    await page.clock.runFor(6000);
    expect(await shownSlide(page)).toBe("qr");
    expect(await page.locator(".slide.on .short-url").textContent()).toBe("designs.test/1400373");
  });
});
