// The Scene state: everything a Printer's Scene page shows, computed on the
// server so the page only renders it.
import type { Clock } from "./clock.ts";
import { designPageView, slideshowOf, type DesignPage, type DesignPageView, type Slideshow } from "./design-page.ts";
import type { PrinterConfig } from "./printer-store.ts";
import type { Connection, PrinterConnectionState, PrinterStatus } from "./printer-connection.ts";
import type { FinishedPrintJob } from "./print-jobs.ts";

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
  /** URL of the current Print Job's plate preview image; null when it couldn't be read (yet). */
  platePreview: string | null;
  /** For the idle card. */
  lastFinishedPrintJob: FinishedPrintJob | null;
}

/** What Print Job tracking adds to a Printer's status. */
export interface PrintJobs {
  showingDone: boolean;
  designPage: DesignPage | null;
  lastFinished: FinishedPrintJob | null;
}

export function sceneState(
  printer: PrinterConfig,
  live: PrinterConnectionState,
  jobs: PrintJobs,
  clock: Clock,
  platePreview: string | null = null,
): SceneState {
  const s = live.status;
  const sceneCard = live.connection === "online" ? card(s, jobs) : "offline";
  const designPage = sceneCard === "done" || sceneCard === "idle" ? (jobs.lastFinished?.designPage ?? null) : jobs.designPage;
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
    printJobName: printJobName(s),
    progress,
    designPage: designPageView(designPage),
    slideshow: slideshowOf(designPage),
    platePreview,
    lastFinishedPrintJob: jobs.lastFinished,
  };
}

function card(s: PrinterStatus, jobs: PrintJobs): SceneCard {
  switch (s.gcode_state) {
    case "FINISH":
      return jobs.showingDone ? "done" : "idle";
    case "PAUSE":
      return "paused";
    case "FAILED":
      return "failed";
    case "IDLE":
      return "idle";
    default:
      return null;
  }
}

export function printJobName(s: PrinterStatus): string | null {
  if (typeof s.subtask_name === "string" && s.subtask_name) return s.subtask_name;
  if (typeof s.gcode_file === "string" && s.gcode_file) return s.gcode_file.split("/").pop() ?? null;
  return null;
}

function num(value: unknown): number {
  return typeof value === "number" ? value : Number(value) || 0;
}
