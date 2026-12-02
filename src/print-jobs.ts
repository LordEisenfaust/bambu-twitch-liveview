// Print Job tracking for one Printer: notices when a Print Job finishes, keeps
// the last finished Print Job, and knows whether the Done! card is still due.
import type { Clock } from "./clock.ts";
import type { DesignPage } from "./design-page.ts";
import type { PrinterStatus } from "./printer-connection.ts";

export interface FinishedPrintJob {
  name: string | null;
  /** ISO timestamp. */
  finishedAt: string;
  /** The Design Page that was attached when it finished. */
  designPage: DesignPage | null;
}

export interface PrintJobTrackerOptions {
  clock: Clock;
  /** How long the Done! card shows before the Scene turns to Printer idle. */
  doneMs: number;
  lastFinished: FinishedPrintJob | null;
  /** Called when a Print Job finishes, e.g. to persist it. */
  onFinished(job: FinishedPrintJob): void;
  /** Called when a Print Job starts, with the Printer's status at that moment. */
  onStarted?(status: PrinterStatus): void;
  /** Called when what the tracker reports changes without a new report (the Done! timeout). */
  onChange(): void;
}

const PRINTING = new Set(["PREPARE", "SLICING", "RUNNING", "PAUSE"]);
/** Printing states that begin a Print Job when entered from a non-printing state (IDLE / FINISH / FAILED). */
const STARTING = new Set(["PREPARE", "RUNNING"]);

export class PrintJobTracker {
  private previousState: unknown = undefined;
  private previousName: string | null = null;
  private current: DesignPage | null = null;
  private next: DesignPage | null = null;
  private finished: FinishedPrintJob | null;
  private doneUntil = 0;
  private cancelDoneTimer: (() => void) | undefined;
  private readonly options: PrintJobTrackerOptions;

  constructor(options: PrintJobTrackerOptions) {
    this.options = options;
    // Files written before Design Pages existed have none.
    this.finished = options.lastFinished && { ...options.lastFinished, designPage: options.lastFinished.designPage ?? null };
  }

  get lastFinished(): FinishedPrintJob | null {
    return this.finished;
  }

  /** The Design Page of the current Print Job, or of the most recent one until the next starts. */
  get designPage(): DesignPage | null {
    return this.current;
  }

  /** The Design Page pasted while no Print Job was running, waiting for the next Print Job. */
  get nextDesignPage(): DesignPage | null {
    return this.next;
  }

  /**
   * Attaches a Design Page pasted on the Control Page: to the running Print Job,
   * or, while none is running, as the next Print Job's. Null removes it.
   */
  attach(page: DesignPage | null): void {
    if (this.printing) this.current = page;
    else this.next = page;
    this.options.onChange();
  }

  /**
   * Swaps a Design Page the tracker holds for a new version of it (once fetched),
   * wherever it is held: current, next, or the last finished Print Job's.
   * Does nothing if the Design Page was replaced or removed meanwhile.
   */
  replace(old: DesignPage, updated: DesignPage): void {
    let changed = false;
    if (this.current === old) {
      this.current = updated;
      changed = true;
    }
    if (this.next === old) {
      this.next = updated;
      changed = true;
    }
    if (this.finished && this.finished.designPage === old) {
      this.finished = { ...this.finished, designPage: updated };
      this.options.onFinished(this.finished);
      changed = true;
    }
    if (changed) this.options.onChange();
  }

  /** True while the Done! card for the Print Job that just finished is due. */
  get showingDone(): boolean {
    return this.options.clock.now().getTime() < this.doneUntil;
  }

  /** Feeds the Printer's merged status after every report. */
  observe(status: PrinterStatus, printJobName: string | null): void {
    const state = status.gcode_state;
    if (state === undefined) return;
    const previousState = this.previousState;
    const previousName = this.previousName;
    this.previousState = state;
    if (printJobName) this.previousName = printJobName;
    const wasPrinting = PRINTING.has(previousState as string);
    const renamed = previousName !== null && printJobName !== null && printJobName !== previousName;
    if (STARTING.has(state as string) && !wasPrinting) this.start(status);
    else if (PRINTING.has(state as string) && wasPrinting && renamed) this.start(status);
    if (state === previousState) return;
    if (state === "FINISH" && wasPrinting) this.finish(printJobName);
    else if (state !== "FINISH") this.endDone();
  }

  private get printing(): boolean {
    return PRINTING.has(this.previousState as string);
  }

  /** A new Print Job: it takes the Design Page pasted as next, or none. */
  private start(status: PrinterStatus): void {
    this.current = this.next;
    this.next = null;
    this.options.onStarted?.(status);
  }

  close(): void {
    this.cancelDoneTimer?.();
  }

  private finish(name: string | null): void {
    const now = this.options.clock.now();
    this.finished = { name, finishedAt: now.toISOString(), designPage: this.current };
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
