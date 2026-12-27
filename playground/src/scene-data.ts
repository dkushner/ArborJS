import {
  type Box3,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  FrontSide,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  type Material,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
} from "three";

/** One drawn object as plain arrays that a worker can hand over without copying. */
export interface Part {
  readonly kind: "mesh" | "lines" | "copies";
  readonly isDoubleSided: boolean;
  readonly position: Float32Array;
  readonly normal: Float32Array | undefined;
  readonly color: Float32Array | undefined;
  readonly index: Uint16Array | Uint32Array | undefined;
  readonly matrices: Float32Array | undefined;
  readonly copyColors: Float32Array | undefined;
}

export type Corner = readonly [x: number, y: number, z: number];

export interface Bounds {
  readonly min: Corner;
  readonly max: Corner;
}

export function readBounds(box: Box3): Bounds | undefined {
  if (box.isEmpty()) return undefined;
  return { min: box.min.toArray(), max: box.max.toArray() };
}

export function packScene(scene: Object3D): Part[] {
  return scene.children.map((child) => {
    const { geometry, material } = child as Mesh<BufferGeometry, Material>;
    const copies = child instanceof InstancedMesh ? child : undefined;
    const values = (name: string): Float32Array | undefined =>
      geometry.getAttribute(name)?.array as Float32Array | undefined;
    return {
      kind: copies ? "copies" : child instanceof LineSegments ? "lines" : "mesh",
      isDoubleSided: material.side === DoubleSide,
      position: values("position") as Float32Array,
      normal: values("normal"),
      color: values("color"),
      index: geometry.getIndex()?.array as Uint16Array | Uint32Array | undefined,
      matrices: copies?.instanceMatrix.array as Float32Array | undefined,
      copyColors: copies?.instanceColor?.array as Float32Array | undefined,
    };
  });
}

export function transferList(parts: readonly Part[]): ArrayBuffer[] {
  return parts
    .flatMap(({ position, normal, color, index, matrices, copyColors }) => [
      position,
      normal,
      color,
      index,
      matrices,
      copyColors,
    ])
    .flatMap((array) => (array ? [array.buffer as ArrayBuffer] : []));
}

export function unpackScene(parts: readonly Part[]): Group {
  return new Group().add(...parts.map(unpackPart));
}

function unpackPart(part: Part): Object3D {
  const geometry = new BufferGeometry();
  for (const name of ["position", "normal", "color"] as const) {
    const values = part[name];
    if (values) geometry.setAttribute(name, new BufferAttribute(values, 3));
  }
  if (part.index) geometry.setIndex(new BufferAttribute(part.index, 1));
  if (part.kind === "lines") {
    return new LineSegments(geometry, new LineBasicMaterial({ vertexColors: true }));
  }

  const material = new MeshStandardMaterial({
    roughness: 0.75,
    side: part.isDoubleSided ? DoubleSide : FrontSide,
    vertexColors: part.color !== undefined,
  });
  if (!part.matrices) return new Mesh(geometry, material);
  const copies = new InstancedMesh(geometry, material, part.matrices.length / 16);
  copies.instanceMatrix = new InstancedBufferAttribute(part.matrices, 16);
  if (part.copyColors) copies.instanceColor = new InstancedBufferAttribute(part.copyColors, 3);
  return copies;
}
