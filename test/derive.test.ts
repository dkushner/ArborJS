import { formatModules, LimitError } from "arborjs";
import { describe, expect, it } from "vitest";
import { grow, history, load } from "./helpers.ts";

describe("examples from The Algorithmic Beauty of Plants", () => {
  it("grows algae", () => {
    expect(grow("axiom b\na -> ab\nb -> a", 5)).toEqual([
      "b",
      "a",
      "ab",
      "aba",
      "abaab",
      "abaababa",
    ]);
  });

  it("applies parametric rules with conditions", () => {
    const source = `
      axiom B(2) A(4, 4)
      A(x, y) : y <= 3 -> A(x * 2, x + y)
      A(x, y) : y > 3 -> B(x) A(x / y, 0)
      B(x) : x < 1 -> C
      B(x) : x >= 1 -> B(x - 1)
    `;
    expect(grow(source, 4)).toEqual([
      "B(2)A(4,4)",
      "B(1)B(4)A(1,0)",
      "B(0)B(3)A(2,1)",
      "CB(2)A(4,3)",
      "CB(1)A(8,7)",
    ]);
  });

  it("evaluates powers in parameters", () => {
    expect(grow("axiom A(9)\nA(t) : t > 5 -> B(t + 1) C D(t ^ 0.5, t - 2)", 1).at(-1)).toBe(
      "B(10)CD(3,7)",
    );
  });

  it("passes a signal through left context", () => {
    expect(grow("axiom baaaa\nb < a -> b\nb -> a", 3)).toEqual([
      "baaaa",
      "abaaa",
      "aabaa",
      "aaaba",
    ]);
  });

  it("combines context with parameters", () => {
    const source = `
      axiom A(4) B(5) C(6)
      A(x) < B(y) > C(z) : x + y + z > 10 -> E((x + y) / 2) F((y + z) / 2)
    `;
    expect(grow(source, 1).at(-1)).toBe("A(4)E(4.5)F(5.5)C(6)");
  });

  it("matches context across branches", () => {
    const source = "axiom ABC[DE][SG[HI[JK]L]MNO]\nBC < S > G[H]M -> X";
    expect(grow(source, 1).at(-1)).toBe("ABC[DE][XG[HI[JK]L]MNO]");
  });

  it("moves a signal up a branching structure", () => {
    const source = "ignore +-\naxiom B[+A]A[-A]A[+A]A\nB < A -> B";
    expect(grow(source, 3)).toEqual([
      "B[+A]A[-A]A[+A]A",
      "B[+B]B[-A]A[+A]A",
      "B[+B]B[-B]B[+A]A",
      "B[+B]B[-B]B[+B]B",
    ]);
  });
});

describe("rule selection", () => {
  it("prefers rules with context, whatever the order", () => {
    expect(grow("axiom BA\nA -> X\nB < A -> Y", 1).at(-1)).toBe("BY");
  });

  it("applies the first match when there are no weights", () => {
    expect(grow("axiom A\nA -> X\nA -> Y", 1).at(-1)).toBe("X");
  });

  it("falls back to a rule without a weight", () => {
    expect(grow("axiom A\nA ->(0) X\nA -> Y", 1).at(-1)).toBe("Y");
  });

  it("tries each side branch for a match", () => {
    expect(grow("axiom A[C][B]D\nA > [B]D -> X", 1).at(-1)).toBe("X[C][B]D");
  });

  it("reports conditions that are not finite", () => {
    expect(() => grow("axiom A(-1)\nA(x) : sqrt(x) -> X", 1)).toThrow(
      "The condition of the rule on line 2 evaluates to NaN.",
    );
  });

  it("ignores branches at the end of a string", () => {
    expect(grow("axiom A[B]\nA > B -> X", 1).at(-1)).toBe("A[B]");
  });

  it("draws weighted rules in proportion", () => {
    const system = load(`axiom ${"A".repeat(10_000)}\nA ->(1) X\nA ->(3) Y`);
    const { modules } = system.derive({ iterations: 1 });
    const share = modules.filter(({ symbol }) => symbol === "Y").length / modules.length;
    expect(share).toBeCloseTo(0.75, 1);
  });

  it("binds the parameters of the weighted rule it draws", () => {
    const system = load("axiom B(1)A(2)\nB(p) < A(q) ->(1) X(p, q)\nB(q) < A(p) ->(1) X(q, p)");
    for (let seed = 0; seed < 20; seed++) {
      const { modules } = system.derive({ iterations: 1, seed });
      expect(formatModules(modules)).toBe("B(1)X(1,2)");
    }
  });
});

describe("derive", () => {
  it("repeats a result for the same seed only", () => {
    const system = load("axiom F\nF ->(1) F[+F]F\nF ->(1) F[-F(rand())]F");
    const run = (seed: number): string[] => history(system, { iterations: 4, seed });
    expect(run(7)).toEqual(run(7));
    expect(run(7)).not.toEqual(run(8));
  });

  it("overrides constants and those that depend on them", () => {
    const system = load("const a = 1, b = a * 2\naxiom F(a, b)");
    const result = system.derive({ iterations: 0, constants: { a: 5 } });
    expect(formatModules(result.modules)).toBe("F(5,10)");
    expect(() => system.derive({ iterations: 0, constants: { c: 1 } })).toThrow(
      'There is no constant named "c"',
    );
  });

  it("stops before exceeding the module limit", () => {
    const system = load("axiom F\nF -> FF");
    expect(system.derive({ iterations: 3, maxModules: 8 }).modules).toHaveLength(8);
    expect(() => system.derive({ iterations: 100, maxModules: 8 })).toThrow(LimitError);
  });

  it.each([{ iterations: -1 }, { iterations: 1.5 }, { iterations: 1, seed: 0.5 }])(
    "rejects %j",
    (options) => {
      expect(() => load("axiom F").derive(options)).toThrow("must be");
    },
  );
});
