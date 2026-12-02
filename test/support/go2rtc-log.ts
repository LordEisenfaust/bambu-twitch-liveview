// Reads what the stand-in go2rtc (fake-go2rtc.mjs) recorded: each launch with
// the config it was started with, and each stop.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

export const FAKE_GO2RTC = fileURLToPath(new URL("./fake-go2rtc.mjs", import.meta.url));

export interface Go2rtcEvent {
  pid: number;
  /** Launched, stopped, or a stream added / removed through its streams API. */
  event: "start" | "stop" | "put" | "delete";
  config?: string;
  signal?: string;
  /** The stream a `put` or `delete` changed. */
  name?: string;
  /** The source a `put` gave the stream. */
  src?: string;
}

export class Go2rtcLog {
  private readonly configPath: string;

  constructor(configPath: string) {
    this.configPath = configPath;
  }

  async events(): Promise<Go2rtcEvent[]> {
    try {
      const text = await readFile(`${this.configPath}.log`, "utf8");
      return text.trim().split("\n").filter(Boolean).map((line) => JSON.parse(line));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
  }

  /** The parsed config of the latest launch. */
  async latestConfig(): Promise<any> {
    const start = (await this.events()).findLast((e) => e.event === "start");
    return start ? JSON.parse(start.config!) : undefined;
  }

  /** The config file as it is now, which go2rtc would read on its next launch. */
  async configFile(): Promise<any> {
    return JSON.parse(await readFile(this.configPath, "utf8"));
  }

  /** Polls until the recorded events match. */
  async waitFor(predicate: (events: Go2rtcEvent[]) => boolean, timeoutMs = 5000): Promise<Go2rtcEvent[]> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const events = await this.events();
      if (predicate(events)) return events;
      if (Date.now() > deadline) {
        throw new Error(`go2rtc log did not match within ${timeoutMs} ms: ${JSON.stringify(events)}`);
      }
      await new Promise((r) => setTimeout(r, 25));
    }
  }
}
