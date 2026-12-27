import {
  ArborError,
  defaultCommands,
  interpret,
  type Path,
  runTurtle,
  type Turtle,
  type TurtleOptions,
  type TurtleResult,
  type Vector,
} from "arborjs";
import { describe, expect, it } from "vitest";
import { load } from "./helpers.ts";

function draw(source: string, options?: TurtleOptions, iterations = 0): TurtleResult {
  return runTurtle(load(source).derive({ iterations }), options);
}

const trace = (word: string, options?: TurtleOptions): TurtleResult =>
  draw(`axiom ${word}`, options);

function expectClose(actual: readonly number[] | undefined, expected: readonly number[]): void {
  expect(actual).toHaveLength(expected.length);
  for (const [i, value] of expected.entries()) expect(actual?.[i]).toBeCloseTo(value, 9);
}

function onlyPath({ paths }: TurtleResult): Path {
  expect(paths).toHaveLength(1);
  return paths[0] as Path;
}

function points({ positions }: Path): [x: number, y: number, z: number][] {
  return Array.from({ length: positions.length / 3 }, (_, i) => [
    positions[i * 3] as number,
    positions[i * 3 + 1] as number,
    positions[i * 3 + 2] as number,
  ]);
}

const HALF_ROOT_3 = Math.sqrt(3) / 2;

describe("orientation", () => {
  it.each([
    ["", [0, 1, 0], [0, 0, 1]],
    ["+", [-1, 0, 0], [0, 0, 1]],
    ["-", [1, 0, 0], [0, 0, 1]],
    ["&", [0, 0, -1], [0, 1, 0]],
    ["^", [0, 0, 1], [0, -1, 0]],
    ["\\", [0, 1, 0], [-1, 0, 0]],
    ["/", [0, 1, 0], [1, 0, 0]],
    ["|", [0, -1, 0], [0, 0, 1]],
    ["+(30)", [-0.5, HALF_ROOT_3, 0], [0, 0, 1]],
    ["-(30) $", [0.5, HALF_ROOT_3, 0], [-HALF_ROOT_3, 0.5, 0]],
    ["-(30) /(70) $", [0.5, HALF_ROOT_3, 0], [-HALF_ROOT_3, 0.5, 0]],
    ["/ $", [0, 1, 0], [1, 0, 0]],
  ])("follows %j", (word, heading, up) => {
    const [shape] = trace(`${word} P`, { shapes: ["P"] }).shapes;
    expectClose(shape?.heading, heading);
    expectClose(shape?.up, up);
  });
});

describe("paths", () => {
  it("joins segments and closes a square", () => {
    const path = onlyPath(trace("F-F-F-F"));
    expectClose(path.positions, [0, 0, 0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 0, 0, 0]);
  });

  it("continues the parent path after a branch", () => {
    const { paths } = trace("F[+F]F");
    expect(paths).toHaveLength(2);
    expectClose(paths[0]?.positions, [0, 0, 0, 0, 1, 0, 0, 2, 0]);
    expectClose(paths[1]?.positions, [0, 1, 0, -1, 1, 0]);
  });

  it("restores width, color and orientation after a branch", () => {
    const { paths } = trace("[ +(50) &(20) !(9) '(3) F ] F", { width: 2 });
    expect(paths[0]).toMatchObject({ widths: [9], colors: [3] });
    expect(paths[1]).toEqual({
      positions: [0, 0, 0, 0, 1, 0],
      widths: [2],
      colors: [0],
      normals: [0, 0, 1],
    });
  });

  it.each(["f", "G"])("starts a new path after %s", (symbol) => {
    const { paths } = trace(`F${symbol}F`, { step: 2 });
    expect(paths.map(({ positions }) => positions)).toEqual([
      [0, 0, 0, 0, 2, 0],
      [0, 4, 0, 0, 6, 0],
    ]);
  });

  it("uses the first parameter and ignores the rest", () => {
    expect(onlyPath(trace("F(3, 8)")).positions).toEqual([0, 0, 0, 0, 3, 0]);
  });

  it("records the up vector of each segment", () => {
    expectClose(onlyPath(trace("F&F")).normals, [0, 0, 1, 0, 1, 0]);
  });

  it("changes the width", () => {
    const path = onlyPath(trace("F !F !(3)F #F #(2)F", { width: 1, widthScale: 0.5 }));
    expect(path.widths).toEqual([1, 0.5, 3, 6, 2]);
  });

  it("changes the color", () => {
    expect(onlyPath(trace("F 'F '(7)F 'F")).colors).toEqual([0, 1, 7, 8]);
  });
});

