// Small HTTP helpers for the app's server: JSON in and out, the HTML pages,
// and the errors that turn into a 400.
import { readFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { NewPrinter } from "./printer-store.ts";

export class BadRequest extends Error {}

export async function page(res: ServerResponse, file: string): Promise<void> {
  const html = await readFile(new URL(`./pages/${file}`, import.meta.url), "utf8");
  res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" });
  res.end(html);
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

/** The Printer settings in a Control Page form; throws BadRequest for a missing field. */
export function parseNewPrinter(body: unknown): NewPrinter {
  const b = body as Record<string, unknown>;
  const field = (key: string) => {
    const value = typeof b?.[key] === "string" ? (b[key] as string).trim() : "";
    if (!value) throw new BadRequest(`Missing ${key}`);
    return value;
  };
  return { name: field("name"), ip: field("ip"), serial: field("serial"), accessCode: field("accessCode") };
}
