import type { Shape } from "arborjs";
import {
  BoxGeometry,
  type BufferGeometry,
  DoubleSide,
  InstancedMesh,
  type Material,
  Matrix4,
  MeshStandardMaterial,
  ShapeGeometry,
  SphereGeometry,
  Shape as ThreeShape,
  Vector3,
} from "three";
import type { ShapeBrush } from "./render.ts";
import { keep } from "./resources.ts";

export interface ShapeOptions {
  /** One factor, or one each for x, y and z. Defaults to the first parameter, or 1. */
  readonly scale?: (shape: Shape) => number | readonly [x: number, y: number, z: number];
  readonly material?: Material;
}

export interface InstanceOptions extends ShapeOptions {
  /** Its +Y goes along the heading and its +Z along the up vector. */
  readonly geometry: BufferGeometry;
}

/** Draws a copy of a geometry for each shape. */
export function instanceBrush({ geometry, ...options }: InstanceOptions): ShapeBrush {
  keep(geometry);
  return copies(() => geometry, options);
}

/** Draws spheres with a diameter of 1 before scaling. */
export function sphereBrush(options: ShapeOptions = {}): ShapeBrush {
  return copies(() => new SphereGeometry(0.5, 16, 12), options);
}

/** Draws cubes with a side of 1 before scaling. */
export function boxBrush(options: ShapeOptions = {}): ShapeBrush {
  return copies(() => new BoxGeometry(), options);
}

/** Draws leaves with a length of 1 before scaling. They grow from the turtle. */
export function leafBrush(options: ShapeOptions = {}): ShapeBrush {
  const outline = new ThreeShape()
    .quadraticCurveTo(0.4, 0.4, 0, 1)
    .quadraticCurveTo(-0.4, 0.4, 0, 0);
  return copies(() => new ShapeGeometry(outline, 6), options);
}

function copies(
  createGeometry: () => BufferGeometry,
  { scale = ({ params }) => params[0] ?? 1, material }: ShapeOptions,
): ShapeBrush {
  return (shapes, palette) => {
    const mesh = new InstancedMesh(
      createGeometry(),
      material ? keep(material) : new MeshStandardMaterial({ side: DoubleSide }),
      shapes.length,
    );
    const matrix = new Matrix4();
    for (const [i, shape] of shapes.entries()) {
      const heading = new Vector3(...shape.heading);
      const up = new Vector3(...shape.up);
      const size = scale(shape);
      matrix
        .makeBasis(new Vector3().crossVectors(heading, up), heading, up)
        .scale(typeof size === "number" ? new Vector3(size, size, size) : new Vector3(...size))
        .setPosition(...shape.position);
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, palette(shape.color));
    }
    return mesh;
  };
}
