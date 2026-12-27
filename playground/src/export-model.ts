import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  InstancedMesh,
  Matrix3,
  Matrix4,
  Mesh,
  type MeshStandardMaterial,
  type Object3D,
  Vector3,
} from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";

const MAX_VERTICES = 6_000_000;

/** Its message is written for the person who exports. */
export class ExportError extends Error {
  override name = "ExportError";
}

export async function createModel(plant: Object3D): Promise<Blob> {
  const copy = expandCopies(plant);
  const data = await new GLTFExporter().parseAsync(copy, { binary: true });
  return new Blob([data as ArrayBuffer], { type: "model/gltf-binary" });
}

/** Many viewers ignore the glTF extension for instances, so each copy becomes real triangles. */
export function expandCopies(plant: Object3D): Group {
  const expanded = new Group();
  expanded.name = "Plant";
  for (const child of plant.children) {
    expanded.add(child instanceof InstancedMesh ? expand(child) : child.clone());
  }
  return expanded;
}

function expand(copies: InstancedMesh): Mesh {
  const { geometry, count } = copies;
  const positions = geometry.getAttribute("position");
  const normals = geometry.getAttribute("normal");
  const corners = geometry.getIndex();
  if (!corners) throw new Error("The shape has no index.");
  const size = positions.count;
  if (size * count > MAX_VERTICES) {
    throw new ExportError("This plant has too many shapes to export. Try fewer iterations.");
  }

  const position = new Float32Array(size * count * 3);
  const normal = new Float32Array(size * count * 3);
  const color = new Float32Array(size * count * 3);
  const index = new Uint32Array(corners.count * count);
  const matrix = new Matrix4();
  const normalMatrix = new Matrix3();
  const tint = new Color();
  const vector = new Vector3();
  for (let copy = 0; copy < count; copy++) {
    copies.getMatrixAt(copy, matrix);
    normalMatrix.getNormalMatrix(matrix);
    if (copies.instanceColor) copies.getColorAt(copy, tint);
    const first = copy * size;
    for (let i = 0; i < size; i++) {
      const offset = (first + i) * 3;
      vector.fromBufferAttribute(positions, i).applyMatrix4(matrix).toArray(position, offset);
      vector.fromBufferAttribute(normals, i).applyNormalMatrix(normalMatrix);
      vector.toArray(normal, offset);
      tint.toArray(color, offset);
    }
    for (let i = 0; i < corners.count; i++) {
      index[copy * corners.count + i] = first + corners.getX(i);
    }
  }

  const material = (copies.material as MeshStandardMaterial).clone();
  material.vertexColors = true;
  return new Mesh(
    new BufferGeometry()
      .setAttribute("position", new BufferAttribute(position, 3))
      .setAttribute("normal", new BufferAttribute(normal, 3))
      .setAttribute("color", new BufferAttribute(color, 3))
      .setIndex(new BufferAttribute(index, 1)),
    material,
  );
}
