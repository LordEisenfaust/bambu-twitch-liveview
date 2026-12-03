// A Printer, live: one physical Printer the streamer set up. It owns its
// connection, its Print Job tracking, its plate previews and its Design Pages
// (with how each one's fetch is going), and answers what its Scene and its row
// on the Control Page show. The app keeps only what all Printers share.
import type { Clock } from "./clock.ts";
import { fetchedDesignPage, shortUrl, type DesignPage } from "./design-page.ts";
import { DesignPageSources, type DesignPageSource } from "./design-page-sources.ts";
import { message, MessageError, type Message } from "./message.ts";
import { platePreviewReader, type PlatePreviewReader } from "./plate-preview.ts";
import { PrinterConnection, type Connection, type PrinterStatus } from "./printer-connection.ts";
import type { PrinterConfig, PrinterStore } from "./printer-store.ts";
import { printJobName, printJobState, type PrintJobState } from "./print-job-state.ts";
import { PrintJobTracker, type DesignPageTarget, type FinishedPrintJob } from "./print-jobs.ts";
import { progressOf, sceneState, type Progress, type SceneState, type ShownPrintJob } from "./scene-state.ts";

export interface PrintersOptions {
  store: PrinterStore;
  clock: Clock;
  /** Port of the Printers' local MQTT broker; 8883 on a real Printer. */
  mqttPort: number;
  /** Port of the Printers' local FTPS server (implicit TLS); 990 on a real Printer. */
  ftpsPort: number;
  /** First reconnect delay after a Printer connection drops; doubles per failed attempt. */
  reconnectMs: number;
  /** How long the Done! card shows before the Scene turns to Printer idle. */
  doneMs: number;
  /** One source per Design Page site the app knows. */
  designPageSources: DesignPageSource[];
}

/** A Design Page as the Control Page shows it: what was fetched, or why the fetch failed. */
export interface ControlDesignPage {
  url: string;
  shortUrl: string;
  /** "not-fetched": no Design Page source fetches the URL's site, so it stays link only. */
  fetch: "not-fetched" | "fetching" | "fetched" | "failed";
  /** Why the fetch failed; shown only on the Control Page, never on stream. */
  error: Message | null;
  title: string | null;
  imageCount: number | null;
}

/** A Printer's row on the Control Page, without its Scene URL (which only the app knows); never contains its access code. */
export interface PrinterRow {
  id: string;
  name: string;
  ip: string;
  serial: string;
  connection: Connection;
  /** Why the Printer can't be reached. */
  error: Message | null;
  /** What the Printer last reported about its Print Job; null before its first report. */
  printJobState: PrintJobState | null;
  printJobName: string | null;
  progress: Progress | null;
  /** The Design Page the Scene shows: the current Print Job's, or on Done! / Printer idle the last finished one's. */
  designPage: ControlDesignPage | null;
  /** The Design Page pasted while no Print Job was running, for the next Print Job. */
  nextDesignPage: ControlDesignPage | null;
}

/** What all Printers share. */
interface SharedByPrinters {
  options: PrintersOptions;
  platePreviews: PlatePreviewReader;
  designPageSources: DesignPageSources;
}

/**
 * A Design Page the Printer holds, and how its fetch is going. A fetch fills
 * it in place, so wherever the Printer holds it (current, next or last
 * finished Print Job) it shows fetched; one no longer held is simply dropped.
 */
interface HeldDesignPage {
  page: DesignPage;
  /** null: nothing to fetch (fetched, or no Design Page source fetches its site). */
  fetch: { status: "fetching" } | { status: "failed"; error: Message } | null;
}

interface PlatePreview {
  /** Counts the Printer's reads; makes each preview's URL distinct. */
  number: number;
  png: Buffer | null;
}

export class Printer {
  private current: PrinterConfig;
  private readonly shared: SharedByPrinters;
  private readonly onChange: () => void;
  private connection: PrinterConnection;
  private readonly printJobs: PrintJobTracker<HeldDesignPage>;
  private previewReads = 0;
  private currentPreview: PlatePreview | null = null;
  private lastFinishedPreview: PlatePreview | null = null;
  private closed = false;

  /** `onChange` is called whenever the Printer's Scene state or Control Page row may have changed. */
  constructor(settings: PrinterConfig, shared: SharedByPrinters, onChange: () => void) {
    this.current = settings;
    this.shared = shared;
    this.onChange = onChange;
    const { clock, doneMs, store } = shared.options;
    const restored = store.lastFinishedPrintJob(settings.id);
    this.printJobs = new PrintJobTracker<HeldDesignPage>({
      clock,
      doneMs,
      // Files written before Design Pages existed have none.
      lastFinished: restored && { ...restored, designPage: restored.designPage ? this.restore(restored.designPage) : null },
      onLastFinishedChange: (printJob) => this.persist(printJob),
      onStarted: (status) => this.readPlatePreview(status),
      onFinished: () => {
        this.lastFinishedPreview = this.currentPreview;
      },
      onChange: () => this.changed(),
    });
    this.connection = this.connect(settings);
  }

