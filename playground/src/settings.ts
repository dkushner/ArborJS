export const BRANCH_BRUSHES = ["tube", "ribbon", "line"] as const;
export type BranchBrush = (typeof BRANCH_BRUSHES)[number];

/** `none` leaves a module to the turtle, and `branch` draws it like `F`. */
export const MODULE_BRUSHES = ["none", "branch", "leaf", "sphere", "box"] as const;
export type ModuleBrush = (typeof MODULE_BRUSHES)[number];

export interface ModuleLook {
  readonly brush: ModuleBrush;
  readonly color: string;
}

/** Everything that a link stores. */
export interface Project {
  readonly grammar: string;
  readonly iterations: number;
  readonly seed: number;
  readonly angle: number;
  readonly step: number;
  readonly width: number;
  readonly brush: BranchBrush;
  readonly palette: readonly string[];
  readonly constants: ReadonlyMap<string, number>;
  readonly modules: ReadonlyMap<string, ModuleLook>;
}

export const LIMITS = {
  iterations: { min: 0, max: 40 },
  seed: { min: 0, max: 999_999 },
  angle: { min: -360, max: 360 },
  step: { min: 0.01, max: 100 },
  width: { min: 0, max: 100 },
  constant: { min: -1e9, max: 1e9 },
} as const;

export const MAX_GRAMMAR_LENGTH = 20_000;
export const MAX_COLORS = 8;
const MAX_ENTRIES = 50;
const MAX_NAME_LENGTH = 40;

const DEFAULTS: Omit<Project, "grammar"> = {
  iterations: 4,
  seed: 1,
  angle: 25,
  step: 1,
  width: 0.1,
  brush: "tube",
  palette: ["#7a5230", "#4f8a3a", "#8fbf4d", "#d9a441"],
  constants: new Map(),
  modules: new Map(),
};

export function createProject(settings: Partial<Project> & Pick<Project, "grammar">): Project {
  return { ...DEFAULTS, ...settings };
}

export function clamp(value: number, { min, max }: { min: number; max: number }): number {
  return Math.min(max, Math.max(min, value));
}

/** The look of a declared module that has no setting yet. */
export function guessLook(name: string): ModuleLook {
  if (/leaf|petal/i.test(name)) return { brush: "leaf", color: "#5a9a45" };
  if (/bud|fruit|berry|seed|bloom|flower/i.test(name)) return { brush: "sphere", color: "#d9654f" };
  return { brush: "none", color: "#d9a441" };
}

export function writeProject(project: Project): object {
  return { ...project, constants: [...project.constants], modules: [...project.modules] };
}

/** Trusts nothing about the input. Throws only if there is no grammar to show. */
export function readProject(input: unknown): Project {
  const fields = isRecord(input) ? input : {};
  const { grammar, brush, palette } = fields;
  if (typeof grammar !== "string" || grammar.length > MAX_GRAMMAR_LENGTH) {
    throw new TypeError("The grammar is missing or too long.");
  }
  const number = (name: "iterations" | "seed" | "angle" | "step" | "width"): number =>
    readNumber(fields[name], LIMITS[name]) ?? DEFAULTS[name];
  const colors = Array.isArray(palette) ? palette.slice(0, MAX_COLORS).filter(isColor) : [];
  return {
    grammar,
    iterations: Math.round(number("iterations")),
    seed: Math.round(number("seed")),
    angle: number("angle"),
    step: number("step"),
    width: number("width"),
    brush: BRANCH_BRUSHES.find((name) => name === brush) ?? DEFAULTS.brush,
    palette: colors.length > 0 ? colors : DEFAULTS.palette,
    constants: readEntries(fields.constants, (value) => readNumber(value, LIMITS.constant)),
    modules: readEntries(fields.modules, readLook),
  };
}

function readLook(input: unknown): ModuleLook | undefined {
  if (!isRecord(input) || !isColor(input.color)) return undefined;
  const brush = MODULE_BRUSHES.find((name) => name === input.brush);
  return brush && { brush, color: input.color };
}

function readNumber(input: unknown, limits: { min: number; max: number }): number | undefined {
  return typeof input === "number" && Number.isFinite(input) ? clamp(input, limits) : undefined;
}

function readEntries<T>(
  input: unknown,
  readValue: (value: unknown) => T | undefined,
): ReadonlyMap<string, T> {
  const entries = new Map<string, T>();
  if (!Array.isArray(input)) return entries;
  for (const entry of input.slice(0, MAX_ENTRIES)) {
    if (!Array.isArray(entry)) continue;
    const [name, rawValue] = entry as unknown[];
    const value = readValue(rawValue);
    if (typeof name !== "string" || name.length > MAX_NAME_LENGTH || value === undefined) continue;
    entries.set(name, value);
  }
  return entries;
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input);
}

export function isColor(input: unknown): input is string {
  return typeof input === "string" && /^#[0-9a-f]{6}$/i.test(input);
}
