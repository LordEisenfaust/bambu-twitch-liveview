// The Printers the streamer set up and the chosen Language, kept in a local JSON config file.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { storedDesignPage } from "./design-page.ts";
import type { FinishedPrintJob } from "./print-jobs.ts";

export interface PrinterConfig {
  /** Short id used in the Printer's Scene URL. */
  id: string;
  name: string;
  ip: string;
  serial: string;
  accessCode: string;
}

export type NewPrinter = Omit<PrinterConfig, "id">;

interface ConfigFile {
  printers: PrinterConfig[];
  /** The last finished Print Job per Printer id, for the idle card. */
  lastFinishedPrintJobs?: Record<string, FinishedPrintJob>;
  /** The chosen Language's code; absent until the streamer chooses one. */
  language?: string;
}

export class PrinterStore {
  private printers: PrinterConfig[] = [];
  private lastFinishedPrintJobs: Record<string, FinishedPrintJob> = {};
  private chosenLanguage: string | null = null;
  private readonly path: string;
  private saving: Promise<void> = Promise.resolve();

  private constructor(path: string) {
    this.path = path;
  }

  static async open(path: string): Promise<PrinterStore> {
    const store = new PrinterStore(path);
    try {
      const file = JSON.parse(await readFile(path, "utf8")) as Partial<ConfigFile>;
      store.printers = file.printers ?? [];
      store.lastFinishedPrintJobs = Object.fromEntries(
        Object.entries(file.lastFinishedPrintJobs ?? {}).map(([id, printJob]) => [id, { ...printJob, designPage: storedDesignPage(printJob.designPage) }]),
      );
      store.chosenLanguage = typeof file.language === "string" ? file.language : null;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    return store;
  }

  list(): PrinterConfig[] {
    return [...this.printers];
  }

  get(id: string): PrinterConfig | undefined {
    return this.printers.find((p) => p.id === id);
  }

  async add(printer: NewPrinter): Promise<PrinterConfig> {
    const saved = { id: this.uniqueId(printer.name), ...printer };
    this.printers.push(saved);
    await this.save();
    return saved;
  }

  /** Changes a Printer's settings; its id, and so its Scene URL, stays the same. */
  async update(id: string, change: NewPrinter): Promise<PrinterConfig | undefined> {
    const index = this.printers.findIndex((p) => p.id === id);
    if (index === -1) return undefined;
    const saved = { ...change, id };
    this.printers[index] = saved;
    await this.save();
    return saved;
  }

  async remove(id: string): Promise<boolean> {
    const before = this.printers.length;
    this.printers = this.printers.filter((p) => p.id !== id);
    if (this.printers.length === before) return false;
    delete this.lastFinishedPrintJobs[id];
    await this.save();
    return true;
  }

  lastFinishedPrintJob(printerId: string): FinishedPrintJob | null {
    return this.lastFinishedPrintJobs[printerId] ?? null;
  }

  async setLastFinishedPrintJob(printerId: string, printJob: FinishedPrintJob): Promise<void> {
    this.lastFinishedPrintJobs[printerId] = printJob;
    await this.save();
  }

  /** The chosen Language's code; null until the streamer chooses one. */
  get language(): string | null {
    return this.chosenLanguage;
  }

  async setLanguage(code: string): Promise<void> {
    this.chosenLanguage = code;
    await this.save();
  }

  private uniqueId(name: string): string {
    const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "printer";
    let id = base;
    for (let n = 2; this.get(id); n++) id = `${base}-${n}`;
    return id;
  }

  /** Resolves once every change so far is on disk. */
  async flush(): Promise<void> {
    await this.saving.catch(() => {});
  }

  /** Writes the file; writes run one after another so they never interleave. */
  private save(): Promise<void> {
    const write = async () => {
      const file: ConfigFile = {
        printers: this.printers,
        lastFinishedPrintJobs: this.lastFinishedPrintJobs,
        ...(this.chosenLanguage ? { language: this.chosenLanguage } : {}),
      };
      await mkdir(dirname(this.path), { recursive: true });
      const tmp = `${this.path}.tmp`;
      await writeFile(tmp, JSON.stringify(file, null, 2) + "\n", { mode: 0o600 });
      await rename(tmp, this.path);
    };
    this.saving = this.saving.catch(() => {}).then(write);
    return this.saving;
  }
}
