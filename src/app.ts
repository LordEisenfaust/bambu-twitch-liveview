// The app: one HTTP server serving the Control Page, its API, and one Scene
// per Printer, with a live connection to every configured Printer.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { fileURLToPath } from "node:url";
import type { AddressInfo } from "node:net";
import { CameraRelay, type CameraRelayOptions, type CameraRelayState } from "./camera-relay.ts";
import type { Clock } from "./clock.ts";
import { parseDesignPage } from "./design-page.ts";
import { BadRequest, font, json, page, parseNewPrinter, readJson } from "./http.ts";
import { Languages, REFERENCE_LANGUAGE, type LanguageChoice } from "./languages.ts";
import { LiveStreams } from "./live-streams.ts";
import { message, MessageError } from "./message.ts";
import { Printers, type Printer, type PrinterRow } from "./printer.ts";
import { PrinterStore, type PrinterConfig } from "./printer-store.ts";
import type { DesignPageTarget } from "./print-jobs.ts";

export type { ControlDesignPage } from "./printer.ts";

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
  printers: Array<PrinterRow & { sceneUrl: string }>;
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

/** Handles a request for one Printer, named by the route's first path segment: its settings, and the Printer live. */
type PrinterHandler = (req: IncomingMessage, res: ServerResponse, printer: PrinterConfig, live: Printer) => Promise<void> | void;

export async function startApp(options: AppOptions): Promise<App> {
  const store = await PrinterStore.open(options.configPath);
  const languages = await Languages.load(options.languagesDir ?? fileURLToPath(new URL("./pages/languages/", import.meta.url)));
  /** The chosen Language, or English if none was chosen or its file is gone. */
  const language = () => (store.language && languages.has(store.language) ? store.language : REFERENCE_LANGUAGE);
  const streams = new LiveStreams();
  const printers = new Printers(
    {
      store,
      clock: options.clock,
      mqttPort: options.printerMqttPort,
      ftpsPort: options.printerFtpsPort,
      reconnectMs: options.printerReconnectMs,
      doneMs: options.doneCardMs ?? 2 * 60_000,
      makerWorldUrl: options.makerWorldUrl ?? "https://makerworld.com",
    },
    (printerId) => {
      broadcastScene(printerId);
      broadcastControlState();
    },
  );
  const cameraRelay = new CameraRelay({ ...options.cameraRelay, host: options.host }, () => {
    for (const printer of store.list()) broadcastScene(printer.id);
    broadcastControlState();
  });

  const sceneUrl = (printer: PrinterConfig) => `${url}/scene/${printer.id}`;
  /** Where the Scene page plays the Printer's camera: its stream on go2rtc, if go2rtc is running. */
  const cameraOf = (printer: PrinterConfig): SceneCamera | null =>
    cameraRelay.state.status === "running" ? { relayPort: options.cameraRelay.apiPort, stream: printer.id } : null;
  const sceneOf = (printer: PrinterConfig) => ({
    ...printers.get(printer.id)!.scene(),
    camera: cameraOf(printer),
    language: language(),
  });
  /** Broadcasts with the Printer's current settings; a removed Printer has no Scene left. */
  const broadcastScene = (printerId: string) => {
    const printer = store.get(printerId);
    if (printer) streams.sendScene(printerId, () => sceneOf(printer));
  };

  /** What the Control Page shows; never contains access codes. */
  const controlState = (): ControlState => ({
    printers: store.list().map((printer) => ({ ...printers.get(printer.id)!.controlRow(), sceneUrl: sceneUrl(printer) })),
    cameraRelay: cameraRelay.state,
    language: { current: language(), available: languages.choices() },
  });
  const broadcastControlState = () => streams.sendControl(controlState);

  const printerRoutes: Array<{ method: string; path: RegExp; handle: PrinterHandler }> = [
    {
      method: "PUT",
      path: /^\/api\/printers\/([^/]+)\/design-page$/,
      async handle(req, res, _printer, live) {
        const body = (await readJson(req)) as Record<string, unknown>;
        live.attachDesignPage(parseDesignPage(body?.url), parseTarget(body?.for));
        json(res, 200, {});
      },
    },
    {
      method: "POST",
      path: /^\/api\/printers\/([^/]+)\/design-page\/retry$/,
      handle(_req, res, _printer, live) {
        if (!live.retryDesignPages()) return json(res, 409, { error: message("error.nothingToRetry") });
        json(res, 200, {});
      },
    },
    {
      method: "DELETE",
      path: /^\/api\/printers\/([^/]+)\/design-page$/,
      handle(req, res, _printer, live) {
        live.removeDesignPage(parseTarget(new URL(req.url ?? "/", "http://x").searchParams.get("for")));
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
        json(res, 200, { id: printer.id, sceneUrl: sceneUrl(printer) });
      },
    },
    {
      method: "DELETE",
      path: /^\/api\/printers\/([^/]+)$/,
      async handle(_req, res, printer) {
        await store.remove(printer.id);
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
      handle(req, res, _printer, live) {
        const png = live.platePreviewPng(Number(new URL(req.url ?? "/", "http://x").searchParams.get("n")));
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
      return handle(req, res, printer, printers.get(printer.id)!);
    }
    json(res, 404, { error: message("error.notFound") });
  }

  const server = createServer(async (req, res) => {
    try {
      await route(req, res);
    } catch (error) {
      if (error instanceof SyntaxError) return json(res, 400, { error: message("error.invalidJson") });
      if (error instanceof MessageError) return json(res, 400, { error: error.reason });
      json(res, 500, { error: message("error.unexpected", { detail: (error as Error).message }) });
    }
  });

  for (const printer of store.list()) printers.connect(printer);
  await new Promise<void>((resolve) => server.listen(options.port, options.host, resolve));
  const url = `http://${options.host}:${(server.address() as AddressInfo).port}`;
  await cameraRelay.apply(store.list());

  return {
    url,
    async close() {
      streams.close();
      await printers.close();
      await cameraRelay.close();
      await store.flush();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
