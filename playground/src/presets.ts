import { createProject, type ModuleLook, type Project } from "./settings.ts";

export interface Preset {
  readonly name: string;
  readonly project: Project;
}

const looks = (entries: Readonly<Record<string, ModuleLook>>): ReadonlyMap<string, ModuleLook> =>
  new Map(Object.entries(entries));

/** The first one opens by default. */
export const PRESETS: readonly Preset[] = [
  {
    name: "Blossom tree",
    project: createProject({
      grammar: `// Every seed grows a different tree
const spread = 34, shorter = 0.8, thinner = 0.66
module Leaf(size)
module Bloom(size)

axiom !(0.3) F(0.9) A(1.15, 0.25)
A(l, w) : l > 0.34 ->
  !(w) &(rand(-7, 7)) F(l * 0.5) ^(rand(-7, 7)) F(l * 0.5)
  [ &(spread + rand(-9, 9)) A(l * shorter, w * thinner) ]
  /(120 + rand(-20, 20))
  [ &(spread + rand(-9, 9)) A(l * shorter * 0.95, w * thinner) ]
  /(120 + rand(-20, 20))
  [ &(spread * 0.7) A(l * shorter * 0.88, w * thinner) ]
A(l, w) ->(3) !(w) F(l * 0.5) [ &(50) Leaf(0.3) ] /(140) [ &(60) Leaf(0.26) ] Bloom(0.13)
A(l, w) ->(2) !(w) F(l * 0.6) [ &(40) Leaf(0.3) ] /(180) [ &(55) Leaf(0.28) ]`,
      iterations: 7,
      seed: 7,
      palette: ["#6d4a35"],
      modules: looks({
        Leaf: { brush: "leaf", color: "#6fa04a" },
        Bloom: { brush: "sphere", color: "#f0a3b5" },
      }),
    }),
  },
  {
    name: "Leafy bush",
    project: createProject({
      grammar: `// Each leaf is a filled outline between { and }
axiom A
A -> [&FL!A] /////' [&FL!A] ///////' [&FL!A]
F -> S ///// F
S -> F L
L -> [ '(1) ^^ {-f+f+f-|-f+f+f} ]`,
      iterations: 7,
      angle: 22.5,
      width: 0.8,
      palette: ["#7b5a3c", "#4f8f45", "#72ad50", "#94c45c"],
    }),
  },
  {
    name: "Wild plant",
    project: createProject({
      grammar: `// The numbers in brackets are the chances of each rule
axiom !(0.3) X
X ->(2) F [+X] /(80) [-X] !(0.2) F X
X ->(2) F [-X] /(110) F [+X] /(70) [-X] X
X ->(1) F [+X] /(60) X
F ->(2) F
F ->(1) F F`,
      iterations: 7,
      seed: 6,
      angle: 24,
      palette: ["#5b9a4c"],
    }),
  },
  {
    name: "Parametric tree",
    project: createProject({
      grammar: `// Drag the sliders for these constants
const trunk = 0.9, branch = 0.7
const lean = 45, turn = 137.5
const taper = trunk * 0.79
module Leaf(size)

axiom A(1, 0.14)
A(l, w) -> !(w) F(l) [&(lean) B(l * branch, w * taper)] /(turn) A(l * trunk, w * taper)
B(l, w) -> !(w) F(l) [-(lean) $ C(l * branch, w * taper)] C(l * trunk, w * taper) [ +(60) Leaf(0.2) ]
C(l, w) -> !(w) F(l) [+(lean) $ B(l * branch, w * taper)] B(l * trunk, w * taper) [ -(60) Leaf(0.2) ]`,
      iterations: 10,
      palette: ["#6b5140"],
      modules: looks({ Leaf: { brush: "leaf", color: "#7fae4e" } }),
    }),
  },
  {
    name: "Signals",
    project: createProject({
      grammar: `// 1 and 0 are signals that travel along the branches
// Each one reacts to its neighbors
ignore + - F
axiom F1F1F1
0 < 0 > 0 -> 0
0 < 0 > 1 -> 1[+F1F1]
0 < 1 > 0 -> 1
0 < 1 > 1 -> 1
1 < 0 > 0 -> 0
1 < 0 > 1 -> 1F1
1 < 1 > 0 -> 0
1 < 1 > 1 -> 0
+ -> -
- -> +`,
      iterations: 30,
      angle: 22.5,
      width: 0.35,
      palette: ["#3f7f6b"],
    }),
  },
  {
    name: "Sunflower",
    project: createProject({
      grammar: `// Splits a range of numbers until each seed has its own
const golden = 137.508, seeds = 420, petals = 34
module Seed(size)
module Petal(size)

axiom S(0, seeds) P(0, petals)
S(a, b) : b - a > 1 -> S(a, floor((a + b) / 2)) S(floor((a + b) / 2), b)
S(a, b) -> [ +(a * golden) f(a ^ 0.5 * 0.2) Seed(0.2 + a / seeds * 0.13) ]
P(a, b) : b - a > 1 -> P(a, floor((a + b) / 2)) P(floor((a + b) / 2), b)
P(a, b) -> [ +(a * golden) f(seeds ^ 0.5 * 0.195) &(12) Petal(2.6) ]`,
      iterations: 11,
      modules: looks({
        Seed: { brush: "sphere", color: "#6a4326" },
        Petal: { brush: "leaf", color: "#f2b632" },
      }),
    }),
  },
  {
    name: "Hilbert cube",
    project: createProject({
      grammar: `// One line that visits every cell of a cube
axiom A
A -> B-F+CFC+F-D&F^D-F+&&CFC+F+B//
B -> A&F^CFB^F^D^^-F-D^|F^B|FC^F^A//
C -> |D^|F^B-F+C^F^A&&FA&F^C+F+B^F^D//
D -> |CFB-F+B|FA&F^A&&FB-F+B|FC//`,
      iterations: 3,
      angle: 90,
      width: 0.42,
      palette: ["#3d8f86"],
    }),
  },
  {
    name: "Dragon curve",
    project: createProject({
      grammar: `// A strip of paper folded in half again and again
axiom FX
X -> X+YF+
Y -> -FX-Y`,
      iterations: 11,
      angle: 90,
      width: 0.45,
      brush: "ribbon",
      palette: ["#c4533a"],
    }),
  },
  {
    name: "Koch snowflake",
    project: createProject({
      grammar: `axiom F--F--F
F -> F+F--F+F`,
      iterations: 4,
      angle: 60,
      width: 0.3,
      palette: ["#4a86b8"],
    }),
  },
  {
    name: "Sierpinski triangle",
    project: createProject({
      grammar: `// The arrowhead curve
axiom +(90) XF
X -> YF+XF+Y
Y -> XF-YF-X`,
      iterations: 6,
      angle: 60,
      width: 0.4,
      palette: ["#8a6bb0"],
    }),
  },
];
