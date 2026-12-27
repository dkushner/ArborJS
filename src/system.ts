import { ArborError, LimitError } from "./errors.ts";
import type { EvaluationContext, Evaluator } from "./expression.ts";
import type {
  Constant,
  ContextPattern,
  ModulePattern,
  ModuleTemplate,
  Predecessor,
} from "./grammar.ts";
import { createRandom } from "./random.ts";

export interface Module {
  readonly symbol: string;
  readonly params: readonly number[];
}

export interface Derivation {
  readonly iteration: number;
  readonly modules: readonly Module[];
}

export interface DeriveOptions {
  readonly iterations: number;
  /** An integer that defaults to 1. */
  readonly seed?: number;
  /** Defaults to 1,000,000. */
  readonly maxModules?: number;
  /** Overrides constants and anything defined from them. */
  readonly constants?: Readonly<Record<string, number>>;
}

export interface Rule {
  readonly predecessor: Predecessor;
  readonly condition: Evaluator | undefined;
  readonly weight: Evaluator | undefined;
  readonly replace: (context: EvaluationContext, output: Module[]) => void;
  readonly label: string;
}

export interface SystemParts {
  readonly alphabet: ReadonlyMap<string, readonly string[]>;
  readonly ignored: ReadonlySet<string>;
  readonly constants: readonly Constant[];
  readonly axiom: (context: EvaluationContext, output: Module[]) => void;
  readonly rules: readonly Rule[];
}

/** Create one with `parse` or `defineSystem`. */
export class LSystem {
  /** Declared modules and their parameter names. */
  readonly alphabet: ReadonlyMap<string, readonly string[]>;
  /** Constants and their default values. */
  readonly constants: ReadonlyMap<string, number>;
  /** Names of the constants that are defined from others. */
  readonly derivedConstants: ReadonlySet<string>;
  readonly #parts: SystemParts;
  readonly #rules = new Map<string, Rule[]>();
  readonly #usesContext: boolean;

  constructor(parts: SystemParts) {
    this.#parts = parts;
    this.alphabet = parts.alphabet;
    const values = this.#evaluateConstants({});
    this.constants = new Map(parts.constants.map(({ name }, i) => [name, values[i] as number]));
    this.derivedConstants = new Set(
      parts.constants.filter(({ isDerived }) => isDerived).map(({ name }) => name),
    );

    const contextual = parts.rules.filter(hasContext);
    this.#usesContext = contextual.length > 0;
    for (const rule of [...contextual, ...parts.rules.filter((rule) => !hasContext(rule))]) {
      const { symbol } = rule.predecessor.strict;
      const existing = this.#rules.get(symbol);
      if (existing) existing.push(rule);
      else this.#rules.set(symbol, [rule]);
    }
  }

  derive(options: DeriveOptions): Derivation {
    let last: Derivation | undefined;
    for (const state of this.steps(options)) last = state;
    return last as Derivation;
  }

  /** Yields the axiom and then each iteration. */
  *steps(options: DeriveOptions): Generator<Derivation, void, undefined> {
    const { iterations, seed = 1, maxModules = 1_000_000 } = options;
    if (!Number.isInteger(iterations) || iterations < 0) {
      throw new ArborError(`iterations must be a whole number from 0, but is ${iterations}.`);
    }
    if (!Number.isInteger(seed)) throw new ArborError(`seed must be an integer, but is ${seed}.`);
    if (!(maxModules > 0)) {
      throw new ArborError(`maxModules must be more than 0, but is ${maxModules}.`);
    }

    const context: EvaluationContext = {
      constants: this.#evaluateConstants(options.constants ?? {}),
      locals: [],
      random: createRandom(seed),
    };
    let modules: Module[] = [];
    this.#parts.axiom(context, modules);
    if (modules.length > maxModules) throw new LimitError(0, maxModules);
    yield { iteration: 0, modules };

    for (let iteration = 1; iteration <= iterations; iteration++) {
      modules = this.#rewrite(modules, context, iteration, maxModules);
      yield { iteration, modules };
    }
  }

