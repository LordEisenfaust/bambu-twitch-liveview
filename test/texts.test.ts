// Every text the app shows comes from the Language files (ADR 0003). Text keys
// are written out in full in the code ("control.addPrinter", never built from
// pieces), so this test can find them all.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = new URL("../src/", import.meta.url);
// A quoted key such as "control.addPrinter"; file names such as "scene.html" aren't keys.
const KEY = /["'`]((?:control|scene|error)\.(?!html["'`])[A-Za-z0-9.]+)["'`]/g;

const read = (path: string) => readFileSync(new URL(path, src), "utf8");
const language = (code: string) => JSON.parse(read(`pages/languages/${code}.json`)) as { texts: Record<string, string> };

function usedKeys(): Set<string> {
  const files = [
    ...readdirSync(src).filter((f) => f.endsWith(".ts")),
    ...readdirSync(new URL("pages/", src)).filter((f) => f.endsWith(".html")).map((f) => `pages/${f}`),
  ];
  return new Set(files.flatMap((file) => [...read(file).matchAll(KEY)].map((m) => m[1]!)));
}

describe("Language files", () => {
  it("English has every text the pages and the server use, and no unused ones", () => {
    const used = usedKeys();
    const english = Object.keys(language("en").texts);

    expect([...used].filter((key) => !english.includes(key)).sort()).toEqual([]);
    expect(english.filter((key) => !used.has(key)).sort()).toEqual([]);
  });

  it("German is complete", () => {
    const german = language("de").texts;

    expect(Object.keys(language("en").texts).filter((key) => typeof german[key] !== "string")).toEqual([]);
  });
});
