// The Scene state: everything a Printer's Scene page shows, computed on the
// server so the page only renders it.
import type { Clock } from "./clock.ts";
import { designPageView, slideshowOf, type DesignPage, type DesignPageView, type Slideshow } from "./design-page.ts";
import type { DesignPageSite } from "./design-page-sources.ts";
import type { Connection, PrinterConnectionState, PrinterStatus } from "./printer-connection.ts";
import type { FinishedPrintJob } from "./print-jobs.ts";
import { printJobState } from "./print-job-state.ts";
import { spoolPanelOf, type SpoolPanel } from "./spools.ts";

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
   * The Design Page for the QR code + short URL: the bottom card, or the QR slide of a Link-only one's Slideshow; null without one.
   * On the Done! and Printer idle cards it is the last finished Print Job's.
   */
  designPage: DesignPageView | null;
  /*
   * The middle panel shows, in order of preference: the Slideshow when a
   * Design Page is attached (for a Link-only one its QR code and Plate
   * preview, in place of the bottom card); else the Plate preview alone,
   * filling the panel; else the Print Job name.
   */
  /** The Slideshow, from the same Design Page as `designPage`; null without one. */
  slideshow: Slideshow | null;
  /**
   * URL of the plate preview image of the Print Job the Scene shows (the last
   * finished one on Done! and Printer idle); null when it couldn't be read (yet).
   */
  platePreview: string | null;
  /** For the idle card. */
  lastFinishedPrintJob: FinishedPrintJob | null;
  /**
   * The Spool Panel on the camera; null while offline (its Spools would be
   * stale), while the paused, failed or Done! card shows, and when the Printer
   * reports no AMS and its external spool isn't loaded.
   */
  spoolPanel: SpoolPanel | null;
}

/**
 * The Print Job the Scene shows: the current one, or on Done! and Printer
 * idle the last finished one. Its name, Design Page and plate preview always
 * come from the same Print Job.
 */
export interface ShownPrintJob {
  name: string | null;
  /** Its Design Page, with the site's name and on-stream short URL from the site's source. */
  designPage: (DesignPageSite & { page: DesignPage }) | null;
  /** URL of its plate preview image; null when it couldn't be read (yet). */
  platePreview: string | null;
}

/** What Print Job tracking adds to the Scene besides the shown Print Job. */
export interface PrintJobTracking {
  showingDone: boolean;
  lastFinished: FinishedPrintJob | null;
}

export function sceneState(
  printer: { id: string; name: string },
  live: PrinterConnectionState,
  shown: ShownPrintJob,
  printJobs: PrintJobTracking,
  clock: Clock,
): SceneState {
  const sceneCard = live.connection === "online" ? card(live.status, printJobs) : "offline";
  return {
    printer: { id: printer.id, name: printer.name },
    connection: live.connection,
    card: sceneCard,
    printJobName: shown.name,
    progress: progressOf(live, clock),
    designPage: shown.designPage && designPageView(shown.designPage.page, shown.designPage.onAirUrl),
    slideshow: shown.designPage && slideshowOf(shown.designPage.page, shown.designPage.site, shown.platePreview),
    platePreview: shown.platePreview,
    lastFinishedPrintJob: printJobs.lastFinished,
    spoolPanel: sceneCard === null || sceneCard === "idle" ? spoolPanelOf(live.status) : null,
  };
}

/** The Print Job's progress; null before the Printer reports one, and while offline (the last numbers are stale). */
export function progressOf(live: PrinterConnectionState, clock: Clock): Progress | null {
  const s = live.status;
  if (live.connection !== "online" || s.mc_percent === undefined) return null;
  const remainingMinutes = num(s.mc_remaining_time);
  return {
    percent: num(s.mc_percent),
    layer: num(s.layer_num),
    totalLayers: num(s.total_layer_num),
    remainingMinutes,
    finishAt: new Date(clock.now().getTime() + remainingMinutes * 60_000).toISOString(),
    nozzle: { current: num(s.nozzle_temper), target: num(s.nozzle_target_temper) },
    bed: { current: num(s.bed_temper), target: num(s.bed_target_temper) },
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