  get id(): string {
    return this.current.id;
  }

  /** The Printer's settings as last saved. */
  get settings(): PrinterConfig {
    return this.current;
  }

  /** The Design Page the Scene shows, e.g. for a chat command to post its link. */
  get designPage(): DesignPage | null {
    return this.shownPrintJob().designPage?.page ?? null;
  }

  /** Takes edited settings: reconnects, keeping the Print Job tracking, plate previews and Design Pages. */
  update(settings: PrinterConfig): void {
    this.current = settings;
    const previous = this.connection;
    this.connection = this.connect(settings);
    void previous.close();
    this.changed();
  }

  /** What the Printer's Scene shows, apart from what all Scenes share (camera relay, Language). */
  scene(): SceneState {
    return sceneState(
      this.current,
      this.connection.current,
      this.shown(),
      { showingDone: this.printJobs.showingDone, lastFinished: toStored(this.printJobs.lastFinished) },
      this.shared.options.clock,
    );
  }

  controlRow(): PrinterRow {
    const live = this.connection.current;
    const { id, name, ip, serial } = this.current;
    return {
      id,
      name,
      ip,
      serial,
      connection: live.connection,
      error: live.error,
      printJobState: printJobState(live.status),
      printJobName: this.shownPrintJob().name,
      progress: progressOf(live, this.shared.options.clock),
      designPage: controlView(this.shownPrintJob().designPage),
      nextDesignPage: controlView(this.printJobs.nextDesignPage),
    };
  }

  /** The PNG behind a plate preview URL's number; null if the Printer has no such preview (any more). */
  platePreviewPng(number: number): Buffer | null {
    return [this.currentPreview, this.lastFinishedPreview].find((p) => p?.number === number)?.png ?? null;
  }

  /**
   * Attaches a Design Page pasted on the Control Page to `target` (see
   * PrintJobTracker.attach for the default), and fetches its data once if a
   * Design Page source handles its site.
   */
  attachDesignPage(page: DesignPage, target: DesignPageTarget | null): void {
    const held: HeldDesignPage = { page, fetch: null };
    this.fetch(held);
    this.printJobs.attach(held, target);
  }

  /** Removes the Design Page of `target` (see PrintJobTracker.remove for the default). */
  removeDesignPage(target: DesignPageTarget | null): void {
    this.printJobs.remove(target);
  }

  /** Fetches the failed Design Pages again, the Scene's and the next Print Job's; false if none failed. */
  retryDesignPages(): boolean {
    const failed = [this.shownPrintJob().designPage, this.printJobs.nextDesignPage].filter((held) => held?.fetch?.status === "failed");
    for (const held of failed) this.fetch(held!);
    if (failed.length > 0) this.changed();
    return failed.length > 0;
  }

  /** Disconnects and stops; nothing it was still doing is reported any more. */
  async close(): Promise<void> {
    this.closed = true;
    this.printJobs.close();
    await this.connection.close();
  }

  /**
   * The Print Job the Scene shows: on Done! and Printer idle the last finished
   * one, else the current one. Its name, Design Page and plate preview come
   * from this one choice, never a mix.
   */
  private shownPrintJob(): { name: string | null; designPage: HeldDesignPage | null; platePreview: PlatePreview | null } {
    if (this.printJobs.showingLastFinished) {
      const lastFinished = this.printJobs.lastFinished;
      return { name: lastFinished?.name ?? null, designPage: lastFinished?.designPage ?? null, platePreview: this.lastFinishedPreview };
    }
    return { name: printJobName(this.connection.current.status), designPage: this.printJobs.currentDesignPage, platePreview: this.currentPreview };
  }

  /** The shown Print Job as the Scene state takes it. */
  private shown(): ShownPrintJob {
    const { name, designPage, platePreview } = this.shownPrintJob();
    return {
      name,
      designPage: designPage && { page: designPage.page, ...this.shared.designPageSources.siteOf(designPage.page.url) },
      platePreview: this.previewUrl(platePreview),
    };
  }

  private connect(settings: PrinterConfig): PrinterConnection {
    const { mqttPort, clock, reconnectMs } = this.shared.options;
    const connection: PrinterConnection = new PrinterConnection(settings, {
      port: mqttPort,
      clock,
      reconnectMs,
      maxReconnectMs: 60_000,
      onChange: (state) => {
        // A replaced or closed connection no longer speaks for the Printer.
        if (this.closed || this.connection !== connection) return;
        this.printJobs.observe(state.status);
        this.changed();
      },
    });
    return connection;
  }

