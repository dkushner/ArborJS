import { defineSystem, formatModules, rule } from "arborjs";
import { describe, expect, expectTypeOf, it } from "vitest";
import { history } from "./helpers.ts";

describe("defineSystem", () => {
  it("builds a simple grammar from a map", () => {
    const system = defineSystem({ axiom: "b", rules: { a: "ab", b: "a" } });
    expect(history(system, { iterations: 3 }).at(-1)).toBe("aba");
  });

  it("gives the same result from functions and from text", () => {
    const shared = { modules: { Leaf: ["size"] }, constants: { side: 0.6 }, axiom: "A(1)" };
    const fromText = defineSystem({
      ...shared,
      rules: [
        rule("A(l)", { when: "l > 0.3", replace: "F(l) [ +(45) A(l * side) ] A(l * 0.9)" }),
        rule("A(l)", { replace: "Leaf(l)" }),
      ],
    });
    const fromFunctions = defineSystem({
      ...shared,
      rules: [
        rule("A(l)", {
          when: ({ l }) => l > 0.3,
          replace: ({ l }, { constants }) => [
            ["F", l],
            "[",
            ["+", 45],
            ["A", l * (constants.side ?? 0)],
            "]",
            ["A", l * 0.9],
          ],
        }),
        rule("A(l)", { replace: ({ l }) => [["Leaf", l]] }),
      ],
    });
    const options = { iterations: 6 };
    expect(history(fromFunctions, options)).toEqual(history(fromText, options));
  });

  it("infers parameter names from the match text", () => {
    rule("B(a) < A(l, w) > C", {
      replace: (params) => {
        expectTypeOf(params).toEqualTypeOf<Readonly<Record<"a" | "l" | "w", number>>>();
        return [];
      },
    });
  });

  it("gives functions a seeded random source", () => {
    const system = defineSystem({
      axiom: "A",
      rules: [rule("A", { replace: (_, { random }) => [["F", random()]] })],
    });
    const run = (seed: number): string =>
      formatModules(system.derive({ iterations: 1, seed }).modules);
    expect(run(3)).toBe(run(3));
    expect(run(3)).not.toBe(run(4));
  });

  it("says where a definition is wrong", () => {
    expect(() => defineSystem({ axiom: "F", rules: { F: "F[" } })).toThrow(
      'the rule for "F": This "[" is never closed. (at character 2)',
    );
  });

  it.each([
    [["Leaf"], '"Leaf" in the rule for "A" is not a declared module.'],
    [["["], 'The brackets in the rule for "A" do not balance.'],
    [["]", "["], 'The brackets in the rule for "A" do not balance.'],
    [[["F", Number.NaN] as const], "is not a finite number"],
  ])("rejects %j from a function", (modules, message) => {
    const system = defineSystem({ axiom: "A", rules: [rule("A", { replace: () => modules })] });
    expect(() => system.derive({ iterations: 1 })).toThrow(message);
  });
});
