// Starts the real app in-process for a test: its own port, its own config file
// in a temp dir, a fake clock, and the Printer MQTT port pointed at a fake
// Printer, and the MakerWorld Design Page source pointed at a fake Design Page site. Tests talk to it only through the Control Page API and the
// Scene state stream.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startApp, type App } from "../../src/app.ts";
import type { Clock } from "../../src/clock.ts";
import { createServer, type AddressInfo } from "node:net";
import { FakeDesignPageSite } from "./fake-design-page-site.ts";
import type { DesignPageSource } from "../../src/design-page-sources.ts";
import { MakerWorldSource } from "../../src/makerworld.ts";

/** A TCP port nothing listens on right now. */
async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

/** A clock that only moves when the test moves it; due timers fire on `set` / `advance`. */
export class FakeClock implements Clock {
  private current: Date;
  private timers: Array<{ at: number; callback: () => void }> = [];
  constructor(iso: string) {
    this.current = new Date(iso);
  }
  now(): Date {
    return new Date(this.current);
  }
  after(ms: number, callback: () => void): () => void {
    const timer = { at: this.current.getTime() + ms, callback };
    this.timers.push(timer);
    return () => {
      this.timers = this.timers.filter((t) => t !== timer);
    };
  }
  set(iso: string): void {
    this.moveTo(new Date(iso).getTime());
  }
  advance(ms: number): void {
    this.moveTo(this.current.getTime() + ms);
  }
  private moveTo(time: number): void {
    for (;;) {
      const due = this.timers.filter((t) => t.at <= time).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      this.timers = this.timers.filter((t) => t !== due);
      this.current = new Date(due.at);
      due.callback();
    }
    this.current = new Date(time);
  }
}

export interface TestAppOptions {
  printerMqttPort: number;
  /** Port of the Printers' FTPS server; defaults to one nothing listens on (no plate preview). */
  printerFtpsPort?: number;
  clock?: FakeClock;
  /** Reuse a config dir to simulate an app restart. */
  configDir?: string;
  /** The go2rtc binary to run; defaults to a path that doesn't exist (no camera relay). */
  go2rtcBinary?: string;
  /** The fake Design Page site standing in for MakerWorld; one of its own (blocking everything) unless given. */
  designPageSite?: FakeDesignPageSite;
  /** Design Page sources for other sites, after the MakerWorld one. */
  extraDesignPageSources?: DesignPageSource[];
  /** The folder of Language files; the app's own by default. */
  languagesDir?: string;
}

export interface TestApp {
  url: string;
  configDir: string;
  /** The port of go2rtc's API, which is also the Scene's camera relay port. */
  go2rtcApiPort: number;
  clock: FakeClock;
  designPageSite: FakeDesignPageSite;
  addPrinter(printer: NewPrinter): Promise<{ id: string; sceneUrl: string }>;
  /** Edits a Printer; an empty or missing access code keeps the current one. Returns the HTTP status. */
  editPrinter(id: string, printer: Partial<NewPrinter>): Promise<number>;
  /** Removes a Printer. Returns the HTTP status. */
  removePrinter(id: string): Promise<number>;
  listPrinters(): Promise<ControlPrinter[]>;
  /**
   * Pastes a Design Page URL for a Printer on the Control Page; resolves with the HTTP response.
   * By default it attaches to the running Print Job, else as the next one's; `for` picks the
   * Design Page the Scene shows or the next Print Job's explicitly.
   */
  attachDesignPage(printerId: string, url: string, target?: DesignPageTarget): Promise<Response>;
  /** Removes the Printer's Design Page on the Control Page; `for` as for attaching. */
  removeDesignPage(printerId: string, target?: DesignPageTarget): Promise<Response>;
  /** Retries the failed Design Page fetch on the Control Page. */
  retryDesignPage(printerId: string): Promise<Response>;
  /** Chooses the Language on the Control Page. */
  setLanguage(code: string): Promise<Response>;
  /** A Language's texts as the pages load them. */
  languageTexts(code: string): Promise<unknown>;
  sceneStates(printerId: string): EventStream<any>;
  controlStates(): EventStream<ControlState>;
  /** Stops the app; keeps the config dir for a restart. */
  stop(): Promise<void>;
  /** Stops the app and deletes its config dir. */
  dispose(): Promise<void>;
}

/** Which Design Page an attach or remove acts on: the one the Scene shows, or the next Print Job's. */
export type DesignPageTarget = "scene" | "next";

export interface NewPrinter {
  name: string;
  ip: string;
  serial: string;
  accessCode: string;
}

export interface ControlState {
  printers: ControlPrinter[];
  cameraRelay: { status: string; error: Message | null };
  language: { current: string; available: Array<{ code: string; name: string; percent: number }> };
}

/** A message the server sends for the pages to translate. */
export interface Message {
  code: string;
  params?: Record<string, string | number | Message>;
}

export interface ControlPrinter {
  id: string;
  name: string;
  ip: string;
  serial: string;
  sceneUrl: string;
  connection: string;
  error: Message | null;
  [key: string]: unknown;
}

