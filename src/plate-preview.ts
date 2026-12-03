// The plate preview: the current plate's image from the print file (.3mf, a
// zip) on the Printer, read over the Printer's local FTPS server (implicit TLS,
// user `bblp`, password = access code). Read-only, local only (ADR 0001).
import { Writable } from "node:stream";
import { crc32, deflateSync, inflateRawSync, inflateSync } from "node:zlib";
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
          if (!file) continue;
          const preview = extract(file, `Metadata/plate_${plateNumber(status)}.png`);
          return preview && cropToVisible(preview);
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

/**
 * The slicer renders the whole plate, transparent, with what's printed where
 * it lies on it, so most of the image is empty. Crops it to the visible pixels
 * plus a margin of 5 % of their larger side. Returns the image unchanged if it
 * isn't an 8-bit RGBA PNG without interlacing (what Bambu Studio writes) or
 * nothing in it is visible.
 */
export function cropToVisible(image: Buffer): Buffer {
  try {
    const decoded = decodeRgba(image);
    if (!decoded) return image;
    const { width, height, pixels } = decoded;
    let left = width, top = height, right = -1, bottom = -1;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (pixels[(y * width + x) * 4 + 3] === 0) continue;
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
    if (right < 0) return image;
    const margin = Math.ceil(0.05 * Math.max(right - left + 1, bottom - top + 1));
    left = Math.max(0, left - margin);
    top = Math.max(0, top - margin);
    right = Math.min(width - 1, right + margin);
    bottom = Math.min(height - 1, bottom + margin);
    if (left === 0 && top === 0 && right === width - 1 && bottom === height - 1) return image;
    return encodeRgba(right - left + 1, bottom - top + 1, (x, y) => (y + top) * width + x + left, pixels);
  } catch {
    return image;
  }
}

const PNG_SIGNATURE = Buffer.from("\x89PNG\r\n\x1a\n", "latin1");

function decodeRgba(image: Buffer): { width: number; height: number; pixels: Buffer } | null {
  if (!image.subarray(0, 8).equals(PNG_SIGNATURE)) return null;
  let width = 0, height = 0;
  const data: Buffer[] = [];
  for (let at = 8; at + 8 <= image.length; ) {
    const length = image.readUInt32BE(at);
    const type = image.toString("latin1", at + 4, at + 8);
    const body = image.subarray(at + 8, at + 8 + length);
    if (type === "IHDR") {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      // 8-bit RGBA, standard compression and filtering, no interlacing.
      if (body[8] !== 8 || body[9] !== 6 || body[10] !== 0 || body[11] !== 0 || body[12] !== 0) return null;
    } else if (type === "IDAT") data.push(body);
    else if (type === "IEND") break;
    at += 12 + length;
  }
  if (!width || !height) return null;
  const raw = inflateSync(Buffer.concat(data));
  const stride = width * 4;
  if (raw.length < height * (stride + 1)) return null;
  const pixels = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= 4 ? pixels[y * stride + i - 4] : 0;
      const b = y > 0 ? pixels[(y - 1) * stride + i] : 0;
      const c = i >= 4 && y > 0 ? pixels[(y - 1) * stride + i - 4] : 0;
      let predictor: number;
      if (filter === 0) predictor = 0;
      else if (filter === 1) predictor = a;
      else if (filter === 2) predictor = b;
      else if (filter === 3) predictor = (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        predictor = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      } else return null;
      pixels[y * stride + i] = (line[i] + predictor) & 0xff;
    }
  }
  return { width, height, pixels };
}

/** An 8-bit RGBA PNG of `width` × `height`, whose pixel (x, y) is pixel `source(x, y)` of `pixels`. */
function encodeRgba(width: number, height: number, source: (x: number, y: number) => number, pixels: Buffer): Buffer {
  const rows = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) pixels.copy(rows, y * (1 + width * 4) + 1 + x * 4, source(x, y) * 4, source(x, y) * 4 + 4);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([PNG_SIGNATURE, pngChunk("IHDR", header), pngChunk("IDAT", deflateSync(rows)), pngChunk("IEND", Buffer.alloc(0))]);
}

function pngChunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, "latin1");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])));
  return Buffer.concat([head, data, crc]);
}
