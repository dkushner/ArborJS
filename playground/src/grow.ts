import {
  ArborError,
  type Derivation,
  type Diagnostic,
  defaultCommands,
  LimitError,
  type LSystem,
  parse,
  runTurtle,
} from "arborjs";
import {
  boxBrush,
  createPalette,
  leafBrush,
  lineBrush,
  type PathBrush,
  render,
  ribbonBrush,
  type ShapeBrush,
  sphereBrush,
  tubeBrush,
} from "arborjs/three";
import { Box3, type Group, Vector3 } from "three";
import { type Bounds, type Part, packScene, readBounds, transferList } from "./scene-data.ts";
import { type BranchBrush, guessLook, LIMITS, type ModuleBrush, type Project } from "./settings.ts";

export const MAX_MODULES = 250_000;
/** Counts the modules of all remembered iterations together. */
const MAX_REMEMBERED = 1_000_000;
/** Thinner branches, compared with the whole plant, can be less than a pixel wide. */
const THIN = 1 / 800;

export interface GrowRequest {
  readonly id: number;
  readonly project: Project;
  /** Can be earlier than the last iteration of the project. */
  readonly iteration: number;
}

export interface ConstantInfo {
  readonly name: string;
  readonly value: number;
  /** Whether it is defined from other constants. */
  readonly isDerived: boolean;
}

export type GrowMessage = { readonly id: number } & (
  | {
      readonly type: "parsed";
      readonly diagnostics: readonly Diagnostic[];
      readonly constants: readonly ConstantInfo[];
      readonly modules: readonly string[];
    }
  | { readonly type: "progress"; readonly iteration: number }
  | {
      readonly type: "grown";
      readonly iteration: number;
      readonly isLimited: boolean;
      readonly symbols: number;
      readonly bounds: Bounds | undefined;
      readonly parts: readonly Part[];
    }
  | {
      readonly type: "failed";
      readonly reason: "grammar" | "turtle" | "stopped";
      readonly message: string;
    }
);

type Send = (message: GrowMessage, transfer: ArrayBuffer[]) => void;

const BRANCHES: Readonly<Record<BranchBrush, () => PathBrush>> = {
  tube: tubeBrush,
  ribbon: ribbonBrush,
  line: lineBrush,
};

const SHAPES: Readonly<Partial<Record<ModuleBrush, () => ShapeBrush>>> = {
  leaf: leafBrush,
  sphere: sphereBrush,
  box: boxBrush,
};

/** Remembers the iterations of the last grammar, so stepping through them is cheap. */
export class Grower {
  readonly #send: Send;
  readonly #maxModules: number;
  readonly #maxRemembered: number;
  #grammar: string | undefined;
  #parsed: ReturnType<typeof parse> | undefined;
  #growth: Growth | undefined;

  constructor(send: Send, maxModules = MAX_MODULES, maxRemembered = MAX_REMEMBERED) {
    this.#send = send;
    this.#maxModules = maxModules;
    this.#maxRemembered = maxRemembered;
  }

  handle({ id, project, iteration }: GrowRequest): void {
    if (this.#grammar !== project.grammar || !this.#parsed) {
      this.#grammar = project.grammar;
      this.#parsed = parse(project.grammar);
      this.#growth = undefined;
    }
    const { system, diagnostics } = this.#parsed;
    this.#send(
      {
        id,
        type: "parsed",
        diagnostics,
        constants: system ? describeConstants(system) : [],
        modules: system ? [...system.alphabet.keys()] : [],
      },
      [],
    );
    if (!system) {
      const message = "The grammar has errors.";
      this.#send({ id, type: "failed", reason: "grammar", message }, []);
      return;
    }
    try {
      this.#grow(id, system, project, iteration);
    } catch (error) {
      if (!(error instanceof ArborError)) throw error;
      this.#send({ id, type: "failed", reason: "turtle", message: error.message }, []);
    }
  }

  #grow(id: number, system: LSystem, project: Project, iteration: number): void {
    const constants = [...project.constants].filter(
      ([name]) => system.constants.has(name) && !system.derivedConstants.has(name),
    );
    const key = JSON.stringify([project.seed, constants]);
    if (this.#growth?.key !== key) {
      const options = {
        iterations: LIMITS.iterations.max,
        seed: project.seed,
        maxModules: this.#maxModules,
        constants: Object.fromEntries(constants),
      };
      this.#growth = new Growth(key, () => system.steps(options), this.#maxRemembered);
    }
    const derivation = this.#growth.reach(iteration, (next) =>
      this.#send({ id, type: "progress", iteration: next }, []),
    );
    const scene = draw(derivation, system, project);
    const bounds = readBounds(new Box3().setFromObject(scene));
    if (bounds && ![...bounds.min, ...bounds.max].every(Number.isFinite)) {
      throw new ArborError("This plant is too large to draw.");
    }
    const parts = packScene(scene);
    this.#send(
      {
        id,
        type: "grown",
        iteration: derivation.iteration,
        isLimited: derivation.iteration < iteration,
        symbols: derivation.modules.length,
        bounds,
        parts,
      },
      transferList(parts),
    );
  }
}

