// Print Job tracking for one Printer: notices when a Print Job starts and
// finishes, keeps one record per Print Job (current, next and last finished),
// knows whether the Done! card is still due, and answers the Shown Print Job:
// its name, Design Page and Plate preview, always from the same Print Job.
// It treats a Design Page as opaque: the Printer decides what one holds.
import type { Clock } from "./clock.ts";
import type { DesignPage } from "./design-page.ts";
import type { PrinterStatus } from "./printer-connection.ts";
import { isPrinting, isStarting, printJobName, printJobState, type PrintJobState } from "./print-job-state.ts";

/** The last finished Print Job; as persisted, its Design Page is a plain `DesignPage`. */
export interface FinishedPrintJob<P = DesignPage> {
  name: string | null;
  /** ISO timestamp. */
  finishedAt: string;
  /** The Design Page that was attached when it finished. */
  designPage: P | null;
}

/** A Print Job's Plate preview, as read once when it started. */
export interface PlatePreview {
  /** Counts the Printer's reads; makes each preview's URL distinct. */
  number: number;
  /** null until read, and when it couldn't be read. */
  png: Buffer | null;
}

/** A Print Job as the Scene shows it: its name, Design Page and Plate preview. */
export interface PrintJob<P> {
  name: string | null;
  designPage: P | null;
  platePreview: PlatePreview | null;
}

/** Which Design Page the Control Page acts on: the one the Scene shows, or the next Print Job's. */
export type DesignPageTarget = "scene" | "next";

export interface PrintJobTrackerOptions<P> {
  clock: Clock;
  /** How long the Done! card shows before the Scene turns to Printer idle. */
  doneMs: number;
  /** The last finished Print Job as persisted; it has no Plate preview. */
  lastFinished: FinishedPrintJob<P> | null;
  /** Called when the last finished Print Job changes, e.g. to persist it. */
  onLastFinishedChange(printJob: FinishedPrintJob<P>): void;
  /**
   * Reads the Plate preview of the Print Job the Printer's status describes;
   * null when it can't. Called when a Print Job starts, and again if its name
   * settles while it prepares.
   */
  readPlatePreview(status: PrinterStatus): Promise<Buffer | null>;
  /** Called when what the tracker reports changes without a new report (the Done! timeout, a Plate preview read). */
  onChange(): void;
}

type LastFinished<P> = FinishedPrintJob<P> & { platePreview: PlatePreview | null };

export class PrintJobTracker<P> {
  private previousState: PrintJobState | null = null;
  private previousName: string | null = null;
  private current: PrintJob<P> = { name: null, designPage: null, platePreview: null };
  private next: P | null = null;
  private finished: LastFinished<P> | null;
  private previewReads = 0;
  private doneUntil = 0;
  private cancelDoneTimer: (() => void) | undefined;
  private closed = false;
  private readonly options: PrintJobTrackerOptions<P>;

  constructor(options: PrintJobTrackerOptions<P>) {
    this.options = options;
    // Files written before Design Pages existed have none.
    this.finished = options.lastFinished && { ...options.lastFinished, designPage: options.lastFinished.designPage ?? null, platePreview: null };
  }

  /** The last finished Print Job, as persisted. */
  get lastFinished(): FinishedPrintJob<P> | null {
    return this.finished && stored(this.finished);
  }

  /**
   * The Shown Print Job: on the Done! and Printer idle cards (FINISH, IDLE)
   * the last finished one, else the current one.
   */
  get shown(): PrintJob<P> {
    const printJob = this.showingLastFinished ? this.finished : this.current;
    return { name: printJob?.name ?? null, designPage: printJob?.designPage ?? null, platePreview: printJob?.platePreview ?? null };
  }

  /** The Design Page pasted while no Print Job was running, waiting for the next Print Job. */
  get nextDesignPage(): P | null {
    return this.next;
  }

  /** The PNG behind a Plate preview's number; null if neither the current nor the last finished Print Job has it. */
  platePreviewPng(number: number): Buffer | null {
    return [this.current.platePreview, this.finished?.platePreview].find((p) => p?.number === number)?.png ?? null;
  }

  /**
   * Attaches a Design Page pasted on the Control Page to `target`: the Shown
   * Print Job, or the next Print Job. By default: to the running Print Job,
   * or, while none is running, as the next Print Job's.
   */
  attach(page: P, target: DesignPageTarget | null = null): void {
    if ((target ?? (this.printing ? "scene" : "next")) === "scene") this.setShown(page);
    else this.next = page;
    this.options.onChange();
  }

