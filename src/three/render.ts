import type { Path, Polygon, Shape, TurtleResult } from "arborjs";
import { type ColorRepresentation, Group, InstancedMesh, type Mesh, type Object3D } from "three";
import { createPalette, type Palette } from "./palette.ts";
import { fillBrush } from "./polygon.ts";
import { isKept } from "./resources.ts";
import { tubeBrush } from "./tube.ts";

export type PathBrush = (paths: readonly Path[], palette: Palette) => Object3D;
export type PolygonBrush = (polygons: readonly Polygon[], palette: Palette) => Object3D;
export type ShapeBrush = (shapes: readonly Shape[], palette: Palette) => Object3D;

export interface RenderOptions {
  /** Defaults to `tubeBrush()`. */
  readonly brush?: PathBrush;
  /** Defaults to `fillBrush()`. */
  readonly polygons?: PolygonBrush;
  /** Brushes by symbol. Shapes without a brush are not drawn. */
  readonly shapes?: Readonly<Record<string, ShapeBrush>>;
  readonly palette?: readonly ColorRepresentation[];
}

const DEFAULT_PALETTE = ["#7a5230", "#4f8a3a", "#8fbf4d", "#d9a441", "#c8553d", "#6b8fb5"];

/** Free the result with `dispose` when it is no longer needed. */
export function render(result: TurtleResult, options: RenderOptions = {}): Group {
  const { brush = tubeBrush(), polygons = fillBrush(), shapes = {} } = options;
  const palette = createPalette(options.palette ?? DEFAULT_PALETTE);
  const group = new Group();
  if (result.paths.length > 0) group.add(brush(result.paths, palette));
  if (result.polygons.length > 0) group.add(polygons(result.polygons, palette));
  for (const [symbol, shapeBrush] of Object.entries(shapes)) {
    const matching = result.shapes.filter((shape) => shape.symbol === symbol);
    if (matching.length > 0) group.add(shapeBrush(matching, palette));
  }
  return group;
}

/** Frees the geometries and materials of a rendered object, except those passed to a brush. */
export function dispose(object: Object3D): void {
  object.traverse((child) => {
    if (child instanceof InstancedMesh) child.dispose();
    const { geometry, material } = child as Partial<Mesh>;
    for (const resource of [geometry, material].flat()) {
      if (resource && !isKept(resource)) resource.dispose();
    }
  });
}
