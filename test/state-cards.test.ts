import { createServer, type AddressInfo, type Server, type Socket } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { FakePrinter } from "./support/fake-printer.ts";
import { startTestApp, type TestApp } from "./support/test-app.ts";

const X1C = { name: "X1C", ip: "127.0.0.1", serial: "00M09A350100123", accessCode: "31415926" };

describe("State cards in the Scene", () => {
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

  it.each([
    ["RUNNING", null, "printing"],
    ["PREPARE", null, "printing"],
    ["PAUSE", "paused", "paused"],
    ["FAILED", "failed", "failed"],
    ["IDLE", "idle", "idle"],
  ])("Printer reports %s → Scene card is %s, activity %s", async (gcodeState, card, activity) => {
    const { scene } = await onlineScene();

    await printer.report({ gcode_state: gcodeState, subtask_name: "benchy", mc_percent: 40 });

    const state = await scene.waitFor((s) => s.progress?.percent === 40);
    expect(state.card).toBe(card);
    expect(state.activity).toBe(activity);
  });

  it("online before the Printer reports a Print Job → no card and no activity", async () => {
    const { scene } = await onlineScene();

    expect(scene.latest.card).toBeNull();
    expect(scene.latest.progress).toBeNull();
    expect(scene.latest.activity).toBeNull();
  });

  it("the activity is connecting until the Printer answers, and offline once it is gone", async () => {
    // A Printer that takes the connection but never answers it.
    const sockets: Socket[] = [];
    const silent: Server = createServer((socket) => void sockets.push(socket));
    await new Promise<void>((resolve) => silent.listen(0, "127.0.0.1", resolve));
    try {
      app = await startTestApp({ printerMqttPort: (silent.address() as AddressInfo).port });
      const { id } = await app.addPrinter(X1C);
      const scene = app.sceneStates(id);
      const connecting = await scene.waitFor((s) => s.connection === "connecting");
      expect(connecting.activity).toBe("connecting");

      for (const socket of sockets) socket.destroy();
      const offline = await scene.waitFor((s) => s.connection === "offline");
      expect(offline.card).toBe("offline");
      expect(offline.activity).toBe("offline");
    } finally {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve) => silent.close(() => resolve()));
    }
  });

  it("the Control Page shows the Printer's Print Job state next to its connection and progress", async () => {
    await onlineScene();
    const control = app.controlStates();

    await printer.report({ gcode_state: "RUNNING", subtask_name: "benchy", mc_percent: 40 });
    const printing = await control.waitFor((c) => c.printers[0]?.progress != null);
    expect(printing.printers[0]).toMatchObject({ connection: "online", printJobState: "printing", printJobName: "benchy" });

    await printer.report({ gcode_state: "PAUSE" });
    await control.waitFor((c) => c.printers[0]?.printJobState === "paused");
    await printer.report({ gcode_state: "FINISH", mc_percent: 100 });
    await control.waitFor((c) => c.printers[0]?.printJobState === "finished");
  });

  it("Print Job finishes → Done! for 2 minutes, then Printer idle with the last finished Print Job", async () => {
    const { scene } = await onlineScene();
    await printer.report({ gcode_state: "RUNNING", subtask_name: "benchy", mc_percent: 98 });
    await scene.waitFor((s) => s.progress?.percent === 98);

    await printer.report({ gcode_state: "FINISH", mc_percent: 100 });
    const done = await scene.waitFor((s) => s.card === "done");
    expect(done.activity).toBe("done");
    expect(done.printJobName).toBe("benchy");

    app.clock.advance(119_000);
    await printer.report({ nozzle_temper: 180 });
    const stillDone = await scene.waitFor((s) => s.progress?.nozzle.current === 180);
    expect(stillDone.card).toBe("done");

    app.clock.advance(1_000);
    const idle = await scene.waitFor((s) => s.card === "idle");
    expect(idle.lastFinishedPrintJob).toMatchObject({ name: "benchy" });
  });

  it("the idle card still shows the last finished Print Job after an app restart", async () => {
    const { id, scene } = await onlineScene();
    await printer.report({ gcode_state: "RUNNING", subtask_name: "benchy", mc_percent: 98 });
    await scene.waitFor((s) => s.progress?.percent === 98);
    await printer.report({ gcode_state: "FINISH", mc_percent: 100 });
    await scene.waitFor((s) => s.card === "done");
    await app.stop();

    app = await startTestApp({ printerMqttPort: printer.port, configDir: app.configDir });
    await printer.report({ gcode_state: "IDLE", subtask_name: "", gcode_file: "" });

    const idle = await app.sceneStates(id).waitFor((s) => s.card === "idle");
    expect(idle.printJobName).toBe("benchy");
    expect(idle.lastFinishedPrintJob).toEqual({ name: "benchy", finishedAt: "2026-12-02T20:24:00.000Z", designPage: null });
  });

  it("dropping the Printer connection shows Printer offline without frozen numbers; the app reconnects with backoff and the card clears", async () => {
    const { scene } = await onlineScene();
    await printer.report({ gcode_state: "RUNNING", subtask_name: "benchy", mc_percent: 50 });
    await scene.waitFor((s) => s.progress?.percent === 50);
    printer.refuseLogins = true;
    const attempts = printer.loginAttempts;

    printer.dropConnections();
    const offline = await scene.waitForNext((s) => s.card === "offline");
    expect(offline.progress).toBeNull();

    // Retries come after 1 s, then 2 s, then 4 s (test-app reconnect base: 1 s).
    await expectNoLoginAfter(999);
    await expectLoginAfter(1, attempts + 1);
    await expectNoLoginAfter(1_999);
    await expectLoginAfter(1, attempts + 2);
    await expectNoLoginAfter(3_999);
    printer.refuseLogins = false;
    app.clock.advance(1);

    const back = await scene.waitForNext((s) => s.connection === "online" && s.progress?.percent === 50);
    expect(back.card).toBeNull();
  });

  async function expectNoLoginAfter(ms: number) {
    const before = printer.loginAttempts;
    app.clock.advance(ms);
    await sleep(150);
    expect(printer.loginAttempts).toBe(before);
  }

  async function expectLoginAfter(ms: number, expected: number) {
    app.clock.advance(ms);
    const deadline = Date.now() + 5000;
    while (printer.loginAttempts < expected && Date.now() < deadline) await sleep(10);
    expect(printer.loginAttempts).toBe(expected);
    // Let the app see the refusal and schedule its next retry.
    await sleep(150);
  }
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
