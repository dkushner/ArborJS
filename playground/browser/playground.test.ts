import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { PRESETS } from "../src/presets.ts";
import { expect, look, open, readGrammar, settle, test, write } from "./page.ts";

const KOCH = "axiom F--F--F\nF -> F+F--F+F";

const problems = (page: Page) => page.getByRole("list", { name: "Problems" }).getByRole("button");

for (const [i, { name }] of PRESETS.entries()) {
  test(`draws ${name}`, async ({ page }) => {
    await open(page);
    await page.getByLabel("Example").selectOption({ index: i + 1 });
    await settle(page);
    await expect(page.locator("#note")).toBeEmpty();
    await expect(problems(page)).toHaveCount(0);
    await expect(async () => {
      const { covered, left, right, top, bottom } = await look(page);
      expect(covered).toBeGreaterThan(0.01);
      expect(covered).toBeLessThan(0.7);
      expect(Math.abs((left + right) / 2 - 0.5)).toBeLessThan(0.12);
      expect(Math.abs((top + bottom) / 2 - 0.5)).toBeLessThan(0.12);
      expect(Math.min(left, top, 1 - right, 1 - bottom)).toBeGreaterThan(0);
      expect(Math.max(right - left, bottom - top)).toBeGreaterThan(0.6);
    }).toPass();
  });
}

test("redraws after an edit and leaves the camera alone", async ({ page }) => {
  await open(page);
  await write(page, KOCH);
  await page.getByRole("spinbutton", { name: "Iterations" }).fill("3");
  await page.getByRole("spinbutton", { name: "Angle" }).fill("60");
  await settle(page);
  await page.getByRole("button", { name: "Fit view" }).click();
  const before = await look(page);
  await write(page, KOCH.replace("F--F--F", "F--F--"));
  await settle(page);
  const after = await look(page);
  expect(after.hash).not.toBe(before.hash);
  expect(after.right).toBeCloseTo(before.right, 1);
  await expect(page.getByLabel("Example")).toHaveValue("-1");
});

test("shows a plant that is huge compared with its branches", async ({ page }) => {
  await open(page);
  await write(page, KOCH);
  await settle(page);
  expect((await look(page)).covered).toBeGreaterThan(0.002);
});

test("keeps the last plant while the grammar has an error", async ({ page }) => {
  await open(page);
  await write(page, `${KOCH}\nF -> [F`);
  await settle(page);
  await expect(problems(page)).toHaveCount(1);
  await expect(page.getByText("This is the last plant that worked.")).toBeVisible();
  await expect(page.locator(".cm-lintRange-error")).toBeVisible();
  expect((await look(page)).covered).toBeGreaterThan(0.01);

  await problems(page).click();
  await expect(page.getByRole("textbox", { name: "Grammar" })).toBeFocused();
  await write(page, KOCH);
  await settle(page);
  await expect(problems(page)).toHaveCount(0);
  await expect(page.locator(".is-stale")).toHaveCount(0);
});

test("stops a grammar that grows without end", async ({ page }) => {
  await open(page);
  await write(page, "axiom F\nF -> FFFF+");
  await page.getByRole("spinbutton", { name: "Iterations" }).fill("40");
  await settle(page);
  await expect(
    page.getByText(/^Stopped at iteration \d+\. The next one has more than/),
  ).toBeVisible();
});

test("stays usable during a slow job and can cancel it", async ({ page }) => {
  await open(page);
  await page.getByRole("spinbutton", { name: "Iterations" }).fill("40");
  await settle(page);
  const terms = Array(400).fill("sin(n)").join("+");
  await write(
    page,
    `axiom F(1)\nF(n) : n < 5 -> F(n+1)F(n+1)F(n+1)F(n+1)F(n+1)F(n+1)F(n+1)F(n+1)\nF(n) -> F(9+(${terms})*0)`,
  );
  const cancel = page.getByRole("button", { name: "Cancel" });
  await cancel.waitFor();
  await page.getByRole("tab", { name: "Look" }).click();
  await expect(page.getByLabel("Branches")).toBeVisible();
  await cancel.click();
  await expect(page.getByText(/^Growing was canceled\./)).toBeVisible();
  await write(page, KOCH);
  await page.getByRole("tab", { name: "Growth" }).click();
  await page.getByRole("spinbutton", { name: "Iterations" }).fill("3");
  await settle(page);
  await expect(page.locator(".is-stale")).toHaveCount(0);
});

