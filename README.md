# ArborJS

An extensible L-system parser and evaluator for TypeScript, with a three.js playground.

> **Version 2 is being rewritten from scratch in TypeScript.** It can parse and grow grammars but
> cannot draw them yet. The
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
