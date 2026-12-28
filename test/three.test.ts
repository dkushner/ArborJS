import { parse, runTurtle, type TurtleOptions, type TurtleResult } from "arborjs";
import {
  boxBrush,
  createPalette,
  dispose,
  fillBrush,
  instanceBrush,
  leafBrush,
  lineBrush,
  type PathBrush,
  type PolygonBrush,
  render,
  ribbonBrush,
  type ShapeBrush,
  sphereBrush,
  tubeBrush,
} from "arborjs/three";
import {
  Box3,
  BoxGeometry,
  type BufferGeometry,
  Group,
  type InstancedMesh,
  LineBasicMaterial,
  type LineSegments,
  Matrix4,
  type Mesh,
  MeshBasicMaterial,
  Object3D,
  Points,
  Vector3,
} from "three";
import { describe, expect, it, vi } from "vitest";

const palette = createPalette(["#ff0000", "#808080"]);

function trace(word: string, options: TurtleOptions = {}): TurtleResult {
  const { system } = parse(`axiom ${word}`);
  if (!system) throw new Error(`Cannot parse ${word}`);
  return runTurtle(system.derive({ iterations: 0 }), { width: 1, ...options });
}

function drawPaths(brush: PathBrush, word: string, options?: TurtleOptions): BufferGeometry {
  return (brush(trace(word, options).paths, palette) as Mesh).geometry;
}

const tube = (word: string, options?: TurtleOptions): BufferGeometry =>
  drawPaths(tubeBrush(), word, options);

function vectors(geometry: BufferGeometry, name: string): Vector3[] {
  const attribute = geometry.getAttribute(name);
  return Array.from({ length: attribute.count }, (_, i) =>
    new Vector3().fromBufferAttribute(attribute, i),
  );
}

function triangles(geometry: BufferGeometry): [a: Vector3, b: Vector3, c: Vector3][] {
  const points = vectors(geometry, "position");
  const index = Array.from(geometry.getIndex()?.array ?? []);
  return Array.from({ length: index.length / 3 }, (_, i) => [
    points[index[i * 3] as number] as Vector3,
    points[index[i * 3 + 1] as number] as Vector3,
    points[index[i * 3 + 2] as number] as Vector3,
  ]);
}

/** Positive if the triangles of a closed surface face outwards. */
function volume(geometry: BufferGeometry): number {
  return triangles(geometry).reduce((sum, [a, b, c]) => sum + a.dot(b.clone().cross(c)) / 6, 0);
}

function faceVector([a, b, c]: [Vector3, Vector3, Vector3]): Vector3 {
  return b.clone().sub(a).cross(c.clone().sub(a)).multiplyScalar(0.5);
}

const area = (geometry: BufferGeometry): number =>
  triangles(geometry).reduce((sum, triangle) => sum + faceVector(triangle).length(), 0);

function expectFinite(geometry: BufferGeometry): void {
  for (const name of ["position", "normal", "color"]) {
    expect(Array.from(geometry.getAttribute(name).array).every(Number.isFinite)).toBe(true);
  }
}

function expectVector(actual: Vector3 | undefined, [x, y, z]: [number, number, number]): void {
  expect(actual?.x).toBeCloseTo(x, 5);
  expect(actual?.y).toBeCloseTo(y, 5);
  expect(actual?.z).toBeCloseTo(z, 5);
}

/** The area of a regular octagon with a radius of 0.5. */
const OCTAGON = Math.SQRT1_2;

