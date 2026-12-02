// The app: one HTTP server serving the Control Page, its API, and one Scene
// per Printer, with a live connection to every configured Printer.
import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { CameraRelay, type CameraRelayOptions, type CameraRelayState } from "./camera-relay.ts";
import type { Clock } from "./clock.ts";
import { InvalidDesignPageUrl, parseDesignPage, shortUrl, type DesignPage } from "./design-page.ts";
import { DesignPageSources } from "./design-page-sources.ts";
import { PrinterConnection, type Connection, type PrinterStatus } from "./printer-connection.ts";
import { PrinterStore, type NewPrinter, type PrinterConfig } from "./printer-store.ts";
import { platePreviewReader } from "./plate-preview.ts";
import { PrintJobTracker } from "./print-jobs.ts";
import { printJobName, sceneState, type Progress } from "./scene-state.ts";

export interface AppOptions {
  port: number;
  host: string;
  configPath: string;
  clock: Clock;
  /** Port of the Printers' local MQTT broker; 8883 on a real Printer. */
  printerMqttPort: number;
  /** Port of the Printers' local FTPS server (implicit TLS); 990 on a real Printer. */
  printerFtpsPort: number;
  /** First reconnect delay after the Printer connection drops; doubles per failed attempt. */
  printerReconnectMs: number;
  /** How long the Done! card shows before the Scene turns to Printer idle. */
  doneCardMs?: number;
  /** MakerWorld's base URL; https://makerworld.com unless tests point it at a fake Design Page site. */
  makerWorldUrl?: string;
  cameraRelay: Omit<CameraRelayOptions, "host">;
}

export interface ControlState {
  printers: Array<{
    id: string;
    name: string;
    ip: string;
    serial: string;
    sceneUrl: string;
    connection: Connection;
    error: string | null;
    printJobName: string | null;
    progress: Progress | null;
    /** The Design Page attached to the current Print Job. */
    designPage: ControlDesignPage | null;
    /** The Design Page pasted while no Print Job was running, for the next Print Job. */
    nextDesignPage: ControlDesignPage | null;
  }>;
  cameraRelay: CameraRelayState;
}

/** A Design Page as the Control Page shows it: what was fetched, or why the fetch failed. */
export interface ControlDesignPage {
  url: string;
  shortUrl: string;
  /** "not-fetched": no Design Page source for the URL's site, so it stays link only. */
  fetch: "not-fetched" | "fetching" | "fetched" | "failed";
  /** Why the fetch failed; shown only on the Control Page, never on stream. */
  error: string | null;
  title: string | null;
  imageCount: number | null;
}

type FetchState = { status: "fetching" } | { status: "failed"; error: string };

/** The Printer's camera as the Scene page plays it over WebRTC from go2rtc on the app's host. */
export interface SceneCamera {
  relayPort: number;
  stream: string;
}

const CONTROL = "control";

export interface App {
  url: string;
  close(): Promise<void>;
}

