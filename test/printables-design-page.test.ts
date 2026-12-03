// A Printables Design Page through the whole app: pasted on the Control Page,
// fetched from (a stand-in for) the Printables API, shown in the Scene's
// Slideshow; a failed fetch shows only on the Control Page, with Retry.
import { afterEach, describe, expect, it } from "vitest";
import { PrintablesSource } from "../src/printables.ts";
import { FakePrinter } from "./support/fake-printer.ts";
import { BENCHY, StandInPrintables } from "./support/stand-in-printables.ts";
import { startTestApp, type TestApp } from "./support/test-app.ts";

const X1C = { name: "X1C", ip: "127.0.0.1", serial: "00M09A350100123", accessCode: "31415926" };
const BENCHY_PAGE = "https://www.printables.com/model/3161-3d-benchy";

describe("Printables Design Pages", () => {
  let printer: FakePrinter;
  let printables: StandInPrintables;
  let app: TestApp;

  afterEach(async () => {
    await app?.dispose();
    await printer?.stop();
    await printables?.stop();
  });

  async function printing() {
    printables = await StandInPrintables.start();
    printer = await FakePrinter.start({ serial: X1C.serial, accessCode: X1C.accessCode });
    const source = new PrintablesSource({ apiUrl: printables.apiUrl, mediaUrl: printables.mediaUrl });
    app = await startTestApp({ printerMqttPort: printer.port, extraDesignPageSources: [source] });
    const { id } = await app.addPrinter(X1C);
    const scene = app.sceneStates(id);
    await printer.report({ gcode_state: "RUNNING", subtask_name: "benchy", mc_percent: 10 });
    await scene.waitFor((s) => s.printJobName === "benchy");
    return { id, scene };
  }

  it("a pasted Printables link shows the Design's images, title and stats in the Slideshow", async () => {
    const { id, scene } = await printing();
    printables.serve(3161, BENCHY);

    await app.attachDesignPage(id, BENCHY_PAGE);

    const state = await scene.waitFor((s) => s.designPage?.status === "fetched");
    expect(state.designPage).toMatchObject({ status: "fetched", url: BENCHY_PAGE, shortUrl: "printables.com/model/3161" });
    expect(state.slideshow.slides).toEqual([
      { type: "image", url: `${printables.mediaUrl}media/prints/3161/images/20206_70fde6a0/benchy.jpg` },
      { type: "image", url: `${printables.mediaUrl}media/prints/3161/images/20205_d6fc9f43/benchy-02.jpg` },
      { type: "title", title: "3D BENCHY", designer: "Prusa Research", site: "Printables" },
      {
        type: "stats",
        stats: [
          { kind: "likes", count: 23045 },
          { kind: "downloads", count: 608158 },
          { kind: "makes", count: 9148 },
        ],
      },
    ]);
  });

  it("a Design Printables doesn't have fails on the Control Page only, and Retry fetches it again", async () => {
    const { id, scene } = await printing();

    await app.attachDesignPage(id, BENCHY_PAGE);

    const failed = await app.controlStates().waitFor((c) => (c.printers[0]!.designPage as any)?.fetch === "failed");
    expect((failed.printers[0]!.designPage as any).error).toEqual({ code: "error.designPageDesignNotFound", params: { site: "Printables" } });
    expect(scene.latest.designPage).toMatchObject({ status: "link-only", url: BENCHY_PAGE, shortUrl: "printables.com/model/3161" });

    printables.serve(3161, BENCHY);
    expect((await app.retryDesignPage(id)).status).toBe(200);

    const fetched = await scene.waitFor((s) => s.designPage?.status === "fetched");
    expect(fetched.designPage.url).toBe(BENCHY_PAGE);
    expect(printables.requests).toEqual(["3161", "3161"]);
  });
});
