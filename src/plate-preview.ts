// The plate preview: the current plate's image from the print file (.3mf, a
// zip) on the Printer, read over the Printer's local FTPS server (implicit TLS,
// user `bblp`, password = access code). Read-only, local only (ADR 0001).
import { Writable } from "node:stream";
import { inflateRawSync } from "node:zlib";
import { Client } from "basic-ftp";
import type { PrinterStatus } from "./printer-connection.ts";
import type { PrinterConfig } from "./printer-store.ts";

export interface PlatePreviewReader {
  /** The current plate's preview PNG, or null when it can't be read (no FTPS, no file, no preview). */
  read(printer: PrinterConfig, status: PrinterStatus): Promise<Buffer | null>;
  /** Abandons reads in flight. */
  close(): void;
}

export function platePreviewReader(options: { port: number; timeoutMs?: number }): PlatePreviewReader {
  const clients = new Set<Client>();
  return {
    async read(printer, status) {
      const client = new Client(options.timeoutMs ?? 10_000);
      clients.add(client);
      try {
        await client.access({
          host: printer.ip,
          port: options.port,
          user: "bblp",
          password: printer.accessCode,
          secure: "implicit",
          // The Printer uses a self-signed certificate. It also refuses a data
          // connection that doesn't resume the control connection's TLS
          // session (522), and Node only offers that session again to the
          // same host: basic-ftp opens data connections with these options,
          // so they must name the host.
          secureOptions: { host: printer.ip, rejectUnauthorized: false },
        });
        for (const path of printFilePaths(status)) {
          const file = await download(client, path);
          if (file) return extract(file, `Metadata/plate_${plateNumber(status)}.png`);
        }
        console.warn(`Plate preview of ${printer.id}: no print file found (tried ${printFilePaths(status).join(", ")}).`);
        return null;
      } catch (error) {
        console.warn(`Plate preview of ${printer.id}: ${(error as Error).message}`);
        return null;
      } finally {
        clients.delete(client);
        client.close();
      }
    },
    close() {
      for (const client of clients) client.close();
    },
  };
}

/**
 * Where the print file may be on the Printer. `gcode_file` names it when the
 * Print Job was started from a .3mf on the Printer's storage. Files sent from
 * the slicer go to /cache under the Print Job name: seen on a real X1C as
 * `/cache/<subtask_name>.gcode.3mf` while `gcode_file` was
 * `/data/Metadata/plate_1.gcode`. A Print Job sent without being stored on the
 * SD card has no print file here at all.
 */
function printFilePaths(status: PrinterStatus): string[] {
  const paths: string[] = [];
  const file = typeof status.gcode_file === "string" ? status.gcode_file : "";
  if (/\.3mf$/i.test(file)) paths.push(file.startsWith("/") ? file : `/${file}`);
  const name = typeof status.subtask_name === "string" ? status.subtask_name : "";
  if (name) {
    const base = name.replace(/(\.gcode)?\.3mf$/i, "");
    for (const dir of ["/cache", ""]) paths.push(`${dir}/${base}.gcode.3mf`, `${dir}/${base}.3mf`);
  }
  return [...new Set(paths)];
}

/** The plate being printed: from `gcode_file` such as /data/Metadata/plate_2.gcode, else plate 1. */
function plateNumber(status: PrinterStatus): number {
  const match = typeof status.gcode_file === "string" ? status.gcode_file.match(/plate_(\d+)\.gcode$/) : null;
  return match ? Number(match[1]) : 1;
}

/** Downloads a file into memory; null if the Printer has no such file. */
async function download(client: Client, path: string): Promise<Buffer | null> {
  const chunks: Buffer[] = [];
  const sink = new Writable({
    write(chunk, _encoding, done) {
      chunks.push(chunk);
      done();
    },
  });
  try {
    await client.downloadTo(sink, path);
  } catch (error) {
    if ((error as { code?: unknown }).code === 550) return null;
    throw error;
  }
  return Buffer.concat(chunks);
}

/** One entry of a zip file (stored or deflated), or null if it has none by that name. */
export function extract(zip: Buffer, name: string): Buffer | null {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < 0) return null;
  const count = zip.readUInt16LE(end + 10);
  let at = zip.readUInt32LE(end + 16);
  for (let i = 0; i < count; i++) {
    if (zip.readUInt32LE(at) !== 0x02014b50) return null;
    const method = zip.readUInt16LE(at + 10);
    const compressedSize = zip.readUInt32LE(at + 20);
    const nameLength = zip.readUInt16LE(at + 28);
    const extraLength = zip.readUInt16LE(at + 30);
    const commentLength = zip.readUInt16LE(at + 32);
    const localOffset = zip.readUInt32LE(at + 42);
    const entryName = zip.toString("utf8", at + 46, at + 46 + nameLength);
    at += 46 + nameLength + extraLength + commentLength;
    if (entryName !== name) continue;
    const dataStart = localOffset + 30 + zip.readUInt16LE(localOffset + 26) + zip.readUInt16LE(localOffset + 28);
    const data = zip.subarray(dataStart, dataStart + compressedSize);
    if (method === 0) return Buffer.from(data);
    if (method === 8) return inflateRawSync(data);
    return null;
  }
  return null;
}
