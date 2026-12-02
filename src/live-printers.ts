// The live side of the configured Printers: one connection per Printer and
// its Print Job tracking, kept across edits of the Printer's settings.
import type { Clock } from "./clock.ts";
import { PrinterConnection, type PrinterConnectionState, type PrinterStatus } from "./printer-connection.ts";
import type { PrinterConfig, PrinterStore } from "./printer-store.ts";
import { PrintJobTracker, type FinishedPrintJob } from "./print-jobs.ts";

export interface LivePrintersOptions {
  store: PrinterStore;
  clock: Clock;
  mqttPort: number;
  reconnectMs: number;
  doneMs: number;
  /** Called when a Printer's status or Print Job tracking changes. */
  onChange(printerId: string): void;
  /** Called when a Printer's Print Job starts, with the Printer's status at that moment. */
  onPrintJobStarted(printerId: string, status: PrinterStatus): void;
  /** Called when a Printer's Print Job finishes. */
  onPrintJobFinished(printerId: string): void;
}

export interface LivePrinter {
  /** The Printer's connection and merged status. */
  live: PrinterConnectionState;
  printJobs: PrintJobTracker;
}

export class LivePrinters {
  private readonly options: LivePrintersOptions;
  private readonly connections = new Map<string, PrinterConnection>();
  private readonly trackers = new Map<string, PrintJobTracker>();

  constructor(options: LivePrintersOptions) {
    this.options = options;
  }

  get(printerId: string): LivePrinter | undefined {
    const connection = this.connections.get(printerId);
    const printJobs = this.trackers.get(printerId);
    return connection && printJobs ? { live: connection.current, printJobs } : undefined;
  }

  /** Connects to the Printer with its current settings, replacing any earlier connection to it. */
  connect(printer: PrinterConfig): void {
    // An edited Printer keeps its Print Job tracking; only the connection is replaced.
    const tracker = this.trackers.get(printer.id) ?? this.track(printer.id);
    const previous = this.connections.get(printer.id);
    const connection: PrinterConnection = new PrinterConnection(printer, {
      port: this.options.mqttPort,
      clock: this.options.clock,
      reconnectMs: this.options.reconnectMs,
      maxReconnectMs: 60_000,
      onChange: (state) => {
        // A replaced or closed connection no longer speaks for the Printer.
        if (this.connections.get(printer.id) !== connection) return;
        tracker.observe(state.status);
        this.options.onChange(printer.id);
      },
    });
    this.connections.set(printer.id, connection);
    void previous?.close();
  }

  /** Disconnects a removed Printer and forgets its Print Jobs. */
  async remove(printerId: string): Promise<void> {
    const connection = this.connections.get(printerId);
    this.connections.delete(printerId);
    this.trackers.get(printerId)?.close();
    this.trackers.delete(printerId);
    await connection?.close();
  }

  async close(): Promise<void> {
    for (const tracker of this.trackers.values()) tracker.close();
    await Promise.all([...this.connections.values()].map((c) => c.close()));
  }

  private track(printerId: string): PrintJobTracker {
    const { store } = this.options;
    const tracker = new PrintJobTracker({
      clock: this.options.clock,
      doneMs: this.options.doneMs,
      lastFinished: store.lastFinishedPrintJob(printerId),
      onLastFinishedChange: (printJob: FinishedPrintJob) => {
        if (!store.get(printerId)) return;
        store.setLastFinishedPrintJob(printerId, printJob).catch((error) => {
          console.error(`Can't save the last finished Print Job of ${printerId}:`, error);
        });
      },
      onStarted: (status) => this.options.onPrintJobStarted(printerId, status),
      onFinished: () => this.options.onPrintJobFinished(printerId),
      onChange: () => this.options.onChange(printerId),
    });
    this.trackers.set(printerId, tracker);
    return tracker;
  }
}
