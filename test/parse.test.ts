import { parse } from "arborjs";
import { describe, expect, it } from "vitest";
import { grow, load } from "./helpers.ts";

const messages = (source: string): string[] =>
  parse(source).diagnostics.map(({ message }) => message);

describe("parse", () => {
  it("reads a complete grammar", () => {
    const system = load(`
      // Tree with one main trunk
      const shrink = 0.9, side = shrink / 2
      module Leaf(size)

      axiom A(1)
      A(l) : l > 0.95 -> F(l)
        [ +(45) A(l * side) ]
        A(l * shrink)
      A(l) -> Leaf(l)
    `);
    expect([...system.constants]).toEqual([
      ["shrink", 0.9],
      ["side", 0.45],
    ]);
    expect([...system.derivedConstants]).toEqual(["side"]);
    expect([...system.alphabet]).toEqual([["Leaf", ["size"]]]);
    expect(system.derive({ iterations: 2 }).modules.map(({ symbol }) => symbol)).toEqual([
      "F",
      "[",
      "+",
      "Leaf",
      "]",
      "Leaf",
    ]);
  });

  it("prefers the longest declared name", () => {
    const system = load("module Leaf\nmodule LeafBud\naxiom F Leaf LeafBud L e");
    const { modules } = system.derive({ iterations: 0 });
    expect(modules.map(({ symbol }) => symbol)).toEqual(["F", "Leaf", "LeafBud", "L", "e"]);
  });

  it("treats // as rolls away from the margin", () => {
    expect(grow("axiom A\n// comment\nA -> F//F", 1)).toEqual(["A", "F//F"]);
  });

  it("accepts Windows line endings", () => {
    expect(grow("axiom A\r\nA -> AB\r\n", 1)).toEqual(["A", "AB"]);
  });

  it("erases a symbol when the replacement is empty", () => {
    expect(grow("axiom ABA\nA ->", 1)).toEqual(["ABA", "B"]);
  });

  it("reports every faulty statement with its position", () => {
    const { system, diagnostics } = parse("axiom F[+F\nF -> F(x)\nG -> F\n");
    expect(system).toBeUndefined();
    expect(diagnostics.map(({ line, column, message }) => [line, column, message])).toEqual([
      [1, 8, 'This "[" is never closed.'],
      [2, 8, '"x" is not a parameter or a constant.'],
    ]);
  });

  it("warns about rules that can never apply", () => {
    const { system, diagnostics } = parse("axiom F(1)\nF -> F");
    expect(system).toBeDefined();
    expect(diagnostics).toMatchObject([
      { severity: "warning", line: 2, message: expect.stringContaining("never applies") },
    ]);
  });

  it("reports hostile nesting instead of overflowing", () => {
    expect(messages(`axiom A\nA > ${"[A".repeat(100_000)} -> B`)).toEqual([
      "This context is nested too deeply.",
    ]);
  });

  it.each([
    ["F -> F", "The grammar has no axiom."],
    ["axiom", "The axiom is empty."],
    ["axiom F\naxiom F", "The axiom is already set."],
    ["axiom F\nF = FF", "A rule must replace exactly one symbol."],
    ["axiom F\nF", 'Expected "->" in the rule'],
    ["axiom F]", 'This "]" has no matching "["'],
    ["axiom F\nA(x, x) -> F", 'The parameter "x" is used twice.'],
    ["axiom A(1)\nmodule A", '"A" is declared with 0 parameter(s), but has 1 here.'],
    ["axiom F\nignore +\n+ < F -> F", '"+" is ignored'],
    ["axiom F\nconst a = rand()", "rand cannot be used in a constant."],
    ["axiom F\nconst a = 1 / 0", 'The constant "a" evaluates to Infinity.'],
    ["axiom F\nconst a = 1, a = 2", '"a" is already defined.'],
  ])("rejects %j", (source, message) => {
    expect(messages(source)).toContainEqual(expect.stringContaining(message));
  });
});
