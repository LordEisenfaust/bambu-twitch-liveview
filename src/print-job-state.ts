// What a Printer's status says about its Print Job: the one place that reads
// `gcode_state` and the Print Job name from the Printer's report.
import type { PrinterStatus } from "./printer-connection.ts";

/**
 * The Printer's Print Job state, from its `gcode_state`:
 * IDLE / SLICING / PREPARE / RUNNING / PAUSE / FINISH / FAILED. "unknown" is
 * any other value; null means the Printer hasn't reported one (yet).
 */
export type PrintJobState = "idle" | "slicing" | "preparing" | "printing" | "paused" | "finished" | "failed" | "unknown";

const BY_GCODE_STATE: Record<string, PrintJobState> = {
  IDLE: "idle",
  SLICING: "slicing",
  PREPARE: "preparing",
  RUNNING: "printing",
  PAUSE: "paused",
  FINISH: "finished",
  FAILED: "failed",
};

export function printJobState(status: PrinterStatus): PrintJobState | null {
  const state = status.gcode_state;
  if (state === undefined) return null;
  return (typeof state === "string" && BY_GCODE_STATE[state]) || "unknown";
}

/** States in which a Print Job is under way (possibly paused). */
export function isPrinting(state: PrintJobState | null): boolean {
  return state === "slicing" || state === "preparing" || state === "printing" || state === "paused";
}

/** States that begin a Print Job when entered from a state that isn't printing. */
export function isStarting(state: PrintJobState | null): boolean {
  return state === "preparing" || state === "printing";
}

/** The Print Job's name: its subtask name, else the print file's name. */
export function printJobName(status: PrinterStatus): string | null {
  if (typeof status.subtask_name === "string" && status.subtask_name) return status.subtask_name;
  if (typeof status.gcode_file === "string" && status.gcode_file) return status.gcode_file.split("/").pop() ?? null;
  return null;
}
