// The plate preview of each Printer's current Print Job: read once over FTPS
// when the Print Job starts and kept in memory for the Scene page to load.
import type { PrinterStatus } from "./printer-connection.ts";
import type { PrinterConfig } from "./printer-store.ts";
import { platePreviewReader, type PlatePreviewReader } from "./plate-preview.ts";

interface PlatePreview {
  /** Counts the Printer's Print Jobs; makes each Print Job's preview URL distinct. */
  printJob: number;
  png: Buffer | null;
}

export class PlatePreviews {
  private readonly reader: PlatePreviewReader;
  private readonly previews = new Map<string, PlatePreview>();
  private readonly onRead: (printerId: string) => void;

  /** `onRead` is called when a Printer's preview has been read. */
  constructor(options: { ftpsPort: number }, onRead: (printerId: string) => void) {
    this.reader = platePreviewReader({ port: options.ftpsPort });
    this.onRead = onRead;
  }

  /** A new Print Job: drops the previous plate preview and reads this one's, once. */
  read(printer: PrinterConfig, status: PrinterStatus): void {
    const printJob = (this.previews.get(printer.id)?.printJob ?? 0) + 1;
    this.previews.set(printer.id, { printJob, png: null });
    void this.reader.read(printer, status).then((png) => {
      // A newer Print Job or a removed Printer makes this read stale.
      if (!png || this.previews.get(printer.id)?.printJob !== printJob) return;
      this.previews.set(printer.id, { printJob, png });
      this.onRead(printer.id);
    });
  }

  /** Where the Scene page loads the Printer's plate preview; null while there is none. */
  url(printerId: string): string | null {
    const preview = this.previews.get(printerId);
    return preview?.png ? `/api/scenes/${encodeURIComponent(printerId)}/plate-preview.png?printJob=${preview.printJob}` : null;
  }

  png(printerId: string): Buffer | null {
    return this.previews.get(printerId)?.png ?? null;
  }

  drop(printerId: string): void {
    this.previews.delete(printerId);
  }

  close(): void {
    this.reader.close();
  }
}
