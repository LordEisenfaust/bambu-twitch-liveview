import { createServer, type Server } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { FakePrinter } from "./support/fake-printer.ts";
import { startTestApp, type TestApp } from "./support/test-app.ts";

const X1C = { name: "X1C", ip: "127.0.0.1", serial: "00M09A350100123", accessCode: "31415926" };

describe("Setting up a Printer on the Control Page", () => {
  let printer: FakePrinter | undefined;
  let app: TestApp | undefined;

  afterEach(async () => {
    await app?.dispose();
    await printer?.stop();
    app = printer = undefined;
  });

  it("an added Printer is listed with its Scene URL and live connection state", async () => {
    printer = await FakePrinter.start({ serial: X1C.serial, accessCode: X1C.accessCode });
    app = await startTestApp({ printerMqttPort: printer.port });
    const control = app.controlStates();

    const { id, sceneUrl } = await app.addPrinter(X1C);

    expect(sceneUrl).toBe(`${app.url}/scene/${id}`);
    const state = await control.waitFor((s) => s.printers[0]?.connection === "online");
    expect(state.printers).toEqual([
      expect.objectContaining({ id, name: "X1C", ip: "127.0.0.1", serial: X1C.serial, sceneUrl, error: null }),
    ]);
    expect(JSON.stringify(state)).not.toContain(X1C.accessCode);
  });

  it("the Printer is still there after an app restart, and its Scene goes live again", async () => {
    printer = await FakePrinter.start({ serial: X1C.serial, accessCode: X1C.accessCode });
    app = await startTestApp({ printerMqttPort: printer.port });
    const { id } = await app.addPrinter(X1C);
    await app.stop();

    app = await startTestApp({ printerMqttPort: printer.port, configDir: app.configDir });
    await printer.report({ gcode_state: "RUNNING", mc_percent: 40, layer_num: 90, total_layer_num: 225 });

    expect(await app.listPrinters()).toEqual([expect.objectContaining({ id, name: "X1C" })]);
    const state = await app.sceneStates(id).waitFor((s) => s.progress?.percent === 40);
    expect(state.connection).toBe("online");
  });

  it("a wrong access code is reported on the Control Page", async () => {
    printer = await FakePrinter.start({ serial: X1C.serial, accessCode: X1C.accessCode });
    app = await startTestApp({ printerMqttPort: printer.port });

    await app.addPrinter({ ...X1C, accessCode: "00000000" });

    const state = await app.controlStates().waitFor((s) => s.printers[0]?.error !== null);
    expect(state.printers[0]).toMatchObject({ connection: "offline" });
    expect(state.printers[0]!.error).toEqual({ code: "error.accessCodeRejected" });
  });

  it("a Printer that can't be reached is reported on the Control Page", async () => {
    const closedPort = await unusedPort();
    app = await startTestApp({ printerMqttPort: closedPort });

    await app.addPrinter(X1C);

    const state = await app.controlStates().waitFor((s) => s.printers[0]?.error !== null);
    expect(state.printers[0]).toMatchObject({ connection: "offline" });
    expect(state.printers[0]!.error).toMatchObject({ code: "error.printerUnreachable", params: { detail: expect.any(String) } });
  });

  it("a Printer with missing fields is rejected", async () => {
    app = await startTestApp({ printerMqttPort: await unusedPort() });

    const res = await fetch(`${app.url}/api/printers`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "X1C", ip: "", serial: X1C.serial }),
    });

    expect(res.status).toBe(400);
    expect(await app.listPrinters()).toEqual([]);
  });

  it("a missing field is reported by name, as a message code for the Control Page to translate", async () => {
    app = await startTestApp({ printerMqttPort: 1 });

    const res = await fetch(`${app.url}/api/printers`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "X1C", ip: "127.0.0.1", serial: "S", accessCode: " " }),
    });

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: { code: "error.missingField.accessCode" } });
  });
});

async function unusedPort(): Promise<number> {
  const server: Server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}
