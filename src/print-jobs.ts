// Print Job tracking for one Printer: notices when a Print Job finishes, keeps
// the last finished Print Job, and knows whether the Done! card is still due.
import type { Clock } from "./clock.ts";
import type { PrinterStatus } from "./printer-connection.ts";

export interface FinishedPrintJob {
  name: string | null;
  /** ISO timestamp. */
  finishedAt: string;
}

export interface PrintJobTrackerOptions {
  clock: Clock;
  /** How long the Done! card shows before the Scene turns to Printer idle. */
  doneMs: number;
  lastFinished: FinishedPrintJob | null;
  /** Called when a Print Job finishes, e.g. to persist it. */
  onFinished(job: FinishedPrintJob): void;
  /** Called when what the tracker reports changes without a new report (the Done! timeout). */
  onChange(): void;
}

const PRINTING = new Set(["PREPARE", "SLICING", "RUNNING", "PAUSE"]);

export class PrintJobTracker {
  private previousState: unknown = undefined;
  private finished: FinishedPrintJob | null;
  private doneUntil = 0;
  private cancelDoneTimer: (() => void) | undefined;
  private readonly options: PrintJobTrackerOptions;

  constructor(options: PrintJobTrackerOptions) {
    this.options = options;
    this.finished = options.lastFinished;
  }

  get lastFinished(): FinishedPrintJob | null {
    return this.finished;
  }

  /** True while the Done! card for the Print Job that just finished is due. */
  get showingDone(): boolean {
    return this.options.clock.now().getTime() < this.doneUntil;
  }

  /** Feeds the Printer's merged status after every report. */
  observe(status: PrinterStatus, printJobName: string | null): void {
    const state = status.gcode_state;
    if (state === undefined || state === this.previousState) return;
    const wasPrinting = PRINTING.has(this.previousState as string);
    this.previousState = state;
    if (state === "FINISH" && wasPrinting) this.finish(printJobName);
    else if (state !== "FINISH") this.endDone();
  }

  close(): void {
    this.cancelDoneTimer?.();
  }

  private finish(name: string | null): void {
    const now = this.options.clock.now();
    this.finished = { name, finishedAt: now.toISOString() };
    this.options.onFinished(this.finished);
    this.cancelDoneTimer?.();
    this.doneUntil = now.getTime() + this.options.doneMs;
    this.cancelDoneTimer = this.options.clock.after(this.options.doneMs, () => {
      this.cancelDoneTimer = undefined;
      this.options.onChange();
    });
  }

  private endDone(): void {
    this.cancelDoneTimer?.();
    this.cancelDoneTimer = undefined;
    this.doneUntil = 0;
  }
}
