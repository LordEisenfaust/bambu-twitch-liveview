// The Scene state: everything a Printer's Scene page shows, computed on the
// server so the page only renders it.
import type { Clock } from "./clock.ts";
import type { PrinterConfig } from "./printer-store.ts";
import type { Connection, PrinterConnectionState } from "./printer-connection.ts";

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

export interface SceneState {
  printer: { id: string; name: string };
  connection: Connection;
  printJobName: string | null;
  progress: Progress | null;
}

export function sceneState(printer: PrinterConfig, live: PrinterConnectionState, clock: Clock): SceneState {
  const s = live.status;
  let progress: Progress | null = null;
  if (s.mc_percent !== undefined) {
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
    printJobName: printJobName(s),
    progress,
  };
}

function printJobName(s: Record<string, unknown>): string | null {
  if (typeof s.subtask_name === "string" && s.subtask_name) return s.subtask_name;
  if (typeof s.gcode_file === "string" && s.gcode_file) return s.gcode_file.split("/").pop() ?? null;
  return null;
}

function num(value: unknown): number {
  return typeof value === "number" ? value : Number(value) || 0;
}
