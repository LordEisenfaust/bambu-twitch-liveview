// The camera relay (ADR 0002): go2rtc, run as a child process, turns each
// Printer's RTSPS camera into a WebRTC stream the Scene page plays. The app
// writes go2rtc's config from the configured Printers and restarts go2rtc
// whenever they change. If go2rtc isn't installed the app runs without it and
// the Control Page says the camera relay is unavailable.
import { spawn, type ChildProcess } from "node:child_process";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { PrinterConfig } from "./printer-store.ts";

export interface CameraRelayOptions {
  /** Path of the go2rtc binary, or a bare name looked up on PATH. */
  binary: string;
  /** Where the generated go2rtc config is written (it holds access codes). */
  configPath: string;
  /** Address go2rtc's API (and its WebRTC signalling) listens on. */
  host: string;
  apiPort: number;
  webrtcPort: number;
  /** Delay before go2rtc is started again after it exited by itself. */
  restartMs: number;
}

export type CameraRelayStatus = "starting" | "running" | "unavailable";

export interface CameraRelayState {
  status: CameraRelayStatus;
  /** Why the camera relay isn't running, for the Control Page. */
  error: string | null;
}

/** The go2rtc config for these Printers: one stream per Printer, named by its id. */
export function go2rtcConfig(printers: PrinterConfig[], options: Pick<CameraRelayOptions, "host" | "apiPort" | "webrtcPort">) {
  return {
    // Bound to the app's address only: go2rtc's API lists the sources, which hold access codes.
    api: { listen: `${options.host}:${options.apiPort}`, origin: "*" },
    rtsp: { listen: "" },
    webrtc: { listen: `:${options.webrtcPort}` },
    streams: Object.fromEntries(printers.map((p) => [p.id, cameraSource(p)])),
  };
}

/** The X1C camera: RTSPS on port 322 with a self-signed certificate (`rtspx` skips verification). */
function cameraSource(printer: PrinterConfig): string {
  return `rtspx://bblp:${encodeURIComponent(printer.accessCode)}@${printer.ip}:322/streaming/live/1`;
}

export class CameraRelay {
  private readonly options: CameraRelayOptions;
  private readonly onChange: () => void;
  private child: ChildProcess | null = null;
  private restartTimer: NodeJS.Timeout | null = null;
  private closed = false;
  /** Serialises config rewrites and restarts. */
  private queue: Promise<void> = Promise.resolve();
  state: CameraRelayState = { status: "starting", error: null };

  constructor(options: CameraRelayOptions, onChange: () => void) {
    this.options = options;
    this.onChange = onChange;
  }

  /** Writes the config for these Printers and (re)starts go2rtc with it. */
  apply(printers: PrinterConfig[]): Promise<void> {
    this.queue = this.queue.then(async () => {
      if (this.closed) return;
      await this.writeConfig(printers);
      await this.stopChild();
      if (!this.closed) this.startChild();
    });
    return this.queue;
  }

  async close(): Promise<void> {
    this.closed = true;
    await this.queue;
    await this.stopChild();
  }

  private async writeConfig(printers: PrinterConfig[]): Promise<void> {
    // YAML is a superset of JSON, so go2rtc reads this as its YAML config.
    const config = JSON.stringify(go2rtcConfig(printers, this.options), null, 2) + "\n";
    await mkdir(dirname(this.options.configPath), { recursive: true });
    const tmp = `${this.options.configPath}.tmp`;
    await writeFile(tmp, config, { mode: 0o600 });
    await rename(tmp, this.options.configPath);
  }

  private startChild(): void {
    const child = spawn(this.options.binary, ["-config", this.options.configPath], { stdio: "ignore" });
    this.child = child;
    child.once("spawn", () => this.setState({ status: "running", error: null }));
    child.once("error", (error: NodeJS.ErrnoException) => {
      if (this.child === child) this.child = null;
      this.setState({
        status: "unavailable",
        error:
          error.code === "ENOENT"
            ? `go2rtc not found (${this.options.binary}); the camera won't show. See the README to install it.`
            : `go2rtc couldn't be started: ${error.message}`,
      });
    });
    child.once("exit", (code, signal) => {
      if (this.child !== child) return; // stopped on purpose
      this.child = null;
      this.setState({ status: "starting", error: `go2rtc stopped (${signal ?? `exit code ${code}`}); restarting` });
      this.restartTimer = setTimeout(() => {
        this.restartTimer = null;
        if (!this.closed && !this.child) this.startChild();
      }, this.options.restartMs);
    });
  }

  private async stopChild(): Promise<void> {
    if (this.restartTimer) clearTimeout(this.restartTimer);
    this.restartTimer = null;
    const child = this.child;
    this.child = null;
    if (!child || child.pid === undefined || child.exitCode !== null || child.signalCode !== null) return;
    const exited = new Promise<void>((resolve) => child.once("exit", () => resolve()));
    child.kill("SIGTERM");
    const timeout = setTimeout(() => child.kill("SIGKILL"), 5000);
    await exited;
    clearTimeout(timeout);
  }

  private setState(state: CameraRelayState): void {
    this.state = state;
    this.onChange();
  }
}
