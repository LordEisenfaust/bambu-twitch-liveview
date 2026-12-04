// Starts the app: `npm start`. Settings come from environment variables.
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { startApp } from "./app.ts";
import { systemClock } from "./clock.ts";
import { MakerWorldSource } from "./makerworld.ts";
import { PrintablesSource } from "./printables.ts";
import { ThingiverseSource } from "./thingiverse.ts";

const configPath = process.env.CONFIG ?? fileURLToPath(new URL("../data/config.json", import.meta.url));

/** go2rtc from GO2RTC, else `bin/go2rtc` in the app folder, else `go2rtc` on the PATH. */
function go2rtcBinary(): string {
  if (process.env.GO2RTC) return process.env.GO2RTC;
  const bundled = fileURLToPath(new URL(`../bin/go2rtc${process.platform === "win32" ? ".exe" : ""}`, import.meta.url));
  return existsSync(bundled) ? bundled : "go2rtc";
}

const app = await startApp({
  port: Number(process.env.PORT ?? 4242),
  host: process.env.HOST ?? "127.0.0.1",
  configPath,
  clock: systemClock,
  printerMqttPort: 8883,
  printerFtpsPort: 990,
  printerReconnectMs: 1000,
  // One source per Design Page site the app knows.
  designPageSources: [new MakerWorldSource(), new PrintablesSource(), new ThingiverseSource()],
  cameraRelay: {
    binary: go2rtcBinary(),
    configPath: join(dirname(configPath), "go2rtc.yaml"),
    apiPort: Number(process.env.GO2RTC_PORT ?? 1984),
    webrtcPort: Number(process.env.GO2RTC_WEBRTC_PORT ?? 8555),
    restartMs: 5000,
  },
});

console.log(`Control Page: ${app.url}/`);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => void app.close().then(() => process.exit(0)));
}