export async function startApp(options: AppOptions): Promise<App> {
  const store = await PrinterStore.open(options.configPath);
  const connections = new Map<string, PrinterConnection>();
  const printJobs = new Map<string, PrintJobTracker>();
  /** The plate preview of each Printer's current Print Job, read once when it starts; `job` counts Print Jobs. */
  const platePreviews = new Map<string, { job: number; png: Buffer | null }>();
  const previewReader = platePreviewReader({ port: options.printerFtpsPort });
  const sceneStreams = new Map<string, Set<ServerResponse>>();
  const controlStreams = new Map<string, Set<ServerResponse>>();
  const sources = new DesignPageSources({ makerWorldUrl: options.makerWorldUrl ?? "https://makerworld.com" });
  /** Fetches of link-only Design Pages in progress or failed; a fetched one replaces its link-only page. */
  const fetches = new WeakMap<DesignPage, FetchState>();
  const cameraRelay = new CameraRelay({ ...options.cameraRelay, host: options.host }, () => {
    for (const printer of store.list()) broadcastScene(printer);
    broadcastControlState();
  });

  /** Where the Scene page plays the Printer's camera: its stream on go2rtc, if go2rtc is running. */
  const cameraOf = (printer: PrinterConfig): SceneCamera | null =>
    cameraRelay.state.status === "running" ? { relayPort: options.cameraRelay.apiPort, stream: printer.id } : null;
  const sceneOf = (printer: PrinterConfig) => ({
    ...sceneState(printer, connections.get(printer.id)!.current, printJobs.get(printer.id)!, options.clock, platePreviewUrl(printer)),
    camera: cameraOf(printer),
  });
  const platePreviewUrl = (printer: PrinterConfig): string | null => {
    const preview = platePreviews.get(printer.id);
    return preview?.png ? `/api/scenes/${printer.id}/plate-preview.png?job=${preview.job}` : null;
  };
  /** A new Print Job: drops the previous plate preview and reads this one's, once. */
  const readPlatePreview = (printerId: string, status: PrinterStatus) => {
    const job = (platePreviews.get(printerId)?.job ?? 0) + 1;
    platePreviews.set(printerId, { job, png: null });
    const printer = store.get(printerId);
    if (!printer) return;
    void previewReader.read(printer, status).then((png) => {
      // A newer Print Job or a removed Printer makes this read stale.
      if (!png || platePreviews.get(printerId)?.job !== job) return;
      platePreviews.set(printerId, { job, png });
      const current = store.get(printerId);
      if (current) broadcastScene(current);
    });
  };
  const broadcastScene = (printer: PrinterConfig) => {
    for (const res of sceneStreams.get(printer.id) ?? []) send(res, sceneOf(printer));
  };

  /** Connects to the Printer with its current settings, replacing any earlier connection to it. */
  const connect = (printer: PrinterConfig) => {
    // Broadcasts with the Printer's current settings; a removed Printer has no Scene left.
    const broadcast = () => {
      const current = store.get(printer.id);
      if (!current) return;
      broadcastScene(current);
      broadcastControlState();
    };
    // An edited Printer keeps its Print Job tracking; only the connection is replaced.
    let jobs = printJobs.get(printer.id);
    if (!jobs) {
      jobs = new PrintJobTracker({
        clock: options.clock,
        doneMs: options.doneCardMs ?? 2 * 60_000,
        lastFinished: store.lastFinishedPrintJob(printer.id),
        onFinished: (job) => {
          if (!store.get(printer.id)) return;
          store.setLastFinishedPrintJob(printer.id, job).catch((error) => {
            console.error(`Can't save the last finished Print Job of ${printer.id}:`, error);
          });
        },
        onStarted: (status) => readPlatePreview(printer.id, status),
        onChange: broadcast,
      });
      printJobs.set(printer.id, jobs);
    }
    const tracker = jobs;
    const previous = connections.get(printer.id);
    const connection: PrinterConnection = new PrinterConnection(printer, {
      port: options.printerMqttPort,
      clock: options.clock,
      reconnectMs: options.printerReconnectMs,
      maxReconnectMs: 60_000,
      onChange: (state) => {
        // A replaced or closed connection no longer speaks for the Printer.
        if (connections.get(printer.id) !== connection) return;
        tracker.observe(state.status, printJobName(state.status));
        broadcast();
      },
    });
    connections.set(printer.id, connection);
    void previous?.close();
  };
  for (const printer of store.list()) connect(printer);

  /**
   * Fetches a link-only Design Page's data once, if a Design Page source handles its site.
   * On success the Print Job's Design Page becomes the fetched one; on failure it stays link only.
   */
  const fetchDesignPage = (printerId: string, page: DesignPage) => {
    const source = page.status === "link-only" ? sources.sourceFor(page.url) : null;
    if (!source) return;
    fetches.set(page, { status: "fetching" });
    source.fetch(new URL(page.url)).then(
      (design) => {
        fetches.delete(page);
        printJobs.get(printerId)?.replace(page, { status: "fetched", url: page.url, design });
      },
      (error: unknown) => {
        fetches.set(page, { status: "failed", error: (error as Error)?.message ?? String(error) });
        broadcastControlState();
      },
    );
  };
  const controlDesignPage = (page: DesignPage | null): ControlDesignPage | null => {
    if (!page) return null;
    const fetching = fetches.get(page);
    return {
      url: page.url,
      shortUrl: shortUrl(page.url),
      fetch: page.status === "fetched" ? "fetched" : (fetching?.status ?? "not-fetched"),
      error: fetching?.status === "failed" ? fetching.error : null,
      title: page.status === "fetched" ? page.design.title : null,
      imageCount: page.status === "fetched" ? page.design.images.length : null,
    };
  };

  /** What the Control Page shows; never contains access codes. */
  const controlState = (): ControlState => ({
    printers: store.list().map((printer) => {
      const live = connections.get(printer.id)!.current;
      const scene = sceneOf(printer);
      return {
        id: printer.id,
        name: printer.name,
        ip: printer.ip,
        serial: printer.serial,
        sceneUrl: `${url}/scene/${printer.id}`,
        connection: live.connection,
        error: live.error,
        printJobName: scene.printJobName,
        progress: scene.progress,
        designPage: controlDesignPage(printJobs.get(printer.id)!.designPage),
        nextDesignPage: controlDesignPage(printJobs.get(printer.id)!.nextDesignPage),
      };
    }),
    cameraRelay: cameraRelay.state,
  });
  const broadcastControlState = () => {
    for (const res of controlStreams.get(CONTROL) ?? []) send(res, controlState());
  };

  const server = createServer(async (req, res) => {
    try {
      await route(req, res);
    } catch (error) {
      if (error instanceof BadRequest || error instanceof SyntaxError || error instanceof InvalidDesignPageUrl) return json(res, 400, { error: error.message });
      json(res, 500, { error: (error as Error).message });
    }
  });

  async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const path = new URL(req.url ?? "/", "http://x").pathname;
    let m: RegExpMatchArray | null;

    if (req.method === "POST" && path === "/api/printers") {
      const printer = await store.add(parseNewPrinter(await readJson(req)));
      connect(printer);
      await cameraRelay.apply(store.list());
      broadcastControlState();
      return json(res, 201, { id: printer.id, sceneUrl: `${url}/scene/${printer.id}` });
    }
    if (req.method === "PUT" && (m = path.match(/^\/api\/printers\/([^/]+)\/design-page$/))) {
      const jobs = printJobs.get(decodeURIComponent(m[1]!));
      if (!jobs) return json(res, 404, { error: "No such Printer" });
      const page = parseDesignPage(((await readJson(req)) as Record<string, unknown>)?.url);
      fetchDesignPage(decodeURIComponent(m[1]!), page);
      jobs.attach(page);
      return json(res, 200, {});
    }
    if (req.method === "POST" && (m = path.match(/^\/api\/printers\/([^/]+)\/design-page\/retry$/))) {
      const printerId = decodeURIComponent(m[1]!);
      const jobs = printJobs.get(printerId);
      if (!jobs) return json(res, 404, { error: "No such Printer" });
      const failed = [jobs.designPage, jobs.nextDesignPage].filter((page) => page && fetches.get(page)?.status === "failed");
      if (failed.length === 0) return json(res, 409, { error: "No failed Design Page fetch to retry" });
      for (const page of failed) fetchDesignPage(printerId, page!);
      broadcastControlState();
      return json(res, 200, {});
    }
    if (req.method === "DELETE" && (m = path.match(/^\/api\/printers\/([^/]+)\/design-page$/))) {
      const jobs = printJobs.get(decodeURIComponent(m[1]!));
      if (!jobs) return json(res, 404, { error: "No such Printer" });
      jobs.attach(null);
      return json(res, 200, {});
    }
    if (req.method === "PUT" && (m = path.match(/^\/api\/printers\/([^/]+)$/))) {
      const current = store.get(decodeURIComponent(m[1]!));
      if (!current) return json(res, 404, { error: "No such Printer" });
      const body = (await readJson(req)) as Record<string, unknown>;
      // The Control Page never sees access codes; an empty one keeps the current code.
      const accessCode = typeof body?.accessCode === "string" && body.accessCode.trim() ? body.accessCode : current.accessCode;
      const printer = (await store.update(current.id, parseNewPrinter({ ...body, accessCode })))!;
      connect(printer);
      await cameraRelay.apply(store.list());
      broadcastScene(printer);
      broadcastControlState();
      return json(res, 200, { id: printer.id, sceneUrl: `${url}/scene/${printer.id}` });
    }
    if (req.method === "DELETE" && (m = path.match(/^\/api\/printers\/([^/]+)$/))) {
      const printer = store.get(decodeURIComponent(m[1]!));
      if (!printer) return json(res, 404, { error: "No such Printer" });
      await store.remove(printer.id);
      const connection = connections.get(printer.id);
      connections.delete(printer.id);
      printJobs.get(printer.id)?.close();
      printJobs.delete(printer.id);
      platePreviews.delete(printer.id);
      await connection?.close();
      await cameraRelay.apply(store.list());
      // Tell open Scenes the Printer is gone, then close their streams; the Scene URL now 404s.
      for (const scene of sceneStreams.get(printer.id) ?? []) {
        send(scene, { printer: { id: printer.id, name: printer.name }, removed: true });
        scene.end();
      }
      sceneStreams.delete(printer.id);
      broadcastControlState();
      res.writeHead(204).end();
      return;
    }
    if (req.method === "GET" && (m = path.match(/^\/api\/scenes\/([^/]+)\/plate-preview\.png$/))) {
      const png = platePreviews.get(decodeURIComponent(m[1]!))?.png;
      if (!png) return json(res, 404, { error: "No plate preview" });
      res.writeHead(200, { "content-type": "image/png", "cache-control": "no-cache" });
      res.end(png);
      return;
    }
    if (req.method === "GET" && path === "/") return page(res, "control.html");
    if (req.method === "GET" && (m = path.match(/^\/scene\/([^/]+)$/))) {
      if (!store.get(decodeURIComponent(m[1]!))) return json(res, 404, { error: "No such Printer" });
      return page(res, "scene.html");
    }
    if (req.method === "GET" && path === "/api/printers") {
      return json(res, 200, controlState());
    }
    if (req.method === "GET" && path === "/api/control/events") {
      openStream(res, controlStreams, CONTROL);
      return send(res, controlState());
    }
    if (req.method === "GET" && (m = path.match(/^\/api\/scenes\/([^/]+)\/events$/))) {
      const printer = store.get(m[1]!);
      if (!printer) return json(res, 404, { error: "No such Printer" });
      openStream(res, sceneStreams, printer.id);
      return send(res, sceneOf(printer));
    }
    json(res, 404, { error: "Not found" });
  }

  await new Promise<void>((resolve) => server.listen(options.port, options.host, resolve));
  const url = `http://${options.host}:${(server.address() as AddressInfo).port}`;
  await cameraRelay.apply(store.list());

  return {
    url,
    async close() {
      for (const streams of [...sceneStreams.values(), ...controlStreams.values()]) {
        for (const res of streams) res.end();
      }
      for (const jobs of printJobs.values()) jobs.close();
      previewReader.close();
      await Promise.all([...connections.values()].map((c) => c.close()));
      await cameraRelay.close();
      await store.flush();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

function openStream(res: ServerResponse, streams: Map<string, Set<ServerResponse>>, key: string): void {
  res.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache",
    connection: "keep-alive",
  });
  // Browsers' EventSource reconnects by itself; ask it to retry quickly.
  res.write("retry: 1000\n\n");
  let set = streams.get(key);
  if (!set) streams.set(key, (set = new Set()));
  set.add(res);
  res.on("close", () => set.delete(res));
}

async function page(res: ServerResponse, file: string): Promise<void> {
  const html = await readFile(new URL(`./pages/${file}`, import.meta.url), "utf8");
  res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" });
  res.end(html);
}

function send(res: ServerResponse, data: unknown): void {
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  let body = "";
  for await (const chunk of req) body += chunk;
  return JSON.parse(body || "{}");
}

function parseNewPrinter(body: unknown): NewPrinter {
  const b = body as Record<string, unknown>;
  const field = (key: string) => {
    const value = typeof b?.[key] === "string" ? (b[key] as string).trim() : "";
    if (!value) throw new BadRequest(`Missing ${key}`);
    return value;
  };
  return { name: field("name"), ip: field("ip"), serial: field("serial"), accessCode: field("accessCode") };
}

class BadRequest extends Error {}
