// One read-only connection to a Printer's local MQTT broker (ADR 0001).
// It subscribes to the Printer's reports, asks once per connect for a full
// snapshot (`pushall`), and merges the delta reports into a full status
// (the AMS part by unit and slot, see spools.ts).
// The only message it ever publishes is that `pushall` request.
import mqtt, { type MqttClient } from "mqtt";
import type { Clock } from "./clock.ts";
import { message, type Message } from "./message.ts";
import type { PrinterConfig } from "./printer-store.ts";
import { mergeReport } from "./spools.ts";

/** The merged `print` object of the Printer's reports. */
export type PrinterStatus = Record<string, unknown>;

export type Connection = "connecting" | "online" | "offline";

export interface PrinterConnectionState {
  connection: Connection;
  /** Why the Printer can't be reached, for the Control Page. */
  error: Message | null;
  status: PrinterStatus;
}

export interface PrinterConnectionOptions {
  port: number;
  clock: Clock;
  /** First reconnect delay; each failed attempt doubles it, up to `maxReconnectMs`. */
  reconnectMs: number;
  maxReconnectMs: number;
  onChange(state: PrinterConnectionState): void;
}

export class PrinterConnection {
  private readonly client: MqttClient;
  private state: PrinterConnectionState = { connection: "connecting", error: null, status: {} };
  private readonly onChange: (state: PrinterConnectionState) => void;
  private readonly options: PrinterConnectionOptions;
  private nextReconnectMs: number;
  private cancelReconnect: (() => void) | undefined;
  private closed = false;

  constructor(printer: PrinterConfig, options: PrinterConnectionOptions) {
    this.onChange = options.onChange;
    this.options = options;
    this.nextReconnectMs = options.reconnectMs;
    const reportTopic = `device/${printer.serial}/report`;
    const requestTopic = `device/${printer.serial}/request`;

    this.client = mqtt.connect({
      protocol: "mqtts",
      host: printer.ip,
      port: options.port,
      username: "bblp",
      password: printer.accessCode,
      // The Printer uses a self-signed certificate.
      rejectUnauthorized: false,
      // Reconnects are scheduled here, with backoff, not by mqtt.js.
      reconnectPeriod: 0,
      connectTimeout: 5000,
    });

    this.client.on("connect", () => {
      this.nextReconnectMs = options.reconnectMs;
      this.update({ connection: "online", error: null });
      this.client.subscribe(reportTopic, (error) => {
        if (error) return;
        this.client.publish(requestTopic, JSON.stringify({ pushing: { sequence_id: "0", command: "pushall" } }));
      });
    });
    this.client.on("message", (_topic, payload) => {
      let report: { print?: PrinterStatus };
      try {
        report = JSON.parse(payload.toString());
      } catch {
        return;
      }
      if (report.print) this.update({ status: mergeReport(this.state.status, report.print) });
    });
    this.client.on("error", (error) => this.update({ connection: "offline", error: describeError(error) }));
    this.client.on("close", () => {
      this.scheduleReconnect();
      if (this.state.connection !== "offline") this.update({ connection: "offline" });
    });
  }

  get current(): PrinterConnectionState {
    return this.state;
  }

  async close(): Promise<void> {
    this.closed = true;
    this.cancelReconnect?.();
    await this.client.endAsync(true);
  }

  private scheduleReconnect(): void {
    if (this.closed || this.cancelReconnect) return;
    const delay = this.nextReconnectMs;
    this.nextReconnectMs = Math.min(delay * 2, this.options.maxReconnectMs);
    this.cancelReconnect = this.options.clock.after(delay, () => {
      this.cancelReconnect = undefined;
      if (!this.closed) this.client.reconnect();
    });
  }

  private update(change: Partial<PrinterConnectionState>): void {
    this.state = { ...this.state, ...change };
    this.onChange(this.state);
  }
}

function describeError(error: Error & { code?: unknown }): Message {
  // CONNACK return codes 4 (bad user name or password) and 5 (not authorized).
  if (error.code === 4 || error.code === 5) return message("error.accessCodeRejected");
  return message("error.printerUnreachable", { detail: error.message });
}
