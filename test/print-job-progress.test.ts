import { afterEach, describe, expect, it } from "vitest";
import { FakePrinter } from "./support/fake-printer.ts";
import { startTestApp, type TestApp } from "./support/test-app.ts";

const X1C = { name: "X1C", ip: "127.0.0.1", serial: "00M09A350100123", accessCode: "31415926" };

describe("Print Job progress in the Scene", () => {
  let printer: FakePrinter;
  let app: TestApp;

  afterEach(async () => {
    await app?.dispose();
    await printer?.stop();
  });

  it("Printer reports 63% at layer 142/225 → Scene state shows them", async () => {
    printer = await FakePrinter.start({ serial: X1C.serial, accessCode: X1C.accessCode });
    app = await startTestApp({ printerMqttPort: printer.port });
    const { id } = await app.addPrinter(X1C);
    const scene = app.sceneStates(id);
    await scene.waitFor((s) => s.connection === "online");

    await printer.report({ gcode_state: "RUNNING", mc_percent: 63, layer_num: 142, total_layer_num: 225 });

    const state = await scene.waitFor((s) => s.progress?.percent === 63);
    expect(state.progress).toMatchObject({ percent: 63, layer: 142, totalLayers: 225 });
  });

  it("a Print Job already running when the Printer is added shows up from the snapshot, and the app only ever asks for that snapshot", async () => {
    printer = await FakePrinter.start({
      serial: X1C.serial,
      accessCode: X1C.accessCode,
      status: { gcode_state: "RUNNING", subtask_name: "benchy", mc_percent: 12, layer_num: 9, total_layer_num: 80 },
    });
    app = await startTestApp({ printerMqttPort: printer.port });
    const { id } = await app.addPrinter(X1C);

    const state = await app.sceneStates(id).waitFor((s) => s.progress !== null);

    expect(state.printJobName).toBe("benchy");
    expect(state.progress).toMatchObject({ percent: 12, layer: 9, totalLayers: 80 });
    expect(printer.requests).toEqual([{ pushing: { sequence_id: "0", command: "pushall" } }]);
  });

  it("the Scene goes offline when the Printer disappears and live again when it comes back", async () => {
    printer = await FakePrinter.start({ serial: X1C.serial, accessCode: X1C.accessCode });
    app = await startTestApp({ printerMqttPort: printer.port });
    const { id } = await app.addPrinter(X1C);
    const scene = app.sceneStates(id);
    await scene.waitFor((s) => s.connection === "online");

    const port = printer.port;
    await printer.stop();
    await scene.waitFor((s) => s.connection === "offline");
    printer = await FakePrinter.start({
      serial: X1C.serial,
      accessCode: X1C.accessCode,
      port,
      status: { gcode_state: "RUNNING", mc_percent: 71, layer_num: 160, total_layer_num: 225 },
    });
    app.clock.advance(1_000);

    const state = await scene.waitFor((s) => s.connection === "online" && s.progress?.percent === 71);
    expect(state.progress).toMatchObject({ layer: 160, totalLayers: 225 });
  });

  it("delta reports merge: remaining time, finish clock time and temperatures stay current", async () => {
    printer = await FakePrinter.start({ serial: X1C.serial, accessCode: X1C.accessCode });
    app = await startTestApp({ printerMqttPort: printer.port });
    app.clock.set("2026-12-02T20:24:00Z");
    const { id } = await app.addPrinter(X1C);
    const scene = app.sceneStates(id);
    await scene.waitFor((s) => s.connection === "online");

    await printer.report({
      gcode_state: "RUNNING",
      subtask_name: "crystal_dragon_plate_1",
      mc_percent: 63,
      mc_remaining_time: 84,
      layer_num: 142,
      total_layer_num: 225,
      nozzle_temper: 219.6,
      nozzle_target_temper: 220,
      bed_temper: 55,
      bed_target_temper: 55,
    });
    await scene.waitFor((s) => s.progress?.percent === 63);
    await printer.report({ nozzle_temper: 221.2 });

    const state = await scene.waitFor((s) => s.progress?.nozzle.current === 221.2);
    expect(state.printJobName).toBe("crystal_dragon_plate_1");
    expect(state.progress).toEqual({
      percent: 63,
      layer: 142,
      totalLayers: 225,
      remainingMinutes: 84,
      finishAt: "2026-12-02T21:48:00.000Z",
      nozzle: { current: 221.2, target: 220 },
      bed: { current: 55, target: 55 },
    });
  });
});