  /**
   * Removes the Design Page of `target`. By default: the running Print Job's;
   * while none is running, the one held as next, else the Shown Print Job's.
   */
  remove(target: DesignPageTarget | null = null): void {
    if ((target ?? (this.printing || !this.next ? "scene" : "next")) === "scene") this.setShown(null);
    else this.next = null;
    this.options.onChange();
  }

  /** Tells the tracker a Design Page it may hold changed (e.g. was fetched): persists and reports the change if it does. */
  changed(page: P): void {
    if (!this.holds(page)) return;
    if (this.finished?.designPage === page) this.options.onLastFinishedChange(stored(this.finished));
    this.options.onChange();
  }

  /** True while the Done! card for the Print Job that just finished is due. */
  get showingDone(): boolean {
    return this.options.clock.now().getTime() < this.doneUntil;
  }

  /** Feeds the Printer's merged status after every report. */
  observe(status: PrinterStatus): void {
    const state = printJobState(status);
    const name = printJobName(status);
    if (state === null) {
      if (name) this.current.name = name;
      return;
    }
    const previousState = this.previousState;
    const previousName = this.previousName;
    this.previousState = state;
    if (name) this.previousName = name;
    const wasPrinting = isPrinting(previousState);
    const renamed = previousName !== null && name !== null && name !== previousName;
    if (isStarting(state) && !wasPrinting) this.start(status, name);
    else if (isPrinting(state) && wasPrinting && renamed && previousState !== "preparing") this.start(status, name);
    else {
      if (name) this.current.name = name;
      // While a print prepares, the Printer may still report the previous Print Job's
      // name; the real name arriving then is the same Print Job, not a new one.
      if (isPrinting(state) && renamed && previousState === "preparing") this.readPlatePreview(this.current, status);
    }
    if (state === previousState) return;
    if (state === "finished" && wasPrinting) this.finish(name);
    else if (state !== "finished") this.endDone();
  }

  close(): void {
    this.closed = true;
    this.cancelDoneTimer?.();
  }

  /** True while the Scene shows the last finished Print Job rather than the current one. */
  private get showingLastFinished(): boolean {
    return this.previousState === "finished" || this.previousState === "idle";
  }

  private get printing(): boolean {
    return isPrinting(this.previousState);
  }

  /** Sets the Shown Print Job's Design Page. */
  private setShown(page: P | null): void {
    if (!this.showingLastFinished) {
      this.current.designPage = page;
    } else if (this.finished) {
      this.finished = { ...this.finished, designPage: page };
      this.options.onLastFinishedChange(stored(this.finished));
    }
  }

  /** True if `page` is held as the current, next or last finished Print Job's Design Page. */
  private holds(page: P): boolean {
    return this.current.designPage === page || this.next === page || this.finished?.designPage === page;
  }

  /** A new Print Job: it takes the Design Page pasted as next, or none, and reads its own Plate preview. */
  private start(status: PrinterStatus, name: string | null): void {
    this.current = { name, designPage: this.next, platePreview: null };
    this.next = null;
    this.readPlatePreview(this.current, status);
  }

  /** Drops the Print Job's Plate preview and reads it again, once. */
  private readPlatePreview(printJob: PrintJob<P>, status: PrinterStatus): void {
    const preview: PlatePreview = { number: ++this.previewReads, png: null };
    printJob.platePreview = preview;
    void this.options.readPlatePreview(status).then((png) => {
      // A newer read, a Print Job the tracker no longer holds, or a closed tracker makes this read stale.
      if (!png || this.closed) return;
      if (this.current.platePreview !== preview && this.finished?.platePreview !== preview) return;
      preview.png = png;
      this.options.onChange();
    });
  }

  private finish(name: string | null): void {
    const now = this.options.clock.now();
    this.finished = { name, finishedAt: now.toISOString(), designPage: this.current.designPage, platePreview: this.current.platePreview };
    this.options.onLastFinishedChange(stored(this.finished));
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

/** The last finished Print Job without its Plate preview, which is never persisted. */
function stored<P>({ name, finishedAt, designPage }: LastFinished<P>): FinishedPrintJob<P> {
  return { name, finishedAt, designPage };
}
