import { ArborError } from "./errors.ts";
import type { Module } from "./system.ts";

export type Vector = readonly [x: number, y: number, z: number];

/** Connected segments, stored flat to stay compact. */
export interface Path {
  /** The x, y and z of each point. There is one more point than there are segments. */
  readonly positions: number[];
  readonly widths: number[];
  readonly colors: number[];
  /** The x, y and z of the up vector of each segment. */
  readonly normals: number[];
}

export interface Polygon {
  /** The x, y and z of each vertex. */
  readonly positions: number[];
  readonly color: number;
}

export interface Shape {
  readonly symbol: string;
  readonly params: readonly number[];
  readonly position: Vector;
  readonly heading: Vector;
  readonly up: Vector;
  readonly width: number;
  readonly color: number;
}

export interface TurtleResult {
  readonly paths: Path[];
  readonly polygons: Polygon[];
  readonly shapes: Shape[];
}

export interface TurtleOptions {
  /** Defaults to 1. */
  readonly step?: number;
  /** In degrees. Defaults to 90. */
  readonly angle?: number;
  /** Defaults to 0.1. */
  readonly width?: number;
  /** The factor that `!` applies to the width. Defaults to 0.7. */
  readonly widthScale?: number;
  /** Symbols to record as shapes instead of running their commands. */
  readonly shapes?: readonly string[];
  /** Added to `defaultCommands`, replacing those with the same symbol. */
  readonly commands?: Readonly<Record<string, TurtleCommand>>;
}

export type TurtleCommand<T = Turtle> = (turtle: T, params: readonly number[]) => void;

/** Angles are in degrees. */
export interface Turtle {
  readonly step: number;
  readonly angle: number;
  readonly widthScale: number;
  readonly position: Vector;
  /** A unit vector, like `left` and `up`. */
  readonly heading: Vector;
  readonly left: Vector;
  readonly up: Vector;
  width: number;
  /** An index from 0. */
  color: number;
  /** Draws a segment, or adds a vertex inside a polygon. */
  forward(distance: number): void;
  /** Moves without drawing or adding a vertex. */
  move(distance: number): void;
  /** Positive is left. */
  turn(degrees: number): void;
  /** Positive is up. */
  pitch(degrees: number): void;
  /** Positive is left. */
  roll(degrees: number): void;
  /** Turns right-handed around an axis in space. Does nothing if the axis is zero. */
  rotate(axis: Vector, degrees: number): void;
  /** Rolls until left is horizontal, unless the heading is vertical. */
  level(): void;
  push(): void;
  pop(): void;
  beginPolygon(): void;
  /** Does nothing outside a polygon. */
  addVertex(): void;
  endPolygon(): void;
  placeShape(symbol: string, params: readonly number[]): void;
}

type Uses<Member extends keyof Turtle> = TurtleCommand<Pick<Turtle, Member>>;

/** Each command lists what it uses, so a custom turtle only needs those members. */
export type DefaultCommands = {
  readonly F: Uses<"step" | "forward">;
  readonly f: Uses<"step" | "move" | "addVertex">;
  readonly G: Uses<"step" | "move">;
  readonly "+": Uses<"angle" | "turn">;
  readonly "-": Uses<"angle" | "turn">;
  readonly "&": Uses<"angle" | "pitch">;
  readonly "^": Uses<"angle" | "pitch">;
  readonly "\\": Uses<"angle" | "roll">;
  readonly "/": Uses<"angle" | "roll">;
  readonly "|": Uses<"turn">;
  readonly $: Uses<"level">;
  readonly "!": Uses<"width" | "widthScale">;
  readonly "#": Uses<"width" | "widthScale">;
  readonly "'": Uses<"color">;
  readonly "[": Uses<"push">;
  readonly "]": Uses<"pop">;
  readonly "{": Uses<"beginPolygon">;
  readonly ".": Uses<"addVertex">;
  readonly "}": Uses<"endPolygon">;
};

