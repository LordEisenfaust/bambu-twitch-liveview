import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { zip } from "./support/fake-ftps.ts";
import { FakePrinter } from "./support/fake-printer.ts";
import { StandInDesignSite, standInUrl } from "./support/stand-in-design-site.ts";
import { FAKE_GO2RTC, Go2rtcLog } from "./support/go2rtc-log.ts";
import { startTestApp, type TestApp } from "./support/test-app.ts";
import { platePreview, qrSlide, slides } from "./support/scene.ts";

const X1C = { name: "X1C", ip: "127.0.0.1", serial: "00M09A350100123", accessCode: "31415926" };

describe("Managing multiple Printers", () => {
  const printers: FakePrinter[] = [];
  let app: TestApp | undefined;

  afterEach(async () => {
    await app?.dispose();
    await Promise.all(printers.splice(0).map((p) => p.stop()));
    app = undefined;
  });

  const startPrinter = async (options: Parameters<typeof FakePrinter.start>[0]) => {
    const printer = await FakePrinter.start(options);
    printers.push(printer);
    return printer;
  };

  it("two Printers on two fake Printers: each Scene shows only its own Printer's progress; the Control Page lists both", async () => {
    // Both fake Printers listen on the same MQTT port, on two loopback addresses.
    const first = await startPrinter({ serial: "00M09A350100001", accessCode: "11111111", host: "127.0.0.1" });
    const second = await startPrinter({ serial: "00M09A350100002", accessCode: "22222222", host: "127.0.0.2", port: first.port });
    app = await startTestApp({ printerMqttPort: first.port, go2rtcBinary: FAKE_GO2RTC });
    const go2rtc = new Go2rtcLog(join(app.configDir, "go2rtc.yaml"));
    const control = app.controlStates();
    const a = await app.addPrinter({ name: "X1C", ip: "127.0.0.1", serial: first.serial, accessCode: first.accessCode });
    const b = await app.addPrinter({ name: "X1C Two", ip: "127.0.0.2", serial: second.serial, accessCode: second.accessCode });
    const sceneA = app.sceneStates(a.id);
    const sceneB = app.sceneStates(b.id);
    await control.waitFor((s) => s.printers.length === 2 && s.printers.every((p) => p.connection === "online"));

    await first.report({ gcode_state: "RUNNING", subtask_name: "Benchy", mc_percent: 63, layer_num: 140, total_layer_num: 225 });
    await second.report({ gcode_state: "RUNNING", subtask_name: "Vase", mc_percent: 7, layer_num: 3, total_layer_num: 400 });

    const stateA = await sceneA.waitFor((s) => s.progress?.percent === 63);
    const stateB = await sceneB.waitFor((s) => s.progress?.percent === 7);
    expect(stateA).toMatchObject({ printer: { id: a.id, name: "X1C" }, printJobName: "Benchy", progress: { layer: 140 } });
    expect(stateB).toMatchObject({ printer: { id: b.id, name: "X1C Two" }, printJobName: "Vase", progress: { layer: 3 } });
    expect(sceneA.events.every((s) => s.printJobName !== "Vase")).toBe(true);
    expect(sceneB.events.every((s) => s.printJobName !== "Benchy")).toBe(true);
    expect(a.sceneUrl).not.toBe(b.sceneUrl);

    // A state card on one Printer stays off the other Printer's Scene.
    await first.report({ gcode_state: "PAUSE" });
    expect((await sceneA.waitFor((s) => s.card === "paused")).printJobName).toBe("Benchy");
    await second.report({ mc_percent: 9 });
    expect((await sceneB.waitFor((s) => s.progress?.percent === 9)).card).toBeNull();
    expect(sceneB.events.every((s) => s.card !== "paused")).toBe(true);

    const listed = await control.waitFor((s) => s.printers[0]?.progress != null && s.printers[1]?.progress != null);
    expect(listed.printers).toEqual([
      expect.objectContaining({ id: a.id, sceneUrl: a.sceneUrl, connection: "online", printJobName: "Benchy", progress: expect.objectContaining({ percent: 63 }) }),
      expect.objectContaining({ id: b.id, sceneUrl: b.sceneUrl, connection: "online", printJobName: "Vase", progress: expect.objectContaining({ percent: 7 }) }),
    ]);
    await go2rtc.waitFor((e) => e.some((x) => x.event === "put" && x.name === b.id));
    expect(Object.keys((await go2rtc.configFile()).streams)).toEqual([a.id, b.id]);

    // Removing one Printer leaves the other's Scene untouched.
    await app.removePrinter(a.id);
    await second.report({ mc_percent: 8 });
    expect((await sceneB.waitFor((s) => s.progress?.percent === 8)).connection).toBe("online");
    expect(first.connectedClients + second.connectedClients).toBe(1);
  });

  it("editing a Printer reconnects with the new settings and rewrites the go2rtc config, without a restart", async () => {
    const printer = await startPrinter({ serial: X1C.serial, accessCode: X1C.accessCode });
    app = await startTestApp({ printerMqttPort: printer.port, go2rtcBinary: FAKE_GO2RTC });
    const go2rtc = new Go2rtcLog(join(app.configDir, "go2rtc.yaml"));
    const { id, sceneUrl } = await app.addPrinter({ ...X1C, name: "Old name", accessCode: "00000000" });
    const control = app.controlStates();
    await control.waitFor((s) => s.printers[0]?.error !== null);

    expect(await app.editPrinter(id, { name: "X1C", ip: X1C.ip, serial: X1C.serial, accessCode: X1C.accessCode })).toBe(200);

    const state = await control.waitFor((s) => s.printers[0]?.connection === "online");
    expect(state.printers).toEqual([expect.objectContaining({ id, name: "X1C", sceneUrl, error: null })]);
    await printer.report({ gcode_state: "RUNNING", mc_percent: 12 });
    const scene = await app.sceneStates(id).waitFor((s) => s.progress?.percent === 12);
    expect(scene.printer.name).toBe("X1C");
    const events = await go2rtc.waitFor((e) => e.some((x) => x.event === "put" && x.src!.includes(X1C.accessCode)));
    expect(events.filter((e) => e.event === "start")).toHaveLength(1);
    expect((await go2rtc.configFile()).streams).toEqual({
      [id]: `rtspx://bblp:${X1C.accessCode}@127.0.0.1:322/streaming/live/1`,
    });
  });

  it("an edit without an access code keeps the current one", async () => {
    const printer = await startPrinter({ serial: X1C.serial, accessCode: X1C.accessCode });
    app = await startTestApp({ printerMqttPort: printer.port });
    const { id } = await app.addPrinter(X1C);

    expect(await app.editPrinter(id, { name: "Renamed", ip: X1C.ip, serial: X1C.serial, accessCode: "" })).toBe(200);

    const state = await app.controlStates().waitFor((s) => s.printers[0]?.name === "Renamed" && s.printers[0].connection === "online");
    expect(state.printers[0]!.error).toBeNull();
  });

  it("removing a Printer disconnects it, removes its camera from go2rtc, and its Scene shows it is gone", async () => {
    const printer = await startPrinter({ serial: X1C.serial, accessCode: X1C.accessCode });
    app = await startTestApp({ printerMqttPort: printer.port, go2rtcBinary: FAKE_GO2RTC });
    const go2rtc = new Go2rtcLog(join(app.configDir, "go2rtc.yaml"));
    const { id, sceneUrl } = await app.addPrinter(X1C);
    const scene = app.sceneStates(id);
    await scene.waitFor((s) => s.connection === "online");

    expect(await app.removePrinter(id)).toBe(204);

    expect((await scene.waitFor((s) => s.removed === true)).printer.id).toBe(id);
    expect(await app.listPrinters()).toEqual([]);
    expect((await fetch(sceneUrl)).status).toBe(404);
    await go2rtc.waitFor((e) => e.some((x) => x.event === "delete" && x.name === id));
    expect((await go2rtc.configFile()).streams).toEqual({});
    await waitUntil(() => printer.connectedClients === 0);
    expect(await app.removePrinter(id)).toBe(404);
  });

  it("editing an unknown Printer or with missing fields is rejected", async () => {
    app = await startTestApp({ printerMqttPort: 1 });
    const { id } = await app.addPrinter(X1C);

    expect(await app.editPrinter("nope", X1C)).toBe(404);
    expect(await app.editPrinter(id, { ...X1C, ip: "" })).toBe(400);
    expect(await app.listPrinters()).toEqual([expect.objectContaining({ id, ip: X1C.ip })]);
  });

  it("editing a Printer keeps its Design Pages and its last finished Print Job; only the connection is replaced", async () => {
    const printer = await startPrinter({ serial: X1C.serial, accessCode: X1C.accessCode });
    app = await startTestApp({ printerMqttPort: printer.port });
    const { id } = await app.addPrinter(X1C);
    const scene = app.sceneStates(id);
    await scene.waitFor((s) => s.connection === "online");
    await printer.report({ gcode_state: "RUNNING", subtask_name: "benchy", mc_percent: 50 });
    await scene.waitFor((s) => s.printJobName === "benchy");
    await app.attachDesignPage(id, "https://example.org/benchy");
    await printer.report({ gcode_state: "FINISH", mc_percent: 100 });
    await scene.waitFor((s) => s.card === "done" && qrSlide(s)?.url === "https://example.org/benchy");
    await app.attachDesignPage(id, "https://example.org/cube", "next");

    expect(await app.editPrinter(id, { ...X1C, name: "X1C renamed" })).toBe(200);

    // The snapshot after reconnecting says FINISH again: the same Print Job, still on Done!.
    const edited = await scene.waitForNext((s) => s.printer.name === "X1C renamed" && s.card === "done");
    expect(edited).toMatchObject({
      card: "done",
      printJobName: "benchy",
      lastFinishedPrintJob: { name: "benchy" },
    });
    expect(qrSlide(edited)?.url).toBe("https://example.org/benchy");
    expect(await app.listPrinters()).toEqual([
      expect.objectContaining({
        name: "X1C renamed",
        designPage: expect.objectContaining({ url: "https://example.org/benchy" }),
        nextDesignPage: expect.objectContaining({ url: "https://example.org/cube" }),
      }),
    ]);
  });

  it("two Printers keep their plate previews and Design Page fetches apart", async () => {
    // Both fake Printers listen on the same MQTT and FTPS ports, on two loopback addresses.
    const first = await startPrinter({ serial: "00M09A350100001", accessCode: "11111111", host: "127.0.0.1" });
    const second = await startPrinter({ serial: "00M09A350100002", accessCode: "22222222", host: "127.0.0.2", port: first.port, ftpsPort: first.ftpsPort });
    const PLATE_A = Buffer.from("\x89PNG plate of A", "latin1");
    const PLATE_B = Buffer.from("\x89PNG plate of B", "latin1");
    first.files.set("/cache/benchy.gcode.3mf", zip({ "Metadata/plate_1.png": PLATE_A }));
    second.files.set("/cache/vase.gcode.3mf", zip({ "Metadata/plate_1.png": PLATE_B }));
    const site = new StandInDesignSite();
    app = await startTestApp({ printerMqttPort: first.port, printerFtpsPort: first.ftpsPort, extraDesignPageSources: [site.source] });
    const a = await app.addPrinter({ name: "X1C", ip: "127.0.0.1", serial: first.serial, accessCode: first.accessCode });
    const b = await app.addPrinter({ name: "X1C Two", ip: "127.0.0.2", serial: second.serial, accessCode: second.accessCode });
    const sceneA = app.sceneStates(a.id);
    const sceneB = app.sceneStates(b.id);
    await sceneA.waitFor((s) => s.connection === "online");
    await sceneB.waitFor((s) => s.connection === "online");

    await first.report({ gcode_state: "RUNNING", subtask_name: "benchy", mc_percent: 1 });
    await second.report({ gcode_state: "RUNNING", subtask_name: "vase", mc_percent: 1 });

    const png = async (path: string | null) => Buffer.from(await (await fetch(`${app!.url}${path}`)).arrayBuffer());
    expect(await png(platePreview(await sceneA.waitFor((s) => !!platePreview(s))))).toEqual(PLATE_A);
    expect(await png(platePreview(await sceneB.waitFor((s) => !!platePreview(s))))).toEqual(PLATE_B);

    // A fetch fails on one Printer; the other's link-only Design Page isn't affected.
    await app.attachDesignPage(a.id, standInUrl(1400373));
    await app.attachDesignPage(b.id, "https://www.printables.com/model/1-vase");
    const control = app.controlStates();
    const failed = await control.waitFor((c) => (c.printers[0]!.designPage as any)?.fetch === "failed");
    expect(failed.printers[1]!.designPage).toMatchObject({ fetch: "not-fetched", error: null });
    expect((await app.retryDesignPage(b.id)).status).toBe(409);
    expect((await app.retryDesignPage(a.id)).status).toBe(200);
  });
});

async function waitUntil(condition: () => boolean, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error(`Condition not met within ${timeoutMs} ms`);
    await new Promise((r) => setTimeout(r, 25));
  }
}