  #rewrite(
    modules: readonly Module[],
    context: EvaluationContext,
    iteration: number,
    maxModules: number,
  ): Module[] {
    const matcher = this.#usesContext ? new Matcher(modules, this.#parts.ignored) : undefined;
    const output: Module[] = [];
    for (const [index, module] of modules.entries()) {
      const rules = this.#rules.get(module.symbol);
      const rule = rules && selectRule(rules, module, index, matcher, context);
      if (rule) rule.replace(context, output);
      else output.push(module);
      if (output.length > maxModules) throw new LimitError(iteration, maxModules);
    }
    return output;
  }

  #evaluateConstants(overrides: Readonly<Record<string, number>>): number[] {
    const { constants } = this.#parts;
    for (const name of Object.keys(overrides)) {
      if (!constants.some((constant) => constant.name === name)) {
        throw new ArborError(`There is no constant named "${name}".`);
      }
    }
    const values: number[] = [];
    const context: EvaluationContext = { constants: values, locals: [], random: () => 0 };
    for (const { name, evaluate } of constants) {
      const value = Object.hasOwn(overrides, name) ? overrides[name] : evaluate(context);
      values.push(finite(value as number, `The constant "${name}"`));
    }
    return values;
  }
}

function hasContext({ predecessor }: Rule): boolean {
  return predecessor.left.length > 0 || predecessor.right.length > 0;
}

function finite(value: number, what: string): number {
  if (!Number.isFinite(value)) throw new ArborError(`${what} evaluates to ${value}.`);
  return value;
}

/** Binds the parameters into `context.locals` as it goes. */
function matches(
  rule: Rule,
  module: Module,
  index: number,
  matcher: Matcher | undefined,
  context: EvaluationContext,
): boolean {
  const { left, strict, right } = rule.predecessor;
  if (module.params.length !== strict.arity) return false;
  bind(strict, module, context.locals);
  if (matcher) {
    if (left.length > 0 && !matcher.before(left, index, context.locals)) return false;
    if (right.length > 0 && !matcher.after(right, index + 1, context.locals)) return false;
  }
  if (!rule.condition) return true;
  return finite(rule.condition(context), `The condition of ${rule.label}`) !== 0;
}

/** Context beats no context. Then the first match wins, or a weighted draw if it has a weight. */
function selectRule(
  rules: readonly Rule[],
  module: Module,
  index: number,
  matcher: Matcher | undefined,
  context: EvaluationContext,
): Rule | undefined {
  const candidates: { rule: Rule; weight: number }[] = [];
  let total = 0;
  for (const rule of rules) {
    const [first] = candidates;
    if (first && hasContext(first.rule) !== hasContext(rule)) break;
    if (first && !rule.weight) continue;
    if (!matches(rule, module, index, matcher, context)) continue;
    if (!rule.weight) return rule;

    const weight = finite(rule.weight(context), `The weight of ${rule.label}`);
    if (weight < 0) throw new ArborError(`The weight of ${rule.label} is negative: ${weight}.`);
    if (weight === 0) continue;
    candidates.push({ rule, weight });
    total += weight;
  }

  if (candidates.length === 0) return undefined;
  let remaining = context.random() * total;
  const chosen =
    candidates.find(({ weight }) => {
      remaining -= weight;
      return remaining < 0;
    }) ?? candidates.at(-1);
  if (!chosen) return undefined;
  rebind(chosen.rule, module, index, matcher, context.locals);
  return chosen.rule;
}

/** Later candidates overwrite the parameters of the chosen rule. */
function rebind(
  { predecessor }: Rule,
  module: Module,
  index: number,
  matcher: Matcher | undefined,
  locals: number[],
): void {
  bind(predecessor.strict, module, locals);
  matcher?.before(predecessor.left, index, locals);
  matcher?.after(predecessor.right, index + 1, locals);
}