describe("tubeBrush", () => {
  it("draws a closed prism", () => {
    const geometry = tube("F(2)");
    const points = vectors(geometry, "position");
    expect(points).toHaveLength(2 * 8 + 2 * 8);
    expect(triangles(geometry)).toHaveLength(8 * 2 + 2 * 6);
    for (const { x, z } of points) expect(Math.hypot(x, z)).toBeCloseTo(0.5, 6);
    expect(Math.min(...points.map(({ y }) => y))).toBe(0);
    expect(Math.max(...points.map(({ y }) => y))).toBe(2);
    expect(volume(geometry)).toBeCloseTo(OCTAGON * 2, 6);
  });

  it("faces its normals the same way as its triangles", () => {
    const geometry = tube("F+(20)F&(70)F");
    const normals = vectors(geometry, "normal");
    const index = Array.from(geometry.getIndex()?.array ?? []);
    for (const [i, triangle] of triangles(geometry).entries()) {
      for (const corner of index.slice(i * 3, i * 3 + 3)) {
        expect(normals[corner]?.dot(faceVector(triangle))).toBeGreaterThan(0);
        expect(normals[corner]?.length()).toBeCloseTo(1, 6);
      }
    }
  });

  it("tapers to the width of the next segment and keeps the last width", () => {
    const radii = new Map(
      vectors(tube("F!F", { widthScale: 0.5 }), "position").map(({ x, y, z }) => [
        y,
        Math.hypot(x, z),
      ]),
    );
    expect(radii.get(0)).toBeCloseTo(0.5, 6);
    expect(radii.get(1)).toBeCloseTo(0.25, 6);
    expect(radii.get(2)).toBeCloseTo(0.25, 6);
  });

  it("keeps its thickness in a bend", () => {
    const geometry = tube("F(3)+F(3)");
    const joint = vectors(geometry, "position").filter(
      ({ x, y, z }) => Math.hypot(x, y - 3, z) < 1,
    );
    expect(joint).toHaveLength(16);
    for (const { x, y, z } of joint) {
      expect(Math.hypot(x, z)).toBeCloseTo(0.5, 6);
      expect(Math.hypot(y - 3, z)).toBeCloseTo(0.5, 6);
    }
    expect(volume(geometry)).toBeCloseTo(OCTAGON * 6, 5);
  });

  it("does not twist", () => {
    const geometry = tube("F(3)+(30)F(3)^(35)F(3)-(25)F(3)&(20)F(3)");
    const points = vectors(geometry, "position");
    const directions = trace("F(3)+(30)F(3)^(35)F(3)-(25)F(3)&(20)F(3)").paths.flatMap(
      ({ positions }) =>
        [0, 1, 2, 3, 4].map((i) =>
          new Vector3()
            .fromArray(positions, i * 3 + 3)
            .sub(new Vector3().fromArray(positions, i * 3))
            .normalize(),
        ),
    );
    const rings = [0, ...[0, 1, 2, 3, 4].map((i) => 16 + i * 8)];
    for (const [i, direction] of directions.entries()) {
      for (let side = 0; side < 8; side++) {
        const from = points[(rings[i] as number) + side] as Vector3;
        const to = points[(rings[i + 1] as number) + side] as Vector3;
        expect(to.clone().sub(from).normalize().dot(direction)).toBeCloseTo(1, 6);
      }
    }
  });

  it("ends the tube at a very sharp bend", () => {
    expect(vectors(tube("F(3)+(150)F(3)"), "position")).toHaveLength(2 * 32);
    expect(vectors(tube("F(3)+(120)F(3)"), "position")).toHaveLength(32 + 2 * 8);
    expect(volume(tube("F(3)+(150)F(3)"))).toBeCloseTo(OCTAGON * 6, 5);
  });

  it("does not stretch a joint past a short segment", () => {
    for (const { x, y, z } of vectors(tube("F(0.1)+F(0.1)"), "position")) {
      expect(Math.hypot(x, y - 0.1, z)).toBeLessThan(0.52);
    }
  });

  it("changes color without blending", () => {
    const geometry = tube("F'F");
    const colors = vectors(geometry, "color");
    expect(colors).toHaveLength(32 + 2 * 8);
    const index = Array.from(geometry.getIndex()?.array ?? []);
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = index.slice(i, i + 3).map((corner) => colors[corner]);
      expect(a).toEqual(b);
      expect(b).toEqual(c);
    }
  });

  it("skips segments without a length", () => {
    expect(vectors(tube("F F(0) F"), "position")).toEqual(vectors(tube("F F"), "position"));
    const empty = tube("F(0)");
    expect(triangles(empty)).toHaveLength(0);
    empty.computeBoundingSphere();
    expect(empty.boundingSphere?.radius).toBe(0);
  });

  it.each(["!(0)F+F", "F!(0)F", "!(0)F(0)"])("draws %s without NaN", (word) => {
    expectFinite(tube(word));
  });

  it("uses 32-bit indexes when there are many vertices", () => {
    expect(tube("F").getIndex()?.array).toBeInstanceOf(Uint16Array);
    expect(tube("F".repeat(9000)).getIndex()?.array).toBeInstanceOf(Uint32Array);
  });

  it("rejects fewer than 3 sides", () => {
    expect(() => tubeBrush({ sides: 2 })).toThrow("sides must be a whole number from 3");
  });
});

describe("lineBrush", () => {
  it("draws two points for each segment", () => {
    const lines = lineBrush()(trace("F'F").paths, palette) as LineSegments;
    expect(vectors(lines.geometry, "position").map(({ y }) => y)).toEqual([0, 1, 1, 2]);
    expect(vectors(lines.geometry, "color").map(({ y: green }) => green > 0)).toEqual([
      false,
      false,
      true,
      true,
    ]);
  });
});