describe("curves", () => {
  it.each([0, 1, 2, 3, 10])("draws a dragon curve after %i iterations", (iterations) => {
    const source = "axiom FX\nX -> X+YF+\nY -> -FX-Y";
    const path = onlyPath(draw(source, {}, iterations));
    expect(path.widths).toHaveLength(2 ** iterations);
    expect(Math.hypot(...(points(path).at(-1) ?? []))).toBeCloseTo(Math.SQRT2 ** iterations, 9);
  });

  it.each([1, 2, 5])("fills a square with a Hilbert curve after %i iterations", (iterations) => {
    const source = "axiom L\nL -> +RF-LFL-FR+\nR -> -LF+RFR+FL-";
    const visited = points(onlyPath(draw(source, {}, iterations)));
    const cells = new Set(visited.map(([x, y]) => `${Math.round(x)} ${Math.round(y)}`));
    const span = (axis: 0 | 1): number => {
      const values = visited.map((point) => point[axis]);
      return Math.max(...values) - Math.min(...values);
    };
    expect(visited).toHaveLength(4 ** iterations);
    expect(cells.size).toBe(4 ** iterations);
    expect(span(0)).toBeCloseTo(2 ** iterations - 1, 9);
    expect(span(1)).toBeCloseTo(2 ** iterations - 1, 9);
  });
});

describe("polygons", () => {
  it("outlines a leaf", () => {
    const { polygons, paths } = trace("'(4) {-f+f+f-|-f+f+f}", { angle: 60 });
    expect(paths).toEqual([]);
    expect(polygons).toHaveLength(1);
    expect(polygons[0]?.color).toBe(4);
    expectClose(
      polygons[0]?.positions,
      [
        [HALF_ROOT_3, 0.5, 0],
        [HALF_ROOT_3, 1.5, 0],
        [0, 2, 0],
        [-HALF_ROOT_3, 1.5, 0],
        [-HALF_ROOT_3, 0.5, 0],
        [0, 0, 0],
      ].flat(),
    );
  });

  it("adds vertices for F, f and . but not G", () => {
    const { polygons, paths } = trace("{G.f+F}");
    expect(paths).toEqual([]);
    expectClose(polygons[0]?.positions, [0, 1, 0, 0, 2, 0, -1, 2, 0]);
  });

  it("nests", () => {
    const { polygons } = trace("{f{+f+f+f+f}ff}");
    expect(polygons).toHaveLength(2);
    expectClose(polygons[0]?.positions, [-1, 1, 0, -1, 0, 0, 0, 0, 0, 0, 1, 0]);
    expectClose(polygons[1]?.positions, [0, 1, 0, 0, 2, 0, 0, 3, 0]);
  });

  it("can start inside a branch and end outside it", () => {
    const { polygons } = trace("[+f{.]f-f}");
    expectClose(polygons[0]?.positions, [-1, 0, 0, 0, 1, 0, 1, 1, 0]);
  });

  it("drops polygons with fewer than 3 vertices", () => {
    expect(trace("{ff}").polygons).toEqual([]);
  });
});

describe("shapes", () => {
  it("records where a shape is", () => {
    const source = "module Leaf(size)\naxiom F'!(2) Leaf(5)";
    expect(draw(source, { shapes: ["Leaf"] }).shapes).toEqual([
      {
        symbol: "Leaf",
        params: [5],
        position: [0, 1, 0],
        heading: [0, 1, 0],
        up: [0, 0, 1],
        width: 2,
        color: 1,
      },
    ]);
  });

  it("takes priority over commands", () => {
    const { paths, shapes } = trace("F", { shapes: ["F"] });
    expect(paths).toEqual([]);
    expect(shapes).toHaveLength(1);
  });
});

