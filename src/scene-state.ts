// The Scene state: everything a Printer's Scene page shows, computed on the
// server so the page only renders it.
import type { Clock } from "./clock.ts";
import { designPageView, slideshowOf, type DesignPage, type DesignPageView, type Slideshow } from "./design-page.ts";
import type { PrinterConfig } from "./printer-store.ts";
import type { Connection, PrinterConnectionState, PrinterStatus } from "./printer-connection.ts";
import type { FinishedPrintJob } from "./print-jobs.ts";
import { printJobName, printJobState } from "./print-job-state.ts";

export interface Temperature {
  current: number;
  target: number;
}

export interface Progress {
  percent: number;
  layer: number;
  totalLayers: number;
  remainingMinutes: number;
  /** Finish clock time as an ISO timestamp; the Scene page shows it in local time. */
  finishAt: string;
  nozzle: Temperature;
  bed: Temperature;
}

/** The state card laid over the camera area; null while a Print Job is running. */
export type SceneCard = "paused" | "failed" | "done" | "idle" | "offline" | null;

export interface SceneState {
  printer: { id: string; name: string };
  connection: Connection;
  card: SceneCard;
  printJobName: string | null;
  progress: Progress | null;
  /**
   * The Design Page for the bottom card (QR code + short URL); null hides the card.
   * On the Done! and Printer idle cards it is the last finished Print Job's.
   */
  designPage: DesignPageView | null;
  /*
   * The middle panel shows, in order of preference: the Slideshow when the
   * Design Page was fetched; else the plate preview next to the Print Job name;
   * else the Print Job name only.
   */
  /** The Slideshow, from the same Design Page as `designPage`; null unless that Design Page was fetched. */
  slideshow: Slideshow | null;
  /**
   * URL of the plate preview image of the Print Job the Scene shows (the last
   * finished one on Done! and Printer idle); null when it couldn't be read (yet).
   */
  platePreview: string | null;
  /** For the idle card. */
  lastFinishedPrintJob: FinishedPrintJob | null;
}

/** What Print Job tracking adds to a Printer's status. */
export interface PrintJobTracking {
  showingDone: boolean;
  /** True on Done! and Printer idle: the Scene shows the last finished Print Job, not the current one. */
  showingLastFinished: boolean;
  /** The Design Page the Scene shows (the last finished Print Job's while `showingLastFinished`). */
  designPage: DesignPage | null;
  lastFinished: FinishedPrintJob | null;
}

/** URLs of the plate previews the app has read; null when it has none. */
export interface PlatePreviewUrls {
  current: string | null;
  lastFinished: string | null;
}

export function sceneState(
  printer: PrinterConfig,
  live: PrinterConnectionState,
  printJobs: PrintJobTracking,
  clock: Clock,
  platePreviews: PlatePreviewUrls = { current: null, lastFinished: null },
): SceneState {
  const s = live.status;
  const sceneCard = live.connection === "online" ? card(s, printJobs) : "offline";
  // The Done! and Printer idle cards show the last finished Print Job throughout,
  // never a mix with a Print Job cancelled since.
  const lastFinished = printJobs.showingLastFinished;
  const designPage = printJobs.designPage;
  const online = live.connection === "online";
  let progress: Progress | null = null;
  // Offline, the last numbers are stale: show none rather than frozen ones.
  if (online && s.mc_percent !== undefined) {
    const remainingMinutes = num(s.mc_remaining_time);
    progress = {
      percent: num(s.mc_percent),
      layer: num(s.layer_num),
      totalLayers: num(s.total_layer_num),
      remainingMinutes,
      finishAt: new Date(clock.now().getTime() + remainingMinutes * 60_000).toISOString(),
      nozzle: { current: num(s.nozzle_temper), target: num(s.nozzle_target_temper) },
      bed: { current: num(s.bed_temper), target: num(s.bed_target_temper) },
    };
  }
  return {
    printer: { id: printer.id, name: printer.name },
    connection: live.connection,
    card: sceneCard,
    printJobName: lastFinished ? (printJobs.lastFinished?.name ?? null) : printJobName(s),
    progress,
    designPage: designPageView(designPage),
    slideshow: slideshowOf(designPage),
    platePreview: lastFinished ? platePreviews.lastFinished : platePreviews.current,
    lastFinishedPrintJob: printJobs.lastFinished,
  };
}

function card(s: PrinterStatus, printJobs: PrintJobTracking): SceneCard {
  switch (printJobState(s)) {
    case "finished":
      return printJobs.showingDone ? "done" : "idle";
    case "paused":
      return "paused";
    case "failed":
      return "failed";
    case "idle":
      return "idle";
    default:
      return null;
  }
}

function num(value: unknown): number {
  return typeof value === "number" ? value : Number(value) || 0;
}