/** Derives iterations when they are asked for, and remembers as many as fit in the memory. */
class Growth {
  readonly key: string;
  readonly #createSteps: () => Iterator<Derivation, void>;
  readonly #maxRemembered: number;
  readonly #remembered = new Map<number, Derivation>();
  #steps: Iterator<Derivation, void>;
  #next = 0;
  #last = Number.POSITIVE_INFINITY;

  constructor(key: string, createSteps: () => Iterator<Derivation, void>, maxRemembered: number) {
    this.key = key;
    this.#createSteps = createSteps;
    this.#maxRemembered = maxRemembered;
    this.#steps = createSteps();
  }

  /** Returns the last iteration that fits if the limit comes first. */
  reach(iteration: number, onStep: (iteration: number) => void): Derivation {
    const wanted = Math.min(iteration, this.#last);
    const known = this.#remembered.get(wanted);
    if (known) return known;
    if (this.#next > wanted) {
      this.#steps = this.#createSteps();
      this.#next = 0;
    }
    while (this.#next <= wanted) {
      onStep(this.#next);
      try {
        const step = this.#steps.next();
        if (step.done) throw new Error("The derivation ended too early.");
        this.#remember(step.value, wanted);
        this.#next++;
      } catch (error) {
        if (!(error instanceof LimitError) || this.#next === 0) throw error;
        this.#last = this.#next - 1;
        return this.reach(this.#last, onStep);
      }
    }
    return this.#remembered.get(wanted) as Derivation;
  }

  /** Drops the iterations that are farthest from the wanted one, but never that one. */
  #remember(derivation: Derivation, wanted: number): void {
    this.#remembered.set(derivation.iteration, derivation);
    const farthestFirst = [...this.#remembered.values()].sort(
      (a, b) => Math.abs(b.iteration - wanted) - Math.abs(a.iteration - wanted),
    );
    let total = farthestFirst.reduce((sum, { modules }) => sum + modules.length, 0);
    for (const { iteration, modules } of farthestFirst) {
      if (total <= this.#maxRemembered || iteration === wanted) return;
      this.#remembered.delete(iteration);
      total -= modules.length;
    }
  }
}

function describeConstants(system: LSystem): ConstantInfo[] {
  return [...system.constants].map(([name, value]) => ({
    name,
    value,
    isDerived: system.derivedConstants.has(name),
  }));
}

function draw(derivation: Derivation, system: LSystem, project: Project): Group {
  const looks = [...system.alphabet.keys()].map(
    (name) => [name, project.modules.get(name) ?? guessLook(name)] as const,
  );
  const shapes = looks.flatMap(([name, { brush, color }]): [string, ShapeBrush][] => {
    const createBrush = SHAPES[brush];
    if (!createBrush) return [];
    const drawShapes = createBrush();
    const palette = createPalette([color]);
    return [[name, (found) => drawShapes(found, palette)]];
  });
  const branches = looks.filter(([, { brush }]) => brush === "branch");
  const result = runTurtle(derivation, {
    angle: project.angle,
    step: project.step,
    width: project.width,
    shapes: shapes.map(([name]) => name),
    commands: Object.fromEntries(branches.map(([name]) => [name, defaultCommands.F])),
  });
  const plant = render(result, {
    brush: BRANCHES[project.brush](),
    shapes: Object.fromEntries(shapes),
    palette: project.palette,
  });
  const size = new Box3().setFromObject(plant).getSize(new Vector3()).length();
  const thinPaths = result.paths.filter((path) =>
    path.widths.every((width) => width < size * THIN),
  );
  if (project.brush !== "line" && thinPaths.length > 0) {
    // Lines never get too thin to see. From close up they are hidden inside the tubes.
    plant.add(lineBrush()(thinPaths, createPalette(project.palette)));
  }
  return plant;
}
