// The Languages the Control Page and the Scene can show their text in: one JSON
// file per Language in a folder, found when the app starts (ADR 0003). English
// is the complete reference; a text another Language lacks is shown in English.
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

/** The Language used when none is chosen, and the one every other Language falls back to. */
export const REFERENCE_LANGUAGE = "en";

const LANGUAGE_FILE = /^([a-z]{2,3}(?:-[A-Za-z0-9]+)*)\.json$/;

interface LanguageFile {
  /** The Language's name in itself, such as "Deutsch". */
  name: string;
  /** How times and numbers are written, as a BCP 47 code such as "de-DE". */
  format: string;
  texts: Record<string, string>;
}

/** A Language as the Control Page's menu lists it. */
export interface LanguageChoice {
  code: string;
  name: string;
  /** Share of the English texts this Language has, rounded down. */
  percent: number;
}

/** What a page needs to show its text in a Language. */
export interface LanguageTexts {
  code: string;
  name: string;
  format: string;
  /** Every text, the missing ones in English. */
  texts: Record<string, string>;
}

export class Languages {
  private readonly files: Map<string, LanguageFile>;

  private constructor(files: Map<string, LanguageFile>) {
    this.files = files;
  }

  /**
   * Reads every Language file in `dir`; a file that isn't a valid Language file is skipped with a warning.
   * Throws without a valid `en.json`: English is the reference every other Language falls back to.
   */
  static async load(dir: string): Promise<Languages> {
    const files = new Map<string, LanguageFile>();
    for (const file of (await readdir(dir)).sort()) {
      const code = file.match(LANGUAGE_FILE)?.[1];
      if (!code) continue;
      try {
        files.set(code, parseLanguageFile(await readFile(join(dir, file), "utf8")));
      } catch (error) {
        console.warn(`Skipping the Language file ${file}: ${(error as Error).message}`);
      }
    }
    if (!files.has(REFERENCE_LANGUAGE)) throw new Error(`No ${REFERENCE_LANGUAGE}.json in ${dir}`);
    return new Languages(files);
  }

  /** Whether there is a Language with this code. */
  has(code: string): boolean {
    return this.files.has(code);
  }

  /** The Languages to choose from, by name. */
  choices(): LanguageChoice[] {
    const reference = Object.keys(this.reference.texts);
    return [...this.files]
      .map(([code, file]) => {
        const translated = reference.filter((key) => typeof file.texts[key] === "string").length;
        const percent = reference.length ? Math.floor((translated / reference.length) * 100) : 100;
        return { code, name: file.name, percent };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  /** A Language's texts with English filling the gaps; null for an unknown Language. */
  texts(code: string): LanguageTexts | null {
    const file = this.files.get(code);
    if (!file) return null;
    return { code, name: file.name, format: file.format, texts: { ...this.reference.texts, ...file.texts } };
  }

  private get reference(): LanguageFile {
    return this.files.get(REFERENCE_LANGUAGE)!;
  }
}

function parseLanguageFile(json: string): LanguageFile {
  const raw = JSON.parse(json) as Partial<LanguageFile> | null;
  if (typeof raw?.name !== "string" || !raw.name) throw new Error("no name");
  if (typeof raw.format !== "string" || !raw.format) throw new Error("no format");
  const texts = Object.fromEntries(Object.entries(raw.texts ?? {}).filter(([, text]) => typeof text === "string"));
  return { name: raw.name, format: raw.format, texts };
}
