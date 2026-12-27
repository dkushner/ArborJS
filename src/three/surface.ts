import {
  BufferGeometry,
  type Color,
  DoubleSide,
  Float32BufferAttribute,
  type Material,
  MeshStandardMaterial,
  type Vector3,
} from "three";
import { keep } from "./resources.ts";

/** Collects triangles into one geometry. */
export class Surface {
  readonly #positions: number[] = [];
  readonly #normals: number[] = [];
  readonly #colors: number[] = [];
  readonly #indexes: number[] = [];

  /** Returns the index of the new vertex. */
  vertex(position: Vector3, normal: Vector3, color: Color): number {
    this.#positions.push(position.x, position.y, position.z);
    this.#normals.push(normal.x, normal.y, normal.z);
    this.#colors.push(color.r, color.g, color.b);
    return this.#positions.length / 3 - 1;
  }

  /** Counterclockwise when seen from the front. */
  triangle(a: number, b: number, c: number): void {
    this.#indexes.push(a, b, c);
  }

  build(): BufferGeometry {
    return new BufferGeometry()
      .setAttribute("position", new Float32BufferAttribute(this.#positions, 3))
      .setAttribute("normal", new Float32BufferAttribute(this.#normals, 3))
      .setAttribute("color", new Float32BufferAttribute(this.#colors, 3))
      .setIndex(this.#indexes);
  }
}

export function solidMaterial(material: Material | undefined): Material {
  return material ? keep(material) : new MeshStandardMaterial({ vertexColors: true });
}

export function flatMaterial(material: Material | undefined): Material {
  if (material) return keep(material);
  return new MeshStandardMaterial({ vertexColors: true, side: DoubleSide });
}
