import type { Cursor } from "./cursor.ts";

export type ExpressionFunction = (...args: number[]) => number;

export interface EvaluationContext {
  constants: number[];
  locals: number[];
  random: () => number;
}

export type Evaluator = (context: EvaluationContext) => number;

/** Maps each name to its slot in the context. */
export interface Scope {
  readonly constants: ReadonlyMap<string, number>;
  readonly locals: ReadonlyMap<string, number>;
  readonly functions: Readonly<Record<string, ExpressionFunction>>;
  readonly allowRandom: boolean;
  readonly onConstant?: () => void;
}

const DEGREES = 180 / Math.PI;

interface Builtin {
  readonly minimum: number;
  readonly maximum: number;
  readonly apply: ExpressionFunction;
}

const unary = (apply: (x: number) => number): Builtin => ({ minimum: 1, maximum: 1, apply });

/** Angles are in degrees. */
const BUILTINS: ReadonlyMap<string, Builtin> = new Map([
  ["abs", unary(Math.abs)],
  ["ceil", unary(Math.ceil)],
  ["exp", unary(Math.exp)],
  ["floor", unary(Math.floor)],
  ["log", unary(Math.log)],
  ["round", unary(Math.round)],
  ["sign", unary(Math.sign)],
  ["sqrt", unary(Math.sqrt)],
  ["sin", unary((x) => Math.sin(x / DEGREES))],
  ["cos", unary((x) => Math.cos(x / DEGREES))],
  ["tan", unary((x) => Math.tan(x / DEGREES))],
  ["asin", unary((x) => Math.asin(x) * DEGREES)],
  ["acos", unary((x) => Math.acos(x) * DEGREES)],
  ["atan", unary((x) => Math.atan(x) * DEGREES)],
  ["atan2", { minimum: 2, maximum: 2, apply: (y, x) => Math.atan2(y ?? 0, x ?? 0) * DEGREES }],
  ["min", { minimum: 1, maximum: Number.POSITIVE_INFINITY, apply: Math.min }],
  ["max", { minimum: 1, maximum: Number.POSITIVE_INFINITY, apply: Math.max }],
]);

interface Operator {
  readonly token: string;
  readonly precedence: number;
  readonly build: (left: Evaluator, right: Evaluator) => Evaluator;
}

const truth = (value: boolean): number => (value ? 1 : 0);

const equal: Operator["build"] = (a, b) => (c) => truth(a(c) === b(c));

/** Longer tokens come before their own prefixes. */
const OPERATORS: readonly Operator[] = [
  { token: "||", precedence: 1, build: (a, b) => (c) => truth(a(c) !== 0 || b(c) !== 0) },
  { token: "&&", precedence: 2, build: (a, b) => (c) => truth(a(c) !== 0 && b(c) !== 0) },
  { token: "==", precedence: 3, build: equal },
  { token: "!=", precedence: 3, build: (a, b) => (c) => truth(a(c) !== b(c)) },
  { token: "=", precedence: 3, build: equal },
  { token: "<=", precedence: 4, build: (a, b) => (c) => truth(a(c) <= b(c)) },
  { token: ">=", precedence: 4, build: (a, b) => (c) => truth(a(c) >= b(c)) },
  { token: "<", precedence: 4, build: (a, b) => (c) => truth(a(c) < b(c)) },
  { token: ">", precedence: 4, build: (a, b) => (c) => truth(a(c) > b(c)) },
  { token: "+", precedence: 5, build: (a, b) => (c) => a(c) + b(c) },
  { token: "-", precedence: 5, build: (a, b) => (c) => a(c) - b(c) },
  { token: "*", precedence: 6, build: (a, b) => (c) => a(c) * b(c) },
  { token: "/", precedence: 6, build: (a, b) => (c) => a(c) / b(c) },
  { token: "%", precedence: 6, build: (a, b) => (c) => a(c) % b(c) },
];

