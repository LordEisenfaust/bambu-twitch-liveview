// A fake Printer: an in-process MQTT broker on TLS (self-signed cert, like the
// real Printer) that speaks the Bambu LAN protocol. It publishes `print`
// reports as deltas on `device/<serial>/report` and answers a `pushall`
// request with the full status.
import { createServer, type Server } from "node:tls";
import type { AddressInfo } from "node:net";
import { Aedes, type Client } from "aedes";
import selfsigned from "selfsigned";
import { FakeFtps } from "./fake-ftps.ts";

export type PrintReport = Record<string, unknown>;

export interface FakePrinterOptions {
  serial?: string;
  accessCode?: string;
  /** Full `print` status the Printer already has before anyone connects. */
  status?: PrintReport;
  /** Listen on this port, e.g. to bring a stopped Printer back; random by default. */
  port?: number;
  /** Loopback address to listen on, e.g. 127.0.0.2 for a second Printer on the same port; 127.0.0.1 by default. */
  host?: string;
  /** Listen for FTPS on this port, e.g. the first Printer's, for a second Printer on another loopback address; random by default. */
  ftpsPort?: number;
}

let certPromise: Promise<{ key: string; cert: string }> | undefined;
function testCert() {
  certPromise ??= selfsigned
    .generate([{ name: "commonName", value: "fake-printer" }], { keySize: 2048 })
    .then((pems) => ({ key: pems.private, cert: pems.cert }));
  return certPromise;
}

export class FakePrinter {
  readonly serial: string;
  readonly accessCode: string;
  /** Every message a client published to the request topic, parsed. */
  readonly requests: unknown[] = [];
  /** How many times a client tried to log in, accepted or not. */
  loginAttempts = 0;
  /** While true, every login is refused, as if the Printer were not answering properly. */
  refuseLogins = false;
  private readonly clients = new Set<Client>();
  private status: PrintReport;
  private readonly requestedPort: number;
  readonly host: string;
  private readonly requestedFtpsPort: number | undefined;
  private broker!: Aedes;
  private server!: Server;
  private ftps!: FakeFtps;
  /** Files on the Printer's storage by absolute path, served over its FTPS server. */
  readonly files = new Map<string, Buffer>();
  /** Every path a client asked to download over FTPS. */
  readonly downloads: string[] = [];
  private held: Promise<void> | null = null;

  private constructor(options: FakePrinterOptions) {
    this.serial = options.serial ?? "00M00A000000001";
    this.accessCode = options.accessCode ?? "12345678";
    this.status = { ...options.status };
    this.requestedPort = options.port ?? 0;
    this.host = options.host ?? "127.0.0.1";
    this.requestedFtpsPort = options.ftpsPort;
  }

  static async start(options: FakePrinterOptions = {}): Promise<FakePrinter> {
    const printer = new FakePrinter(options);
    await printer.listen();
    return printer;
  }

  get port(): number {
    return (this.server.address() as AddressInfo).port;
  }

  /** The port of the Printer's implicit-TLS FTPS server (990 on a real Printer). */
  get ftpsPort(): number {
    return this.ftps.port;
  }

  /** Merges a delta into the Printer's status and publishes it as a report. */
  async report(delta: PrintReport): Promise<void> {
    Object.assign(this.status, delta);
    await this.publish({ print: { command: "push_status", ...delta } });
  }

  /** Holds every FTPS download from now on until the returned function is called, like a slow Printer. */
  holdDownloads(): () => void {
    let release!: () => void;
    this.held = new Promise((resolve) => (release = resolve));
    return () => {
      this.held = null;
      release();
    };
  }

  /** How many clients are connected to the Printer's broker right now. */
  get connectedClients(): number {
    return this.broker.connectedClients;
  }

  /** Drops every client connection but keeps listening, like a network blip. */
  dropConnections(): void {
    for (const client of this.clients) client.close();
  }

  async stop(): Promise<void> {
    // Closing the broker disconnects its clients, which lets the server close.
    await new Promise<void>((resolve) => this.broker.close(() => resolve()));
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
    await this.ftps.stop();
  }

  private async listen(): Promise<void> {
    this.broker = await Aedes.createBroker();
    this.broker.authenticate = (_client, username, password, callback) => {
      this.loginAttempts++;
      const ok = !this.refuseLogins && username === "bblp" && password?.toString() === this.accessCode;
      if (ok) return callback(null, true);
      const error = Object.assign(new Error("Bad user name or password"), { returnCode: 4 });
      callback(error as never, false);
    };
    this.broker.on("client", (client) => this.clients.add(client));
    this.broker.on("clientDisconnect", (client) => this.clients.delete(client));
    this.broker.on("publish", (packet, client) => {
      if (!client || packet.topic !== `device/${this.serial}/request`) return;
      const message = JSON.parse(packet.payload.toString());
      this.requests.push(message);
      if (message?.pushing?.command === "pushall") {
        void this.publish({ print: { command: "push_status", ...this.status } });
      }
    });
    const { key, cert } = await testCert();
    this.server = createServer({ key, cert }, this.broker.handle as never);
    await new Promise<void>((resolve) => this.server.listen(this.requestedPort, this.host, resolve));
    this.ftps = new FakeFtps({
      key,
      cert,
      host: this.host,
      port: this.requestedFtpsPort,
      accessCode: () => this.accessCode,
      files: this.files,
      downloads: this.downloads,
      gate: () => this.held ?? Promise.resolve(),
    });
    await this.ftps.listen();
  }

  private publish(payload: unknown): Promise<void> {
    return new Promise((resolve, reject) =>
      this.broker.publish(
        {
          cmd: "publish",
          topic: `device/${this.serial}/report`,
          payload: Buffer.from(JSON.stringify(payload)),
          qos: 0,
          retain: false,
          dup: false,
        },
        (error) => (error ? reject(error) : resolve()),
      ),
    );
  }
}
