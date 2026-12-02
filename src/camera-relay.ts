// The camera relay (ADR 0002): go2rtc, run as a child process, turns each
// Printer's RTSPS camera into a WebRTC stream the Scene page plays. The app
// writes go2rtc's config from the configured Printers; while go2rtc runs, it
// changes only the affected Printer's stream through go2rtc's streams API, so
// the other Printers' cameras keep playing. If go2rtc isn't installed the app runs without it and
// the Control Page says the camera relay is unavailable.
import { spawn, type ChildProcess } from "node:child_process";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { message, type Message } from "./message.ts";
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
  error: Message | null;
}

/** The go2rtc config for these Printers: one stream per Printer, named by its id. */
export function go2rtcConfig(printers: PrinterConfig[], options: Pick<CameraRelayOptions, "host" | "apiPort" | "webrtcPort">) {
  return {
    // Bound to the app's address only: go2rtc's API lists the sources, which hold access codes.
    api: { listen: `${options.host}:${options.apiPort}`, origin: "*" },
    rtsp: { listen: "" },
    webrtc: { listen: `:${options.webrtcPort}` },
    streams: streamsOf(printers),
  };
}

/** go2rtc's streams by name: one per Printer, named by its id. */
type Streams = Record<string, string>;

function streamsOf(printers: PrinterConfig[]): Streams {
  return Object.fromEntries(printers.map((p) => [p.id, cameraSource(p)]));
}

/** How long to wait for a just-started go2rtc's API to listen. */
const API_READY_MS = 3000;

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
  /** The streams go2rtc runs (as in its config file); null before its first launch. */
  private running: Streams | null = null;
  state: CameraRelayState = { status: "starting", error: null };

  constructor(options: CameraRelayOptions, onChange: () => void) {
    this.options = options;
    this.onChange = onChange;
  }

  /**
   * Makes go2rtc run these Printers' cameras. While go2rtc runs, only the
   * streams of added, changed or removed Printers change, through its streams
   * API, so every other Printer's camera keeps playing; the config file is
   * rewritten to match, for go2rtc's next launch. Otherwise (first call, or the
   * API doesn't answer) go2rtc is (re)started with the rewritten config.
   */
  apply(printers: PrinterConfig[]): Promise<void> {
    this.queue = this.queue.then(async () => {
      if (this.closed) return;
      const streams = streamsOf(printers);
      if (this.child && this.running) {
        try {
          await this.changeStreams(this.running, streams);
          this.running = streams;
          await this.writeConfig(printers);
          return;
        } catch (error) {
          console.warn(`go2rtc's streams API failed (${(error as Error).message}); restarting go2rtc`);
        }
      }
      await this.writeConfig(printers);
      await this.stopChild();
      if (this.closed) return;
      this.running = streams;
      this.startChild();
    });
    return this.queue;
  }

  /** Removes the streams that went or changed, then adds the new and changed ones. */
  private async changeStreams(from: Streams, to: Streams): Promise<void> {
    for (const [name, source] of Object.entries(from)) {
      if (to[name] !== source) await this.streamsApi("DELETE", new URLSearchParams({ src: name }));
    }
    for (const [name, source] of Object.entries(to)) {
      if (from[name] !== source) await this.streamsApi("PUT", new URLSearchParams({ name, src: source }));
    }
  }

  /** One call to go2rtc's streams API; retries briefly while a just-started go2rtc isn't listening yet. */
  private async streamsApi(method: "PUT" | "DELETE", query: URLSearchParams): Promise<void> {
    const host = this.options.host === "0.0.0.0" || this.options.host === "::" ? "127.0.0.1" : this.options.host;
    const url = `http://${host.includes(":") ? `[${host}]` : host}:${this.options.apiPort}/api/streams?${query}`;
    const deadline = Date.now() + API_READY_MS;
    for (;;) {
      try {
        const res = await fetch(url, { method, signal: AbortSignal.timeout(5000) });
        await res.arrayBuffer();
        if (!res.ok) throw new Error(`${method} /api/streams: HTTP ${res.status}`);
        return;
      } catch (error) {
        const refused = (error as { cause?: { code?: string } }).cause?.code === "ECONNREFUSED";
        if (!refused || Date.now() > deadline || !this.child) throw error;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    }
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
            ? message("error.go2rtcNotFound", { binary: this.options.binary })
            : message("error.go2rtcNotStarted", { detail: error.message }),
      });
    });
    child.once("exit", (code, signal) => {
      if (this.child !== child) return; // stopped on purpose
      this.child = null;
      this.setState({ status: "starting", error: signal ? message("error.go2rtcKilled", { signal }) : message("error.go2rtcExited", { code: String(code) }) });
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
