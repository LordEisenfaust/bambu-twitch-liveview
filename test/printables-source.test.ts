// The Printables Design Page source on its own: which URLs it handles, the
// short URL the Scene shows on stream, and what fetching a Design gives,
// against a stand-in for the Printables API.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MessageError } from "../src/message.ts";
import { PrintablesSource } from "../src/printables.ts";
import { BENCHY, StandInPrintables } from "./support/stand-in-printables.ts";

describe("Printables Design Page source", () => {
  const source = new PrintablesSource();

  it("is named Printables", () => {
    expect(source.site).toBe("Printables");
  });

  it.each([
    ["https://www.printables.com/model/3161-3d-benchy", true],
    ["https://printables.com/model/3161", true],
    ["https://www.printables.com/model/3161-3d-benchy/files", true],
    ["https://www.printables.com/de/model/3161-3d-benchy", true],
    ["https://www.printables.com/@PrusaResearch", false],
    ["https://www.printables.com/model", false],
    ["https://www.printables.com/", false],
    ["https://example.org/model/3161", false],
    ["https://makerworld.com/en/models/1400373", false],
  ])("handles %s: %s", (url, handled) => {
    expect(source.handles(new URL(url))).toBe(handled);
  });

  it.each([
    ["https://www.printables.com/model/3161-3d-benchy", "printables.com/model/3161"],
    ["https://printables.com/model/3161/", "printables.com/model/3161"],
    ["https://www.printables.com/de/model/3161-3d-benchy?lang=de#comments", "printables.com/model/3161"],
  ])("shows %s on stream as %s", (url, short) => {
    expect(source.onAirUrl(new URL(url))).toBe(short);
  });

  describe("fetching a Design", () => {
    let printables: StandInPrintables;
    let standInSource: PrintablesSource;

    beforeEach(async () => {
      printables = await StandInPrintables.start();
      standInSource = new PrintablesSource({ apiUrl: printables.apiUrl, mediaUrl: printables.mediaUrl });
    });

    afterEach(async () => {
      await printables.stop();
    });

    it("gives its title, designer, images (cover first) and likes, downloads and makes", async () => {
      printables.serve(3161, BENCHY);

      const design = await standInSource.fetch(new URL("https://www.printables.com/model/3161-3d-benchy"));

      expect(printables.requests).toEqual(["3161"]);
      expect(design).toEqual({
        title: "3D BENCHY",
        designer: "Prusa Research",
        images: [`${printables.mediaUrl}media/prints/3161/images/20206_70fde6a0/benchy.jpg`, `${printables.mediaUrl}media/prints/3161/images/20205_d6fc9f43/benchy-02.jpg`],
        stats: [
          { kind: "likes", count: 23045 },
          { kind: "downloads", count: 608158 },
          { kind: "makes", count: 9148 },
        ],
      });
    });

    /** Why fetching the Design with this id failed, as the Control Page shows it. */
    async function failureReason(id: number): Promise<unknown> {
      const error = await standInSource.fetch(new URL(`https://www.printables.com/model/${id}`)).then(
        () => expect.unreachable("the fetch should have failed"),
        (error: unknown) => error,
      );
      expect(error).toBeInstanceOf(MessageError);
      return (error as MessageError).reason;
    }

    it("fails when Printables has no public Design with that id", async () => {
      expect(await failureReason(999999999)).toEqual({ code: "error.designPageDesignNotFound", params: { site: "Printables" } });
    });

    it("fails with the HTTP status when the API answers with an error", async () => {
      printables.serve(3161, { status: 503 });

      expect(await failureReason(3161)).toEqual({ code: "error.designPageFetchFailed", params: { detail: "HTTP 503" } });
    });

    it("fails with Printables' own reason when the API answers with GraphQL errors", async () => {
      printables.serve(3161, { errors: ["Cannot query field 'likesCount' on type 'PrintType'."] });

      expect(await failureReason(3161)).toEqual({
        code: "error.designPageFetchFailed",
        params: { detail: "Cannot query field 'likesCount' on type 'PrintType'." },
      });
    });

    it.each([
      ["isn't JSON", { body: "<html>maintenance</html>" }],
      ["has a Design without a designer", { body: JSON.stringify({ data: { print: { ...BENCHY, user: null } } }) }],
      ["has no data", { body: "{}" }],
    ])("fails, naming Printables, when the answer %s", async (_, answer) => {
      printables.serve(3161, answer);

      expect(await failureReason(3161)).toEqual({ code: "error.designPageUnreadableAnswer", params: { site: "Printables" } });
    });

    it("fails, naming Printables, when the API can't be reached", async () => {
      await printables.stop();

      expect(await failureReason(3161)).toEqual({
        code: "error.designPageSiteUnreachable",
        params: { site: "Printables", detail: expect.any(String) },
      });
    });
  });
});