export const defaultCommands: DefaultCommands = {
  F: (turtle, [distance = turtle.step]) => turtle.forward(distance),
  f: (turtle, [distance = turtle.step]) => {
    turtle.move(distance);
    turtle.addVertex();
  },
  G: (turtle, [distance = turtle.step]) => turtle.move(distance),
  "+": (turtle, [degrees = turtle.angle]) => turtle.turn(degrees),
  "-": (turtle, [degrees = turtle.angle]) => turtle.turn(-degrees),
  "&": (turtle, [degrees = turtle.angle]) => turtle.pitch(-degrees),
  "^": (turtle, [degrees = turtle.angle]) => turtle.pitch(degrees),
  "\\": (turtle, [degrees = turtle.angle]) => turtle.roll(degrees),
  "/": (turtle, [degrees = turtle.angle]) => turtle.roll(-degrees),
  "|": (turtle) => turtle.turn(180),
  $: (turtle) => turtle.level(),
  "!": (turtle, [width = turtle.width * turtle.widthScale]) => {
    turtle.width = width;
  },
  "#": (turtle, [width = turtle.width / turtle.widthScale]) => {
    turtle.width = width;
  },
  "'": (turtle, [color = turtle.color + 1]) => {
    turtle.color = color;
  },
  "[": (turtle) => turtle.push(),
  "]": (turtle) => turtle.pop(),
  "{": (turtle) => turtle.beginPolygon(),
  ".": (turtle) => turtle.addVertex(),
  "}": (turtle) => turtle.endPolygon(),
};

/** Starts at the origin, heading along +Y with +Z up. The result is plain data. */
export function runTurtle(
  derivation: { readonly modules: readonly Module[] },
  options: TurtleOptions = {},
): TurtleResult {
  const recorder = new Recorder(options);
  const shapes = (options.shapes ?? []).map((symbol): [string, TurtleCommand] => [
    symbol,
    (turtle, params) => turtle.placeShape(symbol, params),
  ]);
  interpret(derivation, recorder, {
    ...defaultCommands,
    ...options.commands,
    ...Object.fromEntries(shapes),
  });
  return recorder.finish();
}

/** Runs commands on any object, such as a turtle for a canvas or a hex grid. */
export function interpret<T>(
  derivation: { readonly modules: readonly Module[] },
  turtle: T,
  commands: Readonly<Record<string, TurtleCommand<NoInfer<T>>>>,
): void {
  const bySymbol = new Map(Object.entries(commands));
  for (const { symbol, params } of derivation.modules) bySymbol.get(symbol)?.(turtle, params);
}

interface State {
  position: Vector;
  heading: Vector;
  left: Vector;
  up: Vector;
  width: number;
  color: number;
  path: Path | undefined;
}

