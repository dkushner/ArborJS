import { InstancedMesh, Matrix4, type Mesh, type Object3D, Vector3 } from "three";

const MAX_POINTS = 20_000;

/** Picks points all over the plant. */
export function samplePoints(plant: Object3D): Vector3[] {
  return plant.children.flatMap((child) => {
    const { geometry } = child as Mesh;
    if (child instanceof InstancedMesh) {
      const matrix = new Matrix4();
      const corners = boxCorners(geometry);
      return pick(child.count, MAX_POINTS / corners.length).flatMap((i) => {
        child.getMatrixAt(i, matrix);
        return corners.map((corner) => corner.clone().applyMatrix4(matrix));
      });
    }
    const positions = geometry.getAttribute("position");
    return pick(positions.count, MAX_POINTS).map((i) =>
      new Vector3().fromBufferAttribute(positions, i),
    );
  });
}

/** An odd step does not always hit the same side of a tube. */
function pick(count: number, limit: number): number[] {
  const step = Math.ceil(count / limit) | 1;
  return Array.from({ length: Math.ceil(count / step) }, (_, i) => i * step);
}

function boxCorners(geometry: Mesh["geometry"]): Vector3[] {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox as NonNullable<typeof geometry.boundingBox>;
  return [min.x, max.x].flatMap((x) =>
    [min.y, max.y].flatMap((y) => [min.z, max.z].map((z) => new Vector3(x, y, z))),
  );
}

export interface Lens {
  /** Unit vectors. */
  readonly right: Vector3;
  readonly up: Vector3;
  readonly toCamera: Vector3;
  /** Half of the width and height of the picture at a distance of 1. */
  readonly halfWidth: number;
  readonly halfHeight: number;
}

/** Finds the closest view that shows all points, with equal space on opposite sides. */
export function fitPoints(
  points: readonly Vector3[],
  { right, up, toCamera, halfWidth, halfHeight }: Lens,
): { target: Vector3; distance: number } {
  const [origin = new Vector3()] = points;
  const reach = { right: 0, left: 0, top: 0, bottom: 0, front: 0, back: 0 };
  const point = new Vector3();
  for (const original of points) {
    point.copy(original).sub(origin);
    const x = point.dot(right);
    const y = point.dot(up);
    const depth = point.dot(toCamera);
    reach.right = Math.max(reach.right, x + depth * halfWidth);
    reach.left = Math.max(reach.left, -x + depth * halfWidth);
    reach.top = Math.max(reach.top, y + depth * halfHeight);
    reach.bottom = Math.max(reach.bottom, -y + depth * halfHeight);
    reach.front = Math.max(reach.front, depth);
    reach.back = Math.max(reach.back, -depth);
  }
  const middle = (reach.front - reach.back) / 2;
  const distance = Math.max(
    (reach.right + reach.left) / (2 * halfWidth),
    (reach.top + reach.bottom) / (2 * halfHeight),
  );
  const target = origin
    .clone()
    .addScaledVector(right, (reach.right - reach.left) / 2)
    .addScaledVector(up, (reach.top - reach.bottom) / 2)
    .addScaledVector(toCamera, middle);
  return { target, distance: distance - middle };
}