  /**
   * A Design Page restored from the config file: still link only although a
   * source fetches its site means its fetch never succeeded, so it can be retried.
   */
  private restore(page: DesignPage): HeldDesignPage {
    const unfetched = page.status === "link-only" && this.shared.designPageSources.fetcherFor(page.url);
    return { page, fetch: unfetched ? { status: "failed", error: message("error.designPageNotFetchedBeforeRestart") } : null };
  }

  private fetch(held: HeldDesignPage): void {
    const { page } = held;
    const source = page.status === "link-only" ? this.shared.designPageSources.fetcherFor(page.url) : null;
    if (!source) return;
    held.fetch = { status: "fetching" };
    void source
      .fetch(new URL(page.url))
      .then(
        (design) => {
          held.page = fetchedDesignPage(page.url, design);
          held.fetch = null;
        },
        (error: unknown) => {
          const reason = error instanceof MessageError ? error.reason : message("error.designPageFetchFailed", { detail: (error as Error)?.message ?? String(error) });
          held.fetch = { status: "failed", error: reason };
        },
      )
      .then(() => {
        if (!this.closed) this.printJobs.changed(held);
      });
  }

  /** A Print Job started (or its name settled): drops the current preview and reads this one's, once. */
  private readPlatePreview(status: PrinterStatus): void {
    const preview: PlatePreview = { number: ++this.previewReads, png: null };
    this.currentPreview = preview;
    void this.shared.platePreviews.read(this.current, status).then((png) => {
      // A newer read or a closed Printer makes this read stale.
      if (!png || this.closed) return;
      if (this.currentPreview !== preview && this.lastFinishedPreview !== preview) return;
      preview.png = png;
      this.changed();
    });
  }

  private previewUrl(preview: PlatePreview | null): string | null {
    return preview?.png ? `/api/scenes/${encodeURIComponent(this.id)}/plate-preview.png?n=${preview.number}` : null;
  }

  private persist(printJob: FinishedPrintJob<HeldDesignPage>): void {
    const { store } = this.shared.options;
    if (this.closed || !store.get(this.id)) return;
    store.setLastFinishedPrintJob(this.id, toStored(printJob)!).catch((error) => {
      console.error(`Can't save the last finished Print Job of ${this.id}:`, error);
    });
  }

  private changed(): void {
    if (!this.closed) this.onChange();
  }
}

/** The Printers the streamer set up, live, by id. */
export class Printers {
  private readonly printers = new Map<string, Printer>();
  private readonly shared: SharedByPrinters;
  private readonly onChange: (printerId: string) => void;

  /** `onChange` is called whenever a Printer's Scene state or Control Page row may have changed. */
  constructor(options: PrintersOptions, onChange: (printerId: string) => void) {
    this.shared = {
      options,
      platePreviews: platePreviewReader({ port: options.ftpsPort }),
      designPageSources: new DesignPageSources(options.designPageSources),
    };
    this.onChange = onChange;
  }

  get(printerId: string): Printer | undefined {
    return this.printers.get(printerId);
  }

  /** Connects to a Printer with its settings: a new one, or an edited one, which keeps its Print Jobs and Design Pages. */
  connect(settings: PrinterConfig): Printer {
    let printer = this.printers.get(settings.id);
    if (printer) {
      printer.update(settings);
    } else {
      this.printers.set(settings.id, (printer = new Printer(settings, this.shared, () => this.onChange(settings.id))));
      this.onChange(settings.id);
    }
    return printer;
  }

  /** Disconnects a removed Printer and forgets its Print Jobs, plate previews and Design Pages. */
  async remove(printerId: string): Promise<void> {
    const printer = this.printers.get(printerId);
    this.printers.delete(printerId);
    await printer?.close();
  }

  async close(): Promise<void> {
    this.shared.platePreviews.close();
    await Promise.all([...this.printers.values()].map((p) => p.close()));
  }
}

/** The last finished Print Job as the config file stores it: its Design Page without the fetch status. */
function toStored(printJob: FinishedPrintJob<HeldDesignPage> | null): FinishedPrintJob | null {
  return printJob && { ...printJob, designPage: printJob.designPage?.page ?? null };
}

function controlView(held: HeldDesignPage | null): ControlDesignPage | null {
  if (!held) return null;
  const { page, fetch } = held;
  return {
    url: page.url,
    shortUrl: shortUrl(page.url),
    fetch: page.status === "fetched" ? "fetched" : (fetch?.status ?? "not-fetched"),
    error: fetch?.status === "failed" ? fetch.error : null,
    title: page.status === "fetched" ? page.design.title : null,
    imageCount: page.status === "fetched" ? page.design.images.length : null,
  };
}