describe("commands", () => {
  it("ignores symbols without a command", () => {
    expect(trace("XF")).toEqual(trace("F"));
  });

  it("accepts aliases of the default commands", () => {
    const source = "module Fl\nmodule Fr\naxiom Fl+Fr";
    const commands = { Fl: defaultCommands.F, Fr: defaultCommands.F };
    expect(draw(source, { commands })).toEqual(trace("F+F"));
  });

  it("runs custom commands", () => {
    const { paths, shapes } = trace("S(4)F", {
      commands: {
        S: (turtle, [size = 1]) => {
          turtle.push();
          turtle.turn(turtle.angle);
          turtle.forward(size);
          turtle.placeShape("Bud", [size]);
          turtle.pop();
        },
      },
    });
    expectClose(paths[0]?.positions, [0, 0, 0, -4, 0, 0]);
    expectClose(paths[1]?.positions, [0, 0, 0, 0, 1, 0]);
    expect(shapes[0]).toMatchObject({ symbol: "Bud", params: [4] });
  });

  it("can read the position", () => {
    const { shapes } = trace("F(3) H +F(2) H", {
      commands: { H: (turtle) => turtle.placeShape("Height", [turtle.position[1]]) },
    });
    expect(shapes.map(({ params }) => params[0])).toEqual([3, 3]);
  });

  it("cannot change the turtle through what it reads", () => {
    const { paths, shapes } = trace("F H F", {
      commands: {
        H: (turtle) => {
          for (const vector of [turtle.position, turtle.heading, turtle.left, turtle.up]) {
            (vector as unknown as number[]).fill(9);
          }
          turtle.placeShape("H", []);
        },
      },
    });
    expect(paths[0]?.positions).toEqual([0, 0, 0, 0, 1, 0, 0, 2, 0]);
    expect(shapes[0]).toMatchObject({ position: [0, 1, 0], heading: [0, 1, 0], up: [0, 0, 1] });
  });
});

describe("rotate", () => {
  interface Frame {
    readonly heading: Vector;
    readonly left: Vector;
    readonly up: Vector;
  }

  function frameAfter(command: (turtle: Turtle) => void): Frame {
    let frame: Frame | undefined;
    trace("-(20) ^(35) /(50) R", {
      commands: {
        R: (turtle) => {
          command(turtle);
          frame = { heading: turtle.heading, left: turtle.left, up: turtle.up };
        },
      },
    });
    return frame as Frame;
  }

  function expectSameFrame(actual: Frame, expected: Frame): void {
    expectClose(actual.heading, expected.heading);
    expectClose(actual.left, expected.left);
    expectClose(actual.up, expected.up);
  }

  const dot = (a: Vector, b: Vector): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  it("is right-handed and normalizes the axis", () => {
    const { shapes } = trace("R P", {
      shapes: ["P"],
      commands: { R: (turtle) => turtle.rotate([5, 0, 0], 90) },
    });
    expectClose(shapes[0]?.heading, [0, 0, 1]);
    expectClose(shapes[0]?.up, [0, -1, 0]);
  });

  it("matches turn, pitch and roll around the axes of the turtle", () => {
    expectSameFrame(
      frameAfter((turtle) => turtle.rotate(turtle.up, 25)),
      frameAfter((turtle) => turtle.turn(25)),
    );
    expectSameFrame(
      frameAfter((turtle) => turtle.rotate(turtle.left, -25)),
      frameAfter((turtle) => turtle.pitch(25)),
    );
    expectSameFrame(
      frameAfter((turtle) => turtle.rotate(turtle.heading, -25)),
      frameAfter((turtle) => turtle.roll(25)),
    );
  });

  it("keeps the directions perpendicular and of length 1", () => {
    const { heading, left, up } = frameAfter((turtle) => {
      for (let i = 0; i < 1000; i++) turtle.rotate([1, -2, 3], 37);
    });
    for (const vector of [heading, left, up]) expect(dot(vector, vector)).toBeCloseTo(1, 9);
    expect(dot(heading, left)).toBeCloseTo(0, 9);
    expect(dot(heading, up)).toBeCloseTo(0, 9);
    expect(dot(left, up)).toBeCloseTo(0, 9);
  });

  it("does nothing around a zero axis", () => {
    expect(frameAfter((turtle) => turtle.rotate([0, 0, 0], 90))).toEqual(frameAfter(() => {}));
  });

  it("accepts a tiny axis", () => {
    expectSameFrame(
      frameAfter((turtle) => turtle.rotate([1e-310, 0, 0], 40)),
      frameAfter((turtle) => turtle.rotate([1, 0, 0], 40)),
    );
  });

  it("rejects values that are not finite", () => {
    expect(() => frameAfter((turtle) => turtle.rotate([Number.NaN, 0, 0], 1))).toThrow(ArborError);
    expect(() => frameAfter((turtle) => turtle.rotate([1, 0, 0], Infinity))).toThrow(ArborError);
  });

  it("bends towards a direction", () => {
    const commands: TurtleOptions["commands"] = {
      T: (turtle, [degrees = 5]) => {
        const [x, , z] = turtle.heading;
        turtle.rotate([z, 0, -x], degrees * Math.hypot(x, z));
      },
    };
    const heading = (word: string) =>
      trace(`${word} P`, { commands, shapes: ["P"] }).shapes[0]?.heading;
    expectClose(heading("- T(30)"), [HALF_ROOT_3, -0.5, 0]);
    expectClose(heading("& T(30)"), [0, -0.5, -HALF_ROOT_3]);
    expectClose(heading("| T(30)"), [0, -1, 0]);
  });
});

