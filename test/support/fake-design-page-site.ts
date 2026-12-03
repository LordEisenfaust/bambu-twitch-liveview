// A fake Design Page site: a local HTTP server standing in for makerworld.com,
// serving responses recorded from the real site (test/fixtures/makerworld).
// The MakerWorld Design Page source is pointed at it. Each Design answers with a
// recorded design endpoint response or Design Page, or is blocked the way
// Cloudflare blocks automated requests (403 with a challenge page).
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

const fixture = (name: string) => readFileSync(new URL(`../fixtures/makerworld/${name}`, import.meta.url), "utf8");

/** Recorded responses, keyed by what they are. */
export const RECORDED = {
  /** `GET /api/v1/design-service/design/1400373`, recorded 2026-12-02. */
  designEndpoint1400373: fixture("design-1400373.json"),
  /** `GET /de/models/1400373`, recorded 2026-12-02 in a browser and trimmed (see the fixture folder's README). */
  designPage1400373: fixture("design-page-1400373.html"),
  /** What Cloudflare answers an automated request it blocks, recorded 2026-12-02 (HTTP 403). */
  cloudflareChallenge: fixture("cloudflare-challenge.html"),
} as const;

export type Answer = { status: number; type: "json" | "html"; body: string };

export const BLOCKED: Answer = { status: 403, type: "html", body: RECORDED.cloudflareChallenge };
export const NOT_FOUND: Answer = { status: 404, type: "json", body: '{"code":404,"error":"The server cannot find the requested resource."}' };

export interface DesignAnswers {
  /** The design endpoint's answer; blocked unless set. */
  endpoint?: Answer;
  /** The Design Page's answer; blocked unless set. */
  page?: Answer;
}

export class FakeDesignPageSite {
  /** Paths requested so far, in order. */
  readonly requests: string[] = [];
  private readonly designs = new Map<string, DesignAnswers>();
  private readonly server: Server;
  readonly url: string;
  private constructor(server: Server, url: string) {
    this.server = server;
    this.url = url;
  }

  static async start(): Promise<FakeDesignPageSite> {
    let site: FakeDesignPageSite | undefined;
    const server = createServer((req, res) => {
      const path = new URL(req.url ?? "/", "http://x").pathname;
      site!.requests.push(path);
      const answer = site!.answer(path);
      res.writeHead(answer.status, { "content-type": answer.type === "json" ? "application/json; charset=utf-8" : "text/html; charset=UTF-8" });
      res.end(answer.body);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    site = new FakeDesignPageSite(server, `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    return site;
  }

  /** Sets how the site answers for one Design id. */
  serve(designId: string | number, answers: DesignAnswers): void {
    this.designs.set(String(designId), answers);
  }

  private answer(path: string): Answer {
    let m: RegExpMatchArray | null;
    if ((m = path.match(/^\/api\/v1\/design-service\/design\/(\d+)$/))) {
      return this.designs.has(m[1]!) ? (this.designs.get(m[1]!)!.endpoint ?? BLOCKED) : NOT_FOUND;
    }
    if ((m = path.match(/^(?:\/[a-z-]+)?\/models\/(\d+)/))) {
      return this.designs.has(m[1]!) ? (this.designs.get(m[1]!)!.page ?? BLOCKED) : BLOCKED;
    }
    return { status: 404, type: "html", body: "Not found" };
  }

  stop(): Promise<void> {
    this.server.closeAllConnections();
    return new Promise((resolve) => this.server.close(() => resolve()));
  }
}

export const json = (body: string): Answer => ({ status: 200, type: "json", body });
export const html = (body: string): Answer => ({ status: 200, type: "html", body });
