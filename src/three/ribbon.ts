import { type Material, Mesh, Vector3 } from "three";
import type { PathBrush } from "./render.ts";
import { isSharpBend, mitre, readSegments, type Segment } from "./segments.ts";
import { flatMaterial, Surface } from "./surface.ts";

export interface RibbonOptions {
  readonly material?: Material;
}

/** The sine of the steepest twist that two joined strips can have. */
const MOST_TWIST = 0.25;

/** Draws flat strips that face along the up vector. */
export function ribbonBrush({ material }: RibbonOptions = {}): PathBrush {
  return (paths, palette) => {
    const surface = new Surface();
    for (const path of paths) {
      const segments = readSegments(path);
      const joints = segments.map((segment, i) => joinStrips(segment, segments[i + 1]));
      for (const [i, segment] of segments.entries()) {
        const { start, end, up } = segment;
        const color = palette(segment.color);
        const own = leftOf(segment).multiplyScalar(segment.width / 2);
        const startEdge = joints[i - 1] ?? own;
        const endEdge = joints[i] ?? own;
        const startRight = surface.vertex(start.clone().sub(startEdge), up, color);
        const startLeft = surface.vertex(start.clone().add(startEdge), up, color);
        const endRight = surface.vertex(end.clone().sub(endEdge), up, color);
        const endLeft = surface.vertex(end.clone().add(endEdge), up, color);
        surface.triangle(startRight, endRight, startLeft);
        surface.triangle(endRight, endLeft, startLeft);
      }
    }
    return new Mesh(surface.build(), flatMaterial(material));
  };
}

const leftOf = ({ up, direction }: Segment): Vector3 => new Vector3().crossVectors(up, direction);

/** Returns the shared left edge, or nothing if the strips are too far apart to join. */
function joinStrips(a: Segment, b: Segment | undefined): Vector3 | undefined {
  if (!b || isSharpBend(a, b)) return undefined;
  const left = leftOf(a);
  const shared = left.clone().add(leftOf(b)).normalize();
  const twist = Math.max(Math.abs(shared.dot(a.up)), Math.abs(shared.dot(b.up)));
  const cosineOfHalf = shared.dot(left);
  if (twist > MOST_TWIST || cosineOfHalf <= 0) return undefined;
  return shared.multiplyScalar((b.width / 2) * mitre(a, b, cosineOfHalf));
}
