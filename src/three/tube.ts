import { type Color, type Material, Mesh, Vector3 } from "three";
import type { Palette } from "./palette.ts";
import type { PathBrush } from "./render.ts";
import { isSharpBend, mitre, perpendicular, readSegments, type Segment } from "./segments.ts";
import { Surface, solidMaterial } from "./surface.ts";

export interface TubeOptions {
  /** Defaults to 8. */
  readonly sides?: number;
  readonly material?: Material;
}

/** Bends sharper than about 40 degrees get a visible edge. */
const CREASE = 0.766;

/** Draws round branches. The width of the turtle is their diameter. */
export function tubeBrush({ sides = 8, material }: TubeOptions = {}): PathBrush {
  if (!Number.isInteger(sides) || sides < 3) {
    throw new RangeError(`sides must be a whole number from 3, but is ${sides}.`);
  }
  return (paths, palette) => {
    const tubes = new TubeBuilder(sides, palette);
    for (const path of paths) {
      for (const run of splitAtSharpBends(readSegments(path))) tubes.add(run);
    }
    return new Mesh(tubes.surface.build(), solidMaterial(material));
  };
}

function splitAtSharpBends(segments: readonly Segment[]): Segment[][] {
  const runs: Segment[][] = [];
  let previous: Segment | undefined;
  for (const segment of segments) {
    if (previous && !isSharpBend(previous, segment)) runs.at(-1)?.push(segment);
    else runs.push([segment]);
    previous = segment;
  }
  return runs;
}

/** Offsets from the center of a ring. */
type Ring = readonly Vector3[];

class TubeBuilder {
  readonly surface: Surface = new Surface();
  readonly #circle: readonly { readonly cosine: number; readonly sine: number }[];
  readonly #palette: Palette;

  constructor(sides: number, palette: Palette) {
    this.#palette = palette;
    this.#circle = Array.from({ length: sides }, (_, i) => {
      const angle = (i / sides) * 2 * Math.PI;
      return { cosine: Math.cos(angle), sine: Math.sin(angle) };
    });
  }

  add(run: readonly Segment[]): void {
    const [first] = run;
    if (!first) return;
    let side = first.up;
    let normals = this.#ring(side, first.direction);
    let from = this.#place(first.start, normals, first.width / 2, normals, this.#color(first));
    this.#cap(first, first.start, normals, false);

    for (const [i, segment] of run.entries()) {
      const next = run[i + 1];
      const color = this.#color(segment);
      if (!next) {
        const to = this.#place(segment.end, normals, segment.width / 2, normals, color);
        this.#connect(from, to);
        this.#cap(segment, segment.end, normals, true);
        return;
      }

      const middle = segment.direction.clone().add(next.direction).normalize();
      const jointSide = carry(side, segment.direction, middle);
      const round = this.#ring(jointSide, middle);
      const joint = stretch(round, segment, next, middle);
      side = carry(jointSide, middle, next.direction);
      const nextNormals = this.#ring(side, next.direction);

      const creased = segment.direction.dot(next.direction) < CREASE;
      const radius = next.width / 2;
      const to = this.#place(segment.end, joint, radius, creased ? normals : round, color);
      this.#connect(from, to);
      from =
        creased || segment.color !== next.color
          ? this.#place(
              segment.end,
              joint,
              radius,
              creased ? nextNormals : round,
              this.#color(next),
            )
          : to;
      normals = nextNormals;
    }
  }

  #color(segment: Segment): Color {
    return this.#palette(segment.color);
  }

  /** A unit circle around `direction`, counterclockwise when seen from its tip. */
  #ring(side: Vector3, direction: Vector3): Ring {
    const other = new Vector3().crossVectors(direction, side);
    return this.#circle.map(({ cosine, sine }) =>
      new Vector3().addScaledVector(side, cosine).addScaledVector(other, sine),
    );
  }

  /** Returns the index of the first vertex. */
  #place(center: Vector3, ring: Ring, radius: number, normals: Ring, color: Color): number {
    const position = new Vector3();
    const indexes = ring.map((offset, i) =>
      this.surface.vertex(
        position.copy(center).addScaledVector(offset, radius),
        normals[i] as Vector3,
        color,
      ),
    );
    return indexes[0] as number;
  }

  #connect(from: number, to: number): void {
    const sides = this.#circle.length;
    for (let i = 0; i < sides; i++) {
      const next = (i + 1) % sides;
      this.surface.triangle(from + i, from + next, to + i);
      this.surface.triangle(from + next, to + next, to + i);
    }
  }

  #cap(segment: Segment, center: Vector3, ring: Ring, atEnd: boolean): void {
    const normal = segment.direction.clone().multiplyScalar(atEnd ? 1 : -1);
    const normals = ring.map(() => normal);
    const first = this.#place(center, ring, segment.width / 2, normals, this.#color(segment));
    for (let i = 1; i < ring.length - 1; i++) {
      if (atEnd) this.surface.triangle(first, first + i, first + i + 1);
      else this.surface.triangle(first, first + i + 1, first + i);
    }
  }
}

/** Moves a perpendicular vector from one direction to another without twisting it. */
function carry(side: Vector3, from: Vector3, to: Vector3): Vector3 {
  const sum = from.clone().add(to);
  const carried = side.clone().addScaledVector(sum, -side.dot(to) / (1 + from.dot(to)));
  return perpendicular(carried, to);
}

function stretch(ring: Ring, a: Segment, b: Segment, middle: Vector3): Ring {
  const across = b.direction.clone().sub(a.direction);
  if (across.lengthSq() < 1e-12) return ring;
  across.normalize();
  const extra = mitre(a, b, middle.dot(a.direction)) - 1;
  return ring.map((offset) => offset.clone().addScaledVector(across, offset.dot(across) * extra));
}
