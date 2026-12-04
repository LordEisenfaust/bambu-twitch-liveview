// The Scene state: everything a Printer's Scene page shows, computed on the
// server so the page only renders it.
import type { Clock } from "./clock.ts";
import { designPageView, slideshowOf, type DesignPage, type DesignPageView, type Slide } from "./design-page.ts";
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

/**
 * What the Printer is doing right now, as the Scene names it above the
 * percentage: the connection while not online, else the state card's, else
 * "printing" once there is progress; null before the Printer reports any.
 */
export type SceneActivity = "connecting" | "offline" | "paused" | "failed" | "done" | "idle" | "printing" | null;

/**
 * What fills the Scene's middle panel, in order of preference: the Slideshow
 * when a Design Page is attached (for a Link-only one its QR code and Plate
 * preview); else the Plate preview alone, filling the panel; else the Print
 * Job name.
 */
export type MiddlePanel =
  | { type: "slideshow"; slides: Slide[] }
  /** URL of the Shown Print Job's Plate preview image. */
  | { type: "plate-preview"; url: string }
  | { type: "print-job-name"; name: string | null };

export interface SceneState {
  printer: { id: string; name: string };
  connection: Connection;
  card: SceneCard;
  activity: SceneActivity;
  printJobName: string | null;
  progress: Progress | null;
  /**
   * The Shown Print Job's Design Page, for the Slideshow's QR code slide (QR
   * code and short URL); null without one.
   */
  designPage: DesignPageView | null;
  middlePanel: MiddlePanel;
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
  const progress = progressOf(live, clock);
  const slideshow = shown.designPage && slideshowOf(shown.designPage.page, shown.designPage.site, shown.platePreview);
  return {
    printer: { id: printer.id, name: printer.name },
    connection: live.connection,
    card: sceneCard,
    activity: live.connection !== "online" ? live.connection : (sceneCard ?? (progress ? "printing" : null)),
    printJobName: shown.name,
    progress,
    designPage: shown.designPage && designPageView(shown.designPage.page, shown.designPage.onAirUrl),
    middlePanel: slideshow
      ? { type: "slideshow", slides: slideshow.slides }
      : shown.platePreview
        ? { type: "plate-preview", url: shown.platePreview }
        : { type: "print-job-name", name: shown.name },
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
