import { BufferGeometry, LineBasicMaterial, LineSegments, type Material } from "three";
import type { PathBrush } from "./render.ts";
import { keep } from "./resources.ts";
import { floatTriples, moveToAttribute } from "./triples.ts";

export interface LineOptions {
  readonly material?: Material;
}

/** Draws thin lines and ignores the width. */
export function lineBrush({ material }: LineOptions = {}): PathBrush {
  return (paths, palette) => {
    const points = floatTriples();
    const colors = floatTriples();
    for (const { positions, colors: indexes } of paths) {
      for (const [i, index] of indexes.entries()) {
        const { r, g, b } = palette(index);
        for (const j of [i * 3, i * 3 + 3]) {
          points.push(
            positions[j] as number,
            positions[j + 1] as number,
            positions[j + 2] as number,
          );
          colors.push(r, g, b);
        }
      }
    }
    const geometry = new BufferGeometry()
      .setAttribute("position", moveToAttribute(points))
      .setAttribute("color", moveToAttribute(colors));
    return new LineSegments(
      geometry,
      material ? keep(material) : new LineBasicMaterial({ vertexColors: true }),
    );
  };
}
