// The Language as the streamer and the viewers see it: the real Control Page and
// Scene pages in a headless browser.
import { copyFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type Page } from "playwright";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { FakeDesignPageSite, RECORDED, json } from "./support/fake-design-page-site.ts";
import { FakePrinter } from "./support/fake-printer.ts";
import { startTestApp, type TestApp } from "./support/test-app.ts";

const X1C = { name: "X1C", ip: "127.0.0.1", serial: "00M09A350100123", accessCode: "31415926" };
const LANGUAGES = fileURLToPath(new URL("../src/pages/languages/", import.meta.url));

describe("The Language on the pages", () => {
  let browser: Browser;
  let app: TestApp | undefined;
  let printer: FakePrinter | undefined;
  let languagesDir: string | undefined;

  beforeAll(async () => {
    browser = await chromium.launch();
  });
  afterAll(() => browser?.close());
  afterEach(async () => {
    await app?.dispose();
    await printer?.stop();
    if (languagesDir) await rm(languagesDir, { recursive: true, force: true });
    app = printer = languagesDir = undefined;
  });

  async function open(url: string): Promise<Page> {
    const context = await browser.newContext({ timezoneId: "UTC" });
    const page = await context.newPage();
    await page.goto(url);
    return page;
  }

  /** The app's own Language files plus extra ones. */
  async function languagesWith(files: Record<string, unknown>): Promise<string> {
    languagesDir = await mkdtemp(join(tmpdir(), "btl-languages-"));
    for (const code of ["en", "de"]) await copyFile(join(LANGUAGES, `${code}.json`), join(languagesDir, `${code}.json`));
    for (const [file, content] of Object.entries(files)) await writeFile(join(languagesDir, file), JSON.stringify(content));
    return languagesDir;
  }

  it("the Control Page starts in English and switches to German in place, keeping what was typed", async () => {
    app = await startTestApp({ printerMqttPort: 1 });
    const page = await open(app.url);
    await expect.poll(() => page.locator("section:has(#add) h2").textContent()).toBe("Add Printer");
    expect(await page.locator("#language option").allTextContents()).toEqual(["Deutsch", "English"]);
    await page.fill("#add input[name=name]", "Half-typed");

    await page.selectOption("#language", "de");

    await expect.poll(() => page.locator("section:has(#add) h2").textContent()).toBe("Drucker hinzufügen");
    expect(await page.inputValue("#add input[name=name]")).toBe("Half-typed");
    expect(await page.getAttribute("html", "lang")).toBe("de");
    expect(await page.locator("#add .hint").innerHTML()).toBe(
      "Für die Kamera am Drucker „<strong>LAN Only Liveview</strong>“ einschalten (Einstellungen › Netzwerk).",
    );
  });

  it("an error from the server shows in the chosen Language and re-labels on a switch", async () => {
    app = await startTestApp({ printerMqttPort: 1 });
    await app.addPrinter(X1C);
    const page = await open(app.url);
    const error = page.locator("#printers .error");
    await expect.poll(() => error.textContent()).toMatch(/^Can't reach the Printer/);

    await app.setLanguage("de");

    await expect.poll(() => error.textContent()).toMatch(/^Drucker nicht erreichbar/);
  });

  it("a failed Design Page fetch is explained in the chosen Language, down to why MakerWorld refused", async () => {
    app = await startTestApp({ printerMqttPort: 1 });
    const { id } = await app.addPrinter(X1C);
    await app.setLanguage("de");
    const page = await open(app.url);

    await app.attachDesignPage(id, "https://makerworld.com/en/models/1400373");

    await expect.poll(() => page.locator(".design-page .error").textContent()).toBe(
      "Konnte nicht geladen werden: MakerWorld-Design-Schnittstelle: HTTP 404; " +
        "Design-Seite: HTTP 403 (von Cloudflare blockiert). Die Scene zeigt nur den Link.",
    );
  });

  it("the Slideshow names its site and labels its stats in the chosen Language; the short URL is the one the server gives", async () => {
    const site = await FakeDesignPageSite.start();
    site.serve(1400373, { endpoint: json(RECORDED.designEndpoint1400373) });
    try {
      app = await startTestApp({ printerMqttPort: 1, designPageSite: site });
      const { id, sceneUrl } = await app.addPrinter(X1C);
      await app.attachDesignPage(id, "https://makerworld.com/en/models/1400373-seed-starter", "scene");
      await app.sceneStates(id).waitFor((s) => s.slideshow !== null);
      await app.setLanguage("de");

      const scene = await open(sceneUrl);

      await expect.poll(() => scene.locator(".slide-source").textContent()).toBe("auf MakerWorld");
      expect(await scene.locator(".stat-label").allTextContents()).toEqual(["Likes", "Downloads", "Mal gedruckt"]);
      expect(await scene.locator("#short-url").textContent()).toBe("makerworld.com/models/1400373");
    } finally {
      await app?.dispose();
      app = undefined;
      await site.stop();
    }
  });

  it("the Control Page's Design Page field invites any site's link, in the chosen Language", async () => {
    app = await startTestApp({ printerMqttPort: 1 });
    await app.addPrinter(X1C);
    await app.setLanguage("de");

    const page = await open(app.url);

    await expect.poll(() => page.getAttribute(".design-page input[name=url]", "placeholder")).toBe("Link zur Design-Seite einfügen");
  });

  it("an incomplete Language shows how much is translated, and English fills its gaps", async () => {
    const dir = await languagesWith({ "fr.json": { name: "Français", format: "fr-FR", texts: { "control.addPrinter": "Ajouter une imprimante" } } });
    app = await startTestApp({ printerMqttPort: 1, languagesDir: dir });
    const page = await open(app.url);

    await expect.poll(() => page.locator("#language option[value=fr]").textContent()).toMatch(/^Français · \d+ %$/);
    await page.selectOption("#language", "fr");

    await expect.poll(() => page.locator("section:has(#add) h2").textContent()).toBe("Ajouter une imprimante");
    expect(await page.locator("#add label span").first().textContent()).toBe("Name");
  });

  it("an open Scene re-labels live when the Language changes", async () => {
    app = await startTestApp({ printerMqttPort: 1 });
    const { sceneUrl } = await app.addPrinter(X1C);
    const scene = await open(sceneUrl);
    await expect.poll(() => scene.locator(".qr-title").textContent()).toBe("Get the Design");

    await app.setLanguage("de");

    await expect.poll(() => scene.locator(".qr-title").textContent()).toBe("Zum Design");
    await expect.poll(() => scene.locator("#empty-title").textContent()).toBe("Keine Verbindung zum Drucker");
  });

  it("the Scene writes times and numbers the way the Language's format does", async () => {
    const dir = await languagesWith({ "en-US.json": { name: "English (US)", format: "en-US", texts: {} } });
    printer = await FakePrinter.start({ serial: X1C.serial, accessCode: X1C.accessCode });
    app = await startTestApp({ printerMqttPort: printer.port, languagesDir: dir });
    const { id, sceneUrl } = await app.addPrinter(X1C);
    const states = app.sceneStates(id);
    await states.waitFor((s) => s.connection === "online");
    await printer.report({ gcode_state: "RUNNING", mc_percent: 40, layer_num: 90, total_layer_num: 225, mc_remaining_time: 30 });
    await states.waitFor((s) => s.progress !== null);
    const scene = await open(sceneUrl);
    // The test clock stands at 20:24 UTC: 30 minutes left finishes at 20:54.
    await expect.poll(() => scene.locator("#finish").textContent()).toBe("20:54");

    await app.setLanguage("en-US");

    await expect.poll(() => scene.locator("#finish").textContent()).toBe("08:54 PM");
  });
});
