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
    ["RUNNING", null],
    ["PREPARE", null],
    ["PAUSE", "paused"],
    ["FAILED", "failed"],
    ["IDLE", "idle"],
  ])("Printer reports %s → Scene card is %s", async (gcodeState, card) => {
    const { scene } = await onlineScene();

    await printer.report({ gcode_state: gcodeState, subtask_name: "benchy", mc_percent: 40 });

    const state = await scene.waitFor((s) => s.printJobName === "benchy");
    expect(state.card).toBe(card);
  });

  it("Print Job finishes → Done! for 2 minutes, then Printer idle with the last finished Print Job", async () => {
    const { scene } = await onlineScene();
    await printer.report({ gcode_state: "RUNNING", subtask_name: "benchy", mc_percent: 98 });
    await scene.waitFor((s) => s.progress?.percent === 98);

    await printer.report({ gcode_state: "FINISH", mc_percent: 100 });
    const done = await scene.waitFor((s) => s.card === "done");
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

    const idle = await app.sceneStates(id).waitFor((s) => s.card === "idle" && s.printJobName === null);
    expect(idle.lastFinishedPrintJob).toEqual({ name: "benchy", finishedAt: "2026-12-02T20:24:00.000Z" });
  });
});
