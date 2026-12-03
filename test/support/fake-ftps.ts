// The fake Printer's FTPS server: implicit TLS on the control connection (port
// 990 on a real Printer), user `bblp` with the access code, passive-mode
// downloads over TLS data connections. Just enough FTP for downloading a file.
// Like the real Printer it speaks TLS 1.2 and refuses a data connection that
// doesn't resume the control connection's TLS session (522).
import { randomBytes } from "node:crypto";
import { createServer, type Server, type TLSSocket } from "node:tls";
import type { AddressInfo } from "node:net";
import { deflateRawSync, deflateSync } from "node:zlib";

export interface FakeFtpsOptions {
  key: string;
  cert: string;
  host: string;
  /** Listen on this port, e.g. to share one with another fake Printer on another loopback address; random by default. */
  port?: number;
  accessCode: () => string;
  /** The Printer's files by absolute path. */
  files: Map<string, Buffer>;
  /** Every path a client asked to download. */
  downloads: string[];
  /** Each download waits for this before its file is sent. */
  gate?: () => Promise<void>;
}

export class FakeFtps {
  private readonly options: FakeFtpsOptions;
  private server!: Server;
  private readonly sockets = new Set<TLSSocket>();
  private readonly dataServers = new Set<Server>();
  /** Shared by the control and data listeners, so a data connection can resume the control connection's session. */
  private readonly ticketKeys = randomBytes(48);

  constructor(options: FakeFtpsOptions) {
    this.options = options;
  }

  get port(): number {
    return (this.server.address() as AddressInfo).port;
  }

  async listen(): Promise<void> {
    const { key, cert } = this.options;
    this.server = createServer(this.tlsOptions(key, cert), (socket) => this.session(socket));
    await new Promise<void>((resolve) => this.server.listen(this.options.port ?? 0, this.options.host, resolve));
  }

  async stop(): Promise<void> {
    for (const socket of this.sockets) socket.destroy();
    for (const data of this.dataServers) data.close();
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }

  private session(socket: TLSSocket): void {
    this.sockets.add(socket);
    socket.on("close", () => this.sockets.delete(socket));
    socket.on("error", () => {});
    const reply = (line: string) => socket.write(`${line}\r\n`);
    let user = "";
    let loggedIn = false;
    let data: Promise<TLSSocket> | undefined;
    let buffer = "";
    reply("220 fake Printer FTPS");
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      let end: number;
      while ((end = buffer.indexOf("\r\n")) !== -1) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        const [command = "", ...rest] = line.split(" ");
        const arg = rest.join(" ");
        switch (command.toUpperCase()) {
          case "USER":
            user = arg;
            reply("331 Password required");
            break;
          case "PASS":
            loggedIn = user === "bblp" && arg === this.options.accessCode();
            reply(loggedIn ? "230 Logged in" : "530 Login incorrect");
            break;
          case "TYPE":
          case "STRU":
          case "PBSZ":
          case "PROT":
          case "OPTS":
            reply("200 OK");
            break;
          case "EPSV":
            if (!loggedIn) return void reply("530 Not logged in");
            data = this.passive((port) => reply(`229 Entering Extended Passive Mode (|||${port}|)`));
            break;
          case "RETR": {
            if (!loggedIn) return void reply("530 Not logged in");
            const path = arg.startsWith("/") ? arg : `/${arg}`;
            this.options.downloads.push(path);
            const file = this.options.files.get(path);
            const pending = data;
            data = undefined;
            if (!file || !pending) {
              void pending?.then((s) => s.destroy());
              reply("550 No such file");
              break;
            }
            void pending.then(async (s) => {
              await this.options.gate?.();
              if (!s.isSessionReused()) {
                s.destroy();
                return void reply("522 SSL connection failed: session reuse required");
              }
              reply("150 Opening data connection");
              s.end(file, () => reply("226 Transfer complete"));
            });
            break;
          }
          case "QUIT":
            reply("221 Bye");
            socket.end();
            break;
          default:
            reply("502 Not implemented");
        }
      }
    });
  }

  private tlsOptions(key: string, cert: string) {
    return { key, cert, maxVersion: "TLSv1.2" as const, ticketKeys: this.ticketKeys };
  }

  /** Opens a one-shot TLS data listener; resolves with the client's data connection. */
  private passive(announce: (port: number) => void): Promise<TLSSocket> {
    const { key, cert } = this.options;
    return new Promise((resolve) => {
      const server = createServer(this.tlsOptions(key, cert), (socket) => {
        socket.on("error", () => {});
        server.close();
        this.dataServers.delete(server);
        resolve(socket);
      });
      this.dataServers.add(server);
      server.listen(0, this.options.host, () => announce((server.address() as AddressInfo).port));
    });
  }
}

/** A minimal zip (deflated entries), like a .3mf print file. */
export function zip(entries: Record<string, Buffer | string>): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(entries)) {
    const raw = Buffer.from(content);
    const data = deflateRawSync(raw);
    const nameBytes = Buffer.from(name, "utf8");
    const crc = crc32(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    locals.push(local, nameBytes, data);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(entries).length, 8);
  end.writeUInt16LE(Object.keys(entries).length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

function crc32(data: Buffer): number {
  let crc = ~0;
  for (const byte of data) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}

/** An RGBA PNG whose pixel at (x, y) is `paint(x, y)` as [r, g, b, a], like a slicer's plate preview. */
export function png(width: number, height: number, paint: (x: number, y: number) => [number, number, number, number]): Buffer {
  const rows = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const row = y * (1 + width * 4);
    for (let x = 0; x < width; x++) Buffer.from(paint(x, y)).copy(rows, row + 1 + x * 4);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), chunk("IHDR", header), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}

/** A PNG's width and height, from its header. */
export function pngSize(image: Buffer): { width: number; height: number } {
  return { width: image.readUInt32BE(16), height: image.readUInt32BE(20) };
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "latin1"), data])));
  return Buffer.concat([length, Buffer.from(type, "latin1"), data, crc]);
}
