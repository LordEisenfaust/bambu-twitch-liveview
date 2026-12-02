// The app: one HTTP server serving the Control Page, its API, and one Scene
// per Printer, with a live connection to every configured Printer.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { fileURLToPath } from "node:url";
import type { AddressInfo } from "node:net";
import { CameraRelay, type CameraRelayOptions, type CameraRelayState } from "./camera-relay.ts";
import type { Clock } from "./clock.ts";
import { InvalidDesignPageUrl, parseDesignPage, type DesignPage } from "./design-page.ts";
import { DesignPageFetches, type ControlDesignPage } from "./design-page-fetches.ts";
import { BadRequest, font, json, page, parseNewPrinter, readJson } from "./http.ts";
import { Languages, REFERENCE_LANGUAGE, type LanguageChoice } from "./languages.ts";
import { LivePrinters } from "./live-printers.ts";
import { LiveStreams } from "./live-streams.ts";
import { PlatePreviews } from "./plate-previews.ts";
import { message, type Message } from "./message.ts";
import type { Connection } from "./printer-connection.ts";
import { PrinterStore, type PrinterConfig } from "./printer-store.ts";
import { printJobState, type PrintJobState } from "./print-job-state.ts";
import type { DesignPageTarget } from "./print-jobs.ts";
import { sceneState, type Progress } from "./scene-state.ts";

export type { ControlDesignPage } from "./design-page-fetches.ts";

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
  /** The folder of Language files; the app's own `pages/languages/` unless tests give another. */
  languagesDir?: string;
}

export interface ControlState {
  printers: Array<{
    id: string;
    name: string;
    ip: string;
    serial: string;
    sceneUrl: string;
    connection: Connection;
    /** Why the Printer can't be reached. */
    error: Message | null;
    /** What the Printer last reported about its Print Job; null before its first report. */
    printJobState: PrintJobState | null;
    printJobName: string | null;
    progress: Progress | null;
    /** The Design Page the Scene shows: the current Print Job's, or on Done! / Printer idle the last finished one's. */
    designPage: ControlDesignPage | null;
    /** The Design Page pasted while no Print Job was running, for the next Print Job. */
    nextDesignPage: ControlDesignPage | null;
  }>;
  cameraRelay: CameraRelayState;
  language: { current: string; available: LanguageChoice[] };
}

/** The Printer's camera as the Scene page plays it over WebRTC from go2rtc on the app's host. */
export interface SceneCamera {
  relayPort: number;
  stream: string;
}

export interface App {
  url: string;
  close(): Promise<void>;
}

/** Which Design Page a Control Page request acts on; absent means the default (see PrintJobTracker). */
function parseTarget(value: unknown): DesignPageTarget | null {
  if (value === undefined || value === null || value === "") return null;
  if (value === "scene" || value === "next") return value;
  throw new BadRequest(message("error.unknownDesignPageTarget", { target: String(value) }));
}

/** Handles a request for one Printer, named by the route's first path segment. */
type PrinterHandler = (req: IncomingMessage, res: ServerResponse, printer: PrinterConfig) => Promise<void> | void;

