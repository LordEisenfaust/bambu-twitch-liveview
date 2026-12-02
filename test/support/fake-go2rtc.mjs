#!/usr/bin/env node
// Stand-in for the go2rtc binary in tests. Started like go2rtc
// (`-config <path>`), it records each launch and stop in `<config>.log`
// (one JSON line each, with a copy of the config it was given) and runs
// until it is told to stop.
import { appendFileSync, readFileSync } from "node:fs";

const config = process.argv[process.argv.indexOf("-config") + 1];
const log = (event) => appendFileSync(`${config}.log`, JSON.stringify({ pid: process.pid, ...event }) + "\n");

log({ event: "start", config: readFileSync(config, "utf8") });
const keepAlive = setInterval(() => {}, 1 << 30);
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, () => {
    log({ event: "stop", signal });
    clearInterval(keepAlive);
    process.exit(0);
  });
}
