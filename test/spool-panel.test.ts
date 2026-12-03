// The Spool Panel: the Printer's Spools and its Loaded Spool, from the AMS part
// of its report, as the Scene state carries them and as the Scene page shows them.
import { chromium, type Browser } from "playwright";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { FakePrinter } from "./support/fake-printer.ts";
import { startTestApp, type TestApp } from "./support/test-app.ts";

const X1C = { name: "X1C", ip: "127.0.0.1", serial: "00M09A350100123", accessCode: "31415926" };

const tray = (id: number, type: string, color: string, subBrand = "") => ({
  id: String(id),
  tray_type: type,
  tray_color: color,
  tray_sub_brands: subBrand,
  remain: 80,
});
const emptyTray = (id: number) => ({ id: String(id) });

/** AMS A: orange PLA Matte, white PLA, black PETG HF, empty. */
const AMS_A = { id: "0", tray: [tray(0, "PLA", "FF6A13FF", "PLA Matte"), tray(1, "PLA", "F5F5F2FF"), tray(2, "PETG", "1E1E22FF", "PETG HF"), emptyTray(3)] };
/** AMS B: one green PLA in its last slot. */
const AMS_B = { id: "1", tray: [emptyTray(0), emptyTray(1), emptyTray(2), tray(3, "PLA", "2E8B57FF")] };

const ORANGE = { color: "#ff6a13", material: "PLA Matte" };
const WHITE = { color: "#f5f5f2", material: "PLA" };
const BLACK = { color: "#1e1e22", material: "PETG HF" };
const GREEN = { color: "#2e8b57", material: "PLA" };

