import { afterEach, describe, expect, it } from "vitest";
import { startTestApp, type TestApp } from "./support/test-app.ts";

describe("pages", () => {
  let app: TestApp;
  afterEach(() => app?.dispose());

  it("serves the Control Page at the root", async () => {
    app = await startTestApp({ printerMqttPort: 1 });

    const res = await fetch(`${app.url}/`);

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/text\/html/);
    expect(await res.text()).toContain("/api/control/events");
  });

  it("serves a Printer's Scene page at its Scene URL, and 404 for an unknown Printer", async () => {
    app = await startTestApp({ printerMqttPort: 1 });
    const { sceneUrl } = await app.addPrinter({ name: "X1C", ip: "127.0.0.1", serial: "S", accessCode: "A" });

    const res = await fetch(sceneUrl);
    const unknown = await fetch(`${app.url}/scene/nope`);

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/text\/html/);
    expect(await res.text()).toContain("/api/scenes/");
    expect(unknown.status).toBe(404);
  });

  it("serves the Scene's font files, and 404 for an unknown one", async () => {
    app = await startTestApp({ printerMqttPort: 1 });

    const res = await fetch(`${app.url}/fonts/geist-latin.woff2`);
    const unknown = await fetch(`${app.url}/fonts/nope.woff2`);
    const outside = await fetch(`${app.url}/fonts/..%2Fscene.html`);

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("font/woff2");
    expect((await res.arrayBuffer()).byteLength).toBeGreaterThan(1000);
    expect(unknown.status).toBe(404);
    expect(outside.status).toBe(404);
  });
});