export async function startTestApp(options: TestAppOptions): Promise<TestApp> {
  const configDir = options.configDir ?? (await mkdtemp(join(tmpdir(), "btl-test-")));
  const clock = options.clock ?? new FakeClock("2026-12-02T20:24:00Z");
  const streams: EventStream<unknown>[] = [];
  const designPageSite = options.designPageSite ?? (await FakeDesignPageSite.start());
  // Test files run in parallel: each app gets its own go2rtc API port.
  const go2rtcApiPort = await freePort();
  const app: App = await startApp({
    port: 0,
    host: "127.0.0.1",
    configPath: join(configDir, "config.json"),
    clock,
    printerMqttPort: options.printerMqttPort,
    printerFtpsPort: options.printerFtpsPort ?? 1,
    printerReconnectMs: 1000,
    designPageSources: [new MakerWorldSource(designPageSite.url), ...(options.extraDesignPageSources ?? [])],
    ...(options.languagesDir ? { languagesDir: options.languagesDir } : {}),
    cameraRelay: {
      binary: options.go2rtcBinary ?? join(configDir, "no-go2rtc-here"),
      configPath: join(configDir, "go2rtc.yaml"),
      apiPort: go2rtcApiPort,
      webrtcPort: 8555,
      restartMs: 100,
    },
  });

  const stop = async () => {
    for (const stream of streams) stream.close();
    await app.close();
    if (!options.designPageSite) await designPageSite.stop();
  };

  return {
    url: app.url,
    configDir,
    go2rtcApiPort,
    clock,
    designPageSite,
    async addPrinter(printer) {
      const res = await fetch(`${app.url}/api/printers`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(printer),
      });
      if (res.status !== 201) throw new Error(`addPrinter: ${res.status} ${await res.text()}`);
      return res.json();
    },
    async editPrinter(id, printer) {
      const res = await fetch(`${app.url}/api/printers/${encodeURIComponent(id)}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(printer),
      });
      await res.text();
      return res.status;
    },
    async removePrinter(id) {
      const res = await fetch(`${app.url}/api/printers/${encodeURIComponent(id)}`, { method: "DELETE" });
      await res.text();
      return res.status;
    },
    async listPrinters() {
      const res = await fetch(`${app.url}/api/printers`);
      return (await res.json()).printers;
    },
    attachDesignPage(printerId, url, target) {
      return fetch(`${app.url}/api/printers/${printerId}/design-page`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url, for: target }),
      });
    },
    removeDesignPage(printerId, target) {
      return fetch(`${app.url}/api/printers/${printerId}/design-page${target ? `?for=${target}` : ""}`, { method: "DELETE" });
    },
    retryDesignPage(printerId) {
      return fetch(`${app.url}/api/printers/${printerId}/design-page/retry`, { method: "POST" });
    },
    setLanguage(code) {
      return fetch(`${app.url}/api/language`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code }),
      });
    },
    async languageTexts(code) {
      return (await fetch(`${app.url}/api/languages/${encodeURIComponent(code)}`)).json();
    },
    sceneStates(printerId) {
      const stream = new EventStream<any>(`${app.url}/api/scenes/${printerId}/events`);
      streams.push(stream);
      return stream;
    },
    controlStates() {
      const stream = new EventStream<ControlState>(`${app.url}/api/control/events`);
      streams.push(stream as EventStream<unknown>);
      return stream;
    },
    stop,
    async dispose() {
      await stop();
      await rm(configDir, { recursive: true, force: true });
    },
  };
}

/** A minimal server-sent events client that collects every `data:` payload. */
export class EventStream<T> {
  readonly events: T[] = [];
  private readonly abort = new AbortController();
  private waiters: Array<() => void> = [];

  constructor(url: string) {
    void this.read(url).catch(() => {});
  }

  get latest(): T | undefined {
    return this.events.at(-1);
  }

  /** Resolves with the first event (already received or future) matching the predicate. */
  waitFor(predicate: (event: T) => boolean, timeoutMs = 5000): Promise<T> {
    return this.waitFrom(0, predicate, timeoutMs);
  }

  /** Like `waitFor`, but only considers events that arrive from now on. */
  waitForNext(predicate: (event: T) => boolean, timeoutMs = 5000): Promise<T> {
    return this.waitFrom(this.events.length, predicate, timeoutMs);
  }

  private async waitFrom(start: number, predicate: (event: T) => boolean, timeoutMs: number): Promise<T> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const found = this.events.slice(start).find(predicate);
      if (found !== undefined) return found;
      const left = deadline - Date.now();
      if (left <= 0) {
        throw new Error(`No matching event within ${timeoutMs} ms. Latest: ${JSON.stringify(this.latest)}`);
      }
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, left);
        this.waiters.push(() => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
  }

  close(): void {
    this.abort.abort();
  }

  private async read(url: string): Promise<void> {
    const res = await fetch(url, { signal: this.abort.signal, headers: { accept: "text/event-stream" } });
    if (!res.ok || !res.body) throw new Error(`EventStream ${url}: ${res.status}`);
    const decoder = new TextDecoder();
    let buffer = "";
    for await (const chunk of res.body) {
      buffer += decoder.decode(chunk, { stream: true });
      let end: number;
      while ((end = buffer.indexOf("\n\n")) !== -1) {
        const block = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        const data = block
          .split("\n")
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).trimStart())
          .join("\n");
        if (data) {
          this.events.push(JSON.parse(data));
          const waiters = this.waiters;
          this.waiters = [];
          for (const wake of waiters) wake();
        }
      }
    }
  }
}
