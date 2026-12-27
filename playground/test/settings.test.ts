import { describe, expect, it } from "vitest";
import { sliderRange } from "../src/ranges.ts";
import { createProject, readProject, writeProject } from "../src/settings.ts";

const project = createProject({
  grammar: "axiom F",
  constants: new Map([["a", 2]]),
  modules: new Map([["Leaf", { brush: "leaf", color: "#00ff00" }]]),
});

describe("readProject", () => {
  it("restores what writeProject wrote", () => {
    expect(readProject(JSON.parse(JSON.stringify(writeProject(project))))).toEqual(project);
  });

  it("clamps numbers and rounds whole ones", () => {
    const numbers = { iterations: 1e9, seed: 2.6, angle: -1e9, step: 0, width: -5 };
    expect(readProject({ grammar: "", ...numbers })).toMatchObject({
      iterations: 40,
      seed: 3,
      angle: -360,
      step: 0.01,
      width: 0,
    });
  });

  it("replaces values of the wrong type with the defaults", () => {
    const wrong = {
      grammar: "axiom F",
      iterations: "9",
      seed: null,
      angle: {},
      step: [],
      width: Number.NaN,
      brush: "constructor",
      palette: ["red", "javascript:alert(1)", 5],
      constants: { a: 1 },
      modules: [["Leaf", { brush: "leaf", color: "url(x)" }], ["A"], 7, null],
    };
    expect(readProject(wrong)).toEqual(createProject({ grammar: "axiom F" }));
  });

  it("limits the number of colors and entries", () => {
    const { palette, constants } = readProject({
      grammar: "",
      palette: Array(100).fill("#123456"),
      constants: Array.from({ length: 1000 }, (_, i) => [`c${i}`, 1]),
    });
    expect(palette).toHaveLength(8);
    expect(constants.size).toBe(50);
  });

  it("keeps names like __proto__ as plain entries", () => {
    const input = JSON.parse('{"grammar":"","constants":[["__proto__",1]]}');
    expect([...readProject(input).constants]).toEqual([["__proto__", 1]]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it.each([null, 5, [], {}, { grammar: 1 }, { grammar: "F".repeat(20_001) }])(
    "rejects input without a usable grammar",
    (input) => {
      expect(() => readProject(input)).toThrow(TypeError);
    },
  );
});

describe("sliderRange", () => {
  it.each([
    [0, { min: -1, max: 1, step: 0.01 }],
    [0.9, { min: 0, max: 1, step: 0.01 }],
    [0.3, { min: 0, max: 0.6, step: 0.001 }],
    [45, { min: 0, max: 90, step: 0.1 }],
    [137.5, { min: 0, max: 275, step: 0.1 }],
    [-20, { min: -40, max: 0, step: 0.1 }],
  ])("suits a constant of %s", (value, range) => {
    expect(sliderRange(value)).toEqual(range);
  });
});
