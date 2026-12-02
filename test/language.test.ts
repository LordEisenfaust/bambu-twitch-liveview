import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { startTestApp, type TestApp } from "./support/test-app.ts";

describe("Choosing the Language on the Control Page", () => {
  let app: TestApp;
  let languagesDir: string | undefined;
  afterEach(async () => {
    await app?.dispose();
    if (languagesDir) await rm(languagesDir, { recursive: true, force: true });
    languagesDir = undefined;
  });

  /** A languages folder with English and the given extra files. */
  async function languagesWith(files: Record<string, string>): Promise<string> {
    languagesDir = await mkdtemp(join(tmpdir(), "btl-languages-"));
    const en = { name: "English", format: "en-GB", texts: { "a.one": "One", "a.two": "Two", "a.three": "Three", "a.four": "Four" } };
    await writeFile(join(languagesDir, "en.json"), JSON.stringify(en));
    for (const [file, content] of Object.entries(files)) await writeFile(join(languagesDir, file), content);
    return languagesDir;
  }

  it("starts in English and lists English and Deutsch, each complete", async () => {
    app = await startTestApp({ printerMqttPort: 1 });

    const state = await app.controlStates().waitFor(() => true);

    expect(state.language).toEqual({
      current: "en",
      available: [
        { code: "de", name: "Deutsch", percent: 100 },
        { code: "en", name: "English", percent: 100 },
      ],
    });
  });

  it("is saved, survives a restart, and reaches open Scenes and Control Pages live", async () => {
    app = await startTestApp({ printerMqttPort: 1 });
    const { id } = await app.addPrinter({ name: "X1C", ip: "127.0.0.1", serial: "S", accessCode: "A" });
    const scene = app.sceneStates(id);
    const control = app.controlStates();
    await scene.waitFor((s) => s.language === "en");

    expect((await app.setLanguage("de")).status).toBe(200);

    await scene.waitFor((s) => s.language === "de");
    await control.waitFor((s) => s.language.current === "de");
    await app.stop();
    app = await startTestApp({ printerMqttPort: 1, configDir: app.configDir });
    expect((await app.controlStates().waitFor(() => true)).language.current).toBe("de");
  });

  it("rejects a Language that doesn't exist", async () => {
    app = await startTestApp({ printerMqttPort: 1 });

    const res = await app.setLanguage("xx");

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: { code: "error.unknownLanguage", params: { code: "xx" } } });
  });

  it("gives a Language's texts with English filling the gaps, and its completeness", async () => {
    const dir = await languagesWith({
      "fr.json": JSON.stringify({ name: "Français", format: "fr-FR", texts: { "a.one": "Un", "a.two": "Deux", "a.three": "Trois" } }),
    });
    app = await startTestApp({ printerMqttPort: 1, languagesDir: dir });

    const state = await app.controlStates().waitFor(() => true);
    const fr = await (await fetch(`${app.url}/api/languages/fr`)).json();

    expect(state.language.available).toContainEqual({ code: "fr", name: "Français", percent: 75 });
    expect(fr).toEqual({
      code: "fr",
      name: "Français",
      format: "fr-FR",
      texts: { "a.one": "Un", "a.two": "Deux", "a.three": "Trois", "a.four": "Four" },
    });
  });

  it("skips a Language file that isn't valid JSON and still starts", async () => {
    const dir = await languagesWith({ "xx.json": "{ not json" });
    app = await startTestApp({ printerMqttPort: 1, languagesDir: dir });

    const state = await app.controlStates().waitFor(() => true);

    expect(state.language.available.map((l: { code: string }) => l.code)).toEqual(["en"]);
  });

  it("falls back to English when the saved Language is gone", async () => {
    app = await startTestApp({ printerMqttPort: 1 });
    await app.setLanguage("de");
    await app.stop();
    app = await startTestApp({ printerMqttPort: 1, configDir: app.configDir, languagesDir: await languagesWith({}) });

    expect((await app.controlStates().waitFor(() => true)).language.current).toBe("en");
  });
});
