// A stand-in for Printables' public GraphQL API, for tests: a local HTTP server
// that answers the `print(id)` query from memory, so no test touches the real
// Printables. Point a PrintablesSource at `apiUrl` and `mediaUrl`.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

/** A Design as the Printables API gives it (only the fields the app asks for). */
export interface PrintablesPrint {
  name: string;
  user: { publicUsername: string };
  likesCount: number;
  downloadCount: number;
  makesCount: number;
  image: { filePath: string } | null;
  images: Array<{ filePath: string }>;
}

/** What the stand-in answers for one Design id. Unset ids answer `print: null`, as Printables does. */
export type PrintablesAnswer = PrintablesPrint | { status: number } | { errors: string[] };

export class StandInPrintables {
  /** Design ids asked for so far, in order. */
  readonly requests: string[] = [];
  private readonly answers = new Map<string, PrintablesAnswer>();

  private readonly server: Server;
  readonly apiUrl: string;
  readonly mediaUrl: string;

  private constructor(server: Server, apiUrl: string, mediaUrl: string) {
    this.server = server;
    this.apiUrl = apiUrl;
    this.mediaUrl = mediaUrl;
  }

  static async start(): Promise<StandInPrintables> {
    let standIn: StandInPrintables;
    const server = createServer(async (req, res) => {
      let body = "";
      for await (const chunk of req) body += chunk;
      if (req.method !== "POST" || req.url !== "/graphql/") {
        res.writeHead(404).end();
        return;
      }
      const { variables } = JSON.parse(body) as { variables?: { id?: string } };
      const id = String(variables?.id);
      standIn.requests.push(id);
      const answer = standIn.answers.get(id) ?? null;
      if (answer && "status" in answer) {
        res.writeHead(answer.status).end("stand-in failure");
        return;
      }
      const json = answer && "errors" in answer ? { errors: answer.errors.map((message) => ({ message })) } : { data: { print: answer } };
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(json));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    standIn = new StandInPrintables(server, `${base}/graphql/`, `${base}/media/`);
    return standIn;
  }

  /** Sets what asking for one Design id answers: the Design, an HTTP status, or GraphQL errors. */
  serve(id: number, answer: PrintablesAnswer): void {
    this.answers.set(String(id), answer);
  }

  async stop(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }
}

/** The 3D Benchy as Printables gave it on 2026-12-03 (two images, the cover first). */
export const BENCHY: PrintablesPrint = {
  name: "3D BENCHY",
  user: { publicUsername: "Prusa Research" },
  likesCount: 23045,
  downloadCount: 608158,
  makesCount: 9148,
  image: { filePath: "media/prints/3161/images/20206_70fde6a0/benchy.jpg" },
  images: [{ filePath: "media/prints/3161/images/20206_70fde6a0/benchy.jpg" }, { filePath: "media/prints/3161/images/20205_d6fc9f43/benchy-02.jpg" }],
};
