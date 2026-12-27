# ArborJS

An extensible L-system parser and evaluator for TypeScript, with a three.js playground.

> **Version 2 is being rewritten from scratch in TypeScript.** It can grow grammars and
> place their branches in space but cannot render them yet. The
> [1.x releases](https://www.npmjs.com/package/arborjs) on npm are the old version, and their grammars are not compatible with version 2.

## Layout

| Path          | Contents                                                               |
| ------------- | ---------------------------------------------------------------------- |
| `src/`        | `arborjs`: parser, derivation and turtle, with no dependencies         |
| `src/three/`  | `arborjs/three`: brushes that turn turtle output into three.js objects |
| `playground/` | The playground site, not published to npm                              |
| `test/`       | Tests                                                                  |

## Grammars

```
// Tree with one main trunk
const shrink = 0.9, side = 0.6
module Leaf(size)

axiom A(1)
A(l) : l > 0.2 -> F(l) [ +(45) A(l * side) ] A(l * shrink)
A(l) -> Leaf(l)
```

```ts
import { formatModules, parse } from "arborjs";

const { system, diagnostics } = parse(source);
if (!system) throw new Error(diagnostics[0]?.message);

const plant = system.derive({ iterations: 5, seed: 42 });
console.log(formatModules(plant.modules));
```

- A statement starts at the margin and continues over indented lines.
- A symbol is one character unless `module` declares a longer name.
- Parameters, conditions and constants take full expressions. Angles are in degrees.
- `F ->(0.3) F[+F]` gives a rule a weight. The same seed always gives the same result.
- `B < A > C -> D` replaces `A` only between `B` and `C`. Branches are skipped, and so are
  symbols listed after `ignore`.
- Rules with context come first. After that the first match applies, or a random draw if that match
  has a weight.
- A symbol with no matching rule stays as it is. A rule matches only modules with the same number
  of parameters.
- `//` starts a comment only at the margin. Elsewhere it is two roll symbols.

`defineSystem` and `rule` build the same systems from TypeScript objects, where conditions and
replacements can be functions.

## Turtle

`runTurtle` walks over the modules and records where everything goes. This uses the plant from above.

```ts
import { runTurtle } from "arborjs";

const { paths, polygons, shapes } = runTurtle(plant, { shapes: ["Leaf"] });
```

`paths` holds the branches and `polygons` the filled outlines. `shapes` holds the place and direction
of each symbol listed in the `shapes` option. The result is plain data with no three.js objects.

The turtle starts at the origin and heads along +Y, with +Z up. The first parameter of a symbol
replaces the default amount.

| Symbol  | Action                                                                          |
| ------- | ------------------------------------------------------------------------------- |
| `F`     | Move forward and draw                                                           |
| `f`     | Move forward without drawing                                                    |
| `G`     | Move forward without drawing or adding a polygon vertex                         |
| `+` `-` | Turn left, turn right                                                           |
| `&` `^` | Pitch down, pitch up                                                            |
| `\` `/` | Roll left, roll right                                                           |
| `\|`    | Turn around                                                                     |
| `$`     | Roll until the turtle is level                                                  |
| `!` `#` | Set the width. Without a parameter, multiply or divide it by `widthScale`       |
| `'`     | Set the color index. Without a parameter, move to the next one                  |
| `[` `]` | Start a branch, end it and return                                               |
| `{` `}` | Start a polygon, finish it. Inside, `F` and `f` add a vertex instead of drawing |
| `.`     | Add a polygon vertex                                                            |

Other symbols do nothing. The `commands` option adds symbols or replaces these, and
`defaultCommands` helps with aliases such as `{ Fl: defaultCommands.F }`. A command can also read the
turtle's `position`, `heading`, `left` and `up`, and `rotate` it around any axis. This one bends
branches down:

```ts
runTurtle(plant, {
  commands: {
    T: (turtle, [degrees = 5]) => {
      const [x, , z] = turtle.heading;
      turtle.rotate([z, 0, -x], degrees * Math.hypot(x, z));
    },
  },
});
```

`interpret` runs commands on your own turtle, which only needs the members that those commands use.
This one draws a Koch curve as an SVG path:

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

## Development

Requires the Node version in `.nvmrc`.

```sh
npm install
npm run dev      # start the playground
npm test         # run the tests
npm run check    # run everything CI runs
npm run format   # fix formatting and safe lint problems
```

## License

[MIT](LICENSE)
