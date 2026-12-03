// The Scene's middle panel as viewers see it, without a Slideshow: the real
// Scene page in a headless browser.
import { chromium, type Browser } from "playwright";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { png, zip } from "./support/fake-ftps.ts";
import { FakePrinter } from "./support/fake-printer.ts";
import { startTestApp, type TestApp } from "./support/test-app.ts";

const X1C = { name: "X1C", ip: "127.0.0.1", serial: "00M09A350100123", accessCode: "31415926" };

describe("The Scene's middle panel without a Slideshow", () => {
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
});
