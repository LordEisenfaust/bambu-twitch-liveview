#!/usr/bin/env node
// Stand-in for the go2rtc binary in tests. Started like go2rtc
// (`-config <path>`), it records each launch and stop in `<config>.log`
// (one JSON line each, with a copy of the config it was given) and runs
// until it is told to stop. Like go2rtc, it serves the streams API on the
// config's `api.listen` address and records each change made through it:
// `PUT /api/streams?name=<name>&src=<source>` adds (or replaces) a stream,
// `DELETE /api/streams?src=<name>` removes one.
import { appendFileSync, readFileSync } from "node:fs";
import { createServer } from "node:http";

const configPath = process.argv[process.argv.indexOf("-config") + 1];
const log = (event) => appendFileSync(`${configPath}.log`, JSON.stringify({ pid: process.pid, ...event }) + "\n");

// Handle stop signals before announcing the start, so a stop that
// arrives right after launch is still recorded.
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, () => {
    log({ event: "stop", signal });
    process.exit(0);
  });
}

const configText = readFileSync(configPath, "utf8");
const config = JSON.parse(configText);
const streams = new Map(Object.entries(config.streams ?? {}));
log({ event: "start", config: configText });

const server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://x");
  if (url.pathname !== "/api/streams") return res.writeHead(404).end();
  if (req.method === "PUT") {
    const src = url.searchParams.get("src");
    const name = url.searchParams.get("name") || src;
    streams.set(name, src);
    log({ event: "put", name, src });
    return res.writeHead(200).end();
  }
  if (req.method === "DELETE") {
    const name = url.searchParams.get("src");
    streams.delete(name);
    log({ event: "delete", name });
    return res.writeHead(200).end();
  }
  if (req.method === "GET") {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify(Object.fromEntries(streams)));
  }
  res.writeHead(405).end();
});
const listen = config.api?.listen ?? "127.0.0.1:1984";
const at = listen.lastIndexOf(":");
server.listen(Number(listen.slice(at + 1)), listen.slice(0, at) || "127.0.0.1");