export async function startApp(options: AppOptions): Promise<App> {
  const store = await PrinterStore.open(options.configPath);
  const languages = await Languages.load(options.languagesDir ?? fileURLToPath(new URL("./pages/languages/", import.meta.url)));
  /** The chosen Language, or English if none was chosen or its file is gone. */
  const language = () => (store.language && languages.has(store.language) ? store.language : REFERENCE_LANGUAGE);
  const streams = new LiveStreams();
  const platePreviews = new PlatePreviews({ ftpsPort: options.printerFtpsPort }, (printerId) => broadcastScene(printerId));
  const designPageFetches = new DesignPageFetches(
    { makerWorldUrl: options.makerWorldUrl ?? "https://makerworld.com" },
    () => broadcastControlState(),
  );
  const printers = new LivePrinters({
    store,
    clock: options.clock,
    mqttPort: options.printerMqttPort,
    reconnectMs: options.printerReconnectMs,
    doneMs: options.doneCardMs ?? 2 * 60_000,
    onChange: (printerId) => {
      broadcastScene(printerId);
      broadcastControlState();
    },
    onPrintJobStarted: (printerId, status) => {
      const printer = store.get(printerId);
      if (printer) platePreviews.read(printer, status);
    },
    onPrintJobFinished: (printerId) => platePreviews.finished(printerId),
  });
  const cameraRelay = new CameraRelay({ ...options.cameraRelay, host: options.host }, () => {
    for (const printer of store.list()) broadcastScene(printer.id);
    broadcastControlState();
  });

  const sceneUrl = (printer: PrinterConfig) => `${url}/scene/${printer.id}`;
  /** Where the Scene page plays the Printer's camera: its stream on go2rtc, if go2rtc is running. */
  const cameraOf = (printer: PrinterConfig): SceneCamera | null =>
    cameraRelay.state.status === "running" ? { relayPort: options.cameraRelay.apiPort, stream: printer.id } : null;
  const sceneOf = (printer: PrinterConfig) => {
    const { live, printJobs } = printers.get(printer.id)!;
    return {
      ...sceneState(printer, live, printJobs, options.clock, platePreviews.urls(printer.id)),
      camera: cameraOf(printer),
      language: language(),
    };
  };
  /** Broadcasts with the Printer's current settings; a removed Printer has no Scene left. */
  const broadcastScene = (printerId: string) => {
    const printer = store.get(printerId);
    if (printer) streams.sendScene(printerId, () => sceneOf(printer));
  };

  /** What the Control Page shows; never contains access codes. */
  const controlState = (): ControlState => ({
    printers: store.list().map((printer) => {
      const { live, printJobs } = printers.get(printer.id)!;
      const scene = sceneOf(printer);
      return {
        id: printer.id,
        name: printer.name,
        ip: printer.ip,
        serial: printer.serial,
        sceneUrl: sceneUrl(printer),
        connection: live.connection,
        error: live.error,
        printJobState: printJobState(live.status),
        printJobName: scene.printJobName,
        progress: scene.progress,
        designPage: designPageFetches.view(printJobs.designPage),
        nextDesignPage: designPageFetches.view(printJobs.nextDesignPage),
      };
    }),
    cameraRelay: cameraRelay.state,
    language: { current: language(), available: languages.choices() },
  });
  const broadcastControlState = () => streams.sendControl(controlState);

  /** Fetches a pasted Design Page; once fetched, it replaces the link-only one wherever the Printer holds it. */
  const fetchDesignPage = (printerId: string, page: DesignPage) =>
    designPageFetches.fetch(page, (fetched) => printers.get(printerId)?.printJobs.replace(page, fetched));

  const printerRoutes: Array<{ method: string; path: RegExp; handle: PrinterHandler }> = [
    {
      method: "PUT",
      path: /^\/api\/printers\/([^/]+)\/design-page$/,
      async handle(req, res, printer) {
        const body = (await readJson(req)) as Record<string, unknown>;
        const designPage = parseDesignPage(body?.url);
        const target = parseTarget(body?.for);
        fetchDesignPage(printer.id, designPage);
        printers.get(printer.id)!.printJobs.attach(designPage, target);
        json(res, 200, {});
      },
    },
    {
      method: "POST",
      path: /^\/api\/printers\/([^/]+)\/design-page\/retry$/,
      handle(_req, res, printer) {
        const { printJobs } = printers.get(printer.id)!;
        const failed = [printJobs.designPage, printJobs.nextDesignPage].filter((p) => designPageFetches.failed(p));
        if (failed.length === 0) return json(res, 409, { error: message("error.nothingToRetry") });
        for (const designPage of failed) fetchDesignPage(printer.id, designPage!);
        broadcastControlState();
        json(res, 200, {});
      },
    },
    {
      method: "DELETE",
      path: /^\/api\/printers\/([^/]+)\/design-page$/,
      handle(req, res, printer) {
        const target = parseTarget(new URL(req.url ?? "/", "http://x").searchParams.get("for"));
        printers.get(printer.id)!.printJobs.remove(target);
        json(res, 200, {});
      },
    },
    {
      method: "PUT",
      path: /^\/api\/printers\/([^/]+)$/,
      async handle(req, res, current) {
        const body = (await readJson(req)) as Record<string, unknown>;
        // The Control Page never sees access codes; an empty one keeps the current code.
        const accessCode = typeof body?.accessCode === "string" && body.accessCode.trim() ? body.accessCode : current.accessCode;
        const printer = (await store.update(current.id, parseNewPrinter({ ...body, accessCode })))!;
        printers.connect(printer);
        await cameraRelay.apply(store.list());
        broadcastScene(printer.id);
        broadcastControlState();
        json(res, 200, { id: printer.id, sceneUrl: sceneUrl(printer) });
      },
    },
    {
      method: "DELETE",
      path: /^\/api\/printers\/([^/]+)$/,
      async handle(_req, res, printer) {
        await store.remove(printer.id);
        platePreviews.drop(printer.id);
        await printers.remove(printer.id);
        await cameraRelay.apply(store.list());
        // Tell open Scenes the Printer is gone, then close their streams; the Scene URL now 404s.
        streams.endScenes(printer.id, { printer: { id: printer.id, name: printer.name }, removed: true });
        broadcastControlState();
        res.writeHead(204).end();
      },
    },
    {
      method: "GET",
      path: /^\/api\/scenes\/([^/]+)\/plate-preview\.png$/,
      handle(req, res, printer) {
        const png = platePreviews.png(printer.id, Number(new URL(req.url ?? "/", "http://x").searchParams.get("n")));
        if (!png) return json(res, 404, { error: message("error.noPlatePreview") });
        res.writeHead(200, { "content-type": "image/png", "cache-control": "no-cache" });
        res.end(png);
      },
    },
    {
      method: "GET",
      path: /^\/scene\/([^/]+)$/,
      handle: (_req, res) => page(res, "scene.html"),
    },
    {
      method: "GET",
      path: /^\/api\/scenes\/([^/]+)\/events$/,
      handle: (_req, res, printer) => streams.openScene(res, printer.id, sceneOf(printer)),
    },
  ];

  async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const path = new URL(req.url ?? "/", "http://x").pathname;

    if (req.method === "POST" && path === "/api/printers") {
      const printer = await store.add(parseNewPrinter(await readJson(req)));
      printers.connect(printer);
      await cameraRelay.apply(store.list());
      broadcastControlState();
      return json(res, 201, { id: printer.id, sceneUrl: sceneUrl(printer) });
    }
    if (req.method === "GET" && path === "/") return page(res, "control.html");
    if (req.method === "GET" && path.startsWith("/fonts/") && (await font(res, path.slice("/fonts/".length)))) return;
    if (req.method === "GET" && path === "/api/printers") return json(res, 200, controlState());
    if (req.method === "PUT" && path === "/api/language") {
      const code = ((await readJson(req)) as Record<string, unknown>)?.code;
      if (typeof code !== "string" || !languages.has(code)) {
        throw new BadRequest(message("error.unknownLanguage", { code: String(code) }));
      }
      await store.setLanguage(code);
      for (const printer of store.list()) broadcastScene(printer.id);
      broadcastControlState();
      return json(res, 200, {});
    }
    const languageTexts = req.method === "GET" ? path.match(/^\/api\/languages\/([^/]+)$/) : null;
    if (languageTexts) {
      const texts = languages.texts(decodeURIComponent(languageTexts[1]!));
      return texts ? json(res, 200, texts) : json(res, 404, { error: message("error.notFound") });
    }
    if (req.method === "GET" && path === "/api/control/events") return streams.openControl(res, controlState());
    for (const { method, path: pattern, handle } of printerRoutes) {
      const m = req.method === method ? path.match(pattern) : null;
      if (!m) continue;
      const printer = store.get(decodeURIComponent(m[1]!));
      if (!printer) return json(res, 404, { error: message("error.noSuchPrinter") });
      return handle(req, res, printer);
    }
    json(res, 404, { error: message("error.notFound") });
  }

  const server = createServer(async (req, res) => {
    try {
      await route(req, res);
    } catch (error) {
      if (error instanceof SyntaxError) return json(res, 400, { error: message("error.invalidJson") });
      if (error instanceof BadRequest || error instanceof InvalidDesignPageUrl) return json(res, 400, { error: error.reason });
      json(res, 500, { error: message("error.unexpected", { detail: (error as Error).message }) });
    }
  });

  for (const printer of store.list()) {
    printers.connect(printer);
    designPageFetches.restored(printers.get(printer.id)!.printJobs.lastFinished?.designPage ?? null);
  }
  await new Promise<void>((resolve) => server.listen(options.port, options.host, resolve));
  const url = `http://${options.host}:${(server.address() as AddressInfo).port}`;
  await cameraRelay.apply(store.list());

  return {
    url,
    async close() {
      streams.close();
      platePreviews.close();
      await printers.close();
      await cameraRelay.close();
      await store.flush();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
