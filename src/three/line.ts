import {
  BufferGeometry,
  Float32BufferAttribute,
  LineBasicMaterial,
  LineSegments,
  type Material,
} from "three";
import type { PathBrush } from "./render.ts";
import { keep } from "./resources.ts";

export interface LineOptions {
  readonly material?: Material;
}

/** Draws thin lines and ignores the width. */
export function lineBrush({ material }: LineOptions = {}): PathBrush {
  return (paths, palette) => {
    const points: number[] = [];
    const colors: number[] = [];
    for (const path of paths) {
      for (const [i, index] of path.colors.entries()) {
        const { r, g, b } = palette(index);
        for (let j = i * 3; j < i * 3 + 6; j++) points.push(path.positions[j] as number);
        colors.push(r, g, b, r, g, b);
      }
    }
    const geometry = new BufferGeometry()
      .setAttribute("position", new Float32BufferAttribute(points, 3))
      .setAttribute("color", new Float32BufferAttribute(colors, 3));
    return new LineSegments(
      geometry,
      material ? keep(material) : new LineBasicMaterial({ vertexColors: true }),
    );
  };
}
