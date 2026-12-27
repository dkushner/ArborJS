import type { Cursor } from "./cursor.ts";
import {
  type Evaluator,
  type ExpressionFunction,
  parseExpression,
  type Scope,
} from "./expression.ts";

export interface ModuleTemplate {
  readonly symbol: string;
  readonly params: readonly Evaluator[];
}

export interface ModulePattern {
  readonly symbol: string;
  readonly arity: number;
  readonly firstSlot: number;
}

export type ContextPattern = ModulePattern | { readonly branch: readonly ContextPattern[] };

export interface Predecessor {
  readonly left: readonly ModulePattern[];
  readonly strict: ModulePattern;
  readonly right: readonly ContextPattern[];
  /** The index of each name is its slot. */
  readonly names: readonly string[];
}

export interface Constant {
  readonly name: string;
  readonly evaluate: Evaluator;
  /** Whether it is defined from other constants. */
  readonly isDerived: boolean;
}

const RESERVED = new Set("(),<>:");
const MAX_CONTEXT_DEPTH = 100;
const DECLARED_NAME = /[A-Za-z][A-Za-z0-9_]*/y;

/** Declare modules first because they decide how text splits into symbols. */
export class GrammarReader {
  readonly alphabet: Map<string, readonly string[]> = new Map();
  readonly ignored: Set<string> = new Set();
  readonly constants: Constant[] = [];
  readonly #constantSlots = new Map<string, number>();
  readonly #functions: Readonly<Record<string, ExpressionFunction>>;
  #longNames: string[] = [];

  constructor(functions: Readonly<Record<string, ExpressionFunction>> = {}) {
    this.#functions = functions;
  }

  /** `Leaf(size, age)` */
  declareModule(cursor: Cursor): void {
    cursor.skipSpace();
    const start = cursor.position;
    const name = cursor.match(DECLARED_NAME) ?? this.#character(cursor);
    if (name === "[" || name === "]") cursor.fail("Brackets cannot be declared.", start);
    if (this.alphabet.has(name)) cursor.fail(`"${name}" is already declared.`, start);
    const names: string[] = [];
    this.#parameterNames(cursor, names);
    this.alphabet.set(name, names);
    if (name.length > 1) {
      this.#longNames.push(name);
      this.#longNames.sort((a, b) => b.length - a.length);
    }
  }

