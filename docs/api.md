# API reference

- [`arborjs`](#arborjs): [parse](#parse), [defineSystem](#definesystem), [LSystem](#lsystem),
  [runTurtle](#runturtle), [interpret](#interpret), [errors](#errors)
- [`arborjs/three`](#arborjsthree): [render](#render), [branches](#branches),
  [polygons](#polygons), [shapes](#shapes), [your own brushes](#your-own-brushes)

All angles are in degrees. The types of every option and result are exported too.

## arborjs

### parse

```
parse(source: string, options?: ParseOptions): ParseResult
```

Reads a grammar, as described in the [grammar guide](grammar.md). It returns problems instead of
throwing.

| Result        | Type                   |                                        |
| ------------- | ---------------------- | -------------------------------------- |
| `system`      | `LSystem \| undefined` | Undefined if there are errors          |
| `diagnostics` | `Diagnostic[]`         | Errors and warnings, in order of place |

A `Diagnostic` has a `severity` (`"error"` or `"warning"`), a `message`, an `offset` and a `length`
in characters, and a `line` and `column` counted from 1.

The option `functions` adds functions for expressions. They get and return numbers, and can replace
the built-in ones.

```ts
import { formatModules, parse } from "arborjs";

const { system, diagnostics } = parse("axiom F(half(3))", {
  functions: { half: (x) => x / 2 },
});
for (const { line, message } of diagnostics) console.warn(`Line ${line}: ${message}`);
if (system) console.log(formatModules(system.derive({ iterations: 0 }).modules)); // F(1.5)
```

### defineSystem

```
defineSystem(definition: SystemDefinition): LSystem
rule(match: string, body: RuleBody): RuleDefinition
```

Builds the same kind of system from an object. It throws an `ArborError` if something is wrong.

| Field       |                                                                  |
| ----------- | ---------------------------------------------------------------- |
| `axiom`     | Required                                                         |
| `rules`     | Required. Replacements by symbol, or a list of results of `rule` |
| `modules`   | Parameter names by module, such as `{ Leaf: ["size"] }`          |
| `constants` | Numbers, or expressions that can use earlier constants           |
| `ignore`    | Symbols to skip when matching context, such as `"+ -"`           |
| `functions` | Functions for expressions                                        |

```ts
import { defineSystem, formatModules } from "arborjs";

const algae = defineSystem({ axiom: "A", rules: { A: "AB", B: "A" } });
console.log(formatModules(algae.derive({ iterations: 4 }).modules)); // ABAABABA
```

`rule` takes the left side of a rule and the rest as an object:

| Field     |                                                  |
| --------- | ------------------------------------------------ |
| `replace` | Required. A word, or a function that returns one |
| `when`    | A condition, as an expression or a function      |
| `weight`  | A number or an expression                        |

Functions get the parameters by name, and `{ random, constants }`. Use this `random` instead of
`Math.random`, so that the seed still decides the result. A returned word is a list of symbols, with
parameters as in `["F", 2]`.

```ts
import { defineSystem, rule } from "arborjs";

const tree = defineSystem({
  constants: { shrink: 0.8 },
  axiom: "A(1)",
  rules: [
    rule("A(l)", {
      when: ({ l }) => l > 0.3,
      replace: ({ l }, { random, constants }) => [
        ["F", l],
        "[",
        ["+", 30 + random() * 20],
        ["A", l * 0.6],
        "]",
        ["A", l * (constants.shrink ?? 1)],
      ],
    }),
    rule("A(l)", { replace: "F(l)" }),
  ],
});
console.log(tree.derive({ iterations: 6 }).modules.length);
```

### LSystem

`parse` and `defineSystem` create it.

| Member             |                                                                |
| ------------------ | -------------------------------------------------------------- |
| `derive(options)`  | Returns the last iteration                                     |
| `steps(options)`   | A generator that yields the axiom and then each iteration      |
| `alphabet`         | A `Map` from each declared module to its parameter names       |
| `constants`        | A `Map` from each constant to its default value                |
| `derivedConstants` | A `Set` of the constants that are defined from other constants |

| Option       | Default   |                                                                  |
| ------------ | --------- | ---------------------------------------------------------------- |
| `iterations` | Required  | A whole number from 0                                            |
| `seed`       | 1         | An integer                                                       |
| `maxModules` | 1,000,000 | Throws a `LimitError` when an iteration grows past it            |
| `constants`  |           | New values by name. Constants that are defined from these follow |

Both give a `Derivation` with its `iteration` and its `modules`. A `Module` has a `symbol` and a list
of `params`. `formatModules(modules)` writes modules as text.

```ts
import { parse } from "arborjs";

const { system } = parse("const n = 2\naxiom F(n)\nF(x) -> F(x) F(x / n)");
for (const { iteration, modules } of system?.steps({ iterations: 3, constants: { n: 4 } }) ?? []) {
  console.log(iteration, modules.length);
}
```

### runTurtle

```
runTurtle(derivation: { modules }, options?: TurtleOptions): TurtleResult
```

Walks over the modules and records where everything goes. The [grammar guide](grammar.md#turtle-symbols)
lists the symbols.

| Option       | Default |                                                                  |
| ------------ | ------- | ---------------------------------------------------------------- |
| `step`       | 1       | The length of `F`, `f` and `G`                                   |
| `angle`      | 90      | The angle of turns                                               |
| `width`      | 0.1     | The width at the start                                           |
| `widthScale` | 0.7     | `!` multiplies the width by it, and `#` divides                  |
| `shapes`     | None    | Symbols to record as shapes. They don't run a command            |
| `commands`   | None    | Commands by symbol, added to `defaultCommands` or replacing them |

The result is plain data. Points are stored flat as x, y, z, x, y, z.

| Result     | Each item has                                                                   |
| ---------- | ------------------------------------------------------------------------------- |
| `paths`    | `positions`, and `widths`, `colors` and `normals` (up vectors) for each segment |
| `polygons` | `positions` and a `color`                                                       |
| `shapes`   | `symbol`, `params`, `position`, `heading`, `up`, `width` and `color`            |

A command gets the turtle and the parameters of the symbol. This one bends branches down:

```ts
import { defaultCommands, parse, runTurtle } from "arborjs";

const { system } = parse("module Fl\naxiom F T F T(10) Fl");
if (!system) throw new Error("The grammar has an error.");

runTurtle(system.derive({ iterations: 0 }), {
  commands: {
    Fl: defaultCommands.F,
    T: (turtle, [degrees = 5]) => {
      const [x, , z] = turtle.heading;
      turtle.rotate([z, 0, -x], degrees * Math.hypot(x, z));
    },
  },
});
```

| `Turtle`                                         |                                                |
| ------------------------------------------------ | ---------------------------------------------- |
| `position` `heading` `left` `up`                 | Where it is and its directions, as `[x, y, z]` |
| `step` `angle` `widthScale`                      | The options                                    |
| `width` `color`                                  | Can be changed                                 |
| `forward(distance)`                              | Draws, or adds a vertex inside a polygon       |
| `move(distance)`                                 | Moves without drawing                          |
| `turn(degrees)` `pitch(degrees)` `roll(degrees)` | Positive is left, up and left                  |
| `rotate(axis, degrees)`                          | Turns around any axis in space                 |
| `level()`                                        | Rolls until left is horizontal                 |
| `push()` `pop()`                                 | Start and end a branch                         |
| `beginPolygon()` `addVertex()` `endPolygon()`    | Draw a polygon                                 |
| `placeShape(symbol, params)`                     | Records a shape                                |

### interpret

```
interpret<T>(derivation: { modules }, turtle: T, commands: Record<string, TurtleCommand<T>>): void
```

Runs commands on a turtle of your own, which can be any object. A command from `defaultCommands` only
needs the members it uses. This draws a Koch curve as an SVG path:

```ts
import { defaultCommands, defineSystem, interpret } from "arborjs";

const koch = defineSystem({ axiom: "F", rules: { F: "F+F-F-F+F" } });
const { F, "+": left, "-": right } = defaultCommands;
const turtle = {
  step: 10,
  angle: 90,
  x: 0,
  y: 0,
  direction: 0,
  path: "M0 0",
  forward(distance: number) {
    this.x += distance * Math.cos(this.direction);
    this.y -= distance * Math.sin(this.direction);
    this.path += ` L${this.x.toFixed(2)} ${this.y.toFixed(2)}`;
  },
  turn(degrees: number) {
    this.direction += (degrees * Math.PI) / 180;
  },
};
interpret(koch.derive({ iterations: 1 }), turtle, { F, "+": left, "-": right });
console.log(turtle.path);
```

### Errors

| Class        |                                                                                 |
| ------------ | ------------------------------------------------------------------------------- |
| `ArborError` | Anything wrong with a definition, an option or a value while growing            |
| `LimitError` | An `ArborError` for growth past `maxModules`, with `iteration` and `maxModules` |

## arborjs/three

Needs `three` 0.180 or later.

### render

```
render(result: TurtleResult, options?: RenderOptions): Group
dispose(object: Object3D): void
```

| Option     | Default       |                                                      |
| ---------- | ------------- | ---------------------------------------------------- |
| `paths`    | `tubeBrush()` | Draws the branches                                   |
| `polygons` | `fillBrush()` | Draws the polygons                                   |
| `shapes`   | None          | Brushes by symbol. Shapes without one are not drawn  |
| `palette`  | Six colors    | Any three.js colors. After the last, it starts again |

`dispose` frees the geometries and materials of a rendered plant. It leaves alone those that you
passed to a brush.

### Branches

| Brush                            |                                                               |
| -------------------------------- | ------------------------------------------------------------- |
| `tubeBrush({ sides, material })` | Round branches. The width is the diameter. 8 sides unless set |
| `ribbonBrush({ material })`      | Flat strips that face along the up vector of the turtle       |
| `lineBrush({ material })`        | Thin lines that ignore the width                              |

### Polygons

`fillBrush({ material })` fills polygons. They can be concave, but should be flat.

### Shapes

| Brush                                          |                              |
| ---------------------------------------------- | ---------------------------- |
| `leafBrush({ scale, material })`               | Leaves with a length of 1    |
| `sphereBrush({ scale, material })`             | Spheres with a diameter of 1 |
| `boxBrush({ scale, material })`                | Cubes with a side of 1       |
| `instanceBrush({ geometry, scale, material })` | Copies of your own geometry  |

`scale` is a function that gets the shape and returns one factor, or one each for x, y and z. Without
it, the first parameter of the symbol is the size.

Your geometry should grow along +Y, which goes along the heading, and face +Z, which goes along the
up vector.

A `material` of your own needs `vertexColors: true` to show the palette on branches and polygons.
Shapes always show it.

### Your own brushes

A brush is a function that gets the paths, polygons or shapes and the palette, and returns a three.js
object. The palette turns a color index into a `Color`. This one draws a dot at every joint:

```ts
import { defineSystem, runTurtle } from "arborjs";
import { type PathBrush, render } from "arborjs/three";
import { BufferGeometry, Float32BufferAttribute, Points, PointsMaterial } from "three";

const dotBrush: PathBrush = (paths, palette) => {
  const positions = new Float32BufferAttribute(
    paths.flatMap((path) => path.positions),
    3,
  );
  const geometry = new BufferGeometry().setAttribute("position", positions);
  return new Points(geometry, new PointsMaterial({ size: 0.05, color: palette(0) }));
};

const system = defineSystem({ axiom: "F", rules: { F: "F[+F]F" } });
render(runTurtle(system.derive({ iterations: 3 }), { angle: 30 }), { paths: dotBrush });
```

`dispose` also frees what your brush creates. Wrap a geometry or material in `keep` to use it again:

```ts
import { keep } from "arborjs/three";
import { MeshStandardMaterial } from "three";

const bark = keep(new MeshStandardMaterial({ color: "saddlebrown" }));
```

`createPalette(colors)` makes a palette from a list, for example to give one shape its own colors.
