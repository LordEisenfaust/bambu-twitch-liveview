// The server-sent event streams the pages listen on: one per open Scene page
// (per Printer) and one per open Control Page. Each carries the full state on
// connect and on every change.
import type { ServerResponse } from "node:http";

export class LiveStreams {
  private readonly scenes = new Map<string, Set<ServerResponse>>();
  private readonly controlPages = new Set<ServerResponse>();

  /** Opens a Scene page's stream for a Printer and sends it the current Scene state. */
  openScene(res: ServerResponse, printerId: string, state: unknown): void {
    let streams = this.scenes.get(printerId);
    if (!streams) this.scenes.set(printerId, (streams = new Set()));
    open(res, streams);
    send(res, state);
  }

  /** Opens a Control Page's stream and sends it the current Control state. */
  openControl(res: ServerResponse, state: unknown): void {
    open(res, this.controlPages);
    send(res, state);
  }

  /** Sends a Printer's Scene state to its open Scene pages; computed only if one is open. */
  sendScene(printerId: string, state: () => unknown): void {
    const streams = this.scenes.get(printerId);
    if (!streams?.size) return;
    const data = state();
    for (const res of streams) send(res, data);
  }

  /** Sends the Control state to every open Control Page; computed only if one is open. */
  sendControl(state: () => unknown): void {
    if (!this.controlPages.size) return;
    const data = state();
    for (const res of this.controlPages) send(res, data);
  }

  /** Sends a Printer's Scene pages a last message and closes their streams. */
  endScenes(printerId: string, last: unknown): void {
    for (const res of this.scenes.get(printerId) ?? []) {
      send(res, last);
      res.end();
    }
    this.scenes.delete(printerId);
  }

  close(): void {
    for (const res of [...this.controlPages, ...[...this.scenes.values()].flatMap((s) => [...s])]) res.end();
  }
}

function open(res: ServerResponse, streams: Set<ServerResponse>): void {
  res.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache",
    connection: "keep-alive",
  });
  // Browsers' EventSource reconnects by itself; ask it to retry quickly.
  res.write("retry: 1000\n\n");
  streams.add(res);
  res.on("close", () => streams.delete(res));
}

function send(res: ServerResponse, data: unknown): void {
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}