describe("Spool Panel", () => {
  let printer: FakePrinter;
  let app: TestApp;

  afterEach(async () => {
    await app?.dispose();
    await printer?.stop();
  });

  async function onlineScene(status: Record<string, unknown> = {}) {
    printer = await FakePrinter.start({ serial: X1C.serial, accessCode: X1C.accessCode, status });
    app = await startTestApp({ printerMqttPort: printer.port });
    const { id, sceneUrl } = await app.addPrinter(X1C);
    const scene = app.sceneStates(id);
    await scene.waitFor((s) => s.connection === "online");
    return { scene, sceneUrl };
  }

  it("one AMS with a Loaded Spool: its four slots, the Loaded Spool marked and named", async () => {
    const { scene } = await onlineScene();

    await printer.report({ gcode_state: "RUNNING", mc_percent: 10, ams: { ams_exist_bits: "1", tray_exist_bits: "7", tray_now: "0", ams: [AMS_A] } });

    const state = await scene.waitFor((s) => s.spoolPanel != null);
    expect(state.spoolPanel).toEqual({
      ams: [{ name: "A", slots: [ORANGE, WHITE, BLACK, null], loadedSlot: 0 }],
      external: null,
      loaded: ORANGE,
    });
  });

  it("a slot holding a Spool the Printer knows nothing about is unknown, not empty", async () => {
    const { scene } = await onlineScene();

    const unknown = { id: "3", tray_type: "", tray_color: "00000000", tray_sub_brands: "" };
    await printer.report({ ams: { ams_exist_bits: "1", tray_exist_bits: "f", tray_now: "3", ams: [{ id: "0", tray: [...AMS_A.tray.slice(0, 3), unknown] }] } });

    const state = await scene.waitFor((s) => s.spoolPanel != null);
    expect(state.spoolPanel.ams[0].slots[3]).toEqual({ color: null, material: null });
    expect(state.spoolPanel.ams[0].loadedSlot).toBe(3);
    expect(state.spoolPanel.loaded).toEqual({ color: null, material: null });
  });

  it("several AMS: one view each, the Loaded Spool marked only in its own", async () => {
    const { scene } = await onlineScene();

    await printer.report({ ams: { ams_exist_bits: "3", tray_exist_bits: "87", tray_now: "7", ams: [AMS_A, AMS_B] } });

    const state = await scene.waitFor((s) => s.spoolPanel != null);
    expect(state.spoolPanel.ams).toEqual([
      { name: "A", slots: [ORANGE, WHITE, BLACK, null], loadedSlot: null },
      { name: "B", slots: [null, null, null, GREEN], loadedSlot: 3 },
    ]);
    expect(state.spoolPanel.loaded).toEqual(GREEN);
  });

  it("the external spool loaded: only it shows, no AMS", async () => {
    const { scene } = await onlineScene();

    await printer.report({
      ams: { ams_exist_bits: "1", tray_exist_bits: "7", tray_now: "254", ams: [AMS_A] },
      vt_tray: { id: "254", tray_type: "PETG", tray_color: "0047ABFF", tray_sub_brands: "PETG Basic" },
    });

    const state = await scene.waitFor((s) => s.spoolPanel != null);
    const blue = { color: "#0047ab", material: "PETG Basic" };
    expect(state.spoolPanel).toEqual({ ams: [], external: blue, loaded: blue });
  });

  it("nothing loaded: the Spools show without a Loaded Spool", async () => {
    const { scene } = await onlineScene();

    await printer.report({ ams: { ams_exist_bits: "1", tray_exist_bits: "7", tray_now: "255", ams: [AMS_A] } });

    const state = await scene.waitFor((s) => s.spoolPanel != null);
    expect(state.spoolPanel.ams[0].loadedSlot).toBeNull();
    expect(state.spoolPanel.loaded).toBeNull();
  });

  it("the Loaded Spool follows a filament change mid Print Job", async () => {
    const { scene } = await onlineScene();
    await printer.report({ gcode_state: "RUNNING", mc_percent: 10, ams: { ams_exist_bits: "1", tray_exist_bits: "7", tray_now: "0", ams: [AMS_A] } });
    await scene.waitFor((s) => s.spoolPanel?.loaded?.material === "PLA Matte");

    await printer.report({ ams: { tray_now: "2" } });

    const state = await scene.waitFor((s) => s.spoolPanel?.loaded?.material === "PETG HF");
    expect(state.spoolPanel.ams[0].slots).toEqual([ORANGE, WHITE, BLACK, null]);
    expect(state.spoolPanel.ams[0].loadedSlot).toBe(2);
  });

  it("a partial AMS report keeps the other AMS and slots", async () => {
    const { scene } = await onlineScene();
    await printer.report({ ams: { ams_exist_bits: "3", tray_exist_bits: "87", tray_now: "0", ams: [AMS_A, AMS_B] } });
    await scene.waitFor((s) => s.spoolPanel?.ams.length === 2);

    // Slot 2 of AMS A gets a new Spool; only that slot is sent.
    await printer.report({ ams: { tray_exist_bits: "87", ams: [{ id: "0", tray: [tray(2, "ABS", "C0C0C0FF")] }] } });

    const state = await scene.waitFor((s) => s.spoolPanel?.ams[0].slots[2]?.material === "ABS");
    expect(state.spoolPanel.ams).toEqual([
      { name: "A", slots: [ORANGE, WHITE, { color: "#c0c0c0", material: "ABS" }, null], loadedSlot: 0 },
      { name: "B", slots: [null, null, null, GREEN], loadedSlot: null },
    ]);
  });

  it("a slot sent with nothing but its id has been emptied", async () => {
    const { scene } = await onlineScene();
    await printer.report({ ams: { ams_exist_bits: "1", tray_now: "255", ams: [AMS_A] } });
    await scene.waitFor((s) => s.spoolPanel != null);

    await printer.report({ ams: { ams: [{ id: "0", tray: [emptyTray(1)] }] } });

    const state = await scene.waitFor((s) => s.spoolPanel?.ams[0].slots[1] === null);
    expect(state.spoolPanel.ams[0].slots).toEqual([ORANGE, null, BLACK, null]);
  });

  it.each([
    ["PAUSE", "paused"],
    ["FAILED", "failed"],
  ])("hidden while the %s card shows", async (gcodeState, card) => {
    const { scene } = await onlineScene();
    await printer.report({ gcode_state: "RUNNING", mc_percent: 10, ams: { ams_exist_bits: "1", tray_exist_bits: "7", tray_now: "0", ams: [AMS_A] } });
    await scene.waitFor((s) => s.spoolPanel != null);

    await printer.report({ gcode_state: gcodeState });

    const state = await scene.waitFor((s) => s.card === card);
    expect(state.spoolPanel).toBeNull();
  });

  it("hidden on Done!, shown again on Printer idle between Print Jobs", async () => {
    const { scene } = await onlineScene();
    await printer.report({ gcode_state: "RUNNING", mc_percent: 99, ams: { ams_exist_bits: "1", tray_exist_bits: "7", tray_now: "0", ams: [AMS_A] } });
    await scene.waitFor((s) => s.spoolPanel != null);

    await printer.report({ gcode_state: "FINISH", mc_percent: 100 });
    expect((await scene.waitFor((s) => s.card === "done")).spoolPanel).toBeNull();

    await printer.report({ gcode_state: "IDLE" });
    expect((await scene.waitFor((s) => s.card === "idle")).spoolPanel).not.toBeNull();
  });

  it("hidden while the Printer is offline", async () => {
    const { scene } = await onlineScene({ ams: { ams_exist_bits: "1", tray_exist_bits: "7", tray_now: "0", ams: [AMS_A] } });
    await scene.waitFor((s) => s.spoolPanel != null);

    await printer.stop();

    const state = await scene.waitFor((s) => s.connection === "offline");
    expect(state.spoolPanel).toBeNull();
  });

  it("no AMS and the external spool not loaded: no Spool Panel", async () => {
    const { scene } = await onlineScene();

    await printer.report({
      gcode_state: "RUNNING",
      mc_percent: 33,
      ams: { ams_exist_bits: "0", tray_now: "255", ams: [] },
      vt_tray: { id: "254", tray_type: "PLA", tray_color: "FFFFFFFF" },
    });

    const state = await scene.waitFor((s) => s.progress?.percent === 33);
    expect(state.spoolPanel).toBeNull();
  });

  describe("on the Scene page", () => {
    let browser: Browser;
    beforeAll(async () => {
      browser = await chromium.launch();
    });
    afterAll(() => browser?.close());

    it("shows the Spools of each AMS in turn, named, with the Loaded Spool ringed and its material on the right", async () => {
      const { sceneUrl } = await onlineScene({ ams: { ams_exist_bits: "3", tray_exist_bits: "87", tray_now: "1", ams: [AMS_A, AMS_B] } });
      await app.setLanguage("de");
      const page = await (await browser.newContext()).newPage();
      await page.goto(sceneUrl);

      const panel = page.locator("#spool-panel");
      await expect.poll(() => panel.isVisible()).toBe(true);
      expect(await page.locator("#spool-material").textContent()).toBe("PLA");
      expect(await page.locator("#spool-loaded .key").textContent()).toBe("Eingelegt");
      expect(await page.locator(".spool-unit .spool-name").allTextContents()).toEqual(["AMS A", "AMS B"]);
      expect(await page.locator(".spool-unit.on .spool-name").textContent()).toBe("AMS A");
      const firstUnit = page.locator(".spool-unit").nth(0).locator(".spool");
      expect(await firstUnit.evaluateAll((els) => els.map((el) => el.className))).toEqual(["spool", "spool loaded", "spool", "spool empty"]);

      await expect.poll(() => page.locator(".spool-unit.on .spool-name").textContent(), { timeout: 8000 }).toBe("AMS B");
    }, 15_000);
  });
});