describe("large plants", () => {
  const { paths } = trace("F'F");
  const single = tubeBrush()(paths, palette) as Mesh;
  const vertexCount = single.geometry.getAttribute("position").count;

  function drawCopies(count: number): BufferGeometry {
    const copies = Array.from({ length: count }, () => paths).flat();
    return (tubeBrush()(copies, palette) as Mesh).geometry;
  }

  it("draws every copy of a tube like the first", () => {
    const copies = 1500;
    const { attributes, index } = drawCopies(copies);
    for (const name of ["position", "normal", "color"]) {
      const expected = Array(copies).fill(Array.from(single.geometry.getAttribute(name).array));
      expect(attributes[name]?.array).toEqual(new Float32Array(expected.flat()));
    }
    const indexes = Array.from(single.geometry.getIndex()?.array ?? []);
    const expected = Array.from({ length: copies }, (_, copy) =>
      indexes.map((i) => i + copy * vertexCount),
    );
    expect(index?.array).toEqual(new Uint32Array(expected.flat()));
  });

  it("uses short indexes for as long as they fit", () => {
    const most = Math.floor(65_535 / vertexCount);
    expect(drawCopies(most).getIndex()?.array).toBeInstanceOf(Uint16Array);
    expect(drawCopies(most + 1).getIndex()?.array).toBeInstanceOf(Uint32Array);
  });
});

describe("ribbonBrush", () => {
  const ribbon = (word: string): BufferGeometry => drawPaths(ribbonBrush(), word);

  it("lies along left and faces up", () => {
    const geometry = ribbon("F(2)");
    const points = vectors(geometry, "position");
    expect(points).toHaveLength(4);
    expect(points.map(({ x }) => x).sort()).toEqual([-0.5, -0.5, 0.5, 0.5]);
    for (const triangle of triangles(geometry)) {
      expectVector(faceVector(triangle).normalize(), [0, 0, 1]);
    }
    for (const normal of vectors(geometry, "normal")) expectVector(normal, [0, 0, 1]);
  });

  it("joins corners without a gap or an overlap", () => {
    const geometry = ribbon("F(2)+F(2)");
    const corner = vectors(geometry, "position").slice(2, 6);
    expectVector(corner[0], [0.5, 2.5, 0]);
    expectVector(corner[1], [-0.5, 1.5, 0]);
    expectVector(corner[2], [0.5, 2.5, 0]);
    expectVector(corner[3], [-0.5, 1.5, 0]);
    expect(area(geometry)).toBeCloseTo(4, 5);
  });

  it("does not twist where the turtle rolls", () => {
    const geometry = ribbon("F/F");
    for (const { x, y, z } of vectors(geometry, "position")) {
      expect(Math.hypot(x, z)).toBeCloseTo(0.5, 6);
      expect(y).toBeGreaterThanOrEqual(0);
    }
    expect(area(geometry)).toBeCloseTo(2, 6);
  });
});

describe("fillBrush", () => {
  const fill = (...polygons: number[][]): BufferGeometry => {
    const inputs = polygons.map((positions) => ({ positions, color: 0 }));
    return (fillBrush()(inputs, palette) as Mesh).geometry;
  };

  it("fills a concave polygon", () => {
    const geometry = fill([0, 0, 0, 4, 0, 0, 4, 4, 0, 3, 1, 0]);
    expect(triangles(geometry)).toHaveLength(2);
    expect(area(geometry)).toBeCloseTo(4, 6);
    for (const triangle of triangles(geometry)) {
      expectVector(faceVector(triangle).normalize(), [0, 0, 1]);
    }
  });

  it("follows the plane of the polygon", () => {
    const geometry = fill([5, 0, 0, 5, 0, 4, 5, 4, 4, 5, 1, 3]);
    expect(area(geometry)).toBeCloseTo(4, 6);
    for (const triangle of triangles(geometry)) {
      expectVector(faceVector(triangle).normalize(), [-1, 0, 0]);
    }
    for (const normal of vectors(geometry, "normal")) expectVector(normal, [-1, 0, 0]);
  });

  it("skips polygons without an area", () => {
    const geometry = fill([0, 0, 0, 1, 0, 0, 2, 0, 0], [0, 0, 0, 1, 0, 0, 0, 1, 0]);
    expect(triangles(geometry)).toHaveLength(1);
    expectFinite(geometry);
  });
});

