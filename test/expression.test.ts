import { parse } from "arborjs";
import { describe, expect, it } from "vitest";
import { load } from "./helpers.ts";

function evaluate(expression: string): number | undefined {
  return load(`axiom A(${expression})`).derive({ iterations: 0 }).modules[0]?.params[0];
}

describe("expressions", () => {
  it.each([
    ["2 * 3 + 4", 10],
    ["9 - 3 - 2", 4],
    ["(1 + 2) * 3", 9],
    ["2 ^ 3 ^ 2", 512],
    ["-2 ^ 2", -4],
    ["2 ^ -1", 0.5],
    ["5 - -1", 6],
    ["256 % 255", 1],
    [".5 + 1e-1", 0.6],
    ["1 < 2 && 2 >= 2", 1],
    ["1 == 2 || !1", 0],
    ["1 = 1", 1],
    ["max(1, 5, 3) + min(2, 4)", 7],
    ["sqrt(16) + abs(-2)", 6],
    ["sin(90) + cos(180)", 0],
    ["atan2(1, 1)", 45],
  ])("evaluates %s", (expression, expected) => {
    expect(evaluate(expression)).toBeCloseTo(expected, 12);
  });

  it.each([
    ["1 +", "Expected a value"],
    ["(1", 'Expected ")"'],
    ["x", '"x" is not a parameter or a constant'],
    ["nope(1)", 'Unknown function "nope"'],
    ["sqrt(1, 2)", "sqrt takes 1 argument(s), but got 2"],
    ["rand(1)", "rand takes no arguments or a low and high value"],
    ["constructor(1)", 'Unknown function "constructor"'],
  ])("rejects %s", (expression, message) => {
    expect(parse(`axiom A(${expression})`).diagnostics[0]?.message).toContain(message);
  });

  it("calls custom functions", () => {
    const { system } = parse("axiom A(double(4))", { functions: { double: (x) => x * 2 } });
    expect(system?.derive({ iterations: 0 }).modules[0]?.params).toEqual([8]);
  });

  it("reports values that are not finite", () => {
    expect(() => evaluate("1 / 0")).toThrow(
      'A parameter of "A" in the axiom evaluates to Infinity',
    );
  });

  it("reports hostile nesting instead of overflowing", () => {
    const { diagnostics } = parse(`axiom A(${"(".repeat(100_000)})`);
    expect(diagnostics[0]?.message).toBe("This expression is too long.");
  });
});
