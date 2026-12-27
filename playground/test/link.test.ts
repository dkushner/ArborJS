import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { decodeLink, encodeLink, LinkError } from "../src/link.ts";
import { PRESETS } from "../src/presets.ts";

const pack = (text: string): string => `v1.${deflateRawSync(text).toString("base64url")}`;

describe("links", () => {
  it.each(PRESETS)("restores $name", async ({ project }) => {
    const link = await encodeLink(project);
    expect(link).toMatch(/^v1\.[\w-]+$/);
    expect(link.length).toBeLessThan(1500);
    expect(await decodeLink(link)).toEqual(project);
  });

  it("keeps text outside of ASCII", async () => {
    const project = { ...PRESETS[0]?.project, grammar: "// été 🌿\naxiom F" };
    expect((await decodeLink(pack(JSON.stringify(project)))).grammar).toBe(project.grammar);
  });

  it.each([
    ["nothing", ""],
    ["another format", "hello"],
    ["a cut link", pack(JSON.stringify({ grammar: "axiom F".repeat(50) })).slice(0, 12)],
    ["data that is not compressed", "v1.AAAA"],
    ["text that is not JSON", pack("nope")],
    ["no grammar", pack("{}")],
    ["invalid UTF-8", `v1.${deflateRawSync(Buffer.from([0xff, 0xfe])).toString("base64url")}`],
  ])("rejects %s", async (_, link) => {
    await expect(decodeLink(link)).rejects.toThrow("This link is broken.");
  });

  it("explains other versions and oversized links", async () => {
    await expect(decodeLink("v2.AAAA")).rejects.toThrow("different version");
    await expect(decodeLink(`v1.${"A".repeat(100_000)}`)).rejects.toThrow("too long");
  });

  it("stops unpacking a small link with huge contents", async () => {
    const link = pack(JSON.stringify({ grammar: " ".repeat(20_000_000) }));
    expect(link.length).toBeLessThan(60_000);
    const error = await decodeLink(link).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(LinkError);
    expect((error as LinkError).cause).toBeInstanceOf(RangeError);
  });
});
