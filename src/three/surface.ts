import {
  BufferAttribute,
  BufferGeometry,
  type Color,
  DoubleSide,
  type Material,
  MeshStandardMaterial,
  type Vector3,
} from "three";
import { keep } from "./resources.ts";
import { floatTriples, moveToAttribute, Triples } from "./triples.ts";

/** The highest index is reserved. */
const MOST_SHORT_INDEXES = 65_535;

/** Collects triangles into one geometry. */
export class Surface {
  readonly #positions = floatTriples();
  readonly #normals = floatTriples();
  readonly #colors = floatTriples();
  readonly #indexes = new Triples((length) => new Uint32Array(length));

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

  /** Leaves the surface empty. */
  build(): BufferGeometry {
    const vertices = this.#positions.length / 3;
    const IndexArray = vertices <= MOST_SHORT_INDEXES ? Uint16Array : Uint32Array;
    const indexes = this.#indexes.moveTo(new IndexArray(this.#indexes.length));
    return new BufferGeometry()
      .setAttribute("position", moveToAttribute(this.#positions))
      .setAttribute("normal", moveToAttribute(this.#normals))
      .setAttribute("color", moveToAttribute(this.#colors))
      .setIndex(new BufferAttribute(indexes, 1));
  }
}

export function solidMaterial(material: Material | undefined): Material {
  return material ? keep(material) : new MeshStandardMaterial({ vertexColors: true });
}

export function flatMaterial(material: Material | undefined): Material {
  if (material) return keep(material);
  return new MeshStandardMaterial({ vertexColors: true, side: DoubleSide });
}
