import { Cursor } from "./cursor.ts";
import { ArborError, SyntaxProblem } from "./errors.ts";
import type { EvaluationContext, Evaluator, ExpressionFunction } from "./expression.ts";
import { GrammarReader } from "./grammar.ts";
import { compileWord, LSystem, type Module, type Rule } from "./system.ts";

type Trim<S extends string> = S extends ` ${infer R}`
  ? Trim<R>
  : S extends `${infer R} `
    ? Trim<R>
    : S;
type SplitNames<S extends string> = S extends `${infer Head},${infer Tail}`
  ? Trim<Head> | SplitNames<Tail>
  : Trim<S>;

/** `"A(l, w)"` gives `"l" | "w"`. */
export type ParameterNames<Match extends string> = string extends Match
  ? string
  : Match extends `${string}(${infer Names})${infer Rest}`
    ? SplitNames<Names> | ParameterNames<Rest>
    : never;

/** `"F"` or `["F", 10]`. */
export type ModuleInput = string | readonly [symbol: string, ...params: number[]];

export interface RuleTools {
  /** Use this instead of `Math.random` to respect the seed. */
  readonly random: () => number;
  readonly constants: Readonly<Record<string, number>>;
}

export interface RuleBody<Name extends string> {
  readonly when?: string | ((params: Readonly<Record<Name, number>>, tools: RuleTools) => boolean);
  /** Relative to the other rules that match. */
  readonly weight?: number | string;
  readonly replace:
    | string
    | ((params: Readonly<Record<Name, number>>, tools: RuleTools) => readonly ModuleInput[]);
}

export interface RuleDefinition extends RuleBody<string> {
  readonly match: string;
}

export interface SystemDefinition {
  /** Parameter names by module, such as `{ Leaf: ["size"] }`. */
  readonly modules?: Readonly<Record<string, readonly string[]>>;
  /** Expressions can refer to earlier constants. */
  readonly constants?: Readonly<Record<string, number | string>>;
  /** Symbols to skip when matching context. */
  readonly ignore?: string;
  readonly axiom: string;
  /** Results of `rule`, or replacements by symbol. */
  readonly rules: readonly RuleDefinition[] | Readonly<Record<string, string>>;
  readonly functions?: Readonly<Record<string, ExpressionFunction>>;
}

/** Infers the parameter names from `match`. */
export function rule<const Match extends string>(
  match: Match,
  body: RuleBody<ParameterNames<Match>>,
): RuleDefinition {
  return { ...(body as RuleBody<string>), match };
}

/** Throws an `ArborError` if the definition is invalid. */
export function defineSystem(definition: SystemDefinition): LSystem {
  const reader = new GrammarReader(definition.functions);
  for (const [name, params] of Object.entries(definition.modules ?? {})) {
    const text = params.length > 0 ? `${name}(${params.join(", ")})` : name;
    read(text, `modules.${name}`, (cursor) => reader.declareModule(cursor));
  }
  read(definition.ignore ?? "", "ignore", (cursor) => reader.ignore(cursor));
  for (const [name, value] of Object.entries(definition.constants ?? {})) {
    if (typeof value === "number" && !Number.isFinite(value)) {
      throw new ArborError(`constants.${name}: The value is ${value}.`);
    }
    read(`${name} = ${value}`, `constants.${name}`, (cursor) => reader.declareConstants(cursor));
  }

  const constantNames = reader.constants.map(({ name }) => name);
  const axiom = read(definition.axiom, "axiom", (cursor) => reader.word(cursor, []));
  if (axiom.length === 0) throw new ArborError("axiom: The axiom is empty.");

  const rules = isList(definition.rules)
    ? definition.rules
    : Object.entries(definition.rules).map(([match, replace]) => ({ match, replace }));
  return new LSystem({
    alphabet: reader.alphabet,
    ignored: reader.ignored,
    constants: reader.constants,
    axiom: compileWord(axiom, "the axiom"),
    rules: rules.map((input) => compileRule(reader, input, constantNames)),
  });
}

const isList = <T>(value: readonly T[] | object): value is readonly T[] => Array.isArray(value);

function compileRule(
  reader: GrammarReader,
  { match, when, weight, replace }: RuleDefinition,
  constantNames: readonly string[],
): Rule {
  const label = `the rule for "${match}"`;
  const predecessor = read(match, label, (cursor) => reader.predecessor(cursor));
  const { names } = predecessor;
  const expression = (text: string): Evaluator =>
    read(text, label, (cursor) => reader.expression(cursor, names));

  const params = (context: EvaluationContext): Record<string, number> =>
    named(names, context.locals);
  const tools = ({ constants, random }: EvaluationContext): RuleTools => ({
    random,
    constants: named(constantNames, constants),
  });

  return {
    predecessor,
    label,
    condition:
      typeof when === "function"
        ? (context) => (when(params(context), tools(context)) ? 1 : 0)
        : when === undefined
          ? undefined
          : expression(when),
    weight:
      typeof weight === "number"
        ? () => weight
        : weight === undefined
          ? undefined
          : expression(weight),
    replace:
      typeof replace === "function"
        ? (context, output) => {
            const modules = replace(params(context), tools(context));
            appendInputs(modules, output, reader.alphabet, label);
          }
        : compileWord(
            read(replace, label, (cursor) => reader.word(cursor, names)),
            label,
          ),
  };
}

function named(names: readonly string[], values: readonly number[]): Record<string, number> {
  return Object.fromEntries(names.map((name, i) => [name, values[i] as number]));
}

function appendInputs(
  inputs: readonly ModuleInput[],
  output: Module[],
  alphabet: ReadonlyMap<string, readonly string[]>,
  label: string,
): void {
  let depth = 0;
  for (const input of inputs) {
    const [symbol, ...params] = typeof input === "string" ? [input] : input;
    const declared = alphabet.get(symbol);
    if (!declared && [...symbol].length !== 1) {
      throw new ArborError(`"${symbol}" in ${label} is not a declared module.`);
    }
    if (declared && declared.length !== params.length) {
      throw new ArborError(
        `"${symbol}" in ${label} is declared with ${declared.length} parameter(s), but has ${params.length}.`,
      );
    }
    if (!params.every(Number.isFinite)) {
      throw new ArborError(`A parameter of "${symbol}" in ${label} is not a finite number.`);
    }
    if (symbol === "[") depth++;
    if (symbol === "]") depth--;
    if (depth < 0) break;
    output.push({ symbol, params });
  }
  if (depth !== 0) throw new ArborError(`The brackets in ${label} do not balance.`);
}

function read<T>(text: string, where: string, parse: (cursor: Cursor) => T): T {
  const cursor = new Cursor(text);
  try {
    const result = parse(cursor);
    if (!cursor.atEnd()) cursor.fail(`Unexpected ${cursor.found()}.`);
    return result;
  } catch (error) {
    if (!(error instanceof SyntaxProblem)) throw error;
    throw new ArborError(`${where}: ${error.message} (at character ${error.start + 1})`, {
      cause: error,
    });
  }
}
