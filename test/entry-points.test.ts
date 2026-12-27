import { describe, expect, it } from "vitest";

describe("entry points", () => {
  it("loads the core", async () => {
    await expect(import("arborjs")).resolves.toBeDefined();
  });

  it("loads the three.js brushes", async () => {
    await expect(import("arborjs/three")).resolves.toBeDefined();
  });
});
