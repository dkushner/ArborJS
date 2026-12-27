# ArborJS

Grow plants, trees and fractal curves from L-system grammars, in TypeScript or JavaScript.

**[Open the playground](https://dkushner.github.io/ArborJS/)** to write a grammar and watch it grow.

- Parameters, conditions, random rules, context-sensitive rules and constants
- A 3D turtle that returns plain data, so you can draw it with anything
- Brushes for [three.js](https://threejs.org) that draw tubes, ribbons, lines, leaves and your own
  shapes
- No dependencies, and grammars never run as code

## Install

```sh
npm install arborjs
```

The brushes in `arborjs/three` also need three.js 0.180 or later:

```sh
npm install arborjs three
```

ArborJS is an ES module for browsers and Node.js 20 or later.

## Grow a plant

```ts
import { parse, runTurtle } from "arborjs";

const { system, diagnostics } = parse(`
  // Tree with one main trunk
  const shrink = 0.8, side = 0.6
  module Leaf(size)

  axiom A(1)
  A(l) : l > 0.3 -> !(l / 10) F(l) [ +(40) A(l * side) ] /(137) A(l * shrink)
  A(l) -> '(1) Leaf(l)
`);
if (!system) throw new Error(diagnostics[0]?.message);

const plant = system.derive({ iterations: 8, seed: 42 });
const { paths, shapes } = runTurtle(plant, { shapes: ["Leaf"] });
console.log(`${paths.length} branches and ${shapes.length} leaves`);
```

`paths` holds the points and widths of the branches, and `shapes` the place and direction of each
leaf.

## Draw it with three.js

```ts
import { parse, runTurtle } from "arborjs";
import { leafBrush, render, tubeBrush } from "arborjs/three";
import { Scene } from "three";

const { system } = parse(`
  module Leaf(size)
  axiom A(1)
  A(l) : l > 0.3 -> !(l / 10) F(l) [ +(40) A(l * 0.6) ] /(137) A(l * 0.8)
  A(l) -> '(1) Leaf(l)
`);
if (!system) throw new Error("The grammar has an error.");

const result = runTurtle(system.derive({ iterations: 8 }), { shapes: ["Leaf"] });
const plant = render(result, {
  paths: tubeBrush({ sides: 12 }),
  shapes: { Leaf: leafBrush() },
  palette: ["saddlebrown", "olivedrab"],
});

const scene = new Scene();
scene.add(plant);
```

The materials react to light, so add a light to the scene. Call `dispose(plant)` when you no longer
need the plant.

## Guides

- [Grammar guide](https://github.com/dkushner/ArborJS/blob/master/docs/grammar.md): how to write
  rules, and what each turtle symbol does
- [API reference](https://github.com/dkushner/ArborJS/blob/master/docs/api.md): everything in
  `arborjs` and `arborjs/three`

## Upgrading from 1.x

Version 2 is a complete rewrite. The API is new, and grammars from 1.x do not work without changes.

## Development

Requires the Node.js version in `.nvmrc`.

```sh
npm install
npm run dev      # start the playground
npm test         # run the tests
npm run check    # run everything CI runs except the browser tests
npm run format   # fix formatting and safe lint problems
```

The library is in `src/`, the three.js brushes are in `src/three/` and the playground is in
`playground/`.

The playground has its own tests, which run in a real browser. They need Chromium, which takes
`sudo` on Linux for its system packages:

```sh
npx playwright install --with-deps chromium
npm run test:browser
```

Every push to `master` publishes the playground once all checks pass.

### Releasing

1. Raise the version, for example with `npm version 2.0.1 --no-git-tag-version`, and merge that to
   `master`.
2. Tag the merged commit on `master` and push the tag:

   ```sh
   git tag v2.0.1
   git push origin v2.0.1
   ```

GitHub then runs all checks and publishes the version to npm.
