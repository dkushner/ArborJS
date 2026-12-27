import { Cursor } from "./cursor.ts";
import { ArborError, type Diagnostic, SyntaxProblem } from "./errors.ts";
import type { ExpressionFunction } from "./expression.ts";
import { GrammarReader, type ModuleTemplate, type Predecessor } from "./grammar.ts";
import { compileWord, LSystem, type Rule } from "./system.ts";

export interface ParseOptions {
  readonly functions?: Readonly<Record<string, ExpressionFunction>>;
}

export interface ParseResult {
  /** Undefined if there are errors. */
  readonly system: LSystem | undefined;
  readonly diagnostics: readonly Diagnostic[];
}

type Keyword = "module" | "ignore" | "const" | "axiom" | "rule";

interface Statement {
  readonly keyword: Keyword;
  readonly start: number;
  /** Excludes the keyword. */
  readonly content: number;
  readonly end: number;
}

interface ParsedRule {
  readonly statement: Statement;
  readonly predecessor: Predecessor;
  readonly templates: readonly ModuleTemplate[];
}

const KEYWORD = /(module|ignore|const|axiom)(?=\s|$)/y;

/** Returns problems as diagnostics instead of throwing. */
export function parse(source: string, options: ParseOptions = {}): ParseResult {
  const { text, statements } = split(source);
  const reader = new GrammarReader(options.functions);
  const diagnostics: Diagnostic[] = [];
  const report = (
    severity: Diagnostic["severity"],
    message: string,
    start: number,
    end: number,
  ): void => {
    diagnostics.push({ severity, message, ...locate(source, start), length: end - start });
  };
  const each = (keyword: Keyword, read: (cursor: Cursor, statement: Statement) => void): void => {
    for (const statement of statements) {
      if (statement.keyword !== keyword) continue;
      const cursor = new Cursor(text, statement.content, statement.end);
      try {
        read(cursor, statement);
        if (!cursor.atEnd()) cursor.fail(`Unexpected ${cursor.found()}.`);
      } catch (error) {
        if (!(error instanceof SyntaxProblem)) throw error;
        report("error", error.message, error.start, error.end);
      }
    }
  };

  each("module", (cursor) => reader.declareModule(cursor));
  each("ignore", (cursor) => reader.ignore(cursor));
  each("const", (cursor) => reader.declareConstants(cursor));

  let axiom: ModuleTemplate[] | undefined;
  each("axiom", (cursor, statement) => {
    if (axiom) {
      cursor.position = statement.content;
      throw new SyntaxProblem("The axiom is already set.", statement.start, statement.content);
    }
    axiom = [];
    axiom = reader.word(cursor, []);
    if (axiom.length === 0) cursor.fail("The axiom is empty.", statement.start);
  });
  if (!axiom) report("error", "The grammar has no axiom.", 0, 0);

  const rules: Rule[] = [];
  const parsedRules: ParsedRule[] = [];
  each("rule", (cursor, statement) => {
    const predecessor = reader.predecessor(cursor);
    const { names } = predecessor;
    const condition = cursor.take(":") ? reader.expression(cursor, names) : undefined;
    cursor.expect("->", "in the rule");
    let weight: Rule["weight"];
    if (cursor.take("(")) {
      weight = reader.expression(cursor, names);
      cursor.expect(")", "to close the weight");
    }
    const templates = reader.word(cursor, names);
    const label = `the rule on line ${locate(source, statement.start).line}`;
    rules.push({
      predecessor,
      condition,
      weight,
      replace: compileWord(templates, label),
      label,
    });
    parsedRules.push({ statement, predecessor, templates });
  });

  const failed = (): boolean => diagnostics.some(({ severity }) => severity === "error");
  let system: LSystem | undefined;
  if (axiom && !failed()) {
    warnAboutUnusedRules(axiom, parsedRules, (message, { start, end }) =>
      report("warning", message, start, end),
    );
    try {
      system = new LSystem({
        alphabet: reader.alphabet,
        ignored: reader.ignored,
        constants: reader.constants,
        axiom: compileWord(axiom, "the axiom"),
        rules,
      });
    } catch (error) {
      if (!(error instanceof ArborError)) throw error;
      const constant = statements.find(({ keyword }) => keyword === "const");
      report("error", error.message, constant?.start ?? 0, constant?.end ?? 0);
    }
  }

  diagnostics.sort((a, b) => a.offset - b.offset);
  return { system, diagnostics };
}

/** Indented lines continue a statement, and `//` is a comment only at the margin. */
function split(source: string): { text: string; statements: Statement[] } {
  const lines = [...source.matchAll(/[^\n]*(?:\n|$)/g)]
    .filter(([line]) => line.trim() !== "")
    .map((match) => {
      const [line] = match;
      const indent = line.length - line.trimStart().length;
      return { start: match.index, indent, end: match.index + line.trimEnd().length };
    });
  const margin = lines.reduce((least, { indent }) => Math.min(least, indent), Infinity);

  let text = source;
  const starts: { start: number; end: number }[] = [];
  for (const { start, indent, end } of lines) {
    if (indent === margin && source.startsWith("//", start + indent)) {
      text = text.slice(0, start) + " ".repeat(end - start) + text.slice(end);
    } else if (indent === margin) {
      starts.push({ start: start + indent, end });
    } else {
      const current = starts.at(-1);
      if (current) current.end = end;
      else starts.push({ start: start + indent, end });
    }
  }

  const statements = starts.map(({ start, end }): Statement => {
    KEYWORD.lastIndex = start;
    const word = KEYWORD.exec(text)?.[0];
    if (word === undefined) return { keyword: "rule", start, content: start, end };
    return { keyword: word as Keyword, start, content: start + word.length, end };
  });
  return { text, statements };
}

function locate(source: string, offset: number): Pick<Diagnostic, "offset" | "line" | "column"> {
  const before = source.slice(0, offset);
  return {
    offset,
    line: before.split("\n").length,
    column: offset - before.lastIndexOf("\n"),
  };
}

function warnAboutUnusedRules(
  axiom: readonly ModuleTemplate[],
  rules: readonly ParsedRule[],
  warn: (message: string, statement: Statement) => void,
): void {
  const key = (symbol: string, count: number): string => `${symbol} ${count}`;
  const reachable = new Set(axiom.map(({ symbol, params }) => key(symbol, params.length)));
  let unused = rules;
  for (;;) {
    const isUsed = ({ predecessor: { strict } }: ParsedRule): boolean =>
      reachable.has(key(strict.symbol, strict.arity));
    const used = unused.filter(isUsed);
    if (used.length === 0) break;
    unused = unused.filter((rule) => !isUsed(rule));
    for (const { symbol, params } of used.flatMap(({ templates }) => templates)) {
      reachable.add(key(symbol, params.length));
    }
  }
  for (const { predecessor, statement } of unused) {
    const { symbol, arity } = predecessor.strict;
    warn(
      `This rule never applies because "${symbol}" never appears with ${arity} parameter(s).`,
      statement,
    );
  }
}