test("restores a shared link in a new page", async ({ page, context }) => {
  await open(page);
  await write(page, `const turn = 60\n${KOCH.replaceAll("+", "+(turn)")}`);
  await page.getByRole("spinbutton", { name: "Iterations" }).fill("3");
  await page.getByRole("tab", { name: "Constants" }).click();
  await page.getByRole("spinbutton", { name: "turn" }).fill("70");
  await settle(page);
  await page.getByRole("button", { name: "Fit view" }).click();
  const picture = await look(page);
  const entries = await page.evaluate(() => history.length);
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.locator("#toast")).not.toBeEmpty();
  await expect(page).toHaveURL(/#v1\.[\w-]+$/);
  expect(await page.evaluate(() => history.length)).toBe(entries);

  const other = await context.newPage();
  await open(other, new URL(page.url()).hash);
  expect(await readGrammar(other)).toBe(await readGrammar(page));
  await expect(other.getByRole("spinbutton", { name: "Iterations" })).toHaveValue("3");
  await other.getByRole("tab", { name: "Constants" }).click();
  await expect(other.getByRole("spinbutton", { name: "turn" })).toHaveValue("70");
  expect((await look(other)).covered).toBeCloseTo(picture.covered, 2);
});

test("explains a broken link and shows the default plant", async ({ page }) => {
  await open(page, "#v1.broken");
  await expect(page.getByText("This link is broken.")).toBeVisible();
  expect((await look(page)).covered).toBeGreaterThan(0.01);
});

test("shows a grammar from a link as text", async ({ page }) => {
  await open(page);
  const grammar = 'module Leaf\naxiom <img src=x onerror="document.title=1">';
  await write(page, grammar);
  await settle(page);
  await expect(problems(page).first()).toBeVisible();
  await expect(page.locator("main img, header img")).toHaveCount(0);
  await expect(page).toHaveTitle("ArborJS playground");
});

test("saves an image at twice the size", async ({ page }) => {
  await open(page);
  const size = await page.locator("#stage canvas").boundingBox();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save image" }).click();
  const png = await readFile(await (await download).path());
  expect(png.subarray(1, 4).toString()).toBe("PNG");
  expect(png.readUInt32BE(16)).toBe(Math.floor((size?.width ?? 0) * 2));
  expect(png.readUInt32BE(20)).toBe(Math.floor((size?.height ?? 0) * 2));
});

test("saves a model that needs no glTF extensions", async ({ page }) => {
  await open(page);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save 3D model" }).click();
  const glb = await readFile(await (await download).path());
  expect(glb.subarray(0, 4).toString()).toBe("glTF");
  expect(glb.readUInt32LE(8)).toBe(glb.length);
  const model = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
  expect(model.extensionsUsed).toBeUndefined();
  expect(model.meshes).toHaveLength(3);
  for (const { primitives } of model.meshes) {
    expect(Object.keys(primitives[0].attributes).sort()).toEqual(["COLOR_0", "NORMAL", "POSITION"]);
  }
});

test("steps through the iterations", async ({ page }) => {
  await open(page);
  const scrubber = page.getByRole("slider", { name: "Shown iteration" });
  const full = await look(page);
  await scrubber.fill("2");
  await settle(page);
  await expect(page.locator("#readout")).toContainText("Iteration 2,");
  expect((await look(page)).covered).toBeLessThan(full.covered);
  await expect(page.getByLabel("Example")).toHaveValue("0");
  await scrubber.fill("5");
  await page.getByRole("button", { name: "Play" }).click();
  await expect(page.locator("#readout")).toContainText("Iteration 7,");
  await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
});

test("resets an example that was changed", async ({ page }) => {
  await open(page);
  const iterations = page.getByRole("spinbutton", { name: "Iterations" });
  await iterations.fill("3");
  await expect(page.getByLabel("Example")).toHaveValue("-1");
  await page.getByLabel("Example").selectOption("Blossom tree");
  await expect(iterations).toHaveValue("7");
});

test("turns the plant with the keyboard", async ({ page }) => {
  await open(page);
  const before = await look(page);
  await page.locator("#stage canvas").focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(async () => (await look(page)).hash).not.toBe(before.hash);
});

test("follows a value that is typed over a slider", async ({ page }) => {
  await open(page);
  await write(page, "const size = 2\naxiom F(size)");
  await settle(page);
  await page.getByRole("tab", { name: "Constants" }).click();
  const field = page.getByRole("spinbutton", { name: "size" });
  await field.fill("3");
  await settle(page);
  await write(page, "const size = 5\naxiom F(size)");
  await expect(field).toHaveValue("5");
});

test("explains a browser without WebGL", async ({ page, errors }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await open(page);
  await expect(page.getByText("The 3D view needs WebGL")).toBeVisible();
  await expect(page.locator("#readout")).toContainText("symbols");
  errors.length = 0;
});

test("fits on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const picture = await look(page);
  expect(picture.covered).toBeGreaterThan(0.01);
  expect(Math.min(picture.left, 1 - picture.right)).toBeGreaterThan(0);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBe(390);
  await page.getByRole("tab", { name: "Look" }).click();
  await page.getByLabel("Branches").selectOption("line");
  await settle(page);
  await expect.poll(async () => (await look(page)).hash).not.toBe(picture.hash);
});
