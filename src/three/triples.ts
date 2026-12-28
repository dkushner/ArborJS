import { BufferAttribute } from "three";

const SMALLEST_BLOCK = 3 * 2 ** 8;
const LARGEST_BLOCK = 3 * 2 ** 18;

/** A growing list that needs much less memory than an array of numbers. */
export class Triples<T extends Float32Array | Uint32Array> {
  readonly #createBlock: (length: number) => T;
  #blocks: T[] = [];
  #last: T | undefined;
  #used = 0;
  #length = 0;

  constructor(createBlock: (length: number) => T) {
    this.#createBlock = createBlock;
  }

  /** Counts numbers, not triples. */
  get length(): number {
    return this.#length;
  }

  push(x: number, y: number, z: number): void {
    let block = this.#last;
    if (!block || this.#used === block.length) {
      block = this.#createBlock(Math.min(Math.max(this.#length, SMALLEST_BLOCK), LARGEST_BLOCK));
      this.#blocks.push(block);
      this.#last = block;
      this.#used = 0;
    }
    block[this.#used++] = x;
    block[this.#used++] = y;
    block[this.#used++] = z;
    this.#length += 3;
  }

  /** Fills `target` and empties the list, so that its memory can be freed. */
  moveTo<Target extends Float32Array | Uint32Array | Uint16Array>(target: Target): Target {
    let offset = 0;
    for (const block of this.#blocks) {
      target.set(block.subarray(0, this.#length - offset), offset);
      offset += block.length;
    }
    this.#blocks = [];
    this.#last = undefined;
    this.#used = 0;
    this.#length = 0;
    return target;
  }
}

export const floatTriples = (): Triples<Float32Array> =>
  new Triples((length) => new Float32Array(length));

/** Empties the list. */
export function moveToAttribute(values: Triples<Float32Array>): BufferAttribute {
  return new BufferAttribute(values.moveTo(new Float32Array(values.length)), 3);
}
