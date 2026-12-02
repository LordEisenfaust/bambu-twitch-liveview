// The plate previews of each Printer's Print Jobs: the current one's, read
// once over FTPS when it starts, and the last finished one's, kept for the
// Done! and Printer idle cards. Held in memory for the Scene page to load.
import type { PrinterStatus } from "./printer-connection.ts";
import type { PrinterConfig } from "./printer-store.ts";
import { platePreviewReader, type PlatePreviewReader } from "./plate-preview.ts";
import type { PlatePreviewUrls } from "./scene-state.ts";

interface PlatePreview {
  /** Counts the Printer's reads; makes each preview's URL distinct. */
  number: number;
  png: Buffer | null;
}

interface PrinterPreviews {
  reads: number;
  current: PlatePreview | null;
  lastFinished: PlatePreview | null;
}

export class PlatePreviews {
  private readonly reader: PlatePreviewReader;
  private readonly printers = new Map<string, PrinterPreviews>();
  private readonly onRead: (printerId: string) => void;

  /** `onRead` is called when a Printer's preview has been read. */
  constructor(options: { ftpsPort: number }, onRead: (printerId: string) => void) {
    this.reader = platePreviewReader({ port: options.ftpsPort });
    this.onRead = onRead;
  }

  /** A Print Job started (or its name settled): drops the current preview and reads this one's, once. */
  read(printer: PrinterConfig, status: PrinterStatus): void {
    const previews = this.of(printer.id);
    const preview: PlatePreview = { number: ++previews.reads, png: null };
    previews.current = preview;
    void this.reader.read(printer, status).then((png) => {
      // A newer read or a removed Printer makes this read stale.
      if (!png || this.printers.get(printer.id) !== previews) return;
      if (previews.current !== preview && previews.lastFinished !== preview) return;
      preview.png = png;
      this.onRead(printer.id);
    });
  }

  /** The current Print Job finished: its preview becomes the last finished Print Job's. */
  finished(printerId: string): void {
    const previews = this.of(printerId);
    previews.lastFinished = previews.current;
  }

  /** Where the Scene page loads the Printer's plate previews; null where there is none. */
  urls(printerId: string): PlatePreviewUrls {
    const previews = this.printers.get(printerId);
    const url = (preview: PlatePreview | null | undefined) =>
      preview?.png ? `/api/scenes/${encodeURIComponent(printerId)}/plate-preview.png?n=${preview.number}` : null;
    return { current: url(previews?.current), lastFinished: url(previews?.lastFinished) };
  }

  /** The PNG behind a preview URL's number. */
  png(printerId: string, number: number): Buffer | null {
    const previews = this.printers.get(printerId);
    return [previews?.current, previews?.lastFinished].find((p) => p?.number === number)?.png ?? null;
  }

  drop(printerId: string): void {
    this.printers.delete(printerId);
  }

  close(): void {
    this.reader.close();
  }

  private of(printerId: string): PrinterPreviews {
    let previews = this.printers.get(printerId);
    if (!previews) this.printers.set(printerId, (previews = { reads: 0, current: null, lastFinished: null }));
    return previews;
  }
}