  /** `a = 1, b = a * 2` */
  declareConstants(cursor: Cursor): void {
    do {
      cursor.skipSpace();
      const start = cursor.position;
      const name = cursor.identifier("a constant name");
      if (this.#constantSlots.has(name)) cursor.fail(`"${name}" is already defined.`, start);
      cursor.expect("=", `after "${name}"`);
      let isDerived = false;
      const onConstant = (): void => {
        isDerived = true;
      };
      const scope = { ...this.#scope([]), allowRandom: false, onConstant };
      const evaluate = parseExpression(cursor, scope);
      this.#constantSlots.set(name, this.constants.length);
      this.constants.push({ name, evaluate, isDerived });
    } while (cursor.take(","));
  }

  /** `+ - F` */
  ignore(cursor: Cursor): void {
    while (!cursor.atEnd()) {
      const start = cursor.position;
      const symbol = this.#symbol(cursor);
      if (symbol === "[" || symbol === "]") cursor.fail("Brackets cannot be ignored.", start);
      this.ignored.add(symbol);
    }
  }

  /** `B(x) < A(y) > C [D]` */
  predecessor(cursor: Cursor): Predecessor {
    const names: string[] = [];
    const first = this.#patterns(cursor, names, 0);
    const hasLeft = cursor.sees("<");
    const strictStart = hasLeft ? cursor.position + 1 : cursor.position;
    const strictPart = cursor.take("<") ? this.#patterns(cursor, names, 0) : first;
    const [strict] = strictPart;
    if (!strict || strictPart.length > 1 || "branch" in strict) {
      return cursor.fail(
        "A rule must replace exactly one symbol. Use < and > for symbols around it.",
        hasLeft ? strictStart : undefined,
      );
    }

    let right: ContextPattern[] = [];
    if (cursor.take(">")) {
      right = this.#patterns(cursor, names, 0);
      if (right.length === 0) cursor.fail('Expected a symbol after ">".');
    }

    const left: ModulePattern[] = [];
    if (hasLeft) {
      for (const pattern of first) {
        if ("branch" in pattern) cursor.fail("The left context cannot contain brackets.");
        else left.push(pattern);
      }
      if (left.length === 0) cursor.fail('Expected a symbol before "<".');
    }
    this.#rejectIgnored(cursor, [...left, ...right]);
    return { left, strict, right, names };
  }

  /** `F(x * 2) [ + A ]` */
  word(cursor: Cursor, names: readonly string[]): ModuleTemplate[] {
    const scope = this.#scope(names);
    const templates: ModuleTemplate[] = [];
    const open: number[] = [];
    while (!cursor.atEnd()) {
      const start = cursor.position;
      const symbol = this.#symbol(cursor);
      if (symbol === "[") {
        open.push(start);
      } else if (symbol === "]" && open.pop() === undefined) {
        cursor.fail('This "]" has no matching "[".', start);
      }

      const params: Evaluator[] = [];
      if (symbol !== "[" && symbol !== "]" && cursor.take("(")) {
        do params.push(parseExpression(cursor, scope));
        while (cursor.take(","));
        cursor.expect(")", `to close the parameters of "${symbol}"`);
      }
      this.#checkArity(cursor, symbol, params.length, start);
      templates.push({ symbol, params });
    }
    const unclosed = open.pop();
    if (unclosed !== undefined) {
      cursor.position = unclosed;
      cursor.fail('This "[" is never closed.');
    }
    return templates;
  }

  expression(cursor: Cursor, names: readonly string[]): Evaluator {
    return parseExpression(cursor, this.#scope(names));
  }

  #scope(names: readonly string[]): Scope {
    return {
      constants: this.#constantSlots,
      locals: new Map(names.map((name, slot) => [name, slot])),
      functions: this.#functions,
      allowRandom: true,
    };
  }

  #patterns(cursor: Cursor, names: string[], depth: number): ContextPattern[] {
    const patterns: ContextPattern[] = [];
    while (!cursor.atEnd() && !cursor.sees("->")) {
      const next = cursor.peek();
      if (next === "<" || next === ">" || next === ":") break;
      const start = cursor.position;
      if (next === "]" && depth > 0) return patterns;
      if (cursor.take("[")) {
        if (depth === MAX_CONTEXT_DEPTH) cursor.fail("This context is nested too deeply.", start);
        const branch = this.#patterns(cursor, names, depth + 1);
        cursor.expect("]", "to close the branch");
        if (branch.length === 0) cursor.fail("This branch is empty.", start);
        patterns.push({ branch });
        continue;
      }
      if (next === "]") cursor.fail('This "]" has no matching "[".');
      const symbol = this.#symbol(cursor);
      const firstSlot = names.length;
      this.#parameterNames(cursor, names);
      const arity = names.length - firstSlot;
      this.#checkArity(cursor, symbol, arity, start);
      patterns.push({ symbol, arity, firstSlot });
    }
    return patterns;
  }

  #parameterNames(cursor: Cursor, names: string[]): void {
    if (!cursor.take("(")) return;
    do {
      cursor.skipSpace();
      const start = cursor.position;
      const name = cursor.identifier("a parameter name");
      if (names.includes(name)) cursor.fail(`The parameter "${name}" is used twice.`, start);
      names.push(name);
    } while (cursor.take(","));
    cursor.expect(")", "to close the parameters");
  }

  /** The longest declared name wins. */
  #symbol(cursor: Cursor): string {
    cursor.skipSpace();
    const name = this.#longNames.find((candidate) => cursor.sees(candidate));
    if (name === undefined) return this.#character(cursor);
    cursor.position += name.length;
    return name;
  }

  #character(cursor: Cursor): string {
    if (cursor.atEnd()) cursor.fail("Expected a symbol.");
    if (cursor.sees("->")) cursor.fail('Unexpected "->".');
    const character = cursor.peek();
    if (RESERVED.has(character)) cursor.fail(`"${character}" cannot be used as a symbol.`);
    cursor.position += character.length;
    return character;
  }

  #checkArity(cursor: Cursor, symbol: string, count: number, start: number): void {
    const declared = this.alphabet.get(symbol);
    if (declared && declared.length !== count) {
      cursor.fail(
        `"${symbol}" is declared with ${declared.length} parameter(s), but has ${count} here.`,
        start,
      );
    }
  }

  #rejectIgnored(cursor: Cursor, patterns: readonly ContextPattern[]): void {
    for (const pattern of patterns) {
      if ("branch" in pattern) this.#rejectIgnored(cursor, pattern.branch);
      else if (this.ignored.has(pattern.symbol)) {
        cursor.fail(`"${pattern.symbol}" is ignored, so it can never match as context.`);
      }
    }
  }
}