function bind(pattern: ModulePattern, module: Module, locals: number[]): void {
  for (let i = 0; i < pattern.arity; i++) {
    locals[pattern.firstSlot + i] = module.params[i] as number;
  }
}

class Matcher {
  readonly #modules: readonly Module[];
  readonly #ignored: ReadonlySet<string>;
  /** The index of the matching bracket. */
  readonly #partner: Int32Array;

  constructor(modules: readonly Module[], ignored: ReadonlySet<string>) {
    this.#modules = modules;
    this.#ignored = ignored;
    this.#partner = new Int32Array(modules.length);
    const open: number[] = [];
    for (const [index, { symbol }] of modules.entries()) {
      if (symbol === "[") {
        open.push(index);
      } else if (symbol === "]") {
        const start = open.pop() as number;
        this.#partner[start] = index;
        this.#partner[index] = start;
      }
    }
  }

  /** Matches towards the root. */
  before(patterns: readonly ModulePattern[], index: number, locals: number[]): boolean {
    let position = index - 1;
    for (const pattern of patterns.toReversed()) {
      let module = this.#modules[position];
      while (module && (isBracket(module) || this.#ignored.has(module.symbol))) {
        position = module.symbol === "]" ? this.#at(position) - 1 : position - 1;
        module = this.#modules[position];
      }
      if (!module || !fits(pattern, module)) return false;
      bind(pattern, module, locals);
      position--;
    }
    return true;
  }

  /** Matches away from the root, skipping branches the pattern omits. */
  after(patterns: readonly ContextPattern[], start: number, locals: number[]): boolean {
    let position = start;
    for (const pattern of patterns) {
      if ("branch" in pattern) {
        position = this.#skipIgnored(position);
        while (
          this.#modules[position]?.symbol === "[" &&
          !this.after(pattern.branch, position + 1, locals)
        ) {
          position = this.#skipIgnored(this.#at(position) + 1);
        }
        if (this.#modules[position]?.symbol !== "[") return false;
        position = this.#at(position) + 1;
        continue;
      }

      position = this.#skipIgnored(position);
      while (this.#modules[position]?.symbol === "[") {
        position = this.#skipIgnored(this.#at(position) + 1);
      }
      const module = this.#modules[position];
      if (!module || !fits(pattern, module)) return false;
      bind(pattern, module, locals);
      position++;
    }
    return true;
  }

  #at(bracket: number): number {
    return this.#partner[bracket] as number;
  }

  #skipIgnored(start: number): number {
    let position = start;
    for (;;) {
      const module = this.#modules[position];
      if (!module || !this.#ignored.has(module.symbol)) return position;
      position++;
    }
  }
}

const isBracket = ({ symbol }: Module): boolean => symbol === "[" || symbol === "]";

const fits = (pattern: ModulePattern, module: Module): boolean =>
  module.symbol === pattern.symbol && module.params.length === pattern.arity;

export function compileWord(
  templates: readonly ModuleTemplate[],
  label: string,
): (context: EvaluationContext, output: Module[]) => void {
  const parts = templates.map(({ symbol, params }) =>
    params.length === 0 ? Object.freeze({ symbol, params: [] }) : { symbol, evaluators: params },
  );
  return (context, output) => {
    for (const part of parts) {
      if ("params" in part) {
        output.push(part);
        continue;
      }
      const { symbol, evaluators } = part;
      const params = evaluators.map((evaluate) =>
        finite(evaluate(context), `A parameter of "${symbol}" in ${label}`),
      );
      output.push({ symbol, params });
    }
  };
}

/** Writes modules as grammar text. */
export function formatModules(modules: readonly Module[]): string {
  return modules
    .map(({ symbol, params }) => (params.length > 0 ? `${symbol}(${params.join(",")})` : symbol))
    .join("");
}
