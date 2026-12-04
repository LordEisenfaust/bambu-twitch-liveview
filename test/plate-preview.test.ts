import { afterEach, describe, expect, it } from "vitest";
import { png, pngSize, zip } from "./support/fake-ftps.ts";
import { FakePrinter } from "./support/fake-printer.ts";
import { STAND_IN_SITE, StandInDesignSite, standInUrl } from "./support/stand-in-design-site.ts";
import { startTestApp, type TestApp } from "./support/test-app.ts";
import { isFetched, platePreview, qrSlide, slides } from "./support/scene.ts";

const X1C = { name: "X1C", ip: "127.0.0.1", serial: "00M09A350100123", accessCode: "31415926" };
// Stand-ins for PNG files; the app passes the bytes through unchanged.
const PLATE_1_PNG = Buffer.from("\x89PNG plate 1 preview", "latin1");
const PLATE_2_PNG = Buffer.from("\x89PNG plate 2 preview", "latin1");

describe("Plate preview fallback", () => {
  let printer: FakePrinter;
  let app: TestApp;

  afterEach(async () => {
    await app?.dispose();
    await printer?.stop();
  });

  async function onlineScene(site?: StandInDesignSite) {
    printer = await FakePrinter.start({ serial: X1C.serial, accessCode: X1C.accessCode });
    app = await startTestApp({ printerMqttPort: printer.port, printerFtpsPort: printer.ftpsPort, extraDesignPageSources: site ? [site.source] : [] });
    const { id } = await app.addPrinter(X1C);
    const scene = app.sceneStates(id);
    await scene.waitFor((s) => s.connection === "online");
    return { id, scene };
  }

  async function image(path: string | null) {
    const res = await fetch(`${app.url}${path}`);
    return { status: res.status, type: res.headers.get("content-type"), body: Buffer.from(await res.arrayBuffer()) };
  }

  it("no Slideshow → the middle panel shows the current plate's preview from the print file, next to the Print Job name", async () => {
    const { scene } = await onlineScene();
    printer.files.set(
      "/cache/benchy.gcode.3mf",
      zip({ "Metadata/plate_1.png": PLATE_1_PNG, "Metadata/plate_2.png": PLATE_2_PNG, "3D/3dmodel.model": "<model/>" }),
    );

    await printer.report({ gcode_state: "RUNNING", subtask_name: "benchy", gcode_file: "/data/Metadata/plate_2.gcode", mc_percent: 1 });

    const state = await scene.waitFor((s) => !!platePreview(s));
    expect(state.middlePanel.type).toBe("plate-preview");
    expect(state.printJobName).toBe("benchy");
    expect(await image(platePreview(state))).toEqual({ status: 200, type: "image/png", body: PLATE_2_PNG });
  });

  it("a Link-only Design Page → the Slideshow shows its QR code first, then the Plate preview", async () => {
    const { id, scene } = await onlineScene();
    printer.files.set("/cache/benchy.gcode.3mf", zip({ "Metadata/plate_1.png": PLATE_1_PNG }));
    await printer.report({ gcode_state: "RUNNING", subtask_name: "benchy", mc_percent: 1 });
    await scene.waitFor((s) => !!platePreview(s));

    await app.attachDesignPage(id, "https://makerworld.com/en/models/1400373-seed-starter");

    const state = await scene.waitFor((s) => !!qrSlide(s));
    expect(slides(state)).toEqual([expect.objectContaining({ type: "qr" }), { type: "plate-preview", url: platePreview(state) }]);
    expect(await image(platePreview(state))).toEqual({ status: 200, type: "image/png", body: PLATE_1_PNG });
  });

  it("a fetched Design Page → the Slideshow shows its first 5 images, title, QR code, then the Plate preview", async () => {
    const site = new StandInDesignSite();
    const images = Array.from({ length: 7 }, (_, i) => `https://img.test/${i + 1}.png`);
    site.serve(1400373, { title: "Seed Starter", designer: "Meyui", images });
    const { id, scene } = await onlineScene(site);
    printer.files.set("/cache/benchy.gcode.3mf", zip({ "Metadata/plate_1.png": PLATE_1_PNG }));
    await printer.report({ gcode_state: "RUNNING", subtask_name: "benchy", mc_percent: 1 });
    await scene.waitFor((s) => !!platePreview(s));

    await app.attachDesignPage(id, standInUrl(1400373));

    const state = await scene.waitFor((s) => isFetched(s));
    expect(slides(state)!).toEqual([
      ...images.slice(0, 5).map((url) => ({ type: "image", url })),
      { type: "title", title: "Seed Starter", designer: "Meyui", site: STAND_IN_SITE },
      expect.objectContaining({ type: "qr" }),
      { type: "plate-preview", url: platePreview(state) },
    ]);
  });

  it("a fetched Design Page's Plate preview read later joins the end of its Slideshow", async () => {
    const site = new StandInDesignSite();
    site.serve(1400373, { title: "Seed Starter", designer: "Meyui", images: ["https://img.test/cover.png"] });
    const { id, scene } = await onlineScene(site);
    const release = printer.holdDownloads();
    printer.files.set("/cache/benchy.gcode.3mf", zip({ "Metadata/plate_1.png": PLATE_1_PNG }));
    await printer.report({ gcode_state: "RUNNING", subtask_name: "benchy", mc_percent: 1 });
    await scene.waitFor((s) => s.printJobName === "benchy");

    await app.attachDesignPage(id, standInUrl(1400373));
    const fetched = await scene.waitFor((s) => isFetched(s));
    expect(slides(fetched)!.map((s: { type: string }) => s.type)).toEqual(["image", "title", "qr"]);

    release();
    const later = await scene.waitFor((s) => !!platePreview(s));
    expect(slides(later)!.at(-1)).toEqual({ type: "plate-preview", url: platePreview(later) });
  });

  it("the preview is cropped to what's visible on the plate, plus a margin of about 5 %", async () => {
    const { scene } = await onlineScene();
    // Like a slicer's render: a transparent plate with what's printed off-centre, at x 120–159 and y 50–69.
    const plate = png(200, 100, (x, y) => (x >= 120 && x < 160 && y >= 50 && y < 70 ? [20, 110, 60, 255] : [0, 0, 0, 0]));
    printer.files.set("/cache/benchy.gcode.3mf", zip({ "Metadata/plate_1.png": plate }));

    await printer.report({ gcode_state: "RUNNING", subtask_name: "benchy", mc_percent: 1 });

    const state = await scene.waitFor((s) => !!platePreview(s));
    const served = await image(platePreview(state));
    expect(served.type).toBe("image/png");
    // 40 × 20 visible, plus 2 px (5 % of 40) on every side.
    expect(pngSize(served.body)).toEqual({ width: 44, height: 24 });
  });

  it("a preview with nothing visible is served as it is", async () => {
    const { scene } = await onlineScene();
    const empty = png(20, 10, () => [0, 0, 0, 0]);
    printer.files.set("/cache/benchy.gcode.3mf", zip({ "Metadata/plate_1.png": empty }));

    await printer.report({ gcode_state: "RUNNING", subtask_name: "benchy", mc_percent: 1 });

    const state = await scene.waitFor((s) => !!platePreview(s));
    expect((await image(platePreview(state))).body).toEqual(empty);
  });

  it("the preview is read once per Print Job: progress reports don't read it again, the next Print Job does", async () => {
    const { scene } = await onlineScene();
    printer.files.set("/cache/benchy.gcode.3mf", zip({ "Metadata/plate_1.png": PLATE_1_PNG }));
    printer.files.set("/cache/cube.gcode.3mf", zip({ "Metadata/plate_1.png": PLATE_2_PNG }));
    await printer.report({ gcode_state: "RUNNING", subtask_name: "benchy", gcode_file: "/data/Metadata/plate_1.gcode", mc_percent: 1 });
    const first = await scene.waitFor((s) => !!platePreview(s));

    for (const percent of [20, 40, 60]) await printer.report({ mc_percent: percent });
    const later = await scene.waitFor((s) => s.progress?.percent === 60);
    expect(platePreview(later)).toBe(platePreview(first));
    expect(printer.downloads).toEqual(["/cache/benchy.gcode.3mf"]);

    await printer.report({ gcode_state: "FINISH", mc_percent: 100 });
    await scene.waitFor((s) => s.card === "done");
    await printer.report({ gcode_state: "RUNNING", subtask_name: "cube", mc_percent: 1 });
    const next = await scene.waitFor((s) => s.printJobName === "cube" && !!platePreview(s));

    expect(platePreview(next)).not.toBe(platePreview(first));
    expect((await image(platePreview(next))).body).toEqual(PLATE_2_PNG);
    expect(printer.downloads).toEqual(["/cache/benchy.gcode.3mf", "/cache/cube.gcode.3mf"]);
  });

  it("a stale Print Job name at PREPARE: the preview is read again once the real name arrives", async () => {
    const { scene } = await onlineScene();
    printer.files.set("/cache/benchy.gcode.3mf", zip({ "Metadata/plate_1.png": PLATE_1_PNG }));

    await printer.report({ gcode_state: "PREPARE", subtask_name: "old cube", mc_percent: 0 });
    await scene.waitFor((s) => s.printJobName === "old cube");
    await printer.report({ gcode_state: "RUNNING", subtask_name: "benchy", mc_percent: 1 });

    const state = await scene.waitFor((s) => !!platePreview(s));
    expect(state.printJobName).toBe("benchy");
    expect((await image(platePreview(state))).body).toEqual(PLATE_1_PNG);
  });

  it("Printer idle after a cancelled Print Job shows the last finished Print Job throughout: its name, plate preview and Design Page", async () => {
    const { id, scene } = await onlineScene();
    printer.files.set("/cache/benchy.gcode.3mf", zip({ "Metadata/plate_1.png": PLATE_1_PNG }));
    printer.files.set("/cache/cube.gcode.3mf", zip({ "Metadata/plate_1.png": PLATE_2_PNG }));
    await printer.report({ gcode_state: "RUNNING", subtask_name: "benchy", mc_percent: 1 });
    await app.attachDesignPage(id, "https://example.org/benchy");
    await scene.waitFor((s) => !!platePreview(s) && !!qrSlide(s));
    await printer.report({ gcode_state: "FINISH", mc_percent: 100 });
    await scene.waitFor((s) => s.card === "done");
    await printer.report({ gcode_state: "RUNNING", subtask_name: "cube", mc_percent: 1 });
    await app.attachDesignPage(id, "https://example.org/cube");
    const cube = await scene.waitFor((s) => s.printJobName === "cube" && !!platePreview(s) && qrSlide(s)?.url === "https://example.org/cube");
    expect((await image(platePreview(cube))).body).toEqual(PLATE_2_PNG);

    await printer.report({ gcode_state: "IDLE" });

    const idle = await scene.waitFor((s) => s.card === "idle");
    expect(idle.printJobName).toBe("benchy");
    expect(qrSlide(idle)?.url).toBe("https://example.org/benchy");
    expect((await image(platePreview(idle))).body).toEqual(PLATE_1_PNG);
  });

  it("the previous Print Job's preview goes when a new Print Job starts whose preview can't be read", async () => {
    const { scene } = await onlineScene();
    printer.files.set("/cache/benchy.gcode.3mf", zip({ "Metadata/plate_1.png": PLATE_1_PNG }));
    await printer.report({ gcode_state: "RUNNING", subtask_name: "benchy", mc_percent: 1 });
    await scene.waitFor((s) => !!platePreview(s));

    await printer.report({ gcode_state: "IDLE" });
    await printer.report({ gcode_state: "RUNNING", subtask_name: "no file", mc_percent: 1 });

    const next = await scene.waitFor((s) => s.printJobName === "no file");
    expect(platePreview(next)).toBeNull();
  });

  describe("preview can't be read → the panel shows the Print Job name only, and nothing about it on stream", () => {
    async function printWithoutPreview(scene: Awaited<ReturnType<typeof onlineScene>>["scene"]) {
      await printer.report({ gcode_state: "RUNNING", subtask_name: "benchy", mc_percent: 1 });
      await scene.waitFor((s) => s.printJobName === "benchy");
      // The read is over once the Printer was asked for the file (or refused the login) and a report later arrives.
      await new Promise((resolve) => setTimeout(resolve, 300));
      await printer.report({ mc_percent: 2 });
      return scene.waitFor((s) => s.progress?.percent === 2);
    }

    function expectNameOnly(state: any) {
      expect(state.middlePanel).toEqual({ type: "print-job-name", name: "benchy" });
      expect(state.printJobName).toBe("benchy");
      expect(state.card).toBeNull();
      expect(JSON.stringify(state)).not.toMatch(/ftp|preview.*(error|fail)|can't|550|refused/i);
    }

    it("print file without a plate preview", async () => {
      const { scene } = await onlineScene();
      printer.files.set("/cache/benchy.gcode.3mf", zip({ "3D/3dmodel.model": "<model/>" }));

      const state = await printWithoutPreview(scene);

      expect(printer.downloads).toContain("/cache/benchy.gcode.3mf");
      expectNameOnly(state);
    });

    it("no print file on the Printer", async () => {
      const { scene } = await onlineScene();

      const state = await printWithoutPreview(scene);

      expect(printer.downloads.length).toBeGreaterThan(0);
      expectNameOnly(state);
    });

    it("FTPS unavailable", async () => {
      printer = await FakePrinter.start({ serial: X1C.serial, accessCode: X1C.accessCode });
      app = await startTestApp({ printerMqttPort: printer.port, printerFtpsPort: 1 });
      const { id } = await app.addPrinter(X1C);
      const scene = app.sceneStates(id);
      await scene.waitFor((s) => s.connection === "online");

      expectNameOnly(await printWithoutPreview(scene));
    });
  });
});
