import type { Path } from "arborjs";
import { Vector3 } from "three";

export interface Segment {
  readonly start: Vector3;
  readonly end: Vector3;
  readonly length: number;
  readonly direction: Vector3;
  /** Perpendicular to the direction. */
  readonly up: Vector3;
  readonly width: number;
  readonly color: number;
}

const SMALLEST_LENGTH = 1e-9;
/** The cosine of 120 degrees, with room for rounding errors. */
const SHARPEST_BEND = -0.5 - 1e-6;

/** Leaves out segments without a length. */
export function readSegments({ positions, widths, colors, normals }: Path): Segment[] {
  const segments: Segment[] = [];
  for (const [i, width] of widths.entries()) {
    const start = new Vector3().fromArray(positions, i * 3);
    const end = new Vector3().fromArray(positions, i * 3 + 3);
    const direction = end.clone().sub(start);
    const length = direction.length();
    if (length < SMALLEST_LENGTH) continue;
    direction.divideScalar(length);
    const up = perpendicular(new Vector3().fromArray(normals, i * 3), direction);
    segments.push({ start, end, length, direction, up, width, color: colors[i] as number });
  }
  return segments;
}

export function isSharpBend(a: Segment, b: Segment): boolean {
  return a.direction.dot(b.direction) < SHARPEST_BEND;
}

/**
 * How far to stretch a joint so that it does not get thinner in a bend.
 * Short segments limit it, because their joints would overlap.
 */
export function mitre(a: Segment, b: Segment, cosineOfHalf: number): number {
  const sineOfHalf = Math.sqrt(Math.max(0, 1 - cosineOfHalf ** 2));
  const limit = Math.min(a.length, b.length) / (b.width * sineOfHalf);
  return Math.max(1, Math.min(1 / cosineOfHalf, limit));
}

/** Returns the unit vector closest to `vector` that is perpendicular to `direction`. */
export function perpendicular(vector: Vector3, direction: Vector3): Vector3 {
  const result = vector.clone().addScaledVector(direction, -vector.dot(direction));
  if (result.lengthSq() > 1e-12) return result.normalize();
  const other = Math.abs(direction.x) < 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
  return other.addScaledVector(direction, -other.dot(direction)).normalize();
}