class Recorder implements Turtle {
  readonly step: number;
  readonly angle: number;
  readonly widthScale: number;
  readonly #result: TurtleResult = { paths: [], polygons: [], shapes: [] };
  readonly #saved: State[] = [];
  /** Separate from the saved states because a polygon can span branches. */
  readonly #openPolygons: Polygon[] = [];
  #state: State = {
    position: [0, 0, 0],
    heading: [0, 1, 0],
    left: [-1, 0, 0],
    up: [0, 0, 1],
    width: 0,
    color: 0,
    path: undefined,
  };

  constructor({ step = 1, angle = 90, width = 0.1, widthScale = 0.7 }: TurtleOptions) {
    this.step = finite(step, "step");
    this.angle = finite(angle, "angle");
    this.widthScale = finite(widthScale, "widthScale");
    if (widthScale <= 0) {
      throw new ArborError(`widthScale must be more than 0, but is ${widthScale}.`);
    }
    this.width = width;
  }

  get position(): Vector {
    return [...this.#state.position];
  }

  get heading(): Vector {
    return [...this.#state.heading];
  }

  get left(): Vector {
    return [...this.#state.left];
  }

  get up(): Vector {
    return [...this.#state.up];
  }

  get width(): number {
    return this.#state.width;
  }

  set width(width: number) {
    if (finite(width, "width") < 0) {
      throw new ArborError(`width must not be negative, but is ${width}.`);
    }
    this.#state.width = width;
  }

  get color(): number {
    return this.#state.color;
  }

  set color(color: number) {
    if (!Number.isInteger(color) || color < 0) {
      throw new ArborError(`color must be a whole number from 0, but is ${color}.`);
    }
    this.#state.color = color;
  }

  forward(distance: number): void {
    if (this.#openPolygons.length > 0) {
      this.move(distance);
      this.addVertex();
      return;
    }
    const state = this.#state;
    const path = state.path ?? this.#startPath();
    this.move(distance);
    path.positions.push(...state.position);
    path.widths.push(state.width);
    path.colors.push(state.color);
    path.normals.push(...state.up);
    state.path = path;
  }

  move(distance: number): void {
    const state = this.#state;
    state.position = combine(state.position, 1, state.heading, finite(distance, "distance"));
    state.path = undefined;
  }

  turn(degrees: number): void {
    const state = this.#state;
    [state.heading, state.left] = turnTowards(state.heading, state.left, degrees);
  }

  pitch(degrees: number): void {
    const state = this.#state;
    [state.heading, state.up] = turnTowards(state.heading, state.up, degrees);
  }

  roll(degrees: number): void {
    const state = this.#state;
    [state.up, state.left] = turnTowards(state.up, state.left, degrees);
  }

  rotate(axis: Vector, degrees: number): void {
    const length = finite(Math.hypot(...axis), "axis length");
    const radians = toRadians(degrees);
    if (length === 0) return;
    const unit: Vector = [axis[0] / length, axis[1] / length, axis[2] / length];
    const state = this.#state;
    state.heading = rotateAround(state.heading, unit, radians);
    state.left = rotateAround(state.left, unit, radians);
    state.up = rotateAround(state.up, unit, radians);
  }

  level(): void {
    const state = this.#state;
    const [x, y, z] = state.heading;
    const horizontal = Math.hypot(x, z);
    if (horizontal < VERTICAL_TOLERANCE) return;
    state.left = [z / horizontal, 0, -x / horizontal];
    state.up = [(-x * y) / horizontal, horizontal, (-y * z) / horizontal];
  }

  push(): void {
    this.#saved.push({ ...this.#state });
    this.#state.path = undefined;
  }

  pop(): void {
    const saved = this.#saved.pop();
    if (!saved) throw new ArborError('A "]" has no matching "[".');
    this.#state = saved;
  }

  beginPolygon(): void {
    this.#openPolygons.push({ positions: [], color: this.color });
  }

  addVertex(): void {
    this.#openPolygons.at(-1)?.positions.push(...this.#state.position);
  }

  endPolygon(): void {
    const polygon = this.#openPolygons.pop();
    if (!polygon) throw new ArborError('A "}" has no matching "{".');
    if (polygon.positions.length >= 9) this.#result.polygons.push(polygon);
  }

  placeShape(symbol: string, params: readonly number[]): void {
    const { position, heading, up, width, color } = this.#state;
    this.#result.shapes.push({ symbol, params, position, heading, up, width, color });
  }

  finish(): TurtleResult {
    if (this.#saved.length > 0) throw new ArborError('A "[" is never closed.');
    if (this.#openPolygons.length > 0) throw new ArborError('A "{" is never closed.');
    return this.#result;
  }

  #startPath(): Path {
    const path = { positions: [...this.#state.position], widths: [], colors: [], normals: [] };
    this.#result.paths.push(path);
    return path;
  }
}

const VERTICAL_TOLERANCE = 1e-9;

function finite(value: number, name: string): number {
  if (!Number.isFinite(value)) {
    throw new ArborError(`${name} must be a finite number, but is ${value}.`);
  }
  return value;
}

function toRadians(degrees: number): number {
  return (finite(degrees, "angle") * Math.PI) / 180;
}

function combine(a: Vector, aScale: number, b: Vector, bScale: number): Vector {
  return [
    a[0] * aScale + b[0] * bScale,
    a[1] * aScale + b[1] * bScale,
    a[2] * aScale + b[2] * bScale,
  ];
}

/** Turns `from` towards `to`, and `to` away from `from`. */
function turnTowards(from: Vector, to: Vector, degrees: number): [from: Vector, to: Vector] {
  const radians = toRadians(degrees);
  const cosine = Math.cos(radians);
  const sine = Math.sin(radians);
  return [combine(from, cosine, to, sine), combine(to, cosine, from, -sine)];
}

/** Rodrigues' rotation formula. */
function rotateAround(vector: Vector, axis: Vector, radians: number): Vector {
  const [x, y, z] = vector;
  const [ax, ay, az] = axis;
  const cosine = Math.cos(radians);
  const along = (ax * x + ay * y + az * z) * (1 - cosine);
  const cross: Vector = [ay * z - az * y, az * x - ax * z, ax * y - ay * x];
  return combine(combine(vector, cosine, cross, Math.sin(radians)), 1, axis, along);
}
