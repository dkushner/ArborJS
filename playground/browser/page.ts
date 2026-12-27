import { test as base, expect, type Page } from "@playwright/test";

export interface Picture {
  /** The part of the picture that the plant covers, from 0 to 1. */
  readonly covered: number;
  /** The edges of the plant, from 0 to 1. */
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  /** Changes with the picture. */
  readonly hash: number;
}

/** Fails a test when the page logs an error. */
export const test = base.extend<{ errors: string[] }>({
  errors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text());
      });
      await use(errors);
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

export async function settle(page: Page): Promise<void> {
  await expect(page.locator("#view")).toHaveAttribute("aria-busy", "false", { timeout: 15_000 });
}

export async function open(page: Page, hash = ""): Promise<void> {
  await page.goto(`./${hash}`);
  await settle(page);
}

export async function write(page: Page, grammar: string): Promise<void> {
  await page.getByRole("textbox", { name: "Grammar" }).click();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.insertText(grammar);
}

export const readGrammar = (page: Page): Promise<string> =>
  page.locator(".cm-line").evaluateAll((lines) => lines.map((line) => line.textContent).join("\n"));

/** Measures the canvas on the screen, with the lower left corner as the background. */
export async function look(page: Page): Promise<Picture> {
  const image = await page.locator("#stage canvas").screenshot();
  return page.evaluate(async (data) => {
    // The border of the header can blend into the outermost pixels.
    const EDGE = 2;
    const bytes = Uint8Array.from(atob(data), (character) => character.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const { width, height } = bitmap;
    const context = new OffscreenCanvas(width, height).getContext("2d");
    if (!context) throw new Error("No 2D canvas.");
    context.drawImage(bitmap, 0, 0);
    const pixels = context.getImageData(0, 0, width, height).data;
    const corner = ((height - 1 - EDGE) * width + EDGE) * 4;
    const picture = { covered: 0, left: 1, right: 0, top: 1, bottom: 0, hash: 0 };
    for (let i = 0; i < pixels.length; i += 4) {
      let difference = 0;
      for (let j = 0; j < 3; j++) {
        const value = pixels[i + j] ?? 0;
        difference += Math.abs(value - (pixels[corner + j] ?? 0));
        picture.hash = (Math.imul(picture.hash, 31) + value) | 0;
      }
      if (difference < 24) continue;
      const column = (i / 4) % width;
      const row = Math.floor(i / 4 / width);
      if (Math.min(column, row, width - 1 - column, height - 1 - row) < EDGE) continue;
      const x = column / width;
      const y = row / height;
      picture.covered += 4 / pixels.length;
      picture.left = Math.min(picture.left, x);
      picture.right = Math.max(picture.right, x);
      picture.top = Math.min(picture.top, y);
      picture.bottom = Math.max(picture.bottom, y);
    }
    return picture;
  }, image.toString("base64"));
}

export { expect };
