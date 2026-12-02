// Print Job tracking for one Printer: notices when a Print Job finishes, keeps
// the last finished Print Job, and knows whether the Done! card is still due.
import type { Clock } from "./clock.ts";
import type { DesignPage } from "./design-page.ts";
import type { PrinterStatus } from "./printer-connection.ts";
import { isPrinting, isStarting, printJobName, printJobState, type PrintJobState } from "./print-job-state.ts";

export interface FinishedPrintJob {
  name: string | null;
  /** ISO timestamp. */
  finishedAt: string;
  /** The Design Page that was attached when it finished. */
  designPage: DesignPage | null;
}

/** Which Design Page the Control Page acts on: the one the Scene shows, or the next Print Job's. */
export type DesignPageTarget = "scene" | "next";

export interface PrintJobTrackerOptions {
  clock: Clock;
  /** How long the Done! card shows before the Scene turns to Printer idle. */
  doneMs: number;
  lastFinished: FinishedPrintJob | null;
  /** Called when the last finished Print Job changes, e.g. to persist it. */
  onLastFinishedChange(printJob: FinishedPrintJob): void;
  /**
   * Called when a Print Job starts, with the Printer's status at that moment,
   * and again if its name settles while it prepares (e.g. to read its plate preview).
   */
  onStarted?(status: PrinterStatus): void;
  /** Called when the current Print Job finishes and becomes the last finished one. */
  onFinished?(): void;
  /** Called when what the tracker reports changes without a new report (the Done! timeout). */
  onChange(): void;
}

export class PrintJobTracker {
  private previousState: PrintJobState | null = null;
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

  /**
   * True while the Scene shows the last finished Print Job rather than the
   * current one: on the Done! and Printer idle cards (FINISH, IDLE).
   */
  get showingLastFinished(): boolean {
    return this.previousState === "finished" || this.previousState === "idle";
  }

  /**
   * The Design Page the Scene shows: the last finished Print Job's while
   * `showingLastFinished`, else the current (or most recent) Print Job's.
   */
  get designPage(): DesignPage | null {
    return this.showingLastFinished ? (this.finished?.designPage ?? null) : this.current;
  }

  /** The Design Page pasted while no Print Job was running, waiting for the next Print Job. */
  get nextDesignPage(): DesignPage | null {
    return this.next;
  }

  /**
   * Attaches a Design Page pasted on the Control Page to `target`: the Print
   * Job the Scene shows, or the next Print Job. By default: to the running
   * Print Job, or, while none is running, as the next Print Job's.
   */
  attach(page: DesignPage, target: DesignPageTarget | null = null): void {
    if ((target ?? (this.printing ? "scene" : "next")) === "scene") this.setShown(page);
    else this.next = page;
    this.options.onChange();
  }

  /**
   * Removes the Design Page of `target`. By default: the running Print Job's;
   * while none is running, the one held as next, else the one the Scene shows.
   */
  remove(target: DesignPageTarget | null = null): void {
    if ((target ?? (this.printing || !this.next ? "scene" : "next")) === "scene") this.setShown(null);
    else this.next = null;
    this.options.onChange();
  }

  /** Sets the Design Page the Scene shows: the last finished Print Job's on Done! / Printer idle, else the current one's. */
  private setShown(page: DesignPage | null): void {
    if (!this.showingLastFinished) {
      this.current = page;
    } else if (this.finished) {
      this.finished = { ...this.finished, designPage: page };
      this.options.onLastFinishedChange(this.finished);
    }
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
      this.options.onLastFinishedChange(this.finished);
      changed = true;
    }
    if (changed) this.options.onChange();
  }

  /** True while the Done! card for the Print Job that just finished is due. */
  get showingDone(): boolean {
    return this.options.clock.now().getTime() < this.doneUntil;
  }

  /** Feeds the Printer's merged status after every report. */
  observe(status: PrinterStatus): void {
    const state = printJobState(status);
    if (state === null) return;
    const name = printJobName(status);
    const previousState = this.previousState;
    const previousName = this.previousName;
    this.previousState = state;
    if (name) this.previousName = name;
    const wasPrinting = isPrinting(previousState);
    const renamed = previousName !== null && name !== null && name !== previousName;
    if (isStarting(state) && !wasPrinting) this.start(status);
    // While a print prepares, the Printer may still report the previous Print Job's
    // name; the real name arriving then is the same Print Job, not a new one.
    else if (isPrinting(state) && renamed && previousState === "preparing") this.options.onStarted?.(status);
    else if (isPrinting(state) && wasPrinting && renamed) this.start(status);
    if (state === previousState) return;
    if (state === "finished" && wasPrinting) this.finish(name);
    else if (state !== "finished") this.endDone();
  }

  close(): void {
    this.cancelDoneTimer?.();
  }

  private get printing(): boolean {
    return isPrinting(this.previousState);
  }

  /** A new Print Job: it takes the Design Page pasted as next, or none. */
  private start(status: PrinterStatus): void {
    this.current = this.next;
    this.next = null;
    this.options.onStarted?.(status);
  }

  private finish(name: string | null): void {
    const now = this.options.clock.now();
    this.finished = { name, finishedAt: now.toISOString(), designPage: this.current };
    this.options.onLastFinishedChange(this.finished);
    this.options.onFinished?.();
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