const NUMBER = /(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;
const NAME = /[A-Za-z_][A-Za-z0-9_]*/y;

/** Prevents stack overflow on hostile input. */
const MAX_TERMS = 1000;

/** Compiles to closures so that shared grammars cannot run code. */
export function parseExpression(cursor: Cursor, scope: Scope): Evaluator {
  return new ExpressionParser(cursor, scope).binary(1);
}

class ExpressionParser {
  readonly #cursor: Cursor;
  readonly #scope: Scope;
  #terms = 0;

  constructor(cursor: Cursor, scope: Scope) {
    this.#cursor = cursor;
    this.#scope = scope;
  }

  binary(minimum: number): Evaluator {
    let left = this.#unary();
    for (;;) {
      const operator = this.#operator();
      if (!operator || operator.precedence < minimum) return left;
      this.#cursor.take(operator.token);
      left = operator.build(left, this.binary(operator.precedence + 1));
    }
  }

  #operator(): Operator | undefined {
    if (this.#cursor.sees("->")) return undefined;
    return OPERATORS.find(({ token }) => this.#cursor.sees(token));
  }

  #unary(): Evaluator {
    const cursor = this.#cursor;
    if (++this.#terms > MAX_TERMS) cursor.fail("This expression is too long.");
    if (cursor.take("-")) {
      const operand = this.#unary();
      return (context) => -operand(context);
    }
    if (cursor.take("+")) return this.#unary();
    if (cursor.take("!")) {
      const operand = this.#unary();
      return (context) => truth(operand(context) === 0);
    }
    return this.#power();
  }

  /** Binds tighter than a minus sign on its left. */
  #power(): Evaluator {
    const base = this.#primary();
    if (!this.#cursor.take("^")) return base;
    const exponent = this.#unary();
    return (context) => base(context) ** exponent(context);
  }

  #primary(): Evaluator {
    const cursor = this.#cursor;
    cursor.skipSpace();
    const start = cursor.position;

    if (cursor.take("(")) {
      const inner = this.binary(1);
      cursor.expect(")", "to close the parenthesis");
      return inner;
    }

    const number = cursor.match(NUMBER);
    if (number !== undefined) {
      const value = Number(number);
      return () => value;
    }

    const name = cursor.match(NAME);
    if (name === undefined) {
      return cursor.fail(`Expected a value, but found ${cursor.found()}.`);
    }
    if (cursor.sees("(")) return this.#call(name, start);

    const local = this.#scope.locals.get(name);
    if (local !== undefined) return (context) => context.locals[local] as number;
    const constant = this.#scope.constants.get(name);
    if (constant !== undefined) {
      this.#scope.onConstant?.();
      return (context) => context.constants[constant] as number;
    }
    return cursor.fail(`"${name}" is not a parameter or a constant.`, start);
  }

  #call(name: string, start: number): Evaluator {
    const cursor = this.#cursor;
    cursor.expect("(", "after the function name");
    const args: Evaluator[] = [];
    if (!cursor.take(")")) {
      do args.push(this.binary(1));
      while (cursor.take(","));
      cursor.expect(")", `to close the arguments of ${name}`);
    }

    const checkCount = (minimum: number, maximum: number): void => {
      if (args.length >= minimum && args.length <= maximum) return;
      const range = maximum === minimum ? `${minimum}` : `at least ${minimum}`;
      cursor.fail(`${name} takes ${range} argument(s), but got ${args.length}.`, start);
    };

    if (Object.hasOwn(this.#scope.functions, name)) {
      const custom = this.#scope.functions[name] as ExpressionFunction;
      return (context) => custom(...args.map((arg) => arg(context)));
    }

    if (name === "rand") {
      if (!this.#scope.allowRandom) cursor.fail("rand cannot be used in a constant.", start);
      if (args.length !== 0 && args.length !== 2) {
        cursor.fail(`rand takes no arguments or a low and high value.`, start);
      }
      const [low, high] = args;
      if (!low || !high) return (context) => context.random();
      return (context) => {
        const from = low(context);
        return from + (high(context) - from) * context.random();
      };
    }

    const builtin = BUILTINS.get(name);
    if (!builtin) return cursor.fail(`Unknown function "${name}".`, start);
    checkCount(builtin.minimum, builtin.maximum);
    const { apply } = builtin;
    const [first] = args;
    if (args.length === 1 && first) return (context) => apply(first(context));
    return (context) => apply(...args.map((arg) => arg(context)));
  }
}
