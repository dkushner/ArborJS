import { InstancedMesh, type Mesh } from "three";
import { describe, expect, it } from "vitest";
import { Grower, type GrowMessage } from "../src/grow.ts";
import { PRESETS } from "../src/presets.ts";
import { unpackScene } from "../src/scene-data.ts";
import { createProject, type Project } from "../src/settings.ts";

type Of<Type extends GrowMessage["type"]> = Extract<GrowMessage, { type: Type }>;

function createGrower(maxModules?: number, maxRemembered?: number) {
  let messages: GrowMessage[] = [];
  const grower = new Grower((message) => messages.push(message), maxModules, maxRemembered);
  return (project: Project, iteration = project.iterations): GrowMessage[] => {
    messages = [];
    grower.handle({ id: 1, project, iteration });
    return messages;
  };
}

const last = (messages: GrowMessage[]) => messages.at(-1) as Of<"grown">;

describe("presets", () => {
  it.each(PRESETS)("$name grows without problems", ({ project }) => {
    const messages = createGrower()(project);
    expect(messages[0]).toMatchObject({ type: "parsed", diagnostics: [] });
    expect(last(messages)).toMatchObject({ type: "grown", isLimited: false });
    expect(last(messages).parts.length).toBeGreaterThan(0);
  });

  it("visits each cell of the Hilbert cube once", () => {
    const project = PRESETS.find(({ name }) => name === "Hilbert cube")?.project as Project;
    const [part] = last(createGrower()({ ...project, brush: "line" })).parts;
    const { position } = part as { position: Float32Array };
    const cells = new Set<string>();
    for (let i = 0; i < position.length; i += 3) {
      cells.add([...position.slice(i, i + 3)].map((value) => Math.round(value)).join());
    }
    expect(position.length / 6).toBe(8 ** 3 - 1);
    expect(cells.size).toBe(8 ** 3);
  });
});

describe("Grower", () => {
  it("reuses the iterations it already reached", () => {
    const grow = createGrower();
    const project = createProject({ grammar: "axiom F\nF -> FF", iterations: 3 });
    const steps = (messages: GrowMessage[]) =>
      messages.filter(({ type }) => type === "progress").length;
    expect(steps(grow(project))).toBe(4);
    expect(steps(grow(project, 1))).toBe(0);
    expect(last(grow(project, 1))).toMatchObject({ iteration: 1, symbols: 2 });
    expect(steps(grow({ ...project, angle: 5, iterations: 4 }))).toBe(1);
    expect(steps(grow({ ...project, seed: 2 }))).toBe(4);
  });

  it("drops the farthest iterations and derives them again with the same result", () => {
    const grammar = "axiom FFFFFFFFFF\nF ->(1) F(rand(1, 2))\nF ->(1) F(3)\nF(n) -> F(n + rand())";
    const project = createProject({ grammar, iterations: 9, seed: 4 });
    const grow = createGrower(100, 30);
    const steps = (iteration: number) =>
      grow(project, iteration).filter(({ type }) => type === "progress").length;
    const picture = (messages: GrowMessage[]) => ({ ...last(messages) });
    const everything = createGrower(100, 1000);
    everything(project);

    expect(steps(9)).toBe(10);
    expect([9, 8, 7].map(steps)).toEqual([0, 0, 0]);
    expect(steps(6)).toBe(7);
    expect([5, 7, 8].map(steps)).toEqual([0, 0, 2]);
    for (const iteration of [0, 9, 3, 4, 8, 1, 9]) {
      expect(picture(grow(project, iteration))).toEqual(picture(everything(project, iteration)));
    }
  });

  it("finds the last iteration that fits again after dropping it", () => {
    const grow = createGrower(10, 8);
    const project = createProject({ grammar: "axiom F\nF -> FF", iterations: 30 });
    for (const [iteration, reached] of [
      [30, 3],
      [0, 0],
      [30, 3],
      [2, 2],
      [4, 3],
    ] as const) {
      expect(last(grow(project, iteration))).toMatchObject({
        iteration: reached,
        isLimited: iteration > reached,
        symbols: 2 ** reached,
      });
    }
  });

  it("shows the last iteration that fits", () => {
    const grow = createGrower(10);
    const project = createProject({ grammar: "axiom F\nF -> FF", iterations: 30 });
    for (let i = 0; i < 2; i++) {
      expect(last(grow(project))).toMatchObject({ iteration: 3, isLimited: true, symbols: 8 });
    }
  });

  it("reports errors in the grammar and from the turtle", () => {
    const grow = createGrower();
    const [parsed, failed] = grow(createProject({ grammar: "axiom F[" }));
    expect((parsed as Of<"parsed">).diagnostics).toHaveLength(1);
    expect(failed).toMatchObject({ type: "failed", reason: "grammar" });
    expect(grow(createProject({ grammar: "axiom {F" })).at(-1)).toMatchObject({
      type: "failed",
      reason: "turtle",
      message: 'A "{" is never closed.',
    });
  });

  it("overrides constants but not those defined from others", () => {
    const constants = new Map([
      ["a", 3],
      ["b", 100],
      ["gone", 1],
    ]);
    const grammar = "const a = 1, b = a * 2\naxiom F(a) F(b)";
    const messages = createGrower()(createProject({ grammar, constants, width: 0 }));
    expect((messages[0] as Of<"parsed">).constants).toEqual([
      { name: "a", value: 1, isDerived: false },
      { name: "b", value: 2, isDerived: true },
    ]);
    expect(last(messages).bounds?.max[1]).toBe(9);
  });

  it("adds lines along branches that are too thin to see", () => {
    const grow = createGrower();
    const kinds = (width: number) =>
      last(grow(createProject({ grammar: "axiom F(100)", width }))).parts.map(({ kind }) => kind);
    expect(kinds(1)).toEqual(["mesh"]);
    expect(kinds(0.01)).toEqual(["mesh", "lines"]);
  });

  it("draws modules with their own brush", () => {
    const grammar = "module Leaf(size)\nmodule Fl\naxiom Fl Leaf(2) Leaf(3)";
    const modules: Project["modules"] = new Map([["Fl", { brush: "branch", color: "#000000" }]]);
    const { parts } = last(createGrower()(createProject({ grammar, modules })));
    expect(parts.map(({ kind }) => kind)).toEqual(["mesh", "copies"]);
    const scene = unpackScene(structuredClone(parts));
    expect((scene.children[0] as Mesh).geometry.getIndex()?.count).toBe(28 * 3);
    const [, leaves] = scene.children;
    expect(leaves).toBeInstanceOf(InstancedMesh);
    expect((leaves as InstancedMesh).count).toBe(2);
    expect((leaves as InstancedMesh).instanceColor?.count).toBe(2);
  });
});