describe("interpret", () => {
  const { F, "+": left, "-": right, "[": push, "]": pop, "&": pitchDown } = defaultCommands;

  function createSvgTurtle() {
    let state = { x: 0, y: 0, dx: 0, dy: -1 };
    const saved: (typeof state)[] = [];
    const path = ["M0 0"];
    return {
      step: 10,
      angle: 90,
      path,
      forward(distance: number) {
        state.x += state.dx * distance;
        state.y += state.dy * distance;
        path.push(`L${state.x} ${state.y}`);
      },
      turn(degrees: number) {
        const { dx, dy } = state;
        const sign = Math.sign(degrees);
        state.dx = dy * sign;
        state.dy = -dx * sign;
      },
      push() {
        saved.push({ ...state });
      },
      pop() {
        state = saved.pop() ?? state;
        path.push(`M${state.x} ${state.y}`);
      },
    };
  }

  it("runs default commands on a 2D turtle", () => {
    const turtle = createSvgTurtle();
    const curve = load("axiom F+F[-F]XF").derive({ iterations: 0 });
    interpret(curve, turtle, { F, "+": left, "-": right, "[": push, "]": pop });
    expect(turtle.path.join(" ")).toBe("M0 0 L0 -10 L-10 -10 L-10 -20 M-10 -10 L-20 -10");
  });

  it("requires what the commands use", () => {
    // @ts-expect-error This turtle has no pitch.
    interpret({ modules: [] }, createSvgTurtle(), { "&": pitchDown });
  });

  it("ignores symbols named like inherited properties", () => {
    const modules = [{ symbol: "constructor", params: [] }];
    expect(() => interpret({ modules }, {}, {})).not.toThrow();
  });
});

describe("runTurtle", () => {
  it("returns data that can be cloned", () => {
    const result = trace("F[+F'P(2)]{f+f+f}F", { shapes: ["P"] });
    expect(structuredClone(result)).toEqual(result);
  });

  it.each([
    [{ step: Number.NaN }, "step must be a finite number, but is NaN."],
    [{ angle: Number.POSITIVE_INFINITY }, "angle must be a finite number, but is Infinity."],
    [{ width: Number.NaN }, "width must be a finite number, but is NaN."],
    [{ width: -1 }, "width must not be negative, but is -1."],
    [{ widthScale: 0 }, "widthScale must be more than 0, but is 0."],
  ])("rejects the options %j", (options, message) => {
    expect(() => trace("F", options)).toThrow(new ArborError(message));
  });

  it.each([
    ["{", 'A "{" is never closed.'],
    ["}", 'A "}" has no matching "{".'],
    ["!(-1)", "width must not be negative, but is -1."],
    ["'(0.5)", "color must be a whole number from 0, but is 0.5."],
  ])("rejects %s", (word, message) => {
    expect(() => trace(word)).toThrow(new ArborError(message));
  });

  it.each([
    ["[", 'A "[" is never closed.'],
    ["]", 'A "]" has no matching "[".'],
  ])("rejects an unmatched %s", (symbol, message) => {
    expect(() => runTurtle({ modules: [{ symbol, params: [] }] })).toThrow(new ArborError(message));
  });
});
