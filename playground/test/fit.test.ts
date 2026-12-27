import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { fitPoints } from "../src/fit.ts";

const lens = {
  right: new Vector3(1, 0, 0),
  up: new Vector3(0, 1, 0),
  toCamera: new Vector3(0, 0, 1),
  halfWidth: 1,
  halfHeight: 0.5,
};

describe("fitPoints", () => {
  it("fits the wider direction and centers the other", () => {
    const points = [new Vector3(2, 0, 0), new Vector3(2, 4, 0), new Vector3(4, 0, 0)];
    const { target, distance } = fitPoints(points, lens);
    expect(target.toArray()).toEqual([3, 2, 0]);
    expect(distance).toBe(4);
  });

  it("leaves room for points that are closer to the camera", () => {
    const points = [-1, 1].flatMap((x) => [-1, 1].map((z) => new Vector3(x, 0, z)));
    const { target, distance } = fitPoints(points, lens);
    expect(target.length()).toBeCloseTo(0);
    expect(distance).toBeCloseTo(2);
  });

  it("copes with nothing to show", () => {
    expect(fitPoints([], lens).distance).toBe(0);
  });
});
