import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { FAKE_GO2RTC, Go2rtcLog } from "./support/go2rtc-log.ts";
import { startTestApp, type TestApp } from "./support/test-app.ts";

const X1C = { name: "X1C", ip: "192.168.1.50", serial: "00M09A350100123", accessCode: "31415926" };

describe("Camera relay (go2rtc)", () => {
  let app: TestApp | undefined;

  afterEach(async () => {
    await app?.dispose();
    app = undefined;
  });

  it("a configured Printer → go2rtc runs with that Printer's camera as a source", async () => {
    app = await startTestApp({ printerMqttPort: 1, go2rtcBinary: FAKE_GO2RTC });
    const go2rtc = new Go2rtcLog(join(app.configDir, "go2rtc.yaml"));

    const { id } = await app.addPrinter(X1C);

    const events = await go2rtc.waitFor((events) => events.some((e) => e.event === "put" && e.name === id));
    expect(events.find((e) => e.event === "put")!.src).toBe("rtspx://bblp:31415926@192.168.1.50:322/streaming/live/1");
    expect((await go2rtc.configFile()).streams).toEqual({
      [id]: "rtspx://bblp:31415926@192.168.1.50:322/streaming/live/1",
    });
  });

  it("adding, editing and removing a Printer changes only its stream on the running go2rtc; other Printers' cameras keep running", async () => {
    app = await startTestApp({ printerMqttPort: 1, go2rtcBinary: FAKE_GO2RTC });
    const go2rtc = new Go2rtcLog(join(app.configDir, "go2rtc.yaml"));
    await app.controlStates().waitFor((s) => s.cameraRelay.status === "running");
    const a = await app.addPrinter(X1C);
    const b = await app.addPrinter({ ...X1C, name: "X1C Two", ip: "192.168.1.51", serial: "00M09A350100124" });

    expect(await app.editPrinter(a.id, { ...X1C, ip: "192.168.1.60" })).toBe(200);
    expect(await app.removePrinter(b.id)).toBe(204);

    const events = await go2rtc.waitFor((e) => e.some((x) => x.event === "delete" && x.name === b.id));
    expect(events.map(({ event, name, src }) => ({ event, name, src }))).toEqual([
      { event: "start", name: undefined, src: undefined },
      { event: "put", name: a.id, src: "rtspx://bblp:31415926@192.168.1.50:322/streaming/live/1" },
      { event: "put", name: b.id, src: "rtspx://bblp:31415926@192.168.1.51:322/streaming/live/1" },
      { event: "delete", name: a.id, src: undefined },
      { event: "put", name: a.id, src: "rtspx://bblp:31415926@192.168.1.60:322/streaming/live/1" },
      { event: "delete", name: b.id, src: undefined },
    ]);
    // The config file stays in sync for go2rtc's next launch.
    expect((await go2rtc.configFile()).streams).toEqual({ [a.id]: "rtspx://bblp:31415926@192.168.1.60:322/streaming/live/1" });
  });

  it("starting the app starts go2rtc with the remembered Printers; stopping the app stops it", async () => {
    app = await startTestApp({ printerMqttPort: 1, go2rtcBinary: FAKE_GO2RTC });
    const { id } = await app.addPrinter(X1C);
    await app.stop();
    const go2rtc = new Go2rtcLog(join(app.configDir, "go2rtc.yaml"));
    const before = (await go2rtc.events()).length;

    app = await startTestApp({ printerMqttPort: 1, go2rtcBinary: FAKE_GO2RTC, configDir: app.configDir });
    const [started] = (await go2rtc.waitFor((e) => e.length > before)).slice(before);
    expect(started).toMatchObject({ event: "start" });
    expect(Object.keys(JSON.parse(started!.config!).streams)).toEqual([id]);

    await app.stop();
    expect(await go2rtc.events()).toContainEqual(expect.objectContaining({ pid: started!.pid, event: "stop" }));
    expect((await go2rtc.events()).at(-1)).toMatchObject({ event: "stop" });
  });

  it("go2rtc is started again when it dies", async () => {
    app = await startTestApp({ printerMqttPort: 1, go2rtcBinary: FAKE_GO2RTC });
    const go2rtc = new Go2rtcLog(join(app.configDir, "go2rtc.yaml"));
    const [first] = await go2rtc.waitFor((e) => e.length === 1);
    const control = app.controlStates();
    await control.waitFor((s) => s.cameraRelay.status === "running");

    process.kill(first!.pid, "SIGKILL");

    const events = await go2rtc.waitFor((e) => e.filter((x) => x.event === "start").length === 2);
    expect(events.at(-1)!.pid).not.toBe(first!.pid);
  });

  it("without go2rtc installed the app still runs and the Control Page says the camera relay is unavailable", async () => {
    app = await startTestApp({ printerMqttPort: 1 });
    await app.addPrinter(X1C);

    const state = await app.controlStates().waitFor((s) => s.cameraRelay.status === "unavailable");

    expect(state.cameraRelay.error).toMatchObject({ code: "error.go2rtcNotFound", params: { binary: expect.any(String) } });
    expect(await app.listPrinters()).toHaveLength(1);
  });

  it("the Scene state names the Printer's camera stream on the relay, and has no camera while the relay is unavailable", async () => {
    app = await startTestApp({ printerMqttPort: 1, go2rtcBinary: FAKE_GO2RTC });
    const { id } = await app.addPrinter(X1C);

    const state = await app.sceneStates(id).waitFor((s) => s.camera !== null);
    expect(state.camera).toEqual({ relayPort: app.go2rtcApiPort, stream: id });

    await app.dispose();
    app = await startTestApp({ printerMqttPort: 1 });
    const other = await app.addPrinter(X1C);
    const scene = app.sceneStates(other.id);
    await app.controlStates().waitFor((s) => s.cameraRelay.status === "unavailable");
    expect((await scene.waitFor((s) => s.camera === null)).camera).toBeNull();
  });

  it("the Control Page reminds the streamer to enable LAN Only Liveview", async () => {
    app = await startTestApp({ printerMqttPort: 1 });

    const html = await (await fetch(`${app.url}/`)).text();

    expect(html).toContain("LAN Only Liveview");
  });
});
