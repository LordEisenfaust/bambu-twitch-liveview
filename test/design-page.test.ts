import { afterEach, describe, expect, it } from "vitest";
import { FakePrinter } from "./support/fake-printer.ts";
import { startTestApp, type EventStream, type TestApp } from "./support/test-app.ts";
import { isFetched, qrSlide } from "./support/scene.ts";

const X1C = { name: "X1C", ip: "127.0.0.1", serial: "00M09A350100123", accessCode: "31415926" };
const BENCHY = "https://makerworld.com/en/models/123456?from=search#profileId-789";
/** The short URL as the Control Page shows it: what was pasted, without scheme, query or fragment. */
const BENCHY_SHORT = "makerworld.com/en/models/123456";
/** The short URL as the Scene shows it on stream: MakerWorld's, without the language segment. */
const BENCHY_ON_AIR = "makerworld.com/models/123456";

describe("Design Page link and QR code", () => {
  let printer: FakePrinter;
  let app: TestApp;

  afterEach(async () => {
    await app?.dispose();
    await printer?.stop();
  });

  async function onlineScene() {
    printer = await FakePrinter.start({ serial: X1C.serial, accessCode: X1C.accessCode });
    app = await startTestApp({ printerMqttPort: printer.port });
    const { id } = await app.addPrinter(X1C);
    const scene = app.sceneStates(id);
    await scene.waitFor((s) => s.connection === "online");
    return { id, scene };
  }

  async function startPrintJob(scene: EventStream<any>, name: string, percent = 10) {
    await printer.report({ gcode_state: "RUNNING", subtask_name: name, mc_percent: percent });
    return scene.waitFor((s) => s.printJobName === name && s.progress?.percent === percent);
  }

  it("Design Page pasted while printing → attaches to the current Print Job; the Scene shows its QR code and short URL", async () => {
    const { id, scene } = await onlineScene();
    await startPrintJob(scene, "benchy");

    const res = await app.attachDesignPage(id, BENCHY);

    expect(res.status).toBe(200);
    const state = await scene.waitFor((s) => !!qrSlide(s));
    expect(qrSlide(state)).toMatchObject({ url: BENCHY, onAirUrl: BENCHY_ON_AIR });
    expect(isFetched(state)).toBe(false);
    expect(qrSlide(state)!.qrSvg).toMatch(/^<svg[\s\S]*<\/svg>$/);
    const [control] = await app.listPrinters();
    expect(control!.designPage).toMatchObject({ url: BENCHY, shortUrl: BENCHY_SHORT });
  });

  it("Design Page pasted while idle → held as next; attaches when the next Print Job starts", async () => {
    const { id, scene } = await onlineScene();
    await printer.report({ gcode_state: "IDLE" });
    await scene.waitFor((s) => s.card === "idle");

    await app.attachDesignPage(id, BENCHY);
    const [held] = await app.listPrinters();
    expect(held!.nextDesignPage).toMatchObject({ url: BENCHY, shortUrl: BENCHY_SHORT });
    expect(held!.designPage).toBeNull();
    expect(qrSlide(scene.latest)).toBeNull();

    const printing = await startPrintJob(scene, "benchy");
    expect(qrSlide(printing)).toMatchObject({ url: BENCHY, onAirUrl: BENCHY_ON_AIR });
    const [attached] = await app.listPrinters();
    expect(attached!.designPage).toMatchObject({ url: BENCHY });
    expect(attached!.nextDesignPage).toBeNull();
  });

  it("a new Print Job clears the previous Print Job's Design Page; the QR code goes", async () => {
    const { id, scene } = await onlineScene();
    await startPrintJob(scene, "benchy");
    await app.attachDesignPage(id, BENCHY);
    await scene.waitFor((s) => !!qrSlide(s));
    await printer.report({ gcode_state: "FINISH", mc_percent: 100 });
    await scene.waitFor((s) => s.card === "done");

    const next = await startPrintJob(scene, "calibration cube", 1);

    expect(qrSlide(next)).toBeNull();
  });

  it("the Print Job name changing while printing starts a new Print Job and clears the Design Page", async () => {
    const { id, scene } = await onlineScene();
    await startPrintJob(scene, "benchy");
    await app.attachDesignPage(id, BENCHY);
    await scene.waitFor((s) => !!qrSlide(s));

    const next = await startPrintJob(scene, "calibration cube", 1);

    expect(qrSlide(next)).toBeNull();
  });

  it("a stale Print Job name at PREPARE settling to the real one as the print starts is the same Print Job; the next Design Page stays", async () => {
    const { id, scene } = await onlineScene();
    await printer.report({ gcode_state: "IDLE", subtask_name: "old benchy" });
    await scene.waitFor((s) => s.card === "idle");
    await app.attachDesignPage(id, BENCHY);

    await printer.report({ gcode_state: "PREPARE", subtask_name: "old benchy", mc_percent: 0 });
    await scene.waitFor((s) => s.card === null && qrSlide(s)?.url === BENCHY);
    await printer.report({ gcode_state: "PREPARE", subtask_name: "cube" });
    await printer.report({ gcode_state: "RUNNING", subtask_name: "cube", mc_percent: 1 });

    const running = await scene.waitFor((s) => s.progress?.percent === 1);
    expect(running.printJobName).toBe("cube");
    expect(qrSlide(running)?.url).toBe(BENCHY);
  });

  it("a stale name settling in the same report that switches PREPARE to RUNNING is the same Print Job", async () => {
    const { id, scene } = await onlineScene();
    await printer.report({ gcode_state: "IDLE", subtask_name: "old benchy" });
    await scene.waitFor((s) => s.card === "idle");
    await app.attachDesignPage(id, BENCHY);
    await printer.report({ gcode_state: "PREPARE", mc_percent: 0 });
    await scene.waitFor((s) => s.card === null && qrSlide(s)?.url === BENCHY);

    await printer.report({ gcode_state: "RUNNING", subtask_name: "cube", mc_percent: 1 });

    const running = await scene.waitFor((s) => s.progress?.percent === 1);
    expect(running.printJobName).toBe("cube");
    expect(qrSlide(running)?.url).toBe(BENCHY);
  });

  it("a new Print Job takes the Design Page pasted as next instead of keeping the previous one", async () => {
    const { id, scene } = await onlineScene();
    await startPrintJob(scene, "benchy");
    await app.attachDesignPage(id, BENCHY);
    await printer.report({ gcode_state: "FAILED" });
    await scene.waitFor((s) => s.card === "failed");

    await app.attachDesignPage(id, "https://www.printables.com/model/3161-cube/");
    const next = await startPrintJob(scene, "cube");

    expect(qrSlide(next)).toMatchObject({ url: "https://www.printables.com/model/3161-cube/", onAirUrl: "printables.com/model/3161-cube" });
  });

  it("replacing and removing the Design Page mid-print updates the Scene live", async () => {
    const { id, scene } = await onlineScene();
    await startPrintJob(scene, "benchy");
    await app.attachDesignPage(id, "https://makerworld.com/en/models/1");
    const wrong = await scene.waitFor((s) => !!qrSlide(s));

    await app.attachDesignPage(id, BENCHY);
    const replaced = await scene.waitForNext((s) => qrSlide(s)?.url === BENCHY);
    expect(qrSlide(replaced)!.qrSvg).not.toBe(qrSlide(wrong)!.qrSvg);

    const res = await app.removeDesignPage(id);
    expect(res.status).toBe(200);
    await scene.waitForNext((s) => qrSlide(s) === null);
    const [control] = await app.listPrinters();
    expect(control!.designPage).toBeNull();
  });

  it("removing the Design Page on Done! takes it off the Scene and off the last finished Print Job, also after a restart", async () => {
    const { id, scene } = await onlineScene();
    await startPrintJob(scene, "benchy");
    await app.attachDesignPage(id, BENCHY);
    await printer.report({ gcode_state: "FINISH", mc_percent: 100 });
    await scene.waitFor((s) => s.card === "done" && !!qrSlide(s));

    expect((await app.removeDesignPage(id)).status).toBe(200);

    const done = await scene.waitForNext((s) => qrSlide(s) === null);
    expect(done.card).toBe("done");
    expect(done.lastFinishedPrintJob.designPage).toBeNull();
    expect((await app.listPrinters())[0]!.designPage).toBeNull();
    await app.stop();
    app = await startTestApp({ printerMqttPort: printer.port, configDir: app.configDir });
    const restarted = await app.sceneStates(id).waitFor((s) => s.card === "idle");
    expect(qrSlide(restarted)).toBeNull();
  });

  it("replacing the Design Page the Scene shows on Printer idle fixes the last finished Print Job's link", async () => {
    const { id, scene } = await onlineScene();
    await startPrintJob(scene, "benchy");
    await app.attachDesignPage(id, "https://example.org/wrong");
    await printer.report({ gcode_state: "FINISH", mc_percent: 100 });
    await scene.waitFor((s) => s.card === "done");
    app.clock.advance(120_000);
    await scene.waitFor((s) => s.card === "idle" && !!qrSlide(s));

    expect((await app.attachDesignPage(id, BENCHY, "scene")).status).toBe(200);

    const idle = await scene.waitForNext((s) => qrSlide(s)?.url === BENCHY);
    expect(idle.lastFinishedPrintJob.designPage).toEqual({ status: "link-only", url: BENCHY });
    const [control] = await app.listPrinters();
    expect(control).toMatchObject({ designPage: { url: BENCHY }, nextDesignPage: null });
  });

  it("on Printer idle with a Design Page held as next, Remove takes the next one first, then the one on the Scene", async () => {
    const { id, scene } = await onlineScene();
    await startPrintJob(scene, "benchy");
    await app.attachDesignPage(id, BENCHY);
    await printer.report({ gcode_state: "FINISH", mc_percent: 100 });
    await scene.waitFor((s) => s.card === "done");
    await app.attachDesignPage(id, "https://example.org/next");

    await app.removeDesignPage(id);
    expect((await app.listPrinters())[0]).toMatchObject({ designPage: { url: BENCHY }, nextDesignPage: null });
    await app.removeDesignPage(id);
    expect((await app.listPrinters())[0]).toMatchObject({ designPage: null, nextDesignPage: null });
    await scene.waitFor((s) => qrSlide(s) === null);
  });

  it("the Scene's and the next Print Job's Design Pages can be removed separately", async () => {
    const { id, scene } = await onlineScene();
    await startPrintJob(scene, "benchy");
    await app.attachDesignPage(id, BENCHY);
    await printer.report({ gcode_state: "FINISH", mc_percent: 100 });
    await scene.waitFor((s) => s.card === "done");
    await app.attachDesignPage(id, "https://example.org/next");

    await app.removeDesignPage(id, "scene");

    await scene.waitFor((s) => qrSlide(s) === null);
    expect((await app.listPrinters())[0]).toMatchObject({ designPage: null, nextDesignPage: { url: "https://example.org/next" } });
  });

  it("removing a Design Page held as next keeps it off the next Print Job", async () => {
    const { id, scene } = await onlineScene();
    await printer.report({ gcode_state: "IDLE" });
    await scene.waitFor((s) => s.card === "idle");
    await app.attachDesignPage(id, BENCHY);

    await app.removeDesignPage(id);
    const next = await startPrintJob(scene, "benchy");

    expect(qrSlide(next)).toBeNull();
  });

  it.each([
    ["https://www.myminifactory.com/object/3d-print-cube-123", "myminifactory.com/object/3d-print-cube-123"],
    ["http://example.org/my/design/", "example.org/my/design"],
    // No source handles Cults: its URL shows as it is, slug included.
    ["https://cults3d.com/en/3d-model/art/cube", "cults3d.com/en/3d-model/art/cube"],
  ])("any site's URL (%s) gets a QR code and short URL", async (url, short) => {
    const { id, scene } = await onlineScene();
    await startPrintJob(scene, "benchy");

    await app.attachDesignPage(id, url);

    const state = await scene.waitFor((s) => !!qrSlide(s));
    expect(qrSlide(state)).toMatchObject({ url, onAirUrl: short });
    expect(isFetched(state)).toBe(false);
    expect(qrSlide(state)!.qrSvg).toMatch(/^<svg/);
  });

  it.each(["", "not a url", "ftp://example.org/x", "javascript:alert(1)"])("pasting %j is refused", async (url) => {
    const { id, scene } = await onlineScene();
    await startPrintJob(scene, "benchy");

    const res = await app.attachDesignPage(id, url);

    expect(res.status).toBe(400);
    expect(qrSlide(scene.latest)).toBeNull();
  });

  it("pasting for an unknown Printer is 404", async () => {
    await onlineScene();

    expect((await app.attachDesignPage("nope", BENCHY)).status).toBe(404);
    expect((await app.removeDesignPage("nope")).status).toBe(404);
  });

  it("a link-only Design Page without a Plate preview has a Slideshow of its QR code alone", async () => {
    const { id, scene } = await onlineScene();
    await startPrintJob(scene, "benchy");

    await app.attachDesignPage(id, BENCHY);

    const state = await scene.waitFor((s) => !!qrSlide(s));
    expect(state.middlePanel).toEqual({ type: "slideshow", slides: [expect.objectContaining({ type: "qr" })] });
    expect(state.printJobName).toBe("benchy");
  });

  it("Done! and Printer idle show the last finished Print Job's Design Page, also after a restart", async () => {
    const { id, scene } = await onlineScene();
    await startPrintJob(scene, "benchy");
    await app.attachDesignPage(id, BENCHY);
    await printer.report({ gcode_state: "FINISH", mc_percent: 100 });

    const done = await scene.waitFor((s) => s.card === "done");
    expect(qrSlide(done)).toMatchObject({ url: BENCHY, onAirUrl: BENCHY_ON_AIR });
    expect(done.lastFinishedPrintJob.designPage).toEqual({ status: "link-only", url: BENCHY });
    app.clock.advance(120_000);
    const idle = await scene.waitFor((s) => s.card === "idle");
    expect(qrSlide(idle)).toMatchObject({ url: BENCHY });
    await app.stop();

    app = await startTestApp({ printerMqttPort: printer.port, configDir: app.configDir });
    const restarted = await app.sceneStates(id).waitFor((s) => s.card === "idle");
    expect(qrSlide(restarted)).toMatchObject({ url: BENCHY, onAirUrl: BENCHY_ON_AIR });
    expect(restarted.lastFinishedPrintJob).toMatchObject({ name: "benchy", designPage: { url: BENCHY } });
  });

  it("two Printers keep independent Design Pages", async () => {
    printer = await FakePrinter.start({ serial: "00M09A350100001", accessCode: "11111111", host: "127.0.0.1" });
    const second = await FakePrinter.start({ serial: "00M09A350100002", accessCode: "22222222", host: "127.0.0.2", port: printer.port });
    try {
      app = await startTestApp({ printerMqttPort: printer.port });
      const a = await app.addPrinter({ name: "X1C", ip: "127.0.0.1", serial: printer.serial, accessCode: printer.accessCode });
      const b = await app.addPrinter({ name: "X1C Two", ip: "127.0.0.2", serial: second.serial, accessCode: second.accessCode });
      const sceneA = app.sceneStates(a.id);
      const sceneB = app.sceneStates(b.id);
      await startPrintJob(sceneA, "benchy");
      await second.report({ gcode_state: "RUNNING", subtask_name: "vase", mc_percent: 5 });
      await sceneB.waitFor((s) => s.progress?.percent === 5);

      await app.attachDesignPage(a.id, BENCHY);
      await app.attachDesignPage(b.id, "https://www.printables.com/model/1-vase");
      await sceneA.waitFor((s) => qrSlide(s)?.url === BENCHY);
      await sceneB.waitFor((s) => qrSlide(s)?.url === "https://www.printables.com/model/1-vase");
      expect(sceneA.events.every((s) => qrSlide(s)?.url !== "https://www.printables.com/model/1-vase")).toBe(true);

      // A new Print Job on one Printer leaves the other's Design Page alone.
      await second.report({ gcode_state: "RUNNING", subtask_name: "lamp", mc_percent: 1 });
      expect(qrSlide(await sceneB.waitFor((s) => s.printJobName === "lamp"))).toBeNull();
      await printer.report({ mc_percent: 50 });
      expect(qrSlide(await sceneA.waitFor((s) => s.progress?.percent === 50))).toMatchObject({ url: BENCHY });

      // Removing one Printer's Design Page leaves the other's.
      await app.removeDesignPage(a.id);
      await sceneA.waitForNext((s) => qrSlide(s) === null);
      const [listedA, listedB] = await app.listPrinters();
      expect(listedA!.designPage).toBeNull();
      expect(listedB!.designPage).toBeNull();
      await app.attachDesignPage(b.id, BENCHY);
      expect((await app.listPrinters())[0]!.designPage).toBeNull();
    } finally {
      await app.dispose();
      await second.stop();
    }
  });

  it("removing a Printer drops its attached and next Design Pages", async () => {
    const { id, scene } = await onlineScene();
    await startPrintJob(scene, "benchy");
    await app.attachDesignPage(id, BENCHY);
    await printer.report({ gcode_state: "FAILED" });
    await scene.waitFor((s) => s.card === "failed");
    await app.attachDesignPage(id, "https://example.org/next");

    expect(await app.removePrinter(id)).toBe(204);

    expect((await app.attachDesignPage(id, BENCHY)).status).toBe(404);
    const again = await app.addPrinter(X1C);
    expect(again.id).toBe(id);
    const [readded] = await app.listPrinters();
    expect(readded).toMatchObject({ designPage: null, nextDesignPage: null });
    const next = await startPrintJob(app.sceneStates(id), "cube");
    expect(qrSlide(next)).toBeNull();
  });

  it("Printer idle after a cancelled Print Job shows the last finished Print Job's Design Page, not the cancelled one's", async () => {
    const { id, scene } = await onlineScene();
    await startPrintJob(scene, "benchy");
    await app.attachDesignPage(id, BENCHY);
    await printer.report({ gcode_state: "FINISH", mc_percent: 100 });
    await scene.waitFor((s) => s.card === "done");
    await startPrintJob(scene, "cube");
    await app.attachDesignPage(id, "https://example.org/cube");
    await scene.waitFor((s) => qrSlide(s)?.url === "https://example.org/cube");

    await printer.report({ gcode_state: "IDLE" });

    const idle = await scene.waitFor((s) => s.card === "idle");
    expect(qrSlide(idle)).toMatchObject({ url: BENCHY });
  });
});
