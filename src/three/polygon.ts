import type { Polygon } from "arborjs";
import { type Material, Mesh, ShapeUtils, Vector2, Vector3 } from "three";
import type { PolygonBrush } from "./render.ts";
import { perpendicular } from "./segments.ts";
import { flatMaterial, Surface } from "./surface.ts";

export interface FillOptions {
  readonly material?: Material;
}

/** Fills polygons, including concave ones. Leaves out those without an area. */
export function fillBrush({ material }: FillOptions = {}): PolygonBrush {
  return (polygons, palette) => {
    const surface = new Surface();
    for (const polygon of polygons) {
      const points = readPoints(polygon);
      const normal = newellNormal(points);
      if (normal.lengthSq() < 1e-24) continue;
      normal.normalize();
      const x = perpendicular(new Vector3(), normal);
      const y = new Vector3().crossVectors(normal, x);
      const outline = points.map((point) => new Vector2(point.dot(x), point.dot(y)));
      const triangles = ShapeUtils.triangulateShape(outline, []);
      const color = palette(polygon.color);
      const indexes = points.map((point) => surface.vertex(point, normal, color));
      for (const [a, b, c] of triangles as [number, number, number][]) {
        surface.triangle(indexes[a] as number, indexes[b] as number, indexes[c] as number);
      }
    }
    return new Mesh(surface.build(), flatMaterial(material));
  };
}

function readPoints({ positions }: Polygon): Vector3[] {
  return Array.from({ length: positions.length / 3 }, (_, i) =>
    new Vector3().fromArray(positions, i * 3),
  );
}

/** Twice the area, along the side where the outline runs counterclockwise. */
function newellNormal(points: readonly Vector3[]): Vector3 {
  const normal = new Vector3();
  const [origin] = points;
  if (!origin) return normal;
  const edge = new Vector3();
  const nextEdge = new Vector3();
  for (const [i, point] of points.entries()) {
    const next = points[i + 1] ?? origin;
    normal.add(edge.copy(point).sub(origin).cross(nextEdge.copy(next).sub(origin)));
  }
  return normal;
}
