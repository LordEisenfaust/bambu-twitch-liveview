// Small HTTP helpers for the app's server: JSON in and out, the HTML pages,
// and the requests refused with a 400.
import { readFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Message } from "./message.ts";
import type { NewPrinter } from "./printer-store.ts";

/** A request the app refuses with a 400, and the message the Control Page shows for it. */
export class BadRequest extends Error {
  readonly reason: Message;
  constructor(reason: Message) {
    super(reason.code);
    this.reason = reason;
  }
}

export async function page(res: ServerResponse, file: string): Promise<void> {
  const html = await readFile(new URL(`./pages/${file}`, import.meta.url), "utf8");
  res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" });
  res.end(html);
}

const FONT_FILE = /^[a-z0-9-]+\.woff2$/;

/** A font file the pages use, from `pages/fonts/`; false when there is no such font. */
export async function font(res: ServerResponse, file: string): Promise<boolean> {
  if (!FONT_FILE.test(file)) return false;
  const data = await readFile(new URL(`./pages/fonts/${file}`, import.meta.url)).catch(() => null);
  if (!data) return false;
  res.writeHead(200, { "content-type": "font/woff2", "cache-control": "max-age=86400" });
  res.end(data);
  return true;
}

export function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

export async function readJson(req: IncomingMessage): Promise<unknown> {
  let body = "";
  for await (const chunk of req) body += chunk;
  return JSON.parse(body || "{}");
}

/** The message for each missing Printer setting. */
const MISSING_FIELD: Record<keyof NewPrinter, string> = {
  name: "error.missingField.name",
  ip: "error.missingField.ip",
  serial: "error.missingField.serial",
  accessCode: "error.missingField.accessCode",
};

/** The Printer settings in a Control Page form; throws BadRequest for a missing field. */
export function parseNewPrinter(body: unknown): NewPrinter {
  const b = body as Record<string, unknown>;
  const field = (key: keyof NewPrinter) => {
    const value = typeof b?.[key] === "string" ? (b[key] as string).trim() : "";
    if (!value) throw new BadRequest({ code: MISSING_FIELD[key] });
    return value;
  };
  return { name: field("name"), ip: field("ip"), serial: field("serial"), accessCode: field("accessCode") };
}