describe("shape brushes", () => {
  function drawShapes(brush: ShapeBrush, word: string): InstancedMesh {
    return brush(trace(word, { shapes: ["P"] }).shapes, palette) as InstancedMesh;
  }

  function place(mesh: InstancedMesh, point: [number, number, number], index = 0): Vector3 {
    const matrix = new Matrix4();
    mesh.getMatrixAt(index, matrix);
    return new Vector3(...point).applyMatrix4(matrix);
  }

  it("points copies along the heading", () => {
    const mesh = drawShapes(instanceBrush({ geometry: new BoxGeometry() }), "F+P(2)P(3)");
    expect(mesh.count).toBe(2);
    expectVector(place(mesh, [0, 0, 0]), [0, 1, 0]);
    expectVector(place(mesh, [0, 1, 0]), [-2, 1, 0]);
    expectVector(place(mesh, [0, 0, 1]), [0, 1, 2]);
    expectVector(place(mesh, [1, 0, 0]), [0, 3, 0]);
    expectVector(place(mesh, [0, 1, 0], 1), [-3, 1, 0]);
  });

  it("scales by 1, by a function or along each axis", () => {
    expectVector(place(drawShapes(boxBrush(), "P"), [1, 1, 1]), [1, 1, 1]);
    const wide = boxBrush({ scale: ({ width }) => [width * 2, 3, 4] });
    expectVector(place(drawShapes(wide, "P(9)"), [1, 1, 1]), [2, 3, 4]);
  });

  it.each([
    ["sphereBrush", sphereBrush(), [-0.5, -0.5, -0.5], [0.5, 0.5, 0.5]],
    ["boxBrush", boxBrush(), [-0.5, -0.5, -0.5], [0.5, 0.5, 0.5]],
    ["leafBrush", leafBrush(), [-0.2, 0, 0], [0.2, 1, 0]],
  ] as const)("%s has its documented size", (_, brush, min, max) => {
    const box = new Box3().setFromObject(drawShapes(brush, "P"));
    expectVector(box.min, [...min]);
    expectVector(box.max, [...max]);
  });

  it("has bounds that include every copy", () => {
    const mesh = drawShapes(boxBrush(), "P F(10) P");
    mesh.computeBoundingBox();
    expect(mesh.boundingBox?.min.y).toBe(-0.5);
    expect(mesh.boundingBox?.max.y).toBe(10.5);
  });
});

describe("palette", () => {
  it("converts colors to linear values and wraps around", () => {
    const [first] = vectors(tube("'(3)F"), "color");
    expectVector(first, [0.215861, 0.215861, 0.215861]);
  });

  it("applies to shapes", () => {
    const { shapes } = trace("'P", { shapes: ["P"] });
    const mesh = boxBrush()(shapes, palette) as InstancedMesh;
    expect(mesh.instanceColor?.getX(0)).toBeCloseTo(0.215861, 5);
  });

  it("cannot be empty", () => {
    expect(() => render(trace("F"), { palette: [] })).toThrow(
      "The palette needs at least one color.",
    );
  });
});

describe("render", () => {
  it("draws each kind of output once", () => {
    const result = trace("FFf{F+F+F}P Q", { shapes: ["P", "Q"] });
    const group = render(result, { shapes: { P: leafBrush(), constructor: boxBrush() } });
    expect(group).toBeInstanceOf(Group);
    expect(group.children).toHaveLength(3);
  });

  it("skips empty output", () => {
    expect(render(trace("X")).children).toEqual([]);
  });

  it("accepts custom brushes", () => {
    const dots: PathBrush = (paths, colors) => {
      const object = new Object3D();
      object.userData = { count: paths.length, color: colors(1).getHexString() };
      return object;
    };
    const none: PolygonBrush = () => new Object3D();
    const group = render(trace("F[+F]"), {
      paths: dots,
      polygons: none,
      palette: ["red", "blue"],
    });
    expect(group.children[0]?.userData).toEqual({ count: 2, color: "0000ff" });
  });
});

describe("dispose", () => {
  const options = { shapes: ["P"] };
  const watch = (target: unknown) => {
    const listener = vi.fn();
    (target as MeshBasicMaterial).addEventListener("dispose", listener);
    return listener;
  };

  it("frees what the brushes created", () => {
    const group = render(trace("F{F+F+F}P", options), { shapes: { P: boxBrush() } });
    const listeners = group.children.flatMap((child) => {
      const { geometry, material } = child as Mesh;
      return [watch(geometry), watch(material)];
    });
    listeners.push(watch(group.children[2]));
    dispose(group);
    expect(listeners).toHaveLength(7);
    for (const listener of listeners) expect(listener).toHaveBeenCalledOnce();
  });

  it("leaves geometries and materials that were passed in", () => {
    const geometry = new BoxGeometry();
    const material = new MeshBasicMaterial();
    const lineMaterial = new LineBasicMaterial();
    const listeners = [geometry, material, lineMaterial].map(watch);
    const group = render(trace("F{F+F+F}P", options), {
      paths: lineBrush({ material: lineMaterial }),
      polygons: fillBrush({ material }),
      shapes: { P: instanceBrush({ geometry, material }) },
    });
    dispose(group);
    for (const listener of listeners) expect(listener).not.toHaveBeenCalled();
  });

  it("frees what a custom brush created", () => {
    const points = new Points();
    const listener = watch(points.geometry);
    dispose(render(trace("F"), { paths: () => points }));
    expect(listener).toHaveBeenCalledOnce();
  });
});
