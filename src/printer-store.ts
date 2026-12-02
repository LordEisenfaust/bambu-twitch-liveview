// The Printers the streamer set up, kept in a local JSON config file.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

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
}

export class PrinterStore {
  private printers: PrinterConfig[] = [];
  private readonly path: string;

  private constructor(path: string) {
    this.path = path;
  }

  static async open(path: string): Promise<PrinterStore> {
    const store = new PrinterStore(path);
    try {
      const file = JSON.parse(await readFile(path, "utf8")) as Partial<ConfigFile>;
      store.printers = file.printers ?? [];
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
    await this.save();
    return true;
  }

  private uniqueId(name: string): string {
    const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "printer";
    let id = base;
    for (let n = 2; this.get(id); n++) id = `${base}-${n}`;
    return id;
  }

  private async save(): Promise<void> {
    const file: ConfigFile = { printers: this.printers };
    await mkdir(dirname(this.path), { recursive: true });
    const tmp = `${this.path}.tmp`;
    await writeFile(tmp, JSON.stringify(file, null, 2) + "\n", { mode: 0o600 });
    await rename(tmp, this.path);
  }
}
