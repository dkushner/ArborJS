import type { BufferGeometry, Material } from "three";

const kept = new WeakSet<BufferGeometry | Material>();

/** Stops `dispose` from freeing a geometry or material that is used elsewhere. */
export function keep<T extends BufferGeometry | Material>(resource: T): T {
  kept.add(resource);
  return resource;
}

export function isKept(resource: BufferGeometry | Material): boolean {
  return kept.has(resource);
}
