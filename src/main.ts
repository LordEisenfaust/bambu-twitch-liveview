// Starts the app: `npm start`. Settings come from environment variables.
import { fileURLToPath } from "node:url";
import { startApp } from "./app.ts";
import { systemClock } from "./clock.ts";

const app = await startApp({
  port: Number(process.env.PORT ?? 4242),
  host: process.env.HOST ?? "127.0.0.1",
  configPath: process.env.CONFIG ?? fileURLToPath(new URL("../data/config.json", import.meta.url)),
  clock: systemClock,
  printerMqttPort: 8883,
  printerReconnectMs: 5000,
});

console.log(`Control Page: ${app.url}/`);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => void app.close().then(() => process.exit(0)));
}
