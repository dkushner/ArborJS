import { Color, type ColorRepresentation } from "three";

/** Gives the color for an index of the turtle. */
export type Palette = (index: number) => Color;

/** Starts again from the first color after the last. */
export function createPalette(values: readonly ColorRepresentation[]): Palette {
  if (values.length === 0) throw new RangeError("The palette needs at least one color.");
  const colors = values.map((value) => new Color(value));
  return (index) => colors[index % colors.length] as Color;
}
